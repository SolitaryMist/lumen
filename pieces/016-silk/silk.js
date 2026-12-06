// Silk — a tab bar made of one strip of two-faced silk.
// The selected segment shows the bright face (warp threads vertical); the others show the dark face (weft threads
// horizontal). Changing tabs pushes a fold along the strip; the region it passes turns over, and its highlight with it.
// Every tuning value lives in the constants below; the page, the ?rec loop and the offline audio share them.

// ---------- constants ----------
export const TABS = ['Songs', 'Albums', 'Artists', 'Radio'];
export const AMBER = '#FFB547';
// layouts in body units (u). Silk geometry (fold sizes, wave lengths, edge ramps) scales by g in portrait.
const LAYOUT = {
  land: { bw: 720, bh: 432, br: 28, edge: 28, g: 1,
    recess: { x: 52, y: 128, w: 616, h: 120, r: 26 }, silk: { x: 60, y: 136, w: 600, h: 104, r: 18 },
    labelBase: 284, labelSize: 15, dotY: 304, over: 3, spRef: 900 },
  port: { bw: 360, bh: 440, br: 24, edge: 24, g: 0.6,
    recess: { x: 12, y: 150, w: 336, h: 88, r: 22 }, silk: { x: 20, y: 158, w: 320, h: 72, r: 14 },
    labelBase: 270, labelSize: 13, dotY: 288, over: 2, spRef: 540 },
};
export const FOLD = { H0: 2, H1: 7, wa0: 14, wa1: -4, wb0: 14, wb1: 16, bow: 6, valley: 0.25, aoK: 0.45, kf: 0.60 };
export const FOOT = { expo: 80, gain: 1.8 };   // the dark face's fold line: primary exponent and boost at the outer foot
// the material: tint from warm shadow to warm highlight; bright-face folds and floor; the dark face; the resting roll
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
export const SILK = { lo: rgb('#1C1A18'), hi: rgb('#F2EEE6'),
  floor: 0.044,
  // the bright face's drape: wide folds, 1.5 per segment, leaning 42 to 47 degrees overall. One bends in an S of about 8u,
  // the other is nearly straight and dimmer. Each has a soft core inside a wide glow that falls off quickly on one side
  // and trails long on the other.
  drape: { period: 200, bendLen: 100, sway: 10,
    // [centre, lean, S size, core width, core, glow fast side, glow long side, glow]
    folds: [[0, 46.5, 8, 2.55, 0.18, 6, 19.5, 0.5], [95, 47.4, 3, 2.55, 0.11, 6.5, 18, 0.16]] },
  dither: 1,   // static blue-noise dither at the output, in 8-bit steps
  darkBase: 0.00004, darkGain: 0.5, darkW: 0.07, darkThread: 0.085, darkVar: 0.04, darkFold: 0.47,
  roll: { H: 2.5, R: 3.5, mask: 2, shadow: 0.45, inner: 5.5, outer: 2.4, depth: 0.9 }, end: { from: 24, len: 12 } };
export const WAVE = { amp: 4.5, l1: 190, l2x: 260, l2y: 110, period: 7.5, c1: 0.55, c2: 0.45, centre: 0.55 };
export const WEAVE = { pitch: 3 };
export const MOVE = { ease: [0.55, 0, 0.25, 1], back: [0.45, 0, 0.55, 1], D1: 0.56, Dn: 0.16, backS: 0.18,
  trail: 0.07, trailN: 0.03, trailExtra: 0.06, tauSp: 0.04, fastV: 20 };
export const LIGHT = { follow: 0.22, k: 170, c: 22, recAmp: 0.18, demoAmp: 0.10, demoPeriod: 9 };
export const ENTRY = { fade: 160, push: 240, textDelay: 120, text: 300 };
export const DEMO = { hold: 1.2, every: 2.4 };
export const KEYS = { delay: 400, every: 160 };
export const REDUCED = { fold: 2, ms: 160 };

// sound
export const SR = 48000;
export const SOUND = {
  rustle: { seed: 0x016, fc: 2600, fcSpan: 1800, q: 0.9, gain: 0.030, rate: 240 },
  settle: { from: 220, to: 165, tau: 0.04, attack: 0.002, end: 0.14, peak: 0.08, noiseHz: 3200, noiseQ: 1.2, noiseTau: 0.006, noiseGain: 0.35, gap: 0.12,
    trim: 0.78 },   // trim: the limiter lifts quiet input 1.44×, so the settle note goes in lower to keep the peak under −20 dBFS
  limit: 1.2, out: 1.0, off: 0.02,
};

// ?rec loop
export const REC = { fps: 30, frames: 225, ms: 7500, dt: 1 / 240, stepsPerFrame: 8, preroll: 2 };
const TA = 10 / 30;   // transition A starts this long before frame 0
const SCRIPT = [[-TA, 0, 2], [1.80, 2, 3], [3.50, 3, 1], [5.30, 1, 0], [7.5 - TA, 0, 2]];

// ---------- math ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (a, n) => ((a % n) + n) % n;
const TAU = Math.PI * 2;
export function bezier(x1, y1, x2, y2) {
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t; if (bx < x) lo = t; else hi = t; }
    t = (lo + hi) / 2;
    return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  };
}
const EASE = bezier(...MOVE.ease), BACK = bezier(...MOVE.back);
const dur = n => MOVE.D1 + MOVE.Dn * (n - 1);

// one edge move: lead edges go past the target by `over` and come back; trailing edges start late and take longer.
// x(τ) = p + (to − p)·E(τ) + v·D·τ(1−τ)² keeps the speed continuous when a move interrupts another.
export function makeMove(t0, p, v, target, sigma, n, lead, over, fast) {
  const D = lead ? dur(n) : dur(n) + MOVE.trailExtra;
  const delay = lead || fast ? 0 : MOVE.trail + MOVE.trailN * (n - 1);
  return { t0, p, v, target, sigma, D, delay, over: lead ? over * sigma : 0, lead };
}
export function movePos(m, t) {
  const r = t - m.t0 - m.delay;
  if (r <= 0) return m.p;
  if (r < m.D) { const s = r / m.D; return m.p + (m.target + m.over - m.p) * EASE(s) + m.v * m.D * s * (1 - s) * (1 - s); }
  if (m.over && r < m.D + MOVE.backS) return m.target + m.over * (1 - BACK((r - m.D) / MOVE.backS));
  return m.target;
}
export const moveEnd = m => m.t0 + m.delay + m.D + (m.over ? MOVE.backS : 0);

