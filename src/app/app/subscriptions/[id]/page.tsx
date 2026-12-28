"use client";
import { EditPlan } from "../../../../components/plans/EditPlan";
import { demo } from "../../../../fixtures/samples";
import { useParams, useSearchParams } from "next/navigation";
import { Screen } from "../../../../components/shell/Shell";
import { Unavailable } from "../../../../components/shell/Views";
import { useWorkspace } from "../../../../components/shell/Workspace";
import { TextLink } from "../../../../components/ui/controls";
import { money } from "../../../../components/shell/Views";
import { priceOn, statusOn } from "../../../../domain/occurrences";
export default function Detail() {
    const { id } = useParams<{ id: string }>();
    const guest = useWorkspace();
    const sample = useSearchParams().get("sample") === "1";
    const { workspace, today } = sample ? demo : guest;
    const plan = workspace.plans.find((p) => p.id === id.toLowerCase());
    if (!plan) return <Unavailable />;
    const status = statusOn(plan, today);
    const trial =
        status === "trial"
            ? plan.schedules.find(
                  (s) => s.trialStartsOn && s.trialStartsOn <= today && today < s.anchor,
              )
            : undefined;
    return (
        <Screen title={plan.name}>
            <div className="shell-panel p-6">
                <h2 className="font-bold">{plan.category}</h2>
                <p className="capitalize">{status}</p>
                {trial && (
                    <p className="mt-4">
                        First charge on {trial.anchor} ·{" "}
                        {money(priceOn(plan, trial.anchor), workspace.currency)}{" "}
                        {trial.cycle}. Cancel with the service before this date to avoid
                        the charge.
                    </p>
                )}
            </div>
            {!sample && <EditPlan plan={plan} />}
            <div>
                {sample ? (
                    <>
                        <p>Sample data · Read only</p>
                        <TextLink href="/app?sample=1">Sample calendar</TextLink>
                    </>
                ) : (
                    <TextLink href="/app/subscriptions">All subscriptions</TextLink>
                )}
            </div>
        </Screen>
    );
}
