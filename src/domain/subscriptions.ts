import { nextCharge } from "./agenda";
import { priceOn, statusOn } from "./occurrences";
import { annualFactor } from "./forecasts";
import type { Workspace } from "./schema";
export const chips = ["all", "active", "trial", "paused", "cancelled"];
export const defaults = { query: "", category: "", status: "all", sort: "Next charge" };
export function subscriptions(w: Workspace, today: string, filters: typeof defaults) {
    const term = filters.query.trim().toLocaleLowerCase("en");
    const matches = w.plans
        .filter(
            (p) =>
                (!filters.category || p.category === filters.category) &&
                [p.name, p.category, p.paymentNickname].some((v) =>
                    v?.toLocaleLowerCase("en").includes(term),
                ),
        )
        .map((plan) => {
            const date = nextCharge({ ...w, plans: [plan] }, today);
            const at = date ?? today;
            const segment =
                plan.schedules.find(
                    (s) => s.startsOn <= at && (!s.endsBefore || s.endsBefore > at),
                ) ?? plan.schedules.at(-1)!;
            const price = priceOn(
                plan,
                at < plan.prices[0].effectiveFrom ? plan.prices[0].effectiveFrom : at,
            );
            const end = plan.lifecycle.find(
                (b) => b.kind === "cancelled" && b.startsOn > today,
            )?.startsOn;
            return {
                plan,
                date,
                price,
                cycle: segment.cycle,
                end,
                status: statusOn(plan, today),
                annual: BigInt(price) * BigInt(annualFactor[segment.cycle]),
            };
        });
    const counts = chips.map(
        (key) => matches.filter((r) => key === "all" || key === r.status).length,
    );
    const rows = matches.filter(
        (r) => filters.status === "all" || r.status === filters.status,
    );
    rows.sort((a, b) => {
        const order =
            filters.sort === "Name"
                ? 0
                : filters.sort === "Monthly price"
                  ? Number(b.annual - a.annual)
                  : (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31", "en");
        return (
            order ||
            a.plan.name.localeCompare(b.plan.name, "en") ||
            a.plan.id.localeCompare(b.plan.id)
        );
    });
    return { rows, counts };
}
