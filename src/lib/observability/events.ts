export const screens = [
    "home",
    "demo",
    "calendar",
    "subscriptions",
    "detail",
    "settings",
    "insights",
    "other",
] as const;
export type Screen = (typeof screens)[number];
export function screen(path: string): Screen {
    const route = path.split(/[?#]/, 1)[0];
    switch (route) {
        case "/":
            return "home";
        case "/demo":
            return "demo";
        case "/app":
            return "calendar";
        case "/app/subscriptions":
            return "subscriptions";
        case "/app/settings":
            return "settings";
        case "/app/insights":
            return "insights";
        default:
            return /^\/app\/subscriptions\/[a-f0-9-]{36}$/i.test(route)
                ? "detail"
                : "other";
    }
}
export const browserEvents = ["view", "browser_error", "unhandled_rejection"] as const;
export type BrowserEvent = (typeof browserEvents)[number];
