import { workspace, type Workspace } from "./schema";
import { priceOn, statusOn } from "./occurrences";
import { todayIn, type Clock } from "./billing-clock";
import { checkedMinor } from "./totals";

export const annualFactor = { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 };
export function forecast(input: Workspace, clock?: Clock) {
    return forecastOn(input, todayIn(input.timeZone, clock));
}
export function forecastOn(input: Workspace, date: string) {
    const w = workspace.parse(input);
    const plans = [];
    const grouped = new Map<string, number>();
    let annual = 0;
    for (const plan of w.plans) {
        if (statusOn(plan, date) !== "active") continue;
        const segment = plan.schedules.find(
            (s) => s.startsOn <= date && (!s.endsBefore || date < s.endsBefore),
        );
        if (!segment) throw new RangeError("Missing active schedule");
        // Before any price is effective, project the first bill using its anchor price.
        const rateDate = date < plan.prices[0].effectiveFrom ? segment.anchor : date;
        const rate = checkedMinor(priceOn(plan, rateDate) * annualFactor[segment.cycle]);
        annual = checkedMinor(annual + rate);
        grouped.set(plan.category, (grouped.get(plan.category) ?? 0) + rate);
        plans.push({
            id: plan.id,
            name: plan.name,
            annual: rate,
            monthly: Math.round(rate / 12),
        });
    }
    const monthly = Math.round(annual / 12);
    // Allocate leftover minor units by largest remainder so category bars reconcile.
    const categories = Array.from(grouped, ([category, annual]) => ({
        category,
        annual,
        monthly: Math.floor(annual / 12),
    }));
    categories.sort(
        (a, b) =>
            (b.annual % 12) - (a.annual % 12) ||
            a.category.localeCompare(b.category, "en"),
    );
    const leftover = monthly - categories.reduce((sum, c) => sum + c.monthly, 0);
    for (let i = 0; i < leftover; i++) categories[i].monthly++;
    categories.sort((a, b) => b.annual - a.annual);
    return { date, currency: w.currency, annual, monthly, plans, categories };
}

export function savings(w: Workspace, selected: readonly string[], clock?: Clock) {
    return selectedSavings(forecast(w, clock), selected);
}
export function selectedSavings(
    { currency, plans }: ReturnType<typeof forecastOn>,
    selected: readonly string[],
) {
    const ids = new Set(selected);
    const annual = plans.reduce((sum, p) => (ids.has(p.id) ? sum + p.annual : sum), 0);
    return { currency, annual, monthly: Math.round(annual / 12) };
}
