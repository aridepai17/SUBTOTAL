"use client";
import { displayDate } from "../../../domain/preferences";

import { Suspense, useEffect, useState, useRef, useMemo } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Screen } from "../../../components/shell/Shell";
import { money } from "../../../components/shell/Views";
import { useWorkspace } from "../../../components/shell/Workspace";
import { forecastOn } from "../../../domain/forecasts";
import { chips, defaults, subscriptions } from "../../../domain/subscriptions";
import { eligible, type Management } from "../../../domain/manage";
import { useRepository } from "../../../components/shell/Workspace";
import { Menu, Confirm } from "../../../components/ui/overlays";
import { Button } from "../../../components/ui/controls";
import { LifecycleDialog, lifecycleAction } from "../../../components/plans/Lifecycle";
import { managementPreview } from "../../../components/plans/managementPreview";
import "./list.css";
export default function Subscriptions() {
    return (
        <Suspense fallback={<p>Loading subscriptions…</p>}>
            <List />
        </Suspense>
    );
}
function List() {
    const { applyCommand } = useRepository();
    const { workspace: w, today } = useWorkspace();
    const params = useSearchParams();
    const router = useRouter();
    const [filters, set] = useState<typeof defaults>(
        () =>
            history.state?.listFilters ?? {
                ...defaults,
                status: params.get("status") === "paused" ? "paused" : "all",
            },
    );
    const [ids, select] = useState<string[]>([]);
    const [notice, say] = useState("");
    const [pending, ask] = useState<{ command: Management; message: string }>();
    const [editing, edit] = useState("");
    const target = w.plans.find((p) => p.id === editing);
    const busy = useRef(false);
    const [saving, lock] = useState(false);
    const { rows, counts } = useMemo(
        () => subscriptions(w, today, filters),
        [w, today, filters],
    );
    const summary = useMemo(() => forecastOn(w, today), [w, today]);
    const showDate = (d: string) => displayDate(d, w.preferences.dateFormat);
    const visible = rows.map((r) => r.plan.id);
    const chosen = visible.filter((id) => ids.includes(id));
    const all = chosen.length > 0 && chosen.length === visible.length;
    const previous = useRef(w.plans);
    useEffect(() => {
        const currentIds = new Set(w.plans.map((p) => p.id));
        const removed = previous.current.filter((p) => !currentIds.has(p.id));
        previous.current = w.plans;
        if (removed.length)
            say(removed.map((p) => p.name).join(", ") + " removed from this workspace.");
        const showing = new Set(rows.map((r) => r.plan.id));
        select((current) => current.filter((id) => showing.has(id)));
    }, [w, rows]);
    function update(patch: Partial<typeof defaults>) {
        const next = { ...filters, ...patch };
        set(next);
        const url = new URL(location.href);
        if (next.status === "paused") url.searchParams.set("status", "paused");
        else url.searchParams.delete("status");
        history.replaceState(
            { ...history.state, listFilters: next, subtotalPlan: null },
            "",
            url,
        );
        say("");
    }
    function remember(id: string) {
        history.replaceState(
            { ...history.state, listFilters: filters, subtotalPlan: id },
            "",
        );
    }
    function preview(action: Management["action"], targets: string[]) {
        const plans = rows
            .map((r) => r.plan)
            .filter((p) => targets.includes(p.id) && eligible(p, action, today));
        if (!plans.length) return;
        const command: Management = {
            schemaVersion: 1,
            type: "managePlans",
            action,
            workspaceId: w.id,
            expectedRevision: w.revision,
            date: today,
            operationId: crypto.randomUUID(),
            ids: plans.map((p) => p.id),
        };
        try {
            ask({ command, message: managementPreview(w, command) });
        } catch {
            say("Could not preview the selected plans. Refresh and try again.");
        }
    }
    async function commit() {
        if (!pending || busy.current) return;
        busy.current = true;
        lock(true);
        try {
            if (pending.command.date !== today) throw Error();
            await applyCommand(pending.command);
            select([]);
            say("Subscription list updated.");
        } catch {
            say("Could not apply changes. Review the current list and try again.");
        } finally {
            busy.current = false;
            lock(false);
            ask(undefined);
        }
    }
    const amount = (value: number) => money(value, w.currency);
    const categories = Array.from(
        new Set(
            w.plans
                .map((p) => p.category)
                .concat(filters.category)
                .filter(Boolean),
        ),
    ).sort();
    const action = pending?.command.action;
    return (
        <Screen title="Subscriptions" restoreRow>
            <div className="sub-list">
                <div className="sub-summary">
                    <div>
                        <strong>All active paid plans</strong>
                        <p>Trials excluded · Totals include filtered plans</p>
                    </div>
                    <div>
                        <b>{amount(summary.monthly)}</b> / month
                    </div>
                    <div>
                        <b>{amount(summary.annual)}</b> / year
                    </div>
                    <Button
                        onClick={() =>
                            document
                                .querySelector<HTMLButtonElement>(".shell-add")
                                ?.click()
                        }
                    >
                        + Add plan
                    </Button>
                </div>
                <p role="status">
                    {notice} {chosen.length} selected
                </p>
                {!w.plans.length ? (
                    <div className="shell-panel p-6">
                        <h2 className="text-xl font-bold">No subscriptions yet</h2>
                        <p>Use Add plan to track your first renewal.</p>
                        <Link href="/app/settings#import" className="underline">
                            Import backup
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="sub-tools">
                            <label>
                                Search
                                <input
                                    type="search"
                                    placeholder="Service, category or nickname"
                                    value={filters.query}
                                    onChange={(e) => update({ query: e.target.value })}
                                />
                            </label>
                            {filters.query && (
                                <button onClick={() => update({ query: "" })}>
                                    Clear search
                                </button>
                            )}
                            <label>
                                Category
                                <select
                                    value={filters.category}
                                    onChange={(e) => update({ category: e.target.value })}
                                >
                                    <option value="">All categories</option>
                                    {categories.map((c) => (
                                        <option key={c}>{c}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Sort by
                                <select
                                    value={filters.sort}
                                    onChange={(e) => update({ sort: e.target.value })}
                                >
                                    <option>Next charge</option>
                                    <option value="Monthly price">
                                        Price per month · highest first
                                    </option>
                                    <option>Name</option>
                                </select>
                            </label>
                        </div>
                        <div className="sub-chips">
                            {chips.map((key, i) => (
                                <button
                                    key={key}
                                    aria-pressed={filters.status === key}
                                    onClick={() => update({ status: key })}
                                >
                                    {key} {counts[i]}
                                </button>
                            ))}
                            <button onClick={() => update(defaults)}>
                                Reset filters
                            </button>
                        </div>
                        {filters.sort === "Monthly price" && (
                            <p>
                                Sorted by monthly equivalent. Each row shows the price per
                                billing cycle.
                            </p>
                        )}
                        {chosen.length > 0 && (
                            <div className="sub-bulk">
                                <Button
                                    disabled={
                                        !rows.some(
                                            (r) =>
                                                chosen.includes(r.plan.id) &&
                                                eligible(r.plan, "Pause", today),
                                        )
                                    }
                                    onClick={() => preview("Pause", chosen)}
                                >
                                    Pause selected
                                </Button>
                                <Button
                                    variant="danger"
                                    onClick={() => preview("Delete", chosen)}
                                >
                                    Delete selected
                                </Button>
                                <button onClick={() => select([])}>
                                    Clear selection
                                </button>
                            </div>
                        )}
                        {!rows.length ? (
                            <p className="shell-panel p-6">
                                No matching subscriptions. Try resetting your filters.
                            </p>
                        ) : (
                            <div className="shell-panel">
                                <div className="sub-line sub-head">
                                    <label className="sub-check">
                                        <input
                                            type="checkbox"
                                            aria-label="Select all visible"
                                            checked={all}
                                            ref={(el) => {
                                                if (el)
                                                    el.indeterminate =
                                                        !!chosen.length && !all;
                                            }}
                                            onChange={() => select(all ? [] : visible)}
                                        />
                                    </label>
                                    <div className="sub-grid">
                                        {[
                                            "Service",
                                            "Category",
                                            "Cycle",
                                            "Next charge",
                                            "Price",
                                            "Status",
                                        ].map((h) => (
                                            <span key={h}>{h}</span>
                                        ))}
                                    </div>
                                </div>
                                {rows.map(
                                    ({ plan: p, status, date, cycle, price, end }) => {
                                        const href = "/app/subscriptions/" + p.id;
                                        return (
                                            <div className="sub-line" key={p.id}>
                                                <label className="sub-check">
                                                    <input
                                                        type="checkbox"
                                                        aria-label={"Select " + p.name}
                                                        checked={chosen.includes(p.id)}
                                                        onChange={(e) =>
                                                            select(
                                                                e.target.checked
                                                                    ? [...chosen, p.id]
                                                                    : chosen.filter(
                                                                          (id) =>
                                                                              id !== p.id,
                                                                      ),
                                                            )
                                                        }
                                                    />
                                                </label>
                                                <Link
                                                    id={"plan-" + p.id}
                                                    href={href}
                                                    onNavigate={() => remember(p.id)}
                                                    className="sub-grid"
                                                    aria-label={[
                                                        p.name,
                                                        status,
                                                        p.category,
                                                        cycle,
                                                        date
                                                            ? showDate(date)
                                                            : "No next charge",
                                                        amount(price),
                                                        end
                                                            ? "Ends " + showDate(end)
                                                            : "",
                                                    ].join(" ")}
                                                >
                                                    <strong>
                                                        <b style={{ background: p.tile }}>
                                                            {Array.from(
                                                                p.name,
                                                            )[0].toUpperCase()}
                                                        </b>
                                                        {p.name}
                                                    </strong>
                                                    <span>{p.category}</span>
                                                    <span>{cycle}</span>
                                                    <span>
                                                        {date ? showDate(date) : "—"}
                                                    </span>
                                                    <strong
                                                        className={
                                                            status === "cancelled"
                                                                ? "line-through"
                                                                : ""
                                                        }
                                                    >
                                                        {amount(price)}
                                                    </strong>
                                                    <span>
                                                        <em className={status}>
                                                            {status}
                                                        </em>
                                                        {end && (
                                                            <small>
                                                                Ends {showDate(end)}
                                                            </small>
                                                        )}
                                                    </span>
                                                </Link>
                                                <Menu
                                                    compact
                                                    triggerId={"actions-" + p.id}
                                                    label={"Actions for " + p.name}
                                                    items={[
                                                        ...(lifecycleAction(p, today)
                                                            ? [
                                                                  {
                                                                      label: lifecycleAction(
                                                                          p,
                                                                          today,
                                                                      )!,
                                                                      action: () =>
                                                                          edit(p.id),
                                                                  },
                                                              ]
                                                            : []),
                                                        {
                                                            label: "View details",
                                                            action: () => {
                                                                remember(p.id);
                                                                router.push(href);
                                                            },
                                                        },
                                                        ...(
                                                            [
                                                                "Pause",
                                                                "Resume",
                                                                "Delete",
                                                            ] as const
                                                        )
                                                            .filter((a) =>
                                                                eligible(p, a, today),
                                                            )
                                                            .map((a) => ({
                                                                label: a,
                                                                action: () =>
                                                                    preview(a, [p.id]),
                                                            })),
                                                    ]}
                                                />
                                            </div>
                                        );
                                    },
                                )}
                            </div>
                        )}
                    </>
                )}
                {target && (
                    <LifecycleDialog
                        key={target.id}
                        plan={target}
                        workspace={w}
                        today={today}
                        close={(saved) => {
                            const id = target.id;
                            // Storage observers may render after the save completes.
                            const remainsVisible = saved
                                ? subscriptions(saved, today, filters).rows.some(
                                      (row) => row.plan.id === id,
                                  )
                                : visible.includes(id);
                            edit("");
                            requestAnimationFrame(() => {
                                const opener = remainsVisible
                                    ? document.getElementById("actions-" + id)
                                    : null;
                                (
                                    opener ??
                                    document.querySelector<HTMLElement>(
                                        ".shell-screen h1",
                                    )
                                )?.focus();
                            });
                        }}
                    />
                )}
                <Confirm
                    fallbackFocus={() =>
                        document.querySelector<HTMLElement>(".shell-screen h1")
                    }
                    cancelLabel="Go back"
                    open={!!pending}
                    title={
                        action +
                        " " +
                        pending?.command.ids.length +
                        " subscription" +
                        (pending?.command.ids.length === 1 ? "" : "s") +
                        "?"
                    }
                    description={pending?.message ?? ""}
                    action={saving ? "Saving…" : "Confirm " + action?.toLowerCase()}
                    onConfirm={commit}
                    onCancel={() => {
                        if (!busy.current) ask(undefined);
                    }}
                />
            </div>
        </Screen>
    );
}
