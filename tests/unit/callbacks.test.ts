import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

const origins = [
    "https://stage.example.org",
    "https://stage.supabase.co",
    "https://app.example.org",
    "https://live.supabase.co",
];
function callbacks(args: string[]) {
    return JSON.parse(
        execFileSync(process.execPath, ["scripts/callbacks.mjs", ...args], {
            encoding: "utf8",
            stdio: "pipe",
        }),
    );
}
it("separates app returns from Google provider callbacks", () => {
    const result = callbacks(origins);
    expect(result.staging.supabaseRedirect).toBe(origins[0] + "/auth/callback");
    expect(result.production.googleRedirect).toBe(origins[3] + "/auth/v1/callback");
});
it.each([
    "https://*.example.org",
    "http://stage.example.org",
    "https://stage.example.org/path",
    origins[2],
])("rejects an unsafe or shared site %s", (site) => {
    expect(() => callbacks([site, ...origins.slice(1)])).toThrow();
});
it("rejects a shared Supabase project", () => {
    expect(() => callbacks([...origins.slice(0, 3), origins[1]])).toThrow();
});
