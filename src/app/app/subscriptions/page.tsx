"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Screen } from "../../../components/shell/Shell";
import { Blank, PlanLink } from "../../../components/shell/Views";
import { useWorkspace } from "../../../components/shell/Workspace";
import { statusOn } from "../../../domain/occurrences";
export default function Subscriptions() {
    return (
        <Suspense fallback={<p>Loading subscriptions…</p>}>
            <List />
        </Suspense>
    );
}
function List() {
    const paused = useSearchParams().get("status") === "paused";
    const { workspace, today } = useWorkspace();
    const plans = workspace.plans.filter(
        (p) => !paused || statusOn(p, today) === "paused",
    );
    return (
        <Screen title="Subscriptions" restoreRow>
            {paused && (
                <Link className="underline" href="/app/subscriptions">
                    Paused · Show all subscriptions
                </Link>
            )}
            {plans.length ? (
                <div className="shell-panel">
                    {plans.map((plan) => (
                        <PlanLink
                            key={plan.id}
                            id={plan.id}
                            name={plan.name}
                            detail={statusOn(plan, today)}
                        />
                    ))}
                </div>
            ) : (
                <Blank
                    title={paused ? "No paused subscriptions" : "No subscriptions yet"}
                    copy="Plans saved in this browser will appear in your list."
                />
            )}
        </Screen>
    );
}
