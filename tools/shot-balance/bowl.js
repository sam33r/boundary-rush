#!/usr/bin/env node
// Bowled check for Boundary Rush: how often each side's batters are out, and how, delivery by delivery.
//   human batting: the computer plans and bowls each delivery (planDelivery) and the harness plays a stroke at a timing error
//   computer batting: a human-like bowler aims each delivery type (planBowl, with a release error from the meter) and the
//   game's own AI batter (aiPlan) chooses and times its shot
// Usage: node bowl.js [--n 300] [--diff 2] [--sigma 0.045] [--patch '<game code>'] [--side ai|human|both] [--line default|stumps]
'use strict';
const path = require('path');
const { fork } = require('child_process');
const os = require('os');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? a.concat([[x.slice(2), all[i + 1]]]) : a), []));
const AT = +(args.at || 60), N = +(args.n || 300), DIFF = +(args.diff ?? 2), SIGMA = +(args.sigma || 0.045), SIDE = args.side || 'both', LINE = args.line || 'default';
const HTML = path.resolve(args.html || path.join(__dirname, '../../index.html'));
const D = Math.PI / 180;
const DELIVS = [
  ['pace', 'pace', 2 / 7 * 0.5], ['pace', 'outswing', 1 / 7 * 0.5], ['pace', 'inswing', 1 / 7 * 0.5], ['pace', 'bouncer', 1 / 7 * 0.5],
  ['pace', 'yorker', 1 / 7 * 0.5], ['pace', 'slower', 1 / 7 * 0.5],
  ['leg', 'legbreak', 2 / 5 * 0.25], ['leg', 'googly', 1 / 5 * 0.25], ['leg', 'flipper', 1 / 5 * 0.25], ['leg', 'flightleg', 1 / 5 * 0.25],
  ['off', 'offbreak', 2 / 5 * 0.25], ['off', 'armball', 1 / 5 * 0.25], ['off', 'carrom', 1 / 5 * 0.25], ['off', 'flightoff', 1 / 5 * 0.25],
];
// a human batter's stroke for each ball: a sensible choice by length and line, like a reasonable player (not the optimum)
function humanStroke(len, relx) {
  if (len === 'short') return relx > 0.25 ? { th: 80 * D, loft: false, pow: 0.86 } : { th: -95 * D, loft: Math.random() < 0.3, pow: 0.9 };
  if (len === 'good') return Math.random() < 0.25 ? { block: true, th: 0, pow: 0.5 } : relx > 0.2 ? { th: 40 * D, loft: false, pow: 0.86 } : { th: (Math.random() < 0.5 ? -45 : 0) * D, loft: Math.random() < 0.2, pow: 0.86 };
  return relx > 0.15 ? { th: 40 * D, loft: Math.random() < 0.35, pow: 0.9 } : { th: (Math.random() < 0.5 ? -45 : 0) * D, loft: Math.random() < 0.35, pow: 0.9 };
}
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const DT = 1 / 60;

