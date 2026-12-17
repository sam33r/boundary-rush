#!/usr/bin/env node
// Shot balance check for Boundary Rush.
//
// Plays every stroke input against every delivery many times through the game's own code (see sim.js) and reports,
// per stroke: runs per ball, boundary %, dismissal % and how it compares with a player who picks the best stroke for
// each delivery. A "stroke" here is what the player controls: the direction of the pull or swipe, whether it is lofted,
// or a block. The game turns the same input into different shots by length (a leg-side swing is a pull to a short
// ball and a flick to a full one), so "one stroke on every ball" means the same input every ball.
//
// Usage: node measure.js [--batter anc|hit|str|acc|fin|wk|wkh|ar|tail] [--lines 1] [--n 150] [--only <stroke regex>] [--patch '<game code to run first>'] [--sigma 0.045] [--diff 2] [--out results.json] [--html ../../index.html]
'use strict';
const path = require('path');
const fs = require('fs');
const { fork } = require('child_process');
const os = require('os');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? a.concat([[x.slice(2), all[i + 1]]]) : a), []));
const N = +(args.n || 150);
const SIGMA = +(args.sigma || 0.045); // timing error spread in seconds (Medium's green window is about +-0.064 s)
const DIFF = +(args.diff ?? 2);
const HTML = path.resolve(args.html || path.join(__dirname, '../../index.html'));
const OUT = args.out;

const D = Math.PI / 180;
const STROKES = [
  ['block', { block: true, th: 0, pow: 0.5 }],
  ['fine leg (ground)', { th: -150 * D, loft: false, pow: 0.86 }],
  ['square leg (ground)', { th: -95 * D, loft: false, pow: 0.86 }],
  ['midwicket (ground)', { th: -45 * D, loft: false, pow: 0.86 }],
  ['straight (ground)', { th: 0, loft: false, pow: 0.86 }],
  ['cover (ground)', { th: 40 * D, loft: false, pow: 0.86 }],
  ['point (ground)', { th: 80 * D, loft: false, pow: 0.86 }],
  ['third man (ground)', { th: 135 * D, loft: false, pow: 0.86 }],
  ['fine leg (lofted)', { th: -150 * D, loft: true, pow: 1 }],
  ['square leg (lofted)', { th: -95 * D, loft: true, pow: 1 }],
  ['midwicket (lofted)', { th: -45 * D, loft: true, pow: 1 }],
  ['straight (lofted)', { th: 0, loft: true, pow: 1 }],
  ['cover (lofted)', { th: 40 * D, loft: true, pow: 1 }],
  ['point (lofted)', { th: 80 * D, loft: true, pow: 1 }],
  ['third man (lofted)', { th: 135 * D, loft: true, pow: 1 }],
  ['over the keeper (lofted)', { th: 170 * D, loft: true, pow: 1 }],
];
// deliveries, weighted as a typical attack bowls them: half pace, a quarter each of leg-spin and off-spin
const DELIVS = [
  ['pace', 'pace', 2 / 7 * 0.5], ['pace', 'outswing', 1 / 7 * 0.5], ['pace', 'inswing', 1 / 7 * 0.5], ['pace', 'bouncer', 1 / 7 * 0.5],
  ['pace', 'yorker', 1 / 7 * 0.5], ['pace', 'slower', 1 / 7 * 0.5],
  ['leg', 'legbreak', 2 / 5 * 0.25], ['leg', 'googly', 1 / 5 * 0.25], ['leg', 'flipper', 1 / 5 * 0.25], ['leg', 'flightleg', 1 / 5 * 0.25],
  ['off', 'offbreak', 2 / 5 * 0.25], ['off', 'armball', 1 / 5 * 0.25], ['off', 'carrom', 1 / 5 * 0.25], ['off', 'flightoff', 1 / 5 * 0.25],
];
// --lines: bouncers only, one line at a time, to check that the right answer to a short ball depends on its line
const LINES = [['bouncer at the ribs', -0.2], ['bouncer on middle', 0], ['bouncer on off stump', 0.12], ['bouncer outside off', 0.32]];
if (args.lines) DELIVS.splice(0, DELIVS.length, ...LINES.map(([n, x]) => ['pace', 'bouncer', 1 / LINES.length, x, n]));
const WICKET = 6; // runs a wicket is worth when comparing strategies (a short T20 innings)

function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---- worker: plays its share of cells and sends tallies back ----
if (process.env.BR_WORKER) {
  const { createSim } = require('./sim.js');
  const sim = createSim(HTML, { diff: DIFF, patch: args.patch || '', batter: args.batter || '' });
  process.on('message', (cells) => {
    const out = [];
    for (const [si, di] of cells) {
      const [, input] = STROKES[si], [bowler, dkey, , line] = DELIVS[di];
      const t = { si, di, n: 0, r: 0, w: 0, b4: 0, b6: 0, dot: 0, how: {}, keys: {} };
      for (let k = 0; k < N; k++) {
        const e = Math.max(-0.25, Math.min(0.25, gauss() * SIGMA));
        const res = sim.ball(bowler, dkey, input, e, line);
        if (res.stuck || res.wide) { k--; continue; } // wides are not a batting outcome
        t.n++; t.r += res.r; if (res.w) { t.w++; const h = (res.how || '').replace(/!$/, ''); t.how[h] = (t.how[h] || 0) + 1; }
        if (res.r === 4) t.b4++; if (res.r === 6) t.b6++; if (!res.r && !res.w) t.dot++;
        if (res.key) t.keys[res.key] = (t.keys[res.key] || 0) + 1;
      }
      out.push(t);
    }
    process.send(out);
  });
  return;
}

