import { screen, type BrowserEvent, type Screen } from "./events";

type Service =
    | "session"
    | "workspace"
    | "account"
    | "reminders"
    | "worker"
    | "resend"
    | "clerk"
    | "unsubscribe";
type Signal =
    | { kind: BrowserEvent; area: Screen }
    | { kind: "server_error"; area: Screen | Service }
    | { kind: "http_error"; area: Service; status: number }
    | { kind: "mail_retry" | "mail_failed"; area: "worker" };

export function record(signal: Signal) {
    if (process.env.SUBTOTAL_OBSERVABILITY !== "true") return;
    if (signal.kind === "view" && process.env.NEXT_PUBLIC_SUBTOTAL_ANALYTICS !== "true")
        return;
    try {
        const revision = process.env.VERCEL_GIT_COMMIT_SHA;
        const line = JSON.stringify({
            source: "subtotal",
            kind: signal.kind,
            area: signal.area,
            status: signal.kind === "http_error" ? signal.status : undefined,
            release:
                revision && /^[a-f0-9]{40}$/i.test(revision)
                    ? revision.slice(0, 12)
                    : undefined,
        });
        if (signal.kind === "view") console.info(line);
        else console.error(line);
    } catch {
        /* A failed log sink must never interrupt a request. */
    }
}
export function serverArea(path: string): Screen | Service {
    switch (path.split(/[?#]/, 1)[0]) {
        case "/auth/session":
        case "/auth/callback":
        case "/auth/start":
            return "session";
        case "/auth/workspace":
            return "workspace";
        case "/api/account":
            return "account";
        case "/api/reminders":
            return "reminders";
        case "/api/cron/reminders":
            return "worker";
        case "/api/webhooks/resend":
            return "resend";
        case "/api/webhooks/clerk":
            return "clerk";
        case "/api/reminders/unsubscribe":
            return "unsubscribe";
        default:
            return screen(path);
    }
}
export function monitored<R extends Request, T extends Response>(
    area: Service,
    handler: (req: R) => Promise<T>,
) {
    return async (req: R) => {
        const result = await handler(req);
        if (result.status >= 500)
            record({ kind: "http_error", area, status: result.status });
        return result;
    };
}
