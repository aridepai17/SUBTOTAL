import { eligible } from "../domain/manage";
import { matchesPlan } from "../domain/plan-editor";
import {
    command,
    parseCommand,
    workspace,
    type Workspace,
    type Command,
} from "../domain/schema";

export class DuplicatePlan extends Error {}

export class RevisionConflict extends Error {
    constructor(readonly current: Workspace) {
        super("This record changed. Review the latest version before saving.");
    }
}

// New plans have revision zero. Saved plans use the workspace revision
// of their last write. Never accept a stale whole-list replacement.
export function applyLocal(current: Workspace, input: Command): Workspace {
    if (current.context.kind === "account") throw Error("Wrong local workspace");
    return project(current, input);
}
export function project(current: Workspace, input: Command): Workspace {
    const request = command.parse(input);
    if (request.workspaceId !== current.id) throw new Error("Wrong local workspace");
    const stale = request.expectedRevision !== current.revision;
    if (request.expectedRevision > current.revision) throw new RevisionConflict(current);
    if (request.type === "putPlan") {
        const existing = current.plans.find((p) => p.id === request.plan.id);
        if (
            (existing?.revision ?? 0) !== request.plan.revision ||
            request.plan.revision > request.expectedRevision
        )
            throw new RevisionConflict(current);
    } else if (stale) throw new RevisionConflict(current);

    if (request.type === "putPlan") {
        if (request.initializeCurrency && request.currency !== current.currency) {
            if (stale || current.plans.length || request.plan.revision !== 0)
                throw new RevisionConflict(current);
            current = { ...current, currency: request.currency };
        }
        if (
            request.confirmDuplicate === false &&
            current.plans.some((p) => matchesPlan(p, request.plan))
        )
            throw new DuplicatePlan("Confirm the matching subscription before saving.");
    }
    // Only an independently checked plan write may rebase. Revalidate
    // currency and identity against the transactional snapshot.
    const c = parseCommand(current, { ...request, expectedRevision: current.revision });
    const next = { ...current, revision: current.revision + 1 };
    switch (c.type) {
        case "putPlan": {
            const updated = { ...c.plan, revision: next.revision };
            // Ordered schedules start billing at the anchor, after any free trial.
            const firstCharge = updated.schedules[0].anchor;
            if (firstCharge < next.trackingStart) next.trackingStart = firstCharge;
            const index = current.plans.findIndex((p) => p.id === updated.id);
            next.plans = current.plans.slice();
            if (index < 0) next.plans.push(updated);
            else next.plans[index] = updated;
            break;
        }
        case "managePlans": {
            const ids = new Set(c.ids);
            const targets = current.plans.filter((p) => ids.has(p.id));
            if (
                targets.length !== ids.size ||
                targets.some((p) => !eligible(p, c.action, c.date))
            )
                throw new RevisionConflict(current);
            next.plans = current.plans.flatMap((p) => {
                if (!ids.has(p.id)) return [p];
                if (c.action === "Delete") return [];
                const lifecycle = p.lifecycle.slice();
                if (c.action === "Pause") {
                    const end = lifecycle.find((b) => b.startsOn > c.date)?.startsOn;
                    lifecycle.push({ kind: "paused", startsOn: c.date, endsBefore: end });
                    lifecycle.sort((a, b) => a.startsOn.localeCompare(b.startsOn));
                } else {
                    const i = lifecycle.findIndex(
                        (b) =>
                            b.kind === "paused" &&
                            b.startsOn <= c.date &&
                            (!b.endsBefore || b.endsBefore > c.date),
                    );
                    if (lifecycle[i].startsOn === c.date) lifecycle.splice(i, 1);
                    else lifecycle[i] = { ...lifecycle[i], endsBefore: c.date };
                }
                return [{ ...p, lifecycle, revision: next.revision }];
            });
            break;
        }
        case "restoreGuest": {
            if (current.context.kind !== "guest") throw Error("Guest workspace required");
            next.currency = c.currency;
            next.timeZone = c.timeZone;
            next.preferences = c.preferences;
            next.trackingStart = c.trackingStart;
            next.plans = c.plans.map((p) => ({ ...p, revision: next.revision }));
            break;
        }
        case "deletePlan":
            next.plans = current.plans.filter((p) => p.id !== c.planId);
            break;
        case "setPreferences":
            next.preferences = c.preferences;
            break;
        case "setCurrency":
            next.currency = c.currency;
            break;
    }
    return workspace.parse(next);
}
