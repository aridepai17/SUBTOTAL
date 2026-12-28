"use client";
import { useParams } from "next/navigation";
import { Screen } from "../../../../components/shell/Shell";
import { Unavailable } from "../../../../components/shell/Views";
import { useWorkspace } from "../../../../components/shell/Workspace";
import { TextLink } from "../../../../components/ui/controls";
import { statusOn } from "../../../../domain/occurrences";
export default function Detail() {
    const { id } = useParams<{ id: string }>();
    const { workspace, today } = useWorkspace();
    const plan = workspace.plans.find((p) => p.id === id.toLowerCase());
    if (!plan) return <Unavailable />;
    return (
        <Screen title={plan.name}>
            <div className="shell-panel p-6">
                <h2 className="font-bold">{plan.category}</h2>
                <p className="capitalize">{statusOn(plan, today)}</p>
            </div>
            <div>
                <TextLink href="/app/subscriptions">All subscriptions</TextLink>
            </div>
        </Screen>
    );
}
