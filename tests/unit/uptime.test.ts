import { expect, it, vi } from "vitest";
import { probe } from "../../scripts/uptime";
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
