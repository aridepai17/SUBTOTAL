import { it, expect } from "vitest";
import { single } from "../../src/fixtures/samples";
import { startDraft, prepare } from "../../src/domain/plan-editor";
import { applyLocal, DuplicatePlan, RevisionConflict } from "../../src/data/mutations";
import { priceOn } from "../../src/domain/occurrences";
import type { Workspace, Command } from "../../src/domain/schema";
const today = single.today;
const w: Workspace = { ...single.workspace, context: { kind: "guest" }, plans: [] };
const identity = { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
const draft = { ...startDraft(w, today, today), name: "Cloud", amount: "7.99" };
const plan = prepare(w, draft, today, identity).record;
const create: Extract<Command, { type: "putPlan" }> = {
    type: "putPlan",
    operationId: crypto.randomUUID(),
    workspaceId: w.id,
    expectedRevision: 0,
    plan,
    schemaVersion: 1,
    currency: w.currency,
    confirmDuplicate: false,
};
it("locks currency after an atomic first save and checks duplicates at commit", () => {
    const first = applyLocal(w, { ...create, initializeCurrency: true, currency: "INR" });
    expect(first.currency).toBe("INR");
    const id = crypto.randomUUID();
    const other = {
        ...create,
        plan: { ...plan, id, originId: id },
        operationId: crypto.randomUUID(),
    };
    expect(() =>
        applyLocal(first, { ...other, initializeCurrency: true, currency: "EUR" }),
    ).toThrow(RevisionConflict);
    expect(() => applyLocal(first, { ...other, currency: "INR" })).toThrow(DuplicatePlan);
    expect(
        applyLocal(first, { ...other, currency: "INR", confirmDuplicate: true }).plans,
    ).toHaveLength(2);
});
it("keeps history when renaming and changing price and cycle", () => {
    const edit = { ...draft, name: "Renamed" };
    const renamed = prepare(w, edit, today, identity, plan).record;
    expect(renamed.prices).toEqual(plan.prices);
    expect(renamed.schedules).toEqual(plan.schedules);
    expect(() => prepare(w, { ...edit, amount: "10" }, today, identity, plan)).toThrow(
        /effective/,
    );
    const changed = prepare(
        w,
        {
            ...edit,
            amount: "10",
            effective: "2027-02-01",
            cycle: "yearly",
            anchor: "2027-02-13",
        },
        today,
        identity,
        plan,
    );
    expect(changed.previous).toBe("2027-01-28");
    expect(changed.firstNew).toBe("2027-02-13");
    expect(changed.nextCycle).toBe("monthly");
    expect(priceOn(changed.record, "2027-01-28")).toBe(799);
    expect(priceOn(changed.record, "2027-02-13")).toBe(1000);
});
it("previews the trial conversion and rejects fractional yen", () => {
    const trial = { ...draft, trial: true, anchor: "2027-01-31" };
    expect(prepare(w, trial, today, identity)).toMatchObject({
        next: "2027-01-31",
        rate: 799,
    });
    expect(() => prepare(w, { ...trial, currency: "JPY" }, today, identity)).toThrow(
        /positive/,
    );
    expect(() => prepare(w, { ...trial, anchor: today }, today, identity)).toThrow(
        /before/,
    );
});

it("moves a pending trial without leaving a charge on the old conversion", () => {
    const original = prepare(
        w,
        { ...draft, trial: true, anchor: "2027-01-31" },
        today,
        identity,
    ).record;
    const changed = prepare(
        w,
        { ...startDraft(w, today, today, original), anchor: "2027-02-10" },
        today,
        identity,
        original,
    );
    expect(changed.next).toBe("2027-02-10");
    expect(changed.record.schedules).toHaveLength(1);
});
