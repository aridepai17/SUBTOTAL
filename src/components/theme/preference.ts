export const storageKey = "subtotal.theme";
export const choices = ["system", "light", "dark"] as const;
export type Theme = (typeof choices)[number];

export function preference(value: string | null): Theme {
    return value === "light" || value === "dark" ? value : "system";
}

// Only the constant storage key is interpolated. CSS handles the OS preference.
export const beforePaint = `try {
 const saved = localStorage.getItem("${storageKey}");
 if (saved === "dark" || saved === "light") document.documentElement.dataset.theme = saved;
} catch {}`;
