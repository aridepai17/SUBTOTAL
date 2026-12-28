"use client";
import { Screen } from "../../components/shell/Shell";
import { Blank, money } from "../../components/shell/Views";
import { useWorkspace } from "../../components/shell/Workspace";
import { monthTotals } from "../../domain/totals";
import { TextLink } from "../../components/ui/controls";
export default function Calendar() {
    const { workspace, today } = useWorkspace();
    const month = new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
    }).format(new Date(today));
    const totals = monthTotals(workspace, today);
    return (
        <Screen title="Calendar">
            {!workspace.plans.length ? (
                <Blank
                    title="Your calendar is clear"
                    copy="Your subscription renewals will appear here, organized by billing date."
                />
            ) : (
                <div className="shell-panel p-6">
                    <h2 className="text-xl font-bold">{month}</h2>
                    <p className="my-4 text-3xl font-extrabold">
                        {money(totals.total, workspace.currency)}
                    </p>
                    <TextLink href="/app/subscriptions">All subscriptions</TextLink>
                </div>
            )}
        </Screen>
    );
}
