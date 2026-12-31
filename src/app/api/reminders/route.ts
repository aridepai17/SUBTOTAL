import { monitored } from "../../../lib/observability/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { emailReminder } from "../../../domain/email-reminders";
import { id } from "../../../domain/schema";
import { admit, limited, readObject } from "../../../lib/security/requests";
import { clerkEnabled } from "../../../lib/clerk/mode";
import { clerkAccount } from "../../../lib/clerk/server";
import { configuration, json, sameSite, connect } from "../../../lib/supabase/server";
import { accountOwner } from "../../../lib/supabase/identity";

const input = z.strictObject({ owner: id, change: emailReminder.optional() });

async function legacy(
    req: NextRequest,
    config: NonNullable<ReturnType<typeof configuration>>,
) {
    const { client, commit } = connect(req, config);
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return { client, commit, owner: await accountOwner(client) };
}

async function handlePOST(req: NextRequest) {
    const config = configuration();
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const denied = await admit(req, config, "workspace");
    if (denied) return denied;
    const body = await readObject(req, 1024);
    if (body instanceof Response) return body;
    const parsed = input.safeParse(body);
    if (!parsed.success) return json({ error: "request" }, 400);
    try {
        const member = clerkEnabled
            ? await clerkAccount(config)
            : await legacy(req, config);
        if (!member || member.owner !== parsed.data.owner)
            return json({ error: "session" }, 401);
        const change = parsed.data.change;
        const { data, error } = await member.client.rpc(
            "subtotal_reminder_preferences",
            change
                ? {
                      p_enabled: change.enabled,
                      p_lead: change.lead,
                      p_version: change.version,
                  }
                : {},
        );
        const response =
            error?.code === "PT429"
                ? limited(60)
                : error?.code === "P0001"
                  ? json({ error: "changed" }, 409)
                  : error
                    ? json({ error: "unavailable" }, 503)
                    : json(emailReminder.parse(data));
        response.headers.set(
            "X-Reminder-Delivery",
            process.env.REMINDER_SEND_ENABLED === "true" ? "enabled" : "paused",
        );
        return "commit" in member ? member.commit(response) : response;
    } catch {
        return json({ error: "unavailable" }, 503);
    }
}

export const POST = monitored("reminders", handlePOST);
