// Tempo — a BPM dial with three anodized drums, a detent click and an amber beat lamp.
// Every tuning value lives in the constants below; Web, React, Vue and the native ports share them.

// ---------- constants ----------
export const BPM_MIN = 40, BPM_MAX = 240, BPM_DEFAULT = 128;
export const DRAG_PX_PER_BPM = 20;
export const RUBBER = 0.3, RUBBER_MAX = 1.2;
export const TAP_PX = 6, TAP_MS = 350;
export const WHEEL_UNITS = 40, WHEEL_UNITS_SHIFT = 100, WHEEL_SETTLE_MS = 140;
export const INERTIA_K = 4, INERTIA_VMAX = 300, INERTIA_VMIN = 12, INERTIA_HANDOFF = 4, VEL_WINDOW_MS = 80;
export const SPRING = { stiffness: 420, damping: 30, mass: 1 };
export const JUMP_EASE = [0.22, 1, 0.36, 1], JUMP_MIN = 160, JUMP_PER = 22, JUMP_MAX = 520;
export const ENTRY = { ms: 900, stagger: [120, 60, 0], ease: [0.22, 1, 0.36, 1], fade: 160, text: 300 };
export const GUIDE = { ease: [0.65, 0, 0.35, 1], legs: [[128, 140, 700], [140, 120, 600]] };
export const DRIFT = { mid: 130, amp: 10, period: 10000 };

// geometry, design px (u = 1)
export const WIN_W = 328, WIN_H = 208, DRUM_W = 96, DRUM_GAP = 8, WIN_PAD = 12;
export const PITCH = 80, RADIUS = 127.32;
export const BLUR_SAMPLES = 9, BLUR_MAX = 56, SHUTTER_MS = 1000 / 60;

// lamp
export const LAMP = { floor: 0.06, rise: 12, beat: { peak: 0.62, tau: 120 }, accent: { peak: 1.0, tau: 160 }, tauShare: 0.4 };
export const LAMP_REDUCED = { scale: 0.5, rise: 40, tau: 80 };
export const AMBER = [255, 181, 71], LAMP_OFF = [42, 30, 16];

// sound
export const CLICK = { peak: 0.12, minGap: 22, pitch: [1.00, 0.96, 1.04, 0.98, 1.03, 0.97, 1.02, 0.99] };
export const BEAT = { beat: { f: 880, peak: 0.20, tau: 0.022 }, accent: { f: 1320, peak: 0.30, tau: 0.026 }, cut: 0.120 };
export const LOOKAHEAD = { interval: 25, ahead: 0.12, first: 0.06 };
export const SR = 48000;

// ?rec loop: 16 beats, 225 frames at 30 fps
export const REC = { fps: 30, frames: 225, ms: 7500 };
export const REC_TEMPI = [128, 128, 128, 128, 144, 144, 144, 120, 120, 120, 120, 120, 128, 128, 128, 128];
export const REC_EASE = [0.4, 0, 0.2, 1];
export const REC_SCRIPT = [[0, 1100, 128, 128], [1100, 740, 128, 144], [1840, 460, 144, 144], [2300, 780, 144, 120], [3080, 1820, 120, 120], [4900, 600, 120, 128], [5500, 2000, 128, 128]];

