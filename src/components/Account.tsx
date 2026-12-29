"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { entry } from "../lib/supabase/paths";
type State = "checking" | "disabled" | "member" | "guest" | "cloud-error" | "unavailable";
const Session = createContext<{ state: State; owner?: string; email?: string }>({
    state: "checking",
});
export const useIdentity = () => useContext(Session);
export const useSessionState = () => useIdentity().state;
export function SessionProvider({ children }: { children: ReactNode }) {
    const [state, set] = useState<ReturnType<typeof useIdentity>>({ state: "checking" });
    const path = usePathname();
    const account = path.startsWith("/app");
    useEffect(() => {
        let controller: AbortController | undefined;
        async function refresh() {
            if (document.hidden) return;
            controller?.abort();
            const current = (controller = new AbortController());
            try {
                const response = await fetch("/auth/session", {
                    cache: "no-store",
                    signal: current.signal,
                });
                const result = await response.json();
                if (!current.signal.aborted)
                    set(result.state ? result : { state: "unavailable" });
            } catch {
                if (!current.signal.aborted) set({ state: "unavailable" });
            }
        }
        function restore(e: PageTransitionEvent) {
            if (e.persisted) void refresh();
        }
        void refresh();
        window.addEventListener("pageshow", restore);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            controller?.abort();
            window.removeEventListener("pageshow", restore);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, [account]);
    return <Session.Provider value={state}>{children}</Session.Provider>;
}

export function AccountLink({ className }: { className?: string }) {
    const state = useSessionState();
    const path = usePathname();
    const signed = state === "member" || state === "cloud-error";
    return (
        <Link
            className={className}
            href={entry(path)}
            onClick={(e) => {
                if (new URLSearchParams(location.search).get("sample") === "1") {
                    e.preventDefault();
                    location.assign(entry("/app", true));
                }
            }}
        >
            {signed ? "Account" : "Sign in"}
        </Link>
    );
}

export function AccountNotice() {
    const state = useSessionState();
    if (state === "member")
        return (
            <p className="shell-width pt-4 text-sm" role="status">
                Signed in · Account sync enabled.
            </p>
        );
    if (state === "cloud-error" || state === "unavailable")
        return (
            <p className="shell-width pt-4 text-sm" role="alert">
                Couldn’t load your account. Your local list is separate.{" "}
                <button
                    className="cursor-pointer font-bold underline"
                    onClick={() => location.reload()}
                >
                    Retry
                </button>
            </p>
        );
    return null;
}
