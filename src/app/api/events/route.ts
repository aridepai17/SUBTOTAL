import { z } from "zod";
import { screens, browserEvents } from "../../../lib/observability/events";
import { record } from "../../../lib/observability/server";
import { configuration, sameSite, json } from "../../../lib/supabase/server";
import { admit, readObject } from "../../../lib/security/requests";

const input = z.strictObject({ kind: z.enum(browserEvents), area: z.enum(screens) });
export async function POST(req: Request) {
    if (process.env.SUBTOTAL_OBSERVABILITY !== "true")
        return json({ error: "disabled" }, 404);
    const config = configuration();
    if (!config || !sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const empty = () =>
        new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1")
        return empty();
    const raw = await readObject(req, 128);
    if (raw instanceof Response) return raw;
    const parsed = input.safeParse(raw);
    if (!parsed.success) return json({ error: "event" }, 400);
    if (
        parsed.data.kind === "view"
            ? process.env.NEXT_PUBLIC_SUBTOTAL_ANALYTICS !== "true"
            : process.env.NEXT_PUBLIC_SUBTOTAL_TELEMETRY !== "true"
    )
        return empty();
    const denied = await admit(req, config, "events");
    if (denied) return denied;
    record(parsed.data);
    return empty();
}
