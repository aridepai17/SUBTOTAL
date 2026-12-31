import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import type { Workspace, Command } from "../../src/domain/schema";
import { project } from "../../src/data/mutations";
import { demo } from "../../src/fixtures/samples";
let reminder = { enabled: false, lead: 2, version: null as string | null };
let cloud: Workspace | null = null;
const receipts = new Map<string, string>();
const user = {
    email: "person@example.org",
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
};
// Deliberately different from the provider subject, including browser queue keys.
const ownerId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
let identityUnavailable = false;
let deletions = 0;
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
    if (req.headers.apikey === "sb_secret_disposable_fixture") {
        if (url.pathname === "/auth/v1/admin/users/" + user.id && req.method === "GET")
            return reply(user);
        if (url.pathname === "/rest/v1/rpc/subtotal_begin_exit")
            return reply(data.actor === ownerId && data.expected === cloud?.revision);
        if (
            url.pathname === "/auth/v1/admin/users/" + user.id &&
            req.method === "DELETE"
        ) {
            if (++deletions === 1) return reply({ message: "retry" }, 400);
            cloud = null;
            return reply(user);
        }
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
        if (url.pathname === "/rest/v1/rpc/subtotal_owner")
            return reply(identityUnavailable ? null : ownerId);
        if (url.pathname === "/rest/v1/rpc/subtotal_reminder_preferences") {
            if (data.p_enabled !== undefined) {
                if (data.p_version !== reminder.version)
                    return reply({ code: "P0001", message: "stale" }, 400);
                reminder = {
                    enabled: data.p_enabled,
                    lead: data.p_lead,
                    version: crypto.randomUUID(),
                };
            }
            return reply(reminder);
        }
        if (url.pathname === "/rest/v1/rpc/subtotal_snapshot")
            return cloudError
                ? reply({ message: "offline" }, 400)
                : reply(deletions && cloud ? { ...cloud, deletionPending: true } : cloud);
        if (url.pathname === "/rest/v1/rpc/subtotal_open") {
            cloud ??= {
                schemaVersion: 1,
                context: { kind: "account", ownerId },
                id: crypto.randomUUID(),
                revision: 0,
                currency: "USD",
                timeZone: data.p_zone,
                trackingStart: "2026-12-29",
                preferences: { weekStartsOn: "sunday", dateFormat: "iso", alertDays: 3 },
                plans: [],
            };
            return reply(cloud.id);
        }
        if (url.pathname === "/rest/v1/rpc/subtotal_batch" && cloud) {
            for (const c of data.commands as Command[]) {
                const prior = receipts.get(c.operationId);
                if (prior === JSON.stringify(c)) continue;
                if (prior || c.expectedRevision !== cloud.revision)
                    return reply({ code: "P0001" }, 400);
                cloud = project(cloud, c);
                receipts.set(c.operationId, JSON.stringify(c));
            }
            return reply(cloud.revision);
        }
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
    reminder = { enabled: false, lead: 2, version: null };
    deletions = 0;
    cloud = null;
    receipts.clear();
    sent = challenge = "";
    deny = used = cloudError = false;
    verification = "valid";
    identityUnavailable = false;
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
    await page.getByRole("menuitem", { name: "Sign out" }).click();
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

test("defer and decline, import once after a lost response and sync another browser", async ({
    page,
    context,
    browser,
}) => {
    test.setTimeout(60000);
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("2.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Cloud/ })).toBeVisible();
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("person@example.org");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.reload();
    await page.getByText("Keep my account list only").click();
    await page.reload();
    await expect(page.getByText("Review browser list")).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(cloud?.plans).toEqual([]);
    const other = await browser.newContext({
        storageState: { cookies: await context.cookies(), origins: [] },
    });
    try {
        const second = await other.newPage();
        await second.goto("http://127.0.0.1:3100/app/subscriptions");
        await expect(second.getByText("No subscriptions yet")).toBeVisible();
        await page.getByText("Review browser list").click();
        let writes = 0;
        await page.route("**/auth/workspace", async (route) => {
            if (!route.request().postDataJSON().commands) return route.continue();
            const response = await route.fetch();
            if (++writes === 1) return route.abort();
            return route.fulfill({ response });
        });
        await page.getByText("Add them to my account").click();
        await expect(dialog).toBeHidden();
        expect(writes).toBe(2);
        expect(receipts.size).toBe(1);
        expect(cloud?.plans).toHaveLength(1);
        await second.evaluate(() => window.dispatchEvent(new Event("online")));
        await expect(second.getByRole("link", { name: /Cloud/ })).toBeVisible();
        await page.getByText("Review browser list").click();
        await expect(dialog).toContainText("Same origin");
        await page.getByText("Use account version").click();
        await page.getByText("Add them to my account").click();
        await expect(dialog).toBeHidden();
        expect(writes).toBe(2);

        // Simulate two similar records added on another device with no exact origin.
        const first = {
            ...cloud!.plans[0],
            originId: crypto.randomUUID(),
            notes: "Personal account",
        };
        const secondPlan = {
            ...first,
            id: crypto.randomUUID(),
            originId: crypto.randomUUID(),
            notes: "Family account",
        };
        cloud = { ...cloud!, revision: cloud!.revision + 1, plans: [first, secondPlan] };
        await page.getByText("Review browser list").click();
        await expect(dialog).toContainText("Several similar subscriptions");
        await expect(dialog).toContainText("Personal account");
        await expect(dialog).toContainText("Family account");
        await expect(dialog.getByText("Use browser version")).toHaveCount(0);
        await dialog.getByRole("radio", { name: "Keep both", exact: true }).check();
        await dialog.getByText("Add them to my account").click();
        await expect(dialog).toBeHidden();
        expect(cloud.plans).toHaveLength(3);
        expect(cloud.plans.slice(0, 2)).toEqual([first, secondPlan]);
    } finally {
        await other.close();
    }
});

test("temporary session failure keeps the open plan and gates writes until verified", async ({
    page,
}) => {
    test.setTimeout(60000);
    await page.goto("/sign-in?next=/app/subscriptions");
    await page.getByText("Continue with Google").click();
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Pending cloud");
    await page.getByText("Continue with custom service").click();
    const price = page.getByLabel(/Monthly price/);
    await price.fill("8.99");
    let unavailable = true;
    await page.route("**/auth/session", (route) =>
        unavailable
            ? route.fulfill({ status: 503, json: { state: "unavailable" } })
            : route.continue(),
    );
    let writes = 0;
    const payloads: unknown[] = [];
    await page.route("**/auth/workspace", async (route) => {
        const commands = route.request().postDataJSON().commands;
        if (!commands) return route.continue();
        writes++;
        payloads.push(commands);
        const response = await route.fetch();
        if (writes <= 2) return route.abort();
        return route.fulfill({ response });
    });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
    await expect(price).toHaveValue("8.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByText(/Could not save/)).toBeVisible();
    expect(writes).toBe(0);
    unavailable = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
    await expect(price).toHaveValue("8.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByText(/Could not save/)).toBeVisible();
    expect(writes).toBe(2);
    expect(cloud?.plans).toHaveLength(1);
    // Let the repository see the committed revision before the explicit retry.
    const refreshed = page.waitForResponse(
        (response) =>
            response.url().endsWith("/auth/workspace") &&
            !response.request().postDataJSON().commands &&
            response.ok(),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await refreshed;
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Pending cloud/ })).toBeVisible();
    expect(writes).toBe(3);
    expect(payloads).toEqual([payloads[0], payloads[0], payloads[0]]);
    expect(cloud?.plans).toHaveLength(1);
});

for (const scenario of ["cancellation", "restart", "committed"] as const) {
    test(`lifecycle retry safely handles an edited ${scenario} request`, async ({
        page,
    }) => {
        test.setTimeout(60000);
        await page.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
        await page.goto("/sign-in?next=/app/subscriptions");
        await page.getByText("Continue with Google").click();
        await expect(page.getByText("No subscriptions yet")).toBeVisible();
        await page.getByRole("button", { name: "Add subscription" }).click();
        await page.getByLabel("Service", { exact: true }).fill("Retry service");
        await page.getByText("Continue with custom service").click();
        await page.getByLabel(/Monthly price/).fill("8.99");
        await page.getByText("Save subscription").click();
        await page.getByRole("link", { name: /Retry service/ }).click();
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        await button("Mark as cancelled").click();
        const dialog = page.getByRole("dialog");
        const cancellationDate = page.getByLabel("First day without billing");
        if (scenario === "restart") {
            await cancellationDate.fill("2026-12-29");
            await button("Confirm cancellation").click();
            await expect(dialog).toBeHidden();
            await button("Restart").click();
            await page.getByLabel("Restart date").fill("2027-01-10");
            await page.getByLabel(/New price/).fill("10");
        } else {
            await cancellationDate.fill("2027-01-10");
        }

        const revision = cloud!.revision;
        const writes: Command[][] = [];
        await page.route("**/auth/workspace", async (route) => {
            const commands = route.request().postDataJSON().commands as
                Command[] | undefined;
            if (!commands) return route.continue();
            writes.push(commands);
            if (writes.length <= 2) {
                if (scenario === "committed") await route.fetch();
                return route.abort();
            }
            return route.continue();
        });
        const confirm = button(
            scenario === "restart" ? "Confirm restart" : "Confirm cancellation",
        );
        await confirm.click();
        await expect(dialog.getByText(/Could not save/)).toBeVisible();
        expect(writes).toHaveLength(2);
        expect(writes[0]).toEqual(writes[1]);
        expect(cloud!.revision).toBe(revision + (scenario === "committed" ? 1 : 0));

        if (scenario === "restart") await page.getByLabel(/New price/).fill("12");
        else await cancellationDate.fill("2027-01-11");

        if (scenario === "committed") {
            // The original request committed but both responses were lost.
            // An edited request must not replace it using a new ID.
            await confirm.click();
            await expect(
                dialog.getByText(/An earlier save or another change/),
            ).toBeVisible();
            await expect(confirm).toBeDisabled();
            expect(writes).toHaveLength(2);
            // Restore the original action to confirm its persisted receipt.
            await cancellationDate.fill("2027-01-10");
            await expect(page.getByText(/Signed in ·/)).toBeVisible();
            await expect(confirm).toBeEnabled();
            await confirm.click();
            await expect(dialog).toBeHidden();
            expect(writes).toHaveLength(3);
            expect(writes[2]).toEqual(writes[0]);
            expect(cloud!.plans[0].lifecycle.at(-1)?.startsOn).toBe("2027-01-10");
        } else {
            await confirm.click();
            await expect(dialog).toBeHidden();
            expect(writes).toHaveLength(3);
            expect(writes[2][0].operationId).not.toBe(writes[0][0].operationId);
            expect(writes[2][0].expectedRevision).toBe(writes[0][0].expectedRevision);
            // A late delivery of the abandoned request must lose the revision race.
            const delayed = await page.request.post("/auth/workspace", {
                headers: { origin: "http://127.0.0.1:3100" },
                data: { owner: ownerId, zone: cloud!.timeZone, commands: writes[0] },
            });
            expect(delayed.status()).toBe(409);

            if (scenario === "restart")
                expect(cloud!.plans[0].prices.at(-1)?.amountMinor).toBe(1200);
            else expect(cloud!.plans[0].lifecycle.at(-1)?.startsOn).toBe("2027-01-11");
        }
        expect(cloud!.revision).toBe(revision + 1);
    });
}

for (const scenario of ["deleted", "changed", "expired", "lost", "recreated"] as const) {
    test(`reconcile two offline edits after reconnect · ${scenario}`, async ({
        page,
        context,
    }) => {
        test.setTimeout(60000);
        await page.goto("/sign-in?next=/app/subscriptions");
        await page.getByText("Continue with Google").click();
        await expect(page.getByText("No subscriptions yet")).toBeVisible();
        await page.getByRole("button", { name: "Add subscription" }).click();
        await page.getByLabel("Service", { exact: true }).fill("Offline test");
        await page.getByText("Continue with custom service").click();
        await page.getByLabel(/Monthly price/).fill("8.99");
        await page.getByText("Save subscription").click();
        await page.getByRole("link", { name: /Offline test/ }).click();
        await expect(page.locator("h1")).toHaveText("Offline test");
        const initial = cloud!;
        const plan = initial.plans[0];
        await context.setOffline(true);
        await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
        for (const name of ["First draft", "Last draft"]) {
            await page.getByText("Edit subscription", { exact: true }).click();
            await page.getByLabel("Service", { exact: true }).fill(name);
            await page.getByText("Save changes", { exact: true }).click();
            await expect(page.locator("h1")).toHaveText(name);
        }
        await expect(page.getByText(/2 pending changes/)).toBeVisible();
        expect(cloud).toEqual(initial);
        if (scenario === "expired") {
            const cookies = await context.cookies();
            await context.clearCookies();
            await context.setOffline(false);
            await page.goto("/app/subscriptions");
            await expect(page.getByText("No subscriptions yet")).toBeVisible();
            expect(cloud).toEqual(initial);
            const other = crypto.randomUUID();
            let foreignWrites = 0;
            await page.route("**/auth/session", (route) =>
                route.fulfill({ json: { state: "member", owner: other } }),
            );
            await page.route("**/auth/workspace", (route) => {
                if (route.request().postDataJSON().commands) foreignWrites++;
                return route.fulfill({
                    json: {
                        ...initial,
                        id: other,
                        context: { kind: "account", ownerId: other },
                        plans: [],
                        revision: 0,
                    },
                });
            });
            await page.reload();
            await expect(page.getByText(/Signed in ·/)).toBeVisible();
            await expect(page.getByText("No subscriptions yet")).toBeVisible();
            await expect(page.getByText(/pending changes/)).toHaveCount(0);
            expect(foreignWrites).toBe(0);
            await page.unroute("**/auth/session");
            await page.unroute("**/auth/workspace");
            await context.addCookies(cookies);
            await page.reload();
        } else {
            if (scenario === "lost") {
                let attempts = 0;
                await page.route("**/auth/workspace", async (route) => {
                    if (route.request().postDataJSON().commands && ++attempts <= 2) {
                        await route.fetch();
                        return route.abort();
                    }
                    return route.continue();
                });
            } else {
                cloud = {
                    ...initial,
                    revision: initial.revision + 1,
                    plans:
                        scenario === "deleted" || scenario === "recreated"
                            ? []
                            : [
                                  {
                                      ...plan,
                                      name: "Remote version",
                                      revision: initial.revision + 1,
                                  },
                              ],
                };
            }
            await context.setOffline(false);
        }
        if (scenario === "expired" || scenario === "lost") {
            if (scenario === "lost") {
                await expect(page.getByText(/Sync interrupted/)).toBeVisible();
                await page.reload();
            }
            await expect.poll(() => cloud?.plans[0]?.name).toBe("Last draft");
            expect(cloud!.revision).toBe(initial.revision + 2);
            await expect(
                page.getByRole("region", { name: "Pending changes" }),
            ).toHaveCount(0);
            return;
        }
        await expect(page.getByText("Review changes before syncing")).toBeVisible();
        await page.reload();
        await expect(page.getByText("First draft", { exact: true })).toBeVisible();
        if (scenario === "recreated") {
            await page.getByText("Recreate subscription").click();
            await expect(page.getByText("Last draft", { exact: true })).toBeVisible();
            const recreated = cloud!.plans[0];
            expect(recreated.id).not.toBe(plan.id);
            await page.getByText("Use my version").click();
            await expect.poll(() => cloud?.plans[0]?.name).toBe("Last draft");
            expect(cloud!.plans).toHaveLength(1);
            expect(cloud!.plans[0].id).toBe(recreated.id);
            return;
        }
        if (scenario === "deleted") expect(cloud!.plans).toHaveLength(0);
        else expect(cloud!.plans[0].name).toBe("Remote version");
        await page.getByText("Discard this edit").click();
        await expect(page.getByText("Last draft", { exact: true })).toBeVisible();
        if (scenario === "deleted") expect(cloud!.plans).toHaveLength(0);
        else expect(cloud!.plans[0].name).toBe("Remote version");
        await page
            .getByText(
                scenario === "deleted" ? "Recreate subscription" : "Use my version",
            )
            .click();
        await expect.poll(() => cloud?.plans[0]?.name).toBe("Last draft");
        expect(cloud!.plans).toHaveLength(1);
        expect(cloud!.plans[0].id === plan.id).toBe(scenario === "changed");
    });
}

test("discarded offline preferences restore the account revision in Settings", async ({
    page,
    context,
}) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const date = page.getByLabel("Date format");
    const lead = page.getByLabel("Reminder lead");
    await expect(date).toHaveValue("iso");
    await context.setOffline(true);
    await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
    await date.selectOption("day-first");
    await expect(page.getByText(/1 pending change ·/)).toBeVisible();
    await lead.selectOption("7");
    await expect(page.getByText(/2 pending changes/)).toBeVisible();

    const remote: Workspace = {
        ...cloud!,
        revision: cloud!.revision + 1,
        preferences: { ...cloud!.preferences, dateFormat: "month-first", alertDays: 3 },
    };
    cloud = remote;
    await context.setOffline(false);
    await expect(page.getByText("Review changes before syncing")).toBeVisible();
    await expect(date).toHaveValue("month-first");
    await expect(lead).toHaveValue("3");
    await page.getByRole("button", { name: "Discard this edit" }).click();
    await expect(page.getByText(/1 pending change ·/)).toBeVisible();
    await page.getByRole("button", { name: "Discard this edit" }).click();
    await expect(page.getByRole("region", { name: "Pending changes" })).toHaveCount(0);
    await expect(date).toHaveValue("month-first");
    await expect(lead).toHaveValue("3");
    expect(cloud).toEqual(remote);

    await lead.selectOption("5");
    await expect.poll(() => cloud?.preferences.alertDays).toBe(5);
    expect(cloud!.revision).toBe(remote.revision + 1);
    await expect(lead).toHaveValue("5");
});

for (const messaging of [true, false]) {
    test(`offline tabs reconcile shared edits ${messaging ? "through notifications" : "after a stale save"}`, async ({
        page,
        context,
    }) => {
        if (!messaging)
            await context.addInitScript(() => {
                Object.defineProperty(window, "BroadcastChannel", {
                    configurable: true,
                    value: undefined,
                });
            });
        await page.goto("/sign-in?next=/app/settings");
        await page.getByText("Continue with Google").click();
        await expect(page.getByLabel("Date format")).toHaveValue("iso");
        const second = await context.newPage();
        await second.goto("/app/settings");
        const date = second.getByLabel("Date format");
        const lead = second.getByLabel("Reminder lead");
        await expect(date).toHaveValue("iso");
        const initial = cloud!;
        await context.setOffline(true);
        await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
        await expect(second.getByText(/Your drafts are kept/)).toBeVisible();

        await page.getByLabel("Date format").selectOption("day-first");
        await expect(page.getByText(/1 pending change ·/)).toBeVisible();
        if (!messaging) {
            await expect(date).toHaveValue("iso");
            await lead.selectOption("7");
            await expect(second.getByText(/Could not save/)).toBeVisible();
            await expect(lead).toHaveValue("3");
        }
        await expect(date).toHaveValue("day-first");
        await expect(second.getByText(/1 pending change ·/)).toBeVisible();
        await lead.selectOption("7");
        await expect(second.getByText(/2 pending changes/)).toBeVisible();
        if (messaging) {
            await expect(page.getByLabel("Reminder lead")).toHaveValue("7");
        } else {
            await page.evaluate(() =>
                document.dispatchEvent(new Event("visibilitychange")),
            );
        }
        expect(cloud).toEqual(initial);

        await context.setOffline(false);
        await expect
            .poll(() => cloud?.preferences)
            .toEqual({
                ...initial.preferences,
                dateFormat: "day-first",
                alertDays: 7,
            });
        expect(cloud!.revision).toBe(initial.revision + 2);
        await expect(second.getByRole("region", { name: "Pending changes" })).toHaveCount(
            0,
        );
        await second.close();
    });
}

test("a stale offline plan editor can reopen at the queued revision", async ({
    page,
    context,
}) => {
    await context.addInitScript(() => {
        Object.defineProperty(window, "BroadcastChannel", {
            configurable: true,
            value: undefined,
        });
    });
    await page.goto("/sign-in?next=/app/subscriptions");
    await page.getByText("Continue with Google").click();
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Offline editor");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("8.99");
    await page.getByText("Save subscription").click();
    await page.getByRole("link", { name: /Offline editor/ }).click();
    await expect(page.locator("h1")).toHaveText("Offline editor");
    const initial = cloud!;
    const second = await context.newPage();
    await second.goto(page.url());
    await expect(second.locator("h1")).toHaveText("Offline editor");

    await context.setOffline(true);
    await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
    await expect(second.getByText(/Your drafts are kept/)).toBeVisible();
    await second.getByText("Edit subscription", { exact: true }).click();
    await second.getByLabel("Service", { exact: true }).fill("Stale draft");
    await page.getByText("Edit subscription", { exact: true }).click();
    await page.getByLabel("Service", { exact: true }).fill("First edit");
    await page.getByText("Save changes", { exact: true }).click();
    await expect(page.locator("h1")).toHaveText("First edit");

    await second.getByText("Save changes", { exact: true }).click();
    await expect(second.getByText(/Reopen the latest version/)).toBeVisible();
    await expect(second.getByLabel("Service", { exact: true })).toHaveValue(
        "Stale draft",
    );
    await second.getByRole("button", { name: "Close", exact: true }).click();
    await second.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(second.locator("h1")).toHaveText("First edit");
    await second.getByText("Edit subscription", { exact: true }).click();
    await expect(second.getByLabel("Service", { exact: true })).toHaveValue("First edit");
    await second.getByLabel("Service", { exact: true }).fill("Second edit");
    await second.getByText("Save changes", { exact: true }).click();
    await expect(second.locator("h1")).toHaveText("Second edit");
    await expect(second.getByText(/2 pending changes/)).toBeVisible();
    expect(cloud).toEqual(initial);

    await context.setOffline(false);
    await expect.poll(() => cloud?.plans[0]?.name).toBe("Second edit");
    expect(cloud!.revision).toBe(initial.revision + 2);
});

test("account exit rejects stale verification and retries provider cleanup", async ({
    page,
    context,
}) => {
    test.setTimeout(60000);
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    const confirm = page.getByRole("button", { name: "Permanently delete account" });
    await expect(confirm).toBeDisabled();
    const cookies = await context.cookies();
    await context.clearCookies({ name: "subtotal-recent" });
    await page.getByLabel("Type DELETE").fill("DELETE");
    await confirm.click();
    await expect(page.getByText(/Sign out, then sign back/)).toBeVisible();
    expect(deletions).toBe(0);
    await context.addCookies(cookies.filter((c) => c.name === "subtotal-recent"));
    await confirm.click();
    await expect(page.getByText(/Deletion pending/)).toBeVisible();
    expect(deletions).toBe(1);
    expect(cloud).toBeTruthy();
    await page.reload();
    await expect(page.getByText(/Account deletion is pending/)).toBeVisible();
    await page.getByRole("button", { name: "Resume deletion" }).click();
    await page.getByLabel("Type DELETE").fill("DELETE");
    await page.getByRole("button", { name: "Retry deletion" }).click();
    await expect(page).toHaveURL("http://127.0.0.1:3100/");
    expect(deletions).toBe(2);
    expect(cloud).toBeNull();
    expect(await (await page.request.get("/auth/session")).json()).toEqual({
        state: "guest",
    });
});

test("account exit keeps guest history across clear, sign-out, Back and a second tab", async ({
    page,
    context,
}) => {
    test.setTimeout(60000);
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Music");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("2.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Music/ })).toBeVisible();
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await page.getByText("Add them to my account").click();
    await expect(page.getByRole("dialog")).toBeHidden();
    const prefs = cloud!.preferences;
    const download = page.waitForEvent("download");
    await page.getByText("Export account JSON").click();
    await download;
    await page.getByRole("button", { name: "Clear list", exact: true }).click();
    await page.getByText("Confirm clear").click();
    await expect(page.getByText("Account list cleared.")).toBeVisible();
    expect(cloud!.plans).toEqual([]);
    expect(cloud!.preferences).toEqual(prefs);
    const peer = await context.newPage();
    await peer.goto("/app/settings");
    await expect(peer.getByText("Account data", { exact: true })).toBeVisible();
    await page.goto("/app/subscriptions");
    await page.goto("/app/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("http://127.0.0.1:3100/");
    await expect(peer.getByText("Guest workspace", { exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("link", { name: /Music/ })).toBeVisible();
    await expect(page.getByText(/Signed in ·/)).toHaveCount(0);
    expect(
        await page.evaluate(() =>
            Object.keys(localStorage).filter(
                (k) =>
                    k.startsWith("subtotal.lastExport.") ||
                    k.startsWith("subtotal-import:"),
            ),
        ),
    ).toEqual([]);
});

test("account exit protects edits queued after discard confirmation opens", async ({
    page,
    context,
}) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const date = page.getByLabel("Date format");
    await expect(date).toHaveValue("iso");
    await context.setOffline(true);
    await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
    await date.selectOption("day-first");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText(/Sync or resolve/)).toBeVisible();
    await page.getByText("Discard pending edits").click();
    await page.getByLabel("Reminder lead").selectOption("7");
    await expect(page.getByText(/2 pending changes/)).toBeVisible();
    await page.getByText("Confirm discard").click();
    await expect(page.getByText(/Could not discard/)).toBeVisible();
    await page.getByText("Discard pending edits").click();
    await page.getByText("Confirm discard").click();
    await expect(date).toHaveValue("iso");
    await expect(page.getByText(/2 pending changes/)).toHaveCount(0);
});

