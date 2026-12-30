import { afterEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { admit, readBytes, readObject } from "../../src/lib/security/requests";
import { POST } from "../../src/app/auth/workspace/route";

const rpc = vi.hoisted(() => vi.fn());
const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
vi.mock("../../src/lib/clerk/mode", () => ({ clerkEnabled: true }));
vi.mock("../../src/lib/clerk/server", () => ({
    clerkAccount: async () => ({ owner, client: { rpc } }),
}));
const config = {
    site: "https://app.example",
    url: "https://db.example",
    key: "sb_publishable_test",
};
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    rpc.mockReset();
});
function post(body: BodyInit, headers: Record<string, string> = {}) {
    return new Request("https://app.example", { method: "POST", body, headers });
}
test("counts encoded bytes even when the reported length is absent or short", async () => {
    const body = '{"a":"é"}';
    const size = new TextEncoder().encode(body).length;
    expect(await readObject(post(body), size)).toEqual({ a: "é" });
    expect(await readObject(post(body), size - 1)).toMatchObject({ status: 413 });
    expect(
        await readBytes(post(body, { "content-length": "1" }), size - 1),
    ).toMatchObject({ status: 413 });
    expect(
        await readBytes(post(body, { "content-encoding": "gzip" }), size),
    ).toMatchObject({ status: 415 });
    expect(await readObject(post(new Uint8Array([255])))).toMatchObject({ status: 400 });
    expect(await readObject(post("[]"))).toMatchObject({ status: 400 });
});
test("returns Retry-After and resets per route on the minute", async () => {
    vi.stubEnv("VERCEL", undefined);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:10Z"));
    const local = { ...config, site: "http://localhost:3000" };
    for (let i = 0; i < 5; i++) expect(await admit(post(""), local, "delete")).toBeNull();
    const blocked = await admit(
        post("", { "x-forwarded-for": "192.0.2.1" }),
        local,
        "delete",
    );
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe("50");
    expect(await admit(post(""), local, "session")).toBeNull();
    vi.advanceTimersByTime(50000);
    expect(await admit(post(""), local, "delete")).toBeNull();
});
test("uses scoped opaque buckets and rejects untrusted or unavailable counters", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("SUPABASE_SECRET_KEY", "fixture-only");
    const fetcher = vi
        .fn()
        .mockResolvedValueOnce(Response.json(0))
        .mockResolvedValueOnce(Response.json(17))
        .mockRejectedValueOnce(Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    expect(
        await admit(post("", { "x-forwarded-for": "192.0.2.1" }), config, "start"),
    ).toMatchObject({ status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
    const req = post("", { "x-vercel-forwarded-for": "192.0.2.1" });
    expect(await admit(req, config, "start")).toBeNull();
    const result = await admit(req, config, "session");
    expect(result?.status).toBe(429);
    expect(result?.headers.get("retry-after")).toBe("17");
    expect(await admit(req, config, "start")).toMatchObject({ status: 503 });
    const keys = fetcher.mock.calls.map(([, init]) => JSON.parse(init.body).bucket_key);
    expect(keys[0]).toMatch(/^http:[a-f0-9]{64}$/);
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[0]).toBe(keys[2]);
});
function workspaceRequest(data: object) {
    vi.stubEnv("VERCEL", undefined);
    const origin = "http://localhost:3000";
    vi.stubEnv("SUBTOTAL_ORIGIN", origin);
    vi.stubEnv("SUPABASE_URL", config.url);
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", config.key);
    return POST(
        new NextRequest(origin + "/auth/workspace", {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ owner, zone: "UTC", ...data }),
        }),
    );
}
const cmd = {
    schemaVersion: 1,
    type: "setCurrency",
    currency: "USD",
    expectedRevision: 0,
    operationId: other,
    workspaceId: owner,
};
test("blocks another owner and mixed workspace batches before any workspace RPC", async () => {
    expect((await workspaceRequest({ owner: other })).status).toBe(401);
    expect((await workspaceRequest({ owner: other, commands: [cmd] })).status).toBe(401);
    expect(
        (await workspaceRequest({ commands: [cmd, { ...cmd, workspaceId: other }] }))
            .status,
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
});
test("does not fetch a snapshot after a database throttle", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "PT429" } });
    const result = await workspaceRequest({ commands: [cmd] });
    expect(result.status).toBe(429);
    expect(result.headers.get("retry-after")).toBe("60");
    expect(rpc).toHaveBeenCalledTimes(1);
});
