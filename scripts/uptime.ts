import { pathToFileURL } from "node:url";
export async function probe(origin: string, request: typeof fetch = fetch) {
    if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/.test(origin))
        throw Error(
            "Set SUBTOTAL_MONITOR_ORIGIN to a Vercel HTTPS origin without a trailing slash.",
        );
    const options: RequestInit = {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
    };
    const health = await request(origin + "/api/health", options);
    if (
        health.status !== 200 ||
        !health.headers.get("content-type")?.includes("application/json")
    )
        throw Error("Health request failed");
    const result = await health.json();
    if (result.status !== "ok" || result.service !== "subtotal")
        throw Error("Unexpected health response");
    const home = await request(origin + "/", options);
    if (
        home.status !== 200 ||
        !home.headers.get("content-type")?.includes("text/html") ||
        !(await home.text()).includes("Subtotal")
    )
        throw Error("Homepage unavailable");
}
// Run explicitly for a configured staging deployment, not on every hourly probe.
export async function stagingProbe(origin: string, request: typeof fetch = fetch) {
    await probe(origin, request);
    const options: RequestInit = {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
        credentials: "omit",
    };
    const session = await request(origin + "/auth/session", options);
    if (
        session.status !== 200 ||
        !session.headers.get("content-type")?.includes("application/json") ||
        !session.headers.get("cache-control")?.includes("no-store") ||
        (await session.json()).state !== "guest"
    )
        throw Error("Guest session unavailable; check Clerk and Supabase configuration.");
    // An empty object cannot revoke a session. This checks the origin guard and
    // deployed rate limiter without credentials or an account mutation.
    for (const [source, expected] of [
        ["https://outside.invalid", 403],
        [origin, 400],
    ] as const) {
        const response = await request(origin + "/auth/session", {
            ...options,
            method: "POST",
            headers: { Origin: source, "Content-Type": "application/json" },
            body: "{}",
        });
        if (response.status !== expected)
            throw Error("Session origin or rate limiter check failed.");
        if (!(await response.json()).error) throw Error("Unexpected session rejection.");
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const mode = process.argv.slice(2);
        if (mode.length > 1 || (mode.length === 1 && mode[0] !== "--staging"))
            throw Error("Use node scripts/uptime.ts [--staging]");
        const staging = mode[0] === "--staging";
        await (staging ? stagingProbe : probe)(process.env.SUBTOTAL_MONITOR_ORIGIN ?? "");
        console.log(
            staging
                ? "Subtotal health, homepage, guest session and origin checks passed"
                : "Subtotal health and homepage passed",
        );
    } catch {
        // Do not print response bodies, headers, URLs or provider errors.
        console.error(
            "Subtotal check failed. Verify the Vercel origin, deployment access, health endpoint, homepage and staging session configuration.",
        );
        process.exitCode = 1;
    }
}
