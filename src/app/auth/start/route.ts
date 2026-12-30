import { admit, readObject, limited } from "../../../lib/security/requests";
import { clerkEnabled } from "../../../lib/clerk/mode";
import type { NextRequest } from "next/server";
import { configuration, connect, json, sameSite } from "../../../lib/supabase/server";
import { destination, emailAddress } from "../../../lib/supabase/paths";

export async function POST(req: NextRequest) {
    const config = configuration();
    if (clerkEnabled || !config) return json({ error: "disabled" }, 503);
    if (!sameSite(req, config.site)) return json({ error: "origin" }, 403);
    const denied = await admit(req, config, "start");
    if (denied) return denied;
    const input = await readObject(req);
    if (input instanceof Response) return input;
    if (input?.provider !== "email" && input?.provider !== "google")
        return json({ error: "invalid" }, 400);
    const redirectTo = config.site + "/auth/callback";
    const { client, commit, options } = connect(req, config);
    let retryAfter = 60;
    try {
        let response;
        if (input.provider === "google") {
            const { data, error } = await client.auth.signInWithOAuth({
                provider: "google",
                options: { redirectTo, skipBrowserRedirect: true },
            });
            if (error || !data.url || new URL(data.url).origin !== config.url)
                return json({ error: "provider" }, 502);
            response = json({ url: data.url });
        } else {
            const email = emailAddress.safeParse(input.email);
            if (!email.success) return json({ error: "email" }, 400);
            const until = Number(req.cookies.get("subtotal-resend")?.value);
            if (until > Date.now() && until <= Date.now() + 60000)
                return limited(Math.ceil((until - Date.now()) / 1000));
            const { error } = await client.auth.signInWithOtp({
                email: email.data,
                options: { emailRedirectTo: redirectTo },
            });
            if (error) {
                if (error.status === 429) {
                    const seconds = Number(error.message.match(/(\d+) seconds?/i)?.[1]);
                    if (seconds > 0) retryAfter = seconds;
                    return limited(retryAfter);
                }
                return json({ error: "provider" }, 502);
            }
            response = json({ seconds: 60 });
            response.cookies.set("subtotal-resend", String(Date.now() + 60000), {
                ...options,
                maxAge: 60,
            });
        }
        response.cookies.set("subtotal-return", destination(input.next), {
            ...options,
            maxAge: 3600,
        });
        return commit(response);
    } catch {
        return json({ error: "provider" }, 502);
    }
}
