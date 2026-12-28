"use client";
import { EditPlan } from "../../../../components/plans/EditPlan";
import { demo } from "../../../../fixtures/samples";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { Screen } from "../../../../components/shell/Shell";
import { Unavailable } from "../../../../components/shell/Views";
import { useWorkspace } from "../../../../components/shell/Workspace";
import { TextLink } from "../../../../components/ui/controls";
import { money } from "../../../../components/shell/Views";
import { useState, useRef, useMemo } from "react";
import { planDetail } from "../../../../domain/detail";
import { eligible, type Management } from "../../../../domain/manage";
import { applyLocal } from "../../../../data/mutations";
import { applyCommand } from "../../../../data/guest";
import { Confirm } from "../../../../components/ui/overlays";
import { Button } from "../../../../components/ui/controls";
import type { Plan } from "../../../../domain/schema";
import "./detail.css";

function Steps({ prices }: { prices: Plan["prices"] }) {
    const maximum = prices.reduce((n, p) => Math.max(n, p.amountMinor), 1);
    const path = prices
        .map((p, i) => {
            const y = 112 - (100 * p.amountMinor) / maximum;
            return (i ? "V" : "M0 ") + y + " H" + (400 * (i + 1)) / prices.length;
        })
        .join(" ");
    return (
        <svg viewBox="0 0 400 120" aria-hidden="true">
            <path d={path} fill="none" stroke="currentColor" strokeWidth="4" />
        </svg>
    );
}
export default function Detail() {
    const { id } = useParams<{ id: string }>();
    const sample = useSearchParams().get("sample") === "1";
    return <RecordView key={id + sample} id={id} sample={sample} />;
}
function RecordView({ id, sample }: { id: string; sample: boolean }) {
    const guest = useWorkspace();
    const { workspace: w, today } = sample ? demo : guest;
    const p = w.plans.find((x) => x.id === id.toLowerCase());
    const info = useMemo(() => (p ? planDetail(w, p, today) : undefined), [w, p, today]);
    const router = useRouter();
    const [count, show] = useState(12);
    const [draft, retain] = useState("");
    const [pending, ask] = useState<{ command: Management; message: string }>();
    const [error, fail] = useState("");
    const busy = useRef(false);
    const all = <TextLink href="/app/subscriptions">All subscriptions</TextLink>;
    if (!p || !info)
        return draft ? (
            <Screen title="Subscription removed">
                <p>
                    This subscription was removed elsewhere. Copy your unsaved changes
                    before leaving.
                </p>
                <textarea
                    className="w-full p-4"
                    rows={12}
                    aria-label="Unsaved changes"
                    readOnly
                    value={draft}
                />
                {all}
            </Screen>
        ) : (
            <Unavailable />
        );
    const amount = (n: number) => money(n, w.currency);
    const action = info.status === "paused" ? "Resume" : "Pause";
    function preview(plan: Plan, action: Management["action"]) {
        fail("");
        const command: Management = {
            schemaVersion: 1,
            type: "managePlans",
            ids: [plan.id],
            operationId: crypto.randomUUID(),
            expectedRevision: w.revision,
            workspaceId: w.id,
            date: today,
            action,
        };
        let message =
            action === "Delete"
                ? "Remove this subscription and its entire history from Subtotal. This does not cancel your service."
                : "Stop tracking charges from " +
                  today +
                  ". Your provider may still charge you.";
        if (action === "Resume") {
            try {
                const result = applyLocal(w, command);
                const next = planDetail(
                    result,
                    result.plans.find((x) => x.id === plan.id)!,
                    today,
                );
                message = next.date
                    ? "Next scheduled charge on " + next.date + " · " + amount(next.next!)
                    : "No upcoming charge is scheduled.";
            } catch {
                fail("Unable to preview this change. Refresh and try again.");
                return;
            }
        }
        ask({ command, message });
    }
    async function commit() {
        if (!pending || busy.current) return;
        busy.current = true;
        try {
            if (pending.command.date !== today) throw Error();
            await applyCommand(pending.command);
            if (pending.command.action === "Delete") router.replace("/app/subscriptions");
        } catch {
            fail("Could not save this change. Review the subscription and try again.");
        } finally {
            busy.current = false;
            ask(undefined);
        }
    }
    return (
        <Screen title={p.name}>
            <article className="plan-detail">
                <nav>
                    <Button
                        onClick={() => {
                            if (
                                ["/app", "/app/subscriptions", "/app/insights"].includes(
                                    history.state?.detailOrigin,
                                )
                            )
                                router.back();
                            else
                                router.replace(
                                    sample ? "/app?sample=1" : "/app/subscriptions",
                                );
                        }}
                    >
                        Back
                    </Button>
                    {all}
                </nav>
                <header>
                    <strong style={{ background: p.tile }}>
                        {Array.from(p.name)[0]}
                    </strong>
                    <div>
                        <b className="capitalize">{info.status}</b>
                        <p>
                            {p.category} · {info.segment.cycle}
                        </p>
                    </div>
                    {sample ? (
                        <>
                            <p>Sample data · Read only</p>
                            <TextLink href="/app?sample=1">Sample calendar</TextLink>
                        </>
                    ) : (
                        <>
                            <EditPlan plan={p} onDraft={retain} />
                            {eligible(p, action, today) && (
                                <Button onClick={() => preview(p, action)}>
                                    {action}
                                </Button>
                            )}
                        </>
                    )}
                </header>
                {error && <p role="alert">{error}</p>}
                {info.status === "trial" && (
                    <p>
                        First charge on {info.segment.anchor} · {amount(info.rate)}{" "}
                        {info.segment.cycle}. Cancel with the service before this date to
                        avoid the charge.
                    </p>
                )}
                <div className="plan-stats">
                    <div>
                        Next charge
                        <b>{info.next === undefined ? "None" : amount(info.next)}</b>
                        {info.date}
                    </div>
                    <div>
                        Annual equivalent<b>{amount(info.annual)}</b>
                        {amount(info.rate)} {info.segment.cycle}
                        {info.segment.cycle === "yearly" &&
                            " · " + amount(info.monthly) + " monthly equivalent"}
                    </div>
                    <div>
                        Estimated spend<b>{amount(info.total)}</b>Since{" "}
                        {p.schedules[0].anchor}
                    </div>
                </div>
                <section>
                    <header>
                        <h2>Price history</h2>
                        {!sample && <EditPlan plan={p} priceOnly onDraft={retain} />}
                    </header>
                    <div className="plan-prices">
                        <Steps prices={p.prices} />
                        <ol>
                            {p.prices.map((r) => (
                                <li key={r.effectiveFrom}>
                                    <time>{r.effectiveFrom}</time>
                                    {r.effectiveFrom > today && <mark>Scheduled</mark>}
                                    <b>{amount(r.amountMinor)}</b>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>
                <section>
                    <h2>Payments</h2>
                    <p>
                        Estimates from your billing schedule. Subtotal has not verified
                        these payments.
                    </p>
                    {info.rows.length ? (
                        <ol>
                            {info.rows.slice(0, count).map((r) => (
                                <li key={r.date}>
                                    <time>{r.date}</time>
                                    <b>{amount(r.amountMinor)}</b>
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <p>
                            {info.status === "trial"
                                ? "No payments during the free trial."
                                : "No scheduled charges before today."}
                        </p>
                    )}
                    {count < info.rows.length && (
                        <Button onClick={() => show(count + 12)}>
                            Show older payments
                        </Button>
                    )}
                </section>
                <section>
                    <h2>Details</h2>
                    <p>Billing cycle · {info.segment.cycle}</p>
                    <p>
                        Original billing day · {Number(p.schedules[0].anchor.slice(-2))}{" "}
                        (first date {p.schedules[0].anchor})
                    </p>
                    <p>Category · {p.category}</p>
                    {p.paymentNickname && <p>Payment method · {p.paymentNickname}</p>}
                    {p.website && (
                        <a
                            className="underline"
                            href={p.website}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {p.website}
                        </a>
                    )}
                    {p.notes && <p className="whitespace-pre-wrap">{p.notes}</p>}
                    <details>
                        <summary>How to cancel</summary>Open your provider’s billing
                        settings or the app store where you subscribed. Cancel there and
                        keep the confirmation. Deleting this record only removes it from
                        Subtotal.
                    </details>
                </section>
                {!sample && (
                    <Button onClick={() => preview(p, "Delete")}>
                        Delete from Subtotal
                    </Button>
                )}
                <Confirm
                    open={!!pending}
                    title={pending?.command.action + " " + p.name + "?"}
                    description={pending?.message ?? ""}
                    action={"Confirm " + pending?.command.action.toLowerCase()}
                    cancelLabel="Cancel"
                    onCancel={() => {
                        if (!busy.current) ask(undefined);
                    }}
                    onConfirm={commit}
                    fallbackFocus={() => document.querySelector("h1")}
                />
            </article>
        </Screen>
    );
}