// ---------- the rec script: edges as pure functions of loop time ----------
function scriptMoves(i, seg) {
  const [ts, a, b] = SCRIPT[i], sg = Math.sign(b - a), n = Math.abs(b - a);
  const L = makeMove(ts, seg * a, 0, seg * b, sg, n, sg < 0, LAYOUT.land.over, false);
  const R = makeMove(ts, seg * a + seg, 0, seg * b + seg, sg, n, sg > 0, LAYOUT.land.over, false);
  return { L, R, sel: b, sigma: sg, lead: sg > 0 ? 'R' : 'L' };
}
const SCRIPT_MOVES = SCRIPT.map((_, i) => scriptMoves(i, 150));
export function recEdges(t) {
  let k = 0; for (let i = 0; i < SCRIPT.length; i++) if (t >= SCRIPT[i][0]) k = i;
  const M = SCRIPT_MOVES[k];
  return { eL: movePos(M.L, t), eR: movePos(M.R, t), sel: M.sel, sigma: M.sigma, lead: M.lead };
}
export function recEvents() {
  const q = ms => Math.round(ms * SR / 1000) / SR * 1000;
  const ev = [];
  for (let i = 0; i < 4; i++) {
    const M = SCRIPT_MOVES[i], ts = mod(SCRIPT[i][0], 7.5), lm = M[M.lead];
    const apex = movePos(lm, lm.t0 + lm.D);
    ev.push({ tMs: q(ts * 1000), type: 'start' });
    ev.push({ tMs: q(mod(lm.t0 + lm.D, 7.5) * 1000), type: 'settle', pan: panOf(apex, 600) });
  }
  return ev.sort((a, b) => a.tMs - b.tMs);
}
export const panOf = (e, w) => clamp(0.5 * (e - w / 2) / (w / 2), -1, 1);
export const recLx = t => LIGHT.recAmp * Math.sin(TAU * t / 7.5);
export const phiOf = (t, eL, eR, seg) => [TAU * t / WAVE.period + WAVE.centre * ((eL + eR) / 2 - 1.5 * seg) / seg, -TAU * t / WAVE.period];

// fixed-step pass over the loop: low-passed edge speeds (τ 40 ms), pre-rolled two loops, one record every 8 steps
let RECDATA = null;
export function recData() {
  if (RECDATA) return RECDATA;
  const dt = REC.dt, per = Math.round(7.5 / dt), a = dt / (MOVE.tauSp + dt);
  let sL = 0, sR = 0; const frames = [], lead = new Float32Array(per), leadE = new Float32Array(per);
  let seam = null;
  for (let loop = 0; loop <= REC.preroll; loop++) {
    for (let i = 0; i < per; i++) {
      const t = i * dt, p = recEdges(mod(t - dt, 7.5)), nx = recEdges(mod(t + dt, 7.5)), c = recEdges(t);
      const vL = (nx.eL - p.eL) / (2 * dt), vR = (nx.eR - p.eR) / (2 * dt);
      sL += a * (Math.abs(vL) - sL); sR += a * (Math.abs(vR) - sR);
      if (loop === REC.preroll) {
        const aL = clamp(sL / 900, 0, 1), aR = clamp(sR / 900, 0, 1);
        lead[i] = c.lead === 'R' ? aR : aL; leadE[i] = c.lead === 'R' ? c.eR : c.eL;
        if (i % REC.stepsPerFrame === 0) frames.push({ t, eL: c.eL, eR: c.eR, sel: c.sel, sigma: c.sigma, aL, aR, sL, sR });
      }
    }
    if (loop === REC.preroll - 1) seam = [sL, sR];
  }
  RECDATA = { frames, lead, leadE, seamErr: Math.max(Math.abs(seam[0] - sL), Math.abs(seam[1] - sR)) };
  return RECDATA;
}
export function coverage(eL, eR, seg) { return TABS.map((_, k) => clamp((Math.min(eR, seg * k + seg) - Math.max(eL, seg * k)) / seg, 0, 1)); }
export function recState(n) {
  const R = recData(), k = mod(n, REC.frames), f = R.frames[k], t = f.t;
  const [phi1] = phiOf(t, f.eL, f.eR, 150);
  return { frame: k, t, sel: f.sel, eL: f.eL, eR: f.eR, aL: f.aL, aR: f.aR, lx: recLx(t), phi1: mod(phi1, TAU),
    dotX: 60 + (f.eL + f.eR) / 2, labelMix: coverage(f.eL, f.eR, 150) };
}
// σ: the side a fold leans to. While an edge moves it is the direction of the move; at rest the left fold faces left, the right one right
export const sigmaOf = (a, moveSign, side) => (a > 0.02 && moveSign ? moveSign : side);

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
// the settle note: a short low sine that falls a fourth, with a tiny band of noise on its front
export function playSettle(ctx, out, when, pan) {
  const S = SOUND.settle, end = when + S.end;
  const tg = ctx.createGain(); tg.gain.value = S.trim; tg.connect(out);
  const p = ctx.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); p.connect(tg);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(S.from, when); o.frequency.setTargetAtTime(S.to, when, S.tau);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(S.peak, when + S.attack);
  g.gain.setTargetAtTime(0, when + S.attack, S.tau);
  g.gain.setValueAtTime(S.peak * Math.exp(-(S.end - 0.02 - S.attack) / S.tau), end - 0.02);
  g.gain.linearRampToValueAtTime(0, end);
  o.connect(g).connect(p); o.start(when); o.stop(end + 0.01);
  const nb = ctx.createBufferSource(); nb.buffer = noiseBuffer(ctx, 0.05, 0x16ab);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = S.noiseHz; bp.Q.value = S.noiseQ;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0, when);
  ng.gain.linearRampToValueAtTime(S.peak * S.noiseGain, when + S.attack);
  ng.gain.setTargetAtTime(0, when + S.attack, S.noiseTau);
  nb.connect(bp).connect(ng).connect(p); nb.start(when); nb.stop(when + 0.05);
}
// the rustle: steady noise through a band-pass that opens as the lead fold speeds up
export function makeRustle(ctx, out, seconds = 2) {
  const R = SOUND.rustle;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, seconds, R.seed); src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = R.q; bp.frequency.value = R.fc;
  const g = ctx.createGain(); g.gain.value = 0;
  const p = ctx.createStereoPanner(); p.pan.value = 0;
  src.connect(bp).connect(g).connect(p).connect(out);
  return { src, bp, g, p };
}
export const rustleGain = a => SOUND.rustle.gain * a * a;
export const rustleFc = a => SOUND.rustle.fc + SOUND.rustle.fcSpan * a;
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
  // passes > 1 renders the loop several times in a row (used to check that pass 2 matches pass 1 across the join)
  const N = 360000, PRE = 0.5, P = Math.round(PRE * SR), R = recData(), passes = opts.passes || 1;
  const ctx = new OfflineAudioContext(2, P + N * passes, SR);
  const lim = makeLimiter(ctx, ctx.destination);
  const ru = makeRustle(ctx, lim, 7.5);
  // control curves at 240 Hz (linear between points), wrapped so the pre-roll sees the end of the loop
  const per = R.lead.length, cn = Math.round((PRE + 7.5 * passes) * SOUND.rustle.rate) + 1;
  const gC = new Float32Array(cn), fC = new Float32Array(cn), pC = new Float32Array(cn);
  for (let i = 0; i < cn; i++) {
    const t = i / SOUND.rustle.rate - PRE, j = Math.round(mod(t, 7.5) / REC.dt) % per, a = R.lead[j];
    gC[i] = rustleGain(a); fC[i] = rustleFc(a); pC[i] = panOf(R.leadE[j], 600);
  }
  const span = (cn - 1) / SOUND.rustle.rate;
  ru.g.gain.setValueCurveAtTime(gC, 0, span); ru.bp.frequency.setValueCurveAtTime(fC, 0, span); ru.p.pan.setValueCurveAtTime(pC, 0, span);
  // the noise starts where it would be after 7.0 s of the loop, so the 7.5 s buffer joins the next pass sample-exactly
  ru.src.start(0, 7.5 - PRE);
  const ev = (opts.events || recEvents()).filter(e => e.type === 'settle');
  for (const e of ev) for (let sh = -7.5; sh < 7.5 * passes; sh += 7.5) {
    const when = Math.round((PRE + e.tMs / 1000 + sh) * SR) / SR; if (when < 0) continue; playSettle(ctx, lim, when, e.pan);
  }
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0).slice(P, P + N), Rr = buf.getChannelData(1).slice(P, P + N);
  if (opts.raw) return { left: buf.getChannelData(0).slice(P), right: buf.getChannelData(1).slice(P) };
  return new Blob([encodeWav([L, Rr], SR)], { type: 'audio/wav' });
}

