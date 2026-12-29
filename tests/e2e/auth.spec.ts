import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
const user = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
};
let challenge = "",
    sent = "",
    cloudError = false,
    deny = false,
    used = false;
let verification: "valid" | "error" | "different" = "valid";
let verificationRequests = 0;
const callback = "http://127.0.0.1:3100/auth/callback";
const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1:3117");
    let body = "";
    for await (const chunk of req) body += chunk;
    const data = JSON.parse(body || "{}");
    function reply(value: unknown, status = 200) {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(value));
    }
    if (
        url.pathname === "/auth/v1/otp" &&
        url.searchParams.get("redirect_to") === callback
    ) {
        if (data.email === "slow@example.org")
            return reply({ message: "Try again in 90 seconds" }, 429);
        challenge = data.code_challenge;
        sent = data.email;
        return reply({});
    }
    if (
        url.pathname === "/auth/v1/authorize" &&
        url.searchParams.get("provider") === "google" &&
        url.searchParams.get("redirect_to") === callback
    ) {
        challenge = url.searchParams.get("code_challenge") ?? "";
        res.writeHead(302, {
            location: callback + (deny ? "?error=access_denied" : "?code=fresh"),
        });
        return res.end();
    }
    if (
        url.pathname === "/auth/v1/token" &&
        url.searchParams.get("grant_type") === "pkce" &&
        !used &&
        data.auth_code === "fresh" &&
        challenge &&
        createHash("sha256").update(data.code_verifier).digest("base64url") === challenge
    ) {
        used = true;
        return reply({
            user,
            access_token: "fixture-access",
            refresh_token: "fixture-refresh",
            expires_in: 3600,
            token_type: "bearer",
        });
    }
    if (req.headers.authorization === "Bearer fixture-access") {
        if (url.pathname === "/auth/v1/user") {
            verificationRequests++;
            if (verification === "error")
                return reply({ message: "Verification failed" }, 403);
            return reply(
                verification === "different"
                    ? { ...user, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }
                    : user,
            );
        }
        if (url.pathname === "/auth/v1/logout") return reply({});
        if (url.pathname === "/rest/v1/rpc/subtotal_snapshot")
            return cloudError ? reply({ message: "offline" }, 400) : reply(null);
    }
    reply({ message: "expired" }, 400);
});
test.beforeAll(async () => {
    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(3117, "127.0.0.1", resolve);
    });
});
test.afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
});
test.beforeEach(() => {
    sent = challenge = "";
    deny = used = cloudError = false;
    verification = "valid";
    verificationRequests = 0;
});
test("email requires verification and restores the requested page", async ({
    page,
    context,
}) => {
    await page.goto("/sign-in?next=/app/settings");
    const email = page.getByLabel("Email address");
    await email.fill("bad");
    await page.getByText("Send sign-in link").click();
    await expect(email).toBeFocused();
    await expect(page.locator("main").getByRole("alert")).toContainText("valid");
    await email.fill("person@example.org");
    await page.getByText("Send sign-in link").click();
    await expect(page.getByText("Check your email")).toBeVisible();
    expect(sent).toBe("person@example.org");
    await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
    expect(await (await page.request.get("/auth/session")).json()).toEqual({
        state: "guest",
    });
    await page.getByText("Change email").click();
    await expect(email).toHaveValue(sent);
    await page.goto("/auth/callback?code=fresh&next=//example.org");
    await expect(page).toHaveURL(/\/app\/settings$/);
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
    expect(
        (await context.cookies()).some((c) => c.name === "subtotal-auth" && c.httpOnly),
    ).toBeTruthy();
    await page.reload();
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
    await page.locator(".shell-sign").click();
    await page.getByText("Sign out").click();
    await expect(page).toHaveURL("http://127.0.0.1:3100/");
    await page.goto("/auth/callback?code=fresh");
    await expect(page.locator("main").getByRole("alert")).toContainText("already used");
    expect(await (await page.request.get("/auth/session")).json()).toEqual({
        state: "guest",
    });
});
test("Google denial preserves intent and cloud failure offers retry", async ({
    page,
}) => {
    await page.goto("/sign-in?next=/app/insights");
    deny = true;
    await page.getByText("Continue with Google").click();
    await expect(page.locator("main").getByRole("alert")).toContainText("cancelled");
    await expect(page.getByText("Continue as guest")).toBeVisible();
    deny = false;
    cloudError = true;
    await page.getByText("Continue with Google").click();
    await expect(page).toHaveURL(/\/app\/insights$/);
    await expect(page.getByText(/Couldn’t load your account/)).toBeVisible();
    cloudError = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
});
test("denies forged state and wrong-origin requests", async ({ page }) => {
    const denied = await page.request.post("/auth/start", {
        headers: { origin: "https://example.org" },
        data: { provider: "google" },
    });
    expect(denied.status()).toBe(403);
    for (const query of ["?signedIn=true", "?code=invalid", "?error_code=otp_expired"]) {
        await page.goto("/auth/callback" + query);
        await expect(page).toHaveURL(/sign-in\?next=%2Fapp&reason=expired$/);
        await expect(page.getByText("Continue as guest")).toBeVisible();
    }
});
test("compact sign-in keeps sample data separate and respects rate limits", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/sign-in?sample=1");
    await expect(page.locator("aside")).toBeHidden();
    await expect(page.getByText(/Demo subscriptions/)).toBeVisible();
    await expect(page.locator(".sign")).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await page.getByLabel("Email address").fill("slow@example.org");
    await page.getByText("Send sign-in link").click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Too many");
    await expect(
        page.getByRole("button", { name: /Resend in (90|89|88)s/ }),
    ).toBeDisabled();
    await expect(page.getByLabel("Email address")).toBeEditable();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test("a rejected exchange with a pending verifier never sets a session", async ({
    page,
    context,
}) => {
    await page.goto("/sign-in?next=https%3A%2F%2Fexample.org");
    await page.getByLabel("Email address").fill("expired@example.org");
    await page.getByText("Send sign-in link").click();
    await expect(page.getByText("Check your email")).toBeVisible();
    expect(
        decodeURIComponent(
            (await context.cookies()).find((c) => c.name === "subtotal-return")?.value ??
                "",
        ),
    ).toBe("/app");
    await page.goto("/auth/callback?code=expired");
    await expect(page).toHaveURL(/sign-in\?next=%2Fapp&reason=expired$/);
    await expect(page.getByLabel("Email address")).toBeEditable();
    expect(await (await page.request.get("/auth/session")).json()).toEqual({
        state: "guest",
    });
});

test("restored sign-in releases the Google navigation lock", async ({ page }) => {
    await page.goto("/sign-in?next=/app/insights");
    const google = page.getByRole("button", { name: "Continue with Google" });
    const email = page.getByLabel("Email address");
    const send = page.getByRole("button", { name: "Send sign-in link" });
    await email.fill("person@example.org");

    // A 204 leaves the existing document intact, including its pending React
    // state. Deliver the same persisted pageshow event as a BFCache restoration
    // without depending on the browser's cache eligibility or automation flags.
    await page.route("http://127.0.0.1:3117/auth/v1/authorize?*", (route) =>
        route.fulfill({ status: 204 }),
    );
    const outbound = page.waitForResponse((response) =>
        response.url().startsWith("http://127.0.0.1:3117/auth/v1/authorize?"),
    );
    await google.click({ noWaitAfter: true });
    await outbound;
    await expect(page.getByRole("button", { name: "Connecting…" })).toBeDisabled();
    await expect(send).toBeDisabled();

    await page.evaluate(() =>
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })),
    );
    await expect(send).toBeDisabled();
    await page.evaluate(() =>
        window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    await expect(google).toBeEnabled();
    await expect(send).toBeEnabled();
    await expect(email).toHaveValue("person@example.org");
    await expect(email).toBeEditable();

    // Merely resetting pending is insufficient: start() must also release busy.
    await send.click();
    await expect(page.getByText("Check your email")).toBeVisible();
    expect(sent).toBe("person@example.org");
});

