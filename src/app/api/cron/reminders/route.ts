import { monitored, record } from "../../../../lib/observability/server";
import { timingSafeEqual } from "node:crypto";
import { database, settings, send } from "../../../../lib/mail/server";
import { json } from "../../../../lib/supabase/server";

export const maxDuration = 60;
async function handlePOST(req: Request) {
    const secret = process.env.REMINDER_CRON_SECRET;
    if (!secret || secret.length < 32) return json({ error: "disabled" }, 503);
    const supplied = Buffer.from(req.headers.get("authorization") ?? "");
    const expected = Buffer.from("Bearer " + secret);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
        return json({ error: "unauthorized" }, 401);
    if (process.env.REMINDER_SEND_ENABLED !== "true") return json({ enabled: false });
    try {
        const config = settings();
        const db = database();
        const counts = { accepted: 0, retry: 0, failed: 0, stale: 0 };
        const until = Date.now() + 15000;
        for (let i = 0; i < 20 && Date.now() < until; i++) {
            const outcome = await send(db, config);
            if (outcome === "empty") break;
            counts[outcome]++;
            if (outcome === "retry") break;
        }
        if (counts.failed) record({ kind: "mail_failed", area: "worker" });
        if (counts.retry) record({ kind: "mail_retry", area: "worker" });
        return json(counts);
    } catch {
        return json({ error: "unavailable" }, 503);
    }
}

export const POST = monitored("worker", handlePOST);
