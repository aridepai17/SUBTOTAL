import js from "@eslint/js";
import next from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import ts from "typescript-eslint";

export default defineConfig([
    globalIgnores([
        ".next/**",
        "out/**",
        "next-env.d.ts",
        "playwright-report/**",
        "test-results/**",
        "coverage/**",
    ]),
    {
        files: ["**/*.{ts,tsx,mts}"],
        extends: [js.configs.recommended, ts.configs.recommended],
    },
    {
        files: ["src/**/*.{ts,tsx}"],
        plugins: { "@next/next": next },
        rules: {
            ...next.configs.recommended.rules,
            ...next.configs["core-web-vitals"].rules,
        },
    },
]);
