"use client";
import { Screen } from "../../../components/shell/Shell";
import { useWorkspace } from "../../../components/shell/Workspace";
import { TextLink } from "../../../components/ui/controls";
export default function Settings() {
    const { workspace } = useWorkspace();
    return (
        <div className="mx-auto max-w-[720px]">
            <Screen title="Settings">
                <section className="shell-panel p-6">
                    <h2 className="mb-2 text-xl font-extrabold">Guest workspace</h2>
                    <p>
                        Your subscriptions are stored in this browser. Clearing site data
                        will remove them.
                    </p>
                    <TextLink className="mt-2" href="/sign-in">
                        Sign in
                    </TextLink>
                </section>
                <section className="shell-panel p-6">
                    <h2 className="mb-4 text-xl font-extrabold">Billing preferences</h2>
                    <dl className="grid grid-cols-[auto_1fr] gap-4 [&_dd]:text-right [&_dd]:font-bold">
                        <dt>Currency</dt>
                        <dd>{workspace.currency}</dd>
                        <dt>Time zone</dt>
                        <dd>{workspace.timeZone}</dd>
                        <dt>Week starts on</dt>
                        <dd className="capitalize">
                            {workspace.preferences.weekStartsOn}
                        </dd>
                    </dl>
                </section>
            </Screen>
        </div>
    );
}
