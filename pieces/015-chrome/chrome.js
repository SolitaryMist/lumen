// Chrome — a volume control whose level is a pool of mirror metal.
// Every tuning value lives in the constants below; the web page, the ?rec loop and the offline audio share them.

// ---------- constants ----------
export const VOL_MIN = 0, VOL_MAX = 100, VOL_DEFAULT = 84;
// geometry, landscape design units (u). Portrait uses the same numbers ×0.5 inside the groove.
export const GEO = {
  body: [720, 432], groove: { x: 40, y: 134, w: 640, h: 160 }, cy: 214, tailX: 56,
  W: 128, dome: 30, lenMin: 128, lenSpan: 480,
  bead: { d: 88, dome: 40, cx: 120 },
  scale: { x0: 120, step: 24, count: 21, y: 322 }, dotY: 346, dotD: 8, glowR: 22,
};
export const lengthOf = v => GEO.lenMin + (GEO.lenSpan * clamp(v, 0, 100)) / 100;   // 128 … 608
export const centreOf = v => 120 + 4.8 * v;                                          // head centre, scale tick, amber dot
export const PHYS = {
  n: 48, dt: 1 / 240, maxSteps: 16,
  head: { k: 306, c: 12.5 }, headReduced: { k: 306, c: 35 },
  ks: 3000, cs: 14, cg: 2.0, tauR: 0.14,
  passes: 6, lambda: 0.35, aLo: 0.3, aHi: 1.8,
  neckFloor: 0.30, bulge: 0.10, bulgeE: 90, bulbFrom: 190, bulbTo: 64,
  // the column keeps the base width everywhere (never narrower); only the head widens, at most +10 %, while the head is
  // displaced or moving (it rides the spring energy, so it fades with the release wobbles); bulb*: ease-in-out span, u
  headSoftMax: 16,   // the head may run at most this far past the 100 mark (it eases in, the groove end is 680)
};
export const BEAD = { enter: 1, exit: 3, inMs: 240, outMs: 200, inEase: [0.3, 0, 0.1, 1], outEase: [0.2, 0, 0, 1],
  quiver: { x: 0.06, y: 0.04, decay: 8, hz: 5 }, glowScale: 1.25, glowMs: 400, reducedMs: 120 };
export const SHINE = { key: 2.6, boost: 1.0, tauS: 0.004,
  speedFull: 1100,   // the key strip brightens with the head's filling speed, so the release flick is the brightest moment
  ry: 0.46, drift: 0.04, periodS: 7.5,
  F0: [0.86, 0.87, 0.90], view: [0, -0.18, 1], expo: 1.1 };
export const KEYS = { delay: 400, every: 40, big: 10 };
export const WHEEL = { per: 40, perBig: 100, settle: 140 };
export const TWEEN_MS = 140;
export const ENTRY = { beadMs: 400, toPointer: VOL_DEFAULT, toDemo: 62, fade: 160, text: 300 };
export const GUIDE = { ease: [0.65, 0, 0.35, 1], legs: [[62, 78, 700], [78, 42, 800]] };
export const DRIFT = { mid: 60, amp: 18, period: 9000 };
export const AMBER = '#FFB547';

// sound
export const SR = 48000;
export const BED = { seconds: 7.5, bpm: 96, peak: 0.63, curve: 1.6, tau: 0.045, zeroHold: 0.3, zeroRamp: 0.06, fadeIn: 0.3,
  chords: [[50, 53, 57, 60, 64], [50, 53, 57, 60, 62], [52, 55, 57, 62, 64]], bass: [73.42, 58.27, 65.41],
  pad: { gain: 0.045, cents: 7, xfade: 0.7, cutoff: 900, cutoffMod: 300, q: 0.7 },
  bassV: { gain: 0.20, oct: 0.25, attack: 0.03, tau: 0.9, end: 2.4 },
  pluck: { peak: 0.12, pattern: [0, 2, 3, 4, 3, 2, 1, 2], partial: 2.76, partialGain: 0.12, attack: 0.003, tau: 0.13, end: 0.52, accent: [0, 4], soft: 0.65 } };
export const FEEL = {
  detent: { from: 1500, to: 1100, tau: 0.006, attack: 0.0004, end: 0.04, peakKey: 0.06, peakDrag: 0.04, gap: 36 },
  beadDrop: { delay: 0.06, from: 540, to: 180, tau: 0.038, noiseHz: 2400, noiseTau: 0.006, noiseGain: 0.4, end: 0.13, peak: 0.10 },
  beadRise: { from: 220, to: 400, tau: 0.03, end: 0.1, peak: 0.06 },
  flow: { fc: 700, fcSpan: 900, q: 1.2, gain: 0.028, speed: 800, quiet: 24 },
  edge: { f: 700, tau: 0.012, end: 0.06, peak: 0.07 },
  limit: 1.2,
};

// ?rec loop
export const REC = { fps: 30, frames: 225, ms: 7500, stepsPerFrame: 8, preroll: 4 };
const EASE_DRAG = [0.45, 0, 0.35, 1], EASE_FLICK = [0.55, 0, 0.85, 0.68];
export const REC_KEYS = [[4.40, 10], [4.65, 10], [5.00, 1], [5.08, 1], [5.16, 1]];

// ---------- math ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (a, n) => ((a % n) + n) % n;
const ss = x => x * x * (3 - 2 * x);
const SOFT = 0.06;
const smax = (a, b) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + SOFT * SOFT));
const smin = (a, b) => 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + SOFT * SOFT));
export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t;
  const dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return p => {
    if (p <= 0) return 0; if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) { const e = sx(t) - p, d = dx(t); if (Math.abs(e) < 1e-9) return sy(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1; t = p;
    for (let i = 0; i < 60; i++) { const v = sx(t); if (Math.abs(v - p) < 1e-10) break; if (v < p) lo = t; else hi = t; t = (lo + hi) / 2; }
    return sy(t);
  };
}
const easeDrag = bezier(...EASE_DRAG), easeFlick = bezier(...EASE_FLICK), easeIn = bezier(...BEAD.inEase), easeOut = bezier(...BEAD.outEase), easeGuide = bezier(...GUIDE.ease);
const easeOutCubic = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const gainOf = v => (v <= 0 ? 0 : Math.pow(v / 100, BED.curve));
export { gainOf };

// ---------- the rec script: drive value as a pure function of time (seconds) ----------
function tw(t, t0, t1, a, b, fn) { if (t <= t0) return a; if (t >= t1) return b; return a + (b - a) * fn((t - t0) / (t1 - t0)); }
export function recDrive(t) {
  t = mod(t, 7.5);
  if (t < 1.55) return 84;
  if (t < 2.30) return tw(t, 1.55, 2.30, 84, 0, easeDrag);
  if (t < 3.20) return 0;
  if (t < 3.95) return tw(t, 3.20, 3.95, 0, 46, easeDrag);
  if (t < 5.55) { let v = 46; for (const [ts, d] of REC_KEYS) if (t >= ts) v += d * easeOutCubic((t - ts) / (TWEEN_MS / 1000)); return v; }
  if (t < 6.15) return tw(t, 5.55, 6.15, 69, 34, easeDrag);
  if (t < 7.05) return 34;
  return tw(t, 7.05, 7.50, 34, 84, easeFlick);   // the flick lands on the loop seam: frame 0 is the release
}
export function recValue(t) {
  t = mod(t, 7.5);
  if (t >= 3.95 && t < 5.55) { let v = 46; for (const [ts, d] of REC_KEYS) if (t >= ts) v += d; return v; }
  return Math.round(recDrive(t));
}
function crossing(t0, t1, level) {
  let a = t0, b = t1; const s = Math.sign(recDrive(a) - level);
  for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (Math.sign(recDrive(m) - level) === s) a = m; else b = m; }
  return (a + b) / 2;
}
const snap = s => Math.round(s * SR) / SR;   // event times land on the 48 kHz sample grid
const REC_T = (() => {
  const bead = snap(crossing(1.56, 2.29, BEAD.enter + 0.5));            // value reaches 1 (drive < 1.5)
  const rise = snap(crossing(3.21, 3.94, BEAD.exit - 0.5));              // value reaches 3 (drive ≥ 2.5)
  return { bead, rise };
})();
export function recEvents() {
  const ev = [];
  const det = (t0, t1, marks, dir) => { for (const m of marks) { const t = snap(crossing(t0, t1, m + (dir < 0 ? 0.5 : -0.5))); ev.push({ tMs: t * 1000, type: 'detent', value: m, gain: FEEL.detent.peakDrag }); } };
  det(1.551, 2.299, [80, 70, 60, 50, 40, 30, 20, 10], -1);
  det(3.201, 3.949, [10, 20, 30, 40], 1);
  det(5.551, 6.149, [60, 50, 40], -1);
  det(7.051, 7.4999, [40, 50, 60, 70, 80], 1);
  let v = 46; for (const [ts, d] of REC_KEYS) { v += d; ev.push({ tMs: snap(ts) * 1000, type: 'key', value: v, gain: FEEL.detent.peakKey }); }
  ev.push({ tMs: (REC_T.bead + FEEL.beadDrop.delay) * 1000, type: 'bead', value: 0, gain: FEEL.beadDrop.peak });
  ev.push({ tMs: REC_T.rise * 1000, type: 'release', value: 3, gain: FEEL.beadRise.peak });
  ev.sort((a, b) => a.tMs - b.tMs);
  // same spacing rule as live: ticks closer than 36 ms are dropped
  const out = []; let last = -1e9;
  for (const e of ev) { if (e.type === 'detent' || e.type === 'key') { if (e.tMs - last < FEEL.detent.gap) continue; last = e.tMs; } out.push(e); }
  return out;
}
// bead progress in the loop: 0 = liquid, 1 = bead
export function recBeta(t) {
  t = mod(t, 7.5);
  if (t < REC_T.bead) return 0;
  if (t < REC_T.rise) return easeIn((t - REC_T.bead) / (BEAD.inMs / 1000));
  return 1 - easeOut((t - REC_T.rise) / (BEAD.outMs / 1000));
}
export const quiver = s => (s < 0 || s > 0.6 ? 0 : Math.exp(-BEAD.quiver.decay * s) * Math.sin(2 * Math.PI * BEAD.quiver.hz * s));
function glowAt(s) { // s: seconds since the bead formed
  if (s < 0) return 1; const r = 0.08;
  const up = clamp(s / r, 0, 1), down = clamp((BEAD.glowMs / 1000 + r - s) / r, 0, 1);
  return 1 + (BEAD.glowScale - 1) * Math.min(up, down);
}

