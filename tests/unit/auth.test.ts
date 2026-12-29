import { it, expect } from "vitest";
import { destination, emailAddress, origin } from "../../src/lib/supabase/paths";
it.each([
    "//elsewhere.example",
    "https://example.com/app",
    "/app/../sign-in",
    "/app?sample=1",
    "/app\\evil",
    "/app/subscriptions/no",
    "%2f%2fevil",
    "/auth/callback",
    null,
])("discards unsafe or unknown return path %s", (path) =>
    expect(destination(path)).toBe("/app"),
);
it.each([
    "/app/settings",
    "/app/insights",
    "/app/subscriptions",
    "/app/subscriptions/01234567-0123-4123-8123-012345678901",
])("keeps %s", (path) => expect(destination(path)).toBe(path));
it("checks the configured origin and email", () => {
    expect(origin("https://user@host.example")).toBeUndefined();
    expect(origin("http://example.org")).toBeUndefined();
    expect(origin("https://example.org/app")).toBeUndefined();
    expect(origin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(emailAddress.parse(" person@example.org ")).toBe("person@example.org");
    expect(emailAddress.safeParse("bad").success).toBe(false);
});
