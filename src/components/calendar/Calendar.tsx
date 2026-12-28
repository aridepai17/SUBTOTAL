"use client";
import { AddDialog } from "./AddDialog";
import { useState, useRef, useEffect, useMemo } from "react";
import { Agenda, AgendaSummary, TrialBanner } from "./Agenda";
import { upcomingAgenda } from "../../domain/agenda";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { useWorkspace } from "../shell/Workspace";
import { money } from "../shell/Views";
import { Button, IconButton } from "../ui/controls";
import { demo } from "../../fixtures/samples";
import { addDays } from "../../domain/recurrence";
import { calendarMonth, shift, validMonth } from "./month";
import { PlanForm } from "../plans/PlanForm";
import "./calendar.css";

const full = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const label = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const arrows: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
};
function readView() {
    const params = new URLSearchParams(location.search);
    const month = params.get("month");
    return {
        upcoming: params.get("view") === "upcoming",
        sample: params.get("sample") === "1",
        month: validMonth(month) ? month : null,
    };
}

export default function Calendar() {
    const guest = useWorkspace();
    const [view, setView] = useState(readView);
    const { workspace, today } = view.sample ? demo : guest;
    const month = view.month ?? today.slice(0, 7);
    const grid = useMemo(
        () => calendarMonth(workspace, month, today),
        [workspace, month, today],
    );
    const rolling = useMemo(() => upcomingAgenda(workspace, today), [workspace, today]);
    const tiles = new Map(workspace.plans.map((p) => [p.id, p.tile]));
    const [cursor, setCursor] = useState("");
    const [selected, select] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const [direction, setDirection] = useState(1);
    const pending = useRef("");
    const origin = useRef<HTMLElement | null>(null);
    const active = cursor.startsWith(month)
        ? cursor
        : today.startsWith(month)
          ? today
          : grid.from;
    const day = grid.cells.find((c) => c?.date === selected);
    const amount = (n: number) => money(n, workspace.currency);
    function move(next: string, date = "", sample = view.sample) {
        if (!validMonth(next)) return;
        const url = new URL(location.href);
        url.searchParams.set("month", next);
        if (sample) url.searchParams.set("sample", "1");
        else url.searchParams.delete("sample");
        url.searchParams.delete("view");
        history.replaceState(
            { ...history.state, agendaRow: null, calendarDay: null },
            "",
            url,
        );
        setDirection(next < month ? -1 : 1);
        setView({ month: next, sample, upcoming: false });
        setCursor(date);
        select(null);
        setAdding(false);
        if (date) pending.current = date;
    }
    useEffect(() => {
        if (!pending.current) return;
        const target = document.getElementById("date-" + pending.current);
        if (target) {
            pending.current = "";
            target.focus();
            target.scrollIntoView({ block: "nearest" });
        }
    }, [view, active, cursor]);
    function step(date: string, n: number) {
        try {
            const next = addDays(date, n);
            move(next.slice(0, 7), next);
        } catch {
            return;
        }
    }
    function toggle(upcoming: boolean) {
        const url = new URL(location.href);
        if (upcoming) url.searchParams.set("view", "upcoming");
        else url.searchParams.delete("view");
        history.replaceState(
            { ...history.state, calendarDay: null, agendaRow: null },
            "",
            url,
        );
        setView({ ...view, upcoming });
    }
    function jump(date: string) {
        move(date.slice(0, 7), date);
    }
    function switchMode() {
        move((view.sample ? guest.today : demo.today).slice(0, 7), "", !view.sample);
    }
    return (
        <>
            <div className="cal-mode">
                <span>{view.sample ? "Sample data · Read only" : "Guest workspace"}</span>
                <button onClick={switchMode}>
                    {view.sample ? "Return to my calendar" : "Load sample data"}
                </button>
            </div>
            <TrialBanner trials={rolling.trials} today={today} sample={view.sample} />
            <div className="cal-layout">
                <AgendaSummary
                    workspace={workspace}
                    today={today}
                    grid={grid}
                    rolling={rolling}
                    upcoming={view.upcoming}
                    toggle={toggle}
                    add={() => {
                        origin.current = document.activeElement as HTMLElement;
                        move(today.slice(0, 7));
                        select(today);
                        setAdding(true);
                    }}
                />
                <section className="cal-board shell-panel" aria-label="Billing calendar">
                    <div className="cal-toolbar">
                        <h2 aria-live="polite">{label.format(new Date(grid.from))}</h2>
                        <button onClick={() => move(today.slice(0, 7), today)}>
                            Today
                        </button>
                        {[-1, 1].map((n) => (
                            <button
                                key={n}
                                aria-label={n < 0 ? "Previous month" : "Next month"}
                                disabled={!validMonth(shift(month, n))}
                                onClick={() => move(shift(month, n))}
                            >
                                {n < 0 ? "←" : "→"}
                            </button>
                        ))}
                    </div>
                    <div className="cal-week" aria-hidden="true">
                        {days.map((_, i) => (
                            <span key={i}>{days[(i + Number(grid.monday)) % 7]}</span>
                        ))}
                    </div>
                    <div key={month} className="cal-days" data-back={direction < 0}>
                        {grid.cells.map((c, i) => {
                            if (!c) return <span className="cal-pad" key={i} />;
                            const count = c.charges.length;
                            const text = full.format(new Date(c.date));
                            const when =
                                c.date < today
                                    ? "Elapsed"
                                    : c.date === today
                                      ? "Today"
                                      : "Upcoming";
                            return (
                                <button
                                    key={c.date}
                                    id={"date-" + c.date}
                                    tabIndex={c.date === active ? 0 : -1}
                                    aria-label={
                                        text +
                                        ", " +
                                        count +
                                        " charge" +
                                        (count === 1 ? "" : "s") +
                                        ", " +
                                        amount(c.total) +
                                        ", " +
                                        when
                                    }
                                    aria-current={c.date === today ? "date" : undefined}
                                    aria-haspopup="dialog"
                                    data-selected={selected === c.date}
                                    onFocus={() => setCursor(c.date)}
                                    onKeyDown={(e) => {
                                        const jump = arrows[e.key];
                                        if (jump) {
                                            e.preventDefault();
                                            step(c.date, jump);
                                        }
                                    }}
                                    onClick={(e) => {
                                        origin.current = e.currentTarget;
                                        select(c.date);
                                        setAdding(false);
                                    }}
                                >
                                    <span className="cal-num">
                                        {Number(c.date.slice(-2))}
                                    </span>
                                    {count > 0 && (
                                        <>
                                            <span className="cal-marks">
                                                <b
                                                    style={{
                                                        background: tiles.get(
                                                            c.charges[0].planId,
                                                        ),
                                                    }}
                                                >
                                                    {Array.from(
                                                        c.charges[0].name,
                                                    )[0].toUpperCase()}
                                                </b>
                                                {count > 1 && (
                                                    <strong>+{count - 1}</strong>
                                                )}
                                            </span>
                                            {c.date > today && <i />}
                                        </>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </section>
                <Agenda
                    workspace={workspace}
                    today={today}
                    grid={grid}
                    rolling={rolling}
                    upcoming={view.upcoming}
                    jump={jump}
                    selected={selected}
                />
            </div>
            <AddDialog
                open={!!day}
                onOpenChange={(open) => {
                    if (!open) select(null);
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay className="ui-shade" />
                    <Dialog.Content
                        className="ui-modal ui-editor cal-detail"
                        onCloseAutoFocus={(e) => {
                            e.preventDefault();
                            origin.current?.focus();
                        }}
                    >
                        {day && (
                            <>
                                <div className="flex items-start justify-between gap-3">
                                    <Dialog.Title>
                                        {adding
                                            ? "Add subscription"
                                            : full.format(new Date(day.date))}
                                    </Dialog.Title>
                                    <Dialog.Close asChild>
                                        <IconButton label="Close">×</IconButton>
                                    </Dialog.Close>
                                </div>
                                <Dialog.Description>
                                    {day.charges.length
                                        ? "Daily total · " + amount(day.total)
                                        : "No charges on this date"}
                                </Dialog.Description>
                                {!adding ? (
                                    <>
                                        {day.charges.map((row) => {
                                            const content = (
                                                <>
                                                    <span>{row.name}</span>
                                                    <strong>
                                                        {amount(row.amountMinor)}
                                                    </strong>
                                                </>
                                            );
                                            return view.sample ? (
                                                <div
                                                    className="cal-charge"
                                                    key={row.planId}
                                                >
                                                    {content}
                                                </div>
                                            ) : (
                                                <Link
                                                    className="cal-charge"
                                                    href={
                                                        "/app/subscriptions/" + row.planId
                                                    }
                                                    key={row.planId}
                                                    onNavigate={() =>
                                                        history.replaceState(
                                                            {
                                                                ...history.state,
                                                                agendaRow: null,
                                                                calendarDay: day.date,
                                                            },
                                                            "",
                                                        )
                                                    }
                                                >
                                                    {content}
                                                </Link>
                                            );
                                        })}
                                        {view.sample ? (
                                            <p>Return to your calendar to add plans.</p>
                                        ) : (
                                            <Button onClick={() => setAdding(true)}>
                                                Add on this date
                                            </Button>
                                        )}
                                    </>
                                ) : (
                                    <PlanForm
                                        workspace={workspace}
                                        date={day.date}
                                        today={today}
                                        done={() => select(null)}
                                    />
                                )}
                            </>
                        )}
                    </Dialog.Content>
                </Dialog.Portal>
            </AddDialog>
        </>
    );
}
