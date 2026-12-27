import { addDays } from "./recurrence";
export type Clock = () => Date;
const systemClock: Clock = () => new Date();
function reader(timeZone: string) {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        calendar: "iso8601",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
    return (time: number) => {
        const parts = formatter.formatToParts(time);
        const part = (key: string) => parts.find((p) => p.type === key)!.value;
        return [part("year").padStart(4, "0"), part("month"), part("day")].join("-");
    };
}
export function todayIn(timeZone: string, clock: Clock = systemClock) {
    return reader(timeZone)(clock().getTime());
}
export function upcomingWindow(timeZone: string, clock: Clock = systemClock) {
    const from = todayIn(timeZone, clock);
    return { from, until: addDays(from, 30) };
}
// Find the next local date change even on 23- and 25-hour days.
export function watchBillingDay(
    timeZone: string,
    notify: (date: string) => void,
    clock: Clock = systemClock,
) {
    const read = reader(timeZone);
    let previous: string | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
        clearTimeout(timer);
        const now = clock().getTime();
        const date = read(now);
        let low = now,
            high = now + 36 * 3600000;
        while (high - low > 1) {
            const mid = Math.floor((low + high) / 2);
            if (read(mid) === date) low = mid;
            else high = mid;
        }
        timer = setTimeout(sync, high - now);
        if (date !== previous) {
            previous = date;
            notify(date);
        }
    }
    function visible() {
        if (document.visibilityState === "visible") sync();
    }
    sync();
    if (typeof document !== "undefined")
        document.addEventListener("visibilitychange", visible);
    return () => {
        clearTimeout(timer);
        if (typeof document !== "undefined")
            document.removeEventListener("visibilitychange", visible);
    };
}
