"use client";
import Link from "next/link";
import { fractionDigits, type Currency } from "../../domain/schema";
import { TextLink } from "../ui/controls";
import { useContext } from "react";
import { Screen, ReturnFocus } from "./Shell";

export function money(amount: number, currency: Currency) {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
        amount / 10 ** fractionDigits[currency],
    );
}

export function Blank({ title, copy }: { title: string; copy: string }) {
    return (
        <div className="shell-panel shell-empty">
            <svg
                width="132"
                height="108"
                viewBox="0 0 132 108"
                aria-hidden="true"
                stroke="currentColor"
                strokeWidth="3"
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
            >
                <g transform="rotate(-9 66 54)">
                    <rect
                        x="28"
                        y="21"
                        width="84"
                        height="72"
                        rx="6"
                        fill="currentColor"
                    />
                    <rect
                        x="23"
                        y="16"
                        width="84"
                        height="72"
                        rx="6"
                        fill="var(--surface)"
                    />
                    <path d="M23 36v-14q0-6 6-6h72q6 0 6 6v14z" fill="var(--brand)" />
                    <path d="M42 9v14M87 9v14M52 54v4m25-4v4m-20 9q8 8 16 0" />
                </g>
                <path d="M115 4v14m-7-7h14M9 64v12m-6-6h12" />
            </svg>
            <h2>{title}</h2>
            <p>{copy}</p>
        </div>
    );
}

export function Unavailable() {
    return (
        <Screen title="Page unavailable">
            <p>This page may have moved or may not be available in this browser.</p>
            <div className="flex flex-wrap gap-6">
                <TextLink href="/app">Go to Calendar</TextLink>
                <TextLink href="/app/subscriptions">All subscriptions</TextLink>
            </div>
        </Screen>
    );
}

export function PlanLink({
    id,
    name,
    detail,
}: {
    id: string;
    name: string;
    detail: string;
}) {
    const restore = useContext(ReturnFocus);
    return (
        <Link
            onNavigate={() => {
                if (restore) restore.current = id;
            }}
            id={"plan-" + id}
            className="shell-row"
            href={"/app/subscriptions/" + id}
        >
            <span className="min-w-0 flex-1">{name}</span>
            <span className="text-sm text-muted">{detail}</span>
            <span aria-hidden="true">→</span>
        </Link>
    );
}
