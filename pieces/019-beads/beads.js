// Beads — a stepper whose count is indigo-glazed porcelain beads on a steel rail.
// + sends a bead out from behind its button; it flies left, meets the stack, and the impulse runs bead by bead to the
// far end, where the end bead lifts off the rail for a moment. − takes the leftmost bead in behind its button and the
// rest close up, one tick each. Each meeting rings a porcelain note on a C-major pentatonic scale: more beads, higher.
// Motion is written as closed-form functions of time on a fixed 1/240 s clock, so it is the same every time.
// Every tuning value lives in the constants below (Lumen 019 Beads).

// ---------- constants ----------
export const AMBER = '#FFB547';
export const BODY = { face: '#DCD8CE', text: '#1F1F22', mute: '#8B877E', dotIdle: '#B5B0A4', dotOn: '#3A3A3E', dotMs: 160 };
export const GLAZE = {
  stops: [[0x5A, 0x72, 0xC8], [0x33, 0x48, 0x9F], [0x22, 0x32, 0x7F], [0x17, 0x21, 0x63]], at: [0, 0.35, 0.75, 1], center: [-0.30, -0.38], reach: 1.32,
  win: { cx: -0.36, cy: -0.45, w: 0.62, h: 0.30, soft: 0.12, color: [244, 246, 255], a: 0.34, halo: 0.10, drift: 2.5, period: 7.5 },
  peel: { cell: 0.9, amp: 0.025, seed: 0x018 },          // static orange-peel grain, lit side only
  pool: { from: 0.4, to: 0.75, k: 0.88 },               // glaze pooling: lower 30% × 0.88
  edge: { w: 1.6, color: [143, 160, 218], a: 0.35 },    // thin glaze on the lit rim
  ground: { w: 0.12, color: [210, 205, 190], a: 0.35 }, // panel light on the lower-right inner rim
  biscuit: [233, 227, 214], contact: { h: 3.5, w: 1.4 }, bore: 1,
  shadow: { rx: 22, ry: 6, blur: 6, color: [59, 52, 38], a: 0.30 }, ao: { w: 2, a: 0.25 },
};
export const RAIL = { d: 6, top: '#F2F3F5', mid: '#A9ACB2', low: '#5E6168', shadow: { dy: 5, blur: 4, a: 0.22 } };
export const LAYOUT = {
  land: { bw: 720, bh: 432, br: 28, pad: 28, R: 24, pitch: 48, x1: 148, y: 208, railL: 124, railR: 596, minus: [96, 208], plus: [624, 208], disc: 56, start: 620, hop: 1, dotDy: 16, dotD: 8, dotCss: false },
  port: { bw: 360, bh: 440, br: 24, pad: 24, R: 14, pitch: 28, x1: 76, y: 204, railL: 62, railR: 298, minus: [40, 204], plus: [320, 204], disc: 44, start: 320, hop: 0.6, dotDy: 9, dotD: 8, dotCss: true },
};
export const COUNT = { min: 0, max: 8, start: 4 };
// motion, in landscape units (u) and seconds; portrait keeps the times and scales distances by its pitch
export const MOTION = {
  dt: 1 / 240, delay: 0.02, acc: 32500, v: 1300, accT: 0.04, chain: 0.014,
  recoil: { a: 1.4, tau: 0.06, hz: 20 }, squeeze: { a: 1.6, k: 0.85, tau: 0.05, hz: 20 },
  hop: { v0: 245, g: 3000, v1: 122.5 },
  arc: { dur: 0.2, lift: 26, scale: 0.9, ease: [0.3, 0, 0.2, 1] },
  back: { dur: 0.18, stagger: 0.03, ease: [0.3, 0, 0.15, 1] },
  press: { down: 60, up: 140 }, gulp: 120, shake: { n: 2, a: 4, ms: 240 },
  repeat: { first: 420, every: 260 }, idle: 0.24, entry: { fade: 160, at: 0.24 }, reduced: 0.2,
};
// sound: modal porcelain note + click, peaks normalised to −24 dBFS
export const SOUND = {
  notes: [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51],
  partials: [[1, 1, 0.060], [2.76, 0.45, 0.028], [5.40, 0.20, 0.014]],   // [ratio, gain, time constant s]
  gain: 0.0415, click: { hz: 4000, q: 1, ms: 2, peak: 0.0158, seed: 0x018 },
  land: [0.0194, 0.0097], tock: { hz: 140, tau: 0.03, peak: 0.0126 }, tick: [0.021, 0.0149], limit: { hz: 180, tau: 0.04, peak: 0.0126 },
  gapMin: 0.012, drive: 1.2,
};
// the 7.5 s demonstration (press times in s; the first entry wraps from the previous pass)
export const DEMO = { len: 7.5, list: [[0.85, 1], [1.65, 1], [2.35, 1], [3.25, -1], [3.90, -1], [4.55, -1], [5.20, -1], [5.95, 1], [6.45, -1], [7.125, 1]] };

