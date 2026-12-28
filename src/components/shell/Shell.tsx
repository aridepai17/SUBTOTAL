"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useRef, useEffect, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import ThemePicker from "../theme/ThemePicker";
import ReceiptMark from "../ReceiptMark";
import { Button } from "../ui/controls";
import "../ui/overlays.css";
import "./shell.css";

export const ReturnFocus = createContext<{ current: string } | null>(null);
const tabs = [
    ["Calendar", "/app", "M3 6h18v15H3zM7 3v6m10-6v6M3 11h18M8 15h2m4 0h2"],
    ["Subscriptions", "/app/subscriptions", "M4 5h16v14H4zM4 10h16M8 15h3"],
    ["Insights", "/app/insights", "M4 3v18h17M9 16v-5m5 5V5m5 11V9"],
    [
        "Settings",
        "/app/settings",
        "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4h4v4H8zm6 6h4v4h-4zm-8 6h4v4H6z",
    ],
];
export function Shell({ children }: { children: ReactNode }) {
    const path = usePathname();
    const restore = useRef("");
    useEffect(() => {
        if (!path.startsWith("/app/subscriptions")) restore.current = "";
    }, [path]);
    return (
        <div className="workspace">
            <header className="border-b-2 border-line">
                <div className="shell-width shell-bar">
                    <Link href="/app" className="shell-brand" aria-label="Subtotal home">
                        <ReceiptMark />
                        Subtotal
                    </Link>
                    <nav aria-label="Workspace" className="shell-nav">
                        {tabs.map(([label, href, icon]) => (
                            <Link
                                key={href}
                                href={href}
                                aria-current={
                                    path === href ||
                                    (href === "/app/subscriptions" &&
                                        path.startsWith(href + "/"))
                                        ? "page"
                                        : undefined
                                }
                            >
                                <svg
                                    aria-hidden="true"
                                    width="21"
                                    height="21"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    fill="none"
                                >
                                    <path d={icon} />
                                </svg>
                                {label}
                            </Link>
                        ))}
                    </nav>
                    <div className="shell-actions">
                        <Dialog.Root>
                            <Dialog.Trigger asChild>
                                <Button
                                    className="shell-add"
                                    aria-label="Add subscription"
                                >
                                    <span className="text-2xl" aria-hidden="true">
                                        +
                                    </span>
                                    Add
                                </Button>
                            </Dialog.Trigger>
                            <Dialog.Portal>
                                <Dialog.Overlay className="ui-shade" />
                                <Dialog.Content className="ui-modal items-start gap-4 p-6">
                                    <Dialog.Title>Add subscription</Dialog.Title>
                                    <Dialog.Description>
                                        Adding plans isn’t available in this preview yet.
                                        You can still browse subscriptions saved in this
                                        browser.
                                    </Dialog.Description>
                                    <Dialog.Close asChild>
                                        <Button>Close</Button>
                                    </Dialog.Close>
                                </Dialog.Content>
                            </Dialog.Portal>
                        </Dialog.Root>
                        <ThemePicker />
                        <Link className="shell-sign" href="/sign-in">
                            Sign in
                        </Link>
                    </div>
                </div>
            </header>
            <main className="shell-width shell-main">
                <ReturnFocus.Provider value={restore}>{children}</ReturnFocus.Provider>
            </main>
        </div>
    );
}

export function Screen({
    title,
    children,
    restoreRow = false,
}: {
    title: string;
    children: ReactNode;
    restoreRow?: boolean;
}) {
    const heading = useRef<HTMLHeadingElement>(null);
    const restore = useContext(ReturnFocus);
    useEffect(() => {
        // Let the router finish restoring the page before moving focus.
        const frame = requestAnimationFrame(() => {
            const target =
                restoreRow && restore?.current
                    ? document.getElementById("plan-" + restore.current)
                    : null;
            if (restoreRow && restore) restore.current = "";
            (target ?? heading.current)?.focus({ preventScroll: true });
            if (target) target.scrollIntoView({ block: "nearest" });
        });
        return () => cancelAnimationFrame(frame);
    }, [restore, restoreRow]);
    return (
        <section className="shell-screen">
            <h1 ref={heading} tabIndex={-1}>
                {title}
            </h1>
            {children}
        </section>
    );
}
