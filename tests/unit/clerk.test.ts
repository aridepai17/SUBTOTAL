import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { clerkAccount, clerkExit, clerkSession } from "../../src/lib/clerk/server";
import { POST } from "../../src/app/api/webhooks/clerk/route";

const m = vi.hoisted(() => ({
    auth: vi.fn(),
    getSession: vi.fn(),
    revokeSession: vi.fn(),
    deleteUser: vi.fn(),
    getUser: vi.fn(),
    create: vi.fn(),
    rpc: vi.fn(),
    admin: vi.fn(),
    verify: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({
    auth: m.auth,
    clerkClient: async () => ({ sessions: m, users: m }),
}));
vi.mock("@clerk/nextjs/webhooks", () => ({ verifyWebhook: m.verify }));
vi.mock("@supabase/supabase-js", () => ({ createClient: m.create }));
vi.mock("../../src/lib/clerk/mode", () => ({ clerkEnabled: true }));
vi.mock("../../src/lib/supabase/server", () => ({
    configuration: () => config,
    json: (body: object, status = 200) => Response.json(body, { status }),
}));

const config = {
    site: "https://subtotal.example",
    url: "https://db.example",
    key: "public",
};
const issuer = "https://clerk.example";
const owner = "485a6310-7633-4d19-b09b-998dc2c40e0b";
const subject = "user_test";
const session = { id: "sess_test", userId: subject, status: "active" };
const claims = { sub: subject, iss: issuer, azp: config.site, role: "authenticated" };
const auth = {
    sessionId: session.id,
    userId: subject,
    sessionClaims: claims,
    getToken: async () => "user-token",
};
beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("CLERK_ISSUER", issuer);
    vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", "fixture");
    vi.stubEnv("CLERK_INSTANCE_ID", "ins_test");
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    m.auth.mockResolvedValue(auth);
    m.getSession.mockResolvedValue({ ...session, createdAt: Date.now() });
    m.create.mockImplementation((_, key) => ({
        rpc: key === "public" ? m.rpc : m.admin,
    }));
    m.rpc.mockResolvedValue({ data: owner });
    m.admin.mockResolvedValue({ data: true });
    m.getUser.mockResolvedValue({
        id: subject,
        primaryEmailAddress: { emailAddress: "me@example.org" },
    });
});
afterEach(() => {
    vi.unstubAllEnvs();
});

test.each([
    { iss: "https://other.example" },
    { azp: "https://other.example" },
    { role: "anon" },
    { sub: "user_other" },
])("rejects unexpected claims %o", async (invalid) => {
    m.auth.mockResolvedValue({ ...auth, sessionClaims: { ...claims, ...invalid } });
    await expect(clerkAccount(config, true)).rejects.toThrow();
    expect(m.create).not.toHaveBeenCalled();
});
test.each([
    { userId: "user_other" },
    { status: "revoked" },
    { actor: { sub: "user_staff" } },
])("blocks invalid sessions %o", async (invalid) => {
    m.getSession.mockResolvedValue({ ...session, ...invalid });
    expect(await clerkAccount(config, true)).toBeNull();
    expect(m.create).not.toHaveBeenCalled();
});
test("keeps transport errors distinct from a missing session", async () => {
    m.getSession
        .mockRejectedValueOnce({ status: 404 })
        .mockRejectedValueOnce(Error("offline"));
    expect(await clerkAccount(config)).toBeNull();
    await expect(clerkAccount(config)).rejects.toThrow("offline");
});
test("reads an existing owner using only the member token", async () => {
    expect(await (await clerkSession(config)).json()).toEqual({
        state: "member",
        owner,
        email: "me@example.org",
    });
    expect(m.create).toHaveBeenCalledTimes(1);
    expect(m.create.mock.calls[0][1]).toBe("public");
    expect(await m.create.mock.calls[0][2].accessToken()).toBe("user-token");
});
test("provisions once and verifies the binding through RLS", async () => {
    m.rpc.mockResolvedValueOnce({ data: null });
    m.admin.mockResolvedValue({ data: owner });
    expect((await clerkAccount(config, true))?.owner).toBe(owner);
    expect(m.admin).toHaveBeenCalledWith("subtotal_clerk_provision", {
        p_subject: subject,
        p_issuer: issuer,
    });
    m.rpc.mockResolvedValue({ data: null });
    await expect(clerkAccount(config, true)).rejects.toThrow("Identity mismatch");
});
test("requires the right owner before revoking the current session", async () => {
    expect((await clerkExit(config, "other")).status).toBe(401);
    expect(m.revokeSession).not.toHaveBeenCalled();
    expect((await clerkExit(config, owner)).status).toBe(200);
    expect(m.revokeSession).toHaveBeenCalledWith(session.id);
});
test("requires fresh login and a matching revision before deletion", async () => {
    m.getSession.mockResolvedValueOnce({ ...session, createdAt: Date.now() - 600000 });
    expect((await clerkExit(config, owner, 3)).status).toBe(403);
    expect(m.admin).not.toHaveBeenCalled();
    m.admin.mockResolvedValueOnce({ data: false });
    expect((await clerkExit(config, owner, 3)).status).toBe(409);
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect((await clerkExit(config, owner, 3)).status).toBe(200);
    expect(m.admin).toHaveBeenCalledWith("subtotal_begin_exit", {
        actor: owner,
        expected: 3,
    });
    expect(m.deleteUser).toHaveBeenCalledWith(subject);
    expect(m.admin).toHaveBeenLastCalledWith("subtotal_clerk_retire", {
        p_subject: subject,
        p_issuer: issuer,
    });
});
test("webhook rejects invalid signatures and wrong instances and retries cleanup errors", async () => {
    const req = () =>
        new NextRequest("https://subtotal.example/api/webhooks/clerk", {
            method: "POST",
            body: "{}",
        });
    const event = {
        type: "user.deleted",
        instance_id: "ins_test",
        data: { id: subject },
    };
    m.verify
        .mockRejectedValueOnce(Error())
        .mockResolvedValueOnce({ ...event, instance_id: "other" })
        .mockResolvedValue(event);
    expect((await POST(req())).status).toBe(400);
    expect((await POST(req())).status).toBe(400);
    expect(m.admin).not.toHaveBeenCalled();
    m.admin.mockResolvedValueOnce({ error: {} });
    expect((await POST(req())).status).toBe(503);
    expect((await POST(req())).status).toBe(200);
    expect(m.admin).toHaveBeenCalledWith("subtotal_clerk_retire", {
        p_subject: subject,
        p_issuer: issuer,
    });
});

test("returns the verified member's display name and Clerk photo", async () => {
    m.getUser.mockResolvedValueOnce({
        id: subject,
        firstName: "Alex",
        lastName: "River",
        hasImage: true,
        imageUrl: "https://img.clerk.com/avatar",
    });
    expect(await (await clerkSession(config)).json()).toEqual({
        state: "member",
        owner,
        name: "Alex River",
        photo: "https://img.clerk.com/avatar",
    });
});
test.each([
    [false, "https://img.clerk.com/default"],
    [true, "https://img.clerk.com.example.org/avatar"],
])("omits generated and external avatars (%s, %s)", async (hasImage, imageUrl) => {
    m.getUser.mockResolvedValueOnce({ id: subject, hasImage, imageUrl });
    expect(await (await clerkSession(config)).json()).toEqual({ state: "member", owner });
});
