"use client";
import { AccountLink, AccountNotice, useIdentity } from "../Account";
import { AddDialog } from "../calendar/AddDialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HeaderAdd } from "../plans/HeaderAdd";
import { PlanNotices } from "../plans/PlanNotices";
import {
    createContext,
    useContext,
    useState,
    useRef,
    useEffect,
    type ReactNode,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import ThemePicker from "../theme/ThemePicker";
import ReceiptMark from "../ReceiptMark";
import { Button } from "../ui/controls";
import "../ui/overlays.css";
import "./shell.css";

// Keep Next's routing state and update only the list entry being left.
export function rememberPlan(id: string) {
    history.replaceState({ ...history.state, subtotalPlan: id }, "");
}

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
const OpenAdd = createContext<((trigger: HTMLButtonElement) => void) | null>(null);

export function WorkspaceAddButton({ children }: { children: ReactNode }) {
    const open = useContext(OpenAdd);
    if (!open) throw Error("WorkspaceAddButton requires Shell");
    return <Button onClick={(event) => open(event.currentTarget)}>{children}</Button>;
}

export function Shell({ children }: { children: ReactNode }) {
    const member = !!useIdentity().owner;
    const path = usePathname();
    const previous = useRef(path);
    useEffect(() => {
        if (
            path.startsWith("/app/subscriptions/") &&
            ["/app", "/app/subscriptions", "/app/insights"].includes(previous.current)
        ) {
            history.replaceState(
                { ...history.state, detailOrigin: previous.current },
                "",
            );
        }
        previous.current = path;
    }, [path]);
    const [open, setOpen] = useState(false);
    const addOrigin = useRef<HTMLButtonElement | null>(null);
    function openFrom(trigger: HTMLButtonElement) {
        addOrigin.current = trigger;
        setOpen(true);
    }
    return (
        <PlanNotices>
            <div className="workspace">
                <header className="border-b-2 border-line">
                    <div className="shell-width shell-bar">
                        <Link
                            href="/app"
                            className="shell-brand"
                            aria-label="Subtotal home"
                        >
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
                            <AddDialog open={open} onOpenChange={setOpen}>
                                <Dialog.Trigger asChild>
                                    <Button
                                        className="shell-add"
                                        aria-label="Add subscription"
                                    >
                                        <span className="text-2xl" aria-hidden="true">
                                            +
                                        </span>
                                        <span className="shell-add-label">Add</span>
                                    </Button>
                                </Dialog.Trigger>
                                <Dialog.Portal>
                                    <Dialog.Overlay className="ui-shade" />
                                    <Dialog.Content
                                        className="ui-modal ui-editor cal-detail gap-4 p-6"
                                        onCloseAutoFocus={(event) => {
                                            const origin = addOrigin.current;
                                            addOrigin.current = null;
                                            if (origin?.isConnected) {
                                                event.preventDefault();
                                                origin.focus();
                                            }
                                        }}
                                    >
                                        <Dialog.Title>Add subscription</Dialog.Title>
                                        <Dialog.Description>
                                            {member
                                                ? "Account workspace"
                                                : "Guest workspace"}
                                        </Dialog.Description>
                                        <HeaderAdd
                                            done={() => {
                                                // A later workspace refresh may remove the
                                                // origin. Return to the persistent Add trigger.
                                                addOrigin.current = null;
                                                setOpen(false);
                                            }}
                                        />
                                        <Dialog.Close asChild>
                                            <Button>Close</Button>
                                        </Dialog.Close>
                                    </Dialog.Content>
                                </Dialog.Portal>
                            </AddDialog>
                            <ThemePicker />
                            <AccountLink className="shell-sign" />
                        </div>
                    </div>
                </header>
                <AccountNotice />
                <OpenAdd.Provider value={openFrom}>
                    <main className="shell-width shell-main">{children}</main>
                </OpenAdd.Provider>
            </div>
        </PlanNotices>
    );
}

export function Screen({
    title,
    children,
    restoreRow = false,
    restoreDay = false,
}: {
    title: string;
    children: ReactNode;
    restoreRow?: boolean;
    restoreDay?: boolean;
}) {
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        // Let the router finish restoring the page before moving focus.
        const frame = requestAnimationFrame(() => {
            const screen = heading.current?.parentElement;
            const active = document.activeElement;
            // Navigation focus is a fallback. Do not interrupt someone who has
            // already moved into a control on the newly mounted screen.
            if (
                active !== heading.current &&
                active !== screen &&
                screen?.contains(active)
            )
                return;
            const id = restoreDay
                ? history.state?.calendarDay
                : history.state?.subtotalPlan;
            const target =
                (restoreDay || restoreRow) && typeof id === "string"
                    ? document.getElementById((restoreDay ? "date-" : "plan-") + id)
                    : null;
            const row =
                restoreDay && typeof history.state?.agendaRow === "string"
                    ? document.getElementById("agenda-" + history.state.agendaRow)
                    : null;
            (row ?? target ?? heading.current)?.focus({ preventScroll: true });
            (row ?? target)?.scrollIntoView({ block: "nearest" });
        });
        return () => cancelAnimationFrame(frame);
    }, [restoreRow, restoreDay]);
    return (
        <section className="shell-screen">
            <h1 ref={heading} tabIndex={-1}>
                {title}
            </h1>
            {children}
        </section>
    );
}
