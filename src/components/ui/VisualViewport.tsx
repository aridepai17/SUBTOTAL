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
                const sheet = field.closest<HTMLElement>(".ui-editor");
                if (!sheet) return;
                // Scroll the editor's actual scrolling region, accounting for the
                // sticky actions that overlap it. Centering in the whole sheet
                // can leave a field behind a wrapped or enlarged action bar.
                const scroller = field.closest<HTMLElement>(".ui-modal-body") ?? sheet;
                const bounds = scroller.getBoundingClientRect();
                const footer = sheet.querySelector(".plan-actions, .ui-actions");
                const top = Math.max(bounds.top + scroller.clientTop, view.offsetTop);
                const bottom = Math.min(
                    bounds.top + scroller.clientTop + scroller.clientHeight,
                    view.offsetTop + view.height,
                    footer?.getBoundingClientRect().top ?? bounds.bottom,
                );
                const rect = field.getBoundingClientRect();
                const gap = Math.min(8, Math.max(0, (bottom - top - rect.height) / 2));
                if (bottom <= top) return;
                const delta =
                    rect.top < top + gap
                        ? rect.top - top - gap
                        : rect.bottom > bottom - gap
                          ? Math.min(rect.bottom - bottom + gap, rect.top - top)
                          : 0;
                if (delta) scroller.scrollBy({ top: delta, behavior: "instant" });
            });
        }
        function focus() {
            if (viewport && viewport.height < window.innerHeight) resize();
        }
        resize();
        document.addEventListener("focusin", focus);
        viewport.addEventListener("resize", resize);
        viewport.addEventListener("scroll", resize);
        window.addEventListener("resize", resize);
        return () => {
            cancelAnimationFrame(frame);
            document.removeEventListener("focusin", focus);
            viewport.removeEventListener("resize", resize);
            viewport.removeEventListener("scroll", resize);
            window.removeEventListener("resize", resize);
            root.style.removeProperty("--keyboard");
            root.style.removeProperty("--visible-height");
        };
    }, []);
    return null;
}
