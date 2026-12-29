import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { origin } from "./paths";

export const privateHeaders = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
};
export const json = (data: object, status = 200) =>
    NextResponse.json(data, { status, headers: privateHeaders });
export function configuration() {
    const site = origin(process.env.SUBTOTAL_ORIGIN);
    const url = origin(process.env.SUPABASE_URL);
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (site && url && key?.startsWith("sb_publishable_")) return { site, url, key };
}
export function sameSite(req: NextRequest, site: string) {
    return (
        req.headers.get("origin") === site &&
        req.headers.get("content-type")?.split(";")[0] === "application/json"
    );
}

// Stage cookie changes until the route has checked the provider's response.
export function connect(
    req: NextRequest,
    config: NonNullable<ReturnType<typeof configuration>>,
) {
    const options = {
        path: "/",
        secure: config.site.startsWith("https:"),
        sameSite: "lax" as const,
        httpOnly: true,
    };
    const staged = new NextResponse();
    const client = createServerClient(config.url, config.key, {
        cookieOptions: { name: "subtotal-auth", ...options },
        cookies: {
            getAll: () => req.cookies.getAll(),
            setAll(changes) {
                for (const { name, value, options: attrs } of changes) {
                    req.cookies.set(name, value);
                    staged.cookies.set(name, value, { ...attrs, ...options });
                }
            },
        },
        global: {
            fetch: (input, init) =>
                fetch(input, {
                    ...init,
                    cache: "no-store",
                    signal: AbortSignal.timeout(12000),
                }),
        },
    });
    function commit(response: NextResponse) {
        for (const cookie of staged.cookies.getAll()) response.cookies.set(cookie);
        return response;
    }
    return { client, commit, options };
}
