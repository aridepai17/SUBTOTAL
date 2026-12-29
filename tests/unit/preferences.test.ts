import { expect, it } from "vitest";
import { displayDate, leadText, reminderDate } from "../../src/domain/preferences";
import { backup } from "../../src/data/local-export";
import { demo } from "../../src/fixtures/samples";
it("keeps billing dates independent of the system timezone", () => {
    expect(displayDate("2027-01-02", "day-first")).toBe("02/01/2027");
    expect(displayDate("2027-01-02", "month-first")).toBe("01/02/2027");
    expect(displayDate("2027-01-02", "iso")).toBe("2027-01-02");
    expect(reminderDate("2027-01-02", 3)).toBe("2026-12-30");
    expect(reminderDate("2024-03-01", 1)).toBe("2024-02-29");
    expect(leadText(1)).toBe("1 day before renewal");
    expect(leadText(0)).toBe("On the renewal date");
});
it("exports only guest data with stable origins and no workspace ownership", () => {
    const at = "2026-12-29T00:00:00.000Z";
    expect(() => backup(demo.workspace, at)).toThrow();
    const w = { ...demo.workspace, context: { kind: "guest" as const } };
    const file = backup(w, at);
    expect(file.plans).toHaveLength(6);
    expect(file.plans[0].originId).toBe(w.plans[0].originId);
    expect(file.plans[0]).not.toHaveProperty("workspaceId");
    expect(file).not.toHaveProperty("context");
    expect(file.preferences).toEqual(w.preferences);
});
