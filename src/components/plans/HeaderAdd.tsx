"use client";
import { useState, useEffect } from "react";
import { todayIn } from "../../domain/billing-clock";
import { useRepository } from "../../components/shell/Workspace";
import type { Workspace } from "../../domain/schema";
import { PlanForm } from "./PlanForm";
import "../calendar/calendar.css";
export function HeaderAdd({ done }: { done: () => void }) {
    const { readSnapshot } = useRepository();
    const [w, setW] = useState<Workspace>();
    const [error, setError] = useState("");
    const sample = new URLSearchParams(location.search).get("sample") === "1";
    useEffect(() => {
        if (sample) return;
        readSnapshot().then(setW, () => setError("Workspace unavailable."));
    }, [sample, readSnapshot]);
    if (sample) return <p role="status">Return to your calendar to add plans.</p>;
    if (!w) return <p role="status">{error || "Loading…"}</p>;
    const today = todayIn(w.timeZone);
    return <PlanForm workspace={w} date={today} today={today} done={done} />;
}