// ---------- math ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const append = (arr, x) => { arr[arr.length] = x; return x; };
export const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };
export function bezier(x1, y1, x2, y2) {
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t; if (bx < x) lo = t; else hi = t; }
    t = (lo + hi) / 2;
    return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  };
}
const EASE_ARC = bezier(...MOTION.arc.ease), EASE_BACK = bezier(...MOTION.back.ease);
const P0 = LAYOUT.land.pitch;
const ACC_S = MOTION.acc / P0, V_S = MOTION.v / P0, ACC_D = 0.5 * ACC_S * MOTION.accT * MOTION.accT;   // in slots
const HOP_T1 = 2 * MOTION.hop.v0 / MOTION.hop.g, HOP_T2 = 2 * MOTION.hop.v1 / MOTION.hop.g;
const startSlot = L => (L.start - L.x1) / L.pitch, minusSlot = L => (L.minus[0] - L.x1) / L.pitch;
export const flightTime = (L, n) => MOTION.accT + (startSlot(L) - n - ACC_D) / V_S;
function xorshift(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------- the timeline (pure) ----------
// bead: { id, s0, segs: [{kind, t0, dur, from, to}], jig: [{t0, a, tau, hz}], hops: [t0], out, fade }
export function createWorld(n0 = COUNT.start) {
  const W = { t: 0, beads: [], id: 0, busy: 0, end: 0, events: [], reduced: false };
  for (let i = 0; i < n0; i++) append(W.beads, { id: W.id++, s0: i, segs: [], jig: [], hops: [], out: 0, fade: null });
  return W;
}
const liveBeads = W => W.beads.filter(b => !b.out);
export const countOf = W => liveBeads(W).length;
function segAt(seg, t, L) {
  const e = clamp((t - seg.t0) / seg.dur, 0, 1);
  if (seg.kind === 'fly') {
    const from = startSlot(L), tau = t - seg.t0;
    const d = tau < MOTION.accT ? 0.5 * ACC_S * tau * tau : ACC_D + V_S * (tau - MOTION.accT);
    return { s: Math.max(seg.to, from - d), y: 0, k: 1 };
  }
  if (seg.kind === 'back') return { s: seg.from + (seg.to - seg.from) * EASE_BACK(e), y: 0, k: 1 };
  const q = EASE_ARC(e), to = minusSlot(L);
  return { s: seg.from + (to - seg.from) * q, y: MOTION.arc.lift * Math.sin(Math.PI * q), k: 1 + (MOTION.arc.scale - 1) * q };
}
// a bead's state at time t: slot position s, lift y (u), scale k, alpha a
export function beadAt(b, t, L) {
  let st = { s: b.s0, y: 0, k: 1 };
  if (b.segs.length && b.segs[0].kind === 'fly') st.s = startSlot(L);
  for (const g of b.segs) { if (t < g.t0) break; st = segAt(g, t, L); }
  let dx = 0;
  for (const j of b.jig) { const u = t - j.t0; if (u >= 0 && u < j.tau * 7) dx += j.a * Math.exp(-u / j.tau) * Math.sin(2 * Math.PI * j.hz * u); }
  let y = st.y;
  for (const h0 of b.hops) {
    const u = t - h0;
    if (u >= 0 && u < HOP_T1) y += MOTION.hop.v0 * u - 0.5 * MOTION.hop.g * u * u;
    else if (u >= HOP_T1 && u < HOP_T1 + HOP_T2) { const w = u - HOP_T1; y += MOTION.hop.v1 * w - 0.5 * MOTION.hop.g * w * w; }
  }
  let a = 1;
  if (b.fade) a = clamp((t - b.fade.t0) / b.fade.dur, 0, 1) * (b.fade.to - b.fade.from) + b.fade.from;
  const gone = b.out && t >= b.out;
  return { s: st.s + dx / P0, y: y * L.hop, k: st.k, a: gone ? 0 : a, lift: y };
}
// + at time tp; returns the sound events
export function addAt(W, tp, L) {
  const live = liveBeads(W), n = live.length; if (n >= COUNT.max) return null;
  const b = append(W.beads, { id: W.id++, s0: n, segs: [], jig: [], hops: [], out: 0, fade: null });
  const ev = [];
  if (W.reduced) {
    b.fade = { t0: tp, dur: MOTION.reduced, from: 0, to: 1 };
    append(ev, { t: tp, type: 'impact', note: n, s: n });
    W.busy = tp + MOTION.reduced; W.end = Math.max(W.end, W.busy);
    return ev;
  }
  const t0 = tp + MOTION.delay, ti = t0 + flightTime(L, n);
  append(b.segs, { kind: 'fly', t0, dur: ti - t0, to: n });
  append(ev, { t: t0, type: 'press' });
  append(ev, { t: ti, type: 'impact', note: n, s: n });
  append(b.jig, { t0: ti, a: MOTION.recoil.a, tau: MOTION.recoil.tau, hz: MOTION.recoil.hz });
  live.forEach((q, i) => { const d = n - i; append(q.jig, { t0: ti + MOTION.chain * d, a: -MOTION.squeeze.a * MOTION.squeeze.k ** d, tau: MOTION.squeeze.tau, hz: MOTION.squeeze.hz }); });
  const end = n ? live[0] : b, th = ti + MOTION.chain * n;
  append(end.hops, th);
  append(ev, { t: th + HOP_T1, type: 'land', level: 0, s: 0 });
  append(ev, { t: th + HOP_T1 + HOP_T2, type: 'land', level: 1, s: 0 });
  W.busy = ti; W.end = Math.max(W.end, th + HOP_T1 + HOP_T2, ti + 0.3);
  return ev;
}
// − at time tp
export function removeAt(W, tp, L) {
  const live = liveBeads(W), n = live.length; if (!n) return null;
  const ev = [];
  if (W.reduced) {
    const b = live[n - 1]; b.fade = { t0: tp, dur: MOTION.reduced, from: 1, to: 0 }; b.out = tp + MOTION.reduced;
    append(ev, { t: tp, type: 'impact', note: Math.max(0, n - 2), s: n - 1 });
    W.busy = tp + MOTION.reduced; W.end = Math.max(W.end, W.busy);
    return ev;
  }
  const b = live[0], t0 = tp + MOTION.delay;
  append(b.segs, { kind: 'arc', t0, dur: MOTION.arc.dur, from: 0 }); b.out = t0 + MOTION.arc.dur;
  append(ev, { t: b.out, type: 'arrive', gulp: true });
  let last = b.out;
  for (let k = 1; k < n; k++) {
    const q = live[k], s0 = t0 + MOTION.back.stagger * (k - 1);
    append(q.segs, { kind: 'back', t0: s0, dur: MOTION.back.dur, from: k, to: k - 1 });
    append(ev, { t: s0 + MOTION.back.dur, type: 'tick', note: k - 1, level: k === 1 ? 0 : 1, s: k - 1 });
    last = Math.max(last, s0 + MOTION.back.dur);
  }
  W.busy = last; W.end = Math.max(W.end, last);
  return ev;
}
// drop beads that have left, and fold finished motion into each bead's resting slot
export function tidy(W) {
  if (W.t < W.end + 0.5) return;
  W.beads = W.beads.filter(b => !(b.out && W.t > b.out));
  W.beads.forEach((b, i) => { b.s0 = i; b.segs.length = 0; b.jig.length = 0; b.hops.length = 0; b.fade = null; });
}
export const moving = W => W.t < W.end;

// ---------- sound ----------
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ctx = new AC(), master = ctx.createGain(), shape = ctx.createWaveShaper();
  const N = 2048, curve = new Float32Array(N), d = SOUND.drive;
  for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1; curve[i] = Math.tanh(d * x) / Math.tanh(d); }
  shape.curve = curve; master.connect(shape); shape.connect(ctx.destination);
  const nb = Math.round(ctx.sampleRate * 0.004), noise = ctx.createBuffer(1, nb, ctx.sampleRate), nd = noise.getChannelData(0), rnd = xorshift(SOUND.click.seed);
  for (let i = 0; i < nb; i++) nd[i] = rnd() * 2 - 1;
  let last = 0;
  const out = pan => { const g = ctx.createGain(); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master); return g; };
  const when = dt => { const t = Math.max(ctx.currentTime + 0.01 + Math.max(0, dt), last + SOUND.gapMin); last = t; return t; };
  function sine(o, f, peak, tau, t0) {
    const s = ctx.createOscillator(), e = ctx.createGain(); s.frequency.value = f;
    e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(peak, t0 + 0.001); e.gain.setTargetAtTime(0, t0 + 0.001, tau);
    s.connect(e); e.connect(o); s.start(t0); s.stop(t0 + tau * 9 + 0.01);
  }
  function click(o, peak, ms, t0) {
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), e = ctx.createGain();
    s.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = SOUND.click.hz; bp.Q.value = SOUND.click.q;
    e.gain.setValueAtTime(peak, t0); e.gain.linearRampToValueAtTime(0, t0 + ms / 1000);
    s.connect(bp); bp.connect(e); e.connect(o); s.start(t0); s.stop(t0 + 0.005);
  }
  return {
    ctx, master,
    note(dt, note, scale, pan) {
      const t0 = when(dt), o = out(pan), f = SOUND.notes[clamp(note, 0, SOUND.notes.length - 1)];
      for (const [r, g, tau] of SOUND.partials) sine(o, f * r, SOUND.gain * g * scale, tau, t0);
      click(o, SOUND.click.peak * scale, SOUND.click.ms, t0);
    },
    tock(dt, pan) { const t0 = when(dt), o = out(pan); sine(o, SOUND.tock.hz, SOUND.tock.peak, SOUND.tock.tau, t0); click(o, SOUND.tock.peak, 3, t0); },
    dull(pan) { const t0 = when(0), o = out(pan); sine(o, SOUND.limit.hz, SOUND.limit.peak, SOUND.limit.tau, t0); },
  };
}

