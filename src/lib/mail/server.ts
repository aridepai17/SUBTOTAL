import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { origin, emailAddress } from "../supabase/paths";
import { clerkEnabled } from "../clerk/mode";
import { message } from "./template";

export function database() {
    const url = origin(process.env.SUPABASE_URL);
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url?.startsWith("https://") || !key) throw Error("Missing mail database");
    return createClient(url, key, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
        global: {
            fetch: (url, init) =>
                fetch(url, {
                    ...init,
                    redirect: "error",
                    cache: "no-store",
                    signal: AbortSignal.timeout(4500),
                }),
        },
    });
}
type DB = ReturnType<typeof database>;
export async function rpc(db: DB, name: string, params: Record<string, unknown>) {
    const { error, data } = await db.rpc("subtotal_" + name, params);
    if (error) throw Error("Mail database unavailable");
    return data as unknown;
}

export function settings() {
    const site = origin(process.env.SUBTOTAL_ORIGIN);
    const key = process.env.RESEND_API_KEY;
    const from = emailAddress.parse(process.env.RESEND_FROM);
    const issuer = origin(process.env.CLERK_ISSUER);
    const secret = process.env.CLERK_SECRET_KEY;
    if (
        !site?.startsWith("https://") ||
        !key?.startsWith("re_") ||
        !process.env.RESEND_WEBHOOK_SECRET?.startsWith("whsec_") ||
        (clerkEnabled && (!issuer?.startsWith("https://") || !secret))
    )
        throw Error("Missing sender configuration");
    return { site, key, from, issuer, secret };
}
type Config = ReturnType<typeof settings>;
const context = z.object({
    name: z.string(),
    trial: z.boolean(),
    renewal: z.iso.date(),
    token: z.uuid(),
    tag: z.uuid(),
    received: z.boolean(),
    issuer: z.string().nullable(),
    subject: z.string().nullable(),
});

async function recipient(db: DB, ctx: z.infer<typeof context>, config: Config) {
    if (!ctx.subject) return null;
    if (clerkEnabled) {
        if (
            !ctx.issuer ||
            ctx.issuer !== config.issuer ||
            !/^user_[A-Za-z0-9]+$/.test(ctx.subject)
        )
            throw Error("Identity mismatch");
        const response = await fetch("https://api.clerk.com/v1/users/" + ctx.subject, {
            headers: { Authorization: "Bearer " + config.secret },
            signal: AbortSignal.timeout(4500),
            redirect: "error",
            cache: "no-store",
        });
        if (response.status === 404) return null;
        if (!response.ok) throw Error("Profile unavailable");
        const user = await response.json();
        if (user.id !== ctx.subject || user.banned || user.locked) return null;
        const primary = user.email_addresses.find(
            (a: { id: string }) => a.id === user.primary_email_address_id,
        );
        return primary?.verification?.status === "verified"
            ? emailAddress.safeParse(primary.email_address).data
            : null;
    }
    if (ctx.issuer !== null || !z.uuid().safeParse(ctx.subject).success)
        throw Error("Identity mismatch");
    const { data, error } = await db.auth.admin.getUserById(ctx.subject);
    if (error && error.status !== 404) throw Error("Profile unavailable");
    const user = data.user;
    if (
        !user ||
        user.id !== ctx.subject ||
        !user.email_confirmed_at ||
        user.is_anonymous ||
        (user.banned_until && Date.parse(user.banned_until) > Date.now())
    )
        return null;
    return emailAddress.safeParse(user.email).data;
}

export async function send(db: DB, config: Config) {
    const [job] = z
        .array(z.object({ id: z.uuid(), lease: z.uuid() }))
        .max(1)
        .parse(await rpc(db, "reminder_claim", { p_limit: 1 }));
    if (!job) return "empty";
    const lease = { p_job: job.id, p_lease: job.lease };
    async function finish(result: "accepted" | "retry" | "failed") {
        return (await rpc(db, "reminder_finish", { ...lease, p_result: result })) === true
            ? result
            : "stale";
    }
    try {
        const raw = await rpc(db, "mail_context", lease);
        if (raw === null) return "stale";
        const ctx = context.parse(raw);
        if (ctx.received) return finish("accepted");
        const to = await recipient(db, ctx, config);
        if (!to) return finish("failed");
        const body = JSON.stringify(message(ctx, config.site, config.from, to));
        if ((await rpc(db, "mail_begin", lease)) !== true) {
            const latest = await rpc(db, "mail_context", lease);
            if (latest === null) return "stale";
            return finish(context.parse(latest).received ? "accepted" : "failed");
        }
        if ((await rpc(db, "reminder_ready", lease)) !== true) return "stale";
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + config.key,
                "Content-Type": "application/json",
                "Idempotency-Key": job.id,
            },
            body,
            signal: AbortSignal.timeout(7000),
            redirect: "error",
            cache: "no-store",
        });
        if (!response.ok) {
            const status = response.status;
            const concurrent =
                status === 409 &&
                (await response.json()).name === "concurrent_idempotent_requests";
            return finish(
                concurrent ||
                    status === 401 ||
                    status === 403 ||
                    status === 408 ||
                    status === 429 ||
                    status >= 500
                    ? "retry"
                    : "failed",
            );
        }
        const provider = z.uuid().parse((await response.json()).id);
        if (
            (await rpc(db, "mail_record", { p_tag: ctx.tag, p_provider: provider })) !==
            true
        )
            throw Error("Receipt unavailable");
        return finish("accepted");
    } catch {
        return finish("retry");
    }
}
