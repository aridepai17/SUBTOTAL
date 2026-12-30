import type { NextConfig } from "next";

const config: NextConfig = {
    poweredByHeader: false,
    async headers() {
        const policy = {
            "Content-Security-Policy":
                "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
            ...(process.env.SUBTOTAL_ORIGIN?.startsWith("https://")
                ? { "Strict-Transport-Security": "max-age=31536000" }
                : {}),
        };
        return [
            {
                source: "/:path*",
                headers: Object.entries(policy).map(([key, value]) => ({ key, value })),
            },
        ];
    },
};
export default config;