for (const succeeds of [true, false]) {
    test(`account exit ${succeeds ? "rejects" : "retains"} an offline edit waiting on the sign-out lock`, async ({
        page,
        context,
    }) => {
        test.setTimeout(60000);
        await page.goto("/sign-in?next=/app/settings");
        await page.getByText("Continue with Google").click();
        await expect(page.getByLabel("Date format")).toHaveValue("iso");
        const initial = structuredClone(cloud!);

        const peer = await context.newPage();
        // Keep the peer mounted even after logout to test the durable guard
        // independently of the timing of the UI's exit notifications.
        await peer.addInitScript(() => {
            Object.defineProperty(window, "BroadcastChannel", { value: undefined });
            window.addEventListener(
                "storage",
                (event) => {
                    if (event.key === "subtotal-exit") event.stopImmediatePropagation();
                },
                true,
            );
        });
        await peer.goto("/app/settings");
        const date = peer.getByLabel("Date format");
        await expect(date).toHaveValue("iso");
        await peer.evaluate(() => {
            Object.defineProperty(navigator, "onLine", {
                configurable: true,
                value: false,
            });
            window.dispatchEvent(new Event("offline"));
        });
        await expect(peer.getByText(/Your drafts are kept/)).toBeVisible();

        let release!: () => void;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        await page.route("**/auth/session", async (route) => {
            if (route.request().method() !== "POST") return route.continue();
            await held;
            if (succeeds) return route.continue();
            await route.fulfill({ status: 503, json: { error: "retry" } });
        });
        try {
            const logout = page.waitForRequest(
                (request) =>
                    request.url().endsWith("/auth/session") &&
                    request.method() === "POST",
            );
            await page.getByRole("button", { name: "Sign out" }).click();
            await logout;
            await date.selectOption("day-first");
            await expect
                .poll(() =>
                    peer.evaluate(
                        async (owner) =>
                            (await navigator.locks.query()).pending?.some(
                                (lock) => lock.name === "subtotal-sync-" + owner,
                            ),
                        ownerId,
                    ),
                )
                .toBe(true);
        } finally {
            release();
        }

        if (succeeds) {
            await expect(page).toHaveURL("http://127.0.0.1:3100/");
            await expect(peer.getByText(/Could not save/)).toBeVisible();
            await expect(date).toHaveValue("iso");
        } else {
            await expect(page.getByText(/Couldn’t sign out/)).toBeVisible();
            await expect(peer.getByText(/1 pending change ·/)).toBeVisible();
            await expect(date).toHaveValue("day-first");
        }
        const queued = await peer.evaluate(
            (owner) =>
                new Promise<number>((resolve, reject) => {
                    const open = indexedDB.open("subtotal-member-outbox", 1);
                    open.onerror = () => reject(open.error);
                    open.onsuccess = () => {
                        const db = open.result;
                        const request = db
                            .transaction("pending")
                            .objectStore("pending")
                            .get(owner);
                        request.onerror = () => reject(request.error);
                        request.onsuccess = () =>
                            resolve(request.result?.items.length ?? 0);
                        db.close();
                    };
                }),
            ownerId,
        );
        expect(queued).toBe(succeeds ? 0 : 1);
        expect(cloud).toEqual(initial);
        await peer.close();
        if (succeeds) {
            used = false;
            await page.goto("/sign-in?next=/app/settings");
            await page.getByText("Continue with Google").click();
            await expect(page.getByLabel("Date format")).toHaveValue("iso");
            await expect(page.getByText(/Signed in ·/)).toBeVisible();
            expect(cloud).toEqual(initial);
            // A fresh repository for the same owner can still save.
            await page.getByLabel("Date format").selectOption("month-first");
            await expect.poll(() => cloud?.preferences.dateFormat).toBe("month-first");
        }
    });
}

