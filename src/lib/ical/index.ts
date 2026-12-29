import { occurrences, type Occurrence } from "../../domain/occurrences";
import { addDays } from "../../domain/recurrence";
import { reminderDate } from "../../domain/preferences";
import { fractionDigits, type Workspace } from "../../domain/schema";

export type Span = "month" | "year";
export function calendarWindow(from: string, span: Span) {
    // Feb 29 through Feb 28 inclusive covers a full year of renewals.
    const end = new Date(from);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    return {
        from,
        until: span === "month" ? addDays(from, 30) : end.toISOString().slice(0, 10),
    };
}
export function calendarPreview(
    w: Workspace,
    today: string,
    span: Span,
    selected: ReadonlySet<string> | null,
    lead: number,
) {
    const range = calendarWindow(today, span);
    const all = occurrences(w, range);
    const plans = new Map<string, { name: string; count: number }>();
    for (const r of all) {
        const entry = plans.get(r.planId) ?? { name: r.name, count: 0 };
        entry.count++;
        plans.set(r.planId, entry);
    }
    const events = selected === null ? all : all.filter((r) => selected.has(r.planId));
    const first = events.length ? reminderDate(events[0].date, lead) : null;
    return { range, plans, events, lead, first, sample: w.context.kind === "demo" };
}
export type CalendarPreview = ReturnType<typeof calendarPreview>;
const encoder = new TextEncoder();
// A continuation space uses one of the next line's 75 octets.
function fold(line: string) {
    let size = 0,
        out = "";
    for (const char of line) {
        const bytes = encoder.encode(char).length;
        if (size + bytes > 75) {
            out += "\r\n ";
            size = 1;
        }
        out += char;
        size += bytes;
    }
    return out;
}
function escapeText(text: string) {
    return text
        .replace(/[\\;,]/g, "\\$&")
        .replace(/\r\n|[\r\n]/g, "\\n")
        .replace(/\p{Cc}/gu, " ");
}
const compact = (date: string) => date.replaceAll("-", "");
function eventLines(r: Occurrence, sample: boolean, stamp: string, lead: number) {
    const title = escapeText(
        (sample ? "[Sample] " : "") +
            r.name +
            (r.trialConversion ? " trial ends" : " renewal"),
    );
    const digits = fractionDigits[r.currency];
    const price = (r.amountMinor / 10 ** digits).toFixed(digits);
    return [
        "BEGIN:VEVENT",
        "UID:" +
            (sample ? "sample-" : "") +
            r.planId +
            "-" +
            compact(r.date) +
            "@subtotal",
        "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + compact(r.date),
        "DTEND;VALUE=DATE:" + compact(addDays(r.date, 1)),
        "SUMMARY:" + title,
        "DESCRIPTION:Scheduled charge · " + r.currency + " " + price,
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "TRIGGER:" + (lead === 0 ? "PT0S" : "-P" + lead + "D"),
        "DESCRIPTION:" + title,
        "END:VALARM",
        "END:VEVENT",
    ];
}
export function calendarFile(preview: CalendarPreview, now = new Date()) {
    const { events, lead, sample, first } = preview;
    if (!events.length || !first || !Number.isSafeInteger(lead) || lead < 0)
        throw Error("Check the event selection and reminder lead.");
    const stamp = now
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z");
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Subtotal//Renewals//EN",
        "CALSCALE:GREGORIAN",
    ];
    for (const event of events) lines.push(...eventLines(event, sample, stamp, lead));
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
}
export function downloadCalendar(preview: CalendarPreview) {
    const blob = new Blob([calendarFile(preview)], {
        type: "text/calendar;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    try {
        const link = document.createElement("a");
        link.href = url;
        link.download =
            "subtotal-" +
            (preview.sample ? "sample-" : "") +
            "renewals-" +
            preview.range.from +
            ".ics";
        link.click();
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}