// ---------- math ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t;
  const dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return p => {
    if (p <= 0) return 0; if (p >= 1) return 1;
    let t = p;
    for (let i = 0; i < 8; i++) { const e = sx(t) - p, d = dx(t); if (Math.abs(e) < 1e-7) return sy(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1; t = p;
    for (let i = 0; i < 40; i++) { const v = sx(t); if (Math.abs(v - p) < 1e-7) break; if (v < p) lo = t; else hi = t; t = (lo + hi) / 2; }
    return sy(t);
  };
}
const easeJump = bezier(...JUMP_EASE), easeEntry = bezier(...ENTRY.ease), easeGuide = bezier(...GUIDE.ease), easeRec = bezier(...REC_EASE);

// display position: integers are sticky (slope 0.5), half steps run fast (slope 1.5)
export const display = x => x - (0.5 / (2 * Math.PI)) * Math.sin(2 * Math.PI * x);
// odometer carry: ones, tens, hundreds drum positions (in faces)
export function drums(x) {
  const b = display(x);
  return [Math.floor(b / 100) + smooth(99, 100, mod(b, 100)), Math.floor(b / 10) + smooth(9, 10, mod(b, 10)), b];
}

// lamp envelope over a list of beats { t (ms), accent, interval (ms) }
export function lampLevel(t, beats, reduced) {
  let m = 0;
  for (const b of beats) {
    const spec = b.accent ? LAMP.accent : LAMP.beat;
    let peak = spec.peak, tau = Math.min(spec.tau, LAMP.tauShare * (b.interval || 1e9)), rise = LAMP.rise;
    if (reduced) { peak *= LAMP_REDUCED.scale; tau = Math.min(LAMP_REDUCED.tau, tau); rise = LAMP_REDUCED.rise; }
    const d = t - b.t;
    let e = 0;
    if (d >= -rise && d <= 0) { const u = (d + rise) / rise; e = peak * (1 - Math.pow(1 - u, 3)); }
    else if (d > 0) e = peak * Math.exp(-d / tau);
    if (e > m) m = e;
  }
  return LAMP.floor + (1 - LAMP.floor) * m;
}

// ---------- the rec loop, a pure function of time ----------
const REC_BEATS = (() => {
  const out = []; let t = 0;
  REC_TEMPI.forEach((bpm, i) => { const iv = 60000 / bpm; out.push({ t, beat: i, bpm, accent: i % 4 === 0, interval: iv }); t += iv; });
  return out;
})();
export function recX(t) {
  t = mod(t, REC.ms);
  for (const [s, d, a, b] of REC_SCRIPT) if (t < s + d) return a === b ? a : a + (b - a) * easeRec((t - s) / d);
  return BPM_DEFAULT;
}
function recBeatsAround() {
  const all = [];
  for (const k of [-1, 0, 1]) for (const b of REC_BEATS) all.push({ ...b, t: b.t + k * REC.ms });
  return all;
}
const REC_LAMP_BEATS = recBeatsAround();
export const recLamp = t => lampLevel(mod(t, REC.ms), REC_LAMP_BEATS, false);
const snapMs = ms => Math.round(ms * SR / 1000) * 1000 / SR;
export function recEvents() {
  const ev = REC_BEATS.map(b => ({ t: snapMs(b.t), tMs: snapMs(b.t), type: b.accent ? 'accent' : 'beat', bpm: b.bpm, beat: b.beat, gain: b.accent ? BEAT.accent.peak : BEAT.beat.peak }));
  // detent clicks: x crosses n + 0.5, at most one per 22 ms, scanned at the audio sample grid
  const step = 1000 / SR; let prev = Math.round(recX(0)), last = -1e9, idx = 0;
  for (let i = 1; i <= REC.ms * SR / 1000; i++) {
    const t = i * step, x = recX(t), r = Math.round(x);
    if (r !== prev) {
      if (t - last >= CLICK.minGap) {
        const rate = Math.abs(recX(t + 1) - recX(t - 1)) / 2 * 1000; // BPM per second
        const vel = 0.75 + 0.25 * Math.min(1, rate / 40);
        ev.push({ t, tMs: t, type: 'click', bpm: r, gain: +(CLICK.peak * vel).toFixed(5), pitch: CLICK.pitch[idx % CLICK.pitch.length] });
        idx++; last = t;
      }
      prev = r;
    }
  }
  return ev.sort((a, b) => a.tMs - b.tMs);
}

// ---------- sound (shared by live playback and the offline render) ----------
function xorshiftNoise(n, seed) {
  const out = new Float32Array(n); let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; out[i] = (s / 4294967295) * 2 - 1; }
  return out;
}
function envCurve(len, attack, tau, end, tailFrom) {
  // linear attack from 0, exponential decay, optional linear fade to 0 between tailFrom and end, then 0
  const N = Math.max(8, Math.round(len * 4000)), c = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * len; let v;
    if (t <= attack) v = t / attack; else v = Math.exp(-(t - attack) / tau);
    if (tailFrom != null && t > tailFrom) v *= clamp((end - t) / (end - tailFrom), 0, 1);
    if (t >= end) v = 0;
    c[i] = v;
  }
  c[N] = 0;
  return c;
}
const CURVES = {};
function curve(key, make) { return CURVES[key] || (CURVES[key] = make()); }
// level trims so the measured peak of each voice equals its spec peak (set from offline measurement)
export const TRIM = { click: 0.88, beat: 0.573, accent: 0.547 };
const buffers = new WeakMap();
function noiseBuffer(ctx, ms, seed) {
  let m = buffers.get(ctx); if (!m) buffers.set(ctx, m = {});
  const key = ms + ':' + seed; if (m[key]) return m[key];
  const n = Math.round(ctx.sampleRate * ms / 1000), b = ctx.createBuffer(1, n, ctx.sampleRate);
  b.getChannelData(0).set(xorshiftNoise(n, seed)); return (m[key] = b);
}
export function playClick(ctx, out, when, gain, pitch) {
  const nodes = [];
  const bus = ctx.createGain(); bus.gain.value = gain * TRIM.click; bus.connect(out);
  // A: band-passed noise
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 30, 0x014);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200 * pitch; bp.Q.value = 1.4;
  const ga = ctx.createGain(); ga.gain.value = 0;
  ga.gain.setValueCurveAtTime(curve('ca', () => envCurve(0.030, 0.0004, 0.005, 0.030)), when, 0.030);
  src.connect(bp).connect(ga).connect(bus); src.start(when); src.stop(when + 0.031);
  // B: body tone, 1500 -> 800 Hz
  const osc = ctx.createOscillator(); osc.type = 'sine';
  osc.frequency.setValueAtTime(1500 * pitch, when); osc.frequency.setTargetAtTime(800 * pitch, when, 0.010);
  const gb = ctx.createGain(); gb.gain.value = 0;
  gb.gain.setValueCurveAtTime(curve('cb', () => envCurve(0.040, 0.0004, 0.009, 0.040).map(v => v * 0.5)), when, 0.040);
  osc.connect(gb).connect(bus); osc.start(when); osc.stop(when + 0.041);
  nodes.push(src, osc); return nodes;
}
export function playBeat(ctx, out, when, accent) {
  const v = accent ? BEAT.accent : BEAT.beat;
  const env = ctx.createGain(); env.gain.value = 0;
  env.gain.setValueCurveAtTime(curve(accent ? 'ba' : 'bb', () => envCurve(BEAT.cut, 0.001, v.tau, BEAT.cut, 0.100)), when, BEAT.cut);
  const bus = ctx.createGain(); bus.gain.value = v.peak * (accent ? TRIM.accent : TRIM.beat); env.connect(bus).connect(out);
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = v.f; o1.connect(env);
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = v.f * 2.76;
  const g2 = ctx.createGain(); g2.gain.value = 0.25; o2.connect(g2).connect(env);
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 2, 0x2400);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400;
  const g3 = ctx.createGain(); g3.gain.value = 0.15; n.connect(bp).connect(g3).connect(env);
  o1.start(when); o2.start(when); n.start(when);
  o1.stop(when + BEAT.cut + 0.002); o2.stop(when + BEAT.cut + 0.002);
  return [o1, o2, n];
}
export function playThunk(ctx, out, when) {
  const o = ctx.createOscillator(); o.frequency.value = 700;
  const g = ctx.createGain(); g.gain.value = 0;
  g.gain.setValueCurveAtTime(curve('th', () => envCurve(0.06, 0.0005, 0.012, 0.06).map(v => v * 0.09)), when, 0.06);
  o.connect(g).connect(out); o.start(when); o.stop(when + 0.062); return [o];
}
export function makeChain(ctx) {
  const master = ctx.createGain(); master.gain.value = 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -6; comp.ratio.value = 12; comp.knee.value = 0; comp.attack.value = 0.001; comp.release.value = 0.08;
  master.connect(comp).connect(ctx.destination);
  return { master, comp };
}
function encodeWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, ab = new ArrayBuffer(44 + n * ch * 2), dv = new DataView(ab);
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, buf.sampleRate, true);
  dv.setUint32(28, buf.sampleRate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const s = clamp(data[c][i], -1, 1); dv.setInt16(o, Math.round(s * 32767), true); o += 2; }
  return ab;
}
// the compressor reads ahead by a few ms; measure it once so sound and lamp line up to the sample
const delays = {};
export async function chainDelay(sr = SR) {
  if (delays[sr] != null) return delays[sr];
  const pre = Math.round(0.2 * sr), ctx = new OfflineAudioContext(1, pre + 4096, sr), { master } = makeChain(ctx);
  const b = ctx.createBuffer(1, 1, sr); b.getChannelData(0)[0] = 0.25;
  const src = ctx.createBufferSource(); src.buffer = b; src.connect(master); src.start(pre / sr);
  const d = (await ctx.startRendering()).getChannelData(0);
  let k = 0; for (let i = pre; i < d.length; i++) if (Math.abs(d[i]) > 1e-6) { k = i - pre; break; }
  return (delays[sr] = k);
}
export async function renderLoopAudio(opts = {}) {
  // 7.5 s at 48 kHz = 360000 samples. The compressor needs ~100 ms of silence to settle and reads ahead a few ms,
  // so the context starts 200 ms early and the output is read from the settled, delay-corrected offset.
  const N = REC.ms * SR / 1000, D = await chainDelay(SR), PRE = 0.2, P = PRE * SR;
  const ctx = new OfflineAudioContext(2, P + N + D, SR);
  const { master } = makeChain(ctx);
  const ev = opts.events || recEvents();
  for (const e of ev) {
    const when = PRE + e.tMs / 1000;
    if (e.type === 'click') playClick(ctx, master, when, e.gain, e.pitch); else playBeat(ctx, master, when, e.type === 'accent');
  }
  const full = await ctx.startRendering();
  const buf = new AudioBuffer({ numberOfChannels: 2, length: N, sampleRate: SR });
  for (let c = 0; c < 2; c++) buf.copyToChannel(full.getChannelData(c).subarray(P + D, P + D + N), c);
  return opts.raw ? buf : new Blob([encodeWav(buf)], { type: 'audio/wav' });
}

