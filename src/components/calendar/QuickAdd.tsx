"use client";
import { useAddGuard } from "./AddDialog";
import { todayIn } from "../../domain/billing-clock";
import { useEffect, useState, type FormEvent } from "react";
import {
    readSnapshot,
    applyCommand,
    exportDraft,
    StorageFailure,
} from "../../data/guest";
import { priceInput, type Workspace } from "../../domain/schema";
import { Button } from "../ui/controls";
import "./calendar.css";
export function QuickAdd({
    workspace,
    date,
    today,
    done,
}: {
    workspace: Workspace;
    date: string;
    today: string;
    done: () => void;
}) {
    const mark = useAddGuard();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [download, setDownload] = useState<StorageFailure>();
    const [initial] = useState(workspace);
    const [firstDate] = useState(date);
    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        const name = String(form.get("service")).trim();
        const price = priceInput(initial.currency).safeParse(form.get("amount"));
        if (!name || !price.success) {
            setError(
                "Enter a service and a positive amount in " + initial.currency + ".",
            );
            return;
        }
        mark("saving");
        setBusy(true);
        setDownload(undefined);
        try {
            const id =
                download?.draft?.type === "putPlan"
                    ? download.draft.plan.id
                    : crypto.randomUUID();
            await applyCommand({
                schemaVersion: 1,
                type: "putPlan",
                workspaceId: initial.id,
                expectedRevision: initial.revision,
                currency: initial.currency,
                operationId: download?.draft?.operationId ?? crypto.randomUUID(),
                plan: {
                    id,
                    originId: id,
                    workspaceId: initial.id,
                    revision: 0,
                    createdAt: new Date().toISOString(),
                    name,
                    category: "Other",
                    serviceKey: "custom",
                    tile: "#8CFF98",
                    schedules: [
                        { startsOn: firstDate, anchor: firstDate, cycle: "monthly" },
                    ],
                    prices: [{ effectiveFrom: firstDate, amountMinor: price.data }],
                    lifecycle: [],
                },
            });
            done();
        } catch (e) {
            mark("dirty");
            setBusy(false);
            setError("Could not save. Check your workspace and retry.");
            if (e instanceof StorageFailure && e.draft) setDownload(e);
        }
    }
    return (
        <form
            onInput={(event) => {
                const data = new FormData(event.currentTarget);
                mark(data.get("service") || data.get("amount") ? "dirty" : "clean");
                setDownload(undefined);
                setError("");
            }}
            onSubmit={save}
            className="grid gap-4"
        >
            <label>
                Service
                <input
                    disabled={busy}
                    required
                    autoFocus
                    name="service"
                    maxLength={100}
                />
            </label>
            <label>
                Monthly price ({initial.currency})
                <input disabled={busy} name="amount" inputMode="decimal" required />
            </label>
            <p>
                First charge <strong>{firstDate}</strong>. Repeats monthly, using the last
                day in shorter months.
            </p>
            {firstDate < today && (
                <p>Past renewals will count toward your spending history.</p>
            )}
            {error && <p role="alert">{error}</p>}
            {download && (
                <Button
                    variant="secondary"
                    onClick={() => {
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(exportDraft(download));
                        a.download = "subtotal-draft.json";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                    }}
                >
                    Export draft
                </Button>
            )}
            <Button type="submit" busy={busy}>
                Save subscription
            </Button>
        </form>
    );
}

export function HeaderAdd({ done }: { done: () => void }) {
    const [w, setW] = useState<Workspace>();
    const [error, setError] = useState("");
    useEffect(() => {
        if (
            location.pathname === "/app" &&
            new URLSearchParams(location.search).get("sample") === "1"
        ) {
            return;
        }
        readSnapshot().then(setW, () => setError("Guest storage unavailable."));
    }, []);
    if (!w)
        return (
            <p role="status">
                {error ||
                    (location.pathname === "/app" &&
                    new URLSearchParams(location.search).get("sample") === "1"
                        ? "Return to your calendar to add plans."
                        : "Loading…")}
            </p>
        );
    const today = todayIn(w.timeZone);
    return <QuickAdd workspace={w} date={today} today={today} done={done} />;
}
