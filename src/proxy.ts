import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { clerkEnabled } from "./lib/clerk/mode";
import { origin } from "./lib/supabase/paths";

export default function proxy(request: NextRequest, event: NextFetchEvent) {
    if (!clerkEnabled) return NextResponse.next();
    const site = origin(process.env.SUBTOTAL_ORIGIN);
    if (
        !site ||
        !process.env.CLERK_SECRET_KEY ||
        !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
    )
        return NextResponse.json(
            { error: "Authentication configuration missing" },
            { status: 503 },
        );
    return clerkMiddleware({ authorizedParties: [site] })(request, event);
}

// Authentication is optional on the public and guest screens. The signed
// webhook has its own verification and must never receive a sign-in redirect.
export const config = {
    matcher: [
        "/",
        "/app/:path*",
        "/sign-in",
        "/sign-up",
        "/sso-callback",
        "/auth/:path*",
        "/api/account",
        "/api/reminders",
        "/__clerk/:path*",
    ],
};
