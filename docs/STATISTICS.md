# Statistical assumptions

Code: `src/lib/stats.ts`, `src/lib/sim/`. Tests: `tests/unit/`.

## Data

A shot is a pair: **lateral** (yards right of the target line, left is negative) and **carry** (yards forward along that
line). Everything is stored and computed in yards; meters are a display conversion (1 yd = 0.9144 m).

Shots are marked *measured* (launch monitor) or *estimated* (by eye). They are pooled by default and drawn differently.
Dispersion can filter by source; simulations use both.

**Assumed:** your logged shots are independent, come from one stable swing, and represent how you play on a course.
Range shots off a flat mat are usually tidier than real ones, so treat hazard odds as optimistic.

## Drawing simulated shots

| Model | What a draw is | When |
|---|---|---|
| Your shots, smoothed (default) | One of your shots, plus a little noise shaped like your own spread | Almost always |
| Your exact shots | One of your shots, unchanged | To see only what you have really done |
| Bell curve fit | A correlated bivariate normal with your mean and covariance | To compare with the textbook model |

The smoothed model is a shrunk kernel bootstrap. With bandwidth `h = 0.5 · n^(−1/6)`, each draw is
`mean + (shot − mean)/√(1+h²) + noise`, where the noise has covariance `h²/(1+h²) · Σ`. The shrinking cancels the extra
spread, so mean and covariance match your data while skew and clusters survive.

- Side and distance stay linked in all three models, so "right misses fall short" carries through to the course.
- Identical or perfectly aligned shots give a singular covariance; the Cholesky step accepts it.
- Carry is cut off at 0. For very short clubs this shifts the simulated average slightly.
- The generator is seeded. The same data, plan and seed give the same result. *Run simulation* moves to a new seed.

## Placing a shot on the hole

The aim point sets a **direction only**. With bearing θ clockwise from up the hole:

```
landing = start + carry · (sin θ, cos θ) + lateral · (cos θ, −sin θ)
```

A 250-yard driver aimed at something 180 yards away still carries 250. While the aim moves, the draws stay the same, so
a change in the numbers comes from the aim and not from luck.

## Which surface

Every landing gets exactly one: out of bounds, then green, bunker, water, fairway, and rough for everything else inside
the boundary. Islands inside water are not water. The outline that is painted is the outline that is tested. Because
each landing is counted once, the six probabilities always total 100% (rounded figures can miss by a point).

Trees are scenery. A ball "in the trees" counts as whatever ground it lands on.

**Average left** is the distance from the landing point to the flag. A ball out of bounds counts the full starting
distance, since it is replayed. A ball in water uses its landing point, which is kinder than most drops.

## How sure to be

Running 50,000 simulations does not make 12 recorded shots any wiser. The range beside each probability is a 95% Wilson
interval computed with the number of shots **you recorded**, not the number simulated. It treats the simulated share as
if it were a proportion observed over those shots: a fair guide to the scale of the uncertainty, not an exact interval.

| Shots with a club | Label | What the app allows |
|---|---|---|
| under 5 | Not enough shots | Averages only, no simulation or ellipse |
| 5 to 9 | Not enough shots | Simulation with a warning, dashed ellipse, no recommendation |
| 10 to 19 | Early look | Everything, with a warning |
| 20 to 39 | Developing | Everything |
| 40 or more | Solid sample | Everything |

## Dispersion ellipses

For coverage `p`, the ellipse is the contour of the fitted bivariate normal with squared radius `−2 ln(1 − p)`. It is a
model. The share of your own shots inside it is shown next to it, and a large gap means the bell curve fits badly.

An **outlier** has a modified z-score above 3.5 (based on the median and median absolute deviation) in carry or side.
The test needs 8 shots. Leaving outliers out changes a copy used for the maths, never your log. Bad shots are real risk,
so the default keeps them.

## Plan score and suggestions

The suggestion engine is a transparent heuristic. **It is not strokes gained**, and its constants are judgement calls,
not values fitted to scoring data.

```
cost = 0.65 · 1.3^(2r−1) · (average yards left / 100)  +  Σ probability(surface) · cost(surface)
```

| Green | Fairway | Rough | Bunker | Water | Out of bounds |
|---|---|---|---|---|---|
| −0.35 | 0 | 0.25 | 0.45 | 1.15 | 1.20 |

`r` is risk preference: Conservative 0, Balanced 0.5, Aggressive 1. The four penalties are multiplied by `2^(1−2r)`, so
they double at Conservative and halve at Aggressive. The score maps cost to 0–100, where 100 is on the green at the flag
every time and 0 is out of bounds every time. Compare scores only from the same spot and risk setting.

The search tries every club with 10 or more shots at 41 directions (±60° from the flag, 3° apart, 800 draws each),
refines the best aim of the top four clubs to half a degree (2,500 draws), then scores the finalists and your current
plan on 10,000 fresh draws. Fresh draws matter: the winner of a noisy search always looks better than it is. All clubs
share the same random numbers. If nothing beats your plan by at least half a point, the app says to keep it.

It looks one shot ahead. It does not plan the next shot, prefer a favorite yardage, or know the angle into the green.

## Not modelled

Wind, temperature, altitude, elevation, spin, ball flight shape, bounce, roll, tree strikes, lie, stance, nerves. The
animated arc in the simulator is decoration for the moment a shot is played and carries no information about height.
