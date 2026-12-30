import { expect, test } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "../../src/proxy";

test.each(["/api/reminders", "/api/account", "/auth/session", "/auth/workspace"])(
    "runs Clerk middleware for %s",
    (url) => {
        expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    },
);

test("keeps independently verified Clerk webhooks outside middleware", () => {
    expect(unstable_doesMiddlewareMatch({ config, url: "/api/webhooks/clerk" })).toBe(
        false,
    );
});