// ---------- liquid: spring chain ----------
export function makeChain(v0) {
  const N = PHYS.n, L = lengthOf(v0);
  const q = new Float64Array(N), u = new Float64Array(N), F = new Float64Array(N);
  for (let i = 0; i < N; i++) q[i] = (L * i) / (N - 1);
  return { q, u, F, Vr: v0, p: L, pv: 0, f: v0 };
}
export function stepChain(c, f, dt, head = PHYS.head) {
  const N = PHYS.n, { q, u, F } = c;
  c.f = f; c.Vr += ((f - c.Vr) * dt) / PHYS.tauR;
  c.pv += (head.k * (lengthOf(f) - c.p) - head.c * c.pv) * dt; c.p += c.pv * dt;
  q[N - 1] = c.p; u[N - 1] = c.pv;
  const rest = lengthOf(c.Vr) / (N - 1);
  F.fill(0);
  for (let j = 0; j < N - 1; j++) { const s = PHYS.ks * (q[j + 1] - q[j] - rest) + PHYS.cs * (u[j + 1] - u[j]); F[j] += s; F[j + 1] -= s; }
  for (let j = 1; j < N - 1; j++) { u[j] += (F[j] - PHYS.cg * u[j]) * dt; q[j] += u[j] * dt; }
  q[0] = 0; u[0] = 0;
}
export function cloneChain(c) { return { q: Float64Array.from(c.q), u: Float64Array.from(c.u), F: new Float64Array(PHYS.n), Vr: c.Vr, p: c.p, pv: c.pv, f: c.f }; }
// segment stretch ratios after surface tension smoothing
export function ratios(c, flat = false) {
  const N = PHYS.n, a = new Float64Array(N - 1), rest = lengthOf(c.Vr) / (N - 1);
  for (let j = 0; j < N - 1; j++) a[j] = flat ? 1 : clamp(rest / Math.max(c.q[j + 1] - c.q[j], 1e-3), PHYS.aLo, PHYS.aHi);
  const b = new Float64Array(N - 1);
  for (let k = 0; k < PHYS.passes; k++) { b.set(a); for (let j = 1; j < N - 2; j++) a[j] = b[j] + PHYS.lambda * (b[j - 1] - 2 * b[j] + b[j + 1]); }
  return a;
}
const headDraw = p => { const m = lengthOf(100), s = PHYS.headSoftMax; return p <= m ? p : m + s * Math.tanh((p - m) / s); };
// the amber dot follows the drawn head of the liquid itself (value units, unclamped so it rides the wobbles)
export const headValue = p => (headDraw(p) - GEO.lenMin) / 4.8;
// the number reads the same head, so number and dot always agree
// the boost is steep (6th power) so only the fastest filling, the release flick, reaches the top
export const keyGainOf = S => SHINE.key * (1 + SHINE.boost * Math.pow(S, 6));
export const headNumber = p => clamp(Math.round(headValue(p)), 0, 100);

// width / dome profile along the groove, sampled every 0.5 u from x = 40 to 680, packed as 16-bit pairs
export const PROF_N = 1281;
const CAPILLARY = 20;  // u, box radius of the three-pass x blur on the stretch ratio
const AV = new Float64Array(PROF_N), XL = new Float64Array(PROF_N), TMP = new Float64Array(PROF_N);
function blur(arr, r) {
  r = Math.round(r); if (r < 1) return;
  for (let pass = 0; pass < 3; pass++) {
    TMP.set(arr); let acc = 0; const n = arr.length, w = 2 * r + 1;
    for (let k = -r; k <= r; k++) acc += TMP[clamp(k, 0, n - 1)];
    for (let i = 0; i < n; i++) { arr[i] = acc / w; acc += TMP[Math.min(i + r + 1, n - 1)] - TMP[Math.max(i - r, 0)]; }
  }
}
const W_MAX = 160, Z_MAX = 64;
export function profile(c, beta, qv, flat, out) {
  const N = PHYS.n, a = ratios(c, flat), q = c.q;
  const pDraw = headDraw(c.p), sc = pDraw / Math.max(c.p, 1e-6);
  const qm = new Float64Array(N - 1); for (let j = 0; j < N - 1; j++) qm[j] = 0.5 * (q[j] + q[j + 1]) * sc;
  const len0 = pDraw, x00 = GEO.tailX;
  const lenB = len0 + (GEO.bead.d - len0) * beta, x0B = x00 + (GEO.bead.cx - GEO.bead.d / 2 - x00) * beta;
  const sx = 1 + BEAD.quiver.x * qv, sy = 1 - BEAD.quiver.y * qv;
  const mid = x0B + lenB / 2, len = lenB * sx, x0 = mid - len / 2, x1 = mid + len / 2;
  // pass 1: stretch ratio along the groove (Catmull-Rom between segment centres)
  let j = 0;
  for (let i = 0; i < PROF_N; i++) {
    const X = GEO.groove.x + i * 0.5;
    const xl = clamp(((X - x0) / len) * len0, 0, len0);   // position in the unstretched liquid
    while (j < N - 3 && qm[j + 1] < xl) j++;
    let av;
    if (xl <= qm[0]) av = a[0]; else if (xl >= qm[N - 2]) av = a[N - 2];
    else {
      const t = clamp((xl - qm[j]) / Math.max(qm[j + 1] - qm[j], 1e-6), 0, 1);
      const p0 = a[Math.max(j - 1, 0)], p1 = a[j], p2 = a[j + 1], p3 = a[Math.min(j + 2, N - 2)];
      av = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    }
    AV[i] = av; XL[i] = xl;
  }
  // pass 2: a floor on the capillary length in groove units, so a short liquid (short segments) still necks smoothly
  blur(AV, CAPILLARY / 0.5);
  // pass 3: width and dome, with soft corners on every clamp so the outline has no kinks
  let minW = 1e9;
  const om = Math.sqrt(PHYS.head.k), en = Math.hypot(lengthOf(c.f) - c.p, c.pv / om);
  const bulge = flat ? 0 : PHYS.bulge * Math.tanh(en / PHYS.bulgeE);
  const sst = x => x * x * x * (x * (x * 6 - 15) + 10);
  // the two end caps take the width at their own base, so they stay round (no crease where the head is pulled)
  const capR = Math.min(GEO.W / 2, (x1 - x0) / 2);
  const iL = Math.round((x0 + capR - GEO.groove.x) * 2), iR = Math.round((x1 - capR - GEO.groove.x) * 2);
  for (let i = 0; i < PROF_N; i++) {
    const X = GEO.groove.x + i * 0.5, ii = clamp(i, Math.min(iL, iR), Math.max(iL, iR)), xl = XL[ii];
    const g = sst(clamp((xl - (len0 - PHYS.bulbFrom)) / (PHYS.bulbFrom - PHYS.bulbTo), 0, 1));
    let w = GEO.W * (1 + bulge * g);
    let z = GEO.dome * (1 + bulge * g);
    w = (w + (GEO.bead.d - w) * beta) * sy; z = z + (GEO.bead.dome - z) * beta;
    if (X > x0 && X < x1) minW = Math.min(minW, w);
    const ew = Math.round(clamp(w / W_MAX, 0, 1) * 65535), ez = Math.round(clamp(z / Z_MAX, 0, 1) * 65535);
    out[i * 4] = ew >> 8; out[i * 4 + 1] = ew & 255; out[i * 4 + 2] = ez >> 8; out[i * 4 + 3] = ez & 255;
  }
  let aMin = 9; for (let k = 0; k < N - 1; k++) aMin = Math.min(aMin, a[k]);
  return { x0, x1, aMin, minW };
}

