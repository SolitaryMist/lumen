// Sunlight — a switch that lets the sun in.
// The track is a small warm-grey plaster wall and the dial a raised plaster disc on it. The dial's travel is the sun's
// path: flipping the switch on moves the sun across the sky, a patch of daylight with window-mullion shadows crosses the
// wall from left to right, and motes in the light shaft light up. Flipping it off returns the wall to cool skylight.
// Every pixel is projected along the sun direction onto a tilted skylight; the shaft is integrated along the view ray.
// Every tuning value lives in the constants below; the page, the ?rec loop and the offline audio share them.

// ---------- constants ----------
export const AMBER = '#FFB547';
// layouts in body units (u). The scene (window, penumbra, shaft depth, motes) is written in landscape wall units;
// portrait draws the same scene at sc = 320/600.
const LAYOUT = {
  land: { bw: 720, bh: 432, br: 28, edge: 28, track: { x: 60, y: 120, w: 600, h: 176, r: 88 },
    dial: { R: 64, cy: 88, cx0: 88, cx1: 512 }, sc: 1, motes: 64 },
  port: { bw: 360, bh: 440, br: 24, edge: 24, track: { x: 20, y: 160, w: 320, h: 96, r: 48 },
    dial: { R: 34, cy: 48, cx0: 48, cx1: 272 }, sc: 320 / 600, motes: 40 },
};
// scene (landscape wall units, wall at z = 0, x right, y up from the track bottom, z towards the viewer)
export const SCENE = {
  ZB: 150, K: 0.5,                              // skylight plane z = ZB + K·y
  // the opening is larger than the first cut (x1 360 → 384, y0 95 → 71, y1 288 → 314), so with the sun fully on the patch covers
  // the capsule's whole right-end arc (the lower-right edge and the top of it were cut) and stays clear of it while the sun
  // drifts. The bars keep their places.
  win: { x0: 40, x1: 384, y0: 71, y1: 314, bar: 10, bars: [146.66667, 253.33333], yc: 206.94 },
  pen: { a: 0.045, t0: 215, min: 1.5, max: 14 },  // penumbra w = clamp(a·(t − t0), min, max)
  sky: { tx: -0.55, ty: 0.36, a: 0.20 },          // the fixed skylight direction and its very soft edge
  dialH: 14, dialEdge: 7, dialShadow: 1.4, aoK: 0.55, aoLen: 9,
  topShade: { k: 0.45, len: 6 },
  rim: 0.03,                                      // inner rim highlight along the track edge, 1 u wide: col += (1 − col)·rim
};
// sun: p is the dial's travel 0…1; h = 1 − (1 − p)²
export const SUN = { tx0: 1.8, tx1: -1.0, ty: 0.42, tyArc: 0.03, gate: 0.08 };
// after switching on the sun keeps moving west: the patch creeps `shift` u further (measured at y = 88), easing in from
// `start` of the way through the on move over `rampIn` s, and easing out over `rampOut` s once the off move begins
export const DRIFT = { shift: 6, start: 0.6, rampIn: 0.6, rampOut: 0.6 };
export const LIGHT = { sun: 1.55, sky: 0.10, amb: 0.010, kWall: 0.05, kVol: 0.6, kDust: 0.6, expo: 1.6,
  cSun: [1.0, 0.90, 0.76], cSky: [0.66, 0.76, 0.95], cAmb: [0.85, 0.82, 0.78], alb: [0.74, 0.71, 0.665], dialAlb: 1.10, mott: 0.06 };
// gapA: inside the shaft, the air behind the window bars is drawn as if the bars were 1.5× as deep along the view ray,
// so their dark gaps read in the haze (the plain integral leaves them about 5 levels deep mid-shaft)
export const SHAFT = { steps: 32, depth: 160, fall: 45, sigma: 0.0055, dial: 0.15, gapA: 1.5 };
export const DUST = { seed: 0x017, n: 64, z0: 8, z1: 100, r0: 0.8, r1: 1.3, b0: 0.45, b1: 1.0, sigma: 0.6, gain: 0.9, ax: [7, 2.5], ay: [4, 2] };
export const GRAIN = { cell1: 2.0, cell2: 4.5, h1: 0.55, h2: 0.35 };
// motion: the dial runs cubic-bezier(0.45, 0, 0.25, 1) over 1100 ms to 5 u past the target, then 220 ms back
export const MOVE = { ease: [0.45, 0, 0.25, 1], back: [0.45, 0, 0.55, 1], D: 1.1, over: 5, backS: 0.22,
  kRef: 1000, offK: 0.4,   // motion lift k = |v| / 1000 u/s; the switch-off direction counts ×0.4
  tapU: 4, spring: { k: 420, c: 40, vMax: 1500, vFlip: 400 }, overpull: 6, dragTau: 0.05 };
export const ENTRY = { fade: 160, at: 240, textDelay: 120, text: 300 };
export const REDUCED = { ms: 200 };

// sound
export const SR = 48000;
export const SOUND = {
  air: { seed: 0x017, fc: 700, fcSpan: 900, q: 0.7, gain: 0.022, off: 0.6, pan: 0.6, rate: 240 },
  settle: { noiseHz: 2200, noiseQ: 1.2, noiseTau: 0.005, noisePeak: 0.05, from: 180, to: 140, tau: 0.035, peak: 0.045,
    attack: 0.002, end: 0.12, offPitch: 0.84, gap: 0.12, trim: 0.62 },
  limit: 1.2, out: 1.0, ramp: 0.02,
};

// ?rec loop (7.5 s): frame 0 is the on-switch 470 ms in (p = 0.6). After it settles the dial rests holdA, then a guided
// drag carries it from p = 1 back to p = 0.5 and home again over drag s (raised cosine, so each leg eases in and out),
// rests holdB, switches off, and rests holdOff before the next on-switch. All moves are the 1100 ms flip.
export const REC = { fps: 30, frames: 225, ms: 7500, dt: 1 / 240, stepsPerFrame: 8, preroll: 2, p0: 0.6,
  holdA: 0.6, drag: 2.7, dragTo: 0.5, holdB: 0.78, holdOff: 0.78, shutter: 0.25, sub: 24, still: 5 };
REC.D = MOVE.D;

