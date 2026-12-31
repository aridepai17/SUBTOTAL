import { expect, it, vi } from "vitest";
import { probe, stagingProbe } from "../../scripts/uptime";
const site = "https://subtotal-example.vercel.app";
it("probes health and the page without redirects", async () => {
    const request = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ status: "ok", service: "subtotal" }))
        .mockResolvedValueOnce(
            new Response("<title>Subtotal</title>", {
                headers: { "Content-Type": "text/html" },
            }),
        );
    await probe(site, request);
    expect(request.mock.calls.map(([url]) => url)).toEqual([
        site + "/api/health",
        site + "/",
    ]);
    expect(request.mock.calls[0][1].redirect).toBe("error");
});
it("rejects unexpected destinations and false positives", async () => {
    const request = vi.fn();
    for (const bad of [
        "",
        site + "/",
        site + ".example.org",
        "http://localhost:3000",
        "https://foo@subtotal.vercel.app",
    ])
        await expect(probe(bad, request)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(Response.json({ status: "ok" }));
    await expect(probe(site, request)).rejects.toThrow();
    request
        .mockResolvedValueOnce(Response.json({ status: "ok", service: "subtotal" }))
        .mockResolvedValueOnce(new Response("Login", { status: 403 }));
    await expect(probe(site, request)).rejects.toThrow();
});

function stagingRequest(state = "guest", sessionStatus = 200, originStatus = 400) {
    return vi
        .fn()
        .mockResolvedValueOnce(Response.json({ status: "ok", service: "subtotal" }))
        .mockResolvedValueOnce(
            new Response("<title>Subtotal</title>", {
                headers: { "Content-Type": "text/html" },
            }),
        )
        .mockResolvedValueOnce(
            Response.json(
                { state },
                {
                    status: sessionStatus,
                    headers: { "Cache-Control": "private, no-store" },
                },
            ),
        )
        .mockResolvedValueOnce(Response.json({ error: "origin" }, { status: 403 }))
        .mockResolvedValueOnce(
            Response.json({ error: "request" }, { status: originStatus }),
        );
}

it("checks a configured staging session and both origin decisions without credentials", async () => {
    const request = stagingRequest();
    await stagingProbe(site, request);
    expect(request.mock.calls.map(([url]) => url)).toEqual([
        site + "/api/health",
        site + "/",
        site + "/auth/session",
        site + "/auth/session",
        site + "/auth/session",
    ]);
    expect(request.mock.calls[3][1]).toMatchObject({
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: {
            Origin: "https://outside.invalid",
            "Content-Type": "application/json",
        },
        body: "{}",
    });
    expect(request.mock.calls[4][1].headers.Origin).toBe(site);
});

it("rejects disabled auth, unavailable sessions and an incorrect deployed origin", async () => {
    for (const request of [
        stagingRequest("disabled"),
        stagingRequest("unavailable", 503),
        stagingRequest("guest", 200, 403),
        stagingRequest("guest", 200, 503),
    ])
        await expect(stagingProbe(site, request)).rejects.toThrow();
});
