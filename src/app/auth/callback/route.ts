import { admit } from "../../../lib/security/requests";
import { clerkEnabled } from "../../../lib/clerk/mode";
import { proof } from "../../../lib/supabase/recent";
import { NextRequest, NextResponse } from "next/server";
import { configuration, connect, privateHeaders } from "../../../lib/supabase/server";
import { destination, entry } from "../../../lib/supabase/paths";

export async function GET(req: NextRequest) {
    const config = configuration();
    const next = destination(req.cookies.get("subtotal-return")?.value);
    function redirect(path: string) {
        return new NextResponse(null, {
            status: 303,
            headers: { ...privateHeaders, Location: path },
        });
    }
    const fail = (reason: string) => redirect(entry(next) + "&reason=" + reason);
    const query = req.nextUrl.searchParams;
    if (clerkEnabled || !config) return fail("disabled");
    if (query.has("error") || query.has("error_code"))
        return fail(
            query.get("error") === "access_denied" &&
                query.get("error_code") !== "otp_expired"
                ? "cancelled"
                : "expired",
        );
    const codes = query.getAll("code");
    if (codes.length !== 1 || !codes[0].trim() || !req.cookies.has("subtotal-return"))
        return fail("expired");
    if (codes[0].length > 2048) return fail("expired");
    const denied = await admit(req, config, "callback");
    if (denied) return denied;
    try {
        const { client, commit, options } = connect(req, config);
        const { data, error } = await client.auth.exchangeCodeForSession(codes[0]);
        if (error || !data.session) return fail("expired");
        const verified = await client.auth.getUser(data.session.access_token);
        if (
            verified.error ||
            !verified.data.user ||
            verified.data.user.id !== data.session.user.id
        )
            return fail("expired");
        const response = commit(redirect(next));
        const key = process.env.SUPABASE_SECRET_KEY;
        if (key) {
            const until = Date.now() + 600000;
            response.cookies.set(
                "subtotal-recent",
                until + "." + proof(data.session.access_token, until, key),
                { ...options, maxAge: 600 },
            );
        }
        response.cookies.set("subtotal-return", "", { ...options, maxAge: 0 });
        return response;
    } catch {
        return fail("retry");
    }
}
