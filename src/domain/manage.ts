import type { Plan, Command } from "./schema";
import { statusOn } from "./occurrences";
export type Management = Extract<Command, { type: "managePlans" }>;
export function eligible(plan: Plan, action: Management["action"], date: string) {
    const status = statusOn(plan, date);
    return (
        action === "Delete" ||
        (action === "Resume"
            ? status === "paused"
            : status === "active" || status === "trial")
    );
}
