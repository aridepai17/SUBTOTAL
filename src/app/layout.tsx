import { VisualViewport } from "../components/ui/VisualViewport";
import { SessionProvider } from "../components/Account";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { beforePaint } from "../components/theme/preference";
import "@fontsource-variable/dm-sans";
import "./globals.css";

export const metadata: Metadata = {
    title: "Subtotal | Subscription tracker",
    description: "See your subscription renewals on one calendar.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: beforePaint }} />
            </head>
            <body>
                <VisualViewport />
                <SessionProvider>{children}</SessionProvider>
            </body>
        </html>
    );
}
