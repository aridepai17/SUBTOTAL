import { it, expect, vi, afterEach } from "vitest";
import { todayIn, upcomingWindow, watchBillingDay } from "../../src/domain/billing-clock";
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});
it("uses the workspace date from one instant", () => {
    const clock = () => new Date("2026-12-31T18:30:00Z");
    expect(todayIn("America/New_York", clock)).toBe("2026-12-31");
    expect(upcomingWindow("Asia/Kolkata", clock)).toEqual({
        from: "2027-01-01",
        until: "2027-01-31",
    });
});
it.each([
    ["2026-03-08T05:00:00Z", 23, "2026-03-09"],
    ["2026-11-01T04:00:00Z", 25, "2026-11-02"],
] as const)("tracks midnight from %s", (start, hours, next) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(start));
    const notify = vi.fn();
    const stop = watchBillingDay("America/New_York", notify);
    vi.advanceTimersByTime(hours * 3600000 - 1);
    expect(notify).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(notify).toHaveBeenLastCalledWith(next);
    stop();
    expect(vi.getTimerCount()).toBe(0);
});
it("refreshes after a suspended tab becomes visible and detaches on cleanup", () => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", doc);
    let time = "2026-01-01";
    const notify = vi.fn();
    const stop = watchBillingDay("UTC", notify, () => new Date(time));
    time = "2026-01-03";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(notify).toHaveBeenLastCalledWith(time);
    stop();
    time = "2026-01-04";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(notify).toHaveBeenCalledTimes(2);
});