// ---------- math ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (a, n) => ((a % n) + n) % n;
const TAU = Math.PI * 2;
export const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };
export function bezier(x1, y1, x2, y2) {
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 48; i++) { t = (lo + hi) / 2; const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t; if (bx < x) lo = t; else hi = t; }
    t = (lo + hi) / 2;
    return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  };
}
const EASE = bezier(...MOVE.ease), BACK = bezier(...MOVE.back);
const CX0 = 88, CX1 = 512, TRAVEL = CX1 - CX0;   // motion runs in landscape wall units; portrait maps through p
export const pOf = cx => (cx - CX0) / TRAVEL;
// The direct term never exceeds its value at the first recorded frame (p = 0.6, mid-kick), so that
// frame stays the brightest one; the sun is a little more frontal mid-sweep, and this holds it level.
let peakRef = null;
// frames whose sun is more frontal than the first frame's are held 1% under its level (fully from 2% more frontal), so the
// first frame is strictly the brightest, not tied with the frames that lead into it
const PEAK_STEP = 0.01;
let kRef0 = null;
export const kCap = () => (kRef0 ??= recK(0));
export function directOf(tx, ty, k) { return (1 + LIGHT.kWall * k) / Math.hypot(tx, ty, 1); }
export function peakCap(tx, ty, k) {
  const ref = peakRef ??= directOf(...tau(REC.p0), recK(0)), d = directOf(tx, ty, k);
  return (1 + LIGHT.kWall * k) * Math.min(1, ref / d) * (1 - PEAK_STEP * sstep(1.0005, 1.02, d / ref));
}
// the drift as a fraction 0…1 of its travel, u s after it starts: ease in over a, steady for L, ease out over b
export function driftProfile(u, a, L, b) {
  if (u <= 0) return 0;
  const tot = a / 2 + L + b / 2;
  if (u < a) { const c = u / a; return a * (c * c * c - c * c * c * c / 2) / tot; }
  if (u < a + L) return (a / 2 + u - a) / tot;
  if (u < a + L + b) { const c = (u - a - L) / b; return (a / 2 + L + b * (c - c * c * c + c * c * c * c / 2)) / tot; }
  return 1;
}
// τx offset for the full drift: `shift` u at y = 88 with the sun at the end of its travel
export const DRIFT_TX = -DRIFT.shift * (1 - SCENE.K * SUN.ty) / (SCENE.ZB + SCENE.K * 88);
export function tau(p) {
  const q = clamp(p, -0.05, 1.05), h = 1 - (1 - q) * (1 - q);
  return [SUN.tx0 + (SUN.tx1 - SUN.tx0) * h, SUN.ty + SUN.tyArc * Math.sin(Math.PI * clamp(p, 0, 1))];
}
export const gateOf = p => sstep(0, SUN.gate, p);
export const angles = p => { const [tx, ty] = tau(p); return [Math.atan(tx) * 180 / Math.PI, Math.atan(ty / Math.hypot(1, tx)) * 180 / Math.PI]; };
// the leading edge of the patch at y = 88 on the wall
export function bladeX(p) { const [tx, ty] = tau(p), lam = (SCENE.ZB + SCENE.K * 88) / (1 - SCENE.K * ty); return SCENE.win.x1 - lam * tx; }
const sbox = (v, lo, hi, w) => sstep(lo - w / 2, lo + w / 2, v) * (1 - sstep(hi - w / 2, hi + w / 2, v));
// the window mask seen from wall point (x, y, z) along (tx, ty, 1); skyA > 0 selects the skylight's soft edge
export function winMask(x, y, z, tx, ty, skyA = 0) {
  const W = SCENE.win, lam = (SCENE.ZB + SCENE.K * y - z) / (1 - SCENE.K * ty);
  if (lam <= 0) return 0;
  const Qx = x + lam * tx, Qy = y + lam * ty, t = lam * Math.sqrt(1 + tx * tx + ty * ty);
  const w = skyA > 0 ? Math.max(skyA * t, 0.8) : clamp(SCENE.pen.a * (t - SCENE.pen.t0), SCENE.pen.min, SCENE.pen.max);
  let m = sbox(Qx, W.x0, W.x1, w) * sbox(Qy, W.y0, W.y1, w);
  for (const c of W.bars) m *= 1 - sbox(Qx, c - W.bar / 2, c + W.bar / 2, w);
  const yc = W.yc;
  return m * (1 - sbox(Qy, yc - W.bar / 2, yc + W.bar / 2, w));
}

// one dial move: x(τ) = x0 + (to + σ·5 − x0)·E(τ) + v0·D·τ(1−τ)², then 220 ms back; E′(1) = 0 so it stops at the top
export function makeMove(t0, x0, v0, on, D = MOVE.D) {
  const target = on ? CX1 : CX0, sg = on ? 1 : -1;
  return { t0, x0, v0, target, sg, on, D };
}
export function movePos(m, t) {
  const r = t - m.t0, D = m.D, top = m.target + m.sg * MOVE.over;
  if (r <= 0) return m.x0;
  if (r < D) { const s = r / D; return m.x0 + (top - m.x0) * EASE(s) + m.v0 * D * s * (1 - s) * (1 - s); }
  if (r < D + MOVE.backS) return top - m.sg * MOVE.over * BACK((r - D) / MOVE.backS);
  return m.target;
}
const moveVel = (m, t) => { const h = 1 / 4800; return (movePos(m, t + h) - movePos(m, t - h)) / (2 * h); };
export const kOf = v => clamp(Math.abs(v) / MOVE.kRef, 0, 1) * (v < 0 ? MOVE.offK : 1);
const overpull = e => MOVE.overpull * Math.tanh(e / MOVE.overpull);
const shown = x => (x > CX1 ? CX1 + overpull(x - CX1) : x < CX0 ? CX0 - overpull(CX0 - x) : x);

// ---------- the rec script: the dial as a pure function of loop time ----------
const TA = (() => {   // time from the on-switch's start to p = 0.6
  const m = makeMove(0, CX0, 0, true, REC.D), want = CX0 + REC.p0 * TRAVEL; let lo = 0, hi = REC.D;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (movePos(m, mid) < want) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
})();
const DRAG_AT = -TA + REC.D + MOVE.backS + REC.holdA;            // the guided drag starts here (≈ 1.45 s)
const OFF_AT = DRAG_AT + REC.drag + REC.holdB;                     // the off move starts here (≈ 4.93 s)
// the guided drag: p = 1 − (1 − dragTo)·(1 − cos 2πu)/2 over u = 0…1
export const dragX = u => CX1 - TRAVEL * (1 - REC.dragTo) * (1 - Math.cos(TAU * clamp(u, 0, 1))) / 2;
const A_MOVE = makeMove(-TA, CX0, 0, true, REC.D), A_NEXT = makeMove(7.5 - TA, CX0, 0, true, REC.D), B_MOVE = makeMove(OFF_AT, CX1, 0, false, REC.D);
function recMove(t) { return t >= 7.5 - TA ? A_NEXT : t >= OFF_AT ? B_MOVE : A_MOVE; }
// the drift in the loop: starts during the on move, eases out during the off move, and returns to zero once the
// off move has put the sun below the window (gate 0), so frame 224 leads into frame 0 exactly
const DR_S = -TA + DRIFT.start * REC.D, DR_L = OFF_AT - DR_S - DRIFT.rampIn, DR_RESET = OFF_AT + REC.D;
export function recDrift(t) { t = mod(t, 7.5); return t >= DR_RESET ? 0 : driftProfile(t - DR_S, DRIFT.rampIn, DR_L, DRIFT.rampOut); }
export function recX(t) { t = mod(t, 7.5); return t >= DRAG_AT && t < DRAG_AT + REC.drag ? dragX((t - DRAG_AT) / REC.drag) : movePos(recMove(t), t); }
export function recV(t) { const h = 1 / 4800; return (recX(t + h) - recX(t - h)) / (2 * h); }
export const recK = t => kOf(recV(t));
export const recChecked = t => { t = mod(t, 7.5); return t < OFF_AT || t >= 7.5 - TA; };
export function recEvents() {
  const q = ms => Math.round(ms * SR / 1000) / SR * 1000;
  const ev = [
    { tMs: q(mod(-TA, 7.5) * 1000), type: 'start', dir: 'on' },
    { tMs: q(mod(-TA + REC.D, 7.5) * 1000), type: 'settle', dir: 'on' },
    { tMs: q(DRAG_AT * 1000), type: 'drag', dir: 'start' },
    { tMs: q((DRAG_AT + REC.drag) * 1000), type: 'drag', dir: 'end' },
    { tMs: q(OFF_AT * 1000), type: 'start', dir: 'off' },
    { tMs: q((OFF_AT + REC.D) * 1000), type: 'settle', dir: 'off' },
  ];
  return ev.sort((a, b) => a.tMs - b.tMs);
}
const panOf = x => clamp(SOUND.air.pan * (x - 300) / 300, -1, 1);
// samples for one rec frame: 1 when still, else 24 across a 90° shutter (1/120 s) centred on the frame
export function recSamples(n) {
  const t = mod(n, REC.frames) / REC.fps;
  if (Math.abs(recV(t)) <= REC.still) { const x = recX(t); return [{ t, x, k: recK(t), w: 1 }]; }
  const out = [];
  for (let j = 0; j < REC.sub; j++) { const tj = t + ((j + 0.5) / REC.sub - 0.5) * REC.shutter / REC.fps; out.push({ t: tj, x: recX(tj), k: recK(tj), w: 1 / REC.sub }); }
  return out;
}
export function recState(n) {
  const f = mod(n, REC.frames), t = f / REC.fps, cx = recX(t), p = pOf(cx), dr = recDrift(t), [tx0, ty] = tau(p), tx = tx0 + dr * DRIFT_TX;
  const az = Math.atan(tx) * 180 / Math.PI, el = Math.atan(ty / Math.hypot(1, tx)) * 180 / Math.PI;
  return { frame: f, t, checked: recChecked(t), p, cx, drift: dr, tauX: tx, tauY: ty, azDeg: az, elDeg: el, kick: recK(t), bladeX: bladeX(p), dotMix: clamp((p - 0.35) / 0.3, 0, 1) };
}