// ---------- bead tiles (drawn once per size, pixel by pixel) ----------
function beadTile(Rpx, uPx) {
  const pad = 2, size = Math.ceil(2 * Rpx) + 2 * pad, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), im = g.createImageData(size, size), D = im.data, o = size / 2;
  const cell = Math.max(1, GLAZE.peel.cell * uPx), rnd = xorshift(GLAZE.peel.seed), gw = Math.ceil(size / cell) + 2, grid = new Float32Array(gw * gw);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() * 2 - 1;
  const vnoise = (x, y) => { const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy), tx = sstep(0, 1, fx - ix), ty = sstep(0, 1, fy - iy);
    const a = grid[iy * gw + ix], b = grid[iy * gw + ix + 1], c2 = grid[(iy + 1) * gw + ix], d = grid[(iy + 1) * gw + ix + 1];
    return (a + (b - a) * tx) * (1 - ty) + (c2 + (d - c2) * tx) * ty; };
  const [gcx, gcy] = GLAZE.center, S = GLAZE.stops, A = GLAZE.at;
  const edgeW = GLAZE.edge.w * uPx, gW = GLAZE.ground.w * Rpx;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = px + 0.5 - o, y = py + 0.5 - o, r = Math.hypot(x, y), cov = clamp(Rpx - r + 0.5, 0, 1); if (cov <= 0) continue;
    const nx = x / Rpx, ny = y / Rpx;
    // glaze ramp from the lit pole
    const q = clamp(Math.hypot(nx - gcx, ny - gcy) / GLAZE.reach, 0, 1);
    let k = 0; while (k < A.length - 2 && q > A[k + 1]) k++;
    const f = (q - A[k]) / (A[k + 1] - A[k]);
    let col = [0, 1, 2].map(i => S[k][i] + (S[k + 1][i] - S[k][i]) * f);
    // pooling in the lower part
    const pool = 1 - (1 - GLAZE.pool.k) * sstep(GLAZE.pool.from, GLAZE.pool.to, ny);
    col = col.map(v => v * pool);
    // orange peel on the lit side
    const lit = clamp(1 - Math.hypot(nx - gcx, ny - gcy) / 1.1, 0, 1);
    const pn = 1 + GLAZE.peel.amp * vnoise(px, py) * lit;
    col = col.map(v => v * pn);
    // thin glaze on the lit rim
    const rimIn = Rpx - r, side = clamp(-(nx + ny) / 1.2, 0, 1);
    if (rimIn < edgeW && side > 0) { const a = GLAZE.edge.a * (1 - rimIn / edgeW) * side; col = col.map((v, i) => v + (GLAZE.edge.color[i] - v) * a); }
    // panel light on the lower-right inner rim
    const gs = clamp(((nx + ny) / Math.SQRT2 - 0.55) / 0.35, 0, 1);
    if (rimIn < gW && gs > 0) { const a = GLAZE.ground.a * (1 - rimIn / gW) * gs; col = col.map((v, i) => v + (GLAZE.ground.color[i] - v) * a); }
    // unglazed bore rims where the rail enters (1 u wide around a 3 u hole)
    const bx = Rpx - Math.abs(x), hy = Math.abs(y), hole = (RAIL.d / 2) * uPx, ring = GLAZE.bore * uPx;
    if (bx < 1.6 * uPx && hy < hole + ring) { const a = clamp(1 - bx / (1.6 * uPx), 0, 1); const tint = hy < hole ? [70, 66, 60] : GLAZE.biscuit; col = col.map((v, i) => v + (tint[i] - v) * a * 0.85); }
    const p = (py * size + px) * 4;
    D[p] = col[0]; D[p + 1] = col[1]; D[p + 2] = col[2]; D[p + 3] = 255 * cov;
  }
  g.putImageData(im, 0, 0);
  return c;
}
// the window-light reflection: a soft rounded rectangle and a faint halo, in bead-centred pixels
function windowTile(Rpx) {
  const W_ = GLAZE.win, size = Math.ceil(2 * Rpx) + 4, c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), im = g.createImageData(size, size), D = im.data, o = size / 2;
  const cx = W_.cx * Rpx, cy = W_.cy * Rpx, hw = W_.w * Rpx / 2, hh = W_.h * Rpx / 2, rr = hh, soft = W_.soft * Rpx;   // capsule ends: no corners
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = px + 0.5 - o, y = py + 0.5 - o;
    const rim = 1 - sstep(Rpx - 4, Rpx - 1, Math.hypot(x, y)); if (rim <= 0) continue;   // fades out before the bead edge
    const qx = Math.abs(x - cx) - (hw - rr), qy = Math.abs(y - cy) - (hh - rr);
    const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    // the edge falls off over ±soft around the outline, and the light is a little stronger towards its top
    const core = W_.a * (1 - sstep(-soft, soft, sd)) * (0.85 + 0.15 * clamp(0.5 - (y - cy) / (2 * hh), 0, 1));
    const halo = W_.halo * Math.exp(-(((x - cx) / (hw * 1.9)) ** 2 + ((y - cy) / (hh * 2.6)) ** 2));
    const a = (1 - (1 - core) * (1 - halo)) * rim; if (a < 0.002) continue;
    const p = (py * size + px) * 4; D[p] = W_.color[0]; D[p + 1] = W_.color[1]; D[p + 2] = W_.color[2]; D[p + 3] = 255 * a;
  }
  g.putImageData(im, 0, 0);
  return c;
}
function shadowTile(sx, sy, blurPx) {
  const pad = Math.ceil(blurPx * 2.5), w = Math.ceil(2 * sx) + 2 * pad, h = Math.ceil(2 * sy) + 2 * pad, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), [r, gg, b] = GLAZE.shadow.color;
  g.shadowColor = 'rgba(' + r + ',' + gg + ',' + b + ',' + GLAZE.shadow.a + ')'; g.shadowBlur = blurPx * 2; g.shadowOffsetX = 10000;
  g.beginPath(); g.ellipse(w / 2 - 10000, h / 2, sx, sy, 0, 0, 7); g.fillStyle = '#000'; g.fill();
  return c;
}

