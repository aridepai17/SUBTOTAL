import { it, expect } from "vitest";
import { single } from "../../src/fixtures/samples";
import { expand } from "../../src/data/account";
import { reconcile, matches } from "../../src/data/merge";
import { project, RevisionConflict } from "../../src/data/mutations";
import type { Workspace, Command } from "../../src/domain/schema";
const uuid = () => crypto.randomUUID();
const local: Workspace = { ...single.workspace, context: { kind: "guest" } };
const cloud: Workspace = {
    ...local,
    id: uuid(),
    plans: [],
    context: { kind: "account", ownerId: uuid() },
};
const source = local.plans[0];
const saved = reconcile(local, cloud, {}).reduce(project, cloud);
const target = saved.plans[0];
it("imports into the destination while retaining origin and history", () => {
    expect(target.id).not.toBe(source.id);
    expect(target).toMatchObject({
        workspaceId: cloud.id,
        originId: source.originId,
        prices: source.prices,
        schedules: source.schedules,
    });
    expect(() => reconcile(cloud, local, {})).toThrow();
    expect(() => reconcile({ ...local, currency: "EUR" }, saved, {})).toThrow(
        /currencies/,
    );
});
it("prefers origin over a similar plan and requires explicit choices", () => {
    const other = { ...target, id: uuid(), originId: uuid() };
    expect(matches(local, { ...saved, plans: [other, target] })[0].match).toBe(target);
    expect(matches(local, { ...saved, plans: [other] })[0].match).toBe(other);
    expect(() => reconcile(local, saved, {})).toThrow(/Choose/);
    expect(reconcile(local, saved, { [source.id]: "account" })).toEqual([]);
    const both = reconcile(local, saved, { [source.id]: "both" }).reduce(project, saved);
    expect(both.plans).toHaveLength(2);
    expect(both.plans[1].originId).not.toBe(target.originId);
    const renamed = { ...local, plans: [{ ...source, name: "New" }] };
    const replaced = reconcile(renamed, saved, { [source.id]: "local" }).reduce(
        project,
        saved,
    );
    expect(replaced.plans).toHaveLength(1);
    expect(replaced.plans[0]).toMatchObject({
        id: target.id,
        name: "New",
        createdAt: target.createdAt,
    });
});
it("expands selected plans into consecutive operations and rejects stale selections", () => {
    const w = reconcile(local, saved, { [source.id]: "both" }).reduce(project, saved);
    const c: Command = {
        schemaVersion: 1,
        workspaceId: w.id,
        operationId: uuid(),
        expectedRevision: w.revision,
        type: "managePlans",
        action: "Delete",
        date: single.today,
        ids: w.plans.map((p) => p.id),
    };
    const ops = expand(w, c);
    expect(ops.map((o) => o.expectedRevision)).toEqual([w.revision, w.revision + 1]);
    expect(ops.reduce(project, w).plans).toEqual([]);
    expect(() => expand({ ...w, revision: w.revision + 1 }, c)).toThrow(RevisionConflict);
});