if (process.env.BR_WORKER) {
  const { createSim } = require('./sim.js');
  const sim = createSim(HTML, { diff: DIFF, patch: args.patch || '' });
  const G = sim.G;
  function step(maxF, onFrame) { for (let i = 0; i < maxF; i++) { if (onFrame) onFrame(); const r = G(`(()=>{if(__last)return 1;clock+=${DT};update(${DT},${DT});return __last?1:0})()`); if (r) return true } return false }
  function setup(bowler, dkey) {
    G(`(()=>{globalThis.__line=null;ends.bat=0;ends.bowl=1;NXT=null;lineup[0].out=null;nextIn=2;nextBall();
      const b=__bowlers['${bowler}'];b.types=['${dkey}'];B=b;B.conf=0;B.lastR=null;B.hat=0;rollConditions();
      setField(chooseField(),true);for(const f of fielders)if(!f.isBowler)f.obj.position.copy(f.home);
      wkts=0;dots=0;fire=0;streak=0;freeHit=false;nextFree=false;balls=6;
      const st=striker();st.b=12;st.conf=0;st.c0=0;mvT.x=mv.x=0;mvT.z=mv.z=0;globalThis.__last=null;globalThis.__ts=null;globalThis.__pad=0;})()`);
  }
  // a human bowler: aims the delivery's own default mark (or the stumps), taps the meter in the green about 60% of the time
  function aiBall(bowler, dkey) {
    G('BOWL=true;maxB=120;maxW=10;chasing=false');
    setup(bowler, dkey);
    const green = Math.random() < 0.6;
    G(`(()=>{BW.key='${dkey}';BW.z=typeLen(BW.key);BW.xr=${LINE === 'stumps' ? '(B.kind===\'spin\'?rnd(-.05,.08):rnd(-.04,.1))' : "(B.kind==='spin'?.06:.14)"};
      const gz=meterZone(),n=${green}?Math.random()*gz:gz+Math.random()*(${0.8}-gz);BW.nb=false;BW.err=n<gz?n*.4:clamp(.08+(n-gz)/(1-gz)*.92,0,1);
      balls=${AT};state='runup';stateT=0;PL=planBowl();AI=null})()`);
    step(2400);
    const L = G('__last');
    return L && { r: L.o.r || 0, w: !!L.o.w, wide: !!L.o.wide, nb: !!L.o.nb, how: (L.o.big || '') + ((L.o.big === 'OUT!' || L.o.big === 'BOWLED!') ? ' ' + (L.o.sub || '').split(' · ')[0] : ''), q: L.q, sm: G('shot&&shot.miss||""'), pad: G('__pad'), pr: (L.o.big || '') + ' ' + (L.o.sub || ''), pk: G('shot&&shot.key||"no shot"'), st: G('__st'), al: G('AI&&AI.al'), leave: G('!!(AI&&AI.leave)'), loft: G('!!(AI&&AI.loft)'), block: G('!!(AI&&AI.block)'), k: G('AI&&AI.k') };
  }
  function humanBall(bowler, dkey) {
    G('BOWL=false');
    setup(bowler, dkey);
    G(`state='between';stateT=5`);
    let done = false;
    step(2400, () => {
      if (done) return;
      G(`(()=>{if(state==='delivery'&&D&&!shot&&!D.past){const fz=GZ+mvT.z-.78,pf=predictAt(fz);
        if(__ts==null&&pf.t-clock<.45){const len=lenCat(),relxF=pf.x*hand-(GX+mvT.x);globalThis.__s=__hs(len,relxF);const s=__s,thR=s.block?0:hand*s.th,
          key=classify(thR,s.loft,s.block,len,pf.y,relxF),S=SHOTS[key],pc=predictAt(GZ+mvT.z+S.cz);__ts=pc.t-OFF()-(${'__err'})}
        if(__ts!=null&&clock+${DT}>=__ts){const s=Object.assign({},__s);s.clockT=__ts;play(s)}}})()`);
    });
    const L = G('__last');
    return L && { r: L.o.r || 0, w: !!L.o.w, wide: !!L.o.wide, how: (L.o.big || '') + ((L.o.big === 'OUT!' || L.o.big === 'BOWLED!') ? ' ' + (L.o.sub || '').split(' · ')[0] : ''), q: L.q, sm: G('shot&&shot.miss||""'), pad: G('__pad'), pr: (L.o.big || '') + ' ' + (L.o.sub || ''), pk: G('shot&&shot.key||"no shot"'), st: G('__st'), al: G(`(()=>{const L=GZ+mvT.z-D.pzb;return D.pzb>GZ+mvT.z-.05?'fulltoss':L<1.15?'yorker':lenCat()})()`) };
  }
  G(`(()=>{const ph=padHit;padHit=()=>{globalThis.__pad=1;return ph()}})()`);
  G(`(()=>{const rl=release;release=p0=>{const r=rl(p0);try{const q=predictAt(0);globalThis.__st=Math.abs(q.x)<.16&&q.y<.78}catch(e){globalThis.__st=null}return r}})()`);
  G(`globalThis.__hs=${humanStroke.toString().replace(/\bD\b/g, String(D))};globalThis.__humanStroke=__hs`);
  process.on('message', (cells) => {
    const out = [];
    for (const [side, di] of cells) {
      const [bowler, dkey] = DELIVS[di];
      const t = { side, di, prs: {}, pad: 0, ck: {}, mr: {}, q: {}, stumps: 0, stMiss: 0, n: 0, r: 0, w: 0, wide: 0, how: {}, al: {}, alW: {}, alB: {}, leave: 0, block: 0, b4: 0, dot: 0 };
      for (let k = 0; k < N; k++) {
        if (side === 'human') G(`globalThis.__err=${Math.max(-0.25, Math.min(0.25, gauss() * SIGMA))}`);
        const res = side === 'ai' ? aiBall(bowler, dkey) : humanBall(bowler, dkey);
        if (!res) { k--; continue; }
        if (res.wide) { t.wide++; k--; continue; }
        t.n++; t.r += res.r; if (res.r >= 4) t.b4++; if (!res.r && !res.w) t.dot++;
        if (res.leave) t.leave++; if (res.pad) { t.pad++; const kk = res.pr.replace(/!/g, '') + ' [' + res.pk + ']'; t.prs[kk] = (t.prs[kk] || 0) + 1; } const qq = res.q || 'none'; t.q[qq] = (t.q[qq] || 0) + 1; if (qq === 'miss') { const m = res.sm || 'timing'; t.mr[m] = (t.mr[m] || 0) + 1; } if (res.st) { t.stumps++; if (qq === 'miss' || qq === 'none') t.stMiss++; } if (res.block) t.block++;
        const al = res.al || '?'; t.al[al] = (t.al[al] || 0) + 1;
        if (res.w && /CAUGHT/.test(res.how)) { const kk = `${res.q}/${res.loft === undefined ? '?' : res.loft ? 'lofted' : 'ground'}`; t.ck[kk] = (t.ck[kk] || 0) + 1; }
        if (res.w) { t.w++; const h = res.how.replace(/!/g, '').trim(); t.how[h] = (t.how[h] || 0) + 1; t.alW[al] = (t.alW[al] || 0) + 1; if (/BOWLED/.test(h)) t.alB[al] = (t.alB[al] || 0) + 1; }
      }
      out.push(t);
    }
    process.send(out);
  });
  return;
}

