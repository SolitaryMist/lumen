// Beads — a quantity stepper whose number is porcelain beads strung on a rail.
// + releases a bead from the left end of the rail; it strikes the stack and the impulse travels bead by bead to the
// right stop, where the end bead lifts a little on the string. − draws the leftmost bead away with a reverse tug.
// Every collision rings a synthesized porcelain chime, one step higher per bead along the chain (Web Audio, no files).
// Physics runs on a fixed 1/240 s step, so the same input always gives the same motion.
// All tuning values live in the constants below.

// ---------- constants ----------
export const AMBER = '#FFB547';
export const COLORS = {
  bg: '#0B0B0C', panel: '#151517', text: '#E8E6E1', mute: '#8A8A8A',
  // indigo glaze over porcelain: light pole → body → shadow side → terminator, with a gentle (subsurface-like) falloff
  glaze: ['#A3ADD8', '#5462A6', '#2C3874', '#161D44'], glazeStops: [0, 0.32, 0.78, 1],
  biscuit: '#D8CFC0',                     // the unglazed off-white body, seen at the bore rims and the thin glaze edge
  spec: [232, 236, 248], specA: 0.58,     // capped highlight: never reaches pure white
  sheen: 0.09,                            // broad satin sheen around the highlight
  flash: [255, 236, 214], flashA: 0.42,   // warm contact flash, small and short
  rail: ['#2A2A2D', '#77777C', '#2A2A2D'], stop: '#4A4A4E',
};
// scene in rail units (u); the canvas maps them to pixels. Narrow screens (≤ 480 px) use larger beads and fewer of them.
export const GEO = {
  wide:   { w: 640, railL: 24, railR: 616, R: 20, gap: 9, max: 12 },
  narrow: { w: 530, railL: 20, railR: 510, R: 22, gap: 9, max: 9, at: 480 },
};
export const SCENE = { ...GEO.wide, h: 150, railY: 86, stopW: 5, stopH: 26, shadowDy: 27 };
export const COUNT = { min: 0, start: 6 };
export const PHYS = {
  dt: 1 / 240, sub: 2,   // fixed step, split into substeps for the soft contacts
  vIn: 60, acc: 2200, vMax: 640,   // a new bead leaves at vIn and speeds up (ease-in) to contact, capped at vMax
  vOut: 380,        // speed of a bead drawn away by −
  e: 0.97,          // bead–bead restitution
  hold: 0.018,      // each hand-off is held this long (s) as a brief compression, so the chain reads bead by bead (≈ 30–40 ms per bead)
  eWall: 0.15,      // the right stop gives back little: at most one soft rebound
  squashMax: 1.6,   // u: peak visual compression at a full-speed contact
  k: 40, zeta: 0.35, // each settled bead is held to its slot by a soft spring
  freeDrag: 0.25,   // per-second velocity loss for beads drawn away
  hopK: 0.9, hopMax: 7, g: 2600, hopE: 0.2,   // the end-bead hop: vy = hopK·|v|, capped so it rises ≤ hopMax u
  flashT: 0.07,     // contact flash decay, s
  tug: { v: 120, delay: 0.032, fall: 0.72 },    // − : the stack is tugged left, bead by bead
  sleep: 0.4,       // u/s: below this everything is at rest and the loop sleeps
};
export const SOUND = {
  base: 784,  // G5
  steps: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28],   // pentatonic, one step per bead along the chain
  partials: [[1, 1, 0.9], [2.76, 0.42, 0.42], [5.40, 0.18, 0.2], [8.93, 0.08, 0.1]],   // [ratio, gain, decay s]
  click: { hz: 5200, q: 0.9, gain: 0.08, dur: 0.008 },
  vRef: 500, minV: 18, master: 0.16, outPitch: 0.89, soft: 0.35, ramp: 0.02, gapMin: 0.012,
};
export const ENTRY = { at: 520 };   // the first bead is released this long after the page shows
export const REDUCED = { ms: 200 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const slotX = (i, n) => SCENE.railR - SCENE.stopW - SCENE.R - (n - 1 - i) * (2 * SCENE.R + SCENE.gap);

// ---------- physics (pure) ----------
export function createWorld(n0 = COUNT.start) {
  const W = { beads: [], t: 0, events: [], tugs: [], flashes: [], squash: [], id: 0, newest: -1, cap: SCENE.max, reb: 0 };
  for (let i = 0; i < n0; i++) W.beads.push(bead(W, slotX(i, n0), false));
  return W;
}
function bead(W, x, free) { return { id: W.id++, x, v: 0, y: 0, vy: 0, f: 0, free, out: false, a: 1, chain: 0, pend: null, lock: 0 }; }
const live = W => W.beads.filter(b => !b.out);
export function countOf(W) { return live(W).length; }
export function add(W) {
  if (countOf(W) >= W.cap) return false;
  const b = bead(W, SCENE.railL + SCENE.stopW + SCENE.R, true); b.v = PHYS.vIn; b.a = 0;
  W.beads.unshift(b); W.newest = b.id; return true;
}
export function remove(W) {
  const L = live(W); if (!L.length) return false;
  const b = L.find(q => !q.free) || L[0];   // the leftmost bead on the stack (not one in flight)
  b.out = true; b.free = true; b.v = -PHYS.vOut;
  const rest = L.filter(q => q !== b && !q.free);
  let s = PHYS.tug.v;
  rest.forEach((q, j) => { W.tugs.push({ at: W.t + (j + 1) * PHYS.tug.delay, id: q.id, v: -s, j }); s *= PHYS.tug.fall; });
  W.events.push({ type: 'out', t: W.t, v: PHYS.vOut, j: 0, x: b.x });
  if (W.newest === b.id) W.newest = -1;
  return true;
}
// fit the world to the current geometry (count cap, slots): extra beads leave from the left, the rest snap to their slots
export function refit(W) {
  W.cap = SCENE.max;
  let L = live(W); while (L.length > W.cap) { const b = L.shift(); W.beads.splice(W.beads.indexOf(b), 1); }
  W.beads = W.beads.filter(b => !b.out); L = W.beads;
  L.forEach((b, i) => { Object.assign(b, { x: slotX(i, L.length), v: 0, y: 0, vy: 0, free: false, a: 1, pend: null, lock: 0 }); });
  W.tugs = []; W.flashes = []; W.squash = []; W.events = [];
}
export function step(W) {
  const R = SCENE.R, D = 2 * R, xs = SCENE.railR - SCENE.stopW - R, xl = SCENE.railL + SCENE.stopW + R, h = PHYS.dt / PHYS.sub;
  for (let i = W.tugs.length - 1; i >= 0; i--) {
    const g = W.tugs[i]; if (g.at > W.t) continue; W.tugs.splice(i, 1);
    const q = W.beads.find(b => b.id === g.id); if (q && !q.out) { q.v += g.v; W.events.push({ type: 'tug', t: W.t, v: -g.v, j: g.j + 1, x: q.x }); }
  }
  const L = live(W), n = L.length, c = 2 * PHYS.zeta * Math.sqrt(PHYS.k);
  for (let k = 0; k < PHYS.sub; k++) {
    W.t += h;
    L.forEach((b, i) => {
      if (b.pend) { if (W.t >= b.pend.at) { b.v += b.pend.v; b.pend = null; } else return; }   // held in a hand-off
      if (b.lock && W.t < b.lock) return;
      if (b.free) { if (b.v < PHYS.vMax) b.v = Math.min(PHYS.vMax, b.v + PHYS.acc * h); }   // ease-in towards the stack
      else b.v += (-PHYS.k * (b.x - slotX(i, n)) - c * b.v) * h;
      b.x += b.v * h;
      if (b.a < 1) b.a = Math.min(1, b.a + h / 0.09);
      if (b.y > 0 || b.vy !== 0) {
        b.vy -= PHYS.g * h; b.y += b.vy * h;
        if (b.y <= 0) { const imp = -b.vy; b.y = 0; b.vy = imp * PHYS.hopE > 40 ? imp * PHYS.hopE : 0;
          if (imp > 60 && W.reb > 0) { W.reb = 0; W.events.push({ type: 'land', t: W.t, v: imp, j: 0, x: b.x }); } }
      }
    });
    for (let i = 0; i + 1 < n; i++) {
      const a = L[i], b = L[i + 1], d = b.x - a.x;
      if (d >= D || b.pend || a.pend) continue;
      const rel = a.v - b.v; if (rel <= 0) { if (d < D) { const o = (D - d) / 2; a.x -= o; b.x += o; } continue; }
      const e = PHYS.e, va = ((1 - e) * a.v + (1 + e) * b.v) / 2, vb = ((1 + e) * a.v + (1 - e) * b.v) / 2;
      const fwd = a.v > 0 && a.v >= -b.v, hold = rel > SOUND.minV * 2 ? PHYS.hold : 0;
      a.free = false; a.x = b.x - D;
      if (fwd) {
        // a gives its momentum to b, which holds still for the hand-off, then leaves
        a.v = va; a.lock = W.t + hold; b.pend = { v: vb - b.v, at: W.t + hold }; b.chain = a.chain + 1;
        W.squash.push({ l: a.id, r: b.id, t: W.t, T: hold, s: clamp(rel / SOUND.vRef, 0, 1) });
        if (rel > SOUND.minV) { W.events.push({ type: 'hit', t: W.t, v: rel, j: b.chain, x: a.x + R }); W.flashes.push({ x: a.x + R, t: W.t, s: clamp(rel / SOUND.vRef, 0, 1) }); }
      } else {
        // rebound travelling left: plain exchange, no hold; at most one soft sound after the stop
        a.v = va; b.v = vb;
        if (W.reb > 0 && rel > SOUND.minV * 3) { W.reb = 0; W.events.push({ type: 'rebound', t: W.t, v: rel, j: 0, x: a.x + R }); }
      }
    }
    if (n) {
      const z = L[n - 1];
      if (z.x > xs && z.v > 0 && !z.pend) {
        const v = z.v; z.x = xs; z.free = false;
        if (v > 60) {
          W.reb = 1;
          W.events.push({ type: 'stop', t: W.t, v, j: z.chain + 1, x: xs + R });
          W.flashes.push({ x: xs + R, t: W.t, s: clamp(v / SOUND.vRef, 0, 1) * 0.6 });
          W.squash.push({ l: z.id, r: -1, t: W.t, T: PHYS.hold, s: clamp(v / SOUND.vRef, 0, 1) });
          const vy = Math.min(PHYS.hopK * v, Math.sqrt(2 * PHYS.g * PHYS.hopMax)); if (vy > 30 && z.y === 0) z.vy = vy;
          z.v = 0; z.pend = { v: -PHYS.eWall * v, at: W.t + PHYS.hold };
        } else z.v = 0;
      }
      const f0 = L[0]; if (f0.x < xl && f0.v < 0 && !f0.free) { f0.x = xl; f0.v = 0; }
    }
  }
  // beads drawn away fade as they reach the left end, then leave
  for (let i = W.beads.length - 1; i >= 0; i--) {
    const b = W.beads[i]; if (!b.out || b.hold) continue;
    b.v *= 1 - PHYS.freeDrag * PHYS.dt; b.x += b.v * PHYS.dt; b.a = clamp((b.x - (xl - 2 * R)) / (2.5 * R), 0, 1);
    if (b.a <= 0) W.beads.splice(i, 1);
  }
  W.flashes = W.flashes.filter(f => W.t - f.t < PHYS.flashT * 5);
  W.squash = W.squash.filter(q => W.t - q.t < q.T);
}
// visual compression of each bead right now: [left side, right side] in u
export function squashOf(W, b) {
  let l = 0, r = 0;
  for (const q of W.squash) { const m = Math.sin(Math.PI * clamp((W.t - q.t) / q.T, 0, 1)) * q.s * PHYS.squashMax; if (q.l === b.id) r = Math.max(r, m); if (q.r === b.id) l = Math.max(l, m); }
  return [l, r];
}
export function atRest(W) {
  return !W.tugs.length && !W.flashes.length && !W.squash.length && W.beads.every(b => !b.out && !b.free && Math.abs(b.v) < PHYS.sleep && Math.abs(b.x - slotX(live(W).indexOf(b), live(W).length)) < 0.05 && b.y === 0 && b.vy === 0 && b.a >= 1 && !b.pend);
}

// ---------- sound ----------
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ctx = new AC(), master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  master.gain.value = SOUND.master; master.connect(comp); comp.connect(ctx.destination);
  let noise = null;
  const noiseBuf = () => { if (noise) return noise; const n = Math.round(ctx.sampleRate * 0.02); noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0); let s = 0x18b; for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; } return noise; };
  let last = -1;
  return {
    ctx, master,
    chime(j, v, pan, pitchMul = 1, at = 0) {
      const t0 = Math.max(ctx.currentTime + 0.005 + at, last + SOUND.gapMin); last = t0;
      const amp = clamp(v / SOUND.vRef, 0.05, 1) ** 0.8, st = SOUND.steps[clamp(j, 0, SOUND.steps.length - 1)];
      const f0 = SOUND.base * 2 ** (st / 12) * pitchMul, p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const out = ctx.createGain(); out.gain.value = 1; if (p) { p.pan.value = clamp(pan, -0.8, 0.8); out.connect(p); p.connect(master); } else out.connect(master);
      for (const [r, g, dec] of SOUND.partials) {
        const f = f0 * r; if (f > 16000) continue;
        const o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
        const d = dec * (0.6 + 0.4 * amp);
        e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g * amp * 0.3, t0 + 0.0015); e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e); e.connect(out); o.start(t0); o.stop(t0 + d + 0.02);
      }
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ce = ctx.createGain();
      s.buffer = noiseBuf(); bp.type = 'bandpass'; bp.frequency.value = SOUND.click.hz; bp.Q.value = SOUND.click.q;
      ce.gain.setValueAtTime(SOUND.click.gain * amp, t0); ce.gain.exponentialRampToValueAtTime(0.0001, t0 + SOUND.click.dur);
      s.connect(bp); bp.connect(ce); ce.connect(out); s.start(t0); s.stop(t0 + 0.02);
    },
  };
}

