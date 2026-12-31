"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { createDemo } from "../../data/demo";
import { demo } from "../../fixtures/samples";
import { InsightsPanel } from "../../components/charts/Insights";
import { Preview } from "../../components/landing/Preview";
import { AddDialog } from "../../components/calendar/AddDialog";
import { PlanForm } from "../../components/plans/PlanForm";
import ThemePicker from "../../components/theme/ThemePicker";
import { money } from "../../components/shell/Views";
export default function Sandbox() {
    const [session] = useState(() => createDemo(demo.workspace));
    const [w, set] = useState(() => session.readSnapshot());
    const [insights, show] = useState(false);
    const [id, edit] = useState("");
    const opener = useRef<HTMLButtonElement>(null);
    const selected = w.plans.find((p) => p.id === id);
    return (
        <main className="public sandbox">
            <div className="wrap">
                <div className="actions">
                    <h1>Subtotal demo</h1>
                    <ThemePicker />
                    <Link className="sign-in-button" href="/sign-in?sample=1">
                        Sign in
                    </Link>
                    <button
                        className="primary"
                        onClick={() => {
                            if (
                                w.revision === 1 ||
                                window.confirm(
                                    "Discard your demo edits and open your personal list?",
                                )
                            )
                                window.location.assign("/app");
                        }}
                    >
                        Start my own list →
                    </button>
                </div>
                <p role="status">
                    Sample data · Changes stay in this demo until you leave or reload.
                    Your personal list is separate.
                </p>
                <div className="switcher">
                    <button onClick={() => show(false)} aria-pressed={!insights}>
                        Calendar
                    </button>
                    <button onClick={() => show(true)} aria-pressed={insights}>
                        Insights
                    </button>
                </div>
                {insights ? (
                    <InsightsPanel workspace={w} today={demo.today} />
                ) : (
                    <Preview workspace={w} />
                )}
                <h2>Try changing a price</h2>
                <AddDialog
                    open={!!selected}
                    onOpenChange={(open) => {
                        if (!open) edit("");
                    }}
                >
                    {w.plans.map((p) => (
                        <button
                            key={p.id}
                            className="charge"
                            aria-haspopup="dialog"
                            onClick={(event) => {
                                opener.current = event.currentTarget;
                                edit(p.id);
                            }}
                        >
                            {p.name}
                            <strong>
                                {money(p.prices.at(-1)!.amountMinor, w.currency)}
                            </strong>{" "}
                            Edit
                        </button>
                    ))}
                    {selected && (
                        <Dialog.Portal>
                            <Dialog.Overlay className="ui-shade" />
                            <Dialog.Content
                                className="ui-modal ui-editor cal-detail"
                                onCloseAutoFocus={(event) => {
                                    event.preventDefault();
                                    opener.current?.focus();
                                }}
                            >
                                <Dialog.Title>Edit {selected.name}</Dialog.Title>
                                <Dialog.Description>
                                    Only this example will change.
                                </Dialog.Description>
                                <PlanForm
                                    workspace={w}
                                    today={demo.today}
                                    date={demo.today}
                                    old={selected}
                                    saveDemo={(command) => {
                                        const next = session.applyCommand(command);
                                        set(next);
                                        return next;
                                    }}
                                    done={() => edit("")}
                                />
                                <Dialog.Close>Close</Dialog.Close>
                            </Dialog.Content>
                        </Dialog.Portal>
                    )}
                </AddDialog>
            </div>
        </main>
    );
}
