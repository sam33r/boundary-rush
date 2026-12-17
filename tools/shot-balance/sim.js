// Plays single balls through Boundary Rush's own code: the bowler runs in, the delivery is planned and bowled by the
// game, the harness "releases" a chosen stroke at a chosen timing error, and the game decides contact, carry,
// fielding, catches, running, LBW and bowled. Returns what the game's own scorer recorded.
'use strict';
const { loadGame } = require('./game.js');

const DT = 1 / 60;
const PACE = ['pace', 'outswing', 'inswing', 'bouncer', 'yorker', 'slower'];
const SPIN = ['legbreak', 'flightleg', 'googly', 'flipper', 'offbreak', 'flightoff', 'armball', 'carrom'];

function createSim(htmlPath, { diff = 2, conditions = 'mixed', patch = '', batter = '' } = {}) {
  const G = loadGame(htmlPath);
  if (patch) G(patch); // optional what-if change to the game's tables, for experiments
  G(`cfg.mode='nets';cfg.diff=${diff};cfg.run='auto';cfg.replays=false;cfg.ctl='sling';cfg.tmo='normal';cfg.opener=0;cfg.sound=false;startGame();`);
  // neutral batter and bowlers: no signature abilities, no favourite shots, average ratings, right-handed
  G(`(()=>{const p=lineup[0].p;Object.assign(p,{win:1,pow:1,spd:7.2,spec:[],ab:null,vp:1,vs:1,hand:1});
    globalThis.__bowlers={pace:Object.assign({},BOWLERS[0],{bab:null,acc:.77,sk:.75,m:1,habit:null,hb:null,side:'over',figs:{b:0,r:0,w:0}}),
     leg:Object.assign({},BOWLERS[2],{bab:null,acc:.75,sk:.75,habit:null,hb:null,side:'over',figs:{b:0,r:0,w:0}}),
     off:Object.assign({},BOWLERS[3],{bab:null,acc:.75,sk:.75,habit:null,hb:null,side:'over',figs:{b:0,r:0,w:0}})};
    // capture what the scorer records, and skip the cosmetic hold after each ball
    const fin=finish;globalThis.__last=null;finish=o=>{if(!globalThis.__last)globalThis.__last={o:Object.assign({},o),q:H?H.q:shot&&shot.missed?'miss':null,ev:H&&H.ev?H.ev.kind:null,drop:!!(H&&H.ev&&H.ev.drop),key:shot&&shot.key,dkey:D&&D.key,loose:D&&D.loose,len:shot&&shot.len,relx:shot&&shot.relx,padded:!!(D&&D.padded)};return fin(o)};
    // visual-only per-frame work that has no effect on outcomes
    updMini=()=>{};updHelper=()=>{};
    // optional fixed line (metres from middle stump at the stumps, + = off side), so one line can be measured at a time
    globalThis.__line=null;const pd=planDelivery;planDelivery=()=>{const P=pd();if(__line!=null&&!P.wide&&!P.loose){P.xtR=__line;P.xt=__line*hand}return P};
  })()`);
  // optional batter type from the game's squad archetypes (anc, hit, str, acc, fin, wk, wkh, ar, tail): its ratings and its
  // strong and weak shots, but still no signature ability, so the shot tables are what is measured
  if (batter) G(`(()=>{const t=BT[${JSON.stringify(batter)}];if(!t)throw new Error('no batter type ${batter}');
    Object.assign(lineup[0].p,{win:t.win,pow:t.pow,spd:t.spd,spec:t.spec.slice(),weak:t.weak.slice()})})()`);
  const cond = conditions;

  // one ball: bowler 'pace' | 'leg' | 'off', delivery key, stroke input {th (rad, + = off side), loft, block, pow}, timing error (s),
  // and optionally a fixed line at the stumps (metres from middle stump, + = off side; the batter's body is about 0.3 m to leg)
  function ball(bowler, dkey, input, err, line = null) {
    G(`(()=>{globalThis.__line=${line == null ? 'null' : +line};ends.bat=0;ends.bowl=1;NXT=null;lineup[0].out=null;nextIn=2;nextBall();state='between';stateT=5;
      if(BAT!==lineup[0].p||hand!==1)throw new Error('wrong batter');
      const b=__bowlers['${bowler}'];b.types=['${dkey}'];B=b;B.conf=0;B.lastR=null;B.hat=0;
      ${cond === 'mixed' ? 'rollConditions();' : `setConditions(${JSON.stringify(cond[0])},${JSON.stringify(cond[1])});`}
      setField(chooseField(),true);for(const f of fielders)if(!f.isBowler)f.obj.position.copy(f.home);
      wkts=0;dots=0;fire=0;streak=0;freeHit=false;nextFree=false;balls=6;
      const st=striker();st.b=12;st.conf=0;st.c0=0;mvT.x=mv.x=0;mvT.z=mv.z=0;
      globalThis.__last=null;globalThis.__ts=null;})()`);
    const inp = JSON.stringify(input);
    for (let i = 0; i < 2400; i++) {
      const r = G(`(()=>{if(__last)return 1;
        if(state==='delivery'&&D&&!shot&&!D.past){const fz=GZ+mvT.z-.78,pf=predictAt(fz);
          if(__ts==null&&pf.t-clock<.45){const s=${inp};const len=lenCat(),thR=s.block?0:hand*s.th,relxF=pf.x*hand-(GX+mvT.x),
            key=classify(thR,s.loft,s.block,len,pf.y,relxF),S=SHOTS[key],pc=predictAt(GZ+mvT.z+S.cz);__ts=pc.t-OFF()-(${err})}
          if(__ts!=null&&clock+${DT}>=__ts){const s=${inp};s.clockT=__ts;play(s)}}
        clock+=${DT};update(${DT},${DT});return __last?1:0})()`);
      if (r) break;
    }
    const L = G('__last');
    if (!L) return { stuck: true };
    return {
      r: L.o.r || 0, w: !!L.o.w, wide: !!L.o.wide, how: L.o.big, sub: L.o.sub,
      key: L.key, q: L.q, ev: L.ev, drop: L.drop, dkey: L.dkey, loose: L.loose, len: L.len, relx: L.relx,
    };
  }
  return { ball, G };
}

module.exports = { createSim, PACE, SPIN };
