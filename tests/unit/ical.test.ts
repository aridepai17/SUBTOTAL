import { expect, it } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import { calendarFile, calendarPreview, calendarWindow } from "../../src/lib/ical";
import type { Workspace } from "../../src/domain/schema";
const today = "2027-01-31";
const plan = {
    ...single.workspace.plans[0],
    schedules: [{ startsOn: today, anchor: today, cycle: "monthly" as const }],
    notes: "Private note",
    paymentNickname: "Private card",
};
const w: Workspace = { ...single.workspace, context: { kind: "guest" }, plans: [plan] };
const stamp = new Date("2027-01-31T13:14:15.123Z");
const year = (input = w) => calendarPreview(input, today, "year", null, 3);
const unfold = (text: string) => text.replace(/\r\n /g, "");
it("writes clamped all-day renewals with stable identities and display alarms", () => {
    const data = year();
    expect(data.first).toBe("2027-01-28");
    const text = unfold(calendarFile(data, stamp));
    const events = text.split("BEGIN:VEVENT\r\n").slice(1);
    expect(events).toHaveLength(12);
    expect(events[1]).toContain(
        "DTSTART;VALUE=DATE:20270228\r\nDTEND;VALUE=DATE:20270301",
    );
    expect(events[2]).toContain(
        "DTSTART;VALUE=DATE:20270331\r\nDTEND;VALUE=DATE:20270401",
    );
    expect(text).not.toMatch(/Private|RRULE|TZID/);
    for (const event of events) {
        expect(event).toContain("DTSTAMP:20270131T131415Z");
        expect(event).toContain("BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P3D");
    }
    const ids = (s: string) => s.match(/^UID:.+$/gm);
    expect(new Set(ids(text)).size).toBe(12);
    expect(ids(unfold(calendarFile(data)))).toEqual(ids(text));
});
it("excludes day 30 and includes leap dates in the annual window", () => {
    expect(calendarWindow("2028-02-29", "year").until).toBe("2029-03-01");
    expect(calendarPreview(w, "2027-01-01", "month", null, 2).events).toHaveLength(0);
    expect(calendarPreview(w, "2027-01-02", "month", null, 2).events).toHaveLength(1);
    expect(calendarFile(calendarPreview(w, "2028-02-01", "month", null, 0))).toContain(
        "DTSTART;VALUE=DATE:20280229",
    );
});
it("filters plans, respects schedule changes and skips cancellations on re-export", () => {
    const stopped = year({
        ...w,
        plans: [
            {
                ...plan,
                lifecycle: [
                    { kind: "paused", startsOn: "2027-02-28", endsBefore: "2027-03-20" },
                    { kind: "cancelled", startsOn: "2027-04-30" },
                ],
                prices: [
                    ...plan.prices,
                    { effectiveFrom: "2027-03-01", amountMinor: 999 },
                ],
            },
        ],
    });
    expect(stopped.events.map((r) => r.date)).toEqual([today, "2027-03-31"]);
    expect(calendarFile(stopped)).toContain("USD 9.99");
    const selected = new Set([
        demo.workspace.plans.find((p) => p.name === "Duolingo Max")!.id,
    ]);
    const subset = calendarPreview(demo.workspace, demo.today, "month", selected, 0);
    expect(subset.events).toHaveLength(1);
    expect(calendarFile(subset)).toContain("[Sample] Duolingo Max trial ends");
    expect(calendarFile(subset)).toContain("TRIGGER:PT0S");
    expect(() =>
        calendarFile(calendarPreview(w, today, "month", new Set(), 2)),
    ).toThrow();
});
it("escapes text and folds by UTF-8 octets without splitting characters", () => {
    const name = "Music, Games; \\Store\r\nBEGIN:VEVENT " + "🎧അ".repeat(26);
    const text = calendarFile(year({ ...w, plans: [{ ...plan, name }] }));
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
    for (const line of text.split("\r\n"))
        expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(unfold(text)).toContain(
        String.raw`Music\, Games\; \\Store\nBEGIN:VEVENT ` + "🎧അ".repeat(26),
    );
    expect(text.match(/^BEGIN:VEVENT\r?$/gm)).toHaveLength(12);
});
