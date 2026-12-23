<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Pinpoint: agent guide

Local-first golf strategy simulator. Read `PLAN.md` for architecture; `docs/STATISTICS.md` for the maths.

- Package manager pnpm. Dev `pnpm dev` (port 4300). Full check `pnpm validate`, browser tests `pnpm test:e2e`.
- Everything stored and computed is **yards**. Convert only at the edge with `lib/units`.
- `x` = lateral, + right of the target line. `y` = forward carry. Hole space: y up the hole.
- `src/lib/**` is pure (no DOM, no React). UI never writes to Dexie: go through `src/store/app.ts`.
- What is painted must be what is classified: always use `featurePath` / `shapeOutline`.
- UI is built from `src/components/ui`. Colours are the tokens in `src/app/globals.css`; the default Tailwind palette is disabled.
- Never call the strategy score strokes gained. Never hide a small sample size.
- Typecheck with `node_modules/.bin/tsc --noEmit`.
- Store writes re-read the database inside their transaction (another tab may have changed it). `tests/unit/store.test.ts` plays the other tab.
- Browser tests run on a production build (port 4310) because the service worker and worker bundles only exist there.
- Phone landscape uses the `sideways:` variant; check it, tablet and both phone orientations after layout changes.
