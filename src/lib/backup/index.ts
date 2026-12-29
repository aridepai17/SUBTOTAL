import { z } from "zod";
import { workspace, type Plan, type Workspace, type Command } from "../../domain/schema";

export function portable(p: Plan) {
    return {
        originId: p.originId,
        createdAt: p.createdAt,
        name: p.name,
        category: p.category,
        serviceKey: p.serviceKey,
        tile: p.tile,
        paymentNickname: p.paymentNickname,
        website: p.website,
        notes: p.notes,
        schedules: p.schedules,
        prices: p.prices,
        lifecycle: p.lifecycle,
    };
}
type RecordData = ReturnType<typeof portable>;
export function backup(w: Workspace, exportedAt: string) {
    if (w.context.kind !== "guest")
        throw Error("Only guest workspaces can be exported here.");
    return {
        schemaVersion: 2 as const,
        exportedAt,
        currency: w.currency,
        timeZone: w.timeZone,
        trackingStart: w.trackingStart,
        preferences: w.preferences,
        plans: w.plans.map(portable),
    };
}
export type Backup = ReturnType<typeof backup>;
const { currency, timeZone, trackingStart, preferences } = workspace.shape;
const header = z.strictObject({
    schemaVersion: z.union([z.literal(1), z.literal(2)]),
    exportedAt: z.iso.datetime(),
    currency,
    timeZone,
    trackingStart,
    preferences,
    plans: z.array(z.unknown()),
});
const record = z.record(z.string(), z.unknown());
// Temporary owner for schema validation only. Never written to storage.
const guestId = "00000000-0000-4000-8000-000000000001";

export function readBackup(text: string, destination?: Workspace): Backup {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        throw Error("Invalid JSON. Choose a Subtotal backup.");
    }
    const version = record.safeParse(raw);
    if (
        !version.success ||
        (version.data.schemaVersion !== 1 && version.data.schemaVersion !== 2)
    )
        throw Error("Unsupported backup version. Choose a version 1 or 2 file.");
    const parsed = header.safeParse(raw);
    if (!parsed.success)
        throw Error(
            "Invalid backup field · " + String(parsed.error.issues[0].path[0] ?? "file"),
        );
    const file = parsed.data;
    const invalid: number[] = [];
    const ids = new Set<string>(),
        origins = new Set<string>();
    const plans: Plan[] = [];
    for (const [i, item] of file.plans.entries()) {
        const row = record.safeParse(item);
        if (
            !row.success ||
            "workspaceId" in row.data ||
            "revision" in row.data ||
            (file.schemaVersion === 2 && "id" in row.data)
        ) {
            invalid.push(i + 1);
            continue;
        }
        // Version 1 included local IDs. Validate them before discarding them.
        const candidate = workspace.shape.plans.element.safeParse({
            ...row.data,
            id: file.schemaVersion === 1 ? row.data.id : row.data.originId,
            workspaceId: guestId,
            revision: 1,
        });
        if (
            !candidate.success ||
            ids.has(candidate.data.id) ||
            origins.has(candidate.data.originId)
        ) {
            invalid.push(i + 1);
            continue;
        }
        const p = candidate.data;
        ids.add(p.id);
        origins.add(p.originId);
        plans.push(p);
    }
    const source = workspace.parse({
        schemaVersion: 1,
        context: { kind: "guest" },
        id: guestId,
        revision: 1,
        currency: file.currency,
        timeZone: file.timeZone,
        trackingStart: file.trackingStart,
        preferences: file.preferences,
        plans,
    });
    const normalized = backup(source, file.exportedAt);
    if (invalid.length) {
        const counts = destination && preview(destination, normalized);
        const prefix = counts
            ? counts.fresh.length +
              " new · " +
              counts.identical +
              " identical · " +
              counts.conflicts.length +
              " conflicting · "
            : "";
        throw Error(
            prefix +
                invalid.length +
                " invalid · Check subscription " +
                invalid[0] +
                " for duplicate IDs, fields or history. Nothing imported.",
        );
    }
    return normalized;
}

export function preview(w: Workspace, file: Backup) {
    const existing = new Map(w.plans.map((p) => [p.originId, p]));
    const fresh: RecordData[] = [],
        conflicts: { current: RecordData; incoming: RecordData }[] = [];
    let identical = 0;
    for (const incoming of file.plans) {
        const prior = existing.get(incoming.originId);
        if (!prior) {
            fresh.push(incoming);
            continue;
        }
        const current = portable(prior);
        // Both sides have canonical field order from the same strict plan schema.
        if (
            w.currency === file.currency &&
            JSON.stringify(current) === JSON.stringify(incoming)
        )
            identical++;
        else conflicts.push({ current, incoming });
    }
    return { fresh, conflicts, identical };
}

export function restore(
    w: Workspace,
    file: Backup,
    mode: "merge" | "replace",
    choices: Record<string, "keep" | "use"> = {},
): Command | null {
    if (w.context.kind !== "guest") throw Error("Choose a guest workspace.");
    const merge = mode === "merge";
    if (merge && file.currency !== w.currency)
        throw Error("Merge requires matching currencies.");
    const { fresh, conflicts } = preview(w, file);
    const writes = new Map<string, RecordData>();
    if (merge) {
        for (const { incoming } of conflicts) {
            const choice = choices[incoming.originId];
            if (choice !== "keep" && choice !== "use")
                throw Error("Resolve every conflict.");
            if (choice === "use") writes.set(incoming.originId, incoming);
        }
        if (!fresh.length && !writes.size) return null;
    }
    const plans: Plan[] = merge
        ? w.plans.map((p) => ({ ...p, ...writes.get(p.originId) }))
        : [];
    for (const row of merge ? fresh : file.plans)
        plans.push({ ...row, id: crypto.randomUUID(), workspaceId: w.id, revision: 0 });
    let start =
        merge && w.trackingStart < file.trackingStart
            ? w.trackingStart
            : file.trackingStart;
    for (const p of plans)
        if (p.schedules[0].anchor < start) start = p.schedules[0].anchor;
    const settings = merge ? w : file;
    return listCommand(w, {
        plans,
        trackingStart: start,
        currency: settings.currency,
        timeZone: settings.timeZone,
        preferences: settings.preferences,
    });
}

export function listCommand(
    w: Workspace,
    source: Pick<
        Workspace,
        "plans" | "currency" | "trackingStart" | "timeZone" | "preferences"
    >,
): Command {
    const { plans, currency, trackingStart, timeZone, preferences } = source;
    return {
        schemaVersion: 1,
        type: "restoreGuest",
        operationId: crypto.randomUUID(),
        workspaceId: w.id,
        expectedRevision: w.revision,
        plans,
        currency,
        trackingStart,
        timeZone,
        preferences,
    };
}
