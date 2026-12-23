# Decisions and assumptions

Made without a product owner in the room. Each one can be changed; the reason is here so the change is informed.

## Product

- **Single golfer per browser.** The brief asks for local-first with no accounts. Tabs stay in step with each other;
  devices do not. CSV export is the backup.
- **The simulator reports carry landings only.** Bounce and roll would need numbers a golfer does not log, so they would
  be invented. The app says so in Settings and the docs.
- **Aim sets direction, never distance.** Dragging the target closer does not shorten the shot. The simulator prints a
  note when the target and the club's carry are far apart.
- **Smoothed resampling is the default model.** Replaying 20 raw shots puts every simulated ball on 20 dots, which makes
  hazard odds jump as the aim moves. A pure bell curve hides skew. Both remain available in Settings.
- **Outliers are kept by default.** The shot that ruins a hole is exactly the one a risk tool must count.
- **Out of bounds counts the full distance again** in "average left". It is the simplest honest stand-in for a replay.
- **Trees do not affect results.** They have no height or density data. The designer says so when you plant one.
- **Sample holes are read-only.** Duplicate one to change it. "Reset sample data" can then always restore them, and never
  touches holes the golfer drew.
- **Handedness is stored and drives wording only.** Left and right always mean left and right of the target line.
- **CSV import asks when a file does not say** whether distances are yards or meters, measured or estimated. Guessing
  would silently corrupt averages.

## Engineering

- **Next.js 16 with every route prerendered.** There is no server code. A small hand-written service worker stores the
  build for offline use; it is registered in production only.
- **TypeScript 5.9 and ESLint 9** rather than the newest majors, because `eslint-config-next` does not support them yet.
- **Dexie over raw IndexedDB**, Zustand for state. One module writes golf data. Screens update first; if a write fails, state
  is reloaded from disk and the golfer is told.
- **Every write checks the database, not this tab's memory.** Two open tabs can disagree for a moment, so deletions, resets,
  reordering, imports and new sessions re-read what is stored inside the same transaction. The last edit to one field wins.
- **Preview on the main thread, full run in a worker.** 1,000 draws take about a millisecond, so the numbers move with the
  finger without message passing. The chosen 1,000 to 50,000 run starts 140 ms after the aim settles.
- **Canvas for the course, SVG for the data on top.** The painting is cached and redrawn only when the view changes.
- **One outline function for painting and classification**, so a ball that looks dry is dry.
- **No chart library.** The dispersion chart needs equal scales on both axes, distance rings and rotated ellipses, which is
  less code than bending a library.
- **Landing colors were checked for color-vision deficiency** and are always paired with a label.

## Lessons worth keeping

- Turbopack worker scripts read their start-up parameters from their own URL fragment. A service worker that answers with a
  cached response replaces that URL and the worker dies. `public/sw.js` answers with a fresh `Response` instead. Only
  the browser tests against a production build caught it, which is why they do not run against `pnpm dev`.