// ---------- static ±1 blue-noise dither (64×64 void-and-cluster tile, the same every frame) ----------
let BN = null;
export function blueNoise64() {
  if (BN) return BN;
  const n = 64, N = n * n, ker = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = Math.min(x, n - x), dy = Math.min(y, n - y); ker[y * n + x] = Math.exp(-(dx * dx + dy * dy) / 4.5); }
  const on = new Uint8Array(N), E = new Float32Array(N), rank = new Int32Array(N);
  const put = (p, sg) => { const px = p % n, py = (p / n) | 0; on[p] = sg > 0 ? 1 : 0;
    for (let y = 0; y < n; y++) { const ry = ((y - py + n) % n) * n, row = y * n; for (let x = 0; x < n; x++) E[row + x] += sg * ker[ry + (x - px + n) % n]; } };
  const pick = (want, best) => { let b = -1, bv = best ? -Infinity : Infinity; for (let p = 0; p < N; p++) if (on[p] === want && (best ? E[p] > bv : E[p] < bv)) { bv = E[p]; b = p; } return b; };
  const rnd = xorshift(0x018b1e);
  let ones = 0; while (ones < N / 10) { const p = (rnd() * N) | 0; if (!on[p]) { put(p, 1); ones++; } }
  for (;;) { const c = pick(1, true); put(c, -1); const v = pick(0, false); if (v === c) { put(c, 1); break; } put(v, 1); }
  const start = on.slice(), E0 = E.slice();
  for (let r = ones - 1; r >= 0; r--) { const c = pick(1, true); put(c, -1); rank[c] = r; }
  on.set(start); E.set(E0);
  for (let r = ones; r < N; r++) { const v = pick(0, false); put(v, 1); rank[v] = r; }
  BN = new Float32Array(N); for (let p = 0; p < N; p++) BN[p] = (rank[p] + 0.5) / N;
  return BN;
}
// adds −1 / 0 / +1 per pixel from the tile, keyed to device pixels
function ditherImage(im) {
  const bn = blueNoise64(), D = im.data, w = im.width;
  for (let i = 0, p = 0; i < D.length; i += 4, p++) {
    if (!D[i + 3]) continue;
    const x = p % w, y = (p / w) | 0, d = Math.floor(bn[(y & 63) * 64 + (x & 63)] * 3) - 1;
    D[i] = clamp(D[i] + d, 0, 255); D[i + 1] = clamp(D[i + 1] + d, 0, 255); D[i + 2] = clamp(D[i + 2] + d, 0, 255);
  }
  return im;
}
// the page: #0B0B0C with the dither, as a repeating 64×64 tile
function pageTile() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#0B0B0C'; g.fillRect(0, 0, 64, 64); g.putImageData(ditherImage(g.getImageData(0, 0, 64, 64)), 0, 0);
  return c.toDataURL();
}
// CSS linear-gradient(angle) end points for a w × h box
function cssLine(deg, w, h) {
  const a = deg * Math.PI / 180, sx = Math.sin(a), sy = -Math.cos(a), len = Math.abs(w * sx) + Math.abs(h * sy);
  return [w / 2 - sx * len / 2, h / 2 - sy * len / 2, w / 2 + sx * len / 2, h / 2 + sy * len / 2];
}
// the porcelain-white body: base, lower-right shade, raking light, narrow band, inner edge lines, then the dither
function paintBody(cv, wpx, hpx, rpx, dpr) {
  cv.width = Math.round(wpx); cv.height = Math.round(hpx);
  const g = cv.getContext('2d', { willReadFrequently: true }), w = cv.width, h = cv.height;
  g.clearRect(0, 0, w, h);
  g.save(); g.beginPath(); g.roundRect(0, 0, w, h, rpx); g.clip();
  g.fillStyle = BODY.face; g.fillRect(0, 0, w, h);
  const sh = g.createRadialGradient(w, h, 0, w, h, 1.2 * w);
  sh.addColorStop(0, 'rgba(80,70,50,0.10)'); sh.addColorStop(0.6, 'rgba(80,70,50,0)');
  g.save(); g.translate(w, h); g.scale(1, h / w); g.translate(-w, -h);
  g.fillStyle = sh; g.fillRect(-2 * w, -10 * w, 5 * w, 20 * w); g.restore();
  const l1 = g.createLinearGradient(...cssLine(135, w, h)); l1.addColorStop(0, 'rgba(255,255,255,0.35)'); l1.addColorStop(0.42, 'rgba(255,255,255,0)');
  g.fillStyle = l1; g.fillRect(0, 0, w, h);
  const l2 = g.createLinearGradient(...cssLine(115, w, h)); l2.addColorStop(0.2, 'rgba(255,255,255,0)'); l2.addColorStop(0.34, 'rgba(255,255,255,0.18)'); l2.addColorStop(0.48, 'rgba(255,255,255,0)');
  g.fillStyle = l2; g.fillRect(0, 0, w, h);
  // 1 px inner edge lines along the rounded outline (filled ring sections, even-odd)
  const ring = (dy, col) => { g.beginPath(); g.roundRect(0, 0, w, h, rpx); g.roundRect(0, dy, w, h, rpx); g.fillStyle = col; g.fill('evenodd'); };
  g.save(); g.beginPath(); g.rect(0, 0, w, h / 2); g.clip(); ring(dpr, 'rgba(255,255,255,0.8)'); g.restore();
  g.save(); g.beginPath(); g.rect(0, h / 2, w, h / 2); g.clip(); ring(-dpr, 'rgba(60,50,35,0.25)'); g.restore();
  g.restore();
  g.putImageData(ditherImage(g.getImageData(0, 0, w, h)), 0, 0);
}

