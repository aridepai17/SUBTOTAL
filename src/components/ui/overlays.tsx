"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, IconButton } from "./controls";
import "./overlays.css";

export function Menu({
    label,
    items,
    compact = false,
    triggerId,
}: {
    label: string;
    compact?: boolean;
    triggerId?: string;
    items: { label: string; action: () => void; disabled?: boolean }[];
}) {
    return (
        <Dropdown.Root>
            <Dropdown.Trigger asChild>
                <Button
                    id={triggerId}
                    aria-label={compact ? label : undefined}
                    variant="secondary"
                >
                    {compact ? "•••" : label + " ▾"}
                </Button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
                <Dropdown.Content
                    className="ui-menu"
                    sideOffset={8}
                    collisionPadding={12}
                >
                    {items.map((item) => (
                        <Dropdown.Item
                            key={item.label}
                            disabled={item.disabled}
                            onSelect={item.action}
                        >
                            {item.label}
                        </Dropdown.Item>
                    ))}
                </Dropdown.Content>
            </Dropdown.Portal>
        </Dropdown.Root>
    );
}

export function Confirm({
    cancelLabel = "Keep editing",
    fallbackFocus,
    open,
    onCancel,
    onConfirm,
    title,
    description,
    action,
}: {
    open: boolean;
    onCancel: () => void;
    onConfirm: () => void;
    title: string;
    description: string;
    cancelLabel?: string;
    fallbackFocus?: () => HTMLElement | null;
    action: string;
}) {
    const origin = useRef<HTMLElement | null>(null);
    return (
        <Dialog.Root
            open={open}
            onOpenChange={(v) => {
                if (!v) onCancel();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content
                    className="ui-modal ui-confirm"
                    role="alertdialog"
                    onOpenAutoFocus={() => {
                        origin.current =
                            document.activeElement instanceof HTMLElement
                                ? document.activeElement
                                : null;
                    }}
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        const target = origin.current;
                        requestAnimationFrame(() => {
                            if (
                                target?.isConnected &&
                                !target.matches(":disabled") &&
                                target !== document.body
                            )
                                target.focus();
                            else fallbackFocus?.()?.focus();
                        });
                    }}
                >
                    <Dialog.Title>{title}</Dialog.Title>
                    <Dialog.Description>{description}</Dialog.Description>
                    <div className="ui-actions">
                        <Button variant="secondary" onClick={onCancel}>
                            {cancelLabel}
                        </Button>
                        <Button variant="danger" onClick={onConfirm}>
                            {action}
                        </Button>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
// The route stays mounted after the editor closes and can handle Forward.
export function useDialogHistory(key: string) {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        function restore() {
            if (history.state?.subtotalDialog === key) setOpen(true);
        }
        restore();
        window.addEventListener("popstate", restore);
        return () => window.removeEventListener("popstate", restore);
    }, [key]);
    function edit(next: boolean) {
        if (!next && history.state?.subtotalDialog === key) history.back();
        setOpen(next);
    }
    return [open, edit] as const;
}

type Props = {
    historyKey: string;
    open: boolean;
    onClose: () => void;
    dirty?: boolean;
    pending?: boolean;
    title: string;
    description: string;
    children: ReactNode;
    footer: ReactNode;
};

export function ResponsiveDialog({
    historyKey,
    open,
    onClose,
    dirty = false,
    pending = false,
    title,
    description,
    children,
    footer,
}: Props) {
    const [asking, setAsking] = useState(false);
    const start = useRef<number | null>(null);
    const panel = useRef<HTMLDivElement>(null);
    function dismiss() {
        if (pending) return;
        if (asking) setAsking(false);
        else if (dirty) setAsking(true);
        else onClose();
    }
    useEffect(() => {
        if (!open) return;
        const viewport = window.visualViewport;
        function resize() {
            const el = panel.current;
            if (!el || !viewport) return;
            el.style.setProperty("--visible-height", viewport.height + "px");
            el.style.setProperty(
                "--keyboard",
                Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) +
                    "px",
            );
        }
        resize();
        viewport?.addEventListener("resize", resize);
        viewport?.addEventListener("scroll", resize);
        return () => {
            viewport?.removeEventListener("resize", resize);
            viewport?.removeEventListener("scroll", resize);
        };
    }, [open]);

    // Keep a same-URL entry while the editor is open so Back can ask first.
    const latest = useRef(dismiss);
    useEffect(() => {
        latest.current = dismiss;
    });
    useEffect(() => {
        if (!open) return;
        const previous = document.activeElement;

        let active = true;
        function arm() {
            history.pushState({ subtotalDialog: historyKey }, "", location.href);
        }
        function back() {
            if (history.state?.subtotalDialog === historyKey) return;
            arm();
            latest.current();
        }
        queueMicrotask(() => {
            if (active && history.state?.subtotalDialog !== historyKey) arm();
        });
        window.addEventListener("popstate", back);
        return () => {
            active = false;
            window.removeEventListener("popstate", back);

            if (previous instanceof HTMLElement)
                requestAnimationFrame(() => {
                    if (!document.querySelector(".ui-editor")) previous.focus();
                });
        };
    }, [open, historyKey]);
    return (
        <Dialog.Root
            open={open}
            onOpenChange={(v) => {
                if (!v) dismiss();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content
                    ref={panel}
                    className="ui-modal ui-editor"
                    onCloseAutoFocus={(e) => e.preventDefault()}
                >
                    <div
                        className="ui-modal-head"
                        onTouchStart={(e) => {
                            start.current = e.touches[0].clientY;
                        }}
                        onTouchEnd={(e) => {
                            if (
                                start.current !== null &&
                                e.changedTouches[0].clientY - start.current > 80 &&
                                matchMedia("(max-width:767px)").matches
                            )
                                dismiss();
                            start.current = null;
                        }}
                    >
                        <div>
                            <Dialog.Title>{title}</Dialog.Title>
                            <Dialog.Description>{description}</Dialog.Description>
                        </div>
                        <IconButton label="Close" disabled={pending} onClick={dismiss}>
                            ×
                        </IconButton>
                    </div>
                    <div className="ui-modal-body">{children}</div>
                    <div className="ui-actions">
                        <Button variant="secondary" disabled={pending} onClick={dismiss}>
                            Cancel
                        </Button>
                        {footer}
                    </div>
                    <Confirm
                        open={asking}
                        title="Discard changes?"
                        description="Your unsaved edits will be lost."
                        action="Discard"
                        onCancel={() => setAsking(false)}
                        onConfirm={() => {
                            setAsking(false);
                            onClose();
                        }}
                    />
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
