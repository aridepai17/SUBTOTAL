"use client";
import { useAuth, useClerk } from "@clerk/nextjs";
import { useEffect, useRef } from "react";
import { exitKey, registerClerk } from "../../data/exit";

export function ClerkSessionEvents() {
    const { isLoaded, sessionId } = useAuth();
    const client = useClerk();
    useEffect(() => {
        registerClerk(client);
        return () => registerClerk(undefined);
    }, [client]);
    const last = useRef<string | null | undefined>(undefined);
    useEffect(() => {
        if (!isLoaded) return;
        if (last.current !== undefined && last.current !== sessionId)
            window.dispatchEvent(new Event(exitKey));
        else if (last.current === undefined && sessionId)
            window.dispatchEvent(new Event("subtotal-session"));
        last.current = sessionId;
    }, [isLoaded, sessionId]);
    return null;
}
