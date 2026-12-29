"use client";
import { createContext, useState, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useRepository } from "../../components/shell/Workspace";
import { Button } from "../ui/controls";
import type { Plan } from "../../domain/schema";

type Notice = { message: string; created?: Plan; review?: string };
export const Saved = createContext<(notice: Notice) => void>(() => {});
export function PlanNotices({ children }: { children: ReactNode }) {
    const { applyCommand, readSnapshot } = useRepository();
    const [notice, show] = useState<Notice>();
    const busy = useRef(false);
    async function undo(current: Notice) {
        const created = current.created;
        if (!created || busy.current) return;
        busy.current = true;
        const finish = (next: Notice) => show((n) => (n === current ? next : n));
        try {
            const w = await readSnapshot();
            const latest = w.plans.find((p) => p.id === created.id);
            if (!latest)
                return finish({ message: "This plan is no longer in your list." });
            if (latest.revision !== created.revision)
                return finish({
                    message:
                        latest.name + " changed since creation. Nothing was removed.",
                    review: latest.id,
                });
            await applyCommand({
                schemaVersion: 1,
                type: "deletePlan",
                operationId: crypto.randomUUID(),
                workspaceId: created.workspaceId,
                expectedRevision: w.revision,
                planId: created.id,
            });
            finish({ message: "Subscription removed." });
        } catch {
            finish({ ...current, message: "Could not undo. Check your list and retry." });
        } finally {
            busy.current = false;
        }
    }
    return (
        <Saved.Provider value={show}>
            {children}
            {notice && (
                <div className="plan-notice">
                    <span role="status">{notice.message}</span>
                    {notice.created && <Button onClick={() => undo(notice)}>Undo</Button>}
                    {notice.review && (
                        <Link
                            className="underline"
                            onClick={() => show(undefined)}
                            href={"/app/subscriptions/" + notice.review}
                        >
                            Review
                        </Link>
                    )}
                    <Button
                        variant="text"
                        aria-label="Dismiss notification"
                        onClick={() => show(undefined)}
                    >
                        ×
                    </Button>
                </div>
            )}
        </Saved.Provider>
    );
}
