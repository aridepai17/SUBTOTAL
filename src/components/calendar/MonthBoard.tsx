import { shift, validMonth, type calendarMonth } from "./month";
import type { Workspace } from "../../domain/schema";
import { money } from "../shell/Views";
import { displayDate } from "../../domain/preferences";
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

export function MonthBoard({
    workspace,
    grid,
    today,
    month,
    active,
    selected,
    direction,
    move,
    step,
    setCursor,
    choose,
    dialog = false,
}: {
    workspace: Workspace;
    grid: ReturnType<typeof calendarMonth>;
    today: string;
    month: string;
    active: string;
    selected: string | null;
    direction: number;
    move: (month: string, date?: string) => void;
    step: (date: string, offset: number) => void;
    setCursor: (date: string) => void;
    choose: (date: string, button: HTMLButtonElement) => void;
    dialog?: boolean;
}) {
    const amount = (n: number) => money(n, workspace.currency);
    const tiles = new Map(workspace.plans.map((p) => [p.id, p.tile]));
    return (
        <section className="cal-board shell-panel" aria-label="Billing calendar">
            <div className="cal-toolbar">
                <h2 aria-live="polite">{label.format(new Date(grid.from))}</h2>
                <button onClick={() => move(today.slice(0, 7), today)}>Today</button>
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
                    const text =
                        workspace.context.kind === "demo"
                            ? full.format(new Date(c.date))
                            : displayDate(c.date, workspace.preferences.dateFormat);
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
                                when +
                                (count ? ", " + c.charges[0].name : "") +
                                (count > 1 ? " +" + (count - 1) + " more" : "")
                            }
                            aria-current={c.date === today ? "date" : undefined}
                            aria-haspopup={dialog ? "dialog" : undefined}
                            aria-pressed={dialog ? undefined : selected === c.date}
                            data-selected={selected === c.date}
                            onFocus={() => setCursor(c.date)}
                            onKeyDown={(e) => {
                                const jump = arrows[e.key];
                                if (jump) {
                                    e.preventDefault();
                                    step(c.date, jump);
                                }
                            }}
                            onClick={(e) => choose(c.date, e.currentTarget)}
                        >
                            <span className="cal-num">
                                {workspace.context.kind === "demo"
                                    ? Number(c.date.slice(-2))
                                    : c.date.slice(-2)}
                            </span>
                            {count > 0 && (
                                <>
                                    <span className="cal-marks" aria-hidden="true">
                                        <b
                                            style={{
                                                background: tiles.get(
                                                    c.charges[0].planId,
                                                ),
                                            }}
                                            data-initial={Array.from(
                                                c.charges[0].name,
                                            )[0].toUpperCase()}
                                        />
                                        {count > 1 && <strong>+{count - 1}</strong>}
                                    </span>
                                    {c.date > today && <i />}
                                </>
                            )}
                        </button>
                    );
                })}
            </div>
        </section>
    );
}
