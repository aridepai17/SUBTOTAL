import { billingDate, type Workspace } from "../../domain/schema";
import { todayIn } from "../../domain/billing-clock";
import { monthTotalsOn } from "../../domain/totals";
import type { Occurrence } from "../../domain/occurrences";
import { addDays } from "../../domain/recurrence";

export function validMonth(value: string | null): value is string {
    return !!value && billingDate.safeParse(value + "-01").success && value < "9999-12";
}
export function shift(month: string, offset: number) {
    const date = new Date(month + "-01");
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
}
export function calendarMonth(
    workspace: Workspace,
    month: string,
    today = todayIn(workspace.timeZone),
) {
    const { from, until, rows, total, elapsed, remaining } = monthTotalsOn(
        workspace,
        month + "-01",
        today,
    );
    const monday = workspace.preferences.weekStartsOn === "monday";
    const pad = (new Date(from).getUTCDay() + (monday ? 6 : 0)) % 7;
    const length = Number(addDays(until, -1).slice(-2));
    const grouped = new Map<string, Occurrence[]>();
    for (const row of rows) {
        const day = grouped.get(row.date) ?? [];
        day.push(row);
        grouped.set(row.date, day);
    }
    const cells = Array.from({ length: Math.ceil((pad + length) / 7) * 7 }, (_, i) => {
        if (i < pad || i >= pad + length) return null;
        const date = addDays(from, i - pad);
        const charges = grouped.get(date) ?? [];
        return {
            date,
            charges,
            total: charges.reduce((sum, r) => sum + r.amountMinor, 0),
        };
    });
    return { elapsed, remaining, until, cells, rows, total, from, monday };
}
