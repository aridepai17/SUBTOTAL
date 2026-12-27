import { it, expect } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import source from "../fixtures/demo.json";
import tablet from "../fixtures/single.json";
import {
    occurrences,
    statusOn,
    upcomingCharges,
    type Occurrence,
} from "../../src/domain/occurrences";

function sum(rows: Occurrence[]) {
    return rows.reduce((total, row) => total + row.amountMinor, 0);
}
it("reproduces the original six months with historical prices", () => {
    const rows = occurrences(demo.workspace, { from: "2026-07-01", until: "2027-01-01" });
    const totals = ["07", "08", "09", "10", "11", "12"].map((month) =>
        sum(rows.filter((r) => r.date.slice(5, 7) === month)),
    );
    expect(totals).toEqual(source.expectedMinor.history);
    expect(sum(rows)).toBe(24582);
    expect(sum(rows.filter((r) => r.name === "Spotify"))).toBe(6894);
    const december = rows.filter((r) => r.date >= "2026-12-01");
    expect(sum(december.filter((r) => r.date < demo.today))).toBe(
        source.expectedMinor.elapsed,
    );
    expect(sum(december.filter((r) => r.date >= demo.today))).toBe(
        source.expectedMinor.remaining,
    );
});
it("projects the six renewals across the year boundary", () => {
    const rows = upcomingCharges(demo.workspace, () => new Date(demo.today));
    expect(rows.map((r) => r.name)).toEqual([
        "iCloud+",
        "Duolingo Max",
        "Netflix",
        "Amazon Prime",
        "Spotify",
        "Figma",
    ]);
    expect(sum(rows)).toBe(source.expectedMinor.next30);
    expect(
        demo.workspace.plans.filter((p) => statusOn(p, demo.today) === "active"),
    ).toHaveLength(5);
});
it("keeps the tablet clock separate and today payable", () => {
    const rows = upcomingCharges(single.workspace, () => new Date(single.today));
    expect(rows.map((r) => r.date)).toEqual([single.today]);
    expect(sum(rows)).toBe(tablet.expectedMinor.next30);
});
