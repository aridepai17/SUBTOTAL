import { expect, it } from "vitest";
import { demo } from "../../src/fixtures/samples";
import {
    cancelPlan,
    undoCancellation,
    cancellationPreview,
    restartPlan,
    renewal,
} from "../../src/domain/lifecycle";
import { statusOn, occurrences } from "../../src/domain/occurrences";
import { upcomingAgenda } from "../../src/domain/agenda";
const { workspace: w, today } = demo;
const trial = w.plans.find((p) => p.name === "Duolingo Max")!;
const music = w.plans.find((p) => p.name === "Spotify")!;
it("excludes conversion day and starts a separate paid period", () => {
    const date = "2027-01-02";
    const { record, last, first } = cancellationPreview(w, trial, today, date);
    expect(first?.date).toBe(date);
    expect(last).toBeUndefined();
    expect(statusOn(record, today)).toBe("trial");
    expect(statusOn(record, date)).toBe("cancelled");
    expect(upcomingAgenda({ ...w, plans: [record] }, today).trials).toHaveLength(0);
    const next = restartPlan(w, record, "2027-01-03", "2027-02-01", "20");
    expect(next.schedules[0]).toEqual({
        ...trial.schedules[0],
        endsBefore: "2027-02-01",
    });
    expect(statusOn(next, date)).toBe("cancelled");
    expect(renewal(w, next, today)).toEqual({ date: "2027-02-01", amountMinor: 2000 });
});
it("keeps past prices and excludes the cancelled gap", () => {
    const { record, last, first, removed } = cancellationPreview(
        w,
        music,
        today,
        "2026-11-16",
    );
    expect(last?.date).toBe("2026-10-16");
    expect(first?.date).toBe("2026-11-16");
    expect(removed.map((r) => r.date)).toEqual(["2026-11-16", "2026-12-16"]);
    const next = restartPlan(w, record, today, "2027-01-31", "13");
    expect(
        occurrences(
            { ...w, plans: [next] },
            { from: "2026-09-01", until: "2027-03-01" },
        ).map((r) => [r.date, r.amountMinor]),
    ).toEqual([
        ["2026-09-16", 1099],
        ["2026-10-16", 1199],
        ["2027-01-31", 1300],
        ["2027-02-28", 1300],
    ]);
    expect(() => cancelPlan(next, today)).toThrow();
    expect(() => restartPlan(w, record, today, "2026-12-01", "10")).toThrow();
    expect(() => restartPlan(w, record, today, today, "0")).toThrow();
});
it("closes an open pause without backfilling skipped charges", () => {
    const stopped = cancelPlan(
        { ...music, lifecycle: [{ kind: "paused", startsOn: "2026-11-01" }] },
        today,
    );
    expect(statusOn(stopped, "2026-12-16")).toBe("paused");
    expect(statusOn(stopped, today)).toBe("cancelled");
    expect(renewal(w, stopped, "2026-11-01")).toBeUndefined();
});
it("undoing a future cancellation leaves a current pause open", () => {
    const paused = {
        ...music,
        lifecycle: [{ kind: "paused" as const, startsOn: today }],
    };
    const stop = cancelPlan(paused, "2027-01-16");
    const restored = undoCancellation(stop, today);
    expect(statusOn(restored, "2027-01-16")).toBe("paused");
    expect(renewal(w, restored, today)).toBeUndefined();
    expect(() => undoCancellation(stop, "2027-01-16")).toThrow();
});
