import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { POST } from "../../src/app/api/events/route";
import { record, monitored, serverArea } from "../../src/lib/observability/server";
import { onRequestError } from "../../src/instrumentation";
const site = "http://localhost:3000";
beforeEach(() => {
    vi.stubEnv("SUBTOTAL_OBSERVABILITY", "true");
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_ANALYTICS", "true");
    vi.stubEnv("SUBTOTAL_ORIGIN", site);
    vi.stubEnv("SUPABASE_URL", "http://localhost:3117");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
    vi.stubEnv("VERCEL", "");
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});
const view = { kind: "view", area: "settings" };
const post = (value: unknown, headers: Record<string, string> = {}) =>
    POST(
        new Request(site + "/api/events", {
            method: "POST",
            headers: { origin: site, "content-type": "application/json", ...headers },
            body: JSON.stringify(value),
        }),
    );
it("rejects private fields, unknown events, invalid origins and large bodies", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    expect((await post({ ...view, email: "member@example.org" })).status).toBe(400);
    expect((await post({ ...view, kind: "server_error" })).status).toBe(400);
    expect((await post({ ...view, area: "/app?key=123" })).status).toBe(400);
    expect((await post(view, { origin: "https://example.org" })).status).toBe(403);
    expect((await post("X".repeat(130))).status).toBe(413);
    expect(info).not.toHaveBeenCalled();
});
it("respects opt-outs and independent switches", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const h of ["dnt", "sec-gpc"])
        expect((await post(view, { [h]: "1" })).status).toBe(204);
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_ANALYTICS", "false");
    await post(view);
    expect(info).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_ANALYTICS", "true");
    expect((await post(view)).status).toBe(204);
    expect(info).toHaveBeenCalledTimes(1);
    vi.stubEnv("SUBTOTAL_OBSERVABILITY", "false");
    expect((await post(view)).status).toBe(404);
    record({ kind: "view", area: "home" });
    expect(info).toHaveBeenCalledTimes(1);
});
it("never records exception details, route identifiers, queries or headers", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "x".repeat(40));
    await onRequestError(
        new Error("private"),
        {
            path: "/app/subscriptions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?key=private",
            method: "GET",
            headers: { cookie: "private" },
        },
        {} as Parameters<typeof onRequestError>[2],
    );
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({
        source: "subtotal",
        area: "detail",
        kind: "server_error",
    });
    expect(serverArea("/api/reminders/unsubscribe?token=private")).toBe("unsubscribe");
    expect(serverArea("/secret")).toBe("other");
});
it("preserves responses when the logger fails and ignores expected 4xx statuses", async () => {
    const sink = vi.spyOn(console, "error").mockImplementation(() => {
        throw Error("offline");
    });
    const req = new Request(site);
    for (const status of [409, 503]) {
        const response = new Response("private", { status });
        expect(await monitored("workspace", async () => response)(req)).toBe(response);
    }
    expect(sink).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sink.mock.calls[0][0])).toMatchObject({
        area: "workspace",
        status: 503,
    });
});

it("honors browser event switches independently at collection", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const kinds = ["browser_error", "unhandled_rejection"] as const;
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_ANALYTICS", "true");
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_TELEMETRY", "false");
    expect((await post(view)).status).toBe(204);
    for (const kind of kinds)
        expect((await post({ kind, area: "settings" })).status).toBe(204);
    expect(info).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_ANALYTICS", "false");
    vi.stubEnv("NEXT_PUBLIC_SUBTOTAL_TELEMETRY", "true");
    expect((await post(view)).status).toBe(204);
    for (const kind of kinds)
        expect((await post({ kind, area: "settings" })).status).toBe(204);
    expect(info).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(2);
});