test("verified provider identity is not the workspace owner", async ({ page }) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await expect(page.getByText(/Signed in ·/)).toBeVisible();
    const session = await page.request.get("/auth/session");
    expect(await session.json()).toMatchObject({ state: "member", owner: ownerId });
    const before = structuredClone(cloud);
    const headers = { origin: "http://127.0.0.1:3100" };
    const input = { owner: user.id, zone: "UTC" };
    expect(
        (await page.request.post("/auth/workspace", { headers, data: input })).status(),
    ).toBe(401);
    expect(
        (await page.request.post("/auth/session", { headers, data: input })).status(),
    ).toBe(401);
    expect(
        (
            await page.request.delete("/api/account", {
                headers,
                data: {
                    owner: user.id,
                    confirmation: "DELETE",
                    revision: cloud!.revision,
                },
            })
        ).status(),
    ).toBe(401);
    identityUnavailable = true;
    const unavailable = await page.request.get("/auth/session");
    expect(unavailable.status()).toBe(503);
    expect(await unavailable.json()).toEqual({ state: "unavailable" });
    expect(
        (
            await page.request.post("/auth/workspace", {
                headers,
                data: { ...input, owner: ownerId },
            })
        ).status(),
    ).toBe(503);
    identityUnavailable = false;
    expect((await page.request.get("/auth/session")).status()).toBe(200);
    expect(cloud).toEqual(before);
    expect(deletions).toBe(0);
});

