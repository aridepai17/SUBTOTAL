"use client";

import { useEffect } from "react";

// Radix portals mount under body, outside the screen that opened the sheet.
export function VisualViewport() {
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const root = document.documentElement;
        let frame = 0;
        function resize() {
            const view = window.visualViewport!;
            const inset = Math.max(0, window.innerHeight - view.height - view.offsetTop);
            root.style.setProperty("--keyboard", inset + "px");
            root.style.setProperty("--visible-height", view.height + "px");
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const field = document.activeElement;
                if (
                    !(field instanceof HTMLElement) ||
                    !field.matches("input, textarea, select")
                )
                    return;
                const sheet = field.closest(".ui-editor");
                if (!sheet) return;
                const bounds = sheet.getBoundingClientRect();
                const footer = sheet.querySelector(".plan-actions, .ui-actions");
                const bottom = footer?.getBoundingClientRect().top ?? bounds.bottom;
                const rect = field.getBoundingClientRect();
                if (
                    rect.top < bounds.top ||
                    rect.bottom > Math.min(bottom, bounds.bottom)
                )
                    field.scrollIntoView({ block: "center", behavior: "instant" });
            });
        }
        resize();
        viewport.addEventListener("resize", resize);
        viewport.addEventListener("scroll", resize);
        window.addEventListener("resize", resize);
        return () => {
            cancelAnimationFrame(frame);
            viewport.removeEventListener("resize", resize);
            viewport.removeEventListener("scroll", resize);
            window.removeEventListener("resize", resize);
            root.style.removeProperty("--keyboard");
            root.style.removeProperty("--visible-height");
        };
    }, []);
    return null;
}
