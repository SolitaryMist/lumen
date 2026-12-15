// Ember — an incense timer that burns down to ash.
// A bone-white stick held level in a clay block; the ember at its right end is the only amber on the page and it burns
// to the left, so the stick's remaining length reads like a progress bar. Ash builds out to the right of the ember as a
// chain of rigid links, sags under its own weight, opens at the first joint and breaks off once it is 44.2 u long.
// Smoke is three layers (soft haze, three main wisps, fine threads) on analytic paths whose emission-time terms run
// at whole multiples of 2π/7.5 s, so the plume repeats every 7.5 s.
// Press the stick to take hold of the ember and move it to set the time; a short press pauses or resumes; once it is
// burned out a press lights it again. ?demo plays the 7.5 s script live; ?rec steps the same script frame by frame.
// Every tuning value lives in the constants below.

// ---------- constants ----------
export const AMBER = '#FFB547', AMBER_CORE = '#FFE2B0';
const LAYOUT = {
  land: { bw: 720, bh: 432, br: 28, edge: 28, holder: { x: 72, y: 268, w: 44, h: 64, r: 8 }, y: 300, x0: 116, L: 520,
    stickD: 16, ashD: 17, joint: 8, brk: 44.2, stub: 10, smokeK: 1, read: { x: 692, y: 60, fs: 28 }, hit: { y0: 262, y1: 338, x1: 650 } },
  port: { bw: 360, bh: 440, br: 24, edge: 24, holder: { x: 24, y: 296, w: 36, h: 60, r: 8 }, y: 326, x0: 60, L: 270,
    stickD: 12, ashD: 13, joint: 6, brk: 34, stub: 8, smokeK: 0.8, read: { x: 336, y: 56, fs: 24 }, hit: { y0: 290, y1: 362, x1: 340 } },
};
export const COLOR = {
  stick: ['#F3EEE4', '#E6DFD2', '#A99F8E'], fiber: 'rgba(120,104,86,0.22)', char: '#3A2E26',
  holder: '#2E2924', holderTop: 'rgba(232,226,214,0.10)', shadow: 'rgba(0,0,0,0.30)',
  ash: ['#B0AAA2', '#8F8880', '#4A3F38'], seam: 'rgba(42,36,32,0.5)', smoke: [207, 199, 184], room: [255, 240, 222],
  dotOn: '#CFC8BC', dotOff: '#5A5248', read: '#E9E2D3', readEnd: '#8A8378',
};
// both modes open at p = 0.62 (frame 0); the normal mode snaps it to 5 s: 0.62 × 180 = 111.6 → 110 s
export const TIME = { max: 180, min: 15, start: Math.round(0.62 * 180 / 5) * 5, snap: 5, step: 15, key: 5, demoMax: 40 };
export const EMBER = { core: 10, pith: 4, glow: 26, jitter: [[20, 0.04], [37, 0.03]], paused: 0.45, endCore: 0.35, knockLift: 0.25, knockMs: 300 };
export const ROOM = { r: 300, l0: 0.012, l1: 0.050 };
export const ASH = { seed: 0x018e, sag: 0.0020, crackDeg: 14, crackWin: 0.9, crackEase: [0.5, 0, 0.9, 0.45], spin: 2.5, pivot: 0.04,
  g: 2000, burstAt: 0.28, grains: 7, grainR: [1.2, 2.4], grainVx: 22, grainVy: [10, 40], grainG: 400, grainFade: 0.32,
  maxPieces: 6, maxGrains: 24, knockGap: 0.08, dustPer100: 24, dustA: 0.35, dustLife: 0.4, overFade: 0.12 };
const LOOP = 7.5, W0 = 2 * Math.PI / LOOP;
export const SMOKE = { life: 3.75, v0: 40, acc: 7, laminar: 0.45, grow: 1.6,
  a1: 12, w1: 1.6, o1: 3 * W0, a2: 5, w2: 3.1, o2: 5 * W0, curl: 4, w3: 2.4, o3: 4 * W0, driftX: 2.2,
  haze: { n: 40, nM: 20, r0: 10, r1: 28, a: 0.045, spread: 14 },
  main: { n: 3, nM: 2, verts: 24, span: 1.2, w0: 2.6, w1: 4.4, a: 0.30, spread: 8 },
  thread: { n: 56, nM: 24, verts: 18, span: 0.9, w0: 1.1, w1: 1.1, a: 0.22, spread: 22 },
  pauseTau: 0.2, endTau: 0.66, reducedH: 80 };
export const SPRING = { w: 16, vMax: 420, tapU: 4, resumeMs: 160 };
export const CRACKLE = { seed: 0x018, rate: 2.6 };
// sound: peaks in dBFS, every event rendered once to a buffer and scaled to its peak (the soft limiter's small-signal gain is divided out)
export const SOUND = { crackle: -46, break: -24, grains: -40, knock: -34, tick: -38, sr: 48000, limit: 1.2 };
// the 7.5 s script (?demo and ?rec run the stick at TIME.demoMax): progress at t = 0, the knock and the move it starts
export const SCRIPT = { p0: (438 - 116) / 520, knockAt: 3.80, moveEnd: 4.40, pTo: (478.3 - 116) / 520, ease: [0.3, 0, 0.15, 1],
  crackles: [0.42, 0.88, 1.31, 1.97, 2.40, 3.05, 3.62, 4.10, 4.77, 5.31, 5.86, 6.28, 6.93, 7.21] };
export const REC = { fps: 30, frames: 225, dt: 1 / 120, w: 1920, h: 1080 };
export const COPY = { hint: 'Drag the ember to set the time', end: 'Time is up' };

