"use client";
import { useState, useEffect, useRef } from "react";
import { GoogleMark } from "./GoogleMark";
import Link from "next/link";
import { emailAddress } from "../../lib/supabase/paths";
import { leave } from "../../data/exit";
import { useIdentity } from "../../components/Account";

function message(reason: string) {
    switch (reason) {
        case "cancelled":
            return "Google sign-in was cancelled. Try again or continue as a guest.";
        case "expired":
            return "This link is invalid, expired or already used. Request a new link in this browser.";
        case "retry":
            return "Verification failed. Try signing in again.";
        default:
            return "";
    }
}
export function SignInForm({
    next,
    reason,
    sample,
}: {
    next: string;
    reason: string;
    sample: boolean;
}) {
    const { state, owner } = useIdentity();
    const input = useRef<HTMLInputElement>(null);
    const busy = useRef(false);
    const [email, setEmail] = useState("");
    const [invalid, flag] = useState(false);
    const [sent, show] = useState(false);
    const [error, say] = useState(message(reason));
    const [seconds, count] = useState(0);
    const [pending, set] = useState("");
    const waiting = seconds > 0;
    useEffect(() => {
        if (!waiting) return;
        const timer = setInterval(() => count((n) => Math.max(0, n - 1)), 1000);
        return () => clearInterval(timer);
    }, [waiting]);
    useEffect(() => {
        function restore(event: PageTransitionEvent) {
            if (!event.persisted) return;
            // A page restored from BFCache retains the pre-navigation form state.
            busy.current = false;
            set("");
        }
        window.addEventListener("pageshow", restore);
        return () => window.removeEventListener("pageshow", restore);
    }, []);
    async function start(provider: "google" | "email" | "logout") {
        if (busy.current || (provider === "email" && waiting)) return;
        const parsed = emailAddress.safeParse(email);
        if (provider === "email" && !parsed.success) {
            flag(true);
            input.current?.focus();
            return;
        }
        busy.current = true;
        set(provider);
        say("");
        flag(false);
        let leaving = false;
        try {
            if (provider === "logout") {
                const result = owner && (await leave(owner));
                leaving = result === "done";
                if (!leaving)
                    say(
                        result === "pending-edits"
                            ? "Sync or resolve your pending edits in the app before signing out."
                            : "Couldn’t sign out. Please retry.",
                    );
                return;
            }
            const response = await fetch("/auth/start", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    provider,
                    next,
                    email: provider === "email" ? parsed.data : undefined,
                }),
            });
            const data = await response.json();
            if (response.status === 429) {
                count(data.seconds);
                say("Too many requests. Wait before sending another link.");
                return;
            }
            if (!response.ok) throw new Error();
            if (provider === "email") {
                setEmail(email.trim());
                show(true);
                count(data.seconds);
            } else {
                location.assign(data.url);
                leaving = true;
            }
        } catch {
            say(
                provider === "logout"
                    ? "Couldn’t sign out. Please retry."
                    : "Couldn’t start sign-in. Check your connection and try again.",
            );
        } finally {
            if (!leaving) {
                busy.current = false;
                set("");
            }
        }
    }
    const signed = state === "member" || state === "cloud-error";
    const disabled = state === "checking" || state === "disabled" || !!pending;
    return (
        <div className="sign-fields">
            <h1>{signed ? "Your account" : sent ? "Check your email" : "Sign in"}</h1>
            {sample && <p>Demo subscriptions stay out of your account.</p>}
            {error && <p role="alert">{error}</p>}
            {signed ? (
                <>
                    <p>
                        Signed in on this device. Review your browser list in Settings
                        before adding it to your account.
                    </p>
                    <Link className="sign-action" href={next}>
                        Back to your list
                    </Link>
                    <button disabled={!!pending} onClick={() => start("logout")}>
                        Sign out
                    </button>
                </>
            ) : (
                <>
                    <p>
                        {sent ? (
                            <>
                                We sent a link to <strong>{email}</strong>. Open the
                                latest link in this browser.
                            </>
                        ) : (
                            "An account is optional. You can use Subtotal for free as a guest."
                        )}
                    </p>
                    {state === "disabled" && (
                        <p role="status">
                            Account sign-in isn’t configured here. Guest access is
                            available.
                        </p>
                    )}
                    {state === "unavailable" && (
                        <p role="alert">
                            Couldn’t verify your session.{" "}
                            <button
                                className="sign-link"
                                onClick={() => location.reload()}
                            >
                                Retry
                            </button>
                        </p>
                    )}
                    {!sent && (
                        <>
                            <button
                                className="google"
                                disabled={disabled}
                                onClick={() => start("google")}
                            >
                                <GoogleMark />
                                {pending === "google"
                                    ? "Connecting…"
                                    : "Continue with Google"}
                            </button>
                            <div className="sign-divider">or</div>
                        </>
                    )}
                    <form
                        noValidate
                        onSubmit={(e) => {
                            e.preventDefault();
                            void start("email");
                        }}
                    >
                        {!sent && (
                            <>
                                <label htmlFor="email">Email address</label>
                                <input
                                    ref={input}
                                    type="email"
                                    id="email"
                                    autoComplete="email"
                                    placeholder="you@example.com"
                                    value={email}
                                    readOnly={!!pending}
                                    aria-invalid={invalid}
                                    aria-describedby={invalid ? "email-error" : undefined}
                                    onChange={(e) => {
                                        setEmail(e.target.value);
                                        flag(false);
                                        say("");
                                    }}
                                />
                                {invalid && (
                                    <p role="alert" id="email-error">
                                        Enter a valid email address.
                                    </p>
                                )}
                            </>
                        )}
                        <button className="sign-action" disabled={disabled || waiting}>
                            {waiting
                                ? "Resend in " + seconds + "s"
                                : pending === "email"
                                  ? "Sending…"
                                  : sent
                                    ? "Resend link"
                                    : "Send sign-in link"}
                        </button>
                    </form>
                    {sent && (
                        <button
                            className="sign-link"
                            disabled={!!pending}
                            onClick={() => {
                                show(false);
                                say("");
                                requestAnimationFrame(() => input.current?.select());
                            }}
                        >
                            Change email
                        </button>
                    )}
                    <Link href="/app" className="sign-link">
                        Continue as guest
                    </Link>
                    <small>
                        Guest subscriptions are saved only in this browser. Clearing site
                        data removes them.
                    </small>
                </>
            )}
        </div>
    );
}