// ---------- page ----------
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.bd-root { position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1; font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; }
.bd-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; opacity: 0; transition: opacity 200ms linear; }
.bd-ready .bd-stage { opacity: 1; }
.bd-body { position: relative; border-radius: 28px; padding: 28px 32px 30px;
  background: linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0) 42%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,0.25), transparent 60%), #151517;
  box-shadow: 0 2px 6px rgba(0,0,0,0.7), 0 30px 60px -30px rgba(0,0,0,0.8), inset 0 -1px 0 rgba(0,0,0,0.6);
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.bd-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none;
  background: linear-gradient(160deg, rgba(255,255,255,0.14), rgba(255,255,255,0.03) 40%, rgba(255,255,255,0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
.bd-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; line-height: 1; color: #8A8A8A; }
.bd-brand { font-weight: 600; letter-spacing: 0.12em; }
.bd-no { font-variant-numeric: tabular-nums; }
.bd-canvas { display: block; margin: 10px 0 6px; touch-action: manipulation; }
.bd-row { display: flex; align-items: center; justify-content: space-between; }
.bd-name { font-size: 28px; font-weight: 500; letter-spacing: -0.03em; line-height: 1; }
.bd-step { display: flex; align-items: center; gap: 6px; }
.bd-btn { width: 44px; height: 44px; border-radius: 50%; border: 0; padding: 0; margin: 0; font: inherit; font-size: 22px; line-height: 1; color: #E8E6E1;
  background: radial-gradient(circle at 50% 30%, #222225, #1A1A1C); box-shadow: inset 0 1px 0 rgba(255,255,255,0.08), 0 1px 2px rgba(0,0,0,0.6);
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; transition: transform 120ms ease-out, opacity 150ms linear, color 150ms; }
.bd-btn:active { transform: scale(0.94); }
.bd-btn:focus-visible { outline: 2px solid rgba(232,230,225,0.6); outline-offset: 3px; }
.bd-btn[aria-disabled="true"] { opacity: 0.35; }
.bd-val { min-width: 2.2ch; text-align: center; font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; color: #E8E6E1; }
.bd-still .bd-hint { visibility: hidden; }
.bd-hint { margin: 22px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; }
@media (prefers-reduced-motion: reduce) { .bd-stage, .bd-btn { transition: none; } }
`;
const TEMPLATE = id => `
<div class="bd-stage">
  <div class="bd-body">
    <div class="bd-head"><span class="bd-brand">LUMEN</span><span class="bd-no">Nº 018</span></div>
    <canvas class="bd-canvas" aria-hidden="true"></canvas>
    <div class="bd-row">
      <span class="bd-name" id="${id}-t">Beads</span>
      <div class="bd-step" role="group" aria-labelledby="${id}-t">
        <button class="bd-btn bd-minus" type="button" aria-label="One fewer">−</button>
        <output class="bd-val" aria-live="polite"></output>
        <button class="bd-btn bd-plus" type="button" aria-label="One more">+</button>
      </div>
    </div>
  </div>
  <p class="bd-hint">Press + or −, or use the arrow keys</p>
</div>`;
function injectStyle() {
  if (document.getElementById('bd-style')) return;
  const el = document.createElement('style'); el.id = 'bd-style'; el.textContent = STYLE; document.head.appendChild(el);
}

let N_INST = 0;
export function mountBeads(root, opts = {}) {
  injectStyle();
  const host = document.createElement('div'); host.className = 'bd-root'; host.style.cssText = 'position:absolute;inset:0;';
  const uid = 'bd' + (++N_INST); host.innerHTML = TEMPLATE(uid);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const $ = s => host.querySelector(s);
  const canvas = $('.bd-canvas'), g = canvas.getContext('2d'), val = $('.bd-val'), plus = $('.bd-plus'), minus = $('.bd-minus'), hint = $('.bd-hint');
  const still = !!opts.still;   // ?still: no entry, posed by api.pose() for the card and og captures
  if (still) host.classList.add('bd-still');
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!matchMedia('(hover: hover)').matches) hint.textContent = 'Tap + or −';
  let soundBtn = opts.soundEl || null, soundOn = true;
  const offs = [], on = (el, t, fn, o) => { el.addEventListener(t, fn, o); offs.push(() => el.removeEventListener(t, fn, o)); };
  let raf = 0, destroyed = false, running = false, last = 0, acc = 0;
  const W = createWorld();
  const fades = [];   // reduced motion: {id, from, to, t0}

  // layout: narrow screens switch to the larger, shorter geometry
  let u = 1, dpr = 1, narrow = null;
  function layout() {
    const vw = host.clientWidth, vh = host.clientHeight, nw = vw <= GEO.narrow.at;
    if (nw !== narrow) { narrow = nw; Object.assign(SCENE, nw ? GEO.narrow : GEO.wide); refit(W); fades.length = 0; sync(); }
    u = Math.min((vw - (nw ? 40 : 88)) / SCENE.w, (vh * 0.5) / SCENE.h, 1.25);
    u = Math.max(u, 0.3);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = (SCENE.w * u).toFixed(2) + 'px'; canvas.style.height = (SCENE.h * u).toFixed(2) + 'px';
    canvas.width = Math.round(SCENE.w * u * dpr); canvas.height = Math.round(SCENE.h * u * dpr);
    $('.bd-body').style.padding = nw ? '22px 12px 22px' : '';
    draw();
  }

  // drawing
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const BIS = hexRgb(COLORS.biscuit);
  function draw() {
    const s = u * dpr, R = SCENE.R, y0 = SCENE.railY;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(s, 0, 0, s, 0, 0);
    const beads = W.beads;
    // contact shadows on the panel below the rail
    for (const b of beads) {
      const lift = b.y / PHYS.hopMax, a = 0.55 * b.a * (1 - 0.35 * lift), sy = y0 + SCENE.shadowDy;
      const rg = g.createRadialGradient(b.x, sy, 0, b.x, sy, R * 1.25 * (1 + 0.15 * lift));
      rg.addColorStop(0, 'rgba(0,0,0,' + a.toFixed(3) + ')'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(0, sy); g.scale(1, 0.28); g.translate(0, -sy);
      g.fillStyle = rg; g.beginPath(); g.arc(b.x, sy, R * 1.3, 0, 7); g.fill(); g.restore();
    }
    // rail and stops
    const lg = g.createLinearGradient(0, y0 - 1.5, 0, y0 + 1.5);
    lg.addColorStop(0, COLORS.rail[0]); lg.addColorStop(0.45, COLORS.rail[1]); lg.addColorStop(1, COLORS.rail[2]);
    g.fillStyle = lg; g.fillRect(SCENE.railL, y0 - 1.5, SCENE.railR - SCENE.railL, 3);
    g.fillStyle = COLORS.stop;
    for (const x of [SCENE.railL, SCENE.railR - SCENE.stopW]) { g.beginPath(); g.roundRect(x, y0 - SCENE.stopH / 2, SCENE.stopW, SCENE.stopH, 2.5); g.fill(); }
    // beads
    for (const b of beads) {
      const [ql, qr] = squashOf(W, b);
      const cx = b.x + (ql - qr) / 2, cy = y0 - b.y, rx = R - (ql + qr) / 2, ry = R + (ql + qr) / 4;
      g.globalAlpha = b.a;
      g.save(); g.translate(cx, cy); g.scale(rx / R, ry / R);
      // glaze body: soft falloff from the lit pole into the shadow side
      const lx = -0.34 * R, ly = -0.42 * R;
      const body = g.createRadialGradient(lx, ly, 0, 0.08 * R, 0.1 * R, R * 1.12);
      COLORS.glaze.forEach((c, i) => body.addColorStop(COLORS.glazeStops[i], c));
      g.fillStyle = body; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      // thin glaze at the silhouette lets the warm biscuit show through, strongest on the lit side
      const edge = g.createRadialGradient(0, 0, R * 0.8, 0, 0, R);
      edge.addColorStop(0, rgba(BIS, 0)); edge.addColorStop(1, rgba(BIS, 0.16));
      g.fillStyle = edge; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      // bounce light from the panel along the lower edge
      const bl = g.createLinearGradient(0, 0.45 * R, 0, R);
      bl.addColorStop(0, 'rgba(150,160,210,0)'); bl.addColorStop(1, 'rgba(150,160,210,0.14)');
      g.fillStyle = bl; g.beginPath(); g.arc(0, 0, R - 0.6, 0, 7); g.fill();
      // unglazed biscuit rings around the bore, where the rail enters
      for (const sx of [-1, 1]) {
        g.fillStyle = rgba(BIS, 0.62); g.beginPath(); g.ellipse(sx * (R - 1.5), 0, 1.9, 5.2, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(8,9,16,0.85)'; g.beginPath(); g.ellipse(sx * (R - 1.4), 0, 1.0, 2.4, 0, 0, 7); g.fill();
      }
      // satin sheen and a capped highlight (never pure white)
      const sh = g.createRadialGradient(lx, ly, 0, lx, ly, 0.75 * R);
      sh.addColorStop(0, rgba(COLORS.spec, COLORS.sheen)); sh.addColorStop(1, rgba(COLORS.spec, 0));
      g.fillStyle = sh; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
      const sp = g.createRadialGradient(lx, ly, 0, lx, ly, 0.24 * R);
      sp.addColorStop(0, rgba(COLORS.spec, COLORS.specA)); sp.addColorStop(0.4, rgba(COLORS.spec, COLORS.specA * 0.3)); sp.addColorStop(1, rgba(COLORS.spec, 0));
      g.fillStyle = sp; g.beginPath(); g.arc(lx, ly, 0.24 * R, 0, 7); g.fill();
      g.restore();
      // the newest bead carries the amber mark
      if (b.id === W.newest) {
        const my = cy - ry - 9, gl = g.createRadialGradient(cx, my, 0, cx, my, 9);
        gl.addColorStop(0, 'rgba(255,181,71,0.22)'); gl.addColorStop(0.6, 'rgba(255,181,71,0.08)'); gl.addColorStop(1, 'rgba(255,181,71,0)');
        g.fillStyle = gl; g.beginPath(); g.arc(cx, my, 9, 0, 7); g.fill();
        g.fillStyle = AMBER; g.beginPath(); g.arc(cx, my, 2.2, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }
    // contact flashes: small, warm, short
    for (const f of W.flashes) {
      const a = COLORS.flashA * f.s * Math.exp(-(W.t - f.t) / PHYS.flashT); if (a < 0.01) continue;
      const fl = g.createRadialGradient(f.x, y0, 0, f.x, y0, 8 + 6 * f.s);
      fl.addColorStop(0, rgba(COLORS.flash, a)); fl.addColorStop(1, rgba(COLORS.flash, 0));
      g.fillStyle = fl; g.beginPath(); g.arc(f.x, y0, 8 + 6 * f.s, 0, 7); g.fill();
    }
  }

  // sound
  let audio = null;
  const ensureAudio = () => { if (!audio) audio = makeAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume(); return audio; };
  const panOf = x => (x / SCENE.w) * 2 - 1;
  function flushEvents() {
    const ev = W.events.splice(0);
    if (!audio || !soundOn || audio.ctx.state !== 'running') return;
    for (const e of ev) {
      if (e.type === 'hit' || e.type === 'stop') audio.chime(e.j - 1, e.v, panOf(e.x));
      else if (e.type === 'land' || e.type === 'rebound') audio.chime(SOUND.steps.length - 1, e.v * SOUND.soft, panOf(e.x), 1.5);
      else if (e.type === 'out') audio.chime(2, e.v * 0.8, panOf(e.x), SOUND.outPitch);
      else if (e.type === 'tug') audio.chime(Math.max(0, 6 - e.j), e.v, panOf(e.x), SOUND.outPitch);
    }
  }
  function setSound(v) {
    soundOn = v;
    if (soundBtn) { soundBtn.setAttribute('aria-pressed', String(v)); soundBtn.innerHTML = 'Sound <b>' + (v ? 'On' : 'Off') + '</b>'; }
  }
  if (soundBtn) on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });

  // loop: fixed steps, sleeps when everything is at rest
  function tick(now) {
    if (destroyed) return;
    const el = Math.min(0.1, (now - last) / 1000); last = now; acc += el;
    while (acc >= PHYS.dt) { step(W); acc -= PHYS.dt; }
    if (fades.length) {
      for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i], m = clamp((now - f.t0) / REDUCED.ms, 0, 1), b = W.beads.find(q => q.id === f.id);
        if (b) b.a = f.from + (f.to - f.from) * m; if (m >= 1) { fades.splice(i, 1); if (f.to === 0) W.beads = W.beads.filter(q => q.id !== f.id); } }
    }
    flushEvents(); draw();
    if (atRest(W) && !fades.length) { running = false; acc = 0; return; }
    raf = requestAnimationFrame(tick);
  }
  function wake() { if (running || destroyed) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); }

  function sync() {
    const n = countOf(W); val.textContent = String(n);
    plus.setAttribute('aria-disabled', String(n >= W.cap)); minus.setAttribute('aria-disabled', String(n <= COUNT.min));
  }
  function inc() {
    if (reduced) {
      const n = countOf(W); if (n >= W.cap) return;
      const b = bead(W, 0, false); b.a = 0; W.beads.unshift(b); W.newest = b.id;
      const L = live(W); L.forEach((q, i) => { q.x = slotX(i, L.length); q.v = 0; });
      fades.push({ id: b.id, from: 0, to: 1, t0: performance.now() });
      if (audio && soundOn) audio.chime(4, 260, panOf(b.x));
    } else if (!add(W)) return;
    sync(); wake();
  }
  function dec() {
    if (reduced) {
      const L = live(W); if (!L.length) return; const b = L[0]; b.out = true;
      fades.push({ id: b.id, from: 1, to: 0, t0: performance.now() }); if (W.newest === b.id) W.newest = -1;
      // reduced motion: the bead stays put and fades (hold keeps step() from moving it)
      b.v = 0; b.hold = true; if (audio && soundOn) audio.chime(2, 220, panOf(b.x), SOUND.outPitch);
    } else if (!remove(W)) return;
    sync(); wake();
  }
  on(plus, 'click', () => { ensureAudio(); inc(); });
  on(minus, 'click', () => { ensureAudio(); dec(); });
  on(host, 'keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === '+' || e.key === '=') { e.preventDefault(); ensureAudio(); inc(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === '-' || e.key === '_') { e.preventDefault(); ensureAudio(); dec(); }
  });

  // boot
  (async () => {
    try { await document.fonts.load('500 28px "Inter Var"'); } catch (err) {}
    if (destroyed) return;
    layout(); sync();
    if (window.ResizeObserver) { const ro = new ResizeObserver(layout); ro.observe(host); offs.push(() => ro.disconnect()); }
    requestAnimationFrame(() => host.classList.add('bd-ready'));
    if (!reduced && !still) { const id = setTimeout(() => { if (countOf(W) === COUNT.start) inc(); }, ENTRY.at); offs.push(() => clearTimeout(id)); }
  })();

  return {
    world: W, inc, dec, count: () => countOf(W),
    // a deterministic pose: n0 beads at rest, one released, then sec of fixed steps
    pose(sec, n0 = COUNT.start) {
      Object.assign(W, createWorld(Math.min(n0, SCENE.max))); add(W);
      for (let i = 0, N = Math.round(sec / PHYS.dt); i < N; i++) step(W);
      W.events.length = 0; sync(); draw();
      return { t: +W.t.toFixed(4), beads: W.beads.map(b => [+b.x.toFixed(1), +b.y.toFixed(1)]), flashes: W.flashes.length };
    },
    destroy() {
      if (destroyed) return; destroyed = true; cancelAnimationFrame(raf);
      offs.splice(0).forEach(fn => fn());
      if (audio) audio.ctx.close().catch(() => {});
      host.remove();
    },
  };
}
