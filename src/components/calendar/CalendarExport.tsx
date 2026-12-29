"use client";
import { useState } from "react";
import type { Workspace } from "../../domain/schema";
import { displayDate, leadText } from "../../domain/preferences";
import { addDays } from "../../domain/recurrence";
import { calendarPreview, downloadCalendar, type Span } from "../../lib/ical";
import { Button } from "../ui/controls";
import { ResponsiveDialog, useDialogHistory } from "../ui/overlays";
import "./export.css";

type Props = { workspace: Workspace; today: string; lead?: number; disabled?: boolean };
export function CalendarExport(props: Props) {
    const key = "calendar-export-" + props.workspace.context.kind;
    const [open, show] = useDialogHistory(key);
    return (
        <>
            <Button
                variant="secondary"
                disabled={props.disabled}
                onClick={(e) => {
                    e.currentTarget.focus();
                    show(true);
                }}
            >
                Add to calendar
            </Button>
            {open && (
                <ExportDialog {...props} historyKey={key} close={() => show(false)} />
            )}
        </>
    );
}

function ExportDialog({
    workspace: w,
    today,
    lead = w.preferences.alertDays,
    historyKey,
    close,
}: Props & { historyKey: string; close: () => void }) {
    const [span, setSpan] = useState<Span>("month");
    const [selected, select] = useState<Set<string> | null>(null);
    const [override, setOverride] = useState<number>();
    const [result, report] = useState("");
    const days = override ?? lead;
    const preview = calendarPreview(w, today, span, selected, days);
    const { range, events, plans, first, sample } = preview;
    const date = (value: string) => displayDate(value, w.preferences.dateFormat);
    function save() {
        try {
            downloadCalendar(preview);
            report(
                "Download requested. Open the file in your calendar app to import it.",
            );
        } catch {
            report("Download failed. Try again.");
        }
    }
    return (
        <ResponsiveDialog
            open
            historyKey={historyKey}
            onClose={close}
            title="Add to calendar"
            description={
                sample
                    ? "Sample events only · No personal subscriptions."
                    : "Export scheduled charges as all-day events."
            }
            footer={
                <>
                    {result && (
                        <p className="ical-result" role="status">
                            {result}
                        </p>
                    )}
                    <Button disabled={!events.length || !first} onClick={save}>
                        Download .ics
                    </Button>
                </>
            }
        >
            <div className="ical-options" onChange={() => report("")}>
                <div className="ical-fields">
                    <label>
                        Export period
                        <select
                            value={span}
                            onChange={(e) => {
                                setSpan(e.target.value === "year" ? "year" : "month");
                            }}
                        >
                            <option value="month">Next 30 days</option>
                            <option value="year">Next 12 months</option>
                        </select>
                    </label>
                    <label>
                        Reminder for this file
                        <select
                            value={days}
                            onChange={(e) => setOverride(Number(e.target.value))}
                        >
                            {Array.from(new Set([0, 1, 2, 3, 5, 7, 14, lead, days]))
                                .sort((a, b) => a - b)
                                .map((d) => (
                                    <option key={d} value={d}>
                                        {leadText(d)}
                                    </option>
                                ))}
                        </select>
                    </label>
                </div>
                <div className="ical-preview" aria-live="polite">
                    <strong>
                        {events.length} {events.length === 1 ? "event" : "events"} ·{" "}
                        {date(today)} – {date(addDays(range.until, -1))}
                    </strong>
                    {first ? (
                        <>
                            <p>
                                First reminder · {date(first)} for {events[0].name} on{" "}
                                {date(events[0].date)}
                            </p>
                            {first < today && (
                                <p>This reminder is in the past and may not fire.</p>
                            )}
                        </>
                    ) : (
                        <p>
                            {events.length
                                ? "Choose a shorter reminder lead."
                                : plans.size
                                  ? "Select a subscription to download."
                                  : "No charges in this period."}
                        </p>
                    )}
                </div>
                {!!plans.size && (
                    <fieldset>
                        <legend>Subscriptions</legend>
                        <div className="ical-select">
                            <button
                                type="button"
                                onClick={() => {
                                    select(null);
                                    report("");
                                }}
                            >
                                Select all
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    select(new Set());
                                    report("");
                                }}
                            >
                                Select none
                            </button>
                        </div>
                        {[...plans].map(([id, p]) => (
                            <label key={id}>
                                <input
                                    type="checkbox"
                                    checked={selected === null || selected.has(id)}
                                    onChange={(e) => {
                                        const next = new Set(selected ?? plans.keys());
                                        if (e.target.checked) next.add(id);
                                        else next.delete(id);
                                        select(next);
                                    }}
                                />
                                <span>{p.name}</span>
                                <span aria-hidden="true">{p.count}</span>
                            </label>
                        ))}
                    </fieldset>
                )}
                <p>
                    Calendar apps control alert delivery. Imported events stay unchanged
                    when plans change. Remove old entries before importing a new file to
                    avoid duplicates.
                </p>
            </div>
        </ResponsiveDialog>
    );
}
