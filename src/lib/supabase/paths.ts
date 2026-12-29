import { z } from "zod";

export const emailAddress = z.string().trim().max(254).pipe(z.email());

export function destination(value: unknown) {
    return typeof value === "string" &&
        (["/app", "/app/settings", "/app/insights", "/app/subscriptions"].includes(
            value,
        ) ||
            (/^\/app\/subscriptions\/[0-9a-f-]{36}$/.test(value) &&
                z.uuid().safeParse(value.slice(19)).success))
        ? value
        : "/app";
}

export function entry(path: string, sample = false) {
    return (
        "/sign-in?next=" +
        encodeURIComponent(destination(path)) +
        (sample ? "&sample=1" : "")
    );
}

export function origin(value: string | undefined) {
    if (!value || !URL.canParse(value)) return;
    const url = new URL(value);
    if (
        url.origin !== value ||
        !(
            url.protocol === "https:" ||
            (url.protocol === "http:" &&
                ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        )
    )
        return;
    return url.origin;
}