// ---------- motes ----------
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const MOTES = (() => {
  const r = mulberry(DUST.seed), L = (a, b) => a + (b - a) * r();
  return Array.from({ length: DUST.n }, () => ({ x: L(0, 600), y: L(0, 176), z: L(DUST.z0, DUST.z1), r: L(DUST.r0, DUST.r1), b: L(DUST.b0, DUST.b1), ph: [L(0, TAU), L(0, TAU), L(0, TAU)] }));
})();
// drift with a period of exactly 7.5 s, so the loop's last frame leads into its first
export function motePos(m, t) {
  const w = TAU / 7.5;
  return [m.x + DUST.ax[0] * Math.sin(w * t + m.ph[0]) + DUST.ax[1] * Math.sin(2 * w * t + m.ph[1]),
          m.y + DUST.ay[0] * Math.sin(w * t + m.ph[1]) + DUST.ay[1] * Math.sin(3 * w * t + m.ph[2]), m.z];
}

// ---------- sound (shared by the page and renderAudio) ----------
function xorshiftNoise(n, seed) {
  let x = seed >>> 0 || 1; const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; out[i] = (x / 4294967296) * 2 - 1; }
  return out;
}
function noiseBuffer(ctx, seconds, seed) {
  const n = Math.round(seconds * ctx.sampleRate), b = ctx.createBuffer(1, n, ctx.sampleRate);
  b.getChannelData(0).set(xorshiftNoise(n, seed)); return b;
}
// static soft limiter: tanh(1.2x)/tanh(1.2), no state, so the loop joins cleanly
export function makeLimiter(ctx, out) {
  const n = 4097, c = new Float32Array(n), k = SOUND.limit, nrm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = (Math.tanh(k * x) / nrm) * SOUND.out; }
  const ws = ctx.createWaveShaper(); ws.curve = c; ws.oversample = 'none'; ws.connect(out); return ws;
}
// the settle: a knuckle on plaster. A 2.2 kHz band of noise (τ 5 ms) over a sine falling 180 → 140 Hz (τ 35 ms); ×0.84 pitch when switching off
export function playSettle(ctx, out, when, on, pan = 0) {
  const S = SOUND.settle, end = when + S.end, f = on ? 1 : S.offPitch;
  const tg = ctx.createGain(); tg.gain.value = S.trim; tg.connect(out);
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(tg);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(S.from * f, when); o.frequency.setTargetAtTime(S.to * f, when, S.tau);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(S.peak, when + S.attack);
  g.gain.setTargetAtTime(0, when + S.attack, S.tau);
  g.gain.setValueAtTime(S.peak * Math.exp(-(S.end - 0.02 - S.attack) / S.tau), end - 0.02);
  g.gain.linearRampToValueAtTime(0, end);
  o.connect(g).connect(p); o.start(when); o.stop(end + 0.01);
  const nb = ctx.createBufferSource(); nb.buffer = noiseBuffer(ctx, 0.06, 0x17ab);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = S.noiseHz * f; bp.Q.value = S.noiseQ;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0, when);
  ng.gain.linearRampToValueAtTime(S.noisePeak, when + S.attack);
  ng.gain.setTargetAtTime(0, when + S.attack, S.noiseTau);
  ng.gain.setValueAtTime(0, end);
  nb.connect(bp).connect(ng).connect(p); nb.start(when); nb.stop(Math.min(end, when + 0.06));
}
// the air: steady noise through a band-pass that opens with the motion lift k, panned with the leading edge of the light
export function makeAir(ctx, out, seconds = 2) {
  const A = SOUND.air;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, seconds, A.seed); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = A.q; bp.frequency.value = A.fc;
  const g = ctx.createGain(); g.gain.value = 0;
  const p = ctx.createStereoPanner(); p.pan.value = 0;
  src.connect(bp).connect(g).connect(p).connect(out);
  return { src, bp, g, p };
}
export const airGain = (k, off) => SOUND.air.gain * k * k * (off ? SOUND.air.off : 1);
export const airFc = k => SOUND.air.fc + SOUND.air.fcSpan * k;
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
// the loop audio: one 7.5 s pass rendered after 0.5 s of the previous one, so filters and note tails arrive already running
export async function renderLoopAudio(opts = {}) {
  const N = 360000, PRE = 0.5, P = Math.round(PRE * SR), passes = opts.passes || 1;
  const ctx = new OfflineAudioContext(2, P + N * passes, SR);
  const lim = makeLimiter(ctx, ctx.destination);
  const air = makeAir(ctx, lim, 7.5);
  // control curves at 240 Hz (linear between points), wrapped so the pre-roll sees the end of the loop
  const rate = SOUND.air.rate, cn = Math.round((PRE + 7.5 * passes) * rate) + 1;
  const gC = new Float32Array(cn), fC = new Float32Array(cn), pC = new Float32Array(cn);
  for (let i = 0; i < cn; i++) {
    const t = mod(i / rate - PRE, 7.5), v = recV(t), k = recK(t), p = pOf(recX(t));
    gC[i] = airGain(k, v < 0); fC[i] = airFc(k); pC[i] = panOf(bladeX(p));
  }
  const span = (cn - 1) / rate;
  air.g.gain.setValueCurveAtTime(gC, 0, span); air.bp.frequency.setValueCurveAtTime(fC, 0, span); air.p.pan.setValueCurveAtTime(pC, 0, span);
  air.src.start(0, 7.5 - PRE);   // the 7.5 s noise loop joins the next pass sample-exactly
  for (const e of recEvents().filter(e => e.type === 'settle')) for (let sh = -7.5; sh < 7.5 * passes; sh += 7.5) {
    const when = Math.round((PRE + e.tMs / 1000 + sh) * SR) / SR; if (when < 0) continue;
    playSettle(ctx, lim, when, e.dir === 'on', panOf(recX(e.tMs / 1000)));
  }
  const buf = await ctx.startRendering();
  if (opts.raw) return { left: buf.getChannelData(0).slice(P), right: buf.getChannelData(1).slice(P) };
  const L = buf.getChannelData(0).slice(P, P + N), R = buf.getChannelData(1).slice(P, P + N);
  return new Blob([encodeWav([L, R], SR)], { type: 'audio/wav' });
}