for (const status of [413, 429] as const) {
    test("import can be revised after a definite " + status, async ({ page }) => {
        await page.goto("/app/subscriptions");
        for (const name of ["Cloud One", "Cloud Two"]) {
            await page.getByRole("button", { name: "Add subscription" }).click();
            await page.getByLabel("Service", { exact: true }).fill(name);
            await page.getByText("Continue with custom service").click();
            await page.getByLabel(/Monthly price/).fill("2.99");
            await page.getByText("Save subscription").click();
            await expect(
                page.getByRole("link", { name: new RegExp(name) }),
            ).toBeVisible();
        }
        await page.goto("/sign-in?next=/app/settings");
        await page.getByText("Continue with Google").click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("person@example.org");
        const attempts: Command[][] = [];
        await page.route("**/auth/workspace", async (route) => {
            const commands = route.request().postDataJSON().commands as
                Command[] | undefined;
            if (!commands) return route.continue();
            attempts.push(commands);
            if (attempts.length === 1)
                return route.fulfill({ status, json: { error: "limit" } });
            return route.continue();
        });
        await dialog.getByText("Add them to my account").click();
        await expect(dialog.getByRole("alert")).toHaveText(
            status === 413
                ? "This edit is too large. Try a smaller batch."
                : "Too many requests. Wait a minute and retry.",
        );
        expect(attempts).toHaveLength(1);
        expect(receipts.size).toBe(0);
        await expect(dialog.getByText("Retry import")).toHaveCount(0);
        await expect(dialog.getByText("Keep my account list only")).toBeEnabled();
        await dialog
            .getByRole("checkbox", { name: "Include Cloud One in this import" })
            .uncheck();
        await dialog.getByText("Add them to my account").click();
        await expect(dialog).toBeHidden();
        expect(attempts.map((a) => a.length)).toEqual([2, 1]);
        expect(attempts[1][0].operationId).not.toBe(attempts[0][1].operationId);
        expect(cloud?.plans.map((p) => p.name)).toEqual(["Cloud Two"]);
        expect(receipts.size).toBe(1);
        await page.getByText("Review browser list").click();
        await expect(dialog).toContainText("Cloud One");
        await expect(dialog).toContainText("Cloud Two");
    });
}
test("a throttle after a lost import response preserves the original commands", async ({
    page,
}) => {
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("2.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Cloud/ })).toBeVisible();
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("person@example.org");
    const attempts: string[] = [];
    await page.route("**/auth/workspace", async (route) => {
        if (!route.request().postDataJSON().commands) return route.continue();
        attempts.push(JSON.stringify(route.request().postDataJSON().commands));
        if (attempts.length === 1) {
            await route.fetch();
            return route.abort();
        }
        if (attempts.length <= 3)
            return route.fulfill({ status: 429, json: { error: "limit" } });
        return route.continue();
    });
    await dialog.getByText("Add them to my account").click();
    await expect(dialog.getByRole("alert")).toContainText("Too many requests");
    await expect(dialog.getByRole("alert")).toContainText("Could not confirm the import");
    await expect(
        dialog.getByRole("checkbox", { name: "Include Cloud in this import" }),
    ).toBeDisabled();
    expect(receipts.size).toBe(1);
    await dialog.getByText("Retry import").click();
    await expect(dialog.getByRole("alert")).toContainText("Too many requests");
    await expect(
        dialog.getByRole("checkbox", { name: "Include Cloud in this import" }),
    ).toBeDisabled();
    await dialog.getByText("Retry import").click();
    await expect(dialog).toBeHidden();
    expect(attempts).toHaveLength(4);
    expect(new Set(attempts).size).toBe(1);
    expect(receipts.size).toBe(1);
    expect(cloud?.plans).toHaveLength(1);
});

test("account menu keeps offline edits when sign out is blocked", async ({
    page,
    context,
}) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const date = page.getByLabel("Date format");
    await expect(date).toHaveValue("iso");
    await context.setOffline(true);
    await expect(page.getByText(/Your drafts are kept/)).toBeVisible();
    await date.selectOption("day-first");
    await expect(page.getByText("Discard pending edits")).toBeVisible();
    await page.getByRole("button", { name: "Account menu for person" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("menu").getByRole("alert")).toContainText(
        "Sync or resolve",
    );
    await page.keyboard.press("Escape");
    await expect(date).toHaveValue("day-first");
});

test("account menu reaches account data from the landing page", async ({ page }) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await expect(page.getByLabel("Date format")).toHaveValue("iso");
    await page.goto("/");
    await page.getByRole("button", { name: "Account menu for person" }).click();
    await page.getByRole("menuitem", { name: "Manage account" }).click();
    await expect(page).toHaveURL(/settings#account-data$/);
    await expect(page.getByRole("heading", { name: "Account data" })).toBeInViewport();
});

test("email preferences require consent, persist independently and reject stale changes", async ({
    page,
}) => {
    await page.goto("/app/settings");
    await expect(page.getByText("Guest workspace", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Email reminders" })).toHaveCount(0);
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    const consent = page.getByRole("checkbox", { name: /Email me before/ });
    await expect(consent).toBeVisible();
    await expect(consent).not.toBeChecked();
    await consent.check();
    const lead = page.getByLabel("Email notice period");
    await expect(lead).toHaveValue("2");
    await lead.selectOption("7");
    const save = page.getByRole("button", { name: "Save email preference" });
    await save.click();
    await expect(page.getByText("Email preference saved.")).toBeVisible();
    await page.reload();
    await expect(lead).toHaveValue("7");
    await expect(page.getByLabel("Reminder lead")).toHaveValue("3");
    reminder = { enabled: true, lead: 5, version: crypto.randomUUID() };
    await consent.uncheck();
    await save.click();
    await expect(page.getByText(/Another tab changed this preference/)).toBeVisible();
    await page.getByText("Reload email preferences").click();
    await expect(lead).toHaveValue("5");
    await consent.uncheck();
    await save.click();
    await expect(page.getByText("Email preference saved.")).toBeVisible();
    expect(reminder.enabled).toBe(false);
});

test("email preferences reject a different owner and unsupported lead", async ({
    page,
}) => {
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await expect(page.getByRole("checkbox", { name: /Email me before/ })).toBeVisible();
    const statuses = await page.evaluate(async (owner) => {
        const post = async (body: unknown) =>
            (
                await fetch("/api/reminders", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                })
            ).status;
        return [
            await post({ owner: crypto.randomUUID() }),
            await post({ owner, change: { enabled: true, lead: 999, version: null } }),
        ];
    }, ownerId);
    expect(statuses).toEqual([401, 400]);
    expect(reminder.enabled).toBe(false);
});

test("email settings show the delivery state returned on read and save", async ({
    page,
}) => {
    await page.route("**/api/reminders", async (route) => {
        const change = route.request().postDataJSON().change;
        await route.fulfill({
            headers: { "X-Reminder-Delivery": change ? "paused" : "enabled" },
            json: {
                enabled: true,
                lead: change?.lead ?? 2,
                version: crypto.randomUUID(),
            },
        });
    });
    await page.goto("/sign-in?next=/app/settings");
    await page.getByText("Continue with Google").click();
    await expect(page.getByText(/Reminder time: 9 AM/)).toBeVisible();
    await page.getByLabel("Email notice period").selectOption("7");
    await page.getByRole("button", { name: "Save email preference" }).click();
    await expect(page.getByText("Email preference saved.")).toBeVisible();
    await expect(page.getByText(/Email delivery is paused/)).toBeVisible();
    await expect(page.getByText(/9 AM|Subtotal sends no email/)).toHaveCount(0);
    await expect(page.getByLabel("Email notice period")).toHaveValue("7");
});

test("mobile account calendar fits below changing session notices", async ({ page }) => {
    cloud = {
        ...structuredClone(demo.workspace),
        context: { kind: "account", ownerId },
    };
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/sign-in?next=/app");
    await page.getByText("Continue with Google").click();
    await expect(page.getByText("Signed in · Account sync enabled.")).toBeVisible();
    await page.goto("/app?month=2026-12");
    await expect(page.getByText("Account workspace", { exact: true })).toBeVisible();
    await expect(page.locator(".agenda-row a").last()).toBeVisible();
    await page.addStyleTag({ content: ".workspace { --safe: 34px; }" });

    const main = page.locator(".shell-main");
    const nav = page.locator(".shell-nav");
    const action = main.getByRole("button", { name: "Add to calendar" });

    async function checkLayout(noticeText: string) {
        const notice = page.locator(".workspace > p").filter({ hasText: noticeText });
        await expect(notice).toBeVisible();
        await expect
            .poll(async () => {
                const [area, bar, message] = await Promise.all([
                    main.boundingBox(),
                    nav.boundingBox(),
                    notice.boundingBox(),
                ]);
                return (
                    !!area &&
                    !!bar &&
                    !!message &&
                    Math.abs(area.y - (message.y + message.height)) <= 1 &&
                    Math.abs(area.y + area.height - bar.y) <= 1
                );
            })
            .toBe(true);

        await main.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
        });
        await expect(action).toBeInViewport({ ratio: 0.99 });
        const [button, bar] = await Promise.all([
            action.boundingBox(),
            nav.boundingBox(),
        ]);
        expect(button!.y + button!.height).toBeLessThanOrEqual(bar!.y);
        // Hit-test the last action, not just its geometric visibility.
        await action.click({ trial: true });
    }

    await checkLayout("Signed in");
    await page.setViewportSize({ width: 320, height: 600 });
    identityUnavailable = true;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await checkLayout("Could not verify your session");
    identityUnavailable = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await checkLayout("Signed in");
});
