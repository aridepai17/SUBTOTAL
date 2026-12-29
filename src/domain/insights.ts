import type { Workspace } from "./schema";
import { rangeTotalsOn } from "./totals";
import { forecastOn } from "./forecasts";

export function changes(w: Workspace, from: string, through: string) {
    const events: {
        id: string;
        name: string;
        date: string;
        action: string;
        before?: number;
        after?: number;
    }[] = [];
    for (const plan of w.plans) {
        const add = (date: string, action: string, before?: number, after?: number) => {
            if (date >= from && date <= through)
                events.push({
                    id: plan.id,
                    name: plan.name,
                    date,
                    action,
                    before,
                    after,
                });
        };
        add(plan.schedules[0].startsOn, "Added");
        plan.prices.forEach(({ effectiveFrom, amountMinor }, i) => {
            const previous = plan.prices[i - 1]?.amountMinor;
            if (previous !== undefined && previous !== amountMinor)
                add(
                    effectiveFrom,
                    previous < amountMinor ? "Price increased" : "Price decreased",
                    previous,
                    amountMinor,
                );
        });
        for (const period of plan.lifecycle) {
            add(period.startsOn, period.kind === "paused" ? "Paused" : "Cancelled");
            if (
                period.endsBefore &&
                !plan.lifecycle.some((next) => next.startsOn === period.endsBefore)
            )
                add(
                    period.endsBefore,
                    period.kind === "paused" ? "Resumed" : "Restarted",
                );
        }
    }
    return events.sort(
        (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
    );
}

export function insights(w: Workspace, today: string, length: 6 | 12) {
    const range = rangeTotalsOn(w, length, today);
    const rates = forecastOn(w, today);
    const months = range.months.map((m) => {
        const byPlan = new Map<string, number>();
        for (const row of m.rows)
            byPlan.set(row.planId, (byPlan.get(row.planId) ?? 0) + row.amountMinor);
        return { ...m, byPlan };
    });
    return {
        ...range,
        months,
        rates,
        history: changes(w, months[0].month + "-01", today),
        services: w.plans.filter((p) => months.some((m) => m.byPlan.has(p.id))),
        hasTrend: months.filter((m) => m.rows.length).length >= 2,
    };
}
