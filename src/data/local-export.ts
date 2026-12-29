import type { Workspace } from "../domain/schema";
export function backup(w: Workspace, exportedAt: string) {
    if (w.context.kind !== "guest")
        throw Error("Only guest workspaces can be exported here.");
    return {
        schemaVersion: w.schemaVersion,
        exportedAt,
        currency: w.currency,
        timeZone: w.timeZone,
        trackingStart: w.trackingStart,
        preferences: w.preferences,
        plans: w.plans.map((p) => {
            const {
                id,
                originId,
                name,
                category,
                createdAt,
                serviceKey,
                tile,
                paymentNickname,
                website,
                notes,
                schedules,
                prices,
                lifecycle,
            } = p;
            return {
                id,
                originId,
                name,
                category,
                createdAt,
                serviceKey,
                tile,
                paymentNickname,
                website,
                notes,
                schedules,
                prices,
                lifecycle,
            };
        }),
    };
}
export const exportKey = (id: string) => "subtotal.lastExport." + id;
const change = "subtotal:backup";
export function lastExport(id: string) {
    try {
        const value = localStorage.getItem(exportKey(id));
        return value && new Date(value).toISOString() === value ? value : null;
    } catch {
        return null;
    }
}
export function watchExport(refresh: () => void) {
    window.addEventListener("storage", refresh);
    window.addEventListener(change, refresh);
    return () => {
        window.removeEventListener("storage", refresh);
        window.removeEventListener(change, refresh);
    };
}
export function downloadBackup(w: Workspace) {
    const at = new Date().toISOString();
    const file = new Blob([JSON.stringify(backup(w, at), null, 2)], {
        type: "application/json",
    });
    const url = URL.createObjectURL(file);
    try {
        const link = document.createElement("a");
        link.href = url;
        link.download = "subtotal-" + at.slice(0, 10) + ".json";
        link.click();
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    try {
        localStorage.setItem(exportKey(w.id), at);
        window.dispatchEvent(new Event(change));
        return true;
    } catch {
        return false;
    }
}
