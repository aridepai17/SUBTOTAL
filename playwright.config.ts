import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:3100";
export default defineConfig({
    testDir: "./tests/e2e",
    use: {
        baseURL,
        launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        },
        trace: "retain-on-failure",
    },
    webServer: {
        env: {
            SUBTOTAL_ORIGIN: baseURL,
            SUPABASE_URL: "http://127.0.0.1:3117",
            SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_fixture",
            SUPABASE_SECRET_KEY: "sb_secret_disposable_fixture",
        },
        command: "pnpm start --hostname 127.0.0.1 --port 3100",
        url: baseURL,
        reuseExistingServer: false,
    },
});
