"use client";
import {
    createContext,
    useContext,
    useEffect,
    useState,
    useRef,
    useCallback,
    type ReactNode,
} from "react";
import { AccountMenu } from "./AccountMenu";
import { exitKey } from "../data/exit";
import { flushSync } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { entry } from "../lib/supabase/paths";
type State = "checking" | "disabled" | "member" | "guest" | "cloud-error" | "unavailable";
type Identity = {
    state: State;
    owner?: string;
    email?: string;
    name?: string;
    photo?: string;
};
const Session = createContext<Identity & { canWrite: (owner: string) => boolean }>({
    state: "checking",
    canWrite: () => false,
});
export const useIdentity = () => useContext(Session);
export const useSessionState = () => useIdentity().state;
export function SessionProvider({ children }: { children: ReactNode }) {
    const [state, set] = useState<Identity>({ state: "checking" });
    const verified = useRef<string | undefined>(undefined);
    const canWrite = useCallback((owner: string) => verified.current === owner, []);
    const path = usePathname();
    const account = path.startsWith("/app");
    useEffect(() => {
        let controller: AbortController | undefined;
        function unavailable() {
            verified.current = undefined;
            set((previous) => ({ ...previous, state: "unavailable" }));
        }
        async function refresh() {
            if (document.hidden) return;
            controller?.abort();
            verified.current = undefined;
            const current = (controller = new AbortController());
            try {
                const response = await fetch("/auth/session", {
                    cache: "no-store",
                    signal: current.signal,
                });
                const result = await response.json();
                if (current.signal.aborted) return;
                if (
                    !response.ok ||
                    result.state === "unavailable" ||
                    result.state === "cloud-error"
                ) {
                    unavailable();
                } else if (
                    result.state === "member" &&
                    typeof result.owner === "string"
                ) {
                    verified.current = result.owner;
                    window.dispatchEvent(new Event("subtotal-verified"));
                    set(result);
                } else if (result.state === "guest" || result.state === "disabled") {
                    set(result);
                } else unavailable();
            } catch {
                if (!current.signal.aborted) unavailable();
            }
        }
        function restore(e: PageTransitionEvent) {
            if (e.persisted) {
                reset();
                document.documentElement.style.visibility = "";
            }
        }
        function reset() {
            controller?.abort();
            verified.current = undefined;
            flushSync(() => set({ state: "checking" }));
            void refresh();
        }
        function hide() {
            if (verified.current || document.querySelector("[data-private-workspace]"))
                document.documentElement.style.visibility = "hidden";
        }
        function storage(e: StorageEvent) {
            if (e.key === exitKey) reset();
        }
        let channel: BroadcastChannel | undefined;
        try {
            channel = new BroadcastChannel(exitKey);
            channel.onmessage = reset;
        } catch {
            /* Storage fallback */
        }
        window.addEventListener("storage", storage);
        window.addEventListener(exitKey, reset);
        window.addEventListener("pagehide", hide);
        function disconnect() {
            controller?.abort();
            unavailable();
        }
        void refresh();
        window.addEventListener("subtotal-session", refresh);
        window.addEventListener("pageshow", restore);
        document.addEventListener("visibilitychange", refresh);
        window.addEventListener("online", refresh);
        window.addEventListener("offline", disconnect);
        return () => {
            controller?.abort();
            channel?.close();
            window.removeEventListener("storage", storage);
            window.removeEventListener(exitKey, reset);
            window.removeEventListener("pagehide", hide);
            window.removeEventListener("subtotal-session", refresh);
            window.removeEventListener("pageshow", restore);
            document.removeEventListener("visibilitychange", refresh);
            window.removeEventListener("online", refresh);
            window.removeEventListener("offline", disconnect);
            verified.current = undefined;
        };
    }, [account]);
    return <Session.Provider value={{ ...state, canWrite }}>{children}</Session.Provider>;
}

export function AccountLink({ className }: { className?: string }) {
    const { owner, name, email, photo } = useIdentity();
    const path = usePathname();
    if (owner)
        return (
            <AccountMenu
                name={name}
                email={email}
                photo={photo}
                key={owner}
                owner={owner}
                className={className}
            />
        );
    return (
        <Link
            className={["sign-in-button", className].filter(Boolean).join(" ")}
            href={entry(path)}
            onClick={(e) => {
                if (new URLSearchParams(location.search).get("sample") === "1") {
                    e.preventDefault();
                    location.assign(entry("/app", true));
                }
            }}
        >
            Sign in
        </Link>
    );
}

export function AccountNotice() {
    const { state, owner } = useIdentity();
    if (state === "member")
        return (
            <p className="shell-width pt-4 text-sm" role="status">
                Signed in · Account sync enabled.
            </p>
        );
    if (state === "cloud-error" || state === "unavailable")
        return (
            <p className="shell-width pt-4 text-sm" role="alert">
                {owner
                    ? "Could not verify your session. Your drafts are kept. Cloud saves are paused. Offline subscription edits stay on this device until you verify the same account."
                    : "Couldn’t load your account. Your local list is separate."}{" "}
                <button
                    className="cursor-pointer font-bold underline"
                    onClick={() => window.dispatchEvent(new Event("online"))}
                >
                    Retry
                </button>
            </p>
        );
    return null;
}