// ---------- helpers ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, a).toFixed(4) + ')';
const mod = (x, m) => ((x % m) + m) % m;
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function xorshift(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const hash1 = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = t => ((ax * t + bx) * t + cx) * t, Y = t => ((ay * t + by) * t + cy) * t, dX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x; for (let i = 0; i < 8; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= (X(t) - x) / d; t = clamp(t, 0, 1); } return Y(t); };
}
const crackEase = bezier(...ASH.crackEase), moveEase = bezier(...SCRIPT.ease);
const fmt = s => { s = Math.max(0, Math.ceil(s - 1e-6)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

// ---------- page ----------
const BASE = 0.863, CAPTOP = 0.136;   // Inter at line-height 1: baseline and cap-top offsets in em
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = '@font-face{font-family:"Inter Var";src:url("' + FONT_URL + '") format("woff2");font-weight:100 900;font-display:block}' +
  '.em-root{position:absolute;inset:0;overflow:hidden;background:#0B0B0C;color:#E9E2D3;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif}' +
  '.em-page{position:absolute;inset:0;background-image:var(--em-grain);background-size:128px 128px;opacity:.03;pointer-events:none;z-index:4}' +
  '.em-stage{position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;visibility:hidden}' +
  '.em-stage.em-ready{visibility:visible}.em-device{position:relative}' +
  '.em-body{position:relative;overflow:hidden;isolation:isolate;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action: none;' +
  'background:linear-gradient(115deg,transparent 20%,rgba(255,255,255,.025) 34%,transparent 48%),linear-gradient(135deg,rgba(255,255,255,.045) 0%,transparent 42%),' +
  'radial-gradient(120% 120% at 100% 100%,rgba(0,0,0,.25),transparent 60%),linear-gradient(135deg,#1F1916,#14100E);' +
  'box-shadow:0 2px 6px rgba(0,0,0,.7),inset 0 -1px 0 rgba(0,0,0,.6);opacity:0;transition:opacity 160ms linear}' +
  '.em-ready .em-body{opacity:1}.em-still .em-body{transition:none}' +
  '.em-grain{position:absolute;inset:0;border-radius:inherit;background-image:var(--em-grain);background-size:128px 128px;opacity:.03;pointer-events:none;z-index:0}' +
  '.em-body::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;background:linear-gradient(160deg,rgba(255,255,255,.14),rgba(255,255,255,.03) 40%,rgba(255,255,255,.02));' +
  '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);pointer-events:none;z-index:6}' +
  '.em-shadow{position:absolute;left:11%;width:78%;pointer-events:none;background:radial-gradient(closest-side,rgba(0,0,0,.75),transparent);filter:blur(14px)}' +
  '.em-body canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;z-index:1}' +
  '.em-hit{position:absolute;z-index:3;outline:none;border-radius:12px}' +
  '.em-ring{position:absolute;z-index:4;pointer-events:none;box-shadow:0 0 0 2px rgba(232,230,225,.6);opacity:0}.em-focus .em-ring{opacity:1}' +
  '.em-label{position:absolute;z-index:3;line-height:1;white-space:nowrap;pointer-events:none}' +
  '.em-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:#8A8378}' +
  '.em-name{font-weight:500;letter-spacing:-.03em;color:#E9E2D3}' +
  '.em-no{font-size:13px;font-variant-numeric:tabular-nums;color:#8A8378}' +
  '.em-read{font-weight:500;font-variant-numeric:tabular-nums;color:' + COLOR.read + ';text-align:right;transition:color 160ms linear}' +
  '.em-read.em-end{color:' + COLOR.readEnd + '}' +
  '.em-dot{position:absolute;z-index:3;width:8px;height:8px;border-radius:50%;transform:translate(-50%,-50%);background:' + COLOR.dotOn + ';transition:background-color 160ms linear;pointer-events:none}' +
  '.em-dot.em-idle{background:' + COLOR.dotOff + '}' +
  '.em-hint{margin:24px 0 0;font-size:13px;line-height:1;color:#8A8A8A;transition:opacity 300ms ease-out}.em-hint.em-gone{opacity:0}' +
  '.em-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
  '.em-og .em-hint{display:none}' +
  '.em-card{background:radial-gradient(75% 95% at 50% 48%,#121010 0%,#0B0B0C 60%,#060606 100%)}' +
  '@media (prefers-reduced-motion: reduce){.em-body,.em-hint,.em-dot,.em-read{transition:none}}';
const TEMPLATE = '<div class="em-page"></div><div class="em-stage"><div class="em-device"><div class="em-shadow"></div><div class="em-body">' +
  '<div class="em-grain"></div><canvas aria-hidden="true"></canvas>' +
  '<span class="em-label em-brand">LUMEN</span><span class="em-label em-read" aria-hidden="true">00:00</span>' +
  '<div class="em-hit" tabindex="0" role="spinbutton" aria-label="Incense timer"></div><div class="em-ring"></div>' +
  '<span class="em-label em-name">Ember</span><i class="em-dot"></i><span class="em-label em-no">Nº 018</span>' +
  '<div class="em-sr" aria-live="polite"></div></div></div><p class="em-hint">' + COPY.hint + '</p></div>';
function grainTile() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128), r = xorshift(0x9e37);
  for (let i = 0; i < 128 * 128; i++) { const v = r() > 0.5 ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c.toDataURL();
}
// a fixed 64×64 tile of ±1-level noise laid over the canvas every frame (same tile each frame) against banding
function ditherTile() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), im = g.createImageData(64, 64), r = xorshift(0xd17);
  for (let i = 0; i < 64 * 64; i++) { const v = r() > 0.5 ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 3; }
  g.putImageData(im, 0, 0); return c;
}
function blobSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), im = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const d2 = ((x - 31.5) ** 2 + (y - 31.5) ** 2) / (32 * 32), i = (y * 64 + x) * 4;
    im.data[i] = COLOR.smoke[0]; im.data[i + 1] = COLOR.smoke[1]; im.data[i + 2] = COLOR.smoke[2]; im.data[i + 3] = Math.round(255 * Math.exp(-d2 * 4.5) * (d2 < 1 ? 1 : 0)); }
  g.putImageData(im, 0, 0); return c;
}