// ---------- the silk shader ----------
const VS = `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const f = v => v.toFixed(4);
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;      // canvas size, device px
uniform vec2 uSize;     // silk size, u
uniform float uScale;   // device px per u
uniform float uG;       // geometry scale (1 landscape, 0.6 portrait)
uniform vec4 uEdge;     // eL, eR, old eL, old eR (u)
uniform vec4 uAmt;      // aL, aR, σL, σR
uniform float uMix;     // 1 = only the current edges; below 1 the old pair fades out (reduced motion)
uniform vec2 uPhi;
uniform float uLx;
uniform float uPitch;   // thread pitch, device px
uniform float uFade;    // weave contrast left after the derivative fade
uniform float uRad;     // corner radius, u
uniform float uKf;
uniform sampler2D uBN;   // 64×64 blue-noise ranks
const float PI = 3.14159265;
float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float s5(float v) { v = clamp(v, 0., 1.); return v * v * v * (v * (v * 6. - 15.) + 10.); }
float ds5(float v) { if (v <= 0. || v >= 1.) return 0.; return 30. * v * v * (v - 1.) * (v - 1.); }
float tone(float c) { return pow(1. - exp(-1.6 * c), 1. / 2.2); }
float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }

// one fold: adds height and its x/y slope, the valley shade and the ridge weight.
// gd: on the dark face the front of a moving fold carries one highlight line (its outer, concave foot). The convex part
// nearer the crest would light a second line, and the two would join at the ends into a closed loop that reads as an
// outline; gd fades the primary lobe there, and fades the remaining line to nothing over its last 12u at both ends (wnd).
// ff marks that outer foot, where the remaining line gets a wider lobe and the crest's boost. zf: the zone a fold lights on
// the dark face (zero at rest, so the resting dark face has no broad glow). The roll: at rest each edge is a small curl,
// the strip turning over on itself, so the selected segment reads as the same silk and not as an inlay.
void fold(float x, float y, float e, float a, float sg, float wt, float wnd, inout vec3 hd, inout float ao, inout float kr, inout float gd, inout float ff, inout float zf, inout float rr) {
  float hh = uSize.y * 0.5, q = (y - hh) / hh;
  float H = (${f(FOLD.H0)} + ${f(FOLD.H1)} * a) * uG;
  float wa = (${f(FOLD.wa0)} + ${f(FOLD.wa1)} * a) * uG, wb = (${f(FOLD.wb0)} + ${f(FOLD.wb1)} * a) * uG;
  float b = ${f(FOLD.bow)} * a * uG;
  float s = (x - e) * sg + b * q * q;
  float w = s > 0. ? wa : wb;
  float g = exp(-(s / w) * (s / w));
  float m = 1. - 0.55 * q * q * q * q;
  float dv = (s - 1.8 * wa) / (0.9 * wa), vv = exp(-dv * dv);
  float tr = -${f(FOLD.valley)} * H * a * vv;
  float dds = H * m * g * (-2. * s / (w * w)) + tr * (-2. * dv / (0.9 * wa));
  float dmy = H * g * (-2.2 * q * q * q) / hh;
  // the roll, (1 − x²)² over ±R, gone once the fold moves
  float R = ${f(SILK.roll.R)} * uG, xr = s / R, rw = (1. - a);
  float rh = 0.;
  if (abs(xr) < 1.) { float o = 1. - xr * xr; rh = rw * ${f(SILK.roll.H)} * uG * o * o; dds += rw * ${f(SILK.roll.H)} * uG * (-4. * xr * o) / R; }
  float rs = (s - R) / (0.6 * R);
  ao -= wt * rw * ${f(SILK.roll.shadow)} * sst(0., R, s) * exp(-rs * rs);   // the curl's shadow on the face below it
  float rq = s / (s < 0. ? ${f(SILK.roll.inner)} * uG : ${f(SILK.roll.outer)} * uG); rr = max(rr, wt * rw * exp(-rq * rq));
  float dsx = sg, dsy = 2. * b * q / hh;
  hd += wt * vec3(H * g * m + tr + rh, dds * dsx, dds * dsy + dmy);
  ao -= wt * ${f(FOLD.aoK)} * a * vv;
  kr = max(kr, wt * a * g);
  float r = s / wa;
  gd *= 1. - wt * a * sst(-1.5, 0., s) * (1. - sst(0.85, 1.2, r));
  gd *= 1. - wt * a * sst(-1.5, 0., s) * (1. - sst(2.4, 3.2, r)) * (1. - wnd);
  float rf = (r - 1.5) / 0.45;
  ff = max(ff, wt * a * sst(0.85, 1.2, r) * exp(-rf * rf));
  float zw = s / (2.5 * w);
  zf = max(zf, wt * a * exp(-zw * zw) * (s < 0. ? 0.7 : 1.));
}
// where a fold turns the strip over: the crest line, a little bowed
float crest(float e, float a, float sg, float y) {
  float hh = uSize.y * 0.5, q = (y - hh) / hh;
  if (e <= 0.01) return -8.; if (e >= uSize.x - 0.01) return uSize.x + 8.;
  return e - sg * ${f(FOLD.bow)} * a * uG * q * q;
}
float faceMask(float x, float y, float eL, float eR) {
  float k = ${f(SILK.roll.mask)} * uG;
  return sst(-k, k, x - crest(eL, uAmt.x, uAmt.z, y)) * sst(-k, k, crest(eR, uAmt.y, uAmt.w, y) - x);
}
float weaveTerm(float across, float along, out float inter) {
  float psi = across / uPitch;
  inter = mod(floor(along / uPitch) - 3. * floor(psi), 8.) < 1. ? 1. : 0.;
  return 0.5 + 0.5 * cos(2. * PI * psi);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float x = px.x / uScale, y = px.y / uScale;
  // corner clip (coverage only; the height field has no rounded-rect term)
  vec2 cq = abs(vec2(x, y) - uSize * 0.5) - (uSize * 0.5 - uRad);
  float sd = length(max(cq, 0.)) + min(max(cq.x, cq.y), 0.) - uRad;
  float cov = clamp(0.5 - sd * uScale, 0., 1.);
  if (cov <= 0.) { gl_FragColor = vec4(0.); return; }
  float G = uG;
  // edge envelope
  float ey0 = 28. * G, ex0 = 48. * G;
  float ay = s5(y / ey0) * s5((uSize.y - y) / ey0), ax = s5(x / ex0) * s5((uSize.x - x) / ex0);
  float aydy = (ds5(y / ey0) * s5((uSize.y - y) / ey0) - s5(y / ey0) * ds5((uSize.y - y) / ey0)) / ey0;
  float axdx = (ds5(x / ex0) * s5((uSize.x - x) / ex0) - s5(x / ex0) * ds5((uSize.x - x) / ex0)) / ex0;
  float em = ax * ay;
  // base ripple
  float A = ${f(WAVE.amp)} * G, k1 = 2. * PI / (${f(WAVE.l1)} * G), k2 = 2. * PI / (${f(WAVE.l2x)} * G), k3 = 2. * PI / (${f(WAVE.l2y)} * G);
  float a1 = k1 * x + uPhi.x, a2 = k2 * x + k3 * y + uPhi.y;
  vec3 hd = vec3(A * (${f(WAVE.c1)} * sin(a1) + ${f(WAVE.c2)} * sin(a2)),
                 A * (${f(WAVE.c1)} * k1 * cos(a1) + ${f(WAVE.c2)} * k2 * cos(a2)),
                 A * ${f(WAVE.c2)} * k3 * cos(a2));
  float e0 = ${f(SILK.end.from)} * G, el = ${f(SILK.end.len)} * G;
  float wnd = sst(e0, e0 + el, y) * sst(e0, e0 + el, uSize.y - y);
  float ao = 1., kr = 0., gd = 1., ff = 0., zf = 0., rr = 0.;
  fold(x, y, uEdge.x, uAmt.x, uAmt.z, uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
  fold(x, y, uEdge.y, uAmt.y, uAmt.w, uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
  float fA = faceMask(x, y, uEdge.x, uEdge.y);
  if (uMix < 0.999) {
    fold(x, y, uEdge.z, uAmt.x, uAmt.z, 1. - uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
    fold(x, y, uEdge.w, uAmt.y, uAmt.w, 1. - uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
    fA = mix(faceMask(x, y, uEdge.z, uEdge.w), fA, uMix);
  }
  float hx = axdx * ay * hd.x + em * hd.y;
  float hy = ax * aydy * hd.x + em * hd.z;          // y runs down the strip; the normal uses y up
  vec3 n = normalize(vec3(-hx, hy, 1.));
  float K = 1. + uKf * kr;
  vec3 V = normalize(vec3(0., -0.12, 0.993));
  vec3 L1 = normalize(vec3(0.58 + uLx, 0.55, 0.75)), L2 = normalize(vec3(-0.58 + uLx, 0.55, 0.75));
  vec3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);
    // weave and threads, pinned to device pixels (no time term)
  float iS, iD;
  float thS = weaveTerm(px.x, px.y, iS);
  float wvs = 1. - uFade * (0.18 * (1. - thS) + 0.06 * iS);
  // shade: the curl; the bright face turns down and away over its last few u, the dark face comes out from under it
  float v = 0., shade = 1. - ${f(SILK.roll.depth)} * rr;
  if (fA > 0.001) {
    // bright face: soft light only, no visible threads. A few wide drape folds lean across it and bend in a gentle S;
    // each has a narrow bright core in a wide glow, short on one side and long on the other.
    float Y = uSize.y - y, Hs = uSize.y;
    float ub = clamp((Y - 0.5 * Hs) / (${f(SILK.drape.bendLen)} * G), -0.5, 0.5), cb = cos(PI * ub);
    float sb = G * sin(2. * PI * ub) * cb * cb;   // one S across the height, flat at the ends
    float Pd = ${f(SILK.drape.period)} * G;
    float s = x + ${f(SILK.drape.sway)} * G * sin(uPhi.x) + 12. * uLx * G;   // the folds sway a little with the ripple's phase
    float pg = 0., pc = 0.;
${SILK.drape.folds.map(([c, lean, bend, wc, kc, wf, wl, kg]) => `    { float d = (mod(s - ${f(bend)} * sb - Y * ${f(1 / Math.tan(lean * Math.PI / 180))} - ${f(c)} * G + 0.5 * Pd, Pd) - 0.5 * Pd) * ${f(Math.sin(lean * Math.PI / 180))} / G;
      float wg = d < 0. ? ${f(wf)} : ${f(wl)}; pg += ${f(kg)} * exp(-d * d / (2. * wg * wg)); pc += ${f(kc)} * exp(-d * d / ${f(2 * wc * wc)}); }`).join('\n')}
    // the glow goes through the tone curve; the core is added after it, so its cross-section stays a plain bell
    float vb = tone((${f(SILK.floor)} + K * pg) * ao * shade) + K * pc * ao * shade;
    v += fA * clamp(vb, 0., 1.);
  }
  if (fA < 0.999) {
    // dark face: weft threads horizontal. A broad, slowly varying sheen from the vertical tangent (taken on the ripple and
    // folds without the frame's top and bottom ramps), which the threads only modulate a little. A moving fold adds its line.
    vec3 ns = normalize(vec3(-hx, em * hd.z, 1.));
    vec3 Tv = normalize(vec3(0., 1., 0.) - ns.y * ns);
    float d1 = dot(Tv, H1), d2 = dot(Tv, H2);
    float lv = 0.5 * (exp(-d1 * d1 / ${f(SILK.darkW * SILK.darkW)}) + exp(-d2 * d2 / ${f(SILK.darkW * SILK.darkW)}));
    float cd = ${f(SILK.darkBase)} + ${f(SILK.darkGain)} * lv;
    if (zf > 0.001) {
      vec3 T = normalize(vec3(1., 0., 0.) - n.x * n), T1 = normalize(T - 0.05 * n);
      float e1 = mix(80., ${f(FOOT.expo / 2)}, ff), k1 = K * (1. + ${f(FOOT.gain)} * ff);
      for (int i = 0; i < 2; i++) {
        vec3 L = i == 0 ? L1 : L2; vec3 H = i == 0 ? H1 : H2;
        float d1 = dot(T1, H);
        cd += 0.5 * ${f(SILK.darkFold)} * zf * k1 * gd * pow(max(1. - d1 * d1, 0.), e1) * sst(-0.1, 0.25, dot(n, L));
      }
    }
    float pxx = px.x / uPitch, tv = 1. + ${f(SILK.darkVar)} * (2. * hash1(floor(pxx) + 517.) - 1.) + ${f(SILK.darkThread)} * cos(2. * PI * pxx);
    v += (1. - fA) * tone(cd * ao * shade) * tv;
  }
  vec3 col = mix(vec3(${SILK.lo.map(f).join(', ')}), vec3(${SILK.hi.map(f).join(', ')}), v);
  col += ${f(SILK.dither * 2 / 255)} * (texture2D(uBN, gl_FragCoord.xy / 64.).r - 0.5);   // static blue noise, the same every frame
  gl_FragColor = vec4(col * cov, cov);
}`;