// ---------- environment (procedural, evaluated per pixel in the shader: no image files) ----------
// A studio with world-up = +R.y, written as target luminances (0-255) that the shader turns back into radiance.
// Front: a thin dark line on the horizon at R.y = -0.35 with a bright glow above it, two narrow strips at +0.35 and +0.80,
// a wide dark region at +0.68, then a sky that brightens toward the zenith. Below the horizon the floor brightens from the
// line down to the lower outline. Panels at the far left and right brighten both end caps. One continuous environment: the
// outline has no reflection of its own, only a short inward gradient (see rim) on top of whatever the surface reflects.
export const ENV = {
  horizon: { y: -0.35, sag: 0.32, edge: 0.012, soften: 0.22, line: 16, lineW: 0.05, floorEnd: -0.80 },
  glow: { L: 225, base: 165, fall: 0.12 },
  band: { y: 0.68, h: 0.075, soft: 0.02, L: 45 },
  strips: { y: [0.35, 0.80], h: 0.0275, soft: 0.012, L: 190, hx: 0.75 },
  sky: { y0: 0.60, y1: 1.0, L0: 150, L1: 200 },
  floor: { L0: 40, L1: 100 },
  side: { from: 0.55, to: 0.95, L: 235, bead: 1.0 },   // bead: share of the side panels faded on the sphere
  tilt: { knee: 40, max: 54, beadKnee: 70, beadMax: 88 },   // degrees: the normal's tilt from the view eases to this limit
  rim: { width: 3, lift: 16 },   // u (= css px at the 720 u layout); luminance added at the very outline, fading inward
  grid: { at: [200, 340, 480], w: 4, depth: 0.35, parallax: 40 } };
const AO = 0.5, AO_R = 10;
const KEY_HX = 0.75;  // the key strip ends before the caps, so its ends curve around them
const KEY_HY = 0.055; // half its first height: a narrow, intense line

// ---------- sound (one set of voices for live playback and the offline render) ----------
function xorshiftNoise(n, seed) {
  const out = new Float32Array(n); let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; out[i] = (s / 4294967295) * 2 - 1; }
  return out;
}
function envCurve(len, attack, tau, end, tailFrom) {
  const N = Math.max(8, Math.round(len * 4000)), c = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * len; let v = t <= attack ? t / attack : Math.exp(-(t - attack) / tau);
    if (tailFrom != null && t > tailFrom) v *= clamp((end - t) / (end - tailFrom), 0, 1);
    if (t >= end) v = 0; c[i] = v;
  }
  c[N] = 0; return c;
}
const CURVES = {};
const curve = (k, make) => CURVES[k] || (CURVES[k] = make());
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
const loopHz = f => Math.round(f * BED.seconds) / BED.seconds;   // whole cycles per loop, so held tones join at the seam
function bedEvents() {
  const bar = (60 / BED.bpm) * 4, eighth = bar / 8, ev = [];
  for (let b = 0; b < 3; b++) {
    ev.push({ t: b * bar, kind: 'bass', f: BED.bass[b] });
    const ch = BED.chords[b];
    for (let s = 0; s < 8; s++) ev.push({ t: b * bar + s * eighth, kind: 'pluck', f: midiHz(ch[BED.pluck.pattern[s]] + 12), vel: BED.pluck.accent.includes(s) ? 1 : BED.pluck.soft });
  }
  return ev;
}
function padLevel(c, t) { // equal-power crossfade, 700 ms wide, centred on each bar line (bar 3 wraps to bar 1)
  const bar = 2.5, h = BED.pad.xfade / 2; t = mod(t, 7.5);
  const own = Math.floor(t / bar), into = t - own * bar;
  if (into < h) { const x = (into + h) / (2 * h), prev = mod(own - 1, 3); return c === own ? Math.sin((Math.PI / 2) * x) : c === prev ? Math.cos((Math.PI / 2) * x) : 0; }
  if (into > bar - h) { const x = (into - (bar - h)) / (2 * h), next = mod(own + 1, 3); return c === own ? Math.cos((Math.PI / 2) * x) : c === next ? Math.sin((Math.PI / 2) * x) : 0; }
  return c === own ? 1 : 0;
}
// the music bed: rendered once, strictly periodic (the window starts 0.5 s early so every tail from the previous pass is present)
const bedCache = {};
export function renderBed(sr = SR, passes = 1) {
  const key = sr + ':' + passes;
  if (bedCache[key]) return bedCache[key];
  return (bedCache[key] = (async () => {
    const PRE = 0.5, N = Math.round(BED.seconds * sr) * passes, P = Math.round(PRE * sr), span = PRE + BED.seconds * passes;
    const ctx = new OfflineAudioContext(1, P + N, sr), out = ctx.createGain(); out.connect(ctx.destination);
    const pts = Math.round(span * 1000) + 1, at = i => i / 1000 - PRE;
    // pads
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = BED.pad.q; lp.connect(out);
    const cut = new Float32Array(pts); for (let i = 0; i < pts; i++) cut[i] = BED.pad.cutoff + BED.pad.cutoffMod * Math.sin((2 * Math.PI * at(i)) / BED.seconds);
    lp.frequency.setValueCurveAtTime(cut, 0, span);
    BED.chords.forEach((ch, c) => {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(lp);
      const lv = new Float32Array(pts); for (let i = 0; i < pts; i++) lv[i] = BED.pad.gain * padLevel(c, at(i));
      g.gain.setValueCurveAtTime(lv, 0, span);
      for (const m of ch) for (const d of [-1, 1]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = loopHz(midiHz(m) * Math.pow(2, (d * BED.pad.cents) / 1200));
        o.connect(g); o.start(0);
      }
    });
    // bass and plucks, scheduled for this pass and the tail of the previous one
    const shifts = [-BED.seconds]; for (let k = 0; k < passes; k++) shifts.push(k * BED.seconds);
    for (const e of bedEvents()) for (const shift of shifts) {
      const when = PRE + e.t + shift; if (when < -2.5) continue;
      if (e.kind === 'bass') {
        const env = ctx.createGain(); env.gain.value = 0; env.connect(out);
        const len = BED.bassV.end, c = curve('bass', () => envCurve(len, BED.bassV.attack, BED.bassV.tau, len, len - 0.1).map(v => v * BED.bassV.gain));
        const o1 = ctx.createOscillator(); o1.frequency.value = e.f; o1.connect(env);
        const o2 = ctx.createOscillator(); o2.frequency.value = e.f * 2; const g2 = ctx.createGain(); g2.gain.value = BED.bassV.oct; o2.connect(g2).connect(env);
        if (when >= 0) { env.gain.setValueCurveAtTime(c, when, len); o1.start(when); o2.start(when); }
        else { const skip = -when, from = Math.floor((skip / len) * (c.length - 1)); if (from >= c.length - 2) continue; env.gain.setValueCurveAtTime(c.slice(from), 0, len - (from / (c.length - 1)) * len); o1.start(0); o2.start(0); }
        o1.stop(Math.max(0, when) + len + 0.01); o2.stop(Math.max(0, when) + len + 0.01);
      } else {
        if (when < 0 && when + BED.pluck.end <= 0) continue;
        const pk = BED.pluck, len = pk.end, c = curve('pluck', () => envCurve(len, pk.attack, pk.tau, len, len - 0.07));
        const env = ctx.createGain(); env.gain.value = 0;
        const lvl = ctx.createGain(); lvl.gain.value = pk.peak * e.vel; env.connect(lvl).connect(out);
        const o1 = ctx.createOscillator(); o1.frequency.value = e.f; o1.connect(env);
        const o2 = ctx.createOscillator(); o2.frequency.value = e.f * pk.partial; const g2 = ctx.createGain(); g2.gain.value = pk.partialGain; o2.connect(g2).connect(env);
        if (when >= 0) { env.gain.setValueCurveAtTime(c, when, len); o1.start(when); o2.start(when); }
        else { const from = Math.floor((-when / len) * (c.length - 1)); env.gain.setValueCurveAtTime(c.slice(from), 0, len + when); o1.start(0); o2.start(0); }
        o1.stop(Math.max(0, when) + len + 0.01); o2.stop(Math.max(0, when) + len + 0.01);
      }
    }
    const full = (await ctx.startRendering()).getChannelData(0), d = full.slice(P, P + N);
    let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = BED.peak / (pk || 1); for (let i = 0; i < N; i++) d[i] *= k;
    d.norm = k;
    return d;
  })());
}
// feedback voices
const buffers = new WeakMap();
function noiseBuffer(ctx, seconds, seed) {
  let m = buffers.get(ctx); if (!m) buffers.set(ctx, (m = {}));
  const key = seconds + ':' + seed; if (m[key]) return m[key];
  const n = Math.round(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate);
  b.getChannelData(0).set(xorshiftNoise(n, seed)); return (m[key] = b);
}
export function makeFeelBus(ctx, out) {
  const ws = ctx.createWaveShaper(), n = 4097, c = new Float32Array(n), k = FEEL.limit, norm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
  ws.curve = c; ws.oversample = 'none'; ws.connect(out); return ws;
}
function tone(ctx, out, when, { from, to, tau, attack = 0.0005, end, peak, ampTau }) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(from, when); o.frequency.setTargetAtTime(to, when, tau);
  const g = ctx.createGain(); g.gain.value = 0;
  const key = `t${attack}:${ampTau}:${end}`;
  g.gain.setValueCurveAtTime(curve(key, () => envCurve(end, attack, ampTau, end, end * 0.7)), when, end);
  const lvl = ctx.createGain(); lvl.gain.value = peak;
  o.connect(g).connect(lvl).connect(out); o.start(when); o.stop(when + end + 0.005); return [o];
}
export function playFeel(ctx, out, when, type, gain) {
  const D = FEEL.detent, B = FEEL.beadDrop, R = FEEL.beadRise, E = FEEL.edge;
  if (type === 'detent' || type === 'key') return tone(ctx, out, when, { from: D.from, to: D.to, tau: D.tau, attack: D.attack, end: D.end, peak: gain ?? (type === 'key' ? D.peakKey : D.peakDrag), ampTau: D.tau });
  if (type === 'release') return tone(ctx, out, when, { from: R.from, to: R.to, tau: R.tau, attack: 0.002, end: R.end, peak: R.peak, ampTau: 0.03 });
  if (type === 'edge') return tone(ctx, out, when, { from: E.f, to: E.f, tau: 1, attack: 0.0005, end: E.end, peak: E.peak, ampTau: E.tau });
  if (type === 'bead') {
    const bus = ctx.createGain(); bus.gain.value = B.peak * BEAD_TRIM; bus.connect(out);
    const nodes = tone(ctx, bus, when, { from: B.from, to: B.to, tau: B.tau, attack: 0.001, end: B.end, peak: 1, ampTau: B.tau });
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 0.05, 0x015);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = B.noiseHz; bp.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.value = 0;
    g.gain.setValueCurveAtTime(curve('bn', () => envCurve(0.04, 0.0005, B.noiseTau, 0.04).map(v => v * B.noiseGain)), when, 0.04);
    n.connect(bp).connect(g).connect(bus); n.start(when); n.stop(when + 0.045);
    return nodes.concat(n);
  }
  return [];
}
const BEAD_TRIM = 1;   // measured: the tone and noise peaks do not stack, so the bead voice peaks at its spec level
// the flow hiss: a looped noise bed whose band and level follow the head speed
export const flowFc = s => FEEL.flow.fc + FEEL.flow.fcSpan * clamp(Math.abs(s) / FEEL.flow.speed, 0, 1);
// below 24 u/s the hiss is fully off, so a resting liquid (and the bead at 0) is true silence
export const flowGain = s => FEEL.flow.gain * clamp((Math.abs(s) - FEEL.flow.quiet) / (FEEL.flow.speed - FEEL.flow.quiet), 0, 1);
export function makeFlow(ctx, out) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, BED.seconds, 0x015); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = FEEL.flow.q; bp.frequency.value = FEEL.flow.fc;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(bp).connect(g).connect(out);
  return { src, bp, g };
}
function encodeWav(chs, sr) {
  const ch = chs.length, n = chs[0].length, ab = new ArrayBuffer(44 + n * ch * 2), dv = new DataView(ab);
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { dv.setInt16(o, Math.round(clamp(chs[c][i], -1, 1) * 32767), true); o += 2; }
  return ab;
}
// the volume curve over the loop, sample by sample: same one-pole as setTargetAtTime, plus the hold-then-ramp to true zero
export function recGainCurve(sr = SR) {
  const N = Math.round(BED.seconds * sr), out = new Float32Array(N), a = 1 - Math.exp(-1 / (sr * BED.tau));
  let g = gainOf(recValue(0)), zeroFor = 0, ramp = null;
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < N; i++) {
    const v = recValue(i / sr);
    if (v === 0) {
      zeroFor += 1 / sr;
      if (zeroFor > BED.zeroHold) { if (!ramp) ramp = { from: g, left: BED.zeroRamp }; ramp.left -= 1 / sr; g = Math.max(0, ramp.from * (ramp.left / BED.zeroRamp)); }
      else g += (0 - g) * a;
    } else { zeroFor = 0; ramp = null; g += (gainOf(v) - g) * a; }
    if (pass === 2) out[i] = g;
  }
  return out;
}

