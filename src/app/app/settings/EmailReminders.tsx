import { useEffect, useState } from "react";
import {
    emailReminder,
    leads,
    type EmailReminder,
} from "../../../domain/email-reminders";
import { leadText } from "../../../domain/preferences";
import { Button } from "../../../components/ui/controls";
import { useIdentity } from "../../../components/Account";

export function EmailReminders({ owner, zone }: { owner: string; zone: string }) {
    const { state } = useIdentity();
    const [saved, setSaved] = useState<EmailReminder>();
    const [draft, setDraft] = useState<EmailReminder>();
    const [message, say] = useState("");
    const [loading, load] = useState(true);
    const [reload, refresh] = useState(0);
    const [paused, setPaused] = useState(false);
    const [saving, save] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        async function read() {
            try {
                const response = await fetch("/api/reminders", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ owner }),
                    signal: AbortSignal.any([
                        controller.signal,
                        AbortSignal.timeout(15000),
                    ]),
                });
                if (!response.ok) throw Error();
                const value = emailReminder.parse(await response.json());
                if (controller.signal.aborted) return;
                setPaused(response.headers.get("X-Reminder-Delivery") === "paused");
                setSaved(value);
                setDraft(value);
                say("");
            } catch {
                if (!controller.signal.aborted) say("Could not load email preferences.");
            } finally {
                if (!controller.signal.aborted) load(false);
            }
        }
        void read();
        return () => controller.abort();
    }, [owner, reload]);
    async function submit() {
        if (!draft || saving || state !== "member") return;
        save(true);
        say("");
        try {
            const response = await fetch("/api/reminders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ owner, change: draft }),
                signal: AbortSignal.timeout(15000),
            });
            if (!response.ok) {
                say(
                    response.status === 409
                        ? "Another tab changed this preference. Reload before editing."
                        : response.status === 429
                          ? "Too many requests. Wait a minute and reload."
                          : "Save unconfirmed. Reload to check your preference.",
                );
                setSaved(undefined);
                return;
            }
            const value = emailReminder.parse(await response.json());
            setSaved(value);
            setDraft(value);
            say("Email preference saved.");
        } catch {
            setSaved(undefined);
            say("Save unconfirmed. Reload to check your preference.");
        } finally {
            save(false);
        }
    }
    const disabled = state !== "member" || saving || !saved;
    return (
        <section className="shell-panel" aria-label="Email reminders">
            <h2>Email reminders</h2>
            <p>
                Get renewal and trial reminders at your verified account email. You can
                unsubscribe from any reminder.
            </p>
            {paused && (
                <p>Email delivery is paused. You can still save your preference.</p>
            )}
            {loading ? (
                <p>Loading email preferences…</p>
            ) : (
                draft && (
                    <>
                        <label className="flex min-h-11 items-center gap-3">
                            <input
                                className="size-5 accent-action"
                                type="checkbox"
                                disabled={disabled}
                                checked={draft.enabled}
                                onChange={(e) => {
                                    say("");
                                    setDraft({ ...draft, enabled: e.target.checked });
                                }}
                            />
                            Email me before renewals and trial conversions
                        </label>
                        {draft.enabled && (
                            <>
                                <label>
                                    Email notice period
                                    <select
                                        disabled={disabled}
                                        value={draft.lead}
                                        onChange={(e) => {
                                            say("");
                                            setDraft({
                                                ...draft,
                                                lead: emailReminder.shape.lead.parse(
                                                    Number(e.target.value),
                                                ),
                                            });
                                        }}
                                    >
                                        {leads.map((n) => (
                                            <option key={n} value={n}>
                                                {leadText(n)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <p>
                                    Scheduled for 9 AM ({zone}). Calendar exports use
                                    their own lead time.
                                </p>
                            </>
                        )}
                        <Button
                            busy={saving}
                            disabled={
                                disabled ||
                                (draft.enabled === saved?.enabled &&
                                    draft.lead === saved?.lead)
                            }
                            onClick={submit}
                        >
                            Save email preference
                        </Button>
                    </>
                )
            )}
            {message && <p role="status">{message}</p>}
            {!saved && !loading && (
                <Button
                    variant="secondary"
                    disabled={state !== "member"}
                    onClick={() => {
                        load(true);
                        refresh((v) => v + 1);
                    }}
                >
                    Reload email preferences
                </Button>
            )}
        </section>
    );
}
