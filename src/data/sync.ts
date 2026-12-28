import type { Workspace } from "../domain/schema";

const topic = "subtotal-guest-changed";
function channel() {
    try {
        return new BroadcastChannel(topic);
    } catch {
        return null;
    }
}

export function notify() {
    const sender = channel();
    try {
        if (sender) {
            sender.postMessage("changed");
            return;
        }
    } catch {
        // Foreground refresh still works if messaging is unavailable.
    } finally {
        sender?.close();
    }
    window.dispatchEvent(new Event(topic));
}

export function observe(
    read: () => Promise<Workspace>,
    receive: (w: Workspace) => void,
    failed: (error: unknown) => void,
) {
    const listener = channel();
    let disposed = false;
    let latest: Pick<Workspace, "id" | "revision"> | undefined;
    function refresh() {
        void read().then(
            (w) => {
                if (disposed || (latest?.id === w.id && latest.revision >= w.revision))
                    return;
                latest = { id: w.id, revision: w.revision };
                receive(w);
            },
            (error) => {
                if (!disposed) failed(error);
            },
        );
    }
    function visible() {
        if (document.visibilityState === "visible") refresh();
    }
    listener?.addEventListener("message", refresh);
    window.addEventListener(topic, refresh);
    document.addEventListener("visibilitychange", visible);
    refresh();
    return () => {
        disposed = true;
        listener?.close();
        window.removeEventListener(topic, refresh);
        document.removeEventListener("visibilitychange", visible);
    };
}