(async () => {
  const cells = [];
  for (const side of SIDE === 'both' ? ['human', 'ai'] : [SIDE]) for (let di = 0; di < DELIVS.length; di++) cells.push([side, di]);
  const W = os.cpus().length, parts = Array.from({ length: W }, () => []);
  cells.forEach((c, i) => parts[i % W].push(c));
  const t0 = Date.now();
  const res = (await Promise.all(parts.map((p) => new Promise((ok, no) => { const w = fork(__filename, process.argv.slice(2), { env: Object.assign({}, process.env, { BR_WORKER: '1' }) }); w.on('message', (m) => { ok(m); w.kill(); }); w.on('error', no); w.send(p); })))).flat();
  console.log(`Bowled check · diff ${DIFF} · ${N} balls per delivery · line ${LINE} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const side of ['human', 'ai']) {
    const rows = res.filter((t) => t.side === side); if (!rows.length) continue;
    const agg = { prs: {}, pad: 0, ck: {}, mr: {}, q: {}, stumps: 0, stMiss: 0, n: 0, r: 0, w: 0, b: 0, b4: 0, dot: 0, how: {}, al: {}, alW: {}, alB: {} };
    console.log(`\n${side === 'human' ? 'You batting (computer bowls)' : 'Computer batting (you bowl)'}\n${'delivery'.padEnd(11)} runs/b  out/b  bowled/b  bowled% of outs  4s+6s  dots  ${side === 'ai' ? 'left blk' : ''}`);
    for (const t of rows.sort((a, b) => a.di - b.di)) {
      const wt = DELIVS[t.di][2], bw = Object.entries(t.how).filter(([h]) => /BOWLED/.test(h)).reduce((s, [, c]) => s + c, 0);
      for (const k of ['r', 'w', 'b4', 'dot']) agg[k] += wt * t[k] / t.n; agg.b += wt * bw / t.n; agg.n += wt;
      for (const [h, c] of Object.entries(t.how)) agg.how[h] = (agg.how[h] || 0) + wt * c / t.n;
      agg.stumps += wt * t.stumps / t.n; agg.pad += wt * t.pad / t.n; for (const [h, c] of Object.entries(t.prs)) agg.prs[h] = (agg.prs[h] || 0) + wt * c / t.n; agg.stMiss += wt * t.stMiss / t.n; for (const [h, c] of Object.entries(t.ck)) agg.ck[h] = (agg.ck[h] || 0) + wt * c / t.n; for (const [h, c] of Object.entries(t.mr)) agg.mr[h] = (agg.mr[h] || 0) + wt * c / t.n; for (const [h, c] of Object.entries(t.q)) agg.q[h] = (agg.q[h] || 0) + wt * c / t.n;
      for (const o of ['al', 'alW', 'alB']) for (const [h, c] of Object.entries(t[o])) agg[o][h] = (agg[o][h] || 0) + wt * c / t.n;
      console.log(`${DELIVS[t.di][1].padEnd(11)} ${(t.r / t.n).toFixed(2).padStart(6)} ${(100 * t.w / t.n).toFixed(1).padStart(5)}% ${(100 * bw / t.n).toFixed(1).padStart(7)}% ${(t.w ? 100 * bw / t.w : 0).toFixed(0).padStart(10)}%     ${(100 * t.b4 / t.n).toFixed(0).padStart(4)}% ${(100 * t.dot / t.n).toFixed(0).padStart(4)}%  ${side === 'ai' ? (100 * t.leave / t.n).toFixed(0) + '% ' + (100 * t.block / t.n).toFixed(0) + '%' : ''}`);
    }
    console.log(`${'ALL'.padEnd(11)} ${agg.r.toFixed(2).padStart(6)} ${(100 * agg.w).toFixed(1).padStart(5)}% ${(100 * agg.b).toFixed(1).padStart(7)}% ${(100 * agg.b / agg.w).toFixed(0).padStart(10)}%     ${(100 * agg.b4).toFixed(0).padStart(4)}% ${(100 * agg.dot).toFixed(0).padStart(4)}%   (1 out per ${(1 / agg.w).toFixed(0)} balls, bowled 1 per ${(1 / agg.b).toFixed(0)})`);
    console.log('how out (% of outs): ' + Object.entries(agg.how).sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} ${(100 * c / agg.w).toFixed(0)}%`).join(', '));
    console.log(`contact: ${Object.entries(agg.q).sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} ${(100 * c).toFixed(1)}%`).join(', ')} · pad hits ${(100 * agg.pad).toFixed(1)}% of balls · heading for the stumps ${(100 * agg.stumps).toFixed(0)}% of balls, missed ${(100 * agg.stMiss / agg.stumps).toFixed(0)}% of those · misses by reason: ${Object.entries(agg.mr).map(([h, c]) => `${h} ${(100 * c).toFixed(1)}%`).join(', ')}`);
    console.log('caught by contact (% of balls): ' + Object.entries(agg.ck).sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} ${(100 * c).toFixed(1)}%`).join(', '));
    console.log('pad hits (% of balls): ' + Object.entries(agg.prs).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([h, c]) => `${h} ${(100 * c).toFixed(2)}%`).join(', '));
    console.log('by arrival (share of balls · out/b · bowled/b): ' + Object.entries(agg.al).sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} ${(100 * c).toFixed(0)}% · ${(100 * (agg.alW[h] || 0) / c).toFixed(1)}% · ${(100 * (agg.alB[h] || 0) / c).toFixed(1)}%`).join(' | '));
  }
})();
