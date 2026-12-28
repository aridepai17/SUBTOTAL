import { it, expect } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { calendarMonth, shift, validMonth } from "../../src/components/calendar/month";
it("pads whole weeks and honors Monday starts", () => {
    const w = demo.workspace;
    expect(calendarMonth(w, "2026-02").cells).toHaveLength(28);
    expect(calendarMonth(w, "2026-12").cells).toHaveLength(35);
    expect(calendarMonth(w, "2026-08").cells).toHaveLength(42);
    const monday = {
        ...w,
        preferences: { ...w.preferences, weekStartsOn: "monday" as const },
    };
    expect(calendarMonth(monday, "2026-02").cells[6]?.date).toBe("2026-02-01");
    expect(calendarMonth(w, "2028-02").cells.filter(Boolean)).toHaveLength(29);
});
it("reconciles cell totals and limits month input to supported windows", () => {
    const { cells, total } = calendarMonth(demo.workspace, "2026-12");
    expect(cells.reduce((sum, cell) => sum + (cell?.total ?? 0), 0)).toBe(total);
    expect(total).toBeGreaterThan(0);
    expect(shift("2026-12", 1)).toBe("2027-01");
    expect(shift("2027-01", -1)).toBe("2026-12");
    for (const invalid of [null, "2026-13", "2026-2", "0000-01", "9999-12"])
        expect(validMonth(invalid)).toBe(false);
});