// ---------- page ----------
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.bd-root { position: relative; overflow: hidden; background: #0B0B0C; color: #1F1F22; font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; }
.bd-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; visibility: hidden; }
.bd-ready .bd-stage { visibility: visible; }
.bd-body { position: relative; width: calc(var(--bw) * var(--u)); height: calc(var(--bh) * var(--u)); border-radius: calc(var(--br) * var(--u));
  box-shadow: 0 2px 6px rgba(0,0,0,0.55), 0 30px 60px -30px rgba(0,0,0,0.8);
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; outline: none; opacity: 0; transition: opacity 160ms linear; }
.bd-ready .bd-body { opacity: 1; }
.bd-still .bd-body { transition: none; }
.bd-body:focus-visible { box-shadow: 0 0 0 3px #0B0B0C, 0 0 0 5px rgba(31,31,34,0.6); }
.bd-face { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; border-radius: inherit; pointer-events: none; }
.bd-root { background-image: var(--bd-page); background-size: calc(64px / var(--dpr, 1)) calc(64px / var(--dpr, 1)); }
.bd-grain { position: absolute; inset: 0; border-radius: inherit; background-image: var(--bd-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; }
.bd-canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; pointer-events: none; }
.bd-lbl { position: absolute; line-height: 1; white-space: nowrap; pointer-events: none; }
.bd-brand { font-size: 13px; font-weight: 600; letter-spacing: 0.12em; color: ${BODY.mute}; }
.bd-name { font-size: clamp(22px, calc(32px * var(--u)), 32px); font-weight: 500; letter-spacing: -0.03em; color: ${BODY.text}; }
.bd-no { font-size: 13px; font-variant-numeric: tabular-nums; color: ${BODY.mute}; }
.bd-status { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: ${BODY.dotIdle}; transition: background-color ${BODY.dotMs}ms linear; pointer-events: none; }
.bd-status.on { background: ${BODY.dotOn}; }
.bd-btn { position: absolute; border-radius: 50%; border: 0; padding: 0; margin: 0; background: linear-gradient(135deg, #FFFFFF, #E6E2D8);
  box-shadow: inset 0 0 0 1px rgba(60,50,35,0.12), 0 calc(6px * var(--u)) calc(10px * var(--u)) rgba(40,32,20,0.22);
  -webkit-tap-highlight-color: transparent; outline: none; z-index: 2;
  transition: transform 140ms cubic-bezier(0.3,0,0.2,1), box-shadow 140ms cubic-bezier(0.3,0,0.2,1), opacity 150ms linear; }
.bd-btn.down { transform: scale(0.94); transition: transform 60ms cubic-bezier(0.2,0,0,1), box-shadow 60ms cubic-bezier(0.2,0,0,1);
  box-shadow: inset 0 0 0 1px rgba(60,50,35,0.12), 0 calc(3px * var(--u)) calc(6px * var(--u)) rgba(40,32,20,0.22); }
.bd-btn:focus-visible { box-shadow: inset 0 0 0 1px rgba(60,50,35,0.12), 0 0 0 2px rgba(31,31,34,0.6); }
.bd-btn[aria-disabled="true"] { opacity: 0.4; }
.bd-btn i { position: absolute; left: 50%; top: 50%; width: calc(18px * var(--gu)); height: calc(2px * var(--gu)); margin: calc(-1px * var(--gu)) 0 0 calc(-9px * var(--gu)); background: #26262A; border-radius: 1px; }
.bd-btn i + i { transform: rotate(90deg); }
.bd-hint { margin: 24px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; }
.bd-og .bd-hint, .bd-still .bd-hint { visibility: hidden; }
.bd-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .bd-body, .bd-btn, .bd-status { transition: none; } }
`;
const TEMPLATE = `
<div class="bd-stage">
  <div class="bd-body" role="spinbutton" tabindex="0" aria-label="Beads" aria-valuemin="0" aria-valuemax="8" aria-valuenow="4">
    <canvas class="bd-face" aria-hidden="true"></canvas>
    <div class="bd-grain"></div>
    <canvas class="bd-canvas" aria-hidden="true"></canvas>
    <span class="bd-lbl bd-brand">LUMEN</span>
    <span class="bd-lbl bd-name">Beads</span>
    <i class="bd-status" aria-hidden="true"></i>
    <span class="bd-lbl bd-no">Nº 019</span>
    <button class="bd-btn bd-minus" type="button" aria-label="Remove a bead"><i></i></button>
    <button class="bd-btn bd-plus" type="button" aria-label="Add a bead"><i></i><i></i></button>
    <span class="bd-sr" aria-live="polite"></span>
  </div>
  <p class="bd-hint">Press + to add a bead</p>
</div>`;
function injectStyle() {
  if (document.getElementById('bd-style')) return;
  const el = document.createElement('style'); el.id = 'bd-style'; el.textContent = STYLE; document.head.appendChild(el);
}
function grainTile() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128), rnd = xorshift(0x9e37);
  for (let i = 0; i < 128 * 128; i++) { const on = rnd() > 0.5; im.data[i * 4] = 60; im.data[i * 4 + 1] = 50; im.data[i * 4 + 2] = 35; im.data[i * 4 + 3] = on ? 255 : 0; }
  g.putImageData(im, 0, 0); return c.toDataURL();
}

export function mountBeads(root, opts = {}) {
  injectStyle();
  const still = !!opts.still, wantDemo = !!opts.demo;
  const host = document.createElement('div'); host.className = 'bd-root' + (still ? ' bd-still' : ''); host.style.cssText = 'position:absolute;inset:0;';
  host.innerHTML = TEMPLATE;
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  host.style.setProperty('--bd-grain', 'url(' + grainTile() + ')');
  host.style.setProperty('--bd-page', 'url(' + pageTile() + ')');
  const $ = s => host.querySelector(s);
  const body = $('.bd-body'), face = $('.bd-face'), canvas = $('.bd-canvas'), g = canvas.getContext('2d'), plus = $('.bd-plus'), minus = $('.bd-minus');
  const nameEl = $('.bd-name'), brand = $('.bd-brand'), noEl = $('.bd-no'), status = $('.bd-status'), live = $('.bd-sr'), hint = $('.bd-hint');
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches, canHover = matchMedia('(hover: hover)').matches;
  if (!fine) hint.textContent = 'Tap + to add a bead';
  const soundBtn = opts.soundEl || null; let soundOn = true;
  const offs = [], on = (el, t, fn, o) => { el.addEventListener(t, fn, o); append(offs, () => el.removeEventListener(t, fn, o)); };
  let raf = 0, destroyed = false, lastNow = 0, acc = 0, clock0 = 0;
  const W = createWorld(); W.reduced = reduced;
  let L = LAYOUT.land, u = 1, dpr = 1, tiles = null;
  const queue = [];      // requested actions: { dir, at }
  let demo = null;       // { base, i }

  // ----- layout -----
  function layout() {
    const vw = host.clientWidth, vh = host.clientHeight;
    const portrait = vw < 600 && vh > vw;
    L = portrait ? LAYOUT.port : LAYOUT.land;
    u = portrait ? Math.min((vw - 30) / L.bw, (vh * 0.8) / L.bh) : Math.min((vw * 0.9) / L.bw, (vh * 0.8) / L.bh);
    if (!still) u = Math.min(u, 1.5);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    host.style.setProperty('--u', u.toFixed(4)); host.style.setProperty('--gu', (u * L.disc / 56).toFixed(4));
    host.style.setProperty('--bw', L.bw + 'px'); host.style.setProperty('--bh', L.bh + 'px'); host.style.setProperty('--br', L.br + 'px');
    canvas.width = Math.round(L.bw * u * dpr); canvas.height = Math.round(L.bh * u * dpr);
    host.style.setProperty('--dpr', String(dpr));
    paintBody(face, L.bw * u * dpr, L.bh * u * dpr, L.br * u * dpr, dpr);
    const P = v => (v * u).toFixed(2) + 'px';
    brand.style.left = P(L.pad); brand.style.top = P(L.pad);
    const nameSize = parseFloat(getComputedStyle(nameEl).fontSize);
    nameEl.style.left = P(L.pad); nameEl.style.top = (L.bh * u - L.pad * u - nameSize * 0.863).toFixed(2) + 'px';
    noEl.style.right = P(L.pad); noEl.style.top = (L.bh * u - L.pad * u - 13 * 0.863).toFixed(2) + 'px';
    const nw = nameEl.getBoundingClientRect().width;
    status.style.left = (L.pad * u + nw + 14).toFixed(2) + 'px'; status.style.top = (L.bh * u - L.pad * u - 11).toFixed(2) + 'px';
    for (const [el, c] of [[minus, L.minus], [plus, L.plus]]) {
      el.style.width = el.style.height = P(L.disc); el.style.left = P(c[0] - L.disc / 2); el.style.top = P(c[1] - L.disc / 2);
    }
    const Rpx = L.R * u * dpr, uPx = u * dpr * (L.R / 24);
    tiles = { R: Rpx, bead: beadTile(Rpx, uPx), win: windowTile(Rpx), shadow: shadowTile(GLAZE.shadow.rx * uPx, GLAZE.shadow.ry * uPx, GLAZE.shadow.blur * uPx) };
    draw();
  }

  // ----- drawing -----
  const xOf = s => L.x1 + s * L.pitch;
  function draw() {
    if (!tiles) return;
    const s = u * dpr, t = W.t, k = L.R / 24, R = L.R;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    const states = W.beads.map(b => ({ b, ...beadAt(b, t, L) })).filter(q => q.a > 0);
    // ground shadows
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const q of states) {
      const h = clamp(q.lift / 10, 0, 1), sw = 1 - 0.3 * h, x = xOf(q.s) * s, y = (L.y + R * 0.92) * s;
      g.globalAlpha = q.a * (1 - 0.5 * h) * (q.k < 1 ? q.k : 1);
      const tw = tiles.shadow.width * sw, th = tiles.shadow.height;
      g.drawImage(tiles.shadow, x - tw / 2, y - th / 2, tw, th);
    }
    g.globalAlpha = 1;
    // rail and its shadow
    g.setTransform(s, 0, 0, s, 0, 0);
    const r0 = L.y - RAIL.d * k / 2, rd = RAIL.d * k;
    g.save(); g.shadowColor = 'rgba(40,32,20,' + RAIL.shadow.a + ')'; g.shadowBlur = RAIL.shadow.blur * k * s * 2; g.shadowOffsetY = RAIL.shadow.dy * k * s;
    const rg = g.createLinearGradient(0, r0, 0, r0 + rd); rg.addColorStop(0, RAIL.top); rg.addColorStop(0.5, RAIL.mid); rg.addColorStop(1, RAIL.low);
    g.fillStyle = rg; g.beginPath(); g.roundRect(L.railL, r0, L.railR - L.railL, rd, rd / 2); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(L.railL + rd / 2, r0 + 0.4 * k, L.railR - L.railL - rd, 1 * k);
    const tail = (() => { const lv = states.filter(q => !q.b.out); return lv.length ? lv[lv.length - 1] : null; })();
    // beads
    g.setTransform(1, 0, 0, 1, 0, 0);
    const drift = still ? 0 : GLAZE.win.drift * k * Math.sin(2 * Math.PI * (performance.now() / 1000) / GLAZE.win.period);
    for (const q of states) {
      const cx = xOf(q.s) * s, cy = (L.y - q.y) * s, size = tiles.bead.width * q.k;
      g.globalAlpha = q.a;
      g.drawImage(tiles.bead, cx - size / 2, cy - size / 2, size, size);
      if (tail && q === tail) dotOn(cx, cy, q.k);
      const ws = tiles.win.width * q.k;
      g.drawImage(tiles.win, cx - ws / 2 + drift * s, cy - ws / 2, ws, ws);
    }
    g.globalAlpha = 1;
    // contact patches: unglazed biscuit with a little occlusion
    const lv = states.filter(q => !q.b.out && q.y < 0.3 && q.k === 1).sort((a, b) => a.s - b.s);
    for (let i = 0; i + 1 < lv.length; i++) {
      const gap = (lv[i + 1].s - lv[i].s) * L.pitch - 2 * R; if (gap > 0.8 * k) continue;
      const x = (xOf(lv[i].s) + R + gap / 2) * s, y = L.y * s;
      const ao = g.createRadialGradient(x, y, 0, x, y, GLAZE.ao.w * 2.2 * k * s);
      ao.addColorStop(0, 'rgba(12,16,40,' + GLAZE.ao.a + ')'); ao.addColorStop(1, 'rgba(12,16,40,0)');
      g.save(); g.translate(x, y); g.scale(1, R * 0.55 / (GLAZE.ao.w * 2.2)); g.translate(-x, -y);
      g.fillStyle = ao; g.beginPath(); g.arc(x, y, GLAZE.ao.w * 2.2 * k * s, 0, 7); g.fill(); g.restore();
      g.fillStyle = 'rgb(' + GLAZE.biscuit.join(',') + ')';
      g.beginPath(); g.ellipse(x, y, GLAZE.contact.w / 2 * k * s, GLAZE.contact.h / 2 * k * s, 0, 0, 7); g.fill();
    }
    if (!tail) dotRail();
  }
  function dotGeom(cx, cy, kk) {
    const d = L.dotCss ? L.dotD * dpr : L.dotD * u * dpr, dy = L.dotCss ? L.dotDy * dpr : L.dotDy * u * dpr;
    return { x: cx, y: cy - dy * kk, r: d / 2 * kk };
  }
  function dotOn(cx, cy, kk) {
    const { x, y, r } = dotGeom(cx, cy, kk), Rb = tiles.R * kk, gr = 14 * u * dpr * (L.R / 24);
    g.save(); g.beginPath(); g.arc(cx, cy, Rb - 0.5, 0, 7); g.clip();
    const gl = g.createRadialGradient(x, y, 0, x, y, gr);
    gl.addColorStop(0, 'rgba(255,181,71,0.22)'); gl.addColorStop(0.6, 'rgba(255,181,71,0.08)'); gl.addColorStop(1, 'rgba(255,181,71,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(x, y, gr, 0, 7); g.fill();
    g.fillStyle = AMBER; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.restore();
  }
  function dotRail() {
    const s = u * dpr, r = (L.dotCss ? L.dotD * dpr : L.dotD * u * dpr) / 2;
    g.fillStyle = AMBER; g.beginPath(); g.arc(L.x1 * s, L.y * s, r, 0, 7); g.fill();
  }

  // ----- sound -----
  let audio = null;
  const unlock = () => { if (!audio) audio = makeAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume(); };
  const panOf = x => clamp(0.5 * (x - 360 * (L.bw / 720)) / (240 * (L.bw / 720)), -0.4, 0.4);
  function voice(evs) {
    if (!evs) return;
    for (const e of evs) {
      if (e.type === 'arrive') { setTimeout(() => gulp(), Math.max(0, (e.t - W.t) * 1000)); continue; }
      if (!audio || !soundOn || audio.ctx.state !== 'running') continue;
      const dt = e.t - W.t, x = e.s != null ? xOf(e.s) : L.plus[0];
      if (e.type === 'press') audio.tock(dt, panOf(L.plus[0]));
      else if (e.type === 'impact') audio.note(dt, e.note, 1, panOf(x));
      else if (e.type === 'land') audio.note(dt, 0, SOUND.land[e.level] / SOUND.gain / 1.456, panOf(x));
      else if (e.type === 'tick') audio.note(dt, e.note, SOUND.tick[e.level] / SOUND.gain / 1.5, panOf(x));
    }
  }
  function setSound(v) { soundOn = v; if (soundBtn) { soundBtn.setAttribute('aria-pressed', String(v)); soundBtn.innerHTML = 'Sound <b>' + (v ? 'On' : 'Off') + '</b>'; } }
  if (soundBtn) on(soundBtn, 'click', () => { unlock(); setSound(!soundOn); });

  // ----- actions -----
  function projected() { let n = countOf(W); for (const q of queue) n += q.dir; return n; }
  function request(dir, at) {
    const n = projected();
    if ((dir > 0 && n >= COUNT.max) || (dir < 0 && n <= COUNT.min)) { limit(dir > 0 ? plus : minus); return; }
    if (queue.length >= 3) return;
    append(queue, { dir, at: at == null ? W.t : at });
    sync(n + dir); wake();
  }
  function runQueue() {
    while (queue.length) {
      const q = queue[0], tp = Math.max(q.at, W.busy);
      if (W.t < tp) break;
      queue.splice(0, 1);
      voice(q.dir > 0 ? addAt(W, tp, L) : removeAt(W, tp, L));
    }
  }
  function sync(n = projected()) {
    body.setAttribute('aria-valuenow', String(n)); live.textContent = String(n);
    plus.setAttribute('aria-disabled', String(n >= COUNT.max)); minus.setAttribute('aria-disabled', String(n <= COUNT.min));
  }
  function limit(btn) {
    if (audio && soundOn && audio.ctx.state === 'running') audio.dull(btn === plus ? 0.4 : -0.4);
    if (reduced || !btn.animate) return;
    const a = MOTION.shake.a * u, f = [];
    for (let i = 0; i < MOTION.shake.n; i++) { append(f, { transform: 'translateX(' + (-a) + 'px)' }); append(f, { transform: 'translateX(' + a + 'px)' }); }
    btn.animate([{ transform: 'none' }, ...f, { transform: 'none' }], { duration: MOTION.shake.ms, easing: 'ease-in-out' });
  }
  function gulp() { if (!reduced && minus.animate) minus.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: MOTION.gulp, easing: 'ease-out' }); }

  // ----- input -----
  let holdT = 0;
  const stopHold = () => { clearTimeout(holdT); holdT = 0; plus.classList.remove('down'); minus.classList.remove('down'); };
  function userFirst() { if (demo) { demo = null; queue.length = 0; } unlock(); }
  for (const [btn, dir] of [[plus, 1], [minus, -1]]) {
    on(btn, 'pointerdown', e => {
      if (e.button !== 0) return; e.preventDefault();
      userFirst(); btn.classList.add('down'); request(dir);
      const again = () => { request(dir); holdT = setTimeout(again, MOTION.repeat.every); };
      holdT = setTimeout(again, MOTION.repeat.first);
    });
    on(btn, 'click', e => { if (e.detail === 0) { userFirst(); request(dir); } });   // keyboard Enter / Space
    on(btn, 'contextmenu', e => e.preventDefault());
  }
  on(window, 'pointerup', stopHold); on(window, 'pointercancel', stopHold); on(window, 'blur', stopHold);
  on(host, 'pointerdown', () => { if (demo) userFirst(); });
  on(body, 'keydown', e => {
    const k = e.key; let dirs = null;
    if (k === 'ArrowUp' || k === 'ArrowRight') dirs = [1];
    else if (k === 'ArrowDown' || k === 'ArrowLeft') dirs = [-1];
    else if (k === 'Home') dirs = Array(Math.max(0, projected())).fill(-1);
    else if (k === 'End') dirs = Array(Math.max(0, COUNT.max - projected())).fill(1);
    if (!dirs) return; e.preventDefault(); userFirst();
    if (!dirs.length) { limit(k === 'End' ? plus : minus); return; }
    for (const d of dirs.slice(0, 3)) request(d);
  });

  // ----- clock -----
  let activeUntil = 0;
  function tick(now) {
    if (destroyed) return;
    const el = Math.min(0.1, (now - lastNow) / 1000); lastNow = now; acc += el;
    while (acc >= MOTION.dt) {
      W.t += MOTION.dt; acc -= MOTION.dt;
      if (demo) {
        const [at, dir] = DEMO.list[demo.i], tt = demo.base + at;
        if (W.t >= tt) { request(dir, tt); demo.i++; if (demo.i >= DEMO.list.length) { demo.i = 0; demo.base += DEMO.len; } }
      }
      runQueue();
    }
    tidy(W);
    const busy = moving(W) || queue.length > 0;
    if (busy) activeUntil = W.t + MOTION.idle;
    status.classList.toggle('on', W.t < activeUntil);
    draw();
    raf = requestAnimationFrame(tick);   // the reflection drifts on a 7.5 s period, so the loop keeps running
  }
  function wake() {}

  // ----- boot -----
  let resolveReady; const ready = new Promise(res => (resolveReady = res));
  (async () => {
    try { await document.fonts.load('500 32px "Inter Var"'); await document.fonts.load('600 13px "Inter Var"'); await document.fonts.ready; } catch (err) {}
    if (destroyed) return;
    layout(); sync();
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => layout()); ro.observe(host); append(offs, () => ro.disconnect()); }
    requestAnimationFrame(() => { host.classList.add('bd-ready'); resolveReady(); });
    if (still) return;
    if (!reduced) {
      request(1, MOTION.entry.at);
      if (wantDemo || !canHover) {
        // the entry + stands in for the wrapped E0; the demonstration starts 0.12 s after its impact
        const ti = MOTION.entry.at + MOTION.delay + flightTime(L, COUNT.start);
        demo = { base: ti + 0.12, i: 0 };
      }
    }
    lastNow = performance.now(); raf = requestAnimationFrame(tick);
  })();

  return {
    world: W, ready, count: () => countOf(W), add: () => { userFirst(); request(1); }, remove: () => { userFirst(); request(-1); },
    // a fixed pose: n0 beads, one more added so that its impact was sec ago (the spec's frame 0 is 4 beads + 0.12 s)
    pose(sec = 0.12, n0 = COUNT.start) {
      Object.assign(W, createWorld(n0)); W.t = 10; W.reduced = false;
      const ti = W.t - sec, tp = ti - flightTime(L, n0) - MOTION.delay;
      addAt(W, tp, L); sync(); draw();
      return { n: countOf(W), beads: W.beads.map(b => { const q = beadAt(b, W.t, L); return [+xOf(q.s).toFixed(2), +q.y.toFixed(2)]; }) };
    },
    destroy() {
      if (destroyed) return; destroyed = true; cancelAnimationFrame(raf); stopHold();
      offs.splice(0).forEach(fn => fn());
      if (audio) audio.ctx.close().catch(() => {});
      host.remove();
    },
  };
}
