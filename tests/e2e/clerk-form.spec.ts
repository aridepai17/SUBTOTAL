import { test, expect, type Page } from "@playwright/test";
import { build } from "esbuild";

// Only the SDK and surrounding session context are replaced. The production
// ClerkForm and AuthFields both render and handle the browser interactions.
async function mount(page: Page, signup: boolean) {
    const fixtures: Record<string, string> = {
        "@clerk/nextjs": `
            const record = (name, args) => {
                const calls = JSON.parse(sessionStorage.getItem("clerk-calls") || "[]");
                calls.push([name, args]);
                sessionStorage.setItem("clerk-calls", JSON.stringify(calls));
            };
            const success = {error: null};
            function makeFlow(name, registration) {
                const flow = {
                    status: "needs_first_factor",
                    async create(args) {
                        record(name + ".create", args);
                        if (Object.values(args).includes("blocked@example.org"))
                            return {error: {code: "form_identifier_not_found"}};
                        return success;
                    },
                    async finalize({navigate}) {
                        record(name + ".finalize", null);
                        await navigate({decorateUrl: url => {
                            record(name + ".decorateUrl", url);
                            return url + "?fixture=decorated";
                        }});
                        return success;
                    },
                    async sso(args) {
                        record(name + ".sso", args);
                        return success;
                    }
                };
                const send = async () => {
                    record(registration ? "signUp.verifications.sendEmailCode" : "signIn.emailCode.sendCode", null);
                    return success;
                };
                const verify = async ({code}) => {
                    record(registration ? "signUp.verifications.verifyEmailCode" : "signIn.emailCode.verifyCode", {code});
                    if (code === "111111") return {error: {code: "form_code_incorrect"}};
                    flow.status = code === "012345" ? "complete" : "needs_second_factor";
                    return success;
                };
                if (registration) flow.verifications = {sendEmailCode: send, verifyEmailCode: verify};
                else flow.emailCode = {sendCode: send, verifyCode: verify};
                return flow;
            }
            const signIn = makeFlow("signIn", false);
            const signUp = makeFlow("signUp", true);
            export const useAuth = () => ({isLoaded: true, isSignedIn: false});
            export const useSignIn = () => ({signIn});
            export const useSignUp = () => ({signUp});
            export const ClerkFailed = () => null;
        `,
        "../../components/Account":
            'export const useIdentity = () => ({state: "guest"});',
        "./SignInForm":
            "export function SignInForm() { throw Error('Unexpected member'); }",
        "next/link": 'export default "a";',
    };
    const bundle = await build({
        stdin: {
            loader: "tsx",
            resolveDir: process.cwd(),
            contents: `
                import {createRoot} from "react-dom/client";
                import {ClerkForm} from "./src/app/sign-in/ClerkForm";
                createRoot(document.querySelector("#fixture")).render(
                    <ClerkForm signup={${signup}} next="/app/settings" sample={false} failed={false} />
                );
            `,
        },
        plugins: [
            {
                name: "clerk-hooks",
                setup(b) {
                    b.onResolve({ filter: /.*/ }, (args) =>
                        Object.hasOwn(fixtures, args.path)
                            ? { path: args.path, namespace: "fixture" }
                            : undefined,
                    );
                    b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
                        contents: fixtures[args.path],
                    }));
                },
            },
        ],
        jsx: "automatic",
        bundle: true,
        write: false,
        define: { "process.env.NODE_ENV": '"production"' },
    });
    await page.route("**/clerk-form-test", (route) =>
        route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><html><body><div id="fixture"></div></body></html>',
        }),
    );
    await page.route("**/app/settings?fixture=decorated", (route) =>
        route.fulfill({
            contentType: "text/html",
            body: "<h1>Destination</h1>",
        }),
    );
    await page.goto("/clerk-form-test");
    await page.clock.install();
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await expect(page.getByRole("heading")).toHaveText(
        signup ? "Create account" : "Sign in",
    );
}

const calls = (page: Page) =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem("clerk-calls") || "[]"));

for (const signup of [false, true]) {
    const name = signup ? "signUp" : "signIn";
    const send = signup
        ? "signUp.verifications.sendEmailCode"
        : "signIn.emailCode.sendCode";
    const verify = signup
        ? "signUp.verifications.verifyEmailCode"
        : "signIn.emailCode.verifyCode";
    const create = (email: string): [string, Record<string, string>] => [
        name + ".create",
        signup ? { emailAddress: email } : { identifier: email },
    ];

    test(
        name + " calls the SDK for email, resend and verified navigation",
        async ({ page }) => {
            await mount(page, signup);
            const email = page.getByLabel("Email address");
            await email.fill("blocked@example.org");
            await page.getByRole("button", { name: "Continue with email" }).click();
            await expect(page.getByRole("alert")).toContainText("Couldn’t send");
            // A failed create must not attempt to send a code.
            expect(await calls(page)).toEqual([create("blocked@example.org")]);

            await email.fill("test@example.org");
            await page.getByRole("button", { name: "Continue with email" }).click();
            const code = page.getByLabel("Verification code");
            await expect(code).toBeVisible();
            const expected: [string, Record<string, string> | string | null][] = [
                create("blocked@example.org"),
                create("test@example.org"),
                [send, null],
            ];
            expect(await calls(page)).toEqual(expected);
            await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
            await page.clock.runFor(61000);
            await page.getByRole("button", { name: "Resend code" }).click();
            await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
            // Resending must use the existing attempt, with no second create.
            expected.push([send, null]);
            expect(await calls(page)).toEqual(expected);

            await code.fill("111111");
            await page.getByRole("button", { name: "Verify code" }).click();
            await expect(page.getByRole("alert")).toContainText("verify that code");
            expected.push([verify, { code: "111111" }]);
            expect(await calls(page)).toEqual(expected);

            await code.fill("222222");
            await page.getByRole("button", { name: "Verify code" }).click();
            await expect(page.getByRole("alert")).toContainText(
                "Another verification step",
            );
            expected.push([verify, { code: "222222" }]);
            expect(await calls(page)).toEqual(expected);

            await code.fill("012345");
            await page.getByRole("button", { name: "Verify code" }).click();
            await expect(page).toHaveURL(/\/app\/settings\?fixture=decorated$/);
            expected.push(
                [verify, { code: "012345" }],
                [name + ".finalize", null],
                [name + ".decorateUrl", "/app/settings"],
            );
            expect(await calls(page)).toEqual(expected);
        },
    );

    test(
        name + " passes Google strategy and return path to the SDK",
        async ({ page }) => {
            await mount(page, signup);
            await page.getByRole("button", { name: "Continue with Google" }).click();
            await expect(
                page.getByRole("button", { name: "Connecting…" }),
            ).toBeDisabled();
            expect(await calls(page)).toEqual([
                [
                    name + ".sso",
                    {
                        strategy: "oauth_google",
                        redirectUrl: "/app/settings",
                        redirectCallbackUrl: "/sso-callback?next=%2Fapp%2Fsettings",
                    },
                ],
            ]);
        },
    );
}
