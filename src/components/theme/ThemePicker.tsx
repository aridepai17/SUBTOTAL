"use client";

import { useSyncExternalStore } from "react";
import { choices, preference, storageKey, type Theme } from "./preference";

const changeEvent = "subtotal:theme";
function currentTheme() {
    return preference(document.documentElement.dataset.theme ?? null);
}
function apply(theme: Theme) {
    document.documentElement.dataset.theme = theme;
    window.dispatchEvent(new Event(changeEvent));
}
function subscribe(notify: () => void) {
    function onStorage(event: StorageEvent) {
        if (
            (event.key === storageKey || event.key === null) &&
            event.storageArea === window.localStorage
        )
            apply(preference(event.newValue));
    }
    window.addEventListener(changeEvent, notify);
    window.addEventListener("storage", onStorage);
    document.documentElement.dataset.theme ??= "system";
    return () => {
        window.removeEventListener(changeEvent, notify);
        window.removeEventListener("storage", onStorage);
    };
}

const icons = {
    system: (
        <>
            <rect x="2" y="3" width="20" height="14" rx="2" />
            <path d="M12 17v4M8 21h8" />
        </>
    ),
    light: (
        <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
    ),
    dark: <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />,
};

export default function ThemePicker({ showLabel = false }: { showLabel?: boolean }) {
    const theme = useSyncExternalStore(subscribe, currentTheme, (): Theme => "system");
    const next = choices[(choices.indexOf(theme) + 1) % choices.length];
    const label = `Theme: ${theme}. Switch to ${next}`;
    return (
        <button
            type="button"
            className="theme-picker"
            aria-label={label}
            title={label}
            onClick={() => {
                apply(next);
                try {
                    localStorage.setItem(storageKey, next);
                } catch {
                    /* Storage is optional for this page. */
                }
            }}
        >
            <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {icons[theme]}
            </svg>
            {showLabel && <span>{theme}</span>}
        </button>
    );
}
