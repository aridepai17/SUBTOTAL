import { test, expect } from "@playwright/test";
import { build } from "esbuild";

// Mount the actual form with test-only actions in the production sign-in layout.
// No fixture endpoint or bypass is shipped in a Clerk build.
for (const signup of [false, true]) {
    test(
        "Clerk " +
            (signup ? "registration" : "sign-in") +
            " supports keyboard verification and recovery",
        async ({ page }) => {
            const bundle = await build({
                stdin: {
                    loader: "tsx",
                    resolveDir: process.cwd(),
                    contents: `
                import {createRoot} from 'react-dom/client';
                import {AuthFields} from './src/app/sign-in/AuthFields';
                createRoot(document.querySelector('#fixture')).render(
                    <AuthFields signup={${signup}} next="/app/settings" sample={false} failed={false} ready
                        asyncGoogle={async()=>{throw Error()}}
                        asyncSend={async(email,resend)=>{
                            if(email!=="test@example.org") throw Error();
                            document.body.dataset.sent=resend?"resent":"sent";
                        }}
                        asyncVerify={async code=>{
                            if(code!=="012345") throw Error();
                            document.body.dataset.verified=code;
                        }}
                    />)
            `,
                },
                plugins: [
                    {
                        name: "anchor",
                        setup(b) {
                            b.onResolve({ filter: /^next\/link$/ }, () => ({
                                path: "anchor",
                                namespace: "fixture",
                            }));
                            b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
                                contents: 'export default "a"',
                            }));
                        },
                    },
                ],
                jsx: "automatic",
                bundle: true,
                write: false,
                define: { "process.env.NODE_ENV": '"production"' },
            });
            await page.setViewportSize({ width: 320, height: 760 });
            await page.goto("/sign-in");
            await expect(page.locator(".sign section h1")).toBeVisible();
            await page.evaluate(() => {
                const el = document.createElement("div");
                el.id = "fixture";
                el.style.display = "contents";
                document.querySelector(".sign section")!.replaceChildren(el);
            });
            await page.addScriptTag({ content: bundle.outputFiles[0].text });
            const form = page.locator("#fixture");
            await expect(form.getByRole("heading")).toHaveText(
                signup ? "Create account" : "Sign in",
            );
            await expect(
                form.getByText(signup ? "Sign in" : "Sign up", { exact: true }),
            ).toHaveAttribute(
                "href",
                (signup ? "/sign-in" : "/sign-up") + "?next=%2Fapp%2Fsettings",
            );
            if (signup)
                await expect(
                    form.getByRole("link", { name: "Sign in", exact: true }),
                ).toHaveCSS("border-top-width", "2px");
            await expect(form.getByText("Continue as guest")).toHaveAttribute(
                "href",
                "/app",
            );
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(320);
            await form.getByText("Continue with Google").click();
            await expect(form.getByRole("alert")).toContainText("Google");
            await form.getByText("Continue with email").click();
            const email = form.getByLabel("Email address");
            await expect(email).toBeFocused();
            await email.fill("test@example.org");
            await email.press("Enter");
            const code = form.getByLabel("Verification code");
            await expect(code).toBeFocused();
            await expect(form.getByText(/Resend in/)).toBeDisabled();
            await code.fill("123456");
            await code.press("Enter");
            await expect(form.getByRole("alert")).toContainText("verify");
            await form.getByText("Change email").click();
            await expect(email).toHaveValue("test@example.org");
            await email.press("Enter");
            await code.fill("012345");
            await code.press("Enter");
            await expect(page.locator("body")).toHaveAttribute("data-verified", "012345");
        },
    );
}
