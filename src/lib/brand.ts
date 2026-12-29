import type { Metadata } from "next";
import { origin } from "./supabase/paths";

export const title = "Subtotal | Subscription tracker";
export const description =
    "Track your subscriptions, renewals and trials on one calendar.";

export function landingMetadata(value: string | undefined): Metadata {
    const site = origin(value);
    // Local and unconfigured builds must not advertise localhost to crawlers.
    const local = site && /^(localhost|127\..*|\[::1\])$/.test(new URL(site).hostname);
    const url = site?.startsWith("https://") && !local ? site : undefined;
    const image = url && {
        url: url + "/brand/share.png",
        width: 1200,
        height: 630,
        alt: "Subtotal - Catch every charge before it catches you. Sample renewals on a receipt.",
    };
    return {
        ...(url && { alternates: { canonical: url } }),
        openGraph: {
            type: "website",
            siteName: "Subtotal",
            title,
            description,
            ...(image && { url, images: [image] }),
        },
        twitter: {
            card: image ? "summary_large_image" : "summary",
            title,
            description,
            ...(image && { images: [image] }),
        },
    };
}
