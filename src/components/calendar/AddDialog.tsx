"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {
    createContext,
    useContext,
    useRef,
    useState,
    useEffect,
    type ReactNode,
} from "react";
import { Confirm } from "../ui/overlays";

type Status = "clean" | "dirty" | "saving";
const Guard = createContext<{ current: Status } | null>(null);

export function useAddGuard() {
    const guard = useContext(Guard);
    if (!guard) throw new Error("Quick Add requires an AddDialog");
    return (status: Status) => {
        guard.current = status;
    };
}

export function AddDialog({
    open,
    onOpenChange,
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}) {
    const guard = useRef<Status>("clean");
    const [confirm, setConfirm] = useState(false);
    useEffect(() => {
        if (!open) guard.current = "clean";
    }, [open]);
    function request(next: boolean) {
        if (!next) {
            if (guard.current === "saving") return;
            if (guard.current === "dirty") {
                setConfirm(true);
                return;
            }
        }
        onOpenChange(next);
    }
    return (
        <Guard.Provider value={guard}>
            <Dialog.Root open={open} onOpenChange={request}>
                {children}
            </Dialog.Root>
            <Confirm
                open={open && confirm}
                title="Discard changes?"
                description="Your unsaved subscription details will be lost."
                action="Discard"
                onCancel={() => setConfirm(false)}
                onConfirm={() => {
                    setConfirm(false);
                    if (guard.current !== "saving") onOpenChange(false);
                }}
            />
        </Guard.Provider>
    );
}
