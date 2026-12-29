import type { NextRequest } from "next/server";
import { configuration, connect, json, sameSite } from "../../../lib/supabase/server";
import { workspace } from "../../../domain/schema";

export async function GET(req: NextRequest) {
    const config = configuration();
    if (!config) return json({ state: "disabled" });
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
        if (req.nextUrl.searchParams.has("account")) {
            const result = await client.rpc("subtotal_snapshot");
            const snapshot = workspace.nullable().safeParse(result.data);
            if (
                result.error ||
                !snapshot.success ||
                (snapshot.data &&
                    (snapshot.data.context.kind !== "account" ||
                        snapshot.data.context.ownerId !== data.user.id))
            )
                return commit(json({ state: "cloud-error" }));
        }
        return commit(json({ state: "member" }));
    } catch {
        return commit(json({ state: "unavailable" }, 503));
    }
}

export async function POST(req: NextRequest) {
    const config = configuration();
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const { client, commit, options } = connect(req, config);
    try {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) return json({ error: "retry" }, 503);
        const response = commit(json({ state: "guest" }));
        for (const { name } of req.cookies.getAll())
            if (name.startsWith("subtotal-auth") || name === "subtotal-return")
                response.cookies.set(name, "", { ...options, maxAge: 0 });
        return response;
    } catch {
        return json({ error: "retry" }, 503);
    }
}