// ---------- the rec loop: physics pre-rolled to a closed cycle ----------
let RECDATA = null;
export function recData() {
  if (RECDATA) return RECDATA;
  const per = Math.round(REC.ms / 1000 / PHYS.dt), c = makeChain(34);
  let Sf = 0, vs = 34;
  const frames = [], speed = new Float64Array(per);
  const aS = 1 - Math.exp(-PHYS.dt / SHINE.tauS);
  let seam = null;
  for (let loop = 0; loop <= REC.preroll; loop++) {
    for (let i = 0; i < per; i++) {
      const t = i * PHYS.dt, f = recDrive(t);
      stepChain(c, f, PHYS.dt);
      const lag = lengthOf(f) - c.p;
      Sf += (clamp(Math.max(c.pv, 0) / SHINE.speedFull, 0, 1) - Sf) * aS;
      vs = headValue(c.p);
      if (loop === REC.preroll) {
        speed[i] = c.pv;
        if (i % REC.stepsPerFrame === 0) frames.push({ chain: cloneChain(c), f, lag, S: Sf, vs, t });
      }
    }
    if (loop === REC.preroll - 1) seam = cloneChain(c);
  }
  let err = 0; for (let j = 0; j < PHYS.n; j++) err = Math.max(err, Math.abs(seam.q[j] - c.q[j]), Math.abs(seam.u[j] - c.u[j]) / 240);
  RECDATA = { frames, speed, seamErr: Math.max(err, Math.abs(seam.p - c.p), Math.abs(seam.Vr - c.Vr)), beadT: REC_T.bead, riseT: REC_T.rise };
  return RECDATA;
}
export function recState(n) {
  const R = recData(), k = mod(n, REC.frames), fr = R.frames[k], t = fr.t;
  const beta = recBeta(t), value = recValue(t), g = recGainSample(t);
  const prof = profile(fr.chain, beta, quiver(t - R.beadT), false, SCRATCH);
  return { frame: k, t, f: fr.f, value, head: fr.chain.p, headSpeed: fr.chain.pv, aMin: prof.aMin, neckW: prof.minW, lag: fr.lag,
    keyGain: keyGainOf(fr.S), beta, gain: g, gainTarget: gainOf(value), dotX: centreOf(fr.vs), vs: fr.vs, num: headNumber(fr.chain.p), glow: glowAt(t - (R.beadT + BEAD.inMs / 1000)) };
}
const SCRATCH = new Uint8Array(PROF_N * 4);
let GAIN_CURVE = null;
function recGainSample(t) { if (!GAIN_CURVE) GAIN_CURVE = recGainCurve(SR); return GAIN_CURVE[Math.round(mod(t, 7.5) * SR) % GAIN_CURVE.length]; }

export async function renderLoopAudio(opts = {}) {
  const N = Math.round(BED.seconds * SR), PRE = 0.5, P = Math.round(PRE * SR);
  const bed = await renderBed(SR), gain = recGainCurve(SR);
  // feedback bus: events of this pass plus the tails of the previous one, through the static soft limiter
  const ctx = new OfflineAudioContext(1, P + N, SR), bus = makeFeelBus(ctx, ctx.destination);
  const ev = opts.events || recEvents();
  if (!opts.noFeel) for (const e of ev) for (const shift of [0, -BED.seconds]) { const when = PRE + e.tMs / 1000 + shift; if (when >= 0) playFeel(ctx, bus, when, e.type, e.gain); }
  if (!opts.noFlow) {
    const R = recData(), fl = makeFlow(ctx, bus), span = PRE + BED.seconds, pts = Math.round(span * 240) + 1;
    const fc = new Float32Array(pts), fg = new Float32Array(pts);
    for (let i = 0; i < pts; i++) { const s = R.speed[mod(i - PRE * 240, R.speed.length)]; fc[i] = flowFc(s); fg[i] = flowGain(s); }
    fl.bp.frequency.setValueCurveAtTime(fc, 0, span); fl.g.gain.setValueCurveAtTime(fg, 0, span);
    fl.src.start(0, BED.seconds - PRE);
  }
  const feel = (await ctx.startRendering()).getChannelData(0).subarray(P, P + N);
  const mix = new Float32Array(N);
  for (let i = 0; i < N; i++) mix[i] = (opts.noBed ? 0 : bed[i] * gain[i]) + feel[i];
  const L = mix, Rr = Float32Array.from(mix);
  if (opts.raw) return { left: L, right: Rr, bed, gain, feel: Float32Array.from(feel), sampleRate: SR };
  return new Blob([encodeWav([L, Rr], SR)], { type: 'audio/wav' });
}

