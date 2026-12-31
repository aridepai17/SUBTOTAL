"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { screen, type BrowserEvent, type Screen } from "../lib/observability/events";

function report(kind: BrowserEvent, area: Screen) {
    if (
        navigator.doNotTrack === "1" ||
        (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
    )
        return;
    try {
        void fetch("/api/events", {
            method: "POST",
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind, area }),
        }).catch(() => {});
    } catch {
        /* Telemetry is best effort. */
    }
}
export function Telemetry() {
    const path = usePathname();
    const last = useRef<Screen | null>(null);
    useEffect(() => {
        const area = screen(path);
        if (
            process.env.NEXT_PUBLIC_SUBTOTAL_ANALYTICS === "true" &&
            area !== "other" &&
            last.current !== area
        )
            report("view", area);
        last.current = area;
    }, [path]);
    useEffect(() => {
        if (process.env.NEXT_PUBLIC_SUBTOTAL_TELEMETRY !== "true") return;
        const seen = new Set<string>();
        function once(kind: "browser_error" | "unhandled_rejection") {
            const area = screen(location.pathname);
            if (seen.has(kind + area)) return;
            seen.add(kind + area);
            report(kind, area);
        }
        const error = () => once("browser_error");
        const rejection = () => once("unhandled_rejection");
        window.addEventListener("error", error);
        window.addEventListener("unhandledrejection", rejection);
        return () => {
            window.removeEventListener("error", error);
            window.removeEventListener("unhandledrejection", rejection);
        };
    }, []);
    return null;
}
