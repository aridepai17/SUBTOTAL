"use client";
import { Screen } from "../../../components/shell/Shell";
import { Blank, money } from "../../../components/shell/Views";
import { useWorkspace } from "../../../components/shell/Workspace";
import { rangeTotals } from "../../../domain/totals";
export default function Insights() {
    const { workspace } = useWorkspace();
    return (
        <Screen title="Insights">
            {workspace.plans.length ? (
                <div className="shell-panel p-6">
                    <h2 className="font-bold">Last six months, including this month</h2>
                    <p className="mt-4 text-3xl font-extrabold">
                        {money(rangeTotals(workspace, 6).total, workspace.currency)}
                    </p>
                </div>
            ) : (
                <Blank
                    title="No spending history yet"
                    copy="Your subscription costs will appear here as you start tracking plans."
                />
            )}
        </Screen>
    );
}
