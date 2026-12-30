import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import { POST as run } from "../../src/app/api/cron/reminders/route";
import { POST as webhook } from "../../src/app/api/webhooks/resend/route";
import { GET, POST as unsubscribe } from "../../src/app/api/reminders/unsubscribe/route";
import { message } from "../../src/lib/mail/template";

const auth = vi.hoisted(() => ({ clerkEnabled: true }));
vi.mock("../../src/lib/clerk/mode", () => auth);
const key = "whsec_" + Buffer.alloc(32, 3).toString("base64");
const secret = "a".repeat(40);
const job = { id: crypto.randomUUID(), lease: crypto.randomUUID() };
const ctx = {
    name: "Rock & <img src=x>",
    token: crypto.randomUUID(),
    tag: crypto.randomUUID(),
    received: false,
    trial: true,
    renewal: "2027-01-02",
    issuer: "https://clerk.example.org",
    subject: "user_Example",
};
const provider = crypto.randomUUID();
const site = "https://subtotal.example.org";
const db = "https://db.example.org";
const worker = (token = secret) =>
    run(
        new Request(site + "/api/cron/reminders", {
            method: "POST",
            headers: { authorization: "Bearer " + token },
        }),
    );
const calls: string[] = [];
const requests: Record<string, unknown>[] = [];
const results = new Map<string, unknown>();
const sendEmail = vi.fn<(...args: [RequestInit]) => Promise<Response>>();
beforeEach(() => {
    auth.clerkEnabled = true;
    for (const [name, value] of Object.entries({
        SUBTOTAL_ORIGIN: site,
        SUPABASE_URL: db,
        SUPABASE_SECRET_KEY: "sb_secret_fixture",
        CLERK_ISSUER: ctx.issuer,
        CLERK_SECRET_KEY: "sk_test_fixture",
        REMINDER_CRON_SECRET: secret,
        REMINDER_SEND_ENABLED: "true",
        RESEND_API_KEY: "re_fixture",
        RESEND_FROM: "alerts@example.org",
        RESEND_WEBHOOK_SECRET: key,
    }))
        vi.stubEnv(name, value);
    calls.length = 0;
    requests.length = 0;
    results.clear();
    sendEmail.mockReset().mockResolvedValue(Response.json({ id: provider }));
    results.set("mail_context", ctx);
    results.set("profile", {
        id: ctx.subject,
        primary_email_address_id: "primary",
        email_addresses: [
            { id: "other", email_address: "other@example.org" },
            {
                id: "primary",
                email_address: "verified@example.org",
                verification: { status: "verified" },
            },
        ],
    });
    vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
            const url = String(input);
            if (url === "https://api.resend.com/emails") {
                calls.push("send");
                return sendEmail(init);
            }
            if (url === "https://api.clerk.com/v1/users/" + ctx.subject) {
                calls.push("profile");
                return Response.json(results.get("profile"));
            }
            if (url.startsWith(db + "/auth/v1/admin/users/"))
                return Response.json(results.get("legacy"));
            if (!url.startsWith(db + "/rest/v1/rpc/subtotal_"))
                throw Error("Unexpected destination");
            const name = url.split("subtotal_")[1];
            calls.push(name);
            requests.push(JSON.parse(String(init.body)));
            if (name === "reminder_claim")
                return Response.json(calls.length === 1 ? [job] : []);
            if (results.get(name) === "down")
                return Response.json({ message: "down" }, { status: 400 });
            return Response.json(results.has(name) ? results.get(name) : true);
        }),
    );
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

