import type { Command, Workspace } from "../domain/schema";
import { project } from "./mutations";

export type Edit = Extract<Command, { type: "putPlan" | "setPreferences" }>;
export function offlineEdit(c: Command): Edit {
    if (c.type !== "putPlan" && c.type !== "setPreferences")
        throw Error("Reconnect before changing the account.");
    return c;
}
export function comparison(w: Workspace, c: Edit) {
    if (w.id !== c.workspaceId) throw Error("Workspace changed");
    if (c.type === "setPreferences")
        return { local: c.preferences, remote: w.preferences, deleted: false };
    const remote = w.plans.find((p) => p.id === c.plan.id);
    return { local: c.plan, remote, deleted: !remote && c.plan.revision !== 0 };
}
// A replacement is a new decision against the exact snapshot the user reviewed.
export function replacement(w: Workspace, c: Edit): Edit {
    comparison(w, c);
    const envelope = { operationId: crypto.randomUUID(), expectedRevision: w.revision };
    if (c.type === "setPreferences") return { ...c, ...envelope };
    if (c.currency !== w.currency) throw Error("Currency changed");
    const target = w.plans.find((p) => p.id === c.plan.id);
    const plan = target
        ? { ...c.plan, revision: target.revision }
        : {
              ...c.plan,
              id: crypto.randomUUID(),
              originId: crypto.randomUUID(),
              revision: 0,
          };
    const next = { ...c, ...envelope, plan, confirmDuplicate: true };
    project(w, next);
    return next;
}
