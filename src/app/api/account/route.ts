import { monitored } from "../../../lib/observability/server";
import { admit, readObject } from "../../../lib/security/requests";
import { clerkExit } from "../../../lib/clerk/server";
import { clerkEnabled } from "../../../lib/clerk/mode";
import { accountOwner } from "../../../lib/supabase/identity";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { configuration, connect, json, sameSite } from "../../../lib/supabase/server";
import { recent } from "../../../lib/supabase/recent";
async function handleDELETE(req: NextRequest) {
    const config = configuration(),
        key = process.env.SUPABASE_SECRET_KEY;
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const denied = await admit(req, config, "delete");
    if (denied) return denied;
    if (!key) return json({ error: "disabled" }, 503);
    const input = await readObject(req);
    if (input instanceof Response) return input;
    if (
        typeof input.owner !== "string" ||
        typeof input.revision !== "number" ||
        Object.keys(input).length !== 3 ||
        input.confirmation !== "DELETE" ||
        !Number.isSafeInteger(input.revision) ||
        input.revision < 0
    )
        return json({ error: "confirmation" }, 400);
    if (clerkEnabled)
        return clerkExit(config, input.owner, input.revision).catch(() =>
            json({ error: "retry" }, 503),
        );
    const { client, commit, options } = connect(req, config);
    try {
        const token = (await client.auth.getSession()).data.session?.access_token;
        if (!token) return json({ error: "session" }, 401);
        const { data, error } = await client.auth.getUser(token);
        if (error || !data.user) return json({ error: "session" }, 401);
        const owner = await accountOwner(client);
        if (owner !== input.owner) return json({ error: "session" }, 401);
        if (!recent(req.cookies.get("subtotal-recent")?.value ?? "", token, key))
            return commit(json({ error: "reauth" }, 403));
        const admin = createClient(config.url, key, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
                detectSessionInUrl: false,
            },
            global: {
                fetch: (url, init) =>
                    fetch(url, {
                        ...init,
                        cache: "no-store",
                        signal: AbortSignal.timeout(12000),
                    }),
            },
        });
        const lock = await admin.rpc("subtotal_begin_exit", {
            actor: owner,
            expected: input.revision,
        });
        if (lock.error || lock.data !== true)
            return json(
                { error: lock.error ? "retry" : "changed" },
                lock.error ? 503 : 409,
            );
        const result = await admin.auth.admin.deleteUser(data.user.id);
        if (result.error) return json({ error: "pending" }, 503);
        const response = json({ state: "deleted" });
        for (const { name } of req.cookies.getAll())
            if (
                name.startsWith("subtotal-auth") ||
                name === "subtotal-recent" ||
                name === "subtotal-return"
            )
                response.cookies.set(name, "", { ...options, maxAge: 0 });
        return response;
    } catch {
        return json({ error: "retry" }, 503);
    }
}

export const DELETE = monitored("account", handleDELETE);
