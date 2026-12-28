"use client";
import { Screen } from "../../../components/shell/Shell";
import { Blank, PlanLink } from "../../../components/shell/Views";
import { useWorkspace } from "../../../components/shell/Workspace";
import { statusOn } from "../../../domain/occurrences";
export default function Subscriptions() {
    const { workspace, today } = useWorkspace();
    return (
        <Screen title="Subscriptions" restoreRow>
            {workspace.plans.length ? (
                <div className="shell-panel">
                    {workspace.plans.map((plan) => (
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
                    title="No subscriptions yet"
                    copy="Plans saved in this browser will appear in your list."
                />
            )}
        </Screen>
    );
}
