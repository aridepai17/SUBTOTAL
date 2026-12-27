# Phase 1 · Project setup

Use Node 24 and pnpm 11.25.0. The package manager version is recorded in package.json. Run these commands at the repository root.

```zsh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm check
pnpm build
pnpm test:e2e
```

The check script runs Prettier, ESLint, Next route type generation, TypeScript, the original design checks and Vitest. Playwright starts the production build on 127.0.0.1 port 3100. Keep this port free. If browser downloads are blocked, set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH in the shell to an installed Chromium binary before running the browser tests.

Run `pnpm dev` and visit [localhost](http://localhost:3000). Expect a green page with the Subtotal mark and a two-line headline at desktop width. On phones the headline wraps. This temporary page has no account, storage or calendar actions.

No credentials are needed. The public Supabase fields in .env.example are reserved for later phases. Keep local secrets out of version control.

Use `pnpm format` for new code. The original design captures, reference checker, fixtures and handoff documents stay outside the formatting pass.