// ---------- the wall shader ----------
const f = v => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(5));
const v3 = a => `vec3(${a.map(f).join(', ')})`;
const W_ = SCENE.win, YC = W_.yc, B1 = W_.bars[0], B2 = W_.bars[1];
const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes;        // canvas, device px
uniform float uPxS;       // device px per scene unit
uniform vec2 uSize;       // wall, scene units
uniform float uPillR;
uniform float uRim;       // width of the edge highlight, device px
uniform vec2 uDial;       // R, cy (scene units)
uniform float uGrain;     // grain cell, scene units
uniform int uN;           // samples (24 across the shutter in ?rec while moving, 2 for the reduced-motion crossfade, else 1)
uniform vec4 uA[24];      // tx, ty, dial cx, weight
uniform vec4 uB[24];      // gate, wall lift, shaft lift
uniform int uMN;
uniform vec4 uMote[64];   // x, y (device px from the canvas top-left), σ (device px), brightness
uniform sampler2D uBN;
out vec4 outColor;
const vec3 CSUN = ${v3(LIGHT.cSun)}, CSKY = ${v3(LIGHT.cSky)}, CAMB = ${v3(LIGHT.cAmb)}, ALB = ${v3(LIGHT.alb)};
float sstep(float a, float b, float x) { float c = clamp((x - a) / (b - a), 0., 1.); return c * c * (3. - 2. * c); }
float sbox(float v, float lo, float hi, float w) { return sstep(lo - w * .5, lo + w * .5, v) * (1. - sstep(hi - w * .5, hi + w * .5, v)); }
float winMask(vec3 X, vec2 tv, float skyA) {
  float lam = (${f(SCENE.ZB)} + ${f(SCENE.K)} * X.y - X.z) / (1. - ${f(SCENE.K)} * tv.y);
  if (lam <= 0.) return 0.;
  float Qx = X.x + lam * tv.x, Qy = X.y + lam * tv.y, t = lam * sqrt(1. + dot(tv, tv));
  float w = skyA > 0. ? max(skyA * t, 0.8) : clamp(${f(SCENE.pen.a)} * (t - ${f(SCENE.pen.t0)}), ${f(SCENE.pen.min)}, ${f(SCENE.pen.max)});
  float m = sbox(Qx, ${f(W_.x0)}, ${f(W_.x1)}, w) * sbox(Qy, ${f(W_.y0)}, ${f(W_.y1)}, w);
  m *= 1. - sbox(Qx, ${f(B1 - W_.bar / 2)}, ${f(B1 + W_.bar / 2)}, w);
  m *= 1. - sbox(Qx, ${f(B2 - W_.bar / 2)}, ${f(B2 + W_.bar / 2)}, w);
  return m * (1. - sbox(Qy, ${f(YC - W_.bar / 2)}, ${f(YC + W_.bar / 2)}, w));
}
// the same window for the shaft: x = the opening without its bars, y = with them
vec2 winMask2(vec3 X, vec2 tv) {
  float lam = (${f(SCENE.ZB)} + ${f(SCENE.K)} * X.y - X.z) / (1. - ${f(SCENE.K)} * tv.y);
  if (lam <= 0.) return vec2(0.);
  float Qx = X.x + lam * tv.x, Qy = X.y + lam * tv.y, t = lam * sqrt(1. + dot(tv, tv));
  float w = clamp(${f(SCENE.pen.a)} * (t - ${f(SCENE.pen.t0)}), ${f(SCENE.pen.min)}, ${f(SCENE.pen.max)});
  float o = sbox(Qx, ${f(W_.x0)}, ${f(W_.x1)}, w) * sbox(Qy, ${f(W_.y0)}, ${f(W_.y1)}, w);
  float b = (1. - sbox(Qx, ${f(B1 - W_.bar / 2)}, ${f(B1 + W_.bar / 2)}, w))
          * (1. - sbox(Qx, ${f(B2 - W_.bar / 2)}, ${f(B2 + W_.bar / 2)}, w))
          * (1. - sbox(Qy, ${f(YC - W_.bar / 2)}, ${f(YC + W_.bar / 2)}, w));
  return vec2(o, o * b);
}
float hsh(ivec2 p, uint seed) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + seed * 1013904223u;
  h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
  return float(h & 0xffffu) / 65535.;
}
// value noise with Hermite interpolation: value and its x / y slope
vec3 vnoise(vec2 x, float cell, uint seed) {
  vec2 q = x / cell, i = floor(q), fr = q - i, u = fr * fr * (3. - 2. * fr), du = 6. * fr * (1. - fr);
  ivec2 I = ivec2(i);
  float a = hsh(I, seed), b = hsh(I + ivec2(1, 0), seed), c = hsh(I + ivec2(0, 1), seed), d = hsh(I + ivec2(1, 1), seed);
  float v = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  return vec3(v, du.x * ((b - a) + (a - b - c + d) * u.y) / cell, du.y * ((c - a) + (a - b - c + d) * u.x) / cell);
}
void main() {
  vec2 fc = gl_FragCoord.xy;
  float X = fc.x / uPxS, Y = fc.y / uPxS;
  // the pill, antialiased over one device pixel
  vec2 q = abs(vec2(X, Y) - uSize * .5) - (uSize * .5 - uPillR);
  float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uPillR;
  float cov = clamp(.5 - sd * uPxS, 0., 1.);
  if (cov <= 0.) { outColor = vec4(0.); return; }
  ivec2 ip = ivec2(fc);
  float bn = texelFetch(uBN, ip & 63, 0).r, off = texelFetch(uBN, (ip + ivec2(29, 47)) & 63, 0).r;
  // plaster: low mottle in the albedo, and a fine grain that only shows through n·d
  vec2 W = vec2(X, Y);
  float mott = (vnoise(W, 96., 3u).x - .5) * 1.2 * .6 + (vnoise(W, 38., 5u).x - .5) * 1.2 * .4;
  vec3 g1 = vnoise(W, uGrain, 11u), g2 = vnoise(W, uGrain * ${f(GRAIN.cell2 / GRAIN.cell1)}, 13u);
  vec2 gr = ${f(GRAIN.h1)} * g1.yz + ${f(GRAIN.h2)} * g2.yz;
  vec3 n = normalize(vec3(-gr, 1.));
  vec3 alb = ALB * (1. + ${f(LIGHT.mott)} * mott);
  float msky = winMask(vec3(X, Y, 0.), vec2(${f(SCENE.sky.tx)}, ${f(SCENE.sky.ty)}), ${f(SCENE.sky.a)});
  // motes: Gaussian points at their sub-pixel positions
  vec2 ft = vec2(fc.x, uRes.y - fc.y);
  float dust = 0.;
  for (int i = 0; i < 64; i++) {
    if (i >= uMN) break;
    vec4 m = uMote[i]; vec2 d = ft - m.xy; float r2 = dot(d, d), s2 = m.z * m.z;
    if (r2 < 25. * s2) dust += m.w * exp(-r2 / (2. * s2));
  }
  float R = uDial.x, ed = ${f(SCENE.dialEdge)}, DH = ${f(SCENE.dialH)};
  vec3 acc = vec3(0.);
  for (int j = 0; j < 24; j++) {
    if (j >= uN) break;
    vec4 A = uA[j]; vec3 B = uB[j].xyz;
    vec2 tv = A.xy; vec3 s = normalize(vec3(tv, 1.));
    float g = B.x;
    // the dial: flat top, a 7 u quarter-round edge, 14 u high
    vec2 pd = vec2(X - A.z, Y - uDial.y); float r0 = length(pd);
    float inside = sstep(R + .75 / uPxS, R - .75 / uPxS, r0);
    float e = clamp((r0 - (R - ed)) / ed, 0., .999), hz = DH - ed * (1. - sqrt(1. - e * e)), slope = e / sqrt(1. - e * e);
    vec3 nt = normalize(vec3(pd / max(r0, 1e-4) * slope, 1.));
    // wall: sun through the window, the dial's gnomon shadow, skylight, a little ambient
    float M = winMask(vec3(X, Y, 0.), tv, 0.);
    vec2 dd = tv * DH; float u = clamp(-dot(pd, dd) / (dot(dd, dd) + 1e-9), 0., 1.);
    float tsh = sstep(R - ${f(SCENE.dialShadow)}, R + ${f(SCENE.dialShadow)}, length(pd + u * dd));
    float ao = r0 > R ? 1. - ${f(SCENE.aoK)} * exp(-(r0 - R) / ${f(SCENE.aoLen)}) : 1.;
    vec3 Ew = ${f(LIGHT.sun)} * g * B.y * M * tsh * max(0., dot(n, s)) * CSUN + ${f(LIGHT.sky)} * (.18 + .82 * msky) * ao * CSKY + ${f(LIGHT.amb)} * ao * CAMB;
    float Mt = winMask(vec3(X, Y, hz), tv, 0.), mskyT = winMask(vec3(X, Y, hz), vec2(${f(SCENE.sky.tx)}, ${f(SCENE.sky.ty)}), ${f(SCENE.sky.a)});
    float up = .55 + .45 * nt.z + .25 * nt.y;
    vec3 Et = ${f(LIGHT.sun)} * g * B.y * Mt * max(0., dot(nt, s)) * CSUN + ${f(LIGHT.sky)} * (.25 + .75 * mskyT) * up * CSKY + ${f(LIGHT.amb)} * up * CAMB;
    vec3 c = mix(alb * Ew, ALB * ${f(LIGHT.dialAlb)} * Et, inside);
    // the shaft: 32 fixed steps along the view ray through the window-shaped beam, static per-pixel offset
    float vs = 0.;
    if (g > 0.) for (int i = 0; i < ${SHAFT.steps}; i++) {
      float z = (float(i) + off) * ${f(SHAFT.depth / SHAFT.steps)}; vec2 mm = winMask2(vec3(X, Y, z), tv);
      vs += (mm.x - (mm.x - mm.y) * ${f(SHAFT.gapA)}) * exp(-z / ${f(SHAFT.fall)});
    }
    vs = max(vs, 0.);
    c += g * ${f(SHAFT.sigma)} * B.z * vs * ${f(SHAFT.depth / SHAFT.steps)} * (1. - ${f(1 - SHAFT.dial)} * inside) * ${f(LIGHT.sun)} * CSUN;
    c += dust * ${f(DUST.gain)} * CSUN;
    acc += A.w * pow(1. - exp(-${f(LIGHT.expo)} * c), vec3(1. / 2.2));
  }
  // the recess lip over the top of the wall, then a static ±1 step blue-noise dither
  float dTop = uSize.y - Y;
  vec3 col = acc * (1. - ${f(SCENE.topShade.k)} * exp(-dTop / ${f(SCENE.topShade.len)}));
  // a 1 u inner rim along the capsule edge, a screen-style lift of about 6 levels over a dark wall that fades out on bright light
  float depth = -sd * uPxS, rim = clamp(depth * 2., 0., 1.) * (1. - clamp(depth - (max(uRim, 1.) - 0.5), 0., 1.));
  col = mix(col, vec3(1.), rim * ${f(SCENE.rim)});
  col += ${f(2 / 255)} * (bn - .5);
  outColor = vec4(col * cov, cov);
}`;

// 64×64 blue noise by void and cluster (toroidal Gaussian energy, σ 1.5), seeded, the same on every load; ranks over 0..255
let BN = null;
export function blueNoise64() {
  if (BN) return BN;
  const n = 64, N = n * n, ker = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = Math.min(x, n - x), dy = Math.min(y, n - y); ker[y * n + x] = Math.exp(-(dx * dx + dy * dy) / 4.5); }
  const on = new Uint8Array(N), E = new Float32Array(N), rank = new Int32Array(N);
  const put = (p, sg) => { const px = p % n, py = (p / n) | 0; on[p] = sg > 0 ? 1 : 0;
    for (let y = 0; y < n; y++) { const ry = ((y - py + n) % n) * n, row = y * n; for (let x = 0; x < n; x++) E[row + x] += sg * ker[ry + (x - px + n) % n]; } };
  const pick = (want, best) => { let b = -1, bv = best ? -Infinity : Infinity; for (let p = 0; p < N; p++) if (on[p] === want && (best ? E[p] > bv : E[p] < bv)) { bv = E[p]; b = p; } return b; };
  const rnd = mulberry(0x017b1e);
  let ones = 0; while (ones < N / 10) { const p = (rnd() * N) | 0; if (!on[p]) { put(p, 1); ones++; } }
  for (;;) { const c = pick(1, true); put(c, -1); const v = pick(0, false); if (v === c) { put(c, 1); break; } put(v, 1); }
  const start = on.slice(), E0 = E.slice();
  for (let r = ones - 1; r >= 0; r--) { const c = pick(1, true); put(c, -1); rank[c] = r; }
  on.set(start); E.set(E0);
  for (let r = ones; r < N; r++) { const v = pick(0, false); put(v, 1); rank[v] = r; }
  BN = new Uint8Array(N); for (let p = 0; p < N; p++) BN[p] = Math.floor(rank[p] * 256 / N);
  return BN;
}

export function makeWallGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; for (const n of ['uRes', 'uPxS', 'uSize', 'uPillR', 'uRim', 'uDial', 'uGrain', 'uN', 'uA', 'uB', 'uMN', 'uMote', 'uBN']) U[n] = gl.getUniformLocation(pr, n);
  const bt = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bt);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, blueNoise64());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(U.uBN, 0);
  gl.clearColor(0, 0, 0, 0);
  const A = new Float32Array(96), B = new Float32Array(96), Mo = new Float32Array(256);
  return {
    draw(s) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform1f(U.uPxS, s.pxS); gl.uniform2f(U.uSize, s.w, s.h); gl.uniform1f(U.uPillR, s.r); gl.uniform1f(U.uRim, s.rim);
      gl.uniform2f(U.uDial, s.R, s.cy); gl.uniform1f(U.uGrain, s.grain);
      A.fill(0); B.fill(0);
      s.samples.forEach((q, j) => { A.set([q.tx, q.ty, q.cx, q.w], j * 4); B.set([q.g, q.kw, q.kv, 0], j * 4); });
      gl.uniform1i(U.uN, s.samples.length); gl.uniform4fv(U.uA, A); gl.uniform4fv(U.uB, B);
      Mo.fill(0); s.motes.forEach((m, i) => Mo.set(m, i * 4));
      gl.uniform1i(U.uMN, s.motes.length); gl.uniform4fv(U.uMote, Mo);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    release() {
      gl.deleteBuffer(vb); gl.deleteTexture(bt); gl.deleteProgram(pr);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    },
  };
}

// ---------- page ----------
function grainTile() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
  const nz = xorshiftNoise(128 * 128, 0x9e37);
  for (let i = 0; i < 128 * 128; i++) { const v = nz[i] > 0 ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c.toDataURL();
}
// Inter: with line-height 1 the baseline sits 0.863 em below the box top and cap tops 0.136 em below it
const BASE = 0.863, CAPTOP = 0.136;
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.sn-root { position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1; font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; }
.sn-page { position: absolute; inset: 0; background-image: var(--sn-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 4; }
.sn-stage { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; visibility: hidden; }
.sn-stage.sn-ready { visibility: visible; }
.sn-device { position: relative; }
.sn-body { position: relative; border-radius: 28px;
  background:
    linear-gradient(115deg, transparent 20%, rgba(255, 255, 255, 0.035) 34%, transparent 48%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0) 42%),
    radial-gradient(120% 120% at 100% 100%, rgba(0, 0, 0, 0.25), transparent 60%),
    #151517;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(0, 0, 0, 0.6);
  isolation: isolate; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
  opacity: 0; transition: opacity 160ms linear; }
.sn-ready .sn-body { opacity: 1; }
.sn-still .sn-body, .sn-still .sn-label { transition: none; }
.sn-grain { position: absolute; inset: 0; border-radius: inherit; background-image: var(--sn-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 0; }
.sn-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.03) 40%, rgba(255, 255, 255, 0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); pointer-events: none; z-index: 5; }
.sn-shadow { position: absolute; left: 11%; width: 78%; pointer-events: none;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.75), transparent); filter: blur(14px); }
.sn-bevel { position: absolute; pointer-events: none; z-index: 1; background: linear-gradient(160deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0) 60%); }
.sn-track { position: absolute; z-index: 1; background: #0A0A0B; pointer-events: none; box-shadow: 0 1px 0 rgba(255, 255, 255, 0.06); }
.sn-track canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }
.sn-switch { position: absolute; z-index: 3; margin: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; outline: none;
  -webkit-tap-highlight-color: transparent; touch-action: none; }
.sn-ring { position: absolute; pointer-events: none; z-index: 4; box-shadow: 0 0 0 2px rgba(232, 230, 225, 0.6); opacity: 0; }
.sn-focus .sn-ring { opacity: 1; }
.sn-dot { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2; pointer-events: none; will-change: transform; }
.sn-dot > i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }
.sn-glow { background: radial-gradient(closest-side, rgba(255, 181, 71, 0.22), rgba(255, 181, 71, 0.08) 60%, rgba(255, 181, 71, 0)); z-index: 0; }
.sn-pip { z-index: 1; }
.sn-label { position: absolute; z-index: 3; line-height: 1; white-space: nowrap; opacity: 0; transform: translateY(4px);
  transition: opacity 300ms ease-out 120ms, transform 300ms ease-out 120ms; pointer-events: none; }
.sn-shown .sn-label { opacity: 1; transform: none; }
.sn-brand { font-size: 13px; font-weight: 600; letter-spacing: 0.12em; color: #8A8A8A; }
.sn-name { font-weight: 500; letter-spacing: -0.03em; color: #E8E6E1; pointer-events: auto; }
.sn-no { font-size: 13px; font-variant-numeric: tabular-nums; color: #8A8A8A; }
.sn-hint { margin: 24px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; opacity: 0; transition: opacity 300ms ease-out 120ms; }
.sn-shown .sn-hint { opacity: 1; }
.sn-sound { position: absolute; top: 20px; right: 24px; z-index: 5; font: inherit; font-size: 13px; line-height: 1;
  color: #8A8A8A; background: none; border: 0; padding: 0; transition: color 0.15s ease; }
.sn-sound b { font-weight: 500; color: #E8E6E1; }
.sn-sound:hover, .sn-sound:focus-visible { color: #E8E6E1; }
.sn-sound:focus-visible { outline: 2px solid rgba(232, 230, 225, 0.6); outline-offset: 4px; }
.sn-og .sn-hint, .sn-og .sn-sound { display: none; }
/* the share card: a soft vignette carries the page to all four edges */
.sn-card { background: radial-gradient(75% 95% at 50% 48%, #101011 0%, #0B0B0C 60%, #060607 100%); }
@media (prefers-reduced-motion: reduce) {
  .sn-body, .sn-label, .sn-hint { transition: none; }
  .sn-label { transform: none; }
}
`;
const TEMPLATE = id => `
<div class="sn-page"></div>
<div class="sn-stage">
  <div class="sn-device">
    <div class="sn-shadow"></div>
    <div class="sn-body">
      <div class="sn-grain"></div>
      <span class="sn-label sn-brand">LUMEN</span>
      <div class="sn-bevel"></div>
      <div class="sn-track"><canvas aria-hidden="true"></canvas></div>
      <button class="sn-switch" type="button" role="switch" aria-checked="false" aria-labelledby="${id}-title"></button>
      <div class="sn-ring"></div>
      <div class="sn-dot" aria-hidden="true"><i class="sn-glow"></i><i class="sn-pip"></i></div>
      <span class="sn-label sn-name" id="${id}-title">Sunlight</span>
      <span class="sn-label sn-no">Nº 017</span>
    </div>
  </div>
  <p class="sn-hint">Click, drag, or press Space</p>
</div>
<button class="sn-sound" type="button" aria-pressed="true">Sound <b>On</b></button>`;
function injectStyle() {
  if (document.getElementById('sn-style')) return;
  const el = document.createElement('style'); el.id = 'sn-style'; el.textContent = STYLE; document.head.appendChild(el);
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const DOT_OFF = hex('#3A3A3C'), DOT_ON = hex(AMBER);

let INSTANCES = 0;
export function mountSunlight(root, opts = {}) {
  // opts: rec (deterministic loop), og (still card), soundEl (use the host's Sound button)
  const rec = !!opts.rec, og = !!opts.og, card = !!opts.card, still = rec || og || card;   // card: frame 0 in the page's own layout, for the home thumbnail
  injectStyle();
  const host = document.createElement('div');
  host.className = 'sn-root' + (rec || og ? ' sn-og' : '') + (og ? ' sn-card' : '');
  host.style.cssText = 'position:absolute;inset:0;';
  const uid = `sn${++INSTANCES}`;
  host.innerHTML = TEMPLATE(uid);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches, canHover = matchMedia('(hover: hover)').matches;
  const $ = s => host.querySelector(s);
  const stage = $('.sn-stage'), body = $('.sn-body'), track = $('.sn-track'), canvas = $('.sn-track canvas'), sw = $('.sn-switch');
  const shadow = $('.sn-shadow'), bevel = $('.sn-bevel'), ring = $('.sn-ring'), dot = $('.sn-dot'), glow = $('.sn-glow'), pip = $('.sn-pip');
  const name = $('.sn-name'), hint = $('.sn-hint');
  let soundBtn = $('.sn-sound');
  if (opts.soundEl) { soundBtn.remove(); soundBtn = opts.soundEl; }
  host.style.setProperty('--sn-grain', `url(${grainTile()})`);
  if (!fine) hint.textContent = 'Tap to let the sun in';
  const offs = [];
  const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); offs.push(() => el.removeEventListener(type, fn, o)); };
  let raf = 0, destroyed = false;
  const frame = fn => { if (!destroyed) raf = requestAnimationFrame(fn); };

  let u = 1, dpr = 1, Lyt = LAYOUT.land, pxS = 1, bodyLeft = 0, bodyTop = 0, nameW = 0;
  const px = v => `${(v * u).toFixed(3)}px`;
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    const portrait = (!still || card) && vw < 600 && vh > vw;
    Lyt = portrait ? LAYOUT.port : LAYOUT.land;
    if (still && !card) u = (vh * 0.80) / Lyt.bh;
    else { const W = Math.min(720, vw * 0.92); u = W / Lyt.bw; u = Math.min(u, (vh * (portrait ? 0.80 : 0.86)) / Lyt.bh); }
    const T = Lyt.track;
    Object.assign(body.style, { width: px(Lyt.bw), height: px(Lyt.bh), borderRadius: px(Lyt.br) });
    Object.assign(shadow.style, { height: px(22), top: `calc(100% - ${px(11)} + ${px(6)})` });
    Object.assign(track.style, { left: px(T.x), top: px(T.y), width: px(T.w), height: px(T.h), borderRadius: px(T.r) });
    Object.assign(bevel.style, { left: px(T.x - 2), top: px(T.y - 2), width: px(T.w + 4), height: px(T.h + 4), borderRadius: px(T.r + 2) });
    Object.assign(sw.style, { left: px(T.x), top: px(T.y), width: px(T.w), height: px(T.h), borderRadius: px(T.r) });
    Object.assign(ring.style, { left: `${(T.x * u - 3).toFixed(3)}px`, top: `${(T.y * u - 3).toFixed(3)}px`, width: `${(T.w * u + 6).toFixed(3)}px`, height: `${(T.h * u + 6).toFixed(3)}px`, borderRadius: `${(T.r * u + 3).toFixed(3)}px` });
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(T.w * u * dpr); canvas.height = Math.round(T.h * u * dpr);
    pxS = canvas.width / (T.w / Lyt.sc);
    const e = Lyt.edge * u, $s = (el, o) => Object.assign(el.style, o);
    $s($('.sn-brand'), { left: `${e}px`, top: `${e - CAPTOP * 13}px` });
    const nfs = clamp(32 * u, 22, 32); $s(name, { left: `${e}px`, fontSize: `${nfs}px`, bottom: `${e - (1 - BASE) * nfs}px` });
    $s($('.sn-no'), { right: `${e}px`, bottom: `${e - (1 - BASE) * 13}px` });
    nameW = name.getBoundingClientRect().width;
    const d = 8 * u, gr = 36 * u;
    Object.assign(pip.style, { width: `${d}px`, height: `${d}px` });
    Object.assign(glow.style, { width: `${gr}px`, height: `${gr}px` });
    const br = body.getBoundingClientRect(); bodyLeft = br.left; bodyTop = br.top;
    lastDot = null;
  }
  let gl = null; try { gl = makeWallGL(canvas); } catch (err) { console.error(err); }
  if (!gl) track.style.background = '#2A2826';

  // one drawn frame: samples [{ x (landscape cx), k, w }], dust time
  function sampleOf(x, k, w, dr = 0) {
    const p = pOf(x), [tx0, ty] = tau(p), tx = tx0 + dr * DRIFT_TX, D = Lyt.dial, sc = Lyt.sc;
    const kc = Math.min(k, kCap());   // the shaft and motes never lift past their level at the first recorded frame
    return { tx, ty, cx: (D.cx0 + p * (D.cx1 - D.cx0)) / sc, w, g: gateOf(p), kw: peakCap(tx, ty, k), kv: 1 + LIGHT.kVol * kc, kd: 1 + LIGHT.kDust * kc, p };
  }
  function paint(samples, dustT, dotP) {
    const T = Lyt.track, sc = Lyt.sc, H = T.h / sc;
    const motes = [], sig = DUST.sigma * (Lyt === LAYOUT.land ? u : 1) * dpr;
    for (let i = 0; i < Lyt.motes; i++) {
      const m = MOTES[i], [x, y, z] = motePos(m, dustT);
      let b = 0; for (const q of samples) if (q.g > 0) b += q.w * q.g * q.kd * winMask(x, y, z, q.tx, q.ty);
      b *= m.b; if (b < 0.002) continue;
      motes.push([x * pxS, (H - y) * pxS, sig * m.r, b]);
    }
    if (gl) gl.draw({ pxS, rim: u * dpr, w: T.w / sc, h: H, r: T.r / sc, R: Lyt.dial.R / sc, cy: Lyt.dial.cy / sc,
      grain: Lyt === LAYOUT.land ? GRAIN.cell1 : GRAIN.cell1 / (u * sc), samples, motes });
    paintDot(dotP);
    return motes.length;
  }
  let lastDot = null;
  function paintDot(p) {
    const mix = clamp((p - 0.35) / 0.3, 0, 1), e = Lyt.edge * u;
    let x = e + nameW + 14 * u, y = (Lyt.bh - Lyt.edge - 11) * u;
    // centre on an even device pixel in the loop so 4:2:0 video keeps the colour
    if (still) { x = Math.round((bodyLeft + x) * dpr / 2) * 2 / dpr - bodyLeft; y = Math.round((bodyTop + y) * dpr / 2) * 2 / dpr - bodyTop; }
    const c = DOT_OFF.map((v, i) => Math.round(v + (DOT_ON[i] - v) * mix));
    const key = `${x.toFixed(3)},${y.toFixed(3)},${c}`; if (key === lastDot) return; lastDot = key;
    dot.style.transform = `translate(${x.toFixed(3)}px, ${y.toFixed(3)}px)`;
    pip.style.background = `rgb(${c})`; glow.style.opacity = mix.toFixed(4);
  }

  // ---------- rec ----------
  let recMotes = 0;
  function recStep(n) {
    const smp = recSamples(n).map(q => sampleOf(q.x, q.k, q.w, recDrift(q.t)));
    recMotes = paint(smp, mod(n, REC.frames) / REC.fps, pOf(recX(mod(n, REC.frames) / REC.fps)));
    sw.setAttribute('aria-checked', String(recChecked(mod(n, REC.frames) / REC.fps)));
    return { ...recState(n), samples: smp.length, motes: recMotes };
  }

  // ---------- live ----------
  // mode: 'move' (scripted curve), 'spring' (after a release), 'drag', 'rest'
  const S = { t: 0, acc: 0, checked: false, mode: 'rest', dr: { r0: 0, t0: Infinity, frozen: 0 }, g0: 0, x: CX0, v: 0, m: null, lpV: 0, dustT: 0, rm: null, demo: null, entry: null, shown: false, settled: true };
  // 'guide': the autoplay drag of the loop, a pure function of time
  const guideX = t => dragX((t - S.g0) / REC.drag);
  function curX() { return S.mode === 'move' ? movePos(S.m, S.t) : S.mode === 'spring' ? shown(S.x) : S.mode === 'guide' ? guideX(S.t) : S.x; }
  function curV() { return S.mode === 'move' ? moveVel(S.m, S.t) : S.mode === 'drag' ? S.lpV : S.mode === 'guide' ? (guideX(S.t + 1e-3) - guideX(S.t - 1e-3)) / 2e-3 : S.v; }
  function syncAria() { sw.setAttribute('aria-checked', String(S.checked)); }
  function toggleTo(onState, src) {
    if (onState === S.checked && S.mode !== 'spring' && S.mode !== 'drag') return;
    S.checked = onState; syncAria();
    if (reduced) {
      S.rm = { t0: S.t, from: S.x }; S.x = onState ? CX1 : CX0; S.v = 0; S.mode = 'rest';
      if (src !== 'demo' && src !== 'entry') settleSound(onState, S.x);
      return;
    }
    const x = curX(), v = curV(), D = MOVE.D;
    S.m = makeMove(S.t, x, v, onState, D); S.mode = 'move';
    if (onState) driftOn(S.t + DRIFT.start * D); else driftOff();
    S.settled = false; S.quiet = src === 'demo' || src === 'entry'; S.dir = onState;
  }
  // sound
  let ctx = null, master = null, lim = null, air = null, soundOn = true, lastSettle = -1e9;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain(); master.gain.value = soundOn ? 1 : 0; master.connect(ctx.destination);
      lim = makeLimiter(ctx, master);
      if (!reduced) { air = makeAir(ctx, lim); air.src.start(); }
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  const live = () => ctx && ctx.state === 'running';
  function settleSound(onDir, x) {
    const now = performance.now() / 1000; if (now - lastSettle < SOUND.settle.gap) return; lastSettle = now;
    if (live()) playSettle(ctx, lim, ctx.currentTime + 0.003, onDir, panOf(x));
  }
  function setSound(v) {
    soundOn = v;
    soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.innerHTML = `Sound <b>${soundOn ? 'On' : 'Off'}</b>`;
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(soundOn ? 1 : 0, t + SOUND.ramp); }
  }
  function stopAuto() { S.demo = null; S.entry = null; }
  // pointer: press anywhere on the track to flip; press on the dial and move 4 u or more to carry the sun
  let drag = null, lastKeyFlip = -1e9, kbd = false;
  const toLand = (clientX) => { const r = track.getBoundingClientRect(), xu = (clientX - r.left) / u, D = Lyt.dial; return CX0 + (xu - D.cx0) * TRAVEL / (D.cx1 - D.cx0); };
  if (!still) {
    on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });
    on(sw, 'pointerdown', e => {
      if (e.button !== 0) return;
      kbd = false; host.classList.remove('sn-focus'); stopAuto(); ensureAudio();
      const r = track.getBoundingClientRect(), D = Lyt.dial, p = pOf(curX());
      const dx = (e.clientX - r.left) / u - (D.cx0 + p * (D.cx1 - D.cx0)), dy = (e.clientY - r.top) / u - (Lyt.track.h - D.cy);
      const onDial = Math.hypot(dx, dy) <= D.R;
      drag = { id: e.pointerId, x0: e.clientX, onDial, grab: toLand(e.clientX) - curX(), moving: false, lastX: null, lastT: 0 };
      try { sw.setPointerCapture(e.pointerId); } catch (err) {}
    });
    on(sw, 'pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moving) {
        if (!drag.onDial || reduced || Math.abs(e.clientX - drag.x0) / u < MOVE.tapU) return;
        drag.moving = true; driftOff(); S.mode = 'drag'; S.x = curX(); S.lpV = 0; S.dragRaw = S.x;
      }
      S.dragRaw = toLand(e.clientX) - drag.grab;
    });
    const release = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.moving) { toggleTo(!S.checked, 'tap'); return; }
      const v = S.lpV, target = Math.abs(v) > MOVE.spring.vFlip ? v > 0 : pOf(S.dragRaw) >= 0.5;
      S.checked = target; syncAria(); if (target) driftOn(S.t + 0.2); else driftOff();
      S.mode = 'spring'; S.v = clamp(v, -MOVE.spring.vMax, MOVE.spring.vMax); S.x = shown(S.dragRaw); S.target = target ? CX1 : CX0; S.settled = false; S.quiet = false; S.dir = target;
    };
    on(sw, 'pointerup', release); on(sw, 'pointercancel', release);
    // keyboard: Space / Enter flip on keydown (once), ← off, → on
    on(sw, 'keydown', e => {
      const k = e.key;
      if (k === ' ' || k === 'Enter') { e.preventDefault(); if (e.repeat) return; stopAuto(); ensureAudio(); lastKeyFlip = performance.now(); toggleTo(!S.checked, 'key'); }
      else if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); stopAuto(); ensureAudio(); toggleTo(k === 'ArrowRight', 'key'); }
    });
    // assistive technology activates with a click that has no pointer press before it
    on(sw, 'click', e => { if (e.detail === 0 && !drag && performance.now() - lastKeyFlip > 400) { stopAuto(); toggleTo(!S.checked, 'click'); } });
    on(name, 'click', () => { stopAuto(); ensureAudio(); toggleTo(!S.checked, 'title'); });
    on(sw, 'focus', () => { if (kbd) host.classList.add('sn-focus'); });
    on(sw, 'blur', () => host.classList.remove('sn-focus'));
    on(window, 'keydown', e => { kbd = true; if (e.key === 'Tab') requestAnimationFrame(() => { if (document.activeElement === sw) host.classList.add('sn-focus'); }); });
    on(host, 'pointerdown', () => { ensureAudio(); });
  }
  function stepLive(dt) {
    S.t += dt;
    if (!reduced) S.dustT += dt;
    if (S.mode === 'drag') {
      const nx = shown(S.dragRaw), v = (nx - S.x) / dt; S.x = nx;
      S.lpV += (dt / (MOVE.dragTau + dt)) * (v - S.lpV);
    } else if (S.mode === 'spring') {
      const a = -MOVE.spring.k * (S.x - S.target) - MOVE.spring.c * S.v;
      S.v += a * dt; S.x += S.v * dt;
      if (!S.settled && Math.abs(S.x - S.target) < 0.5) { S.settled = true; settleSound(S.dir, S.x); }
      if (Math.abs(S.x - S.target) < 0.01 && Math.abs(S.v) < 0.5) { S.x = S.target; S.v = 0; S.mode = 'rest'; }
    } else if (S.mode === 'guide') {
      if (S.t - S.g0 >= REC.drag) { S.x = CX1; S.v = 0; S.mode = 'rest'; }
    } else if (S.mode === 'move') {
      const r = S.t - S.m.t0;
      if (!S.settled && r >= S.m.D) { S.settled = true; if (!S.quiet) settleSound(S.m.on, movePos(S.m, S.t)); }
      if (r >= S.m.D + MOVE.backS) { S.x = S.m.target; S.v = 0; S.mode = 'rest'; }
    }
    if (S.mode === 'rest' && !S.checked && S.x === CX0) S.dr = { r0: 0, t0: Infinity, frozen: 0 };   // sun below the window: reset unseen
  }
  // live drift: once on, the patch creeps the same 6 u as in the loop and comes to rest; switching off freezes it
  function driftNow(t) { const d = S.dr; if (reduced) return 0; if (d.t0 === Infinity) return d.frozen; return d.r0 + (1 - d.r0) * driftProfile(t - d.t0, DRIFT.rampIn, DR_L, DRIFT.rampOut); }
  function driftOn(t0) { const r = driftNow(S.t); S.dr = { r0: r, t0, frozen: r }; }
  function driftOff() { const r = driftNow(S.t); S.dr = { r0: r, t0: Infinity, frozen: r }; }
  // autoplay without a mouse follows the loop: on → rest holdA → guided drag → rest holdB → off → rest holdOff → on …
  function demoStep(t) {
    const d = S.demo;
    if (d.phase === 'on') { toggleTo(true, 'demo'); d.phase = 'drag'; d.next = t + MOVE.D + MOVE.backS + REC.holdA; }
    else if (d.phase === 'drag') { S.g0 = t; S.x = CX1; S.v = 0; S.mode = 'guide'; d.phase = 'off'; d.next = t + REC.drag + REC.holdB; }
    else { toggleTo(false, 'demo'); d.phase = 'on'; d.next = t + MOVE.D + MOVE.backS + REC.holdOff; }
  }
  let lastNow = 0;
  function frameLive(now) {
    const el = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    S.acc += el; let n = 0;
    while (S.acc >= REC.dt && n < 48) { stepLive(REC.dt); S.acc -= REC.dt; n++; }
    if (n === 48) S.acc = 0;
    const t = S.t;
    if (S.entry && t >= S.entry.at) { S.entry = null; toggleTo(true, 'entry'); if (S.demoPlan) S.demo = { phase: 'drag', next: t + MOVE.D + MOVE.backS + REC.holdA }; }
    if (S.demo && t >= S.demo.next && S.mode === 'rest') demoStep(t);
    if (!S.shown) { S.shown = true; host.classList.add('sn-shown'); }
    const x = curX(), v = curV(), k = reduced ? 0 : kOf(v);
    let samples, dotP = pOf(x);
    if (S.rm) {
      const m = clamp((t - S.rm.t0) / (REDUCED.ms / 1000), 0, 1);
      samples = [sampleOf(S.rm.from, 0, 1 - m), sampleOf(x, 0, m)]; dotP = pOf(S.rm.from) + (pOf(x) - pOf(S.rm.from)) * m;
      if (m >= 1) S.rm = null;
    } else samples = [sampleOf(x, k, 1, driftNow(t))];
    paint(samples, S.dustT, dotP);
    if (air && live()) {
      const ct = ctx.currentTime, kk = S.quiet && S.mode === 'move' ? 0 : k;
      air.g.gain.setTargetAtTime(airGain(kk, v < 0), ct, 0.012); air.bp.frequency.setTargetAtTime(airFc(kk), ct, 0.012);
      air.p.pan.setTargetAtTime(panOf(bladeX(pOf(x))), ct, 0.012);
    }
    frame(frameLive);
  }

  // ---------- boot ----------
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  (async () => {
    try { await document.fonts.load(`500 32px "Inter Var"`); await document.fonts.load(`600 13px "Inter Var"`); await document.fonts.ready; } catch (err) {}
    if (destroyed) return;
    blueNoise64();
    layout();
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => layout()); ro.observe(host); offs.push(() => ro.disconnect()); }
    else on(window, 'resize', layout);
    if (still) {
      host.classList.add('sn-shown', 'sn-still');
      recStep(0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      stage.classList.add('sn-ready'); if (rec || card) window.__sunReady = true; resolveReady();
      return;
    }
    if (reduced) { S.checked = true; S.x = CX1; syncAria(); }
    else { S.entry = { at: ENTRY.at / 1000 }; S.demoPlan = !canHover; }
    paint([sampleOf(S.x, 0, 1)], 0, pOf(S.x));
    frame(now => { stage.classList.add('sn-ready'); lastNow = now; frame(frameLive); resolveReady(); });
  })();

  const api = {
    fps: REC.fps, frames: REC.frames, durationMs: REC.ms, ready,
    step: n => recStep(n),
    state: n => (n == null ? { checked: S.checked, mode: S.mode, p: pOf(curX()), cx: curX(), v: curV() } : recState(n)),
    events: () => recEvents(),
    renderAudio: o => renderLoopAudio(o),
    destroy() {
      if (destroyed) return; destroyed = true;
      cancelAnimationFrame(raf);
      if (ctx) { try { air && air.src.stop(); } catch (err) {} ctx.close().catch(() => {}); ctx = null; }
      offs.splice(0).forEach(fn => fn());
      if (gl) gl.release();
      host.remove();
      if (rec || card) window.__sunReady = false;
    },
  };
  return api;
}