// ---------- liquid renderer (WebGL1) ----------
const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `
precision highp float;
uniform sampler2D uProf;
uniform vec2 uRes;
uniform float uScale, uX0, uX1, uK, uRy, uBead;
const float PN = ${PROF_N}.;
const vec3 F0 = vec3(${SHINE.F0.join(', ')});
vec2 prof(float x) {
  vec4 t = texture2D(uProf, vec2((clamp((x - ${GEO.groove.x}.) * 2., 0., PN - 1.) + .5) / PN, .5));
  return vec2((t.r * 65280. + t.g * 255.) / 65535. * ${W_MAX}., (t.b * 65280. + t.a * 255.) / 65535. * ${Z_MAX}.);
}
// squared normalised distance from the liquid spine: 1 on the outline
float rho2(vec2 P, float r, float grow) {
  float rc = min(r, .5 * (uX1 - uX0));
  float d = max(0., uX0 + rc - P.x) + max(0., P.x - (uX1 - rc));
  float rr = r * grow, rcc = rc * grow;
  return (d * d) / (rcc * rcc) + (P.y * P.y) / (rr * rr);
}
float lumE(float L) { return -log(1. - pow(clamp(L / 255., 0., .995), 2.2)) / (${SHINE.expo} * .87); }
float envE(vec3 R, float px) {
  // the horizon sags toward the sides (a round studio floor), so on caps and on the bead it bends into a smooth arc
  float y = R.y - ${ENV.horizon.y.toFixed(3)} + ${ENV.horizon.sag.toFixed(2)} * R.x * R.x;
  // sky, in luminance
  float below = ${ENV.glow.base.toFixed(1)} + ${(ENV.glow.L - ENV.glow.base).toFixed(1)} * exp(-max(y, 0.) / ${ENV.glow.fall});
  float above = mix(${ENV.sky.L0.toFixed(1)}, ${ENV.sky.L1.toFixed(1)}, smoothstep(${ENV.sky.y0.toFixed(2)}, ${ENV.sky.y1.toFixed(2)}, R.y));
  float Ls = mix(below, above, smoothstep(${(ENV.band.y - ENV.band.h).toFixed(3)}, ${(ENV.band.y + ENV.band.h).toFixed(3)}, R.y));
  float bd = smoothstep(${(ENV.band.h + ENV.band.soft).toFixed(3)}, ${(ENV.band.h - ENV.band.soft).toFixed(3)}, abs(R.y - ${ENV.band.y.toFixed(2)}));
  Ls = mix(Ls, ${ENV.band.L.toFixed(1)}, bd);
  float sx = 1. - smoothstep(${(ENV.strips.hx - 0.2).toFixed(2)}, ${(ENV.strips.hx + 0.05).toFixed(2)}, abs(R.x));
${ENV.strips.y.map(c => `  Ls = mix(Ls, ${ENV.strips.L.toFixed(1)}, sx * smoothstep(${(ENV.strips.h + ENV.strips.soft).toFixed(4)}, ${(ENV.strips.h - ENV.strips.soft).toFixed(4)}, abs(R.y - ${c.toFixed(2)})));`).join('\n')}
  // floor: from the horizon line down and round to the lower outline
  float ph = atan(R.y, R.z), p0 = ${Math.atan2(ENV.horizon.y, Math.sqrt(1 - ENV.horizon.y ** 2)).toFixed(4)}, p1 = ${Math.atan2(ENV.horizon.floorEnd, -Math.sqrt(1 - ENV.horizon.floorEnd ** 2)).toFixed(4)};
  float sf = smoothstep(0., .9, clamp((p0 - ph) / (p0 - p1), 0., 1.));
  float Lg = mix(${ENV.floor.L0.toFixed(1)}, ${ENV.floor.L1.toFixed(1)}, sf);
  Lg = mix(Lg, ${ENV.horizon.line.toFixed(1)}, (1. - smoothstep(0., ${ENV.horizon.lineW.toFixed(3)}, -y)));
  // the horizon is sharp facing the viewer and softens toward grazing angles, so it fans out smoothly round the caps and the bead
  float he = ${ENV.horizon.edge} + ${ENV.horizon.soften.toFixed(2)} * smoothstep(.35, -.2, R.z);
  float L = mix(Lg, Ls, smoothstep(-he, he, y));
  L = mix(L, ${ENV.side.L.toFixed(1)}, (1. - ${ENV.side.bead.toFixed(2)} * uBead) * smoothstep(${ENV.side.from.toFixed(2)}, ${ENV.side.to.toFixed(2)}, abs(R.x)));
  float E = lumE(L);
  // key strip, with faint softbox grid divisions fixed along the groove (slight parallax with the reflection)
  float ex = mix(4., 3., uBead), hx = mix(${KEY_HX.toFixed(2)}, .80, uBead);
  float m = pow(abs(R.x / hx), ex) + pow(abs((R.y - uRy) / ${KEY_HY.toFixed(3)}), ex);
  float kx = px + ${ENV.grid.parallax.toFixed(1)} * R.x, gd = 0.;
${ENV.grid.at.map(x => `  gd += exp(-pow((kx - ${x.toFixed(1)}) / ${ENV.grid.w.toFixed(1)}, 2.));`).join('\n')}
  // the key hangs in front: rays that wrap far behind the bead (never reached on the body) do not see it again
  float kf = smoothstep(-.5, -.32, R.z);
  return E + uK * kf * (1. - ${ENV.grid.depth.toFixed(2)} * min(gd, 1.)) * smoothstep(0., 1., clamp((1. - m) / .45, 0., 1.));
}
void main() {
  vec2 c = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec2 P = vec2(${GEO.groove.x}. + c.x, ${GEO.cy}. - (${GEO.groove.y}. + c.y));
  vec2 wz = prof(P.x);
  float r = max(.5 * wz.x, .5);
  // contact shadow: the same outline, 8 u lower, softened over 12 u
  float sg = 1. - .1 * uBead;
  float qs = rho2(P + vec2(0., 8.), r, sg);
  float sh = .65 * (1. - smoothstep(-12., 12., (sqrt(qs) - 1.) * r * sg));
  float q = rho2(P, r, 1.);
  float out_ = (sqrt(q) - 1.) * r;                     // u outside the outline
  float ao = ${AO.toFixed(2)} * (1. - smoothstep(0., ${AO_R.toFixed(1)}, out_));
  float under = max(sh, ao);
  float cov = clamp((1. - sqrt(q)) * r * uScale + .5, 0., 1.);
  if (cov <= 0.) { gl_FragColor = vec4(0., 0., 0., under); return; }
  float h = .5;
  vec2 wl = prof(P.x - h), wr = prof(P.x + h);
  float rl = max(.5 * wl.x, .5), rr = max(.5 * wr.x, .5);
  float ql = rho2(P - vec2(h, 0.), rl, 1.), qr = rho2(P + vec2(h, 0.), rr, 1.);
  // rounded tube: the cross-section is a half circle of the local half-width, so normals sweep the whole sky
  float s = sqrt(max(1. - q, 2e-4));
  float zx = (rr - rl) / (2. * h) * s - r * ((qr - ql) / (2. * h)) / (2. * s);
  float zy = -r * (2. * P.y / (r * r)) / (2. * s);
  vec3 n = normalize(vec3(-zx, -zy, 1.));
  float inside = (1. - sqrt(q)) * r;
  // the normal's tilt from the view saturates near the outline (soft knee), so grazing rays never fold back through the
  // studio and the outline carries no thin reflected lines of its own: it reflects the top of the sky, the floor, the side panels
  // on the bead (a sphere) the limit opens up, so the studio wraps all the way round to its outline
  float th = acos(clamp(n.z, 0., 1.)), thk = mix(${(ENV.tilt.knee * Math.PI / 180).toFixed(4)}, ${(ENV.tilt.beadKnee * Math.PI / 180).toFixed(4)}, uBead), thm = mix(${(ENV.tilt.max * Math.PI / 180).toFixed(4)}, ${(ENV.tilt.beadMax * Math.PI / 180).toFixed(4)}, uBead);
  float th2 = th < thk ? th : thk + (thm - thk) * (1. - 2. / (exp(2. * (th - thk) / (thm - thk)) + 1.));
  n = vec3(n.xy * (sin(th2) / max(sin(th), 1e-4)), cos(th2));
  vec3 V = normalize(vec3(${SHINE.view.map(v => v.toFixed(2)).join(', ')}));
  float nv = dot(n, V);
  vec3 R = 2. * nv * n - V;
  float E = envE(R, P.x);
  vec3 col = pow(1. - exp(-${SHINE.expo} * E * F0), vec3(1. / 2.2));
  // rim: a short inward gradient, brightest at the outline, lifting the reflection by at most ${ENV.rim.lift} levels
  col = min(col + ${(ENV.rim.lift / 255).toFixed(4)} * (1. - smoothstep(0., ${ENV.rim.width.toFixed(1)}, inside)), 1.);
  gl_FragColor = vec4(col * cov, cov + under * (1. - cov));
}`;
export function makeLiquidGL(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const u = { res: U('uRes'), scale: U('uScale'), x0: U('uX0'), x1: U('uX1'), k: U('uK'), ry: U('uRy'), bead: U('uBead'), prof: U('uProf') };
  const mk = (unit, w, h, data) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const profTex = mk(0, PROF_N, 1, new Uint8Array(PROF_N * 4));
  gl.uniform1i(u.prof, 0);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(prof, x0, x1, K, ry, beta, scale) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, profTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PROF_N, 1, gl.RGBA, gl.UNSIGNED_BYTE, prof);
      gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform1f(u.scale, scale);
      gl.uniform1f(u.x0, x0); gl.uniform1f(u.x1, x1); gl.uniform1f(u.k, K); gl.uniform1f(u.ry, ry); gl.uniform1f(u.bead, beta);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    release() {
      gl.deleteTexture(profTex); gl.deleteBuffer(vb); gl.deleteProgram(pr);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    }
  };
}

// ---------- page ----------
function grainTile(alpha) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
  const nz = xorshiftNoise(128 * 128, 0x9e37);
  for (let i = 0; i < 128 * 128; i++) { const v = nz[i] > 0 ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = Math.round(255 * alpha); }
  g.putImageData(im, 0, 0); return c.toDataURL();
}
// two layouts in body units: landscape 720×432, portrait 360×400 (the groove and everything in it at ×0.5)
const LAYOUT = {
  land: { bw: 720, bh: 432, br: 28, edge: 28, g: 1, gx: 40, gy: 134, numBase: 72, numSize: 56, tickY: 322, dotY: 346 },
  port: { bw: 360, bh: 400, br: 24, edge: 24, g: 0.5, gx: 20, gy: 166, numBase: 88, numSize: 44, tickY: 262, dotY: 282 },
};
// Inter: with line-height 1 the baseline sits 0.863 em below the box top and cap tops 0.136 em below it
const BASE = 0.863, CAPTOP = 0.136;

