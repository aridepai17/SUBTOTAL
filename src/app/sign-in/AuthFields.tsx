"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { emailAddress } from "../../lib/supabase/paths";
import { GoogleMark } from "./GoogleMark";

export type AuthProps = {
    signup: boolean;
    next: string;
    sample: boolean;
    failed: boolean;
};
type Actions = {
    ready: boolean;
    unavailable?: boolean;
    asyncSend: (email: string, resend: boolean) => Promise<void>;
    asyncVerify: (code: string) => Promise<void>;
    asyncGoogle: () => Promise<void>;
};

export function AuthFields({
    signup,
    next,
    sample,
    failed,
    ready,
    unavailable,
    asyncSend,
    asyncVerify,
    asyncGoogle,
}: AuthProps & Actions) {
    const [email, change] = useState("");
    const [code, enter] = useState("");
    const [sent, setSent] = useState(false);
    const [seconds, count] = useState(0);
    const [pending, setPending] = useState("");
    const [error, say] = useState(
        failed ? "Google verification didn’t finish. Try again or use email." : "",
    );
    const input = useRef<HTMLInputElement>(null);
    const busy = useRef(false);
    const waiting = seconds > 0;
    const disabled = !ready || !!pending;
    const other =
        (signup ? "/sign-in" : "/sign-up") +
        "?next=" +
        encodeURIComponent(next) +
        (sample ? "&sample=1" : "");
    useEffect(() => {
        if (!waiting) return;
        const timer = setInterval(() => count((n) => Math.max(0, n - 1)), 1000);
        return () => clearInterval(timer);
    }, [waiting]);
    useEffect(() => {
        function restore(event: PageTransitionEvent) {
            if (event.persisted) {
                busy.current = false;
                setPending("");
            }
        }
        window.addEventListener("pageshow", restore);
        return () => window.removeEventListener("pageshow", restore);
    }, []);
    function focus() {
        requestAnimationFrame(() => input.current?.focus());
    }
    async function submit(action: "google" | "send" | "verify") {
        if (!ready || busy.current || (action === "send" && waiting)) return;
        if (action === "send" && !emailAddress.safeParse(email).success) {
            say("Enter a valid email address.");
            focus();
            return;
        }
        if (action === "verify" && !/^\d{6}$/.test(code)) {
            say("Enter the six-digit code from your email.");
            focus();
            return;
        }
        busy.current = true;
        setPending(action);
        say("");
        let leaving = false;
        try {
            if (action === "google") {
                await asyncGoogle();
                leaving = true;
            } else if (action === "send") {
                await asyncSend(email.trim(), sent);
                setSent(true);
                enter("");
                count(60);
                focus();
            } else {
                await asyncVerify(code);
                leaving = true;
            }
        } catch (reason) {
            const issue = reason instanceof Error ? reason.message : "";
            if (issue === "additional")
                say(
                    "Another verification step is required. Try Google or contact support.",
                );
            else if (issue === "too_many_requests") {
                count(60);
                say("Too many attempts. Wait a minute and try again.");
            } else if (action === "google")
                say("Google sign-in didn’t finish. Try again or use email.");
            else if (action === "verify") {
                say(
                    "We couldn’t verify that code. Check the latest email or request a new code.",
                );
                focus();
            } else
                say(
                    "Couldn’t send a code. Check your email address and connection, or try " +
                        (signup ? "signing in." : "creating an account."),
                );
        } finally {
            if (!leaving) {
                busy.current = false;
                setPending("");
            }
        }
    }
    return (
        <div className="sign-fields clerk-fields">
            <div>
                <h1>
                    {sent ? "Check your email" : signup ? "Create account" : "Sign in"}
                </h1>
                <p>
                    {sent ? (
                        <>
                            Enter the six-digit code sent to{" "}
                            <strong>{email.trim()}</strong>.
                        </>
                    ) : signup ? (
                        "Keep your subscriptions in sync across devices."
                    ) : (
                        "Pick up where you left off."
                    )}
                </p>
            </div>
            {sample && <p>Demo subscriptions stay out of your account.</p>}
            {unavailable && (
                <p role="alert">
                    Couldn’t verify your account.{" "}
                    <button className="sign-link" onClick={() => location.reload()}>
                        Retry
                    </button>
                </p>
            )}
            {!sent && (
                <>
                    <button
                        className="google"
                        disabled={disabled}
                        onClick={() => submit("google")}
                    >
                        <GoogleMark />
                        {pending === "google" ? "Connecting…" : "Continue with Google"}
                    </button>
                    <div className="sign-divider">or</div>
                </>
            )}
            <form
                noValidate
                onSubmit={(e) => {
                    e.preventDefault();
                    void submit(sent ? "verify" : "send");
                }}
            >
                <label htmlFor="credential">
                    {sent ? "Verification code" : "Email address"}
                </label>
                <input
                    key={sent ? "code" : "email"}
                    id="credential"
                    ref={input}
                    type={sent ? "text" : "email"}
                    autoComplete={sent ? "one-time-code" : "email"}
                    inputMode={sent ? "numeric" : "email"}
                    maxLength={sent ? 6 : 254}
                    className={sent ? "sign-code" : undefined}
                    placeholder={sent ? "000000" : "you@example.com"}
                    value={sent ? code : email}
                    readOnly={!!pending}
                    aria-invalid={!!error}
                    aria-describedby={error ? "auth-error" : undefined}
                    onChange={(e) => {
                        if (sent) enter(e.target.value.replace(/\D/g, ""));
                        else change(e.target.value);
                        say("");
                    }}
                />
                {error && (
                    <p id="auth-error" role="alert">
                        {error}
                    </p>
                )}
                <div id="clerk-captcha" />
                <button className="sign-action" disabled={disabled || (!sent && waiting)}>
                    {pending === "verify"
                        ? "Verifying…"
                        : pending === "send"
                          ? "Sending…"
                          : sent
                            ? "Verify code"
                            : waiting
                              ? "Try again in " + seconds + "s"
                              : "Continue with email"}
                </button>
            </form>
            {sent ? (
                <div className="sign-options">
                    <button
                        className="sign-link"
                        disabled={disabled}
                        onClick={() => {
                            setSent(false);
                            enter("");
                            say("");
                            count(0);
                            focus();
                        }}
                    >
                        Change email
                    </button>
                    <button
                        className="sign-link"
                        disabled={disabled || waiting}
                        onClick={() => submit("send")}
                    >
                        {waiting ? "Resend in " + seconds + "s" : "Resend code"}
                    </button>
                </div>
            ) : (
                <p className="sign-switch">
                    {signup ? "Already have an account?" : "New to Subtotal?"}{" "}
                    <Link
                        className={signup ? "sign-in-button" : "sign-link"}
                        href={other}
                    >
                        {signup ? "Sign in" : "Sign up"}
                    </Link>
                </p>
            )}
            <Link className="sign-link" href="/app">
                Continue as guest
            </Link>
            <small>
                Guest subscriptions stay in this browser. Clearing site data removes them.
            </small>
        </div>
    );
}
