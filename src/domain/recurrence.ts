import { billingDate, type Cycle } from "./schema";

export type DateWindow = { from: string; until: string };
export function checkWindow({ from, until }: DateWindow) {
    billingDate.parse(from);
    billingDate.parse(until);
    if (from > until) throw new RangeError("Window ends before its start");
}
const day = 86_400_000;
function dateText(date: Date) {
    if (
        date.getUTCFullYear() < 1 ||
        date.getUTCFullYear() > 9999 ||
        !Number.isFinite(date.getTime())
    )
        throw new RangeError("Outside supported calendar");
    return date.toISOString().slice(0, 10);
}
// UTC is only a coordinate system for date-only values, never a billing timezone.
export function addDays(date: string, days: number) {
    if (!Number.isSafeInteger(days)) throw new RangeError("Expected whole days");
    return dateText(new Date(Date.parse(billingDate.parse(date)) + days * day));
}
function monthNumber(date: string) {
    return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

export function* billingDates(
    anchor: string,
    cycle: Cycle,
    window: DateWindow,
): Generator<string> {
    checkWindow(window);
    billingDate.parse(anchor);
    const { from, until } = window;
    if (anchor >= until || from === until) return;
    if (cycle === "weekly") {
        const week = 7 * day;
        const first = Date.parse(anchor);
        const offset = Math.max(0, Math.ceil((Date.parse(from) - first) / week));
        const stop = Date.parse(until);
        for (let time = first + offset * week; time < stop; time += week)
            yield dateText(new Date(time));
        return;
    }
    const step = { monthly: 1, quarterly: 3, yearly: 12 }[cycle];
    const base = monthNumber(anchor);
    const wantedDay = Number(anchor.slice(-2));
    const skip = Math.max(0, Math.ceil((monthNumber(from) - base) / step));
    const stop = monthNumber(until);
    for (let month = base + skip * step; month <= stop; month += step) {
        const last = new Date(0);
        last.setUTCFullYear(Math.floor(month / 12), (month % 12) + 1, 0);
        last.setUTCDate(Math.min(wantedDay, last.getUTCDate()));
        const date = dateText(last);
        if (date >= from && date < until) yield date;
    }
}
