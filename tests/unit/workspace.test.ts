import { it, expect } from "vitest";
import { workspace, parseCommand } from "../../src/domain/schema";
const id = "00000000-0000-4000-8000-000000000001";
const operationId = "00000000-0000-4000-8000-000000000002";
const w = workspace.parse({
    schemaVersion: 1,
    id,
    revision: 2,
    context: { kind: "guest" },
    currency: "USD",
    timeZone: "Asia/Kolkata",
    preferences: { weekStartsOn: "sunday", alertDays: 2, dateFormat: "day-first" },
    trackingStart: "2026-12-28",
    plans: [],
});
const c = {
    schemaVersion: 1,
    workspaceId: id,
    operationId,
    expectedRevision: 2,
    type: "setCurrency",
    currency: "INR",
};
it("allows a new empty list to switch to INR", () =>
    expect(parseCommand(w, c)).toEqual(c));
it.each([
    { workspaceId: operationId },
    { expectedRevision: 1 },
    { currency: "XYZ" },
    { schemaVersion: 2 },
    { unexpected: true },
    { type: "deleteAll" },
])("rejects invalid command %o", (fields) => {
    expect(() => parseCommand(w, { ...c, ...fields })).toThrow();
});
it.each([
    { context: { kind: "account" } },
    { timeZone: "Bad/Zone" },
    { schemaVersion: 2 },
    { currency: "XYZ" },
])("rejects invalid workspace %o", (fields) => {
    expect(workspace.safeParse({ ...w, ...fields }).success).toBe(false);
});
