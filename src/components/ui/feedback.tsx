import type { ReactNode } from "react";
import { Button, IconButton } from "./controls";

export function Banner({ children }: { children: ReactNode }) {
    return (
        <aside className="rounded border-2 border-line bg-attention p-4 font-bold text-black">
            {children}
        </aside>
    );
}
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="grid justify-items-center gap-4 rounded border-2 border-dashed p-6 text-center">
            <h2 className="text-xl font-bold">{title}</h2>
            {children}
        </section>
    );
}
export function ErrorPanel({ message, retry }: { message: string; retry: () => void }) {
    return (
        <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded border-2 border-danger p-4"
        >
            <span className="flex-1 min-w-40 font-semibold">{message}</span>
            <Button variant="secondary" onClick={retry}>
                Try again
            </Button>
        </div>
    );
}
export function Skeleton() {
    return (
        <div role="status" className="mx-auto grid w-full max-w-3xl gap-3 p-5">
            <span className="text-sm font-bold">Loading…</span>
            <div aria-hidden="true" className="grid gap-3 motion-safe:animate-pulse">
                <div className="h-7 w-2/5 rounded bg-muted/20" />
                <div className="h-20 rounded bg-muted/15" />
                <div className="h-10 w-3/4 rounded bg-muted/15" />
            </div>
        </div>
    );
}
export function Toast({
    message,
    undo,
    dismiss,
}: {
    message: string;
    undo?: () => void;
    dismiss: () => void;
}) {
    return (
        <div className="fixed inset-x-4 bottom-6 z-40 mx-auto flex max-w-lg flex-wrap items-center gap-3 rounded border-2 border-line bg-surface p-4 text-foreground">
            <span role="status" className="flex-1 font-bold">
                {message}
            </span>
            {undo && <Button onClick={undo}>Undo</Button>}
            <IconButton label="Dismiss" onClick={dismiss}>
                ×
            </IconButton>
        </div>
    );
}
