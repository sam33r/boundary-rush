// Loads Boundary Rush's own game script (index.html) in Node with a stubbed browser, so the real batting,
// fielding and running code can be driven ball by ball without a screen. Rendering, sound and the DOM are
// replaced by inert stand-ins; everything that decides an outcome is the game's own code.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// An object that absorbs any property read, write or call: stands in for DOM nodes, canvases, audio and so on.
function makeStub() {
  const fn = function () {};
  let self;
  self = new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 0 : '');
      if (k === 'valueOf') return () => 0;
      if (k === 'toString') return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then' || k === 'catch') return () => self; // a promise that never settles
      if (k === 'length') return 0;
      if (k === 'hidden' || k === 'disabled' || k === 'checked') return false;
      if (k in t && typeof k === 'symbol') return t[k];
      return self;
    },
    set() { return true; },
    apply() { return self; },
    construct() { return self; },
    has() { return true; },
  });
  return self;
}

function loadGame(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  // the game's own inline script is the last <script> block without a src
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let src = blocks.sort((a, b) => b.length - a.length)[0];
  const hookAt = src.lastIndexOf('requestAnimationFrame(frame);');
  if (hookAt < 0) throw new Error('Could not find the game loop start in index.html');
  // a direct eval inside the game's block scope, so the harness can read and call its internals
  src = src.slice(0, hookAt) + 'globalThis.__BR=s=>eval(s);' + src.slice(hookAt);

  const THREE = require(path.join(__dirname, 'node_modules/three/build/three.js'));
  const stub = makeStub();
  // WebGL is not available in Node: an inert renderer
  const T = Object.assign({}, THREE, {
    WebGLRenderer: function () { return stub; },
  });
  const perf = { now: () => 0 };
  const ctx = {
    THREE: T,
    console,
    Math, JSON, Date, Object, Array, Number, String, Boolean, Symbol, Map, Set, WeakMap, Promise, Float32Array,
    Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Float64Array, Uint8ClampedArray, ArrayBuffer, DataView,
    Error, TypeError, RangeError, RegExp, Proxy, Reflect, Intl, Infinity, NaN, parseInt, parseFloat, isNaN, isFinite,
    encodeURIComponent, decodeURIComponent, atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
    performance: perf,
    document: stub, navigator: stub, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener: () => {}, removeEventListener: () => {},
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    AudioContext: stub, webkitAudioContext: stub, Image: stub, Audio: stub, fetch: () => new Promise(() => {}),
    getComputedStyle: () => stub, location: stub, history: stub, screen: stub, URL: stub, Blob: stub,
    ResizeObserver: stub, IntersectionObserver: stub, MutationObserver: stub, CustomEvent: stub, Event: stub,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'index.html' });
  if (typeof ctx.__BR !== 'function') throw new Error('Game did not start');
  return ctx.__BR;
}

module.exports = { loadGame };
