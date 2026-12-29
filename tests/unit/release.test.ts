import { expect, it } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { occurrences } from "../../src/domain/occurrences";

it("T07 · Spotify keeps historical prices across a January pause and March return", () => {
    const plan = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    const rows = occurrences(
        {
            ...demo.workspace,
            plans: [
                {
                    ...plan,
                    lifecycle: [
                        {
                            kind: "paused",
                            startsOn: "2027-01-01",
                            endsBefore: "2027-03-01",
                        },
                    ],
                },
            ],
        },
        { from: "2026-07-01", until: "2027-04-01" },
    );
    expect(rows.map((r) => [r.date, r.amountMinor])).toEqual([
        ["2026-07-16", 1099],
        ["2026-08-16", 1099],
        ["2026-09-16", 1099],
        ["2026-10-16", 1199],
        ["2026-11-16", 1199],
        ["2026-12-16", 1199],
        ["2027-03-16", 1199],
    ]);
});