// ---------- drum renderer (WebGL1) ----------
const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uAtlas;
uniform float uPos[27];
uniform float uW[9];
uniform int uN;
uniform bool uInterp;
uniform vec3 uFade;
uniform float uLamp;
const float R = ${RADIUS.toFixed(2)};
const float P = ${PITCH.toFixed(1)};
const vec3 GAP = vec3(10., 10., 11.) / 255.;
const vec3 BASE = vec3(43., 43., 48.) / 255.;
const vec3 INK = vec3(232., 230., 225.) / 255.;
const vec3 AMB = vec3(255., 181., 71.) / 255.;
float hash(float n){ return fract(sin(n) * 43758.5453); }
float noise1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(i), hash(i + 1.), f); }
float gauss(float x, float c, float w){ float d = (x - c) / w; return exp(-0.5 * d * d); }
void main(){
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * vec2(${WIN_W}., ${WIN_H}.);
  float lx = q.x - ${WIN_PAD}.;
  float di = floor(lx / ${DRUM_W + DRUM_GAP}.);
  float cx = lx - di * ${DRUM_W + DRUM_GAP}.;
  if (lx < 0. || di > 2. || cx >= ${DRUM_W}.) { gl_FragColor = vec4(GAP, 1.); return; }
  float y = q.y - ${WIN_H / 2}.;
  float phi = asin(clamp(y / R, -1., 1.));
  float s = R * phi;
  vec3 n = vec3(0., sin(phi), cos(phi));
  float S = 0.22 + 0.95 * max(0., dot(n, normalize(vec3(-0.18, -0.52, 0.84))));
  float aphi = abs(degrees(phi));
  S *= 1. - 0.5 * clamp((aphi - 45.) / 12., 0., 1.);
  float cphi = cos(phi);
  S *= 0.30 + 0.70 * cphi * cphi * cphi * cphi;
  float fade = di < 0.5 ? uFade.x : (di < 1.5 ? uFade.y : uFade.z);
  vec3 acc = vec3(0.);
  float wsum = 0.;
  // uInterp: the 9 shutter samples are joined by 3 extra taps per gap so the blur reads as a streak, not as copies
  for (int t = 0; t < 33; t++) {
    int k = uInterp ? t / 4 : t;
    float f = uInterp ? float(t - k * 4) / 4. : 0.;
    if (k >= uN || (uInterp && k == uN - 1 && f > 0.)) break;
    float p0 = 0., p1 = 0., wgt = 0.;
    for (int j = 0; j < 27; j++) { if (j == k * 3 + int(di)) p0 = uPos[j]; if (j == (k + 1) * 3 + int(di)) p1 = uPos[j]; }
    for (int j = 0; j < 9; j++) { if (j == k) wgt = uW[j]; }
    float pos = uInterp ? mix(p0, p1, f) : p0;
    if (uInterp) wgt = 1.;
    float w = s / P + pos + 0.5;
    float d = mod(floor(w), 10.);
    float v = (d + fract(w)) / 10.;
    vec4 g = texture2D(uAtlas, vec2(cx / ${DRUM_W}., v));
    float fill = g.r, edge = g.g;
    if (di < 0.5 && d < 0.5) { fill = 0.; edge = 0.; }
    fill *= 1. - fade; edge *= 1. - fade;
    float sv = s + pos * P;
    float brush = noise1(sv * 2.1 + floor(cx * 0.07) * 17.31) * 0.6 + noise1(sv * 5.3 + 3.7) * 0.4;
    vec3 c = BASE * S * (1. + (brush - 0.5) * 2. * 0.04);
    c = mix(c, vec3(0.), 0.35 * edge * (1. - fill));
    c = mix(c, INK * S * 0.92, fill);
    acc += c * wgt; wsum += wgt;
  }
  acc /= max(wsum, 1e-5);
  vec3 col = acc;
  float hl = 0.30 * gauss(degrees(phi), -6., 8.) + 0.06 * gauss(degrees(phi), 38., 8.);
  col = col * (1. - hl) + hl;
  float bev = 0.45 * (clamp(1. - cx / 2., 0., 1.) + clamp(1. - (${DRUM_W}. - cx) / 2., 0., 1.));
  col *= 1. - bev;
  if (di > 1.5) col += AMB * 0.10 * uLamp * clamp(1. - (${DRUM_W}. - cx) / 24., 0., 1.);
  gl_FragColor = vec4(col, 1.);
}`;

function buildAtlas(scale, family) {
  const W = Math.round(DRUM_W * scale), H = Math.round(PITCH * 10 * scale);
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.scale(scale, scale); g.font = `500 80px ${family}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.strokeStyle = '#fff'; return [c, g]; };
  const [cf, gf] = mk(), [ce, ge] = mk();
  ge.lineWidth = 1; ge.lineJoin = 'round';
  // centre the digit body (cap height of the face) on the face centre
  const m = gf.measureText('0'), h = m.actualBoundingBoxAscent - m.actualBoundingBoxDescent;
  for (let d = 0; d < 10; d++) {
    const cy = d * PITCH + PITCH / 2 + h / 2;
    gf.fillText(String(d), DRUM_W / 2, cy); ge.strokeText(String(d), DRUM_W / 2, cy);
  }
  const a = gf.getImageData(0, 0, W, H).data, b = ge.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { out[i * 4] = a[i * 4 + 3]; out[i * 4 + 1] = b[i * 4 + 3]; out[i * 4 + 3] = 255; }
  return { W, H, data: out, glyphH: h };
}

