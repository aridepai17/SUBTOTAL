import { monitored } from "../../../lib/observability/server";
import { admit, readObject } from "../../../lib/security/requests";
import { clerkSession, clerkExit } from "../../../lib/clerk/server";
import { clerkEnabled } from "../../../lib/clerk/mode";
import { accountOwner } from "../../../lib/supabase/identity";
import type { NextRequest } from "next/server";
import { configuration, connect, json, sameSite } from "../../../lib/supabase/server";

async function handleGET(req: NextRequest) {
    const config = configuration();
    if (!config) return json({ state: "disabled" });
    const rejected = await admit(req, config, "session");
    if (rejected) return rejected;
    if (clerkEnabled)
        return clerkSession(config).catch(() => json({ state: "unavailable" }, 503));
    if (!req.cookies.getAll().some(({ name }) => /^subtotal-auth(\.\d+)?$/.test(name)))
        return json({ state: "guest" });
    const { client, commit } = connect(req, config);
    try {
        const { data, error } = await client.auth.getUser();
        if (error || !data.user)
            return commit(
                json({
                    state:
                        error && (error.status === 0 || (error.status ?? 0) >= 500)
                            ? "unavailable"
                            : "guest",
                }),
            );
        return commit(
            json({
                state: "member",
                owner: await accountOwner(client),
                email: data.user.email,
            }),
        );
    } catch {
        return commit(json({ state: "unavailable" }, 503));
    }
}

async function handlePOST(req: NextRequest) {
    const config = configuration();
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const denied = await admit(req, config, "exit");
    if (denied) return denied;
    const input = await readObject(req);
    if (input instanceof Response) return input;
    if (
        typeof input.owner !== "string" ||
        Object.keys(input).some((key) => key !== "owner" && key !== "zone")
    )
        return json({ error: "request" }, 400);
    if (clerkEnabled) {
        return clerkExit(config, input.owner).catch(() => json({ error: "retry" }, 503));
    }
    const { client, commit, options } = connect(req, config);
    try {
        const verified = await client.auth.getUser();
        if (verified.error || !verified.data.user) return json({ error: "session" }, 401);
        if ((await accountOwner(client)) !== input?.owner)
            return json({ error: "session" }, 401);
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) return json({ error: "retry" }, 503);
        const response = commit(json({ state: "guest" }));
        for (const { name } of req.cookies.getAll())
            if (
                name.startsWith("subtotal-auth") ||
                name === "subtotal-return" ||
                name === "subtotal-recent"
            )
                response.cookies.set(name, "", { ...options, maxAge: 0 });
        return response;
    } catch {
        return json({ error: "retry" }, 503);
    }
}

export const GET = monitored("session", handleGET);

export const POST = monitored("session", handlePOST);
