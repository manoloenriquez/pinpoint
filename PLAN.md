# Pinpoint: architecture and plan

Local-first golf strategy simulator. Next.js 16 App Router (all routes prerendered static), TypeScript strict,
Tailwind 4, Zustand + Dexie (IndexedDB), a Web Worker for simulation, Vitest + Playwright. No backend.

## Layers (dependencies point downward only)

```
app/*  components/*          React UI
store/                       Zustand state, write-through to Dexie; the only writer of persisted data
workers/ + lib/sim/client    off-main-thread execution, latest-request-wins
lib/{geometry,stats,sim,strategy,csv,units,demo}   pure TypeScript, no DOM, no React, unit tested
```

## Coordinate systems and units

- Everything stored and computed is in **yards**. Metres exist only at the display/input edge (`lib/units`).
- Shot space: `x` = lateral (+ right of target line), `y` = forward carry.
- Hole space: `x` right, `y` up the hole. Screen flips y once, in the course view transform.
- Bearing θ is clockwise from +y. forward `f=(sinθ, cosθ)`, right `r=(cosθ, −sinθ)`.
  `landing = start + carry·f + lateral·r`.
- The target fixes θ only. It never scales carry.

## Simulation engine

1. `drawDeviates(model, n, seed)` → `(lateral, carry)` in shot space. Independent of aim.
2. `projectDeviates(deviates, start, bearing)` → landings.
3. `classifyLandings(landings, compiledHole)` → exactly one lie each.
4. `summarise(...)` → counts, probabilities, remaining distance, mean landing.

Because step 1 does not depend on aim, dragging reuses the draws (common random numbers): changes in the
numbers come from the aim, not from noise. Models: smoothed resampling (default; shrunk kernel bootstrap that preserves
mean and covariance, apart from clamping carry at 0), raw resampling, bivariate normal (semidefinite-safe Cholesky).

Classification: topmost painted surface wins, in the same order as the renderer:
`OB → green → bunker → water (minus islands) → fairway → rough`. Control points are smoothed by one shared function
(`featurePath`), so the drawn edge **is** the classified edge.

Dragging: 1,000-draw preview, synchronous on the main thread (~1 ms). 150 ms after release: the selected 1k/10k/50k in the worker.

## Strategy score

Heuristic, documented in `docs/STATISTICS.md`: distance cost + lie cost, weighted by a 0–1 risk preference.
Conservative/Balanced/Aggressive are 0 / 0.5 / 1 on that scale. Search clubs × bearings on shared draws,
then re-score finalists **and the current plan** on a fresh shared sample (limits winner's-curse bias).

## Persistence

Dexie tables: clubs, sessions, shots, holes, kv. Optimistic update, then write; a failed write re-hydrates from disk and
reports it. BroadcastChannel re-hydrates other tabs. A service worker precaches the build for offline use.

## Visual direction: the yardage book

Forest-green rail, ivory pages, and a full-bleed painted course as the one loud element.
Newsreader (optical sizes) for hole names and headings; Archivo variable for everything else, using its *width* axis
(narrow, tabular) for yardage figures. Landing palette validated for colour-vision deficiency; always paired with labels.

## Ownership

| Area | Owner |
|---|---|
| Contracts, math, sim, strategy, worker, store, course renderer, simulator, dispersion, overview, settings | lead |
| My Bag, Practice, Session History, CSV | delegate A |
| Hole Designer | delegate B |
| Plan critique, independent math verification, code review | Codex |

## Order

1 contracts + engine + unit tests → 2 store, demo data, shell, renderer → 3 parallel feature work →
4 integration, E2E, visual QA (desktop + mobile) → 5 independent review, triage, fixes → 6 docs, production build, dev server.

## Acceptance

Every item of the brief's "Definition of done", plus: probabilities sum to 1; same seed ⇒ same result; a 250 yd driver aimed at a
180 yd target still carries 250; moving a hazard changes classification; all of it covered by automated tests.
