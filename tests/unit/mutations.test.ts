import { it, expect } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { createDemo } from "../../src/data/demo";
import { applyLocal, RevisionConflict } from "../../src/data/mutations";
import type { Workspace, Plan, Command } from "../../src/domain/schema";
function put(w: Workspace, plan: Plan): Command {
    return {
        schemaVersion: 1,
        type: "putPlan",
        currency: w.currency,
        workspaceId: w.id,
        operationId: crypto.randomUUID(),
        expectedRevision: w.revision,
        plan,
    };
}
const initial = createDemo(demo.workspace).readSnapshot();
it("rebases an independent plan and rejects stale edits and deletes", () => {
    const [a, b] = initial.plans;
    const edited = applyLocal(initial, put(initial, { ...a, name: "First" }));
    const next = applyLocal(edited, put(initial, { ...b, name: "Second" }));
    expect(next.plans.slice(0, 2).map((p) => p.name)).toEqual(["First", "Second"]);
    expect(() => applyLocal(next, put(initial, a))).toThrow(RevisionConflict);
    expect(() =>
        applyLocal(next, {
            schemaVersion: 1,
            type: "deletePlan",
            planId: a.id,
            workspaceId: initial.id,
            operationId: crypto.randomUUID(),
            expectedRevision: initial.revision,
        }),
    ).toThrow(RevisionConflict);
});
it("does not recreate a deleted plan from an old edit", () => {
    const plan = initial.plans[0];
    const empty = applyLocal(initial, {
        schemaVersion: 1,
        type: "deletePlan",
        planId: plan.id,
        workspaceId: initial.id,
        operationId: crypto.randomUUID(),
        expectedRevision: initial.revision,
    });
    expect(() => applyLocal(empty, put(initial, plan))).toThrow(RevisionConflict);
});
it("isolates demo instances, seed data, read copies and retries", () => {
    const first = createDemo(demo.workspace),
        second = createDemo(demo.workspace);
    const request = put(initial, { ...initial.plans[0], name: "Changed" });
    first.applyCommand(request);
    const copy = first.applyCommand(request);
    expect(copy.revision).toBe(2);
    copy.plans.length = 0;
    expect(first.readSnapshot().plans).toHaveLength(6);
    expect(second.readSnapshot()).toEqual(initial);
    expect(demo.workspace.plans[0].name).toBe("Netflix");
    expect(() => createDemo({ ...initial, context: { kind: "guest" } })).toThrow();
});