// ---------- mount ----------
export function mountEmber(host, opts = {}) {
  const rec = !!opts.rec, og = !!opts.og, card = !!opts.card, still = rec || og || card;
  const demo = rec || still || !!opts.demo;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.getElementById('em-style')) { const st = document.createElement('style'); st.id = 'em-style'; st.textContent = STYLE; document.head.appendChild(st); }
  const root = document.createElement('div');
  root.className = 'em-root' + (still ? ' em-og em-still' : '') + (og ? ' em-card' : '');
  root.innerHTML = TEMPLATE; host.appendChild(root);
  root.style.setProperty('--em-grain', 'url(' + grainTile() + ')');
  const $ = s => root.querySelector(s);
  const stage = $('.em-stage'), body = $('.em-body'), cv = $('canvas'), ctx = cv.getContext('2d'), hit = $('.em-hit'), ring = $('.em-ring');
  const readEl = $('.em-read'), nameEl = $('.em-name'), dotEl = $('.em-dot'), hintEl = $('.em-hint'), live = $('.em-sr'), shadowEl = $('.em-shadow');
  const dither = ditherTile(), blob = blobSprite();
  let ditherPat = null;
  const coarse = !still && (matchMedia('(pointer: coarse)').matches || innerWidth < 760);
  const NH = coarse ? SMOKE.haze.nM : SMOKE.haze.n, NM = coarse ? SMOKE.main.nM : SMOKE.main.n, NT = coarse ? SMOKE.thread.nM : SMOKE.thread.n;

  let Lyt = LAYOUT.land, u = 1, dpr = 1, nameW = 0, bodyRect = null;
  const tmax = () => demo ? TIME.demoMax : TIME.max;
  const rate = () => Lyt.L / tmax();               // u per second while burning
  const xOf = p => Lyt.x0 + Lyt.L * p;

  // ---------- state ----------
  let S;
  const HN = 512, hx = new Float32Array(HN), hs = new Float32Array(HN);   // ember x and smoke strength per sim step, for emission lookups
  function init() {
    const p0 = demo ? SCRIPT.p0 : TIME.start / TIME.max;
    S = { t: 0, step: 0, remaining: p0 * tmax(), lastSet: TIME.start, running: true, ended: false, held: false,
      tipX: xOf(p0), tipV: 0, target: xOf(p0), ash: Lyt.brk - 0.3 * rate(), crack: 0, glowLift: 0, smokeS: 1,
      pieces: [], grains: [], knockQ: [], holdUntil: -1, resumeAt: -1, dustAcc: 0, dustWin: 0, dustT: 0,
      r1: rng(ASH.seed), r2: xorshift(CRACKLE.seed), crackleI: 0, knocked: false, endT: -1, loopI: 0, gen: 0 };
    S.crack = crackOf(S.ash);
    for (let i = 0; i < HN; i++) { hx[i] = S.tipX; hs[i] = 1; }
  }
  function crackOf(ash) { if (reduced) return 0; const q = 1 - (Lyt.brk - ash) / rate() / ASH.crackWin; return q > 0 ? ASH.crackDeg * Math.PI / 180 * crackEase(q) : 0; }
  const pNow = () => clamp((S.tipX - Lyt.x0) / Lyt.L, 0, 1);

  // ---------- ash ----------
  function newPiece(x, y, len, ang, delay) {
    if (len < 0.5) return;
    if (S.pieces.length >= ASH.maxPieces) S.pieces[0].over = S.pieces[0].over || S.t;
    S.pieces[S.pieces.length] = { seed: S.gen * 31.7 + S.pieces.length * 5.3 + len, x, y, len, ang, t: -delay, w: ASH.spin, cx: 0, cy: 0, vx: 0, vy: 0, free: false, over: 0 };
  }
  function breakAsh() {   // at the first joint (stub): the far part falls
    const a = sagAt(Lyt.stub), x = S.tipX + Lyt.stub, y = Lyt.y - Lyt.ashD / 2 + a;
    newPiece(x, y, S.ash - Lyt.stub, Math.atan(2 * ASH.sag * Lyt.stub) + S.crack, 0);
    S.ash = Lyt.stub; S.crack = 0; S.gen++; sfx('break', x);
  }
  function knock() {     // knock the whole column off in 2–3 parts, 80 ms apart, far end first
    if (S.ash < 1) return 0;
    const n = S.ash > 28 ? 3 : 2, seg = S.ash / n;
    for (let k = 0; k < n; k++) {
      const s0 = S.ash - seg * (k + 1);
      newPiece(S.tipX + s0, Lyt.y - Lyt.ashD / 2 + sagAt(s0), seg, Math.atan(2 * ASH.sag * s0), k * ASH.knockGap);
      sched(k * ASH.knockGap, () => sfx('break', S.tipX + s0, k ? 0.5 : 1));
    }
    S.ash = 0; S.crack = 0; S.glowLift = 1; S.gen++; sfx('knock', S.tipX);
    return (n - 1) * ASH.knockGap;
  }
  const sagAt = s => (reduced ? 0 : ASH.sag) * s * s;
  function addGrain(g) { if (S.grains.length >= ASH.maxGrains) S.grains[0].over = S.grains[0].over || S.t; S.grains[S.grains.length] = g; }
  const timers = [];
  function sched(dt, fn) { if (dt <= 0) fn(); else timers[timers.length] = { at: S.t + dt, fn }; }

  // ---------- sim step ----------
  function step(dt) {
    S.t += dt; S.step++;
    for (let i = timers.length - 1; i >= 0; i--) if (S.t >= timers[i].at) { const f = timers[i].fn; timers.splice(i, 1); f(); }
    const r = rate();
    let burning = false;
    if (demo) {
      const tt = mod(S.t, LOOP);
      const li = Math.floor(S.t / LOOP + 1e-9);
      if (li > S.loopI) { const keepT = S.t, ks = S.step; init(); timers.length = 0; S.t = keepT; S.step = ks; S.loopI = li; for (let i = 0; i < HN; i++) hx[i] = S.tipX; }
      const pk = SCRIPT.p0 - SCRIPT.knockAt / tmax();
      if (tt >= SCRIPT.knockAt && tt < SCRIPT.moveEnd) {
        if (!S.knocked) { S.knocked = true; knock(); }
        const q = (tt - SCRIPT.knockAt) / (SCRIPT.moveEnd - SCRIPT.knockAt);
        const nx = xOf(mix(pk, SCRIPT.pTo, moveEase(q)));
        S.tipV = (nx - S.tipX) / dt; S.tipX = nx; S.remaining = pNow() * tmax();
      } else { burning = true; }
      const ci = SCRIPT.crackles.findIndex(c => c > tt - dt && c <= tt); if (ci >= 0) sfx('crackle', S.tipX, 0.4 + 0.6 * hash1(ci));
    } else {
      if (S.resumeAt >= 0 && S.t >= S.resumeAt) { S.resumeAt = -1; S.running = true; }
      burning = S.running && !S.ended && !S.held && S.resumeAt < 0 && Math.abs(S.target - S.tipX) < 0.5;
      if (!burning && !S.ended && (S.held || Math.abs(S.target - S.tipX) >= 0.5) && S.t >= S.holdUntil) {
        // the ember follows its target on a critically damped spring, capped at vMax
        const w = SPRING.w, prev = S.tipX;
        let a = w * w * (S.target - S.tipX) - 2 * w * S.tipV;
        S.tipV = clamp(S.tipV + a * dt, -SPRING.vMax, SPRING.vMax); S.tipX = clamp(S.tipX + S.tipV * dt, Lyt.x0, xOf(1));
        if (Math.abs(S.target - S.tipX) < 0.05 && Math.abs(S.tipV) < 1) { S.tipX = S.target; S.tipV = 0; }
        const dx = S.tipX - prev;
        if (dx < 0) dust(-dx, dt);   // moved left: the stick that is passed over turns to dust at the ember
        S.remaining = pNow() * tmax();
      }
      if (burning && S.r2() < CRACKLE.rate * dt) sfx('crackle', S.tipX, 0.4 + 0.6 * hash1(S.crackleI++));
    }
    if (burning) {
      S.remaining = Math.max(0, S.remaining - dt);
      const nx = xOf(S.remaining / tmax());
      S.ash += S.tipX - nx; S.tipX = nx; S.target = nx; S.tipV = -r;
      if (S.remaining <= 0 && !demo) { S.ended = true; S.running = false; S.endT = S.t; live.textContent = COPY.end; sfx('tick', S.tipX); }
      // the first joint opens over the last 0.9 s before the break
      S.crack = crackOf(S.ash);
      if (S.ash >= Lyt.brk - 1e-6) { if (reduced) { S.ash = Lyt.stub; S.gen++; sfx('break', S.tipX); } else breakAsh(); }
    }
    S.glowLift = Math.max(0, S.glowLift - dt / (EMBER.knockMs / 1000));
    // smoke strength follows the state (thins over 600 ms when paused, 2 s when burned out)
    const sT = S.ended ? 0 : (!demo && !S.running && !S.held && S.resumeAt < 0) ? 0.25 : 1;
    S.smokeS += (sT - S.smokeS) * (1 - Math.exp(-dt / (S.ended ? SMOKE.endTau : SMOKE.pauseTau)));
    const hi = mod(S.step, HN); hx[hi] = S.tipX; hs[hi] = S.smokeS;
    // falling ash
    for (const pc of S.pieces) {
      pc.t += dt; if (pc.t < 0) continue;
      if (!pc.free) {
        pc.ang += pc.w * dt;
        if (pc.t >= ASH.pivot) {   // leave the joint: centre of mass carries the rotation's velocity
          pc.free = true; const hl = pc.len / 2; pc.cx = pc.x + Math.cos(pc.ang) * hl; pc.cy = pc.y + Math.sin(pc.ang) * hl + Lyt.ashD / 2;
          pc.vx = -Math.sin(pc.ang) * hl * pc.w; pc.vy = Math.cos(pc.ang) * hl * pc.w;
        }
      } else { pc.vy += ASH.g * dt; pc.cx += pc.vx * dt; pc.cy += pc.vy * dt; pc.ang += pc.w * dt; }
      if (pc.t >= ASH.burstAt && !pc.burst) {
        pc.burst = true;
        const cx = pc.free ? pc.cx : pc.x + Math.cos(pc.ang) * pc.len / 2, cy = pc.free ? pc.cy : pc.y + Lyt.ashD / 2;
        for (let k = 0; k < ASH.grains; k++) {
          const f = (k + 0.5) / ASH.grains - 0.5;
          addGrain({ x: cx + Math.cos(pc.ang) * f * pc.len, y: cy + Math.sin(pc.ang) * f * pc.len, vx: (S.r1() * 2 - 1) * ASH.grainVx,
            vy: mix(ASH.grainVy[0], ASH.grainVy[1], S.r1()) + pc.vy * 0.15, r: mix(ASH.grainR[0], ASH.grainR[1], S.r1()), a: 1, life: ASH.grainFade, t: 0, over: 0 });
        }
        sfx('grains', cx);
      }
    }
    S.pieces = S.pieces.filter(pc => !pc.burst && !(pc.over && S.t - pc.over > ASH.overFade));
    for (const g of S.grains) { g.t += dt; g.vy += ASH.grainG * dt; g.x += g.vx * dt; g.y += g.vy * dt; }
    S.grains = S.grains.filter(g => g.t < g.life && !(g.over && S.t - g.over > ASH.overFade));
  }
  function dust(dx, dt) {
    S.dustAcc += dx * 0.8;
    if (S.t - S.dustT > 0.1) { S.dustT = S.t; S.dustWin = 0; }
    while (S.dustAcc >= 1 && S.dustWin < ASH.dustPer100) {
      S.dustAcc -= 1; S.dustWin++;
      addGrain({ x: S.tipX + S.r1() * 3, y: Lyt.y + (S.r1() - 0.5) * Lyt.stickD, vx: (S.r1() - 0.5) * 30, vy: -10 + S.r1() * 25, r: mix(0.8, 1.6, S.r1()), a: ASH.dustA, life: ASH.dustLife, t: 0, over: 0 });
    }
    if (S.dustWin >= ASH.dustPer100) S.dustAcc = 0;
  }

  // ---------- smoke ----------
  const sp = { x: 0, y: 0 };
  function path(te, a, spread, j) {   // offset from the emission point (u, y up)
    const g = sstep(SMOKE.laminar, SMOKE.laminar + SMOKE.grow, a), amp = g * (0.4 + 0.6 * a);
    let x = amp * (SMOKE.a1 * Math.sin(SMOKE.w1 * a - SMOKE.o1 * te) + SMOKE.a2 * Math.sin(SMOKE.w2 * a - SMOKE.o2 * te + 1.3));
    const c = SMOKE.curl * g * g * a;
    x += c * Math.cos(SMOKE.w3 * a - SMOKE.o3 * te) + SMOKE.driftX * a * a + j * spread * Math.pow(a / SMOKE.life, 1.2);
    const y = SMOKE.v0 * a + 0.5 * SMOKE.acc * a * a + c * Math.sin(SMOKE.w3 * a - SMOKE.o3 * te);
    sp.x = x; sp.y = y * Lyt.smokeK; return sp;
  }
  // slot k of n emits at te = (m·n + k)·P with P = life / n; returns the current te for the slot
  const slotTe = (k, n) => { const P = SMOKE.life / n, m = Math.floor((S.t / P - k) / n); return (m * n + k) * P; };
  const hist = te => { const i = mod(Math.round(te / REC.dt), HN); return i; };
  const jitterOf = (te, n) => hash1(mod(Math.round(te / (SMOKE.life / n)), 2 * n) + n * 7.13) * 2 - 1;   // repeats every 7.5 s
  function drawSmoke() {
    const life = SMOKE.life, Y = Lyt.y - 4;
    if (reduced) {   // one still soft cloud above the ember
      const h = SMOKE.reducedH * Lyt.smokeK; ctx.globalAlpha = 0.16 * S.smokeS;
      ctx.drawImage(blob, S.tipX - h * 0.45, Y - h * 1.15, h * 0.9, h); ctx.globalAlpha = 1; return 1;
    }
    let count = 0;
    // layer 1: haze clumps
    for (let k = 0; k < NH; k++) {
      const te = slotTe(k, NH), a = S.t - te; if (a < 0 || a >= life) continue;
      const hi = hist(te), q = path(te, a, SMOKE.haze.spread, jitterOf(te, NH));
      const al = SMOKE.haze.a * Math.sin(Math.PI * Math.min(a / 0.6, 1) / 2) * Math.pow(1 - a / life, 1.5) * hs[hi];
      if (al < 0.002) continue;
      const rr = SMOKE.haze.r0 + SMOKE.haze.r1 * (a / life);
      ctx.globalAlpha = al * 2.2; ctx.drawImage(blob, hx[hi] + q.x - rr, Y - q.y - rr, rr * 2, rr * 2); count++;
    }
    ctx.globalAlpha = 1;
    count += lines(SMOKE.thread, NT, Y); count += lines(SMOKE.main, NM, Y);
    return count;
  }
  const PX = new Float32Array(64), PY = new Float32Array(64), PW = new Float32Array(64), PA = new Float32Array(64);
  function lines(L, n, Y) {
    const life = SMOKE.life; let c = 0;
    for (let k = 0; k < n; k++) {
      const te = slotTe(k, n), a = S.t - te; if (a <= 0 || a >= life) continue;
      const hi = hist(te), ox = hx[hi], s = hs[hi], j = jitterOf(te, n); if (s < 0.01) continue;
      const V = L.verts, a0 = Math.max(0, a - L.span);
      for (let v = 0; v < V; v++) {
        const av = mix(a0, a, v / (V - 1)), q = path(te, av, L.spread, j);
        PX[v] = ox + q.x; PY[v] = Y - q.y;
        const f = av / life;
        PW[v] = L === SMOKE.main ? L.w0 + L.w1 * Math.pow(f, 0.6) : L.w0 + L.w1 * f;
        PA[v] = L.a * Math.pow(1 - f, 1.5) * sstep(0, 0.25, av) * s * Math.pow(v / (V - 1), 0.7);
      }
      // narrow filled polygons, a few vertices per chunk so the alpha can taper along the line
      const CH = 6;
      for (let v0 = 0; v0 < V - 1; v0 += CH - 1) {
        const v1 = Math.min(V - 1, v0 + CH - 1), am = PA[(v0 + v1) >> 1]; if (am < 0.003) continue;
        ctx.fillStyle = rgba(COLOR.smoke, am); ctx.beginPath();
        for (let v = v0; v <= v1; v++) { const [nx, ny] = nrm(v, V); ctx.lineTo(PX[v] + nx * PW[v] / 2, PY[v] + ny * PW[v] / 2); }
        for (let v = v1; v >= v0; v--) { const [nx, ny] = nrm(v, V); ctx.lineTo(PX[v] - nx * PW[v] / 2, PY[v] - ny * PW[v] / 2); }
        ctx.closePath(); ctx.fill();
      }
      c++;
    }
    return c;
  }
  const NR = [0, 0];
  function nrm(v, V) { const a = Math.max(0, v - 1), b = Math.min(V - 1, v + 1); let dx = PX[b] - PX[a], dy = PY[b] - PY[a]; const l = Math.hypot(dx, dy) || 1; NR[0] = -dy / l; NR[1] = dx / l; return NR; }

  // ---------- draw ----------
  // fibre specks: short tapered flecks of uneven length, width, tilt and strength (seeded, so every run is the same)
  const FIBERS = (() => { const r = rng(0x5bec); return Array.from({ length: 46 }, () => ({ fx: r(), fy: r(), len: r() < 0.3 ? 1.2 + r() * 1.3 : 3 + r() * 6,
    tilt: (r() - 0.5) * 0.3, w: 0.5 + r() * 0.8, a: 0.10 + r() * 0.16, bend: (r() - 0.5) * 0.8 })); })();
  let lastSmoke = 0, bgc = null, bgTip = -1;
  function paintRoom(tip, p) {
    if (still || !bgc || bgc.width !== cv.width || bgc.height !== cv.height) { bgc = document.createElement('canvas'); bgc.width = cv.width; bgc.height = cv.height; ditherPat = null; }
    const g = bgc.getContext('2d'); bgTip = tip;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, bgc.width, bgc.height);
    g.setTransform(u * dpr, 0, 0, u * dpr, 0, 0);
    const L = ROOM.l0 + ROOM.l1 * p, rg = g.createRadialGradient(tip, Lyt.y, 0, tip, Lyt.y, ROOM.r);
    rg.addColorStop(0, rgba(COLOR.room, L)); rg.addColorStop(1, rgba(COLOR.room, 0));
    g.fillStyle = rg; g.fillRect(0, 0, Lyt.bw, Lyt.bh);
    g.setTransform(1, 0, 0, 1, 0, 0); ditherPat = ditherPat || g.createPattern(dither, 'repeat'); g.fillStyle = ditherPat; g.fillRect(0, 0, bgc.width, bgc.height);
  }
  function draw() {
    const W = Lyt.bw, H = Lyt.bh, Y = Lyt.y, D = Lyt.stickD, p = pNow(), tip = S.tipX;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(u * dpr, 0, 0, u * dpr, 0, 0);
    // room light (warm white, dims as the stick burns down) and the static dither, cached until the ember moves 0.5 u
    if (!bgc || bgc.width !== cv.width || bgc.height !== cv.height || Math.abs(bgTip - tip) > 0.5) paintRoom(tip, p);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(bgc, 0, 0); ctx.setTransform(u * dpr, 0, 0, u * dpr, 0, 0);
    lastSmoke = drawSmoke();
    // stick with its shadow
    const x0 = Lyt.x0;
    if (tip > x0 + 0.3) {
      // shadow: offset 7 u, 6 u soft edge, drawn as a gradient band
      const shg = ctx.createLinearGradient(0, Y - D / 2 + 1, 0, Y + D / 2 + 13);
      shg.addColorStop(0, 'rgba(0,0,0,0)'); shg.addColorStop(0.35, COLOR.shadow); shg.addColorStop(0.65, COLOR.shadow); shg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shg; ctx.fillRect(x0, Y - D / 2 + 1, tip - x0 - 2, D + 12);
      const sg = ctx.createLinearGradient(0, Y - D / 2, 0, Y + D / 2);
      sg.addColorStop(0, COLOR.stick[0]); sg.addColorStop(0.2, COLOR.stick[0]); sg.addColorStop(0.32, COLOR.stick[1]); sg.addColorStop(0.85, COLOR.stick[1]); sg.addColorStop(1, COLOR.stick[2]);
      ctx.fillStyle = sg; ctx.fillRect(x0, Y - D / 2, tip - x0, D);
      ctx.fillStyle = COLOR.fiber;
      const minW = 2 / (u * dpr);
      for (const f of FIBERS) {
        const x = x0 + f.fx * Lyt.L; if (x + f.len > tip - 12) continue;
        const y = Y - D / 2 + 2.5 + f.fy * (D - 5), w = Math.max(minW, f.w), ex = x + f.len, ey = y + f.tilt * f.len, mx = (x + ex) / 2, my = (y + ey) / 2 + f.bend;
        ctx.fillStyle = 'rgba(120,104,86,' + f.a.toFixed(3) + ')'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(mx, my - w / 2); ctx.lineTo(ex, ey); ctx.lineTo(mx, my + w / 2); ctx.closePath(); ctx.fill();
      }
      // charred band: 6 u of char at the ember, easing back to bone over the next 6 u
      const cw = Math.min(12, tip - x0), cg = ctx.createLinearGradient(tip - 12, 0, tip, 0);
      cg.addColorStop(0, 'rgba(58,46,38,0)'); cg.addColorStop(0.5, COLOR.char); cg.addColorStop(1, COLOR.char);
      ctx.fillStyle = cg; ctx.fillRect(tip - cw, Y - D / 2, cw, D);
    }
    // clay block
    const hb = Lyt.holder;
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.roundRect(hb.x + 1, hb.y + 5, hb.w, hb.h, hb.r + 2); ctx.fill();
    ctx.fillStyle = COLOR.holder; ctx.beginPath(); ctx.roundRect(hb.x, hb.y, hb.w, hb.h, hb.r); ctx.fill();
    ctx.fillStyle = COLOR.holderTop; ctx.fillRect(hb.x + hb.r * 0.6, hb.y, hb.w - hb.r * 1.2, 1);
    // ash
    if (S.ash > 0.3) drawAsh();
    for (const pc of S.pieces) {
      if (pc.t < 0) { drawChain(pc.x, pc.y, pc.len, pc.ang, 1, pc.seed); continue; }
      const al = pc.over ? 1 - (S.t - pc.over) / ASH.overFade : 1;
      if (pc.free) { ctx.save(); ctx.translate(pc.cx, pc.cy); ctx.rotate(pc.ang); drawLinks(-pc.len / 2, -Lyt.ashD / 2, pc.len, al, pc.seed); ctx.restore(); }
      else drawChain(pc.x, pc.y, pc.len, pc.ang, al, pc.seed);
    }
    for (const g of S.grains) {
      const al = g.a * (1 - g.t / g.life) * (g.over ? Math.max(0, 1 - (S.t - g.over) / ASH.overFade) : 1);
      ctx.fillStyle = 'rgba(150,143,135,' + al.toFixed(3) + ')'; const r = Math.max(g.r, 1 / (u * dpr));
      ctx.beginPath(); ctx.arc(g.x, g.y, r, 0, Math.PI * 2); ctx.fill();
    }
    // the ember: the only amber on the page
    const ex = S.ended ? x0 : tip;
    let ga = S.ended ? 0 : (demo || S.running || S.held || S.resumeAt >= 0) ? 1 : EMBER.paused;
    if (!reduced) for (const [f, k] of EMBER.jitter) ga *= 1 + k * Math.sin(2 * Math.PI * f * S.t / LOOP);
    ga *= 1 + EMBER.knockLift * S.glowLift;
    if (ga > 0.003) {
      const R = EMBER.glow, eg = ctx.createRadialGradient(ex, Y, 0, ex, Y, R);
      eg.addColorStop(0, 'rgba(255,181,71,' + (0.22 * ga).toFixed(4) + ')'); eg.addColorStop(0.6, 'rgba(255,181,71,' + (0.08 * ga).toFixed(4) + ')'); eg.addColorStop(1, 'rgba(255,181,71,0)');
      ctx.fillStyle = eg; ctx.fillRect(ex - R, Y - R, R * 2, R * 2);
    }
    ctx.globalAlpha = S.ended ? EMBER.endCore : 1;
    ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(ex, Y, EMBER.core / 2, 0, Math.PI * 2); ctx.fill();
    if (!S.ended) { ctx.fillStyle = AMBER_CORE; ctx.beginPath(); ctx.arc(ex, Y, EMBER.pith / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    // labels
    readEl.textContent = fmt(S.remaining);
    readEl.classList.toggle('em-end', S.ended);
    dotEl.classList.toggle('em-idle', S.ended || (!demo && !S.running && !S.held && S.resumeAt < 0));
  }
  // attached column: stub from the ember to the first joint, then the far part turned by the crack about the joint's top edge
  function drawAsh() {
    const tip = S.tipX, top = Lyt.y - Lyt.ashD / 2;
    const st = Math.min(S.ash, Lyt.stub);
    drawSagged(tip, top, 0, st, 0, 1);
    if (S.ash > Lyt.stub) {
      const jx = tip + Lyt.stub, jy = top + sagAt(Lyt.stub);
      ctx.save(); ctx.translate(jx, jy); ctx.rotate(S.crack); ctx.translate(-jx, -jy);
      drawSagged(tip, top, Lyt.stub, S.ash, 0, 1); ctx.restore();
    }
  }
  // one sagging stretch [s0, s1] of the column, with link seams fixed in the world (measured back from the free end)
  // one sagging stretch [s0, s1] of the column. Link seams are fixed in the world (measured back from the free end);
  // every link gets its own slightly uneven top and bottom edge and a small shift in grey, seeded by its place and the break count
  function drawSagged(tip, top, s0, s1, _, al) {
    const D = Lyt.ashD, off = mod(Lyt.brk - Lyt.stub, Lyt.joint), J = Lyt.joint;
    const g = ctx.createLinearGradient(0, top, 0, top + D + sagAt(S.ash));
    g.addColorStop(0, COLOR.ash[0]); g.addColorStop(0.5, COLOR.ash[1]); g.addColorStop(1, COLOR.ash[2]);
    const cuts = [s1]; for (let s = S.ash - off; s > s0 + 0.05; s -= J) if (s < s1 - 0.05) cuts[cuts.length] = s; cuts[cuts.length] = s0;
    ctx.globalAlpha = al;
    for (let i = 0; i < cuts.length - 1; i++) {
      const b = cuts[i], a = cuts[i + 1], id = Math.floor((S.ash - off - (a + b) / 2) / J) + 1, seed = id * 13.7 + S.gen * 101.3;
      const eT = (hash1(seed) - 0.5) * 0.9, eB = (hash1(seed + 3.1) - 0.5) * 1.1, n = Math.max(2, Math.ceil((b - a) / 1.5));
      const rag = (sv, k) => (hash1(Math.round((S.ash - sv) * 2) * 3.3 + S.gen * 17 + k) - 0.5) * 0.5;
      ctx.beginPath();
      for (let j = 0; j <= n; j++) { const sv = mix(a, b, j / n); ctx.lineTo(tip + sv, top + sagAt(sv) + eT + rag(sv, 0)); }
      if (b >= S.ash - 0.01) { const er = Math.min(2.5, (b - a) / 2), yy = top + sagAt(b); ctx.lineTo(tip + b + er * 0.6, yy + er * 0.6 + eT); ctx.lineTo(tip + b + er * 0.6, yy + D - er * 0.6 + eB); }
      for (let j = n; j >= 0; j--) { const sv = mix(a, b, j / n); ctx.lineTo(tip + sv, top + D + sagAt(sv) + eB + rag(sv, 1)); }
      ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      const t = hash1(seed + 7.7) - 0.5;
      ctx.fillStyle = t > 0 ? 'rgba(255,250,240,' + (t * 0.10).toFixed(3) + ')' : 'rgba(20,16,14,' + (-t * 0.14).toFixed(3) + ')'; ctx.fill();
    }
    // seams
    ctx.fillStyle = COLOR.seam;
    for (let s = S.ash - off; s > s0 + 0.4; s -= J) { if (s >= s1 - 0.4) continue; const yy = top + sagAt(s); ctx.fillRect(tip + s - 0.4, yy, 0.8, D); }
    // fine grain, about ±3 %
    const r = rng(0xa5 + S.gen);
    for (let k = 0, s = S.ash - 1.5; s > s0 && k < 60; k++, s -= 1.7) {
      if (s > s1) continue; const v = r(), yy = top + sagAt(s) + 1.5 + r() * (D - 3);
      ctx.fillStyle = v > 0.5 ? 'rgba(255,250,240,0.035)' : 'rgba(20,16,14,0.05)'; ctx.fillRect(tip + s, yy, 1, 1);
    }
    ctx.globalAlpha = 1;
  }
  function drawChain(x, y, len, ang, al, seed) { ctx.save(); ctx.translate(x, y); ctx.rotate(ang); drawLinks(0, 0, len, al, seed); ctx.restore(); }
  function drawLinks(x, y, len, al, seed = 0) {
    const D = Lyt.ashD, J = Lyt.joint, g = ctx.createLinearGradient(0, y, 0, y + D);
    g.addColorStop(0, COLOR.ash[0]); g.addColorStop(0.5, COLOR.ash[1]); g.addColorStop(1, COLOR.ash[2]);
    ctx.globalAlpha = Math.max(0, al);
    for (let s = 0, k = 0; s < len - 0.05; s += J, k++) {
      const e = Math.min(len, s + J), h = seed + k * 13.7, eT = (hash1(h) - 0.5) * 0.9, eB = (hash1(h + 3.1) - 0.5) * 1.1;
      ctx.beginPath(); ctx.moveTo(x + s, y + eT); ctx.lineTo(x + e, y + eT * 0.6); ctx.lineTo(x + e, y + D + eB * 0.6); ctx.lineTo(x + s, y + D + eB); ctx.closePath();
      ctx.fillStyle = g; ctx.fill();
      const t = hash1(h + 7.7) - 0.5; ctx.fillStyle = t > 0 ? 'rgba(255,250,240,' + (t * 0.10).toFixed(3) + ')' : 'rgba(20,16,14,' + (-t * 0.14).toFixed(3) + ')'; ctx.fill();
    }
    ctx.fillStyle = COLOR.seam; for (let s = J; s < len - 0.5; s += J) ctx.fillRect(x + s - 0.4, y, 0.8, D);
    ctx.globalAlpha = 1;
  }


  // ---------- sound: each event rendered once (xorshift noise through simple filters), scaled to its peak ----------
  let audio = null, soundOn = true;
  const SR = SOUND.sr, dB = d => Math.pow(10, d / 20), LIMIT0 = SOUND.limit / Math.tanh(SOUND.limit);
  function biquad(type, f, q) {   // RBJ cookbook
    const w = 2 * Math.PI * f / SR, al = Math.sin(w) / (2 * q), c = Math.cos(w);
    let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  }
  function render(kind, seed) {
    const r = xorshift(seed), nz = () => r() * 2 - 1;
    let n, f;
    if (kind === 'crackle') { n = Math.round(0.006 * SR); const bp = biquad('bp', 4200, 1.0); f = i => bp(nz()) * Math.sin(Math.PI * i / n); }
    else if (kind === 'break') { n = Math.round(0.25 * SR); const bp = biquad('bp', 1800, 1.2);
      f = i => { const t = i / SR; return bp(nz()) * Math.exp(-t / 0.004) * 0.75 + Math.sin(2 * Math.PI * 220 * t) * Math.exp(-t / 0.04) * 0.5; }; }
    else if (kind === 'grains') { n = Math.round(0.08 * SR); const hp = biquad('hp', 2400, 0.7); f = i => hp(nz()) * Math.pow(1 - i / n, 2); }
    else if (kind === 'knock') { n = Math.round(0.6 * SR); const bp = biquad('bp', 900, 0.7); f = i => { const t = i / SR; return bp(nz()) * (t < 0.25 ? Math.sin(Math.PI / 2 * t / 0.25) : Math.cos(Math.PI / 2 * (t - 0.25) / 0.35)); }; }
    else { n = Math.round(0.005 * SR); const bp = biquad('bp', 2100, 1.4); f = i => bp(nz()) * Math.sin(Math.PI * i / n); }
    const d = new Float32Array(n); let pk = 0; for (let i = 0; i < n; i++) { d[i] = f(i); pk = Math.max(pk, Math.abs(d[i])); }
    const k = dB(SOUND[kind]) / LIMIT0 / (pk || 1); for (let i = 0; i < n; i++) d[i] *= k;
    return d;
  }
  function ensureAudio() {
    if (audio || still) return audio;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    let ac0; try { ac0 = new AC({ sampleRate: SR }); } catch { ac0 = new AC(); }
    const ac = ac0, out = ac.createGain(), lim = ac.createWaveShaper();
    const curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(SOUND.limit * x) / Math.tanh(SOUND.limit); }
    lim.curve = curve; out.gain.value = soundOn ? 1 : 0; out.connect(lim); lim.connect(ac.destination);
    const buf = {};
    for (const k of ['break', 'grains', 'knock', 'tick']) { const d = render(k, 0x018 + k.length); const b = ac.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); buf[k] = b; }
    buf.crackle = [0, 1, 2, 3, 4, 5].map(i => { const d = render('crackle', 0x018 + i * 977); const b = ac.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); return b; });
    audio = { ac, out, buf }; return audio;
  }
  let crackN = 0;
  function sfx(kind, x, gain = 1) {
    if (!audio || !soundOn || quiet) return; const A = audio, ac = A.ac;
    const s = ac.createBufferSource(); s.buffer = kind === 'crackle' ? A.buf.crackle[crackN++ % 6] : A.buf[kind];
    const pan = clamp(0.6 * (x * 720 / Lyt.bw - 360) / 260, -1, 1);
    const gl = ac.createGain(), gr = ac.createGain(), mg = ac.createChannelMerger(2);
    gl.gain.value = gain * Math.min(1, 1 - pan); gr.gain.value = gain * Math.min(1, 1 + pan);   // balance law: the centre keeps the full peak
    s.connect(gl); s.connect(gr); gl.connect(mg, 0, 0); gr.connect(mg, 0, 1); mg.connect(A.out); s.start();
  }
  let quiet = true;

  // ---------- layout ----------
  function layout() {
    let vw, vh;
    if (rec) { vw = REC.w; vh = REC.h; } else { const r = host.getBoundingClientRect(); vw = r.width || innerWidth; vh = r.height || innerHeight; }
    const portrait = card || (!still && vw < 600 && vh > vw);
    Lyt = portrait ? LAYOUT.port : LAYOUT.land;
    if (rec) u = (vh * 0.8) / Lyt.bh;
    else if (og) u = 7 / 6;
    else { u = Math.min(720, vw * 0.92) / Lyt.bw; u = Math.min(u, (vh * (portrait ? 0.78 : 0.84)) / Lyt.bh); }
    dpr = rec ? 1 : Math.min(2, devicePixelRatio || 1);
    if (rec) Object.assign(root.style, { width: vw + 'px', height: vh + 'px', right: 'auto', bottom: 'auto' });
    const px = v => (v * u).toFixed(3) + 'px';
    Object.assign(body.style, { width: px(Lyt.bw), height: px(Lyt.bh), borderRadius: px(Lyt.br) });
    Object.assign(shadowEl.style, { height: px(22), top: 'calc(100% - ' + px(5) + ')' });
    cv.width = Math.round(Lyt.bw * u * dpr); cv.height = Math.round(Lyt.bh * u * dpr); ditherPat = null;
    const e = Lyt.edge * u;
    Object.assign($('.em-brand').style, { left: e + 'px', top: (e - CAPTOP * 13) + 'px' });
    const nfs = clamp(32 * u, 22, 32);
    Object.assign(nameEl.style, { left: e + 'px', fontSize: nfs + 'px', bottom: (e - (1 - BASE) * nfs) + 'px' });
    Object.assign($('.em-no').style, { right: e + 'px', bottom: (e - (1 - BASE) * 13) + 'px' });
    const rfs = Math.max(16, Lyt.read.fs * u);
    Object.assign(readEl.style, { right: ((Lyt.bw - Lyt.read.x) * u) + 'px', top: (Lyt.read.y * u - BASE * rfs) + 'px', fontSize: rfs + 'px' });
    nameW = nameEl.getBoundingClientRect().width;
    Object.assign(dotEl.style, { left: (e + nameW + 14 * u) + 'px', top: ((Lyt.bh - Lyt.edge - 11) * u) + 'px', width: (8 * u) + 'px', height: (8 * u) + 'px' });
    const h = Lyt.hit;
    Object.assign(hit.style, { left: px(Lyt.x0), top: px(h.y0), width: px(h.x1 - Lyt.x0), height: px(h.y1 - h.y0) });
    const sy = Lyt.y - Lyt.stickD / 2;
    Object.assign(ring.style, { left: (Lyt.x0 * u - 3) + 'px', top: (sy * u - 3) + 'px', width: (Lyt.L * u + 6) + 'px', height: (Lyt.stickD * u + 6) + 'px', borderRadius: '12px' });
  }

  // ---------- input ----------
  const drag = { id: null, x0: 0, t0: 0, moved: false, onStick: false, wasEnded: false, knockDone: false };
  const toU = e => { const r = body.getBoundingClientRect(); return [(e.clientX - r.left) / u, (e.clientY - r.top) / u]; };
  function unlock() { const A = ensureAudio(); if (A && A.ac.state === 'suspended') A.ac.resume(); }
  let hinted = false;
  function firstUse() { if (hinted) return; hinted = true; hintEl.classList.add('em-gone'); }
  function onDown(e) {
    if (still || demo) return; unlock(); firstUse();
    const [x, y] = toU(e), h = Lyt.hit;
    drag.id = e.pointerId; drag.x0 = x; drag.t0 = performance.now(); drag.moved = false; drag.knockDone = false;
    drag.onStick = x >= Lyt.x0 - 10 && x <= h.x1 && y >= h.y0 && y <= h.y1;
    body.setPointerCapture(e.pointerId);
  }
  function onMove(e) {
    if (drag.id !== e.pointerId) return;
    const [x] = toU(e);
    if (!drag.moved && drag.onStick && Math.abs(x - drag.x0) > SPRING.tapU) {
      drag.moved = true; drag.wasEnded = S.ended; S.held = true; S.ended = false; S.resumeAt = -1; live.textContent = '';
    }
    if (!drag.moved) return;
    const tx = clamp(x, Lyt.x0, xOf(1));
    if (tx > S.tipX + 1 && !drag.knockDone) { drag.knockDone = true; const d = knock(); S.holdUntil = S.t + d; }
    S.target = tx;
  }
  function onUp(e) {
    if (drag.id !== e.pointerId) return; drag.id = null;
    if (drag.moved) {
      S.held = false;
      const s = clamp(Math.round(((S.target - Lyt.x0) / Lyt.L * TIME.max) / TIME.snap) * TIME.snap, TIME.min, TIME.max);
      S.target = xOf(s / TIME.max); S.lastSet = s; S.running = false; S.resumeAt = S.t + SPRING.resumeMs / 1000;
      if (drag.wasEnded) S.glowLift = 1;
      aria();
    } else if (performance.now() - drag.t0 < 500) toggle();
  }
  function toggle() {
    if (S.ended) { S.ended = false; live.textContent = ''; S.ash = 0; S.target = xOf(S.lastSet / TIME.max); S.running = false; S.resumeAt = S.t + 0.05; S.glowLift = 1; sfx('knock', S.tipX); }
    else S.running = !S.running;
    aria();
  }
  function setBy(sec) {
    const s = clamp(sec, TIME.min, TIME.max);
    if (xOf(s / TIME.max) > S.tipX + 0.5) knock();
    S.ended = false; live.textContent = ''; S.target = xOf(s / TIME.max); S.remaining = s; S.lastSet = s; aria();
  }
  body.addEventListener('pointerdown', onDown); body.addEventListener('pointermove', onMove);
  body.addEventListener('pointerup', onUp); body.addEventListener('pointercancel', onUp);
  hit.addEventListener('focus', () => body.classList.add('em-focus')); hit.addEventListener('blur', () => body.classList.remove('em-focus'));
  hit.addEventListener('keydown', e => {
    if (still || demo) return; unlock(); firstUse();
    const k = e.key, cur = Math.ceil(S.remaining);
    if (k === ' ' || k === 'Enter') { e.preventDefault(); toggle(); return; }
    const m = { ArrowRight: TIME.key, ArrowUp: TIME.key, ArrowLeft: -TIME.key, ArrowDown: -TIME.key, PageUp: TIME.step, PageDown: -TIME.step }[k];
    if (m) { e.preventDefault(); setBy(cur + m); }
    if (k === 'Home') { e.preventDefault(); setBy(TIME.min); } if (k === 'End') { e.preventDefault(); setBy(TIME.max); }
  });
  function aria() {
    const s = Math.ceil(S.remaining);
    hit.setAttribute('aria-valuemin', String(TIME.min)); hit.setAttribute('aria-valuemax', String(demo ? TIME.demoMax : TIME.max));
    hit.setAttribute('aria-valuenow', String(s)); hit.setAttribute('aria-valuetext', fmt(s) + ' left');
  }
  if (opts.soundEl) opts.soundEl.addEventListener('click', () => {
    soundOn = !soundOn; opts.soundEl.setAttribute('aria-pressed', String(soundOn)); opts.soundEl.querySelector('b').textContent = soundOn ? 'On' : 'Off';
    const A = ensureAudio(); if (A) { if (A.ac.state === 'suspended') A.ac.resume(); A.out.gain.setTargetAtTime(soundOn ? 1 : 0, A.ac.currentTime, 0.02); }
  });
  if (demo && !still) body.addEventListener('pointerdown', unlock);

  // ---------- run ----------
  let raf = 0, acc = 0, last = 0, frames = 0, fpsT = 0, fps = 0, ready = null;
  function frame(n) { quiet = true; init(); timers.length = 0; const N = Math.round(n / REC.fps / REC.dt); for (let i = 0; i < N; i++) step(REC.dt); draw(); aria();
    return { frame: n, t: n / REC.fps, p: pNow(), tipX: S.tipX, ashLen: S.ash, crackDeg: S.crack * 180 / Math.PI, pieces: S.pieces.length, grains: S.grains.length, light: ROOM.l0 + ROOM.l1 * pNow(), smoke: lastSmoke, read: fmt(S.remaining) }; }
  const start = () => {
    layout(); init(); aria();
    if (still) { frame(0); stage.classList.add('em-ready'); window.__emberReady = true; return; }
    quiet = false; draw(); stage.classList.add('em-ready');
    const loop = now => {
      raf = requestAnimationFrame(loop);
      if (!last) last = now; const dt = Math.min(0.1, (now - last) / 1000); last = now;
      acc += dt; while (acc >= REC.dt) { step(REC.dt); acc -= REC.dt; }
      draw();
      frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
    };
    raf = requestAnimationFrame(loop);
  };
  ready = (document.fonts && document.fonts.load ? document.fonts.load('500 32px "Inter Var"').catch(() => {}) : Promise.resolve()).then(start);
  const ro = new ResizeObserver(() => { if (!rec && S) { layout(); if (still) draw(); } }); ro.observe(host);
  return {
    ready, frame, fps: REC.fps, frames: REC.frames, durationMs: LOOP * 1000,
    stats: () => ({ fps: Math.round(fps), smokeItems: lastSmoke, layers: { haze: NH, main: NM, thread: NT }, remaining: S.remaining, running: S.running, ended: S.ended, ash: S.ash, pieces: S.pieces.length, grains: S.grains.length, tipX: S.tipX }),
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); if (audio) audio.ac.close(); root.remove(); },
  };
}
