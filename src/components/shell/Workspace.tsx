"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { SyncStatus } from "../../data/outbox";
import { SyncNotice } from "./SyncNotice";
import { Shell } from "./Shell";
import { useIdentity, AccountNotice } from "../Account";
import { memberKey } from "../../data/exit";
import { account } from "../../data/account";
import { MergeDialog, decisionKey } from "../MergeDialog";
import { readSnapshot, applyCommand, subscribe, exportRecovery } from "../../data/guest";
import { watchBillingDay } from "../../domain/billing-clock";
import type { Workspace } from "../../domain/schema";
import { Button } from "../ui/controls";
import { ErrorPanel, Skeleton } from "../ui/feedback";

const Context = createContext<{ workspace: Workspace; today: string } | null>(null);
export function useWorkspace() {
    const value = useContext(Context);
    if (!value) throw new Error("Workspace provider missing");
    return value;
}

function Recovery({ retry }: { retry: () => void }) {
    const [failed, setFailed] = useState(false);
    async function download() {
        try {
            const blob = await exportRecovery();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "subtotal-recovery.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            setFailed(true);
        }
    }
    return (
        <section className="grid justify-items-start gap-5">
            <h1 tabIndex={-1}>Workspace unavailable</h1>
            <ErrorPanel
                message="Allow browser storage and retry. Keep your site data intact."
                retry={retry}
            />
            <p>
                Recovery files contain private subscription details. Keep the file
                somewhere safe.
            </p>
            <Button variant="secondary" onClick={download}>
                Export recovery file
            </Button>
            {failed && (
                <p role="alert">
                    No readable copy is available. Check browser permissions and try
                    again.
                </p>
            )}
        </section>
    );
}

export function GuestProvider({ children }: { children: ReactNode }) {
    const [workspace, setWorkspace] = useState<Workspace>();
    const [today, setToday] = useState("");
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(
        () =>
            subscribe(
                (w) => {
                    setWorkspace(w);
                    setFailed(false);
                },
                () => setFailed(true),
            ),
        [attempt],
    );
    const zone = workspace?.timeZone;
    useEffect(() => {
        if (zone) return watchBillingDay(zone, setToday);
    }, [zone]);
    if (failed)
        return (
            <Recovery
                retry={() => {
                    setWorkspace(undefined);
                    setFailed(false);
                    setAttempt((x) => x + 1);
                }}
            />
        );
    if (!workspace || !today) return <Skeleton />;
    return <Context.Provider value={{ workspace, today }}>{children}</Context.Provider>;
}

const Repository = createContext<{
    readSnapshot: typeof readSnapshot;
    applyCommand: typeof applyCommand;
    review?: () => void;
    deleting?: boolean;
    edits?: SyncStatus["edits"];
    discardQueue?: ReturnType<typeof account>["discardQueue"];
}>({ readSnapshot, applyCommand });
export const useRepository = () => useContext(Repository);
export function WorkspaceRoot({ children }: { children: ReactNode }) {
    const { state, owner, email } = useIdentity();
    if (state === "checking") return <Skeleton />;
    if (
        owner &&
        (state === "member" || state === "unavailable" || state === "cloud-error")
    )
        return (
            <Member key={owner} owner={owner} email={email || owner}>
                {children}
            </Member>
        );
    if (state === "unavailable" || state === "cloud-error") return <AccountNotice />;
    return (
        <Shell>
            <GuestProvider>{children}</GuestProvider>
        </Shell>
    );
}

function Member({
    owner,
    email,
    children,
}: {
    owner: string;
    email: string;
    children: ReactNode;
}) {
    const [ready, loaded] = useState(false);
    const [workspace, publish] = useState<Workspace>();
    const { canWrite } = useIdentity();
    const [sync, setSync] = useState<SyncStatus>({ count: 0 });
    const [deleting, mark] = useState(false);
    const [repo] = useState(() =>
        account(
            owner,
            publish,
            () => canWrite(owner),
            setSync,
            () => mark(true),
        ),
    );
    const [local, open] = useState<Workspace>();
    const [today, tick] = useState("");
    const [failed, fail] = useState(false);
    const [offline, report] = useState(false);
    const [notice, say] = useState("");
    const zone = workspace?.timeZone;
    useEffect(() => {
        if (zone) return watchBillingDay(zone, tick);
    }, [zone]);
    useEffect(() => {
        let active = true;
        async function start() {
            const [member, guest] = await Promise.all([
                repo.readSnapshot(),
                readSnapshot().catch(() => null),
            ]);
            if (!active) return;
            try {
                localStorage.setItem(memberKey(owner), member.id);
            } catch {
                /* Optional metadata */
            }
            loaded(true);
            if (!guest) {
                say("Browser data unavailable. Retry from Settings.");
                return;
            }
            if (
                !guest.plans.length ||
                new URLSearchParams(location.search).get("sample") === "1"
            )
                return;
            try {
                if (localStorage.getItem(decisionKey(owner, guest))) return;
            } catch {
                /* Prompt without persistence. */
            }
            open(guest);
        }
        const stop = repo.watch(report);
        void start().catch(() => {
            if (active) fail(true);
        });
        return () => {
            active = false;
            stop();
        };
    }, [owner, repo]);
    async function review() {
        open(undefined);
        say("");
        try {
            const [, guest] = await Promise.all([repo.readSnapshot(), readSnapshot()]);
            if (guest.plans.length) open(guest);
            else say("No subscriptions in this browser.");
        } catch {
            say("Could not read both lists. Try again.");
        }
    }
    if (failed)
        return (
            <p role="alert" className="shell-width pt-4">
                Couldn’t load your account. Your browser list is separate.{" "}
                <Button onClick={() => location.reload()}>Retry</Button>
            </p>
        );
    if (!ready || !workspace || !today) return <Skeleton />;
    return (
        <Repository.Provider value={{ ...repo, review, deleting, edits: sync.edits }}>
            <Context.Provider value={{ workspace, today }}>
                <Shell>
                    <span hidden data-private-workspace="" />
                    {deleting && (
                        <p role="alert">
                            Account deletion is pending. Writes are blocked. Retry from
                            Settings.
                        </p>
                    )}
                    <SyncNotice
                        sync={sync}
                        workspace={workspace}
                        resolve={repo.resolve}
                    />
                    {offline && (
                        <p role="alert">
                            Could not refresh your account. Check your connection.
                        </p>
                    )}
                    {notice && <p role="status">{notice}</p>}
                    {children}
                </Shell>
                {local && !deleting && (
                    <MergeDialog
                        local={local}
                        cloud={workspace}
                        email={email}
                        batch={repo.batch}
                        close={() => open(undefined)}
                        review={review}
                    />
                )}
            </Context.Provider>
        </Repository.Provider>
    );
}
