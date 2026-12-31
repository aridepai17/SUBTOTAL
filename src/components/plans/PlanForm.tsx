"use client";
import { displayDate } from "../../domain/preferences";

import { useState, useRef, useContext, type FormEvent } from "react";
import {
    currency,
    cycle,
    type Plan,
    type Workspace,
    type Command,
} from "../../domain/schema";
import {
    FieldIssue,
    hasPriceEdit,
    prepare,
    startDraft,
    type Draft,
} from "../../domain/plan-editor";
import { useRepository } from "../../components/shell/Workspace";
import { exportDraft, StorageFailure } from "../../data/guest";
import { RevisionConflict, DuplicatePlan } from "../../data/mutations";
import { useAddGuard } from "../calendar/AddDialog";
import { Button } from "../ui/controls";
import { money } from "../shell/Views";
import { Saved } from "./PlanNotices";
import "./plans.css";

const presets = [
    ["Netflix", "#ff7070", "Entertainment"],
    ["Spotify", "#62c6ff", "Entertainment"],
    ["YouTube Premium", "#ff8585", "Entertainment"],
    ["Amazon Prime", "#e6c79c", "Entertainment"],
    ["Apple Music", "#ffaccc", "Entertainment"],
    ["iCloud+", "#ff9fde", "Storage"],
    ["Google One", "#9ccaff", "Storage"],
    ["Figma", "#ffab72", "Work"],
    ["Notion", "#eeeedd", "Work"],
    ["ChatGPT", "#8aead5", "Work"],
    ["Duolingo Max", "#3fd0c9", "Education"],
    ["Disney+", "#aeb7ff", "Entertainment"],
];
type Props = {
    workspace: Workspace;
    today: string;
    date: string;
    old?: Plan;
    done: () => void;
    priceOnly?: boolean;
    onDraft?: (text: string) => void;
    saveDemo?: (command: Command) => Workspace;
};
export function PlanForm(props: Props) {
    const { applyCommand } = useRepository();
    const [{ workspace: w, today, date, old }] = useState(props);
    const showDate = (value: string) => displayDate(value, w.preferences.dateFormat);
    const [d, set] = useState(() => startDraft(w, date, today, old));
    const [identity] = useState(() => ({
        id: old?.id ?? crypto.randomUUID(),
        createdAt: old?.createdAt ?? new Date().toISOString(),
    }));
    const [details, step] = useState(!!old);
    const [approved, approve] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, fail] = useState("");
    const [duplicate, warn] = useState(false);
    const [download, retain] = useState<StorageFailure>();
    const request = useRef<Command | null>(null);
    const lock = useRef(false);
    const mark = useAddGuard();
    const notify = useContext(Saved);
    const form = useRef<HTMLFormElement>(null);
    function focus(field: string) {
        requestAnimationFrame(() =>
            form.current?.querySelector<HTMLElement>('[name="' + field + '"]')?.focus(),
        );
    }
    function change(patch: Partial<Draft>) {
        if (lock.current) return;
        mark("dirty");
        const updated = { ...d, confirmed: false, ...patch };
        set(updated);
        props.onDraft?.(JSON.stringify(updated, null, 2));
        if (!("confirmed" in patch)) approve(false);
        request.current = null;
        fail("");
        retain(undefined);
        warn(false);
    }
    function input(key: keyof Draft) {
        return {
            name: key,
            value: String(d[key]),
            onChange: (e: { target: { value: string } }) =>
                change({ [key]: e.target.value }),
        };
    }
    const changed = old && hasPriceEdit(d, old, props.priceOnly);
    let preview: ReturnType<typeof prepare> | undefined;
    let problem: FieldIssue | undefined;
    if (details) {
        try {
            preview = prepare(w, d, today, identity, old, props.priceOnly);
        } catch (e) {
            problem =
                e instanceof FieldIssue
                    ? e
                    : new FieldIssue("anchor", "Check the billing history and dates.");
        }
    }
    async function submit(e: FormEvent) {
        e.preventDefault();
        if (lock.current) return;
        if (!details) {
            if (!d.name.trim()) {
                fail("Enter a service name.");
                focus("name");
                return;
            }
            step(true);
            fail("");
            focus("amount");
            return;
        }
        if (!preview) {
            fail(problem!.message);
            focus(problem!.field);
            return;
        }
        if ((preview.duplicate || duplicate) && !d.confirmed) {
            warn(true);
            focus("confirmed");
            return;
        }
        if (preview.affected.length && !approved) {
            fail("Confirm the historical correction before saving.");
            focus("correction");
            return;
        }
        mark("saving");
        lock.current = true;
        setBusy(true);
        fail("");
        retain(undefined);
        try {
            request.current ??= {
                schemaVersion: 1,
                type: "putPlan",
                workspaceId: w.id,
                expectedRevision: w.revision,
                operationId: crypto.randomUUID(),
                currency: d.currency,
                initializeCurrency: !old && !w.plans.length,
                confirmDuplicate: d.confirmed,
                plan: preview.record,
            };
            const updated = props.saveDemo
                ? props.saveDemo(request.current)
                : await applyCommand(request.current);
            const saved = updated.plans.find((p) => p.id === identity.id);
            notify({
                message: preview.record.name + (old ? " updated." : " added."),
                created: old ? undefined : saved,
            });
            props.done();
        } catch (e) {
            lock.current = false;
            mark("dirty");
            setBusy(false);
            if (e instanceof DuplicatePlan) {
                warn(true);
                focus("confirmed");
                return;
            }
            if (e instanceof StorageFailure && e.draft) retain(e);
            fail(
                e instanceof RevisionConflict
                    ? "Your workspace changed. Reopen the latest version before editing."
                    : "Could not save. Check your workspace and retry.",
            );
            focus("retry");
        }
    }
    return (
        <form ref={form} className="plan-form" onSubmit={submit} noValidate>
            <fieldset disabled={busy}>
                {!details ? (
                    <>
                        <label>
                            Service
                            <input
                                {...input("name")}
                                maxLength={100}
                                placeholder="Search or enter a custom name"
                                autoFocus
                            />
                        </label>
                        <label className="custom-tile">
                            <b aria-hidden="true" style={{ background: d.tile }}>
                                {Array.from(d.name.trim())[0]?.toUpperCase() || "?"}
                            </b>
                            Tile colour
                            <input type="color" {...input("tile")} />
                        </label>
                        <div className="preset-list">
                            {presets
                                .filter(([name]) =>
                                    name
                                        .toLowerCase()
                                        .includes(d.name.trim().toLowerCase()),
                                )
                                .map(([name, tile, category]) => (
                                    <button
                                        key={name}
                                        type="button"
                                        onClick={() => {
                                            change({
                                                name,
                                                tile,
                                                category,
                                                serviceKey: name
                                                    .toLowerCase()
                                                    .replaceAll(" ", "-"),
                                            });
                                            step(true);
                                            focus("amount");
                                        }}
                                    >
                                        <b
                                            aria-hidden="true"
                                            style={{ background: tile }}
                                        >
                                            {name[0]}
                                        </b>
                                        {name}
                                    </button>
                                ))}
                        </div>
                        <Button
                            type="submit"
                            onClick={() => change({ serviceKey: "custom" })}
                        >
                            Continue with custom service
                        </Button>
                    </>
                ) : (
                    <>
                        {!props.priceOnly && (
                            <div className="plan-pair identity">
                                <label>
                                    Service
                                    <input {...input("name")} maxLength={100} />
                                </label>
                                <label>
                                    Tile
                                    <input type="color" {...input("tile")} />
                                </label>
                            </div>
                        )}
                        <div className="plan-pair">
                            <label>
                                {d.cycle[0].toUpperCase() + d.cycle.slice(1)} price (
                                {d.currency})
                                <input
                                    {...input("amount")}
                                    inputMode="decimal"
                                    autoFocus
                                />
                            </label>
                            <label>
                                Currency
                                <select
                                    {...input("currency")}
                                    disabled={!!w.plans.length}
                                >
                                    {currency.options.map((c) => (
                                        <option key={c}>{c}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        {w.plans.length > 0 && (
                            <small>All plans use the workspace currency.</small>
                        )}
                        {!props.priceOnly && (
                            <>
                                {" "}
                                <label>
                                    Billing cycle
                                    <select {...input("cycle")}>
                                        {cycle.options.map((c) => (
                                            <option key={c} value={c}>
                                                {c[0].toUpperCase() + c.slice(1)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                {!old && (
                                    <label className="plan-check">
                                        <input
                                            type="checkbox"
                                            checked={d.trial}
                                            onChange={(e) =>
                                                change({ trial: e.target.checked })
                                            }
                                        />
                                        Free trial
                                    </label>
                                )}
                                {d.trial && !old && (
                                    <label>
                                        Trial starts
                                        <input type="date" {...input("trialStart")} />
                                    </label>
                                )}
                                <label>
                                    {old
                                        ? "Schedule anchor"
                                        : d.trial
                                          ? "Trial conversion date"
                                          : "First known or next charge"}
                                    <input type="date" {...input("anchor")} />
                                </label>
                                {old && (
                                    <small>
                                        To change the cycle or billing day, set the first
                                        date of the new schedule.
                                    </small>
                                )}
                                {Number(d.anchor.slice(-2)) >= 29 &&
                                    d.cycle !== "weekly" && (
                                        <small>
                                            Shorter months use their last day. The
                                            original day returns when available.
                                        </small>
                                    )}
                            </>
                        )}{" "}
                        {changed && (
                            <label>
                                Price effective date
                                <input type="date" {...input("effective")} />
                            </label>
                        )}
                        {preview && preview.affected.length > 0 && (
                            <section className="plan-preview">
                                <strong>
                                    Review {preview.affected.length} earlier{" "}
                                    {preview.affected.length === 1 ? "charge" : "charges"}
                                </strong>
                                <div className="max-h-36 overflow-auto">
                                    {preview.affected.map((row) => (
                                        <p key={row.date}>
                                            {showDate(row.date)} ·{" "}
                                            {money(row.amountMinor, w.currency)} →{" "}
                                            {money(preview.amountMinor, w.currency)}
                                        </p>
                                    ))}
                                </div>
                                <label className="plan-check">
                                    <input
                                        type="checkbox"
                                        name="correction"
                                        checked={approved}
                                        onChange={(e) => {
                                            approve(e.target.checked);
                                            fail("");
                                        }}
                                    />
                                    Confirm historical correction
                                </label>
                            </section>
                        )}
                        {!props.priceOnly && (
                            <>
                                {" "}
                                <label>
                                    Category
                                    <input {...input("category")} />
                                </label>
                                <details open={problem?.field === "website" || undefined}>
                                    <summary>Optional details</summary>
                                    <label>
                                        Payment nickname
                                        <input
                                            {...input("nickname")}
                                            placeholder="Personal card"
                                        />
                                    </label>
                                    <label>
                                        Website
                                        <input
                                            {...input("website")}
                                            type="url"
                                            placeholder="https://"
                                        />
                                    </label>
                                    <label>
                                        Notes
                                        <textarea {...input("notes")} />
                                    </label>
                                </details>
                            </>
                        )}
                        {preview && (
                            <div className="plan-preview" aria-live="polite">
                                {preview.firstNew && !preview.previous && (
                                    <div>
                                        First new charge {showDate(preview.firstNew)}.
                                    </div>
                                )}
                                {preview.previous && (
                                    <div>
                                        Last old charge {showDate(preview.previous)}.
                                        First new charge{" "}
                                        {preview.firstNew
                                            ? showDate(preview.firstNew)
                                            : "not scheduled"}
                                        .
                                    </div>
                                )}
                                {preview.next ? (
                                    <>
                                        Next charge on {showDate(preview.next)} ·{" "}
                                        {money(preview.rate!, d.currency)}{" "}
                                        {preview.nextCycle}.
                                    </>
                                ) : (
                                    "No future charges scheduled."
                                )}
                                {!old && d.anchor < today && (
                                    <div>
                                        Charges from {showDate(d.anchor)} will count
                                        toward spending history.
                                    </div>
                                )}
                            </div>
                        )}
                        {(duplicate || preview?.duplicate) && (
                            <label className="plan-check">
                                <input
                                    type="checkbox"
                                    name="confirmed"
                                    checked={d.confirmed}
                                    onChange={(e) =>
                                        change({ confirmed: e.target.checked })
                                    }
                                />
                                A matching plan exists. Save as a separate subscription.
                            </label>
                        )}
                    </>
                )}
                {error && (
                    <p className="plan-error" role="alert">
                        {error}
                    </p>
                )}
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
                {details && (
                    <div className="plan-actions">
                        {!old && (
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    step(false);
                                    focus("name");
                                }}
                            >
                                Back
                            </Button>
                        )}
                        <Button type="submit" name="retry" busy={busy}>
                            {old ? "Save changes" : "Save subscription"}
                        </Button>
                    </div>
                )}
            </fieldset>
        </form>
    );
}
