import { occurrences, statusOn } from "./occurrences";
import { addDays, billingDates } from "./recurrence";
import { checkedMinor } from "./totals";
import type { Workspace } from "./schema";

// Skip blocked intervals rather than expanding years of weekly events.
export function nextCharge(w: Workspace, from: string) {
    let earliest: string | undefined;
    for (const plan of w.plans) {
        for (const segment of plan.schedules) {
            const until = segment.endsBefore ?? "9999-12-31";
            let start = from;
            while (start < until) {
                const date = billingDates(segment.anchor, segment.cycle, {
                    from: start,
                    until,
                }).next().value;
                if (!date || (earliest && date >= earliest)) break;
                const block = plan.lifecycle.find(
                    (b) => b.startsOn <= date && (!b.endsBefore || date < b.endsBefore),
                );
                if (!block) {
                    earliest = date;
                    break;
                }
                if (!block.endsBefore) break;
                start = block.endsBefore;
            }
        }
    }
    return earliest;
}

export function upcomingAgenda(w: Workspace, today: string) {
    const until = addDays(today, 30);
    const rows = occurrences(w, { from: today, until });
    const total = rows.reduce((sum, r) => checkedMinor(sum + r.amountMinor), 0);
    const limit = addDays(today, 7);
    const trials = rows.filter(
        (r) =>
            r.trialConversion &&
            r.date <= limit &&
            w.plans.some(
                (p) =>
                    p.id === r.planId &&
                    statusOn(p, today) === "trial" &&
                    p.schedules.some(
                        (s) =>
                            s.anchor === r.date &&
                            s.trialStartsOn &&
                            s.trialStartsOn <= today,
                    ),
            ),
    );
    const paused =
        w.plans.length > 0 && w.plans.every((p) => statusOn(p, today) === "paused");
    return { rows, total, trials, paused, until };
}