const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.cr-root { --u: 1; position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1;
  font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
.cr-page { position: absolute; inset: 0; background-image: var(--cr-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 0; }
.cr-stage { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; visibility: hidden; }
.cr-stage.cr-ready { visibility: visible; }
.cr-device { position: relative; }
.cr-body { position: relative; border-radius: 28px;
  background:
    linear-gradient(115deg, transparent 20%, rgba(255, 255, 255, 0.035) 34%, transparent 48%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0) 42%),
    radial-gradient(120% 120% at 100% 100%, rgba(0, 0, 0, 0.25), transparent 60%),
    #151517;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(0, 0, 0, 0.6);
  isolation: isolate; user-select: none; -webkit-user-select: none;
  opacity: 0; transition: opacity 160ms linear; }
.cr-ready .cr-body { opacity: 1; }
.cr-still .cr-body, .cr-still .cr-label { transition: none; }
.cr-grain { position: absolute; inset: 0; border-radius: inherit; background-image: var(--cr-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 0; }
.cr-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.03) 40%, rgba(255, 255, 255, 0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); pointer-events: none; z-index: 3; }
.cr-shadow { position: absolute; left: 11%; width: 78%; pointer-events: none;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.75), transparent); filter: blur(14px); }
.cr-bevel { position: absolute; pointer-events: none; z-index: 1; background: linear-gradient(160deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0) 60%); }
.cr-groove { position: absolute; overflow: hidden; z-index: 1; background: #0A0A0B; touch-action: none; }
.cr-groove canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 1; }
.cr-floor { position: absolute; inset: 0; pointer-events: none; z-index: 0;
  background:
    linear-gradient(to bottom, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0) var(--lip)),
    linear-gradient(to left, rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0) var(--end));
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.06); border-radius: inherit; }
.cr-ring { position: absolute; pointer-events: none; z-index: 2; border-radius: 999px; box-shadow: 0 0 0 2px rgba(232, 230, 225, 0.6); opacity: 0; }
.cr-focus .cr-ring { opacity: 1; }
.cr-tick { position: absolute; width: 1px; background: rgba(232, 230, 225, 0.22); z-index: 1; pointer-events: none; }
.cr-tick.cr-major { background: rgba(232, 230, 225, 0.40); }
.cr-dot { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 0; pointer-events: none; will-change: transform; }
.cr-dot > i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }
.cr-glow { background: radial-gradient(closest-side, rgba(255, 181, 71, 0.22), rgba(255, 181, 71, 0.08) 60%, rgba(255, 181, 71, 0)); z-index: 0; transform: translate(-50%, -50%) scale(var(--gs, 1)) !important; }
.cr-pip { background: ${AMBER}; z-index: 1; }
.cr-label { position: absolute; z-index: 2; line-height: 1; white-space: nowrap; opacity: 0; transform: translateY(4px);
  transition: opacity 300ms ease-out, transform 300ms ease-out; pointer-events: none; }
