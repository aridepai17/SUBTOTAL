import { workspace, type Workspace, type Command } from "../domain/schema";
import { applyLocal } from "./mutations";

// Retain one instance in the tab's provider. Leaving the demo drops it.
export function createDemo(seed: Workspace) {
    const initial = workspace.parse(seed);
    if (initial.context.kind !== "demo") throw new Error("Expected demo data");
    const baseline = {
        ...initial,
        plans: initial.plans.map((p) => ({ ...p, revision: 1 })),
        revision: 1,
    };
    let current = baseline;
    const seen = new Set<string>();
    return {
        readSnapshot: () => structuredClone(current),
        applyCommand(input: Command) {
            if (!seen.has(input.operationId.toLowerCase())) {
                current = applyLocal(current, input);
                seen.add(input.operationId.toLowerCase());
            }
            return structuredClone(current);
        },
    };
}