// 64×64 blue noise by void and cluster (toroidal Gaussian energy, σ 1.5), seeded, so it is the same on every load.
// Each texel holds its rank, spread over 0..255.
let BN = null;
export function blueNoise64() {
  if (BN) return BN;
  const n = 64, N = n * n, ker = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = Math.min(x, n - x), dy = Math.min(y, n - y); ker[y * n + x] = Math.exp(-(dx * dx + dy * dy) / 4.5); }
  const on = new Uint8Array(N), E = new Float32Array(N), rank = new Int32Array(N);
  const put = (p, sg) => { const px = p % n, py = (p / n) | 0; on[p] = sg > 0 ? 1 : 0;
    for (let y = 0; y < n; y++) { const ry = ((y - py + n) % n) * n, row = y * n; for (let x = 0; x < n; x++) E[row + x] += sg * ker[ry + (x - px + n) % n]; } };
  const pick = (want, best) => { let b = -1, bv = best ? -Infinity : Infinity; for (let p = 0; p < N; p++) if (on[p] === want && (best ? E[p] > bv : E[p] < bv)) { bv = E[p]; b = p; } return b; };
  let seed = 0x016b1e; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  let ones = 0; while (ones < N / 10) { const p = (rnd() * N) | 0; if (!on[p]) { put(p, 1); ones++; } }
  for (;;) { const c = pick(1, true); put(c, -1); const v = pick(0, false); if (v === c) { put(c, 1); break; } put(v, 1); }
  const start = on.slice(), E0 = E.slice();
  for (let r = ones - 1; r >= 0; r--) { const c = pick(1, true); put(c, -1); rank[c] = r; }
  on.set(start); E.set(E0);
  for (let r = ones; r < N; r++) { const v = pick(0, false); put(v, 1); rank[v] = r; }
  BN = new Uint8Array(N); for (let p = 0; p < N; p++) BN[p] = Math.floor(rank[p] * 256 / N);
  return BN;
}

