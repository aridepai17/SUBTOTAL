import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { json, type configuration } from "../supabase/server";

const limits = {
    start: 10,
    callback: 30,
    session: 240,
    workspace: 180,
    events: 60,
    exit: 20,
    delete: 5,
};
type Scope = keyof typeof limits;
type Config = NonNullable<ReturnType<typeof configuration>>;
const local = new Map<Scope, { minute: number; hits: number }>();

export function limited(seconds: number) {
    const response = json({ error: "limit", seconds }, 429);
    response.headers.set("Retry-After", String(seconds));
    return response;
}

export async function admit(req: Request, config: Config, scope: Scope) {
    const ceiling = limits[scope];
    // Never use an arbitrary forwarded address on a direct connection.
    if (config.site.startsWith("http://") && !process.env.VERCEL) {
        const now = Math.floor(Date.now() / 1000);
        const minute = Math.floor(now / 60);
        const current = local.get(scope);
        const hits = current?.minute === minute ? current.hits + 1 : 1;
        local.set(scope, { minute, hits });
        // Loopback fixtures share one process across all browser contexts.
        const budget = config.url.startsWith("http://") ? ceiling * 10 : ceiling;
        return hits > budget ? limited(60 - (now % 60)) : null;
    }
    const key = process.env.SUPABASE_SECRET_KEY;
    const address =
        process.env.VERCEL === "1" ? req.headers.get("x-vercel-forwarded-for") : "shared";
    if (!key || !address || (process.env.VERCEL === "1" && !isIP(address)))
        return json({ error: "unavailable" }, 503);
    const hash = createHmac("sha256", key)
        .update(scope + ":" + address)
        .digest("hex");
    try {
        const response = await fetch(config.url + "/rest/v1/rpc/subtotal_take", {
            method: "POST",
            headers: { apikey: key, "Content-Type": "application/json" },
            body: JSON.stringify({ bucket_key: "http:" + hash, ceiling_count: ceiling }),
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(4000),
        });
        if (response.ok) {
            const seconds: unknown = await response.json();
            if (seconds === 0) return null;
            if (
                typeof seconds === "number" &&
                Number.isInteger(seconds) &&
                seconds > 0 &&
                seconds <= 60
            )
                return limited(seconds);
        }
    } catch {
        /* Do not expose provider errors or retry an uncertain increment. */
    }
    return json({ error: "unavailable" }, 503);
}

export async function readBytes(req: Request, max: number) {
    const encoding = req.headers.get("content-encoding");
    if (encoding && encoding.toLowerCase() !== "identity")
        return json({ error: "encoding" }, 415);
    const length = req.headers.get("content-length");
    if (length !== null && !/^\d+$/.test(length)) return json({ error: "length" }, 400);
    if (Number(length) > max) return json({ error: "size" }, 413);
    const reader = req.body?.getReader();
    if (!reader) return json({ error: "request" }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > max) {
                void reader.cancel().catch(() => {});
                return json({ error: "size" }, 413);
            }
            chunks.push(value);
        }
        return Buffer.concat(chunks, size);
    } catch {
        return json({ error: "request" }, 400);
    } finally {
        reader.releaseLock();
    }
}
export async function readObject(req: Request, max = 4096) {
    const body = await readBytes(req, max);
    if (body instanceof Response) return body;
    try {
        const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
        if (data && typeof data === "object" && !Array.isArray(data))
            return data as Record<string, unknown>;
    } catch {
        /* Invalid JSON or UTF-8. */
    }
    return json({ error: "request" }, 400);
}
