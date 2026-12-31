import { Telemetry } from "../components/Telemetry";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkEnabled } from "../lib/clerk/mode";
import { ClerkSessionEvents } from "./sign-in/ClerkSessionEvents";
import { VisualViewport } from "../components/ui/VisualViewport";
import { SessionProvider } from "../components/Account";
import { title, description } from "../lib/brand";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { beforePaint } from "../components/theme/preference";
import "@fontsource-variable/dm-sans";
import "./globals.css";

export const metadata: Metadata = {
    title: { default: title, template: "%s | Subtotal" },
    description,
    applicationName: "Subtotal",
    icons: { apple: { url: "/brand/180.png", sizes: "180x180", type: "image/png" } },
};

export default function RootLayout({ children }: { children: ReactNode }) {
    const app = <SessionProvider>{children}</SessionProvider>;
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: beforePaint }} />
            </head>
            <body>
                <VisualViewport />
                {(process.env.NEXT_PUBLIC_SUBTOTAL_TELEMETRY === "true" ||
                    process.env.NEXT_PUBLIC_SUBTOTAL_ANALYTICS === "true") && (
                    <Telemetry />
                )}
                {clerkEnabled ? (
                    <ClerkProvider
                        signInUrl="/sign-in"
                        signUpUrl="/sign-up"
                        afterSignOutUrl="/"
                    >
                        <ClerkSessionEvents />
                        {app}
                    </ClerkProvider>
                ) : (
                    app
                )}
            </body>
        </html>
    );
}
