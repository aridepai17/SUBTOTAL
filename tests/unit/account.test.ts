import { it, expect, vi } from "vitest";
import { single } from "../../src/fixtures/samples";
import { account, expand } from "../../src/data/account";
import { reconcile, matches } from "../../src/data/merge";
import { project, RevisionConflict } from "../../src/data/mutations";
import type { Workspace, Command } from "../../src/domain/schema";
const uuid = () => crypto.randomUUID();
const local: Workspace = { ...single.workspace, context: { kind: "guest" } };
const cloud: Workspace = {
    ...local,
    id: uuid(),
    plans: [],
    context: { kind: "account", ownerId: uuid() },
};
const source = local.plans[0];
const saved = reconcile(local, cloud, {}).reduce(project, cloud);
const target = saved.plans[0];
it("imports into the destination while retaining origin and history", () => {
    expect(target.id).not.toBe(source.id);
    expect(target).toMatchObject({
        workspaceId: cloud.id,
        originId: source.originId,
        prices: source.prices,
        schedules: source.schedules,
    });
    expect(() => reconcile(cloud, local, {})).toThrow();
    expect(() => reconcile({ ...local, currency: "EUR" }, saved, {})).toThrow(
        /currencies/,
    );
});
it("prefers origin over a similar plan and requires explicit choices", () => {
    const other = { ...target, id: uuid(), originId: uuid() };
    expect(matches(local, { ...saved, plans: [other, target] })[0].match).toBe(target);
    expect(matches(local, { ...saved, plans: [other] })[0].match).toBe(other);
    expect(() => reconcile(local, saved, {})).toThrow(/Choose/);
    expect(reconcile(local, saved, { [source.id]: "account" })).toEqual([]);
    const both = reconcile(local, saved, { [source.id]: "both" }).reduce(project, saved);
    expect(both.plans).toHaveLength(2);
    expect(both.plans[1].originId).not.toBe(target.originId);
    const renamed = { ...local, plans: [{ ...source, name: "New" }] };
    const replaced = reconcile(renamed, saved, { [source.id]: "local" }).reduce(
        project,
        saved,
    );
    expect(replaced.plans).toHaveLength(1);
    expect(replaced.plans[0]).toMatchObject({
        id: target.id,
        name: "New",
        createdAt: target.createdAt,
    });
});
it("expands selected plans into consecutive operations and rejects stale selections", () => {
    const w = reconcile(local, saved, { [source.id]: "both" }).reduce(project, saved);
    const c: Command = {
        schemaVersion: 1,
        workspaceId: w.id,
        operationId: uuid(),
        expectedRevision: w.revision,
        type: "managePlans",
        action: "Delete",
        date: single.today,
        ids: w.plans.map((p) => p.id),
    };
    const ops = expand(w, c);
    expect(ops.map((o) => o.expectedRevision)).toEqual([w.revision, w.revision + 1]);
    expect(ops.reduce(project, w).plans).toEqual([]);
    expect(() => expand({ ...w, revision: w.revision + 1 }, c)).toThrow(RevisionConflict);
});

it("retains all similar matches and refuses an ambiguous replacement", () => {
    const first = { ...target, originId: uuid(), notes: "first" };
    const second = { ...target, id: uuid(), originId: uuid(), paymentNickname: "second" };
    const ambiguous = { ...saved, plans: [first, second] };
    expect(matches(local, ambiguous)[0].candidates).toEqual([first, second]);
    expect(matches(local, ambiguous)[0].match).toBeUndefined();
    expect(() => reconcile(local, ambiguous, { [source.id]: "local" })).toThrow(
        /Several/,
    );
    expect(reconcile(local, ambiguous, { [source.id]: "account" })).toEqual([]);
    const imported = reconcile(local, ambiguous, { [source.id]: "both" }).reduce(
        project,
        ambiguous,
    );
    expect(imported.plans.slice(0, 2)).toEqual(ambiguous.plans);
    expect(imported.plans).toHaveLength(3);
});

it("replays the original expanded batch after both responses are lost and polling advances", async () => {
    const w = reconcile(local, saved, { [source.id]: "both" }).reduce(project, saved);
    const c: Command = {
        schemaVersion: 1,
        workspaceId: w.id,
        operationId: uuid(),
        expectedRevision: w.revision,
        type: "managePlans",
        action: "Delete",
        date: single.today,
        ids: w.plans.map((p) => p.id),
    };
    let remote = w;
    const requests: string[] = [];
    let verified = true;
    const fetcher = vi.fn(async (_url: unknown, opts: RequestInit) => {
        const body = String(opts.body);
        const data = JSON.parse(body) as { commands?: Command[] };
        if (data.commands) {
            requests.push(body);
            if (requests.length === 1) remote = data.commands.reduce(project, remote);
            if (requests.length <= 2) throw Error("Lost response");
        }
        return new Response(JSON.stringify(remote));
    });
    vi.stubGlobal("fetch", fetcher);
    try {
        const repo = account(
            w.context.kind === "account" ? w.context.ownerId : "",
            () => {},
            () => verified,
        );
        await repo.readSnapshot();
        await expect(repo.applyCommand(c)).rejects.toThrow("Lost response");
        await repo.readSnapshot();
        verified = false;
        await expect(repo.applyCommand(c)).rejects.toThrow(/Verify/);
        expect(requests).toHaveLength(2);
        verified = true;
        await expect(repo.applyCommand(c)).resolves.toEqual(remote);
        expect(requests).toHaveLength(3);
        expect(new Set(requests).size).toBe(1);
        expect(remote.plans).toEqual([]);
        await expect(
            repo.applyCommand({ ...c, operationId: uuid() }),
        ).rejects.toBeInstanceOf(RevisionConflict);
    } finally {
        vi.unstubAllGlobals();
    }
});

it("omits unchecked browser plans without leaving revision gaps or changing the source", () => {
    const second = { ...source, id: uuid(), originId: uuid() };
    const guest = { ...local, plans: [source, second] };
    const ops = reconcile(guest, cloud, { [source.id]: "skip" });
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
        expectedRevision: cloud.revision,
        initializeCurrency: true,
        plan: { originId: second.originId },
    });
    expect(guest.plans).toEqual([source, second]);
});
