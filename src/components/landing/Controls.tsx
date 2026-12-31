"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
export function Entry() {
    const [returning, set] = useState(false);
    useEffect(() => {
        if (typeof indexedDB !== "undefined" && indexedDB.databases)
            indexedDB
                .databases()
                .then((dbs) => set(dbs.some((d) => d.name === "subtotal-guest")))
                .catch(() => {});
    }, []);
    return (
        <Link prefetch={false} className="primary" href="/app">
            {returning ? "Open the app" : "My calendar"} →
        </Link>
    );
}
export function Jump({ id, children }: { id: string; children: string }) {
    return (
        <a
            href={"#" + id}
            onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                const el = document.getElementById(id);
                if (!el) return;
                if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
                el.focus({ preventScroll: true });
                el.scrollIntoView({
                    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                        ? "instant"
                        : "smooth",
                });
            }}
        >
            {children}
        </a>
    );
}
const questions = [
    ["What does it cost?", "Subtotal is free to use. You can start as a guest."],
    [
        "How do I add a subscription?",
        "Choose Add or pick a calendar date. Search for a service or create your own, then enter the price and billing schedule.",
    ],
    [
        "Do I need to sign in?",
        "No. Your guest list works in this browser. Sign in to sync across devices.",
    ],
    [
        "Where is my list stored?",
        "Guest plans live in this browser on this device. Clearing site data removes them.",
    ],
    [
        "Which billing cycles work?",
        "Weekly, monthly, quarterly and yearly. A renewal on the 31st uses the last day of shorter months.",
    ],
    [
        "Will I get reminders?",
        "Use Add to calendar and import the file for alerts from your calendar app. Signed in? Open Settings to save email reminder preferences and check whether delivery is paused. Cancel trials with the provider.",
    ],
    [
        "What happens when prices change?",
        "Edit a plan and choose the date the new rate takes effect. Earlier charges keep their original price.",
    ],
];
export function Questions() {
    const [open, set] = useState<number[]>([]);
    useEffect(() => {
        if (matchMedia("(min-width: 1024px)").matches) set([0]);
    }, []);
    return (
        <div>
            {questions.map(([q, a], i) => (
                <div className="question" key={q}>
                    <button
                        aria-controls={"answer-" + i}
                        aria-expanded={open.includes(i)}
                        onClick={() =>
                            set(
                                open.includes(i)
                                    ? open.filter((n) => n !== i)
                                    : [...open, i],
                            )
                        }
                    >
                        {q}
                        <span aria-hidden="true">+</span>
                    </button>
                    <div id={"answer-" + i} aria-hidden={!open.includes(i)}>
                        <p>{a}</p>
                    </div>
                </div>
            ))}
        </div>
    );
}
