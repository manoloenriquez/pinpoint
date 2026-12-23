# Pinpoint

A golf strategy simulator that runs entirely in the browser. Log where your shots land, lay each club's pattern over a
hole, and drag the aim point to see how often you would find the fairway, the rough, sand, water or out of bounds.

No account, server, API key or environment variable. Data lives in this browser's IndexedDB.

## Run it

Needs Node 22+ and pnpm 10.

```bash
pnpm install
pnpm dev            # http://localhost:4300
```

Choose **Explore with sample data** for a fictional golfer with 13 clubs and 387 shots, or **Create my profile** to
start empty. Settings can restore the sample data or erase everything; holes you designed survive a sample reset.

```bash
pnpm build && pnpm start    # production build, also on 4300, works offline after the first visit
```

## Check it

```bash
pnpm validate       # types, lint, unit tests, production build
pnpm test:e2e       # Playwright on desktop and phone sizes, against a production build on port 4310
```

`test:e2e` reuses a server already running on 4310. Stop it after a rebuild, or it will serve files that are gone.
The first browser run needs `pnpm exec playwright install chromium`.

## What is in it

| Section | What it does |
|---|---|
| Overview | Your strongest side bias on a real hole, yardages, gaps, recent sessions |
| My Bag | Clubs with average and median carry, spread, side bias, sample size and recent form |
| Practice | Tap a range grid or type numbers, undo, edit, finish and review |
| Dispersion | Shots, average landing, coverage ellipses, club comparison, filters, outliers |
| Course Simulator | Drag the aim or the ball, run 1,000 to 50,000 shots, get a suggested plan, compare plans |
| Hole Designer | Draw and reshape holes, with undo, then play them |
| Session History | Review and edit sessions, CSV import and export |
| Settings | Units, hand, sampling model, sample data |

## How to trust the numbers

[docs/STATISTICS.md](docs/STATISTICS.md) sets out every assumption. In short: results describe where a ball comes down
given the carries you recorded. Wind, spin, slope, bounce, roll and trees are not modelled, and the plan score is a
planning heuristic, not strokes gained.

Choices made along the way are in [DECISIONS.md](DECISIONS.md); the architecture is in [PLAN.md](PLAN.md).
