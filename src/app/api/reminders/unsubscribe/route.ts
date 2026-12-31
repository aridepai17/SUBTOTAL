import { monitored } from "../../../../lib/observability/server";
import { z } from "zod";
import { database, rpc } from "../../../../lib/mail/server";
import { readBytes } from "../../../../lib/security/requests";
import { privateHeaders } from "../../../../lib/supabase/server";

function page(content: string, status = 200) {
    return new Response(
        `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Subtotal reminders</title><body style="font:18px/1.5 system-ui;margin:10vh auto;padding:24px;max-width:480px"><main><h1>Subtotal</h1>${content}</main></body></html>`,
        {
            status,
            headers: {
                ...privateHeaders,
                "Content-Type": "text/html; charset=utf-8",
                "X-Robots-Tag": "noindex",
                "Content-Security-Policy":
                    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
            },
        },
    );
}
export function GET() {
    return page(
        '<p>Turn off all renewal and trial reminder emails?</p><form method="post"><button name="List-Unsubscribe" value="One-Click" style="background:black;color:white;padding:14px 20px;font:inherit">Unsubscribe</button></form>',
    );
}
async function handlePOST(req: Request) {
    const token = z.uuid().safeParse(new URL(req.url).searchParams.get("token"));
    if (!token.success) return page("Invalid link.", 400);
    const bytes = await readBytes(req, 4096);
    if (bytes instanceof Response) return bytes;
    try {
        const form = await new Response(new Uint8Array(bytes), {
            headers: { "Content-Type": req.headers.get("content-type") ?? "" },
        }).formData();
        if (form.get("List-Unsubscribe") !== "One-Click")
            return page("Invalid confirmation.", 400);
    } catch {
        return page("Invalid confirmation.", 400);
    }
    try {
        await rpc(database(), "mail_stop", { p_key: token.data });
        return page(
            "<p>If this link was current, reminder emails have been turned off. You can review your preferences in Settings.</p>",
        );
    } catch {
        return page("Could not update reminders. Please try again.", 503);
    }
}

export const POST = monitored("unsubscribe", handlePOST);