.cr-settled .cr-label { opacity: 1; transform: none; }
.cr-brand { font-size: 13px; font-weight: 600; letter-spacing: 0.12em; color: #8A8A8A; }
.cr-num { font-weight: 500; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-align: right; color: #E8E6E1; opacity: 1; transform: none; }
.cr-name { font-weight: 500; letter-spacing: -0.03em; color: #E8E6E1; }
.cr-no { font-size: 13px; font-variant-numeric: tabular-nums; color: #8A8A8A; }
.cr-hint { margin: 24px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; opacity: 0; transition: opacity 300ms ease-out; }
.cr-settled .cr-hint { opacity: 1; }
.cr-sound { position: absolute; top: 20px; right: 24px; z-index: 5; font: inherit; font-size: 13px; line-height: 1;
  color: #8A8A8A; background: none; border: 0; padding: 0; transition: color 0.15s ease; }
.cr-sound b { font-weight: 500; color: #E8E6E1; }
.cr-sound:hover, .cr-sound:focus-visible { color: #E8E6E1; }
.cr-sound:focus-visible { outline: 2px solid rgba(232, 230, 225, 0.6); outline-offset: 4px; }
.cr-range { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; opacity: 0; }
.cr-og .cr-hint, .cr-og .cr-sound { display: none; }
@media (prefers-reduced-motion: reduce) {
  .cr-body, .cr-label, .cr-hint { transition: none; }
  .cr-label { transform: none; }
}
`;
const TEMPLATE = `
<div class="cr-page"></div>
<div class="cr-stage">
  <div class="cr-device">
    <div class="cr-shadow"></div>
    <div class="cr-body">
      <div class="cr-grain"></div>
      <span class="cr-label cr-brand">LUMEN</span>
      <span class="cr-label cr-num" aria-hidden="true">84</span>
      <div class="cr-bevel"></div>
      <div class="cr-groove">
        <div class="cr-floor"></div>
        <canvas aria-hidden="true"></canvas>
        <input class="cr-range" type="range" min="0" max="100" step="1" value="84" aria-label="Volume" aria-valuetext="84 percent" aria-orientation="horizontal">
      </div>
      <div class="cr-ring"></div>
      <div class="cr-ticks" aria-hidden="true"></div>
      <div class="cr-dot" aria-hidden="true"><i class="cr-glow"></i><i class="cr-pip"></i></div>
      <span class="cr-label cr-name">Chrome</span>
      <span class="cr-label cr-no">Nº 015</span>
    </div>
  </div>
  <p class="cr-hint">Drag or use ← → · Shift for ±10</p>
</div>
<button class="cr-sound" type="button" aria-pressed="true">Sound <b>On</b></button>`;
function injectStyle() {
  if (document.getElementById('cr-style')) return;
  const el = document.createElement('style'); el.id = 'cr-style'; el.textContent = STYLE; document.head.appendChild(el);
}

export function mountChrome(root, opts = {}) {
  // opts: rec (deterministic loop), og (still card), soundEl (use the host's Sound button)
  const rec = !!opts.rec, og = !!opts.og;
  injectStyle();
  const host = document.createElement('div');
  host.className = 'cr-root' + (rec || og ? ' cr-og' : '');
  host.style.cssText = 'position:absolute;inset:0;';
  host.innerHTML = TEMPLATE;
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)'), mqHover = matchMedia('(hover: hover)');
  const reduced = !rec && !og && mqReduce.matches;
  const hover = mqHover.matches;
  const $ = s => host.querySelector(s);
  const stage = $('.cr-stage'), body = $('.cr-body'), groove = $('.cr-groove'), canvas = $('.cr-groove canvas'), range = $('.cr-range');
  const num = $('.cr-num'), dot = $('.cr-dot'), glow = $('.cr-glow'), pip = $('.cr-pip'), ticks = $('.cr-ticks'), hint = $('.cr-hint');
  const shadow = $('.cr-shadow'), bevel = $('.cr-bevel'), ring = $('.cr-ring'), floor = $('.cr-floor');
  let soundBtn = $('.cr-sound');
  if (opts.soundEl) { soundBtn.remove(); soundBtn = opts.soundEl; }
  host.style.setProperty('--cr-grain', `url(${grainTile(1)})`);
  if (!hover && hint) hint.textContent = 'Tap to start sound';
  for (let k = 0; k < GEO.scale.count; k++) { const t = document.createElement('i'); t.className = 'cr-tick' + (k % 2 === 0 ? ' cr-major' : ''); ticks.appendChild(t); }
  const offs = [];
  const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); offs.push(() => el.removeEventListener(type, fn, o)); };
  let raf = 0, destroyed = false;
  const frame = fn => { if (!destroyed) raf = requestAnimationFrame(fn); };

  let u = 1, dpr = 1, Lyt = LAYOUT.land, scale = 1;
  const px = v => `${(v * u).toFixed(3)}px`;
  const toBody = x => Lyt.gx + (x - GEO.groove.x) * Lyt.g;   // landscape groove x → body x
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    const portrait = !rec && !og && vw < 600 && vh > vw;
    Lyt = portrait ? LAYOUT.port : LAYOUT.land;
    if (rec || og) u = (vh * 0.80) / Lyt.bh;
    else { const W = Math.min(720, vw * 0.92); u = W / Lyt.bw; if (!portrait) u = Math.min(u, (vh * 0.86) / Lyt.bh); }
    host.style.setProperty('--u', u.toFixed(4));
    const g = Lyt.g, gw = GEO.groove.w * g, gh = GEO.groove.h * g;
    Object.assign(body.style, { width: px(Lyt.bw), height: px(Lyt.bh), borderRadius: px(Lyt.br) });
    Object.assign(shadow.style, { height: px(22), top: `calc(100% - ${px(11)} + ${px(6)})` });
    Object.assign(groove.style, { left: px(Lyt.gx), top: px(Lyt.gy), width: px(gw), height: px(gh), borderRadius: px(gh / 2) });
    Object.assign(bevel.style, { left: px(Lyt.gx - 2 * g), top: px(Lyt.gy - 2 * g), width: px(gw + 4 * g), height: px(gh + 4 * g), borderRadius: px(gh / 2 + 2 * g) });
    Object.assign(ring.style, { left: px(Lyt.gx - 4), top: px(Lyt.gy - 4), width: px(gw + 8), height: px(gh + 8) });
    floor.style.setProperty('--lip', px(12 * g)); floor.style.setProperty('--end', px(24 * g));
    // scale ticks: 2 device pixels wide, left edge on an even device pixel
    dpr = Math.min(2, devicePixelRatio || 1);
    const bodyLeft = body.getBoundingClientRect().left;
    [...ticks.children].forEach((t, k) => {
      const x = toBody(GEO.scale.x0 + GEO.scale.step * k) * u, hgt = (k % 2 === 0 ? 12 : 6) * g * u;
      const snapX = Math.round((bodyLeft + x) * dpr / 2) * 2 / dpr - bodyLeft;
      Object.assign(t.style, { left: `${snapX.toFixed(3)}px`, top: `${(Lyt.tickY * u - hgt / 2).toFixed(3)}px`, height: `${hgt.toFixed(3)}px`, width: `${(2 / dpr).toFixed(3)}px` });
    });
    const d = GEO.dotD * u, gr = GEO.glowR * 2 * u;
    Object.assign(pip.style, { width: `${d}px`, height: `${d}px` });
    Object.assign(glow.style, { width: `${gr}px`, height: `${gr}px` });
    // text
    const e = Lyt.edge * u, $s = (el, o) => Object.assign(el.style, o);
    $s($('.cr-brand'), { left: `${e}px`, top: `${e - CAPTOP * 13}px` });
    const nfs = Lyt.numSize * u; $s(num, { right: `${e}px`, fontSize: `${nfs}px`, top: `${Lyt.numBase * u - BASE * nfs}px` });
    const name = $('.cr-name'), fs = clamp(32 * u, 22, 32); $s(name, { left: `${e}px`, fontSize: `${fs}px`, bottom: `${e - (1 - BASE) * fs}px` });
    $s($('.cr-no'), { right: `${e}px`, bottom: `${e - (1 - BASE) * 13}px` });
    canvas.width = Math.round(gw * u * dpr); canvas.height = Math.round(gh * u * dpr);
    scale = (canvas.width / gw) * g;
    drawn = null;
  }
  let gl = null; try { gl = makeLiquidGL(canvas); } catch (e) { console.error(e); }
  const prof = new Uint8Array(PROF_N * 4);
  let drawn = null, lastNum = null, lastDot = null, lastGlow = null;
  function paint(chain, beta, qv, K, ry, flat) {
    const r = profile(chain, beta, qv, flat, prof);
    if (gl) gl.draw(prof, r.x0, r.x1, K, ry, beta, scale);
    return r;
  }
  function paintDial(value, vs, gs) {
    if (value !== lastNum) { num.textContent = String(value); lastNum = value; }
    const x = toBody(centreOf(vs)) * u, y = Lyt.dotY * u;
    // the pip centre lands on an even device pixel in the loop so 4:2:0 video keeps its colour
    const xs = rec || og ? Math.round(x * dpr / 2) * 2 / dpr : x;
    const key = xs.toFixed(3) + ',' + y.toFixed(3);
    if (key !== lastDot) { dot.style.transform = `translate(${xs.toFixed(3)}px, ${y.toFixed(3)}px)`; lastDot = key; }
    if (gs !== lastGlow) { glow.style.setProperty('--gs', gs.toFixed(4)); lastGlow = gs; }
  }
  const stripY = t => SHINE.ry + SHINE.drift * Math.sin((2 * Math.PI * t) / SHINE.periodS);

  // ---------- rec ----------
  function recStep(n) {
    const st = recState(n), R = recData(), fr = R.frames[st.frame];
    paint(fr.chain, st.beta, quiver(st.t - R.beadT), st.keyGain, stripY(st.t), false);
    paintDial(st.num, st.vs, st.glow);
    return st;
  }

  // ---------- live ----------
  const S = { chain: makeChain(0), f: 0, value: VOL_DEFAULT, drive: null, drag: null, beta: 1, bead: { dir: 1, t0: -1e9, from: 1 }, Sf: 0, vs: 0, glowT: -1e9, entry: null, demo: null, settled: false, acc: 0 };
  const head = reduced ? PHYS.headReduced : PHYS.head;
  let ctx = null, master = null, vol = null, bedFade = null, feel = null, flow = null, bedSrc = null, soundOn = true, unlocked = false, zeroTimer = 0;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain(); master.gain.value = soundOn ? 1 : 0; master.connect(ctx.destination);
      vol = ctx.createGain(); vol.gain.value = gainOf(S.value); vol.connect(master);
      bedFade = ctx.createGain(); bedFade.gain.value = 0; bedFade.connect(vol);
      feel = makeFeelBus(ctx, master);
      if (!reduced) { flow = makeFlow(ctx, feel); flow.src.start(); }
      renderBed(ctx.sampleRate).then(d => {
        if (destroyed || !ctx) return;
        const b = ctx.createBuffer(1, d.length, ctx.sampleRate); b.getChannelData(0).set(d);
        bedSrc = ctx.createBufferSource(); bedSrc.buffer = b; bedSrc.loop = true; bedSrc.connect(bedFade);
        const now = ctx.currentTime; bedSrc.start(now + 0.01);
        bedFade.gain.setValueAtTime(0, now + 0.01); bedFade.gain.linearRampToValueAtTime(1, now + 0.01 + BED.fadeIn);
      }).catch(() => {});
    }
    if (ctx.state !== 'running') ctx.resume();
    unlocked = true;
    return ctx;
  }
  const live = () => ctx && ctx.state === 'running';
  let lastTick = -1e9;
  function feelSound(type) {
    const now = performance.now();
    if (type === 'detent' || type === 'key') { if (now - lastTick < FEEL.detent.gap) return; lastTick = now; }
    if (live()) playFeel(ctx, feel, ctx.currentTime + 0.003, type);
  }
  function setGain(v) {
    if (!vol) return;
    const now = ctx.currentTime; clearTimeout(zeroTimer);
    vol.gain.cancelScheduledValues(now); vol.gain.setTargetAtTime(gainOf(v), now, BED.tau);
    if (v === 0) zeroTimer = setTimeout(() => {
      if (!vol || S.value !== 0) return; const t = ctx.currentTime;
      vol.gain.cancelScheduledValues(t); vol.gain.setValueAtTime(vol.gain.value, t); vol.gain.linearRampToValueAtTime(0, t + BED.zeroRamp);
    }, BED.zeroHold * 1000);
  }
  let ariaAt = -1e9, ariaVal = null, ariaTimer = 0;
  function syncAria(force) {
    const now = performance.now(), v = S.value;
    const put = () => { ariaAt = performance.now(); ariaVal = S.value; range.value = String(S.value); range.setAttribute('aria-valuetext', `${S.value} percent`); };
    clearTimeout(ariaTimer);
    if (v === ariaVal) return;
    if (force || now - ariaAt > 150) put(); else ariaTimer = setTimeout(put, 150 - (now - ariaAt));
  }
  // value changes: number, amber dot, gain, bead state, detents
  function commit(v, src) {
    v = clamp(Math.round(v), VOL_MIN, VOL_MAX);
    const prev = S.value; if (v === prev) return;
    S.value = v; setGain(v); syncAria();
    if (src === 'drag' || src === 'wheel') {
      const lo = Math.min(prev, v), hi = Math.max(prev, v);
      let cross = false; for (let m = Math.ceil((lo + 1) / 10) * 10; m <= hi; m += 10) if (m !== 0 && (v > prev ? m <= v && m > prev : m >= v && m < prev)) cross = true;
      if (cross && v !== 0) feelSound('detent');
    } else if (src === 'key' && v !== 0) feelSound('key');
    if (v <= BEAD.enter && S.bead.dir < 0) beadTo(1); else if (v >= BEAD.exit && S.bead.dir > 0) beadTo(-1);
  }
  function beadTo(dir) {
    const now = performance.now();
    S.bead = { dir, t0: now, from: S.beta };
    if (dir > 0) { S.glowT = now + (reduced ? BEAD.reducedMs : BEAD.inMs); setTimeout(() => { if (S.bead.dir > 0 && S.bead.t0 === now) feelSound('bead'); }, FEEL.beadDrop.delay * 1000); }
    else feelSound('release');
  }
  function betaAt(now) {
    const b = S.bead, s = now - b.t0;
    if (reduced) { const x = clamp(s / BEAD.reducedMs, 0, 1); return b.dir > 0 ? b.from + (1 - b.from) * x : b.from * (1 - x); }
    return b.dir > 0 ? b.from + (1 - b.from) * easeIn(s / BEAD.inMs) : b.from * (1 - easeOut(s / BEAD.outMs));
  }
  // drive sources
  function tweenTo(v, now) { S.drive = { kind: 'tween', from: S.f, to: v, t0: now }; }
  function stopAuto() { S.demo = null; if (S.entry) { S.entry = null; settle(); } }
  function settle() { if (S.settled) return; S.settled = true; host.classList.add('cr-settled'); }
  function driveAt(now) {
    if (S.drag) return S.drag.f;
    if (S.entry) {
      const e = S.entry, s = now - e.t0;
      if (s < ENTRY.beadMs) return 0;
      if (!e.released) { e.released = true; beadTo(-1); }
      return e.to;
    }
    if (S.demo) {
      const d = S.demo, s = now - d.t0; let acc = 0;
      for (const [a, b, ms] of GUIDE.legs) { if (s < acc + ms) return a + (b - a) * easeGuide((s - acc) / ms); acc += ms; }
      return DRIFT.mid - DRIFT.amp * Math.cos((2 * Math.PI * (s - acc)) / DRIFT.period);
    }
    if (S.drive && S.drive.kind === 'tween') { const x = (now - S.drive.t0) / TWEEN_MS; if (x >= 1) { S.f = S.drive.to; S.drive = null; return S.f; } return S.drive.from + (S.drive.to - S.drive.from) * easeOutCubic(x); }
    return S.f;
  }
  // pointer
  function pointerF(e) {
    const r = body.getBoundingClientRect(), xb = (e.clientX - r.left) / u;
    const x = GEO.groove.x + (xb - Lyt.gx) / Lyt.g;
    return clamp((x - 120) / 4.8, 0, 100);
  }
  on(groove, 'pointerdown', e => {
    if (e.button !== 0 || rec || og) return;
    ensureAudio(); stopAuto();
    groove.setPointerCapture(e.pointerId);
    viaPointer = true; host.classList.remove('cr-focus');
    range.focus({ preventScroll: true });
    S.drag = { id: e.pointerId, f: pointerF(e) }; S.drive = null;
    commit(S.drag.f, 'drag'); e.preventDefault();
  });
  on(groove, 'pointermove', e => { if (!S.drag || e.pointerId !== S.drag.id) return; S.drag.f = pointerF(e); commit(S.drag.f, 'drag'); });
  const end = e => { if (!S.drag || e.pointerId !== S.drag.id) return; S.f = S.drag.f; S.drag = null; };
  on(groove, 'pointerup', end); on(groove, 'pointercancel', end);
  // keys
  let keyTimer = 0, keyRep = 0;
  function stepBy(d) {
    const now = performance.now(), to = clamp(S.value + d, VOL_MIN, VOL_MAX);
    if (to === S.value) { if (d > 0 && S.value === VOL_MAX) feelSound('edge'); return; }
    if (reduced) { S.f = to; S.drive = null; } else tweenTo(to, now);
    commit(to, 'key');
  }
  function setTo(v) { const now = performance.now(); if (v === S.value) return; if (reduced) { S.f = v; S.drive = null; } else tweenTo(v, now); commit(v, 'key'); }
  on(range, 'keydown', e => {
    if (rec || og) return;
    const big = e.shiftKey ? KEYS.big : 1; let act = null;
    switch (e.key) {
      case 'ArrowRight': case 'ArrowUp': act = () => stepBy(big); break;
      case 'ArrowLeft': case 'ArrowDown': act = () => stepBy(-big); break;
      case 'PageUp': act = () => stepBy(KEYS.big); break;
      case 'PageDown': act = () => stepBy(-KEYS.big); break;
      case 'Home': act = () => setTo(0); break;
      case 'End': act = () => setTo(100); break;
    }
    if (!act) return;
    e.preventDefault(); ensureAudio(); stopAuto();
    if (e.repeat) return;
    clearTimeout(keyTimer); clearInterval(keyRep); act();
    keyTimer = setTimeout(() => { keyRep = setInterval(act, KEYS.every); }, KEYS.delay);
  });
  const keyUp = () => { clearTimeout(keyTimer); clearInterval(keyRep); };
  on(range, 'keyup', keyUp); on(range, 'blur', keyUp);
  on(range, 'input', () => { stopAuto(); setTo(Number(range.value)); });
  // the ring shows for keyboard focus only: a pointer press focuses the control without it
  let viaPointer = false;
  const focusRing = () => host.classList.toggle('cr-focus', document.activeElement === range && !viaPointer && range.matches(':focus-visible'));
  on(range, 'focus', focusRing); on(range, 'blur', () => { viaPointer = false; focusRing(); });
  on(range, 'keydown', () => { if (viaPointer) { viaPointer = false; focusRing(); } });
  // wheel
  let wheelAcc = 0, wheelTimer = 0;
  on(groove, 'wheel', e => {
    if (rec || og) return;
    e.preventDefault(); stopAuto();
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1, per = e.shiftKey ? WHEEL.perBig : WHEEL.per;
    wheelAcc += -(e.deltaY || e.deltaX) * k;
    while (Math.abs(wheelAcc) >= per) { const d = Math.sign(wheelAcc) * (e.shiftKey ? 10 : 1); wheelAcc -= Math.sign(wheelAcc) * per; const to = clamp(S.value + d, 0, 100); if (to !== S.value) { tweenTo(to, performance.now()); commit(to, 'wheel'); } }
    clearTimeout(wheelTimer); wheelTimer = setTimeout(() => (wheelAcc = 0), WHEEL.settle);
  }, { passive: false });
  // sound switch
  const paintSound = () => { soundBtn.setAttribute('aria-pressed', String(soundOn)); const b = soundBtn.querySelector('b'); if (b) b.textContent = soundOn ? 'On' : 'Off'; };
  on(soundBtn, 'click', () => {
    soundOn = !soundOn; paintSound();
    if (soundOn) ensureAudio();
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(soundOn ? 1 : 0, t + 0.02); }
  });
  paintSound();
  // first gesture anywhere also unlocks sound
  on(window, 'keydown', e => { if (!unlocked && !e.metaKey && !e.ctrlKey && soundOn && document.activeElement === range) ensureAudio(); });

  let lastNow = 0;
  function frameLive(now) {
    if (destroyed) return;
    const dtF = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
    const f = driveAt(now); S.f = S.drag ? S.drag.f : S.drive ? S.f : f; if (S.drive && S.drive.kind === 'tween') S.f = f;
    if (S.demo) commit(f, 'demo');
    if (S.entry && S.entry.released) {
      // the number counts up with the liquid
      const shown = headNumber(S.chain.p);
      if (shown !== lastNum) num.textContent = String(shown), (lastNum = shown);
      const s = now - S.entry.t0 - ENTRY.beadMs;
      if (s > 400 && Math.abs(S.chain.pv) < 6 && Math.abs(lengthOf(f) - S.chain.p) < 2) {
        const to = S.entry.to; S.entry = null; S.value = -1; commit(to, 'entry'); S.f = to; settle();
        if (!hover && !reduced) S.demo = { t0: now };
      }
    }
    S.acc += dtF; let n = 0;
    const aS = 1 - Math.exp(-PHYS.dt / SHINE.tauS);
    while (S.acc >= PHYS.dt && n < PHYS.maxSteps) {
      stepChain(S.chain, S.f, PHYS.dt, head);
      const lag = lengthOf(S.f) - S.chain.p;
      S.Sf += ((reduced ? 0 : clamp(Math.max(S.chain.pv, 0) / SHINE.speedFull, 0, 1)) - S.Sf) * aS;
      S.vs = headValue(S.chain.p);
      S.acc -= PHYS.dt; n++;
    }
    if (n === PHYS.maxSteps) S.acc = 0;
    S.beta = betaAt(now);
    const qv = S.bead.dir > 0 && !reduced ? quiver((now - S.bead.t0) / 1000) : 0;
    const t = now / 1000;
    paint(S.chain, S.beta, qv, keyGainOf(S.Sf), reduced ? SHINE.ry : stripY(t), reduced);
    if (!S.entry) { const shown = headNumber(S.chain.p); if (shown !== lastNum) num.textContent = String(shown), (lastNum = shown); }
    paintDial(lastNum ?? S.value, S.entry && !S.entry.released ? 0 : S.vs, glowAt((now - S.glowT) / 1000));
    if (flow && live()) {
      const sp = reduced ? 0 : S.chain.pv, ct = ctx.currentTime;
      flow.bp.frequency.setTargetAtTime(flowFc(sp), ct, 0.02); flow.g.gain.setTargetAtTime(flowGain(sp), ct, 0.02);
    }
    frame(frameLive);
  }

  // ---------- boot ----------
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  (async () => {
    try { await document.fonts.load(`500 56px "Inter Var"`); await document.fonts.load(`600 13px "Inter Var"`); await document.fonts.ready; } catch (e) {}
    if (destroyed) return;
    layout();
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => layout()); ro.observe(host); offs.push(() => ro.disconnect()); }
    else on(window, 'resize', layout);
    if (rec || og) {
      host.classList.add('cr-settled', 'cr-still');
      recData(); recStep(0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      stage.classList.add('cr-ready'); if (rec) window.__chromeReady = true; resolveReady();
      return;
    }
    const to = hover ? ENTRY.toPointer : ENTRY.toDemo;
    if (reduced) {
      S.chain = makeChain(to); S.f = to; S.value = to; S.vs = to; S.beta = 0; S.bead = { dir: -1, t0: -1e9, from: 0 }; settle(); syncAria(true);
      if (!hover) hint.textContent = 'Tap to start sound';
    } else {
      S.value = 0; S.vs = 0; S.entry = { t0: 0, to, released: false }; num.textContent = '0'; lastNum = 0;
    }
    paint(S.chain, S.beta, 0, SHINE.key, SHINE.ry, reduced); paintDial(S.value, S.vs, 1);
    frame(now => {
      stage.classList.add('cr-ready');
      if (S.entry) S.entry.t0 = now;
      lastNow = now; frame(frameLive); resolveReady();
    });
  })();

  const api = {
    fps: REC.fps, frames: REC.frames, durationMs: REC.ms, ready,
    step: n => recStep(n),
    state: n => (n == null ? { f: S.f, value: S.value, head: S.chain.p, beta: S.beta, settled: S.settled } : recState(n)),
    events: () => recEvents(),
    renderAudio: o => renderLoopAudio(o),
    destroy() {
      if (destroyed) return; destroyed = true;
      cancelAnimationFrame(raf); clearTimeout(wheelTimer); clearTimeout(keyTimer); clearInterval(keyRep); clearTimeout(zeroTimer); clearTimeout(ariaTimer);
      if (ctx) { try { bedSrc && bedSrc.stop(); flow && flow.src.stop(); } catch (e) {} ctx.close().catch(() => {}); ctx = null; }
      offs.splice(0).forEach(f => f());
      if (gl) gl.release();
      host.remove();
      if (rec) window.__chromeReady = false;
    },
  };
  return api;
}
