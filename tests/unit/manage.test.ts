import { it, expect } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { applyLocal, RevisionConflict } from "../../src/data/mutations";
import type { Management } from "../../src/domain/manage";
const w = demo.workspace;
const ids = w.plans.slice(0, 2).map((p) => p.id);
const input: Management = {
    type: "managePlans",
    schemaVersion: 1,
    operationId: crypto.randomUUID(),
    workspaceId: w.id,
    date: demo.today,
    expectedRevision: w.revision,
    action: "Pause",
    ids,
};
it("applies a batch in one revision and rejects invalid or stale batches", () => {
    const next = applyLocal(w, input);
    expect(next.revision).toBe(w.revision + 1);
    expect(next.plans.slice(2)).toEqual(w.plans.slice(2));
    expect(
        next.plans.slice(0, 2).every((p) => p.lifecycle.at(-1)?.kind === "paused"),
    ).toBe(true);
    expect(() => applyLocal(next, { ...input, action: "Delete" })).toThrow(
        RevisionConflict,
    );
    expect(() => applyLocal(w, { ...input, ids: [...ids, crypto.randomUUID()] })).toThrow(
        RevisionConflict,
    );
    expect(() => applyLocal(w, { ...input, ids: [...ids, ids[0]] })).toThrow();
    expect(w.plans[0].lifecycle).toEqual([]);
    const restored = applyLocal(next, {
        ...input,
        action: "Resume",
        expectedRevision: next.revision,
    });
    expect(restored.plans[0].lifecycle).toEqual([]);
});
