"use client";
import { ErrorPanel } from "../../components/ui/feedback";
export default function ErrorPage({ reset }: { reset: () => void }) {
    return <ErrorPanel message="This view could not load." retry={reset} />;
}
