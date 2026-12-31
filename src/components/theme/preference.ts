export const storageKey = "subtotal.theme";
export type Theme = "light" | "dark";

export function preference(value: string | null): Theme {
    if (value === "light" || value === "dark") return value;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Resolve first visits and legacy system values before hydration.
export const beforePaint = `{
 let saved;
 try { saved = localStorage.getItem("${storageKey}"); } catch {}
 document.documentElement.dataset.theme = saved === "dark" || saved === "light"
    ? saved : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}`;
