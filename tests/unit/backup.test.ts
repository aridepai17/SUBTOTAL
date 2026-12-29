import { expect, it } from "vitest";
import { applyLocal, RevisionConflict } from "../../src/data/mutations";
import { workspace } from "../../src/domain/schema";
import { demo } from "../../src/fixtures/samples";
import { backup, readBackup, restore, preview, listCommand } from "../../src/lib/backup";

const at = "2026-12-29T00:00:00.000Z";
const source = workspace.parse({
    ...demo.workspace,
    context: { kind: "guest" },
    revision: 1,
    plans: demo.workspace.plans.map((p) => ({
        ...p,
        revision: 1,
        notes: "Personal",
        lifecycle: [{ kind: "paused", startsOn: "2027-03-01", endsBefore: "2027-04-01" }],
    })),
});
const empty = {
    ...source,
    id: crypto.randomUUID(),
    plans: [],
    trackingStart: "2026-12-29",
    timeZone: "UTC",
};
const file = backup(source, at);
const decode = (input: unknown) => readBackup(JSON.stringify(input));

it("restores every history and preference under new local identities", () => {
    const copy = applyLocal(empty, restore(empty, decode(file), "replace")!);
    expect(backup(copy, at)).toEqual(file);
    expect(copy.plans[0].id).not.toBe(source.plans[0].id);
    expect(
        copy.plans.every(
            (p) => p.workspaceId === empty.id && p.revision === copy.revision,
        ),
    ).toBe(true);
    expect(preview(copy, decode(file)).identical).toBe(file.plans.length);
    expect(restore(copy, decode(file), "merge")).toBeNull();
});
it("migrates version 1 and validates both identifiers before removing local IDs", () => {
    const legacy = {
        ...file,
        schemaVersion: 1,
        plans: file.plans.map((p, i) => ({ ...p, id: source.plans[i].id })),
    };
    expect(decode(legacy)).toEqual(file);
    legacy.plans[1].id = legacy.plans[0].id;
    expect(() => decode(legacy)).toThrow(/invalid/);
});
it("distinguishes conflicts by origin and preserves destination settings on merge", () => {
    const partial = applyLocal(
        empty,
        restore(empty, { ...file, plans: file.plans.slice(0, 1) }, "merge")!,
    );
    const edited = decode(file);
    edited.plans[0].notes = "Updated";
    const origin = edited.plans[0].originId;
    expect(preview(partial, edited).conflicts).toHaveLength(1);
    expect(() => restore(partial, edited, "merge")).toThrow(/Resolve/);
    const keep = applyLocal(
        partial,
        restore(partial, edited, "merge", { [origin]: "keep" })!,
    );
    expect(keep.plans[0].notes).toBe("Personal");
    const use = applyLocal(
        partial,
        restore(partial, edited, "merge", { [origin]: "use" })!,
    );
    expect(use.plans[0].id).toBe(partial.plans[0].id);
    expect(use.plans[0].notes).toBe("Updated");
    expect(use.trackingStart).toBe(file.trackingStart);
    expect(use.timeZone).toBe("UTC");
});
it("blocks stale changes and requires replacement to switch currency", () => {
    const foreign = { ...file, currency: "INR" as const };
    expect(() => restore(source, foreign, "merge")).toThrow(/currenc/);
    const command = restore(source, foreign, "replace")!;
    expect(applyLocal(source, command).currency).toBe("INR");
    const cleared = applyLocal(source, listCommand(source, { ...source, plans: [] }));
    expect(cleared.preferences).toEqual(source.preferences);
    expect(() => applyLocal(cleared, command)).toThrow(RevisionConflict);
    expect(applyLocal(cleared, listCommand(cleared, source)).plans).toHaveLength(6);
});
it("rejects malformed files, invalid histories and injected ownership", () => {
    expect(() => readBackup("{")).toThrow(/JSON/);
    for (const invalid of [
        { schemaVersion: 3 },
        { currency: "XXX" },
        { timeZone: "Invalid/Zone" },
        { trackingStart: "2027-02-29" },
        { plans: [file.plans[0], file.plans[0]] },
        { plans: [{ ...file.plans[0], workspaceId: source.id }] },
        {
            plans: [
                {
                    ...file.plans[0],
                    prices: [...file.plans[0].prices, ...file.plans[0].prices],
                },
            ],
        },
    ]) {
        expect(() => decode({ ...file, ...invalid })).toThrow();
    }
});

it("exports account history without owner or workspace identifiers", () => {
    const account = backup(
        { ...source, context: { kind: "account", ownerId: crypto.randomUUID() } },
        at,
    );
    expect(account).toEqual(file);
    expect(decode(account).plans).toHaveLength(source.plans.length);
});
