import { demo } from "../fixtures/samples";
import { landingSummary } from "../domain/totals";
import type { Occurrence } from "../domain/occurrences";

const { workspace, today } = demo;
const dollars = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: workspace.currency,
});
const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});
const tiles = new Map(workspace.plans.map((p) => [p.id, p.tile]));

function Charge({ row }: { row: Occurrence }) {
    return (
        <li className="flex items-center gap-3 border-b border-line py-3 last:border-0">
            <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded border-2 border-line font-black text-black"
                style={{ backgroundColor: tiles.get(row.planId) }}
            >
                {row.name[0]}
            </span>
            <div className="flex-1">
                <p className="font-bold">{row.name}</p>
                <p className="text-sm text-muted">
                    <time dateTime={row.date}>{date.format(new Date(row.date))}</time> ·{" "}
                    {row.trialConversion ? "Trial ends" : row.cycle}
                </p>
            </div>
            <strong className="tabular-nums">
                {dollars.format(row.amountMinor / 100)}
            </strong>
        </li>
    );
}

export default function UpcomingSample() {
    const card = landingSummary(workspace, () => new Date(today + "T12:00:00Z"));
    return (
        <section
            aria-label="Upcoming sample"
            className="mt-10 w-full max-w-xl overflow-hidden rounded-md border-2 border-line bg-surface text-left"
        >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-line p-4 sm:px-6">
                <div>
                    <p className="text-sm font-bold text-muted">
                        Sample data · Dec 27, 2026
                    </p>
                    <h2 className="text-2xl font-black tracking-tight">Next 30 days</h2>
                </div>
                <div className="rounded border-2 border-black bg-attention px-3 py-1 text-black">
                    <p className="text-sm font-bold">{card.count} charges</p>
                    <strong className="text-xl tabular-nums">
                        {dollars.format(card.total / 100)}
                    </strong>
                </div>
            </div>
            <ul className="px-4 sm:px-6">
                {card.visible.map((row) => (
                    <Charge key={row.planId + row.date} row={row} />
                ))}
            </ul>
            {card.more.length > 0 && (
                <details className="group border-t-2 border-line px-4 sm:px-6">
                    <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 font-bold focus-visible:outline-offset-[-3px]">
                        <span className="group-open:hidden">
                            + {card.more.length} more charges
                        </span>
                        <span className="hidden group-open:inline">− Show fewer</span>
                        <span className="tabular-nums">
                            {dollars.format(card.moreTotal / 100)}
                        </span>
                    </summary>
                    <ul>
                        {card.more.map((row) => (
                            <Charge key={row.planId + row.date} row={row} />
                        ))}
                    </ul>
                </details>
            )}
        </section>
    );
}
