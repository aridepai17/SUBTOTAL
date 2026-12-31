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
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        await probe(process.env.SUBTOTAL_MONITOR_ORIGIN ?? "");
        console.log("Subtotal health and homepage passed");
    } catch {
        console.error(
            "Subtotal check failed. Verify the Vercel origin, deployment access, health endpoint and homepage.",
        );
        process.exitCode = 1;
    }
}
