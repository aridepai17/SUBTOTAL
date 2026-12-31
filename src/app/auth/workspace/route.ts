import { monitored } from "../../../lib/observability/server";
import { admit, readObject, limited } from "../../../lib/security/requests";
import { clerkAccount } from "../../../lib/clerk/server";
import { NextResponse } from "next/server";
import { clerkEnabled } from "../../../lib/clerk/mode";
import { accountOwner } from "../../../lib/supabase/identity";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { configuration, connect, json, sameSite } from "../../../lib/supabase/server";
import { command, id, workspace } from "../../../domain/schema";

const request = z.strictObject({
    owner: id,
    zone: workspace.shape.timeZone,
    commands: z.array(command).min(1).optional(),
});

async function handlePOST(req: NextRequest) {
    const config = configuration();
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const denied = await admit(req, config, "workspace");
    if (denied) return denied;
    const raw = await readObject(req, 2097152);
    if (raw instanceof Response) return raw;
    if (Array.isArray(raw.commands) && raw.commands.length > 500)
        return json({ error: "size" }, 413);
    const input = request.safeParse(raw);
    if (!input.success) return json({ error: "request" }, 400);
    const { owner, zone, commands } = input.data;
    if (
        commands?.some(
            (c) =>
                c.type === "restoreGuest" ||
                c.type === "managePlans" ||
                c.workspaceId !== commands[0].workspaceId,
        )
    )
        return json({ error: "request" }, 400);
    let commit = (response: NextResponse) => response;
    try {
        const verified = clerkEnabled
            ? await clerkAccount(config)
            : await legacyAccount(req, config);
        if (!verified || verified.owner !== owner) return json({ error: "session" }, 401);
        const { client } = verified;
        if ("commit" in verified) commit = verified.commit;
        let status = 200;
        if (commands) {
            const result = await client.rpc("subtotal_batch", { commands });
            if (result.error) {
                if (result.error.code === "PT429") return commit(limited(60));
                if (result.error.code === "P0001") status = 409;
                else
                    return commit(
                        json(
                            { error: "write" },
                            result.error.code === "22023" ? 400 : 503,
                        ),
                    );
            }
        }
        let read = await client.rpc("subtotal_snapshot");
        if (!commands && !read.error && read.data === null) {
            const opened = await client.rpc("subtotal_open", {
                p_currency: "USD",
                p_zone: zone,
            });
            if (opened.error) throw opened.error;
            read = await client.rpc("subtotal_snapshot");
        }
        if (read.error) throw read.error;
        const { deletionPending, ...snapshot } = read.data;
        const w = workspace.parse(snapshot);
        if (w.context.kind !== "account" || w.context.ownerId !== owner) throw Error();
        const response = json(w, status);
        if (deletionPending === true)
            response.headers.set("Subtotal-Deletion", "pending");
        return commit(response);
    } catch {
        return commit(json({ error: "unavailable" }, 503));
    }
}

async function legacyAccount(
    req: NextRequest,
    config: NonNullable<ReturnType<typeof configuration>>,
) {
    const { client, commit } = connect(req, config);
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return { client, commit, owner: await accountOwner(client) };
}

export const POST = monitored("workspace", handlePOST);
