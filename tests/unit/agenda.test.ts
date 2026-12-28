import { it, expect } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import { calendarMonth } from "../../src/components/calendar/month";
import { upcomingAgenda, nextCharge } from "../../src/domain/agenda";
it("keeps the rolling ledger independent of the selected month", () => {
    const { workspace: w, today } = demo;
    expect(calendarMonth(w, "2026-12", today)).toMatchObject({
        elapsed: 4248,
        remaining: 299,
        total: 4547,
    });
    expect(calendarMonth(w, "2026-11", today).remaining).toBe(0);
    expect(calendarMonth(w, "2027-01", today).elapsed).toBe(0);
    const a = upcomingAgenda(w, today);
    expect(a.total).toBe(21446);
    expect(a.rows.map((r) => r.name)).toEqual([
        "iCloud+",
        "Duolingo Max",
        "Netflix",
        "Amazon Prime",
        "Spotify",
        "Figma",
    ]);
    expect(a.trials.map((r) => r.name)).toEqual(["Duolingo Max"]);
    expect(upcomingAgenda(w, "2026-12-26").trials).toHaveLength(0);
    expect(upcomingAgenda(w, "2027-01-02").trials).toHaveLength(0);
});
it("counts today as remaining and skips paused intervals", () => {
    const { workspace: w, today } = single;
    expect(calendarMonth(w, "2026-12", today).remaining).toBe(1199);
    const plan = {
        ...w.plans[0],
        lifecycle: [
            { kind: "paused" as const, startsOn: today, endsBefore: "2028-05-01" },
        ],
    };
    const paused = { ...w, plans: [plan] };
    expect(upcomingAgenda(paused, today)).toMatchObject({ paused: true, rows: [] });
    expect(nextCharge(paused, today)).toBe("2028-05-28");
    expect(nextCharge({ ...w, plans: [] }, today)).toBeUndefined();
});
it("excludes conversions blocked on their billing date", () => {
    const w = demo.workspace;
    const plans = w.plans.map((p) => ({
        ...p,
        lifecycle: [{ kind: "cancelled" as const, startsOn: "2027-01-02" }],
    }));
    expect(upcomingAgenda({ ...w, plans }, demo.today).trials).toEqual([]);
});
