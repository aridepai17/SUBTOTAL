import { expect, it } from "vitest";
import { proof, recent } from "../../src/lib/supabase/recent";
it("binds recent verification to one access token and expiry", () => {
    const time = Date.now() + 300000;
    const cookie = time + "." + proof("first", time, "key");
    expect(recent(cookie, "first", "key")).toBe(true);
    expect(recent(cookie, "second", "key")).toBe(false);
    expect(recent(cookie, "first", "wrong")).toBe(false);
    expect(recent("", "first", "key")).toBe(false);
    const past = Date.now() - 1;
    expect(recent(past + "." + proof("first", past, "key"), "first", "key")).toBe(false);
});