function makeDrumGL(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: false });
  if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const u = { res: U('uRes'), atlas: U('uAtlas'), pos: U('uPos'), w: U('uW'), n: U('uN'), fade: U('uFade'), lamp: U('uLamp'), interp: U('uInterp') };
  const tex = gl.createTexture();
  return {
    setAtlas(at) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, at.W, at.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, at.data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(u.atlas, 0);
    },
    release() {
      gl.deleteTexture(tex); gl.deleteBuffer(vb); gl.deleteProgram(pr);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    },
    draw(samples, weights, fade, lamp, interp) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.res, canvas.width, canvas.height);
      const pos = new Float32Array(27), w = new Float32Array(9);
      samples.forEach((s, k) => { pos[k * 3] = s[0]; pos[k * 3 + 1] = s[1]; pos[k * 3 + 2] = s[2]; w[k] = weights[k]; });
      gl.uniform1fv(u.pos, pos); gl.uniform1fv(u.w, w); gl.uniform1i(u.n, samples.length); gl.uniform1i(u.interp, interp ? 1 : 0);
      gl.uniform3f(u.fade, fade[0], fade[1], fade[2]); gl.uniform1f(u.lamp, lamp);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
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


// ---------- markup and styles (prefixed so a host page is left alone) ----------
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.tp-root { --u: 1; --bw: 720; --bh: 432; --br: 28; --lx: 360; --ly: 62; --wl: 196; --wt: 108; --by: 346; --edge: 28;
  position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1;
  font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
.tp-root.tp-portrait { --bw: 360; --bh: 400; --br: 24; --lx: 180; --ly: 58; --wl: 16; --wt: 100; --by: 340; --edge: 24; }
.tp-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; visibility: hidden; }
.tp-stage.tp-ready { visibility: visible; }
.tp-device { position: relative; }
.tp-body { position: relative; width: calc(var(--bw) * var(--u) * 1px); height: calc(var(--bh) * var(--u) * 1px);
  border-radius: calc(var(--br) * var(--u) * 1px);
  background:
    linear-gradient(115deg, transparent 20%, rgba(255, 255, 255, 0.035) 34%, transparent 48%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0) 42%),
    radial-gradient(120% 120% at 100% 100%, rgba(0, 0, 0, 0.25), transparent 60%),
    #151517;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.7), inset 0 -1px 0 rgba(0, 0, 0, 0.6);
  isolation: isolate; touch-action: none; user-select: none; -webkit-user-select: none;
  opacity: 0; transition: opacity 160ms linear; }
.tp-ready .tp-body { opacity: 1; }
.tp-still .tp-body, .tp-still .tp-label { transition: none; }
.tp-grain { position: absolute; inset: 0; border-radius: inherit; background-image: var(--tp-grain); background-size: 128px 128px; opacity: 0.03; pointer-events: none; z-index: 0; }
.tp-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0.03) 40%, rgba(255, 255, 255, 0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); pointer-events: none; z-index: 3; }
.tp-shadow { position: absolute; left: 11%; width: 78%; height: calc(22 * var(--u) * 1px);
  top: calc(100% - 11 * var(--u) * 1px + 6 * var(--u) * 1px);
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.75), transparent); filter: blur(14px); pointer-events: none; }
.tp-win { position: absolute; left: calc(var(--wl) * var(--u) * 1px); top: calc(var(--wt) * var(--u) * 1px);
  width: calc(328 * var(--u) * 1px); height: calc(208 * var(--u) * 1px); border-radius: calc(14 * var(--u) * 1px);
  background: #0A0A0B; overflow: hidden; z-index: 1; outline: none; }
.tp-win canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tp-ao { position: absolute; inset: 0; pointer-events: none; border-radius: inherit;
  background:
    linear-gradient(to bottom, rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0) calc(28 * var(--u) * 1px)),
    linear-gradient(to top, rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0) calc(20 * var(--u) * 1px));
  box-shadow: inset 0 1px 0 rgba(0, 0, 0, 0.8), inset 0 -1px 0 rgba(255, 255, 255, 0.06); }
.tp-win:focus-visible { box-shadow: 0 0 0 4px #151517, 0 0 0 6px rgba(232, 230, 225, 0.6); }
.tp-lamp { position: absolute; left: calc(var(--lx) * var(--u) * 1px); top: calc(var(--ly) * var(--u) * 1px); width: 0; height: 0;
  --l: 0.06; --spill: 0.06; --bead: rgb(52, 39, 19); }
.tp-lamp > i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; }
.tp-spill { width: calc(280 * var(--u) * 1px); height: calc(280 * var(--u) * 1px);
  background: radial-gradient(closest-side, rgba(255, 181, 71, 0.05), rgba(255, 181, 71, 0)); opacity: var(--spill); z-index: 0; }
.tp-glow { width: calc(92 * var(--u) * 1px); height: calc(92 * var(--u) * 1px);
  background: radial-gradient(closest-side, rgba(255, 181, 71, 0.22), rgba(255, 181, 71, 0.08) 60%, rgba(255, 181, 71, 0)); opacity: var(--l); z-index: 0; }
.tp-ring { width: calc(30 * var(--u) * 1px); height: calc(30 * var(--u) * 1px);
  background: radial-gradient(circle at 35% 30%, #3A3A3E, #1A1A1D 75%);
  box-shadow: inset 1px 1px 0 rgba(255, 255, 255, 0.12), 0 1px 2px rgba(0, 0, 0, 0.6); z-index: 2; }
.tp-bead { width: calc(18 * var(--u) * 1px); height: calc(18 * var(--u) * 1px); background: var(--bead);
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.4); z-index: 2; }
.tp-bead::after { content: ""; position: absolute; left: 22%; top: 18%; width: calc(4 * var(--u) * 1px); height: calc(4 * var(--u) * 1px);
  border-radius: 50%; background: rgba(255, 255, 255, 0.25); }
.tp-label { position: absolute; z-index: 1; line-height: 1; white-space: nowrap; opacity: 0; transform: translateY(4px);
  transition: opacity 300ms ease-out, transform 300ms ease-out; pointer-events: none; }
