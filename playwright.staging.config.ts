import { defineConfig } from "@playwright/test";

const local = process.env.SUBTOTAL_LOCAL_CHECK === "1";
const baseURL = local ? "http://127.0.0.1:3100" : "https://subtotalv1.vercel.app";

export default defineConfig({
    testDir: "./tests/staging",
    workers: 1,
    forbidOnly: true,
    timeout: 60000,
    expect: { timeout: 12000 },
    use: {
        baseURL,
        launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        },
        timezoneId: "Asia/Kolkata",
        reducedMotion: "reduce",
        screenshot: "only-on-failure",
    },
    projects: [
        {
            name: "phone",
            use: {
                viewport: { width: 375, height: 812 },
                hasTouch: true,
                isMobile: true,
                colorScheme: "dark",
            },
        },
        {
            name: "desktop",
            use: { viewport: { width: 1280, height: 900 }, colorScheme: "light" },
        },
    ],
    webServer: local
        ? {
              command: "pnpm start --hostname 127.0.0.1 --port 3100",
              url: baseURL,
              env: {
                  SUBTOTAL_ORIGIN: baseURL,
                  SUPABASE_URL: "http://127.0.0.1:3117",
                  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_fixture",
                  NEXT_PUBLIC_SUBTOTAL_AUTH: "supabase",
              },
          }
        : undefined,
});
