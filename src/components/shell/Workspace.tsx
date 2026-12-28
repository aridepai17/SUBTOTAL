"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { subscribe, exportRecovery } from "../../data/guest";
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