for (const failure of ["error", "different"] as const) {
    test(`successful exchange with ${failure} user verification commits no session cookies`, async ({
        page,
        context,
    }) => {
        verification = failure;
        await page.goto("/sign-in?next=/app/settings");
        await page.getByLabel("Email address").fill("person@example.org");
        await page.getByText("Send sign-in link").click();
        await expect(page.getByText("Check your email")).toBeVisible();
        expect(challenge).not.toBe("");

        const response = await page.request.get("/auth/callback?code=fresh", {
            maxRedirects: 0,
        });
        expect(used).toBe(true);
        expect(verificationRequests).toBe(1);
        expect(response.status()).toBe(303);
        expect(response.headers()["location"]).toBe(
            "/sign-in?next=%2Fapp%2Fsettings&reason=expired",
        );
        expect(
            response
                .headersArray()
                .filter(({ name }) => name.toLowerCase() === "set-cookie"),
        ).toEqual([]);
        expect(
            (await context.cookies()).filter(({ name }) =>
                /^subtotal-auth(\.\d+)?$/.test(name),
            ),
        ).toEqual([]);

        await page.goto(response.headers()["location"]);
        await expect(page.locator("main").getByRole("alert")).toContainText(
            "invalid, expired or already used",
        );
        await expect(
            page.getByRole("button", { name: "Continue with Google" }),
        ).toBeEnabled();
        expect(await (await page.request.get("/auth/session")).json()).toEqual({
            state: "guest",
        });
    });
}