export function makeSilkGL(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; for (const n of ['uRes', 'uSize', 'uScale', 'uG', 'uEdge', 'uAmt', 'uMix', 'uPhi', 'uLx', 'uPitch', 'uFade', 'uRad', 'uKf', 'uBN']) U[n] = gl.getUniformLocation(pr, n);
  const bt = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bt);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 64, 64, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, blueNoise64());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(U.uBN, 0);
  gl.clearColor(0, 0, 0, 0);
  return {
    draw(s) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform2f(U.uSize, s.w, s.h); gl.uniform1f(U.uScale, s.scale); gl.uniform1f(U.uG, s.g);
      gl.uniform4f(U.uEdge, s.eL, s.eR, s.oL, s.oR); gl.uniform4f(U.uAmt, s.aL, s.aR, s.sL, s.sR); gl.uniform1f(U.uMix, s.mix);
      gl.uniform2f(U.uPhi, s.phi1, s.phi2); gl.uniform1f(U.uLx, s.lx); gl.uniform1f(U.uPitch, s.pitch); gl.uniform1f(U.uFade, s.fade);
      gl.uniform1f(U.uRad, s.r); gl.uniform1f(U.uKf, FOLD.kf);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    release() {
      gl.deleteBuffer(vb); gl.deleteTexture(bt); gl.deleteProgram(pr);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    },
  };
}

// ---------- page ----------
function grainTile(alpha) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
  const nz = xorshiftNoise(128 * 128, 0x9e37);
  for (let i = 0; i < 128 * 128; i++) { const v = nz[i] > 0 ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = Math.round(255 * alpha); }
  g.putImageData(im, 0, 0); return c.toDataURL();
}
// Inter: with line-height 1 the baseline sits 0.863 em below the box top and cap tops 0.136 em below it
const BASE = 0.863, CAPTOP = 0.136;
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.sk-root { position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1; font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; }
.sk-page { position: absolute; inset: 0; background-image: var(--sk-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 4; }
.sk-stage { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; visibility: hidden; }
.sk-stage.sk-ready { visibility: visible; }
.sk-device { position: relative; }
.sk-body { position: relative; border-radius: 28px;
  background:
    linear-gradient(115deg, transparent 20%, rgba(255, 255, 255, 0.035) 34%, transparent 48%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0) 42%),
    radial-gradient(120% 120% at 100% 100%, rgba(0, 0, 0, 0.25), transparent 60%),
    #151517;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(0, 0, 0, 0.6);
  isolation: isolate; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
  opacity: 0; transition: opacity 160ms linear; }
.sk-ready .sk-body { opacity: 1; }
.sk-still .sk-body, .sk-still .sk-label { transition: none; }
.sk-grain { position: absolute; inset: 0; border-radius: inherit; background-image: var(--sk-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 0; }
.sk-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.03) 40%, rgba(255, 255, 255, 0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); pointer-events: none; z-index: 5; }
.sk-shadow { position: absolute; left: 11%; width: 78%; pointer-events: none;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.75), transparent); filter: blur(14px); }
.sk-bevel { position: absolute; pointer-events: none; z-index: 1; background: linear-gradient(160deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0) 60%); }
.sk-recess { position: absolute; overflow: hidden; z-index: 1; background: #0A0A0B; pointer-events: none; }
.sk-recess canvas { position: absolute; display: block; z-index: 1; }
.sk-lip { position: absolute; inset: 0; z-index: 2; pointer-events: none; border-radius: inherit;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0) var(--lip));
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.06); }
.sk-tabs { position: absolute; inset: 0; z-index: 3; }
.sk-tab { position: absolute; margin: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; outline: none; -webkit-tap-highlight-color: transparent; }
.sk-ring { position: absolute; pointer-events: none; z-index: 4; box-shadow: 0 0 0 2px rgba(232, 230, 225, 0.6); opacity: 0; }
.sk-focus .sk-ring { opacity: 1; }
.sk-tl { position: absolute; z-index: 3; line-height: 1; white-space: nowrap; font-weight: 500; letter-spacing: -0.01em; color: #8A8A8A; pointer-events: none; transform: translateX(-50%); }
.sk-tl > span { display: block; opacity: 0; transform: translateY(4px); transition: opacity 300ms ease-out 120ms, transform 300ms ease-out 120ms; }
.sk-shown .sk-tl > span { opacity: 1; transform: none; }
.sk-dot { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2; pointer-events: none; will-change: transform; }
.sk-dot > i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); }
.sk-glow { background: radial-gradient(closest-side, rgba(255, 181, 71, 0.22), rgba(255, 181, 71, 0.08) 60%, rgba(255, 181, 71, 0)); z-index: 0; }
.sk-pip { background: ${AMBER}; z-index: 1; }
.sk-label { position: absolute; z-index: 3; line-height: 1; white-space: nowrap; opacity: 0; transform: translateY(4px);
  transition: opacity 300ms ease-out 120ms, transform 300ms ease-out 120ms; pointer-events: none; }
