import { monitored } from "../../../../lib/observability/server";
import { Webhook } from "standardwebhooks";
import { z } from "zod";
import { readBytes } from "../../../../lib/security/requests";
import { json } from "../../../../lib/supabase/server";
import { database, rpc } from "../../../../lib/mail/server";

const event = z.object({
    type: z.enum([
        "email.sent",
        "email.delivered",
        "email.delivery_delayed",
        "email.bounced",
        "email.complained",
        "email.suppressed",
        "email.failed",
    ]),
    created_at: z.iso.datetime({ offset: true }),
    data: z.object({
        email_id: z.uuid(),
        tags: z.object({ subtotal_delivery: z.uuid() }),
    }),
});
async function handlePOST(req: Request) {
    const key = process.env.RESEND_WEBHOOK_SECRET;
    if (!key?.startsWith("whsec_")) return json({ error: "disabled" }, 503);
    const bytes = await readBytes(req, 262144);
    if (bytes instanceof Response) return bytes;
    const id = req.headers.get("svix-id") ?? "";
    if (!id || id.length > 200) return json({ error: "signature" }, 400);
    let verified: unknown;
    try {
        verified = new Webhook(key).verify(bytes, {
            "webhook-id": id,
            "webhook-timestamp": req.headers.get("svix-timestamp") ?? "",
            "webhook-signature": req.headers.get("svix-signature") ?? "",
        });
    } catch {
        return json({ error: "signature" }, 400);
    }
    const parsed = event.safeParse(verified);
    if (!parsed.success) return json({ ignored: true });
    const { data, type, created_at } = parsed.data;
    try {
        await rpc(database(), "mail_record", {
            p_tag: data.tags.subtotal_delivery,
            p_provider: data.email_id,
            p_event: id,
            p_kind: type.slice(6),
            p_at: created_at,
        });
        return json({ ok: true });
    } catch {
        return json({ error: "unavailable" }, 503);
    }
}

export const POST = monitored("resend", handlePOST);
