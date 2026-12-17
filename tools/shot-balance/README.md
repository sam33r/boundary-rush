# Shot balance harness

Checks that no single stroke is a safe bet on every ball.

It loads the game's own `index.html` in Node with an inert stand-in for the browser (no screen, no sound), then plays
real balls through the game's code: the bowler runs in, the game plans and bowls the delivery, the harness releases a
stroke at a chosen timing error, and the game decides contact, carry, fielding, catches, running, bowled and LBW.
Nothing about outcomes is re-implemented here, so the numbers move when the game's tables move.

## Run it

```
cd tools/shot-balance
npm install
node measure.js                 # 150 balls per stroke per delivery, Medium, ~45 ms timing spread (about 7 min on 4 cores)
node measure.js --sigma 0.07    # a less precise player
node measure.js --n 40 --only lofted --patch "SHOTS.slog.pw=1"   # quick what-if on the game's tables
node measure.js --lines 1       # bouncers only, at the ribs, on middle, on off stump and outside off
```

Options: `--n` balls per cell, `--sigma` timing error spread in seconds, `--diff` difficulty (0 Beginner to 4 Pro),
`--only` a regex over stroke names, `--patch` game code to run before playing, `--html` another build, `--out` JSON,
`--lines` bouncers at four fixed lines instead of the 14 deliveries (the right answer to a short ball should depend on
its line: the hook at the body, the cuts and upper cut outside off).

## What it plays

- **Strokes** are what the player controls: the direction of the pull (fine leg, square leg, midwicket, straight,
  cover, point, third man), grounded or lofted, or a block. The game turns the same input into different shots by
  length: a lofted leg-side swing is a slog to a full ball, a hook to a short one, and a slog sweep against spin.
- **Deliveries** are all 14 types, from a neutral pace bowler, leg-spinner and off-spinner, weighted as a typical
  attack bowls them (half pace, a quarter each of leg-spin and off-spin). Loose balls, wides and conditions come from
  the game as usual; wides are re-bowled.
- **Batter** is a neutral right-hander with no signature ability or favourite shots, settled (12 balls faced).
- **Timing** error is drawn from a normal spread around the perfect moment.

## Reading the output

- `value` is runs per ball minus 6 runs per dismissal, the yardstick for comparing strategies.
- `Best stroke per delivery` is a player who picks the best stroke for each delivery type. If one stroke played on
  every ball comes close to it, that stroke is dominant.

## One kind of batter

`--batter <type>` measures one of the game's squad types instead of the neutral batter: `anc` (anchor), `hit` (power hitter), `str` (stroke-maker), `acc` (accumulator), `fin` (finisher), `wk` and `wkh` (keeper-batters), `ar` (all-rounder) or `tail`. It uses that type's ratings and its strong and weak shots, with no signature ability. A batter type is balanced when no single stroke comes close to the best stroke per delivery.

## Bowled check

`node bowl.js` compares how each side's batters get out, delivery by delivery: you batting against the computer's
bowling (a sensible stroke for the ball's length and line, at the same timing spread), and the computer's batter
(`aiPlan`) against a human-like bowler who aims each delivery's default mark and hits the green on the meter about
60% of the time. It prints runs, outs and bowled per ball, how batters were out, contact quality, and how often a ball
heading for the stumps was missed. Options: `--n`, `--diff`, `--sigma`, `--side human|ai|both`, `--at <balls bowled>`
(12 for the powerplay, 110 for the death), `--line stumps`, `--patch`. Real T20 for comparison (IPL 2008 to 2025):
a wicket about every 19 to 20 balls, bowled 17% of dismissals (about 1 ball in 110), caught 63%.
