"use client";
import { Screen } from "../../../components/shell/Shell";
import { useWorkspace } from "../../../components/shell/Workspace";
import { InsightsPanel } from "../../../components/charts/Insights";

export default function Insights() {
    const { workspace, today } = useWorkspace();
    return (
        <Screen title="Insights">
            <InsightsPanel key={workspace.id} workspace={workspace} today={today} />
        </Screen>
    );
}
