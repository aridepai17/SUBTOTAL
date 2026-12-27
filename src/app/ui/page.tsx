"use client";
import { useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import ThemePicker from "../../components/theme/ThemePicker";
import ReceiptMark from "../../components/ReceiptMark";
import {
    Button,
    DateField,
    Field,
    MoneyInput,
    Select,
    Segments,
    Switch,
    TextLink,
} from "../../components/ui/controls";
import { ResponsiveDialog, Menu, useDialogHistory } from "../../components/ui/overlays";
import {
    Banner,
    EmptyState,
    ErrorPanel,
    Skeleton,
    Toast,
} from "../../components/ui/feedback";

const editorKey = "preview-editor";
const initial = {
    name: "Spotify",
    amount: "11.99",
    date: "2026-12-28",
    cycle: "Monthly",
    category: "Entertainment",
    trial: false,
};
type Draft = typeof initial;

function Editor({
    value,
    close,
    save,
}: {
    value: Draft;
    close: () => void;
    save: (value: Draft) => void;
}) {
    const [draft, set] = useState(value);
    const [pending, setPending] = useState(false);
    const [errors, showErrors] = useState(false);
    const invalidName = !draft.name.trim();
    const invalidAmount =
        !/^\d+(\.\d{1,2})?$/.test(draft.amount) || Number(draft.amount) <= 0;
    async function submit(e: FormEvent) {
        e.preventDefault();
        if (pending) return;
        if (invalidName || invalidAmount || !draft.date) {
            flushSync(() => showErrors(true));
            const first = e.currentTarget.querySelector<HTMLElement>(
                '[aria-invalid="true"]',
            );
            first?.focus();
            first?.scrollIntoView({ block: "center" });
            return;
        }
        setPending(true);
        // Simulate latency only in this isolated controls preview.
        await new Promise((resolve) => setTimeout(resolve, 650));
        save({ ...draft, name: draft.name.trim() });
    }
    return (
        <ResponsiveDialog
            historyKey={editorKey}
            open
            title="Edit example"
            description="Changes last until you reload this preview."
            dirty={JSON.stringify(draft) !== JSON.stringify(value)}
            pending={pending}
            onClose={close}
            footer={
                <Button type="submit" form="editor" busy={pending}>
                    Save changes
                </Button>
            }
        >
            <form id="editor" onSubmit={submit} noValidate>
                <fieldset disabled={pending} className="grid min-w-0 gap-4">
                    <Field
                        label="Service"
                        value={draft.name}
                        onChange={(e) => set({ ...draft, name: e.target.value })}
                        error={
                            errors && invalidName ? "Enter a service name." : undefined
                        }
                    />
                    <MoneyInput
                        label="Amount (USD)"
                        value={draft.amount}
                        onChange={(e) => set({ ...draft, amount: e.target.value })}
                        error={
                            errors && invalidAmount
                                ? "Enter a positive price with up to two decimals."
                                : undefined
                        }
                    />
                    <Segments
                        label="Billing cycle"
                        options={["Weekly", "Monthly", "Quarterly", "Yearly"]}
                        value={draft.cycle}
                        onChange={(cycle) => set({ ...draft, cycle })}
                    />
                    <DateField
                        label={draft.trial ? "Trial ends" : "Next charge"}
                        value={draft.date}
                        onChange={(e) => set({ ...draft, date: e.target.value })}
                        error={errors && !draft.date ? "Choose a date." : undefined}
                    />
                    <Select
                        label="Category"
                        value={draft.category}
                        onChange={(e) => set({ ...draft, category: e.target.value })}
                    >
                        <option>Entertainment</option>
                        <option>Work</option>
                        <option>Other</option>
                    </Select>
                    <Switch
                        label="Free trial"
                        checked={draft.trial}
                        onChange={(e) => set({ ...draft, trial: e.target.checked })}
                    />
                </fieldset>
            </form>
        </ResponsiveDialog>
    );
}

export default function Preview() {
    const [value, set] = useState(initial);
    const [previous, remember] = useState<Draft | null>(null);
    const [editing, edit] = useDialogHistory(editorKey);
    const [state, change] = useState("Ready");
    return (
        <main className="min-h-dvh bg-canvas text-foreground">
            <header className="border-b-2">
                <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
                    <TextLink href="/">
                        <ReceiptMark />
                        Subtotal
                    </TextLink>
                    <ThemePicker />
                </div>
            </header>
            <div className="mx-auto grid max-w-4xl gap-6 px-5 pt-12 pb-36">
                <div>
                    <p className="text-sm font-bold uppercase tracking-widest text-muted">
                        Component preview
                    </p>
                    <h1 className="text-4xl font-black tracking-tight sm:text-6xl">
                        Controls & overlays
                    </h1>
                </div>
                <Banner>Sample data only. Reload to reset.</Banner>
                <section className="rounded border-2 p-5">
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                        <h2 className="text-xl font-bold">Subscription</h2>
                        <Menu
                            label="Preview state"
                            items={["Ready", "Loading", "Empty", "Error"].map(
                                (label) => ({ label, action: () => change(label) }),
                            )}
                        />
                    </div>
                    {state === "Loading" ? (
                        <Skeleton />
                    ) : state === "Empty" ? (
                        <EmptyState title="Nothing here yet">
                            <Button onClick={() => change("Ready")}>Show example</Button>
                        </EmptyState>
                    ) : state === "Error" ? (
                        <ErrorPanel
                            message="Couldn’t load this example."
                            retry={() => change("Ready")}
                        />
                    ) : (
                        <div className="flex flex-wrap items-center justify-between gap-6 border-t-2 pt-6">
                            <div className="min-w-0 wrap-anywhere">
                                <h3 className="text-2xl font-bold">{value.name}</h3>
                                <p>
                                    {value.category} ·{" "}
                                    {value.trial ? "Trial ends" : "Next charge"}{" "}
                                    {value.date}
                                </p>
                                <p className="font-bold tabular-nums">
                                    ${value.amount} · {value.cycle}
                                </p>
                            </div>
                            <Button onClick={() => edit(true)}>Edit example</Button>
                        </div>
                    )}
                </section>
                {editing && (
                    <Editor
                        value={value}
                        close={() => edit(false)}
                        save={(draft) => {
                            remember(value);
                            set(draft);
                            edit(false);
                        }}
                    />
                )}
                {previous && !editing && (
                    <Toast
                        message="Example saved"
                        dismiss={() => remember(null)}
                        undo={() => {
                            set(previous);
                            remember(null);
                        }}
                    />
                )}
            </div>
        </main>
    );
}
