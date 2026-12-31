import { monitored } from "../../../../lib/observability/server";
import { readBytes } from "../../../../lib/security/requests";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { NextRequest } from "next/server";
import { clerkEnabled } from "../../../../lib/clerk/mode";
import { configuration, json } from "../../../../lib/supabase/server";
import { retire } from "../../../../lib/clerk/server";

async function handlePOST(req: NextRequest) {
    if (!clerkEnabled) return json({ error: "disabled" }, 404);
    const config = configuration();
    if (
        !config ||
        !process.env.CLERK_WEBHOOK_SIGNING_SECRET ||
        !process.env.CLERK_INSTANCE_ID
    )
        return json({ error: "configuration" }, 503);
    const bytes = await readBytes(req, 262144);
    if (bytes instanceof Response) return bytes;
    const signed = new NextRequest(req.url, {
        method: "POST",
        headers: req.headers,
        body: bytes,
    });
    const event = await verifyWebhook(signed).catch(() => null);
    if (!event || event.instance_id !== process.env.CLERK_INSTANCE_ID)
        return json({ error: "signature" }, 400);
    if (event.type === "user.deleted") {
        if (!event.data.id) return json({ error: "subject" }, 400);
        try {
            await retire(config, event.data.id);
        } catch {
            return json({ error: "retry" }, 503);
        }
    }
    return json({ received: true });
}

export const POST = monitored("clerk", handlePOST);