.sk-shown .sk-label { opacity: 1; transform: none; }
.sk-brand { font-size: 13px; font-weight: 600; letter-spacing: 0.12em; color: #8A8A8A; }
.sk-name { font-weight: 500; letter-spacing: -0.03em; color: #E8E6E1; }
.sk-no { font-size: 13px; font-variant-numeric: tabular-nums; color: #8A8A8A; }
.sk-hint { margin: 24px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; opacity: 0; transition: opacity 300ms ease-out 120ms; }
.sk-shown .sk-hint { opacity: 1; }
.sk-sound { position: absolute; top: 20px; right: 24px; z-index: 5; font: inherit; font-size: 13px; line-height: 1;
  color: #8A8A8A; background: none; border: 0; padding: 0; transition: color 0.15s ease; }
.sk-sound b { font-weight: 500; color: #E8E6E1; }
.sk-sound:hover, .sk-sound:focus-visible { color: #E8E6E1; }
.sk-sound:focus-visible { outline: 2px solid rgba(232, 230, 225, 0.6); outline-offset: 4px; }
.sk-og .sk-hint, .sk-og .sk-sound { display: none; }
@media (prefers-reduced-motion: reduce) {
  .sk-body, .sk-label, .sk-tl > span, .sk-hint { transition: none; }
  .sk-label, .sk-tl > span { transform: none; }
}
`;
const TEMPLATE = id => `
<div class="sk-page"></div>
<div class="sk-stage">
  <div class="sk-device">
    <div class="sk-shadow"></div>
    <div class="sk-body">
      <div class="sk-grain"></div>
      <span class="sk-label sk-brand">LUMEN</span>
      <div class="sk-bevel"></div>
      <div class="sk-recess"><canvas aria-hidden="true"></canvas><div class="sk-lip"></div></div>
      <div class="sk-dot" aria-hidden="true"><i class="sk-glow"></i><i class="sk-pip"></i></div>
      <div class="sk-tls" aria-hidden="true">${TABS.map(t => `<span class="sk-tl"><span>${t}</span></span>`).join('')}</div>
      <div class="sk-tabs" role="tablist" aria-label="Library">${TABS.map((t, k) => `<button class="sk-tab" type="button" role="tab" id="${id}-tab-${k}" aria-controls="${id}-panel" aria-selected="false" tabindex="-1">${''}<span class="sk-sr">${t}</span></button>`).join('')}</div>
      <div class="sk-ring"></div>
      <span class="sk-label sk-name">Silk</span>
      <span class="sk-label sk-no">Nº 016</span>
    </div>
  </div>
  <div id="${id}-panel" class="sk-panel" role="tabpanel" hidden></div>
  <p class="sk-hint">Click a tab or use ← →</p>
</div>
<button class="sk-sound" type="button" aria-pressed="true">Sound <b>On</b></button>`;
function injectStyle() {
  if (document.getElementById('sk-style')) return;
  const el = document.createElement('style'); el.id = 'sk-style';
  el.textContent = STYLE + `.sk-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }`;
  document.head.appendChild(el);
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const C_REST = hex('#8A8A8A'), C_NEAR = hex('#B4B2AD'), C_ON = hex('#E8E6E1');
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

let INSTANCES = 0;
export function mountSilk(root, opts = {}) {
  // opts: rec (deterministic loop), og (still card), soundEl (use the host's Sound button)
  const rec = !!opts.rec, og = !!opts.og, still = rec || og;
  injectStyle();
  const host = document.createElement('div');
  host.className = 'sk-root' + (still ? ' sk-og' : '');
  host.style.cssText = 'position:absolute;inset:0;';
  const uid = `sk${++INSTANCES}`;   // ids stay unique when several copies share a page
  host.innerHTML = TEMPLATE(uid);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = !still && mqReduce.matches;
  const canFollow = matchMedia('(hover: hover)').matches, fine = matchMedia('(pointer: fine)').matches;
  const $ = s => host.querySelector(s), $$ = s => [...host.querySelectorAll(s)];
  const stage = $('.sk-stage'), body = $('.sk-body'), recess = $('.sk-recess'), canvas = $('.sk-recess canvas'), lip = $('.sk-lip');
  const shadow = $('.sk-shadow'), bevel = $('.sk-bevel'), ring = $('.sk-ring'), dot = $('.sk-dot'), glow = $('.sk-glow'), pip = $('.sk-pip');
  const tabs = $$('.sk-tab'), tls = $$('.sk-tl'), hint = $('.sk-hint'), tablist = $('.sk-tabs');
  let soundBtn = $('.sk-sound');
  if (opts.soundEl) { soundBtn.remove(); soundBtn = opts.soundEl; }
  host.style.setProperty('--sk-grain', `url(${grainTile(1)})`);
  if (!fine) hint.textContent = 'Tap a tab';
  const offs = [];
  const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); offs.push(() => el.removeEventListener(type, fn, o)); };
  let raf = 0, destroyed = false;
  const frame = fn => { if (!destroyed) raf = requestAnimationFrame(fn); };

  let u = 1, dpr = 1, Lyt = LAYOUT.land, scale = 1, seg = 150, bodyLeft = 0, bodyTop = 0;
  const px = v => `${(v * u).toFixed(3)}px`;
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    const portrait = !still && vw < 600 && vh > vw;
    const prev = Lyt; Lyt = portrait ? LAYOUT.port : LAYOUT.land;
    if (still) u = (vh * 0.80) / Lyt.bh;
    else { const W = Math.min(720, vw * 0.92); u = W / Lyt.bw; if (!portrait) u = Math.min(u, (vh * 0.86) / Lyt.bh); else u = Math.min(u, (vh * 0.80) / Lyt.bh); }
    const S = Lyt.silk, R = Lyt.recess; seg = S.w / 4;
    if (prev !== Lyt && Ed) rescale(prev.silk.w / 4);
    Object.assign(body.style, { width: px(Lyt.bw), height: px(Lyt.bh), borderRadius: px(Lyt.br) });
    Object.assign(shadow.style, { height: px(22), top: `calc(100% - ${px(11)} + ${px(6)})` });
    Object.assign(recess.style, { left: px(R.x), top: px(R.y), width: px(R.w), height: px(R.h), borderRadius: px(R.r) });
    Object.assign(bevel.style, { left: px(R.x - 2), top: px(R.y - 2), width: px(R.w + 4), height: px(R.h + 4), borderRadius: px(R.r + 2) });
    lip.style.setProperty('--lip', px(10));
    dpr = Math.min(2, devicePixelRatio || 1);
    Object.assign(canvas.style, { left: px(S.x - R.x), top: px(S.y - R.y), width: px(S.w), height: px(S.h) });
    canvas.width = Math.round(S.w * u * dpr); canvas.height = Math.round(S.h * u * dpr);
    scale = canvas.width / S.w;
    // tabs: segment plus label, 150 × 156 u in landscape
    tabs.forEach((t, k) => Object.assign(t.style, { left: px(S.x + seg * k), top: px(S.y), width: px(seg), height: px(Lyt.dotY + 8 - S.y) }));
    const fs = Lyt.labelSize;
    tls.forEach((t, k) => Object.assign(t.style, { left: px(S.x + seg * (k + 0.5)), top: `${(Lyt.labelBase * u - BASE * fs).toFixed(3)}px`, fontSize: `${fs}px` }));
    const d = 6 * u, gr = 36 * u;
    Object.assign(pip.style, { width: `${d}px`, height: `${d}px` });
    Object.assign(glow.style, { width: `${gr}px`, height: `${gr}px` });
    const e = Lyt.edge * u, $s = (el, o) => Object.assign(el.style, o);
    $s($('.sk-brand'), { left: `${e}px`, top: `${e - CAPTOP * 13}px` });
    const name = $('.sk-name'), nfs = clamp(32 * u, 22, 32); $s(name, { left: `${e}px`, fontSize: `${nfs}px`, bottom: `${e - (1 - BASE) * nfs}px` });
    $s($('.sk-no'), { right: `${e}px`, bottom: `${e - (1 - BASE) * 13}px` });
    const br = body.getBoundingClientRect(); bodyLeft = br.left; bodyTop = br.top;
    placeRing(); lastDot = null;
  }
  let gl = null; try { gl = makeSilkGL(canvas); } catch (e) { console.error(e); }
  if (!gl) recess.style.background = '#151517';
  const pitchPx = () => (Lyt === LAYOUT.land ? WEAVE.pitch * u : WEAVE.pitch) * dpr;
  function paint(st) {
    const P = pitchPx(), fw = 1 / P, fade = 1 - (fw <= 0.25 ? 0 : fw >= 0.45 ? 1 : ((fw - 0.25) / 0.2) ** 2 * (3 - 2 * ((fw - 0.25) / 0.2)));
    const S = Lyt.silk;
    if (gl) gl.draw({ w: S.w, h: S.h, r: S.r, scale, g: Lyt.g, eL: st.eL, eR: st.eR, oL: st.oL ?? st.eL, oR: st.oR ?? st.eR,
      aL: st.aL, aR: st.aR, sL: st.sL, sR: st.sR, mix: st.mix ?? 1, phi1: st.phi1, phi2: st.phi2, lx: st.lx, pitch: P, fade });
    paintLabels(st.eL, st.eR, st.oL, st.oR, st.mix);
    paintDot((st.eL + st.eR) / 2, st.dotC);
  }
  const near = [0, 0, 0, 0];
  let lastLab = '';
  function paintLabels(eL, eR, oL, oR, m) {
    let cv = coverage(eL, eR, seg);
    if (m != null && m < 1) { const o = coverage(oL, oR, seg); cv = cv.map((c, k) => o[k] + (c - o[k]) * m); }
    const cols = cv.map((c, k) => lerp3(lerp3(C_REST, C_NEAR, near[k] * (1 - c)), C_ON, c).map(v => Math.round(v)).join(','));
    const key = cols.join('|'); if (key === lastLab) return; lastLab = key;
    tls.forEach((t, k) => (t.style.color = `rgb(${cols[k]})`));
  }
  let lastDot = null;
  function paintDot(c, cOld) {
    const cx = cOld != null ? cOld : c;
    let x = (Lyt.silk.x + cx) * u, y = Lyt.dotY * u;
    // the dot centre lands on an even device pixel in the loop so 4:2:0 video keeps its colour
    if (still) { x = Math.round((bodyLeft + x) * dpr / 2) * 2 / dpr - bodyLeft; y = Math.round((bodyTop + y) * dpr / 2) * 2 / dpr - bodyTop; }
    const k = `${x.toFixed(3)},${y.toFixed(3)}`; if (k === lastDot) return; lastDot = k;
    dot.style.transform = `translate(${x.toFixed(3)}px, ${y.toFixed(3)}px)`;
  }

  // ---------- rec ----------
  function recStep(n) {
    const st = recState(n), R = recData(), fr = R.frames[st.frame];
    const sL = sigmaOf(fr.aL, fr.sigma, -1), sR = sigmaOf(fr.aR, fr.sigma, 1);
    const [phi1, phi2] = phiOf(fr.t, fr.eL, fr.eR, 150);
    paint({ eL: fr.eL, eR: fr.eR, aL: fr.aL, aR: fr.aR, sL, sR, phi1, phi2, lx: st.lx });
    return st;
  }

  // ---------- live ----------
  // Ed: the two edges, each with its current move; sp: low-passed speeds
  let Ed = null;
  const S = { sel: 0, t: 0, acc: 0, sp: [0, 0], lx: 0, lxv: 0, lxTarget: 0, phiT: 0, demo: null, entry: null, shown: false, rm: null, settleDone: true };
  function rescale(oldSeg) {
    const k = seg / oldSeg;
    for (const m of Ed) { m.p *= k; m.target *= k; m.v *= k; m.over = m.over ? Math.sign(m.over) * Lyt.over : 0; }
  }
  function edgeAt(i, t) { return movePos(Ed[i], t); }
  function edgeVel(i, t) { const h = 1 / 960; return (movePos(Ed[i], t + h) - movePos(Ed[i], t - h)) / (2 * h); }
  function select(k, src) {
    k = clamp(k, 0, 3);
    if (k === S.sel) return;
    const t = S.t, sg = Math.sign(k - S.sel), n = Math.abs(k - S.sel);
    S.sel = k; syncAria();
    if (reduced) {
      S.rm = { t0: t, oL: Ed[0].target, oR: Ed[1].target };
      Ed = [makeMove(t, seg * k, 0, seg * k, -1, 1, false, 0, true), makeMove(t, seg * k + seg, 0, seg * k + seg, 1, 1, false, 0, true)];
      if (src !== 'demo' && src !== 'entry') settleSound(seg * k + seg / 2);
      return;
    }
    const nx = [];
    for (let i = 0; i < 2; i++) {
      const p = edgeAt(i, t), v = edgeVel(i, t), lead = (i === 1) === (sg > 0);
      nx.push(makeMove(t, p, v, seg * k + seg * i, sg, n, lead, Lyt.over, Math.abs(v) > MOVE.fastV));
    }
    Ed = nx; S.leadI = sg > 0 ? 1 : 0; S.sigma = sg; S.quiet = src === 'demo' || src === 'entry'; S.settleDone = false;
  }
  function syncAria() {
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === S.sel ? 'true' : 'false'); t.tabIndex = k === S.sel ? 0 : -1; });
    $('.sk-panel').setAttribute('aria-labelledby', `${uid}-tab-${S.sel}`);
  }
  // sound
  let ctx = null, master = null, lim = null, rustle = null, soundOn = true, lastSettle = -1e9;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain(); master.gain.value = soundOn ? 1 : 0; master.connect(ctx.destination);
      lim = makeLimiter(ctx, master);
      if (!reduced) { rustle = makeRustle(ctx, lim); rustle.src.start(); }
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  const live = () => ctx && ctx.state === 'running';
  function settleSound(e) {
    const now = performance.now() / 1000; if (now - lastSettle < SOUND.settle.gap) return; lastSettle = now;
    if (live()) playSettle(ctx, lim, ctx.currentTime + 0.003, panOf(e, Lyt.silk.w));
  }
  function setSound(onOff) {
    soundOn = onOff;
    soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.innerHTML = `Sound <b>${soundOn ? 'On' : 'Off'}</b>`;
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(soundOn ? 1 : 0, t + SOUND.off); }
  }
  // focus ring around the focused segment, 3 px outside, radius 20
  let focusK = -1, kbd = false;
  function placeRing() {
    if (focusK < 0) return; const Sk = Lyt.silk;
    Object.assign(ring.style, { left: `${((Sk.x + seg * focusK) * u - 3).toFixed(3)}px`, top: `${(Sk.y * u - 3).toFixed(3)}px`, width: `${(seg * u + 6).toFixed(3)}px`, height: `${(Sk.h * u + 6).toFixed(3)}px`, borderRadius: `${(Sk.r * u + 3).toFixed(3)}px` });
  }
  function stopAuto() { S.demo = null; S.entry = null; }
  let keyTimer = 0, keyRep = 0, keyDir = 0;
  function keyGo(d) { select(S.sel + d, 'key'); tabs[S.sel].focus(); }
  function keyStop() { clearTimeout(keyTimer); clearInterval(keyRep); keyDir = 0; }
  if (!still) {
    on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });
    tabs.forEach((t, k) => {
      on(t, 'click', () => { stopAuto(); select(k, 'click'); });
      on(t, 'pointerenter', () => { S.near = k; });
      on(t, 'pointerleave', () => { if (S.near === k) S.near = -1; });
      on(t, 'focus', () => { focusK = k; placeRing(); if (kbd) host.classList.add('sk-focus'); });
      on(t, 'blur', () => { focusK = -1; host.classList.remove('sk-focus'); });
    });
    on(tablist, 'keydown', e => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault(); if (e.repeat) return; stopAuto(); ensureAudio();
        const d = k === 'ArrowRight' ? 1 : -1; keyStop(); keyDir = d; keyGo(d);
        keyTimer = setTimeout(() => { keyRep = setInterval(() => keyGo(keyDir), KEYS.every); }, KEYS.delay);
      } else if (k === 'Home' || k === 'End') { e.preventDefault(); stopAuto(); ensureAudio(); select(k === 'Home' ? 0 : 3, 'key'); tabs[S.sel].focus(); }
    });
    on(tablist, 'keyup', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') keyStop(); });
    on(window, 'keydown', e => { kbd = true; if (e.key === 'Tab' && focusK >= 0) host.classList.add('sk-focus'); ensureAudio(); });
    on(host, 'pointerdown', () => { kbd = false; host.classList.remove('sk-focus'); ensureAudio(); });
    on(window, 'blur', keyStop);
    if (canFollow && !reduced) {
      on(body, 'pointermove', e => { const r = body.getBoundingClientRect(); S.lxTarget = LIGHT.follow * clamp(((e.clientX - r.left) / u - Lyt.bw / 2) / (Lyt.bw * 300 / 720), -1, 1); });
      on(body, 'pointerleave', () => { S.lxTarget = 0; });
    }
  }
  S.near = -1;
  function stepLive(dt) {
    S.t += dt;
    const a = dt / (MOVE.tauSp + dt);
    for (let i = 0; i < 2; i++) S.sp[i] += a * (Math.abs(edgeVel(i, S.t)) - S.sp[i]);
    if (!reduced) S.phiT += dt;
    // light: spring towards the target
    if (reduced) S.lx = 0;
    else if (S.demo) S.lx = LIGHT.demoAmp * Math.sin(TAU * (S.t - S.demo.t0) / LIGHT.demoPeriod);
    else { S.lxv += (LIGHT.k * (S.lxTarget - S.lx) - LIGHT.c * S.lxv) * dt; S.lx += S.lxv * dt; }
    for (let k = 0; k < 4; k++) near[k] = clamp(near[k] + (S.near === k ? 1 : -1) * dt / 0.12, 0, 1);
  }
  let lastNow = 0;
  function frameLive(now) {
    const el = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    S.acc += el; let n = 0;
    while (S.acc >= REC.dt && n < 48) { stepLive(REC.dt); S.acc -= REC.dt; n++; }
    if (n === 48) S.acc = 0;
    const t = S.t;
    // entry push and the no-mouse guide
    if (S.entry && t >= S.entry.at) { S.entry = null; select(1, 'entry'); if (S.demoPlan) S.demo = { t0: t, next: Math.max(moveEnd(Ed[0]), moveEnd(Ed[1])) + 0.02, dir: 1, guide: true }; }
    if (S.demo && t >= S.demo.next) {
      if (S.demo.guide && S.sel === 1 && S.demo.stage !== 'g') { S.demo.stage = 'g'; select(3, 'demo'); S.demo.next = Math.max(moveEnd(Ed[0]), moveEnd(Ed[1])) + DEMO.hold; S.demo.dir = -1; }
      else { if (S.sel + S.demo.dir < 0 || S.sel + S.demo.dir > 3) S.demo.dir *= -1; select(S.sel + S.demo.dir, 'demo'); S.demo.next = t + DEMO.every; }
    }
    if (!S.shown && (!S.entryText || t >= S.entryText)) { S.shown = true; host.classList.add('sk-shown'); }
    const eL = edgeAt(0, t), eR = edgeAt(1, t);
    const aL = reduced ? 0 : clamp(S.sp[0] / Lyt.spRef, 0, 1), aR = reduced ? 0 : clamp(S.sp[1] / Lyt.spRef, 0, 1);
    const sL = sigmaOf(aL, S.sigma, -1), sR = sigmaOf(aR, S.sigma, 1);
    const [phi1, phi2] = phiOf(S.phiT, eL, eR, seg);
    let mix = 1, oL, oR, dotC;
    if (S.rm) {
      mix = clamp((t - S.rm.t0) / (REDUCED.ms / 1000), 0, 1); oL = S.rm.oL; oR = S.rm.oR;
      dotC = (oL + oR) / 2 + ((eL + eR) / 2 - (oL + oR) / 2) * mix;
      if (mix >= 1) S.rm = null;
    }
    paint({ eL, eR, aL, aR, sL, sR, phi1, phi2, lx: S.lx, mix, oL, oR, dotC });
    // settle note when the lead edge reaches the top of its overshoot
    if (!reduced && !S.settleDone && Ed[S.leadI] && t >= Ed[S.leadI].t0 + Ed[S.leadI].D) {
      S.settleDone = true; if (!S.quiet) settleSound(edgeAt(S.leadI, t));
    }
    if (rustle && live()) {
      const al = S.quiet ? 0 : (S.leadI === 1 ? aR : aL), ct = ctx.currentTime;
      rustle.g.gain.setTargetAtTime(rustleGain(al), ct, 0.012); rustle.bp.frequency.setTargetAtTime(rustleFc(al), ct, 0.012);
      rustle.p.pan.setTargetAtTime(panOf(S.leadI === 1 ? eR : eL, Lyt.silk.w), ct, 0.012);
    }
    frame(frameLive);
  }

  // ---------- boot ----------
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  (async () => {
    try { await document.fonts.load(`500 32px "Inter Var"`); await document.fonts.load(`600 13px "Inter Var"`); await document.fonts.ready; } catch (e) {}
    if (destroyed) return;
    layout();
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => layout()); ro.observe(host); offs.push(() => ro.disconnect()); }
    else on(window, 'resize', layout);
    if (still) {
      host.classList.add('sk-shown', 'sk-still');
      recData(); recStep(0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      stage.classList.add('sk-ready'); if (rec) window.__silkReady = true; resolveReady();
      return;
    }
    const start = reduced ? 1 : 0;
    S.sel = start; syncAria();
    Ed = [makeMove(0, seg * start, 0, seg * start, -1, 1, false, 0, true), makeMove(0, seg * start + seg, 0, seg * start + seg, 1, 1, false, 0, true)];
    S.leadI = 1; S.sigma = 0;
    if (!reduced) { S.entry = { at: ENTRY.push / 1000 }; S.demoPlan = !canFollow; }
    S.entryText = reduced ? 0 : 0.0001;
    paint({ eL: Ed[0].p, eR: Ed[1].p, aL: 0, aR: 0, sL: -1, sR: 1, phi1: phiOf(0, Ed[0].p, Ed[1].p, seg)[0], phi2: 0, lx: 0 });
    frame(now => {
      stage.classList.add('sk-ready');
      lastNow = now; frame(frameLive); resolveReady();
    });
  })();

  const api = {
    fps: REC.fps, frames: REC.frames, durationMs: REC.ms, ready,
    step: n => recStep(n),
    state: n => (n == null ? { sel: S.sel, eL: Ed && edgeAt(0, S.t), eR: Ed && edgeAt(1, S.t), sp: S.sp.slice(), lx: S.lx } : recState(n)),
    events: () => recEvents(),
    renderAudio: o => renderLoopAudio(o),
    destroy() {
      if (destroyed) return; destroyed = true;
      cancelAnimationFrame(raf); keyStop();
      if (ctx) { try { rustle && rustle.src.stop(); } catch (e) {} ctx.close().catch(() => {}); ctx = null; }
      offs.splice(0).forEach(fn => fn());
      if (gl) gl.release();
      host.remove();
      if (rec) window.__silkReady = false;
    },
  };
  return api;
}
