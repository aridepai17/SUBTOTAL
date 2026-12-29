import { expect, it } from "vitest";
import { single } from "../../src/fixtures/samples";
import { checkedQueue } from "../../src/data/outbox";
import {
    replacement,
    offlineEdit,
    comparison,
    type Edit,
} from "../../src/data/conflicts";
import { project } from "../../src/data/mutations";
import type { Workspace } from "../../src/domain/schema";
const owner = crypto.randomUUID();
const w: Workspace = {
    ...single.workspace,
    context: { kind: "account", ownerId: owner },
    revision: 5,
    plans: [{ ...single.workspace.plans[0], revision: 5 }],
};
const c: Edit = {
    schemaVersion: 1,
    type: "putPlan",
    currency: w.currency,
    operationId: crypto.randomUUID(),
    workspaceId: w.id,
    expectedRevision: 5,
    plan: { ...w.plans[0], name: "Local" },
};
const queue = { items: [c], review: false };
it("binds queued edits to both verified owner and workspace", () => {
    expect(checkedQueue(queue, w, owner)).toEqual(queue);
    expect(() => checkedQueue(queue, w, crypto.randomUUID())).toThrow();
    expect(() => checkedQueue(queue, { ...w, id: crypto.randomUUID() }, owner)).toThrow();
    expect(() => checkedQueue(queue, single.workspace, owner)).toThrow();
});
it("excludes destructive operations from offline replay", () => {
    expect(() =>
        offlineEdit({
            schemaVersion: 1,
            workspaceId: w.id,
            expectedRevision: 5,
            operationId: crypto.randomUUID(),
            type: "deletePlan",
            planId: c.plan.id,
        }),
    ).toThrow();
});
it("requires a distinct identity to recreate a remotely deleted subscription", () => {
    const remote = { ...w, revision: 6, plans: [] };
    expect(() => project(remote, c)).toThrow();
    expect(comparison(remote, c).deleted).toBe(true);
    const fresh = replacement(remote, c);
    expect(fresh.operationId).not.toBe(c.operationId);
    const recreated = project(remote, fresh).plans[0];
    expect(recreated.id).not.toBe(c.plan.id);
    expect(recreated.originId).not.toBe(c.plan.originId);
    expect(recreated.name).toBe("Local");
});
it("guards an explicit replacement against another change after review", () => {
    const remote = {
        ...w,
        revision: 6,
        plans: [{ ...c.plan, name: "Other", revision: 6 }],
    };
    const choice = replacement(remote, c);
    expect(project(remote, choice).plans[0].name).toBe("Local");
    expect(() =>
        project({ ...remote, revision: 7, plans: [{ ...c.plan, revision: 7 }] }, choice),
    ).toThrow();
});