.tp-settled .tp-label { opacity: 1; transform: none; }
.tp-brand { left: calc(var(--edge) * var(--u) * 1px); top: calc(var(--edge) * var(--u) * 1px - 1.8px);
  font-size: 13px; font-weight: 600; letter-spacing: 0.12em; color: #8A8A8A; }
.tp-unit { left: 50%; top: calc(var(--by) * var(--u) * 1px - 6.5px); font-size: 13px; font-weight: 600; letter-spacing: 0.12em;
  color: #8A8A8A; translate: -50% 0; margin-left: 0.06em; }
.tp-name { left: calc(var(--edge) * var(--u) * 1px); --fs: clamp(22px, calc(32px * var(--u)), 32px); font-size: var(--fs);
  bottom: calc(var(--edge) * var(--u) * 1px - 0.136 * var(--fs)); font-weight: 500; letter-spacing: -0.03em; color: #E8E6E1; }
.tp-no { right: calc(var(--edge) * var(--u) * 1px); bottom: calc(var(--edge) * var(--u) * 1px - 1.8px);
  font-size: 13px; font-variant-numeric: tabular-nums; color: #8A8A8A; }
.tp-hint { margin: 24px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; opacity: 0; transition: opacity 300ms ease-out; }
.tp-settled .tp-hint { opacity: 1; }
.tp-sound { position: absolute; top: 20px; right: 24px; z-index: 5; font: inherit; font-size: 13px; line-height: 1;
  color: #8A8A8A; background: none; border: 0; padding: 0; transition: color 0.15s ease; }
.tp-sound b { font-weight: 500; color: #E8E6E1; }
.tp-sound:hover, .tp-sound:focus-visible { color: #E8E6E1; }
.tp-sound:focus-visible { outline: 2px solid rgba(232, 230, 225, 0.6); outline-offset: 4px; }
.tp-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.tp-og .tp-hint, .tp-og .tp-sound { display: none; }
@media (prefers-reduced-motion: reduce) {
  .tp-body, .tp-label, .tp-hint { transition: none; }
  .tp-label { transform: none; }
}
`;
const TEMPLATE = `
<div class="tp-stage">
  <div class="tp-device">
    <div class="tp-shadow"></div>
    <div class="tp-body">
      <div class="tp-grain"></div>
      <span class="tp-label tp-brand">LUMEN</span>
      <div class="tp-lamp" aria-hidden="true"><i class="tp-spill"></i><i class="tp-glow"></i><i class="tp-ring"></i><i class="tp-bead"></i></div>
      <div class="tp-win" role="spinbutton" tabindex="0" aria-label="Tempo in beats per minute"
           aria-valuemin="40" aria-valuemax="240" aria-valuenow="128" aria-valuetext="128 BPM">
        <canvas aria-hidden="true"></canvas>
        <div class="tp-ao"></div>
      </div>
      <span class="tp-label tp-unit">BPM</span>
      <span class="tp-label tp-name">Tempo</span>
      <span class="tp-label tp-no">Nº 014</span>
    </div>
  </div>
  <p class="tp-hint">Press to start · drag, scroll or use ↑ ↓</p>
  <button class="tp-sr tp-run" type="button" aria-pressed="false">Metronome</button>
  <span class="tp-sr tp-live" aria-live="polite"></span>
</div>
<button class="tp-sound" type="button" aria-pressed="true">Sound <b>On</b></button>`;
function injectStyle() {
  if (document.getElementById('tp-style')) return;
  const el = document.createElement('style'); el.id = 'tp-style'; el.textContent = STYLE; document.head.appendChild(el);
}

export function mountTempo(root, opts = {}) {
  // opts: rec (deterministic loop), og (still card), soundEl (use the host's Sound button instead of the built-in one)
  const rec = !!opts.rec, og = !!opts.og;
  injectStyle();
  const host = document.createElement('div');
  host.className = 'tp-root' + (rec || og ? ' tp-og' : '');
  host.style.cssText = 'position:absolute;inset:0;';
  host.innerHTML = TEMPLATE;
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)'), mqFine = matchMedia('(hover: hover) and (pointer: fine)');
  let reduced = !rec && !og && mqReduce.matches;
  const fine = mqFine.matches;
  const $ = s => host.querySelector(s);
  const stage = $('.tp-stage'), dial = $('.tp-win'), face = $('.tp-body'), canvas = $('.tp-win canvas'), lampEl = $('.tp-lamp');
  const live = $('.tp-live'), runBtn = $('.tp-run'), hint = $('.tp-hint');
  let soundBtn = $('.tp-sound');
  if (opts.soundEl) { soundBtn.remove(); soundBtn = opts.soundEl; }
  host.style.setProperty('--tp-grain', `url(${grainTile(1)})`);
  if (opts.pageGrain) document.documentElement.style.setProperty('--tp-grain', `url(${grainTile(1)})`);
  if (!fine && hint) hint.textContent = 'Press to start';
  // every listener goes through on(), so destroy() can take all of them off
  const offs = [];
  const on = (el, type, fn, o) => { el.addEventListener(type, fn, o); offs.push(() => el.removeEventListener(type, fn, o)); };
  let raf = 0, destroyed = false;
  const frame = fn => { if (!destroyed) raf = requestAnimationFrame(fn); };

  let u = 1, dpr = 1, gl = null, atlasScale = 0;
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    const portrait = !rec && !og && vw < 600 && vh > vw;
    host.classList.toggle('tp-portrait', portrait);
    if (rec || og) {
      // frame fill: body height is 80% of the viewport (432/540 in the 16:9 loop, 504/630 in the 1200×630 still)
      u = (vh * 0.80) / 432;
    } else {
      const W = Math.min(720, vw * 0.92);
      u = portrait ? W / 360 : W / 720;
      if (!portrait) u = Math.min(u, (vh * 0.86) / 432);
    }
    host.style.setProperty('--u', u.toFixed(4));
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(WIN_W * u * dpr); canvas.height = Math.round(WIN_H * u * dpr);
    const sc = u * dpr;
    if (gl && Math.abs(sc - atlasScale) > 1e-3) { atlasScale = sc; gl.setAtlas(buildAtlas(sc, FAMILY)); }
  }
  const FAMILY = '"Inter Var"';
  gl = makeDrumGL(canvas);

  // shared draw: positions per sample, lamp level
  let lastL = -1;
  function paintLamp(L, spill = true) {
    if (Math.abs(L - lastL) < 1e-4) return; lastL = L;
    const c = LAMP_OFF.map((o, i) => Math.round(o + (AMBER[i] - o) * L));
    lampEl.style.setProperty('--bead', `rgb(${c[0]},${c[1]},${c[2]})`);
    lampEl.style.setProperty('--l', L.toFixed(4));
    lampEl.style.setProperty('--spill', spill ? L.toFixed(4) : '0');
  }
  function paint(samples, weights, fade, L, interp = samples.length === BLUR_SAMPLES) { gl && gl.draw(samples, weights, fade, L, interp); }

  // ---------- rec ----------
  const recState = n => {
    const t = (mod(n, REC.frames) * 1000) / REC.fps, x = recX(t);
    let bi = 0; for (const b of REC_BEATS) if (b.t <= t + 1e-6) bi = b.beat;
    return { frame: mod(n, REC.frames), t, x, bpm: clamp(Math.round(x), BPM_MIN, BPM_MAX), led: recLamp(t), beatIndex: bi };
  };
  function recStep(n) {
    const t = (mod(n, REC.frames) * 1000) / REC.fps;
    const mid = drums(recX(t)), samples = [], weights = [];
    const raw = [];
    for (let k = 0; k < BLUR_SAMPLES; k++) raw.push(drums(recX(t + (k / (BLUR_SAMPLES - 1) - 0.5) * SHUTTER_MS)));
    const scale = mid.map((_, i) => {
      let span = 0;
      for (const r of raw) span = Math.max(span, Math.abs(r[i] - mid[i]) * PITCH);
      return span > BLUR_MAX / 2 ? (BLUR_MAX / 2) / span : 1;
    });
    for (const r of raw) { samples.push(r.map((v, i) => mid[i] + (v - mid[i]) * scale[i])); weights.push(1 / BLUR_SAMPLES); }
    const a = drums(recX(t - 1)), b = drums(recX(t + 1));
    const fade = a.map((v, i) => 0.35 * smooth(1000, 3000, Math.abs(b[i] - v) / 2 * 1000 * PITCH));
    const L = recLamp(t);
    paint(samples, weights, fade, L); paintLamp(L);
    return recState(n);
  }

  // ---------- live state ----------
  const S = { x: BPM_DEFAULT, v: 0, mode: 'rest', target: BPM_DEFAULT, tween: null, entry: null, demo: null, running: false };
  let ctx = null, chain = null, soundOn = true, schedTimer = 0, nextBeat = 0, beatNo = 0, scheduled = [], audioBeats = [], visBeats = [];
  let lastClick = -1e9, clickIdx = 0, prevRound = BPM_DEFAULT, prevDrums = drums(BPM_DEFAULT), drumVel = [0, 0, 0];
  let fadeFrom = null, fadeAt = 0;

  function ensureAudio() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC({ latencyHint: 'interactive' }); chain = makeChain(ctx); chainDelay(ctx.sampleRate).then(d => (chainLag = d / ctx.sampleRate)).catch(() => {}); chain.master.gain.value = soundOn ? 1 : 0; }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  let chainLag = 0.006;
  const latency = () => (ctx ? (ctx.outputLatency || ctx.baseLatency || 0) + chainLag : 0);
  function click(rate) {
    const now = performance.now();
    if (now - lastClick < CLICK.minGap) return;
    lastClick = now;
    if (!ctx || ctx.state !== 'running') return;
    const vel = 0.75 + 0.25 * Math.min(1, rate / 40);
    playClick(ctx, chain.master, ctx.currentTime + 0.003, CLICK.peak * vel, CLICK.pitch[clickIdx++ % CLICK.pitch.length]);
  }
  function thunk() { if (ctx && ctx.state === 'running') playThunk(ctx, chain.master, ctx.currentTime + 0.003); }

  function schedule() {
    if (!ctx) return;
    while (nextBeat < ctx.currentTime + LOOKAHEAD.ahead) {
      const bpm = clamp(Math.round(S.x), BPM_MIN, BPM_MAX), iv = 60 / bpm, accent = beatNo % 4 === 0;
      const nodes = playBeat(ctx, chain.master, nextBeat, accent);
      scheduled.push({ when: nextBeat, nodes });
      audioBeats.push({ t: nextBeat * 1000, accent, interval: iv * 1000 });
      if (audioBeats.length > 8) audioBeats.shift();
      scheduled = scheduled.filter(s => s.when > ctx.currentTime - 0.2);
      nextBeat += iv; beatNo++;
    }
  }
  function start() {
    if (!ensureAudio()) return;
    S.running = true; beatNo = 0; nextBeat = ctx.currentTime + LOOKAHEAD.first;
    schedule(); schedTimer = setInterval(schedule, LOOKAHEAD.interval);
    runBtn.setAttribute('aria-pressed', 'true'); host.classList.add('tp-running');
  }
  function stop() {
    S.running = false; clearInterval(schedTimer);
    if (ctx) for (const s of scheduled) if (s.when > ctx.currentTime) s.nodes.forEach(n => { try { n.stop(); n.disconnect(); } catch (e) {} });
    scheduled = []; if (ctx) audioBeats = audioBeats.filter(b => b.t <= ctx.currentTime * 1000);
    runBtn.setAttribute('aria-pressed', 'false'); host.classList.remove('tp-running');
  }
  const toggle = () => (S.running ? stop() : start());

  // ---------- motion ----------
  function springTo(target, v = S.v) { S.target = clamp(Math.round(target), BPM_MIN, BPM_MAX); S.v = v; S.mode = 'spring'; S.tween = null; }
  function jump(delta) {
    const base = S.mode === 'tween' ? S.tween.to : S.mode === 'spring' ? S.target : Math.round(S.x);
    const to = clamp(base + delta, BPM_MIN, BPM_MAX);
    if (to === base && (base === BPM_MIN || base === BPM_MAX)) { thunk(); return; }
    if (reduced) { S.x = to; S.target = to; S.v = 0; S.mode = 'rest'; return; }
    const d = Math.abs(to - S.x);
    if (d <= 2) springTo(to);
    else { S.mode = 'tween'; S.tween = { from: S.x, to, t0: performance.now(), ms: clamp(JUMP_MIN + JUMP_PER * d, JUMP_MIN, JUMP_MAX) }; S.v = 0; }
  }
  function stepPhysics(dt, now) {
    if (S.mode === 'tween') {
      const tw = S.tween, p = clamp((now - tw.t0) / tw.ms, 0, 1), px = S.x;
      S.x = tw.from + (tw.to - tw.from) * easeJump(p); S.v = (S.x - px) / dt;
      if (p >= 1) springTo(tw.to, 0);
    } else if (S.mode === 'inertia') {
      const sub = Math.max(1, Math.ceil(dt / 0.004)), h = dt / sub;
      for (let i = 0; i < sub; i++) { S.x += S.v * h; S.v *= Math.exp(-INERTIA_K * h); }
      if (S.x > BPM_MAX + 0.5 || S.x < BPM_MIN - 0.5) { thunk(); springTo(S.x > BPM_MAX ? BPM_MAX : BPM_MIN, S.v * 0.3); }
      else if (Math.abs(S.v) < INERTIA_HANDOFF) springTo(S.x);
    } else if (S.mode === 'spring') {
      const sub = Math.max(1, Math.ceil(dt / 0.002)), h = dt / sub;
      for (let i = 0; i < sub; i++) { const a = (-SPRING.stiffness * (S.x - S.target) - SPRING.damping * S.v) / SPRING.mass; S.v += a * h; S.x += S.v * h; }
      if (Math.abs(S.x - S.target) < 1e-4 && Math.abs(S.v) < 1e-3) { S.x = S.target; S.v = 0; S.mode = 'rest'; }
    } else if (S.mode === 'demo') {
      S.x = demoX(now);
    }
  }
  function demoX(now) {
    const t = now - S.demo.t0;
    let acc = 0;
    for (const [a, b, ms] of GUIDE.legs) { if (t < acc + ms) return a + (b - a) * easeGuide((t - acc) / ms); acc += ms; }
    const td = t - acc;
    return DRIFT.mid - DRIFT.amp * Math.cos((2 * Math.PI * td) / DRIFT.period);
  }

  // ---------- input ----------
  let drag = null, wheelAcc = 0, wheelTimer = 0;
  const unlock = () => ensureAudio();
  const endDemo = () => { if (S.mode === 'demo') { S.demo = null; visBeats = []; springTo(S.x, 0); } };
  on(face, 'pointerdown', e => {
    if (e.button !== 0) return;
    unlock(); endDemo();
    if (S.entry) return;
    face.setPointerCapture(e.pointerId); dial.focus({ preventScroll: true });
    drag = { id: e.pointerId, y0: e.clientY, x0: S.mode === 'spring' ? S.target : S.x, t0: performance.now(), moved: 0, hist: [[performance.now(), S.x]], bounded: false };
    if (!reduced) { S.x = clamp(S.x, BPM_MIN - RUBBER_MAX, BPM_MAX + RUBBER_MAX); drag.x0 = S.x; }
    S.mode = 'drag'; S.v = 0;
  });
  on(face, 'pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = (drag.y0 - e.clientY) / u;
    drag.moved = Math.max(drag.moved, Math.abs(e.clientY - drag.y0));
    let x = drag.x0 + dy / DRAG_PX_PER_BPM;
    if (x > BPM_MAX) { if (!drag.bounded && x > BPM_MAX + 0.5) { drag.bounded = true; thunk(); } x = BPM_MAX + Math.min(RUBBER_MAX, (x - BPM_MAX) * RUBBER); }
    else if (x < BPM_MIN) { if (!drag.bounded && x < BPM_MIN - 0.5) { drag.bounded = true; thunk(); } x = BPM_MIN - Math.min(RUBBER_MAX, (BPM_MIN - x) * RUBBER); }
    if (reduced) x = clamp(Math.round(x), BPM_MIN, BPM_MAX);
    S.x = x; const now = performance.now(); drag.hist.push([now, x]);
    while (drag.hist.length > 2 && now - drag.hist[0][0] > VEL_WINDOW_MS) drag.hist.shift();
  });
  const release = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dt = performance.now() - drag.t0, d = drag;
    drag = null;
    if (d.moved < TAP_PX && dt < TAP_MS) { springTo(d.x0, 0); if (e.type === 'pointerup') toggle(); return; }
    if (reduced) { S.target = clamp(Math.round(S.x), BPM_MIN, BPM_MAX); S.x = S.target; S.mode = 'rest'; return; }
    // least-squares slope over the last 80 ms
    const h = d.hist, n = h.length; let v = 0;
    if (n >= 2) { let st = 0, sx = 0, stt = 0, stx = 0; const t0 = h[0][0]; for (const [t, x] of h) { const tt = (t - t0) / 1000; st += tt; sx += x; stt += tt * tt; stx += tt * x; } const den = n * stt - st * st; v = den > 1e-9 ? (n * stx - st * sx) / den : 0; }
    if (performance.now() - h[n - 1][0] > VEL_WINDOW_MS) v = 0;
    v = clamp(v, -INERTIA_VMAX, INERTIA_VMAX); if (Math.abs(v) < INERTIA_VMIN) v = 0;
    if (S.x > BPM_MAX || S.x < BPM_MIN || v === 0) springTo(clamp(S.x, BPM_MIN, BPM_MAX), 0);
    else { S.v = v; S.mode = 'inertia'; }
  };
  on(face, 'pointerup', release); on(face, 'pointercancel', release);
  on(face, 'wheel', e => {
    e.preventDefault(); unlock(); endDemo(); if (S.entry) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const dy = (e.deltaY || e.deltaX) * k, unit = e.shiftKey ? WHEEL_UNITS_SHIFT : WHEEL_UNITS, mult = e.shiftKey ? 10 : 1;
    wheelAcc += -dy;
    while (Math.abs(wheelAcc) >= unit) { const s = Math.sign(wheelAcc); wheelAcc -= s * unit; jump(s * mult); }
    clearTimeout(wheelTimer); if (destroyed) return; wheelTimer = setTimeout(() => { wheelAcc = 0; if (S.mode !== 'tween') springTo(S.mode === 'spring' ? S.target : S.x); }, WHEEL_SETTLE_MS);
  }, { passive: false });
  on(dial, 'keydown', e => {
    unlock(); endDemo(); if (S.entry) return;
    const big = e.shiftKey ? 10 : 1; let d = null;
    switch (e.key) {
      case 'ArrowUp': case 'ArrowRight': d = big; break;
      case 'ArrowDown': case 'ArrowLeft': d = -big; break;
      case 'PageUp': d = 10; break; case 'PageDown': d = -10; break;
      case 'Home': d = BPM_MIN - Math.round(S.mode === 'rest' ? S.x : S.target); break;
      case 'End': d = BPM_MAX - Math.round(S.mode === 'rest' ? S.x : S.target); break;
      case ' ': case 'Enter': e.preventDefault(); toggle(); return;
    }
    if (d !== null) { e.preventDefault(); jump(d); }
  });
  on(runBtn, 'click', () => { unlock(); endDemo(); toggle(); });
  on(soundBtn, 'click', () => {
    soundOn = !soundOn; soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.querySelector('b').textContent = soundOn ? 'On' : 'Off';
    if (ctx) { const g = chain.master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(soundOn ? 1 : 0, t + 0.02); }
  });
  on(window, 'keydown', () => unlock(), { once: true });
  on(mqReduce, 'change', e => { if (!rec && !og) { reduced = e.matches; fadeFrom = null; } });

  // ---------- live frame ----------
  let lastNow = 0, ariaAt = 0, ariaVal = -1;
  function frameLive(now) {
    const dt = clamp((now - (lastNow || now)) / 1000, 0, 0.05); lastNow = now;
    let dr;
    if (S.entry) {
      const e = S.entry, t = now - e.t0;
      dr = e.from.map((f, i) => { const p = clamp((t - ENTRY.stagger[i]) / ENTRY.ms, 0, 1); return f + (e.to[i] - f) * easeEntry(p); });
      if (t >= ENTRY.ms + Math.max(...ENTRY.stagger)) dr = drums(S.x);
      if (t >= ENTRY.ms + Math.max(...ENTRY.stagger)) {
        S.entry = null; host.classList.add('tp-settled'); prevDrums = drums(S.x); drumVel = [0, 0, 0];
        visBeats = [{ t: now + LAMP.rise, accent: true, interval: 1e9 }];
        if (!fine && !reduced) { S.mode = 'demo'; S.demo = { t0: now + 400 }; }
      }
    } else {
      stepPhysics(dt || 1 / 60, now);
      if (S.mode === 'demo') {
        const r = Math.round(S.x), last = visBeats[visBeats.length - 1];
        if (!last || now >= last.t) { const iv = 60000 / clamp(r, BPM_MIN, BPM_MAX); visBeats.push({ t: (last && now - last.t < iv ? last.t : now) + iv, accent: (S.demo.n = (S.demo.n || 0) + 1) % 4 === 0, interval: iv }); if (visBeats.length > 4) visBeats.shift(); }
      }
      const r = Math.round(S.x);
      if (r !== prevRound) {
        if (r >= BPM_MIN && r <= BPM_MAX && prevRound >= BPM_MIN && prevRound <= BPM_MAX && S.mode !== 'demo') click(Math.abs(S.v));
        if (reduced) { fadeFrom = drums(prevRound); fadeAt = now; }
        prevRound = r;
      }
      dr = drums(reduced ? clamp(r, BPM_MIN, BPM_MAX) : S.x);
    }
    // per-drum surface speed for blur
    for (let i = 0; i < 3; i++) { const v = dt > 0 ? (dr[i] - prevDrums[i]) / dt : 0; drumVel[i] = drumVel[i] * 0.4 + v * 0.6; }
    prevDrums = dr;
    let samples, weights, fade = [0, 0, 0];
    if (reduced) {
      const a = fadeFrom ? clamp((now - fadeAt) / 120, 0, 1) : 1;
      samples = a < 1 ? [fadeFrom, dr] : [dr]; weights = a < 1 ? [1 - a, a] : [1];
    } else {
      const spans = drumVel.map(v => clamp(Math.abs(v) * PITCH / 60, 0, BLUR_MAX) / PITCH);
      if (Math.max(...spans) * PITCH < 0.25) { samples = [dr]; weights = [1]; }
      else {
        samples = []; weights = [];
        for (let k = 0; k < BLUR_SAMPLES; k++) { const f = k / (BLUR_SAMPLES - 1) - 0.5; samples.push(dr.map((p, i) => p - f * spans[i] * Math.sign(drumVel[i]))); weights.push(1 / BLUR_SAMPLES); }
      }
      fade = drumVel.map(v => 0.35 * smooth(1000, 3000, Math.abs(v) * PITCH * u));
    }
    // lamp
    let L = LAMP.floor;
    const tA = ctx ? (ctx.currentTime - latency()) * 1000 : 0;
    const la = ctx ? lampLevel(tA, audioBeats, reduced) : LAMP.floor, lv = lampLevel(now, visBeats, reduced);
    L = Math.max(la, lv);
    paint(samples, weights, fade, L); paintLamp(L, !reduced);
    // aria, at most every 150 ms
    const bpm = clamp(Math.round(S.x), BPM_MIN, BPM_MAX);
    if (bpm !== ariaVal && now - ariaAt > 150 && !S.entry) { ariaAt = now; ariaVal = bpm; dial.setAttribute('aria-valuenow', bpm); dial.setAttribute('aria-valuetext', `${bpm} BPM`); live.textContent = `${bpm} BPM`; }
    frame(frameLive);
  }

  // ---------- boot ----------
  let resolveReady; const ready = new Promise(r => (resolveReady = r));
  (async () => {
    try { await document.fonts.load(`500 80px ${FAMILY}`); await document.fonts.load(`600 13px ${FAMILY}`); await document.fonts.ready; } catch (e) {}
    if (destroyed) return;
    layout();
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => layout()); ro.observe(host); offs.push(() => ro.disconnect()); }
    else on(window, 'resize', layout);
    if (rec || og) {
      host.classList.add('tp-settled', 'tp-still');
      recStep(0);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      stage.classList.add('tp-ready'); if (rec) window.__tempoReady = true; resolveReady();
      return;
    }
    const start = reduced ? drums(BPM_DEFAULT) : [0, 4, 0];
    if (!reduced) S.entry = { t0: 0, from: start, to: [1, 12, 18] };
    else host.classList.add('tp-settled');
    paint([start], [1], [0, 0, 0], LAMP.floor); paintLamp(LAMP.floor);
    frame(now => {
      stage.classList.add('tp-ready');
      if (S.entry) S.entry.t0 = now; else visBeats = [{ t: now + LAMP.rise, accent: true, interval: 1e9 }];
      lastNow = now; frame(frameLive); resolveReady();
    });
  })();

  const api = {
    fps: REC.fps, frames: REC.frames, durationMs: REC.ms, ready,
    step: n => recStep(n),
    state: n => (n == null ? { x: S.x, bpm: clamp(Math.round(S.x), BPM_MIN, BPM_MAX), mode: S.mode, running: S.running } : recState(n)),
    events: () => recEvents(),
    renderAudio: opts => renderLoopAudio(opts),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf); clearInterval(schedTimer); clearTimeout(wheelTimer);
      if (ctx) { for (const s of scheduled) s.nodes.forEach(n => { try { n.stop(); n.disconnect(); } catch (e) {} }); ctx.close().catch(() => {}); ctx = null; }
      offs.splice(0).forEach(f => f());
      if (gl) gl.release();
      host.remove();
      if (rec) window.__tempoReady = false;
    },
    async downloadAudio(name = 'tempo.wav') { const b = await renderLoopAudio(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return b; }
  };
  return api;
}
