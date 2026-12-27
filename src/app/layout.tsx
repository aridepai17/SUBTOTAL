import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
    title: "Subtotal | Subscription tracker",
    description: "See your subscription renewals on one calendar.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="en">
            <body className="bg-[#8cff98] text-[#12100e]">{children}</body>
        </html>
    );
}