it("requires worker authorization, explicit opt-in and HTTPS before claiming", async () => {
    expect((await worker("wrong")).status).toBe(401);
    vi.stubEnv("REMINDER_SEND_ENABLED", "false");
    expect(await (await worker()).json()).toEqual({ enabled: false });
    vi.stubEnv("REMINDER_SEND_ENABLED", "true");
    vi.stubEnv("SUBTOTAL_ORIGIN", "http://localhost:3000");
    expect((await worker()).status).toBe(503);
    expect(calls).toEqual([]);
});
it("sends only to the verified primary address after the final lease check", async () => {
    expect(await (await worker()).json()).toMatchObject({ accepted: 1 });
    expect(calls).toEqual([
        "reminder_claim",
        "mail_context",
        "profile",
        "mail_begin",
        "reminder_ready",
        "send",
        "mail_record",
        "reminder_finish",
        "reminder_claim",
    ]);
    const init = sendEmail.mock.calls[0][0];
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe(job.id);
    const payload = JSON.parse(String(init.body));
    expect(payload.to).toEqual(["verified@example.org"]);
    expect(payload.html).toContain("Rock &amp; &lt;img src=x&gt;");
    expect(payload.text).toContain("first charge is scheduled for 2 January 2027");
    expect(payload.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(payload.tags[0].value).toBe(ctx.tag);
    expect(requests).toContainEqual({ p_tag: ctx.tag, p_provider: provider });
    expect(message({ ...ctx, trial: false }, site, "a@b.com", "c@d.com").text).toContain(
        "scheduled to renew",
    );
});
it("rejects unverified identities and skips revoked leases", async () => {
    results.set("profile", {
        id: ctx.subject,
        primary_email_address_id: "a",
        email_addresses: [{ id: "a", email_address: "fake@example.org" }],
    });
    expect(await (await worker()).json()).toMatchObject({ failed: 1 });
    expect(sendEmail).not.toHaveBeenCalled();
});
it("checks consent again after the profile lookup", async () => {
    results.set("reminder_ready", false);
    expect(await (await worker()).json()).toMatchObject({ stale: 1 });
    expect(sendEmail).not.toHaveBeenCalled();
});
it("supports confirmed legacy accounts before Clerk cutover", async () => {
    auth.clerkEnabled = false;
    const id = crypto.randomUUID();
    results.set("mail_context", { ...ctx, issuer: null, subject: id });
    results.set("legacy", {
        id,
        email: "legacy@example.org",
        email_confirmed_at: new Date().toISOString(),
    });
    expect(await (await worker()).json()).toMatchObject({ accepted: 1 });
    expect(JSON.parse(String(sendEmail.mock.calls[0][0].body)).to).toEqual([
        "legacy@example.org",
    ]);
});
it.each([
    [403, "retry"],
    [429, "retry"],
    [500, "retry"],
    [422, "failed"],
    [409, "failed"],
] as const)("classifies provider response %i", async (status, outcome) => {
    sendEmail.mockResolvedValue(Response.json({ name: "invalid_request" }, { status }));
    expect(await (await worker()).json()).toMatchObject({ [outcome]: 1 });
    expect(requests.at(-1)?.p_result ?? requests.at(-2)?.p_result).toBe(outcome);
});
it("reuses the job key and content after an uncertain response", async () => {
    sendEmail.mockRejectedValueOnce(Error("timeout"));
    expect(await (await worker()).json()).toMatchObject({ retry: 1 });
    calls.length = 0;
    expect(await (await worker()).json()).toMatchObject({ accepted: 1 });
    const [a, b] = sendEmail.mock.calls;
    expect(b[0].headers).toEqual(a[0].headers);
    expect(b[0].body).toEqual(a[0].body);
});
it("confirms an early webhook receipt without sending again", async () => {
    results.set("mail_context", { ...ctx, received: true });
    expect(await (await worker()).json()).toMatchObject({ accepted: 1 });
    expect(sendEmail).not.toHaveBeenCalled();
});
function signed(tamper = false, age = 0) {
    const date = new Date(Date.now() - age);
    const body = JSON.stringify({
        type: "email.delivered",
        created_at: date.toISOString(),
        data: {
            email_id: provider,
            tags: { subtotal_delivery: ctx.tag },
            to: ["private@example.org"],
        },
    });
    const signature = new Webhook(key).sign("msg_test", date, body);
    return new Request(site + "/api/webhooks/resend", {
        method: "POST",
        body: tamper ? body + " " : body,
        headers: {
            "svix-id": "msg_test",
            "svix-timestamp": String(Math.floor(+date / 1000)),
            "svix-signature": signature,
        },
    });
}
it("rejects stale and modified bodies and stores only verified metadata", async () => {
    expect((await webhook(signed(true))).status).toBe(400);
    expect((await webhook(signed(false, 600000))).status).toBe(400);
    expect(calls).toEqual([]);
    expect((await webhook(signed())).status).toBe(200);
    expect(requests[0]).toEqual({
        p_tag: ctx.tag,
        p_provider: provider,
        p_event: "msg_test",
        p_kind: "delivered",
        p_at: expect.any(String),
    });
    results.set("mail_record", "down");
    expect((await webhook(signed())).status).toBe(503);
});
it("keeps GET inert and accepts only explicit unsubscribe POSTs", async () => {
    const url = site + "/api/reminders/unsubscribe?token=" + ctx.token;
    expect(GET().status).toBe(200);
    expect(
        (await unsubscribe(new Request(url, { method: "POST", body: "bad" }))).status,
    ).toBe(400);
    expect(calls).toEqual([]);
    for (const form of [new FormData(), new URLSearchParams()]) {
        form.set("List-Unsubscribe", "One-Click");
        expect(
            (await unsubscribe(new Request(url, { method: "POST", body: form }))).status,
        ).toBe(200);
    }
    expect(requests).toEqual([{ p_key: ctx.token }, { p_key: ctx.token }]);
});
