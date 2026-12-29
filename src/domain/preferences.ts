import type { Workspace } from "./schema";
import { addDays } from "./recurrence";
export type Preferences = Workspace["preferences"];
export function displayDate(date: string, format: Preferences["dateFormat"]) {
    const [year, month, day] = date.split("-");
    if (format === "iso") return date;
    return format === "day-first"
        ? [day, month, year].join("/")
        : [month, day, year].join("/");
}
export function leadText(days: number) {
    return days === 0
        ? "On the renewal date"
        : days + " day" + (days === 1 ? "" : "s") + " before renewal";
}
export function reminderDate(date: string, days: number) {
    try {
        return addDays(date, -days);
    } catch {
        return null;
    }
}
export function compactDate(date: string, format: Preferences["dateFormat"]) {
    return format === "iso" ? date.slice(5) : displayDate(date, format).slice(0, 5);
}
