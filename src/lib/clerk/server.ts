import { auth, clerkClient } from "@clerk/nextjs/server";
import { createClient } from "@supabase/supabase-js";
import { id } from "../../domain/schema";
import { configuration, json } from "../supabase/server";
import { origin } from "../supabase/paths";

type Config = NonNullable<ReturnType<typeof configuration>>;
const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
        fetch: (url: RequestInfo | URL, init?: RequestInit) =>
            fetch(url, {
                ...init,
                cache: "no-store",
                signal: AbortSignal.timeout(12000),
            }),
    },
};

export function issuer() {
    const value = origin(process.env.CLERK_ISSUER);
    if (!value?.startsWith("https://")) throw Error("Invalid Clerk issuer");
    return value;
}

function admin(config: Config) {
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!key) throw Error("Missing account provisioning key");
    return createClient(config.url, key, options);
}

export async function clerkAccount(config: Config, provision = false) {
    const verified = await auth();
    if (!verified.userId || !verified.sessionId) return null;
    const claims = verified.sessionClaims;
    const expected = issuer();
    if (
        claims.iss !== expected ||
        claims.sub !== verified.userId ||
        claims.azp !== config.site ||
        claims.role !== "authenticated" ||
        !/^user_[A-Za-z0-9]{1,128}$/.test(verified.userId)
    )
        throw Error("Invalid Clerk session configuration");
    const backend = await clerkClient();
    const session = await backend.sessions
        .getSession(verified.sessionId)
        .catch((error) => {
            if (error?.status === 404) return null;
            throw error;
        });
    if (
        !session ||
        session.id !== verified.sessionId ||
        session.status !== "active" ||
        session.userId !== verified.userId ||
        session.actor
    )
        return null;
    const token = await verified.getToken();
    if (!token) throw Error("Session token unavailable");
    const client = createClient(config.url, config.key, {
        ...options,
        accessToken: async () => token,
    });
    let result = await client.rpc("subtotal_owner");
    if (!result.error && result.data === null && provision) {
        // No user-controlled owner, email or issuer is passed to provisioning.
        const created = await admin(config).rpc("subtotal_clerk_provision", {
            p_issuer: expected,
            p_subject: verified.userId,
        });
        if (created.error || !id.safeParse(created.data).success)
            throw Error("Provisioning failed");
        result = await client.rpc("subtotal_owner");
        if (result.data !== created.data) throw Error("Identity mismatch");
    }
    if (result.error) throw Error("Owner unavailable");
    const owner = id.parse(result.data);
    return { client, owner, backend, session, subject: verified.userId };
}

export async function clerkSession(config: Config) {
    const member = await clerkAccount(config, true);
    if (!member) return json({ state: "guest" });
    const profile = await member.backend.users.getUser(member.subject);
    if (profile.id !== member.subject) throw Error("Profile mismatch");
    return json({
        state: "member",
        owner: member.owner,
        email: profile.primaryEmailAddress?.emailAddress,
        name:
            [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim() ||
            undefined,
        photo:
            profile.hasImage && profile.imageUrl?.startsWith("https://img.clerk.com/")
                ? profile.imageUrl
                : undefined,
    });
}

export async function retire(config: Config, subject: string) {
    const result = await admin(config).rpc("subtotal_clerk_retire", {
        p_issuer: issuer(),
        p_subject: subject,
    });
    if (result.error) throw Error("Account cleanup unavailable");
}

export async function clerkExit(config: Config, owner: unknown, revision?: number) {
    const member = await clerkAccount(config);
    if (!member || owner !== member.owner) return json({ error: "session" }, 401);
    const { backend, session, subject } = member;
    if (revision === undefined) {
        await backend.sessions.revokeSession(session.id);
        return json({ state: "guest" });
    }
    // A refreshed JWT does not count as a new sign-in.
    const age = Date.now() - session.createdAt;
    if (!Number.isFinite(age) || age < 0 || age >= 600000)
        return json({ error: "reauth" }, 403);
    const lock = await admin(config).rpc("subtotal_begin_exit", {
        actor: member.owner,
        expected: revision,
    });
    if (lock.error) return json({ error: "retry" }, 503);
    if (lock.data !== true) return json({ error: "changed" }, 409);
    try {
        await backend.users.deleteUser(subject);
        await retire(config, subject);
        return json({ state: "deleted" });
    } catch {
        // The signed user.deleted webhook also retries this idempotent cleanup.
        return json({ error: "pending" }, 503);
    }
}