// ---- main: share cells across workers, then summarise ----
(async () => {
  const cells = [];
  const only = args.only ? new RegExp(args.only) : null;
  for (let si = 0; si < STROKES.length; si++) if (!only || only.test(STROKES[si][0])) for (let di = 0; di < DELIVS.length; di++) cells.push([si, di]);
  const W = Math.max(1, Math.min(os.cpus().length, +(args.workers || os.cpus().length)));
  const parts = Array.from({ length: W }, () => []);
  cells.forEach((c, i) => parts[i % W].push(c));
  const t0 = Date.now();
  const results = (await Promise.all(parts.map((p) => new Promise((res, rej) => {
    const w = fork(__filename, process.argv.slice(2), { env: Object.assign({}, process.env, { BR_WORKER: '1' }) });
    w.on('message', (m) => { res(m); w.kill(); }); w.on('error', rej); w.send(p);
  })))).flat();
  const T = {};
  for (const t of results) T[t.si + ':' + t.di] = t;

  const per = (t) => ({ rpb: t.r / t.n, out: t.w / t.n, bnd: (t.b4 + t.b6) / t.n, six: t.b6 / t.n, dot: t.dot / t.n, val: (t.r - WICKET * t.w) / t.n });
  const ran = new Set(results.map((t) => t.si));
  const summary = STROKES.map(([name], si) => {
    if (!ran.has(si)) return null;
    const agg = { rpb: 0, out: 0, bnd: 0, six: 0, dot: 0, val: 0 };
    const byD = {};
    DELIVS.forEach(([b, dk, wt, , nm], di) => { const p = per(T[si + ':' + di]); byD[nm || dk] = p; for (const k in agg) agg[k] += wt * p[k]; });
    return { name, ...agg, byD };
  }).filter(Boolean);
  // best response: for each delivery, the stroke with the highest value (runs minus WICKET per dismissal)
  const mix = { rpb: 0, out: 0, bnd: 0, val: 0, pick: {} };
  DELIVS.forEach(([b, dk0, wt, , nm], di) => {
    const dk = nm || dk0;
    let best = null; STROKES.forEach((s, si) => { if (!ran.has(si)) return; const p = per(T[si + ':' + di]); if (!best || p.val > best.p.val) best = { si, p }; });
    mix.pick[dk] = STROKES[best.si][0]; for (const k of ['rpb', 'out', 'bnd', 'val']) mix[k] += wt * best.p[k];
  });
  const pct = (x) => (100 * x).toFixed(1).padStart(5) + '%';
  console.log(`Boundary Rush shot balance · ${DIFFS_NAME(DIFF)} · timing spread ${(SIGMA * 1000).toFixed(0)} ms · ${N} balls per stroke per delivery · ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
  console.log('Stroke played on every ball'.padEnd(26) + '  runs/ball  boundary   out/ball  value');
  for (const s of summary.slice().sort((a, b) => b.val - a.val)) console.log(s.name.padEnd(26) + '  ' + s.rpb.toFixed(2).padStart(8) + '  ' + pct(s.bnd).padStart(8) + '  ' + pct(s.out).padStart(8) + '  ' + s.val.toFixed(2).padStart(6));
  console.log('Best stroke per delivery'.padEnd(26) + '  ' + mix.rpb.toFixed(2).padStart(8) + '  ' + pct(mix.bnd).padStart(8) + '  ' + pct(mix.out).padStart(8) + '  ' + mix.val.toFixed(2).padStart(6));
  console.log(`\nvalue = runs per ball minus ${WICKET} runs per dismissal\n\nRuns per ball by delivery (out % in brackets):`);
  const dks = DELIVS.map((d) => d[4] || d[1]);
  console.log(''.padEnd(22) + dks.map((d) => (d.startsWith('bouncer ') ? d.slice(8) : d).slice(0, 10).padStart(11)).join(''));
  for (const s of summary) console.log(s.name.slice(0, 21).padEnd(22) + dks.map((d) => `${s.byD[d].rpb.toFixed(2)}(${Math.round(100 * s.byD[d].out)})`.padStart(11)).join(''));
  console.log('\nBest stroke per delivery: ' + dks.map((d) => `${d}: ${mix.pick[d]}`).join(', '));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify({ n: N, sigma: SIGMA, diff: DIFF, summary, mix, cells: results.map((t) => Object.assign({ stroke: STROKES[t.si][0], delivery: DELIVS[t.di][4] || DELIVS[t.di][1] }, t)) }, null, 1));
})();
function DIFFS_NAME(d) { return ['Beginner', 'Easy', 'Medium', 'Hard', 'Pro'][d] || 'level ' + d; }
