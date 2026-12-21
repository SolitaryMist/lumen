// Lumen 018 · String — a taut wire is the range control.
// Press the wire to choose a place, draw it into an arc, let go: the wire rings and the value settles as the tone fades.
// Shape: closed-form modal solution of the damped 1D wave equation (8 modes). Tone: Karplus-Strong, made in code.

// ---------- editable constants (from the 018 design spec) ----------
export const LAND = {
  bw: 720, bh: 432, br: 28,
  panel: { x: 52, y: 96, w: 616, h: 224, r: 22 },
  wire: { x0: 100, x1: 620, y: 208 }, anchor: { w: 12, h: 40, r: 3 },
  tick: { y0: 292, y1: 300 }, read: { x: 76, base: 136, size: 36 }, note: { x: 644, base: 136 },
  edge: 28, amp: 1, gaugeInU: true,
};
export const PORT = {
  bw: 360, bh: 440, br: 24,
  panel: { x: 20, y: 108, w: 320, h: 200, r: 20 },
  wire: { x0: 50, x1: 310, y: 208 }, anchor: { w: 12, h: 40, r: 3 },
  tick: { y0: 280, y1: 288 }, read: { x: 36, base: 142, size: 28 }, note: { x: 324, base: 142 },
  edge: 24, amp: 0.6, gaugeInU: false,
};
export const COLOR = {
  page: '#0B0B0C', body: '#16171A',
  panelTop: [42, 44, 48], panelBot: [27, 29, 32], band: 5,
  hi: [244, 246, 248], wire: [181, 187, 194], dark: [93, 99, 107],
  echo: [181, 187, 194], env: [174, 180, 187],
  anchor: '#33363B', tickIdle: [75, 78, 84], tickOn: [164, 168, 174],
  amber: '#FFB547', amberRGB: [255, 181, 71],
  text: '#E8E6E1', muted: '#8A8A8A', statusIdle: '#4B4E54', statusOn: '#B9B6B0',
};
export const PHYS = {
  modes: 8, f1: 1.5, t60: 2.8,            // visual fundamental (Hz) and shared decay (s)
  sigmaStep: 0.5,                        // sigma_n = sigma_1 (1 + 0.5 (n - 1))
  rest: 0.35,                            // u, below this the wire is still
  mute: 25,                              // 1/s, extra decay when the wire is pressed again
  hMax: 40, hMin: 14,                    // u (landscape), deflection limits
  gauge: 3,                              // wire width: 3u landscape, 3 CSS px portrait
};
export const TRAIL = { echoes: 14, gapMs: 16, a0: 0.26, k: 0.74, envA: 0.16, stripPx: 2, envFade: [0.5, 0.8] };
export const GLINT = { amp: 0.35, theta: 0.35, width: 0.22, base: 0.7, stops: 48 };
export const PULL = { delay: 0.1, dur: 0.26, ease: [0.2, 0, 0, 1], follow: 0.03 };
export const DOTMOVE = { press: 0.26, key: 0.18, ease: [0.45, 0, 0.2, 1] };
export const DOT = { d: 8, glow: 18 };
export const READ = { wobble: 3 };
export const TICKMS = 120;
export const STATUS = { ms: 160, hold: 0.24 };
export const REDUCED = { ms: 200 };
export const SOUND = {
  sr: 48000, len: 3.2, t60: 2.8,
  notes: [['A2', 110.00], ['C3', 130.81], ['D3', 146.83], ['E3', 164.81], ['G3', 196.00], ['A3', 220.00], ['C4', 261.63], ['D4', 293.66], ['E4', 329.63], ['G4', 392.00], ['A4', 440.00]],
  dbLo: -26, dbHi: -23, tickDb: -40, tickMs: 30, tickGap: 0.06, clickDb: -40, ramp: 0.02, muteS: 0.04,
};
// 7.5 s script (loop time, s): press, release, value, h (u)
export const SCRIPT = [
  { tp: 1.96, tr: 2.32, v: 28, h: -34 },
  { tp: 4.46, tr: 4.82, v: 90, h: 28 },
  { tp: 6.96, tr: 7.32, v: 62, h: 40 },
];
export const LOOP = 7.5, DT = 1 / 240;

// ---------- helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };
const TAU = Math.PI * 2;
const mod = (a, b) => ((a % b) + b) % b;
export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = s => ((ax * s + bx) * s + cx) * s, Y = s => ((ay * s + by) * s + cy) * s, dX = s => (3 * ax * s + 2 * bx) * s + cx;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let s = x; for (let i = 0; i < 6; i++) { const d = dX(s); if (Math.abs(d) < 1e-6) break; s -= (X(s) - x) / d; } return Y(clamp(s, 0, 1)); };
}
const easePull = bezier(...PULL.ease), easeDot = bezier(...DOTMOVE.ease);
const stepOf = v => clamp(Math.round(v / 10), 0, 10);
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(4) + ')';

// ---------- modes ----------
const NM = PHYS.modes, NP = 160;
const SINP = Array.from({ length: NM }, (_, n) => Float32Array.from({ length: NP + 1 }, (_, i) => Math.sin((n + 1) * Math.PI * i / NP)));
const SIG1 = Math.log(1000) / PHYS.t60;
const SIG = Float32Array.from({ length: NM }, (_, n) => SIG1 * (1 + PHYS.sigmaStep * n));
const OMD = Float32Array.from({ length: NM }, (_, n) => { const w = TAU * PHYS.f1 * (n + 1); return Math.sqrt(w * w - SIG[n] * SIG[n]); });
// triangle at a, depth h, scaled so the 8-mode sum meets the pointer exactly
export function modesOf(a, h) {
  const aa = clamp(a, 0.03, 0.97), b = new Float32Array(NM); let s = 0;
  for (let n = 1; n <= NM; n++) { b[n - 1] = 2 * Math.sin(n * Math.PI * aa) / (n * n * Math.PI * Math.PI * aa * (1 - aa)); s += b[n - 1] * Math.sin(n * Math.PI * aa); }
  const k = Math.abs(s) > 1e-9 ? h / s : 0; for (let n = 0; n < NM; n++) b[n] *= k;
  return b;
}
function ringFactor(r, t, n) {
  const s = t - r.t0; if (s < 0) return 0;
  const m = r.tm === Infinity ? 1 : Math.exp(-PHYS.mute * Math.max(0, t - r.tm));
  if (r.reduced) return (1 - sstep(0, 1, s / (REDUCED.ms / 1000))) * m;
  return Math.exp(-SIG[n] * s) * (Math.cos(OMD[n] * s) + (SIG[n] / OMD[n]) * Math.sin(OMD[n] * s)) * m;
}
function ringEnv(r, t) {
  const s = t - r.t0; if (s < 0) return Infinity;
  if (r.reduced) return s < REDUCED.ms / 1000 ? Infinity : 0;
  const m = r.tm === Infinity ? 1 : Math.exp(-PHYS.mute * Math.max(0, t - r.tm));
  let e = 0; for (let n = 0; n < NM; n++) e += Math.abs(r.b[n]) * Math.exp(-SIG[n] * s); return e * m;
}

// ---------- Karplus-Strong ----------
function xorshift(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 * 2 - 1; }; }
export function ksBase(sr, f, k) {
  const len = Math.round(sr * SOUND.len), y = new Float32Array(len);
  const N = sr / f - 0.5, Ni = Math.floor(N), fr = N - Ni, C = (1 - fr) / (1 + fr), rho = Math.pow(10, -3 / (SOUND.t60 * f));
  const ae = clamp(k / 10, 0.12, 0.5), rnd = xorshift(0x018 + k), exc = new Float32Array(Ni);
  let mean = 0; for (let i = 0; i < Ni; i++) { const x = i / Ni; exc[i] = x < ae ? x / ae : (1 - x) / (1 - ae); mean += exc[i]; }
  mean /= Ni; let pk = 0; for (let i = 0; i < Ni; i++) { exc[i] -= mean; pk = Math.max(pk, Math.abs(exc[i])); }
  mean = 0; for (let i = 0; i < Ni; i++) { exc[i] = exc[i] / pk * 0.75 + rnd() * 0.25; mean += exc[i]; }
  mean /= Ni; for (let i = 0; i < Ni; i++) y[i] = exc[i] - mean;
  let ax = 0, ay = 0;
  for (let n = Ni; n < len; n++) { const a = 0.5 * (y[n - Ni] + (n - Ni - 1 >= 0 ? y[n - Ni - 1] : 0)); const v = C * a + ax - C * ay; ax = a; ay = v; y[n] = rho * v; }
  return y;
}
// per strike: one-pole low-pass, 30 Hz DC filter, gain to the target peak, static soft clip
export function strikeSamples(base, sr, hU) {
  const fc = 3500 + 90 * hU, al = 1 - Math.exp(-TAU * fc / sr), R = 1 - TAU * 30 / sr, out = new Float32Array(base.length);
  let lp = 0, x1 = 0, y1 = 0, pk = 0;
  for (let n = 0; n < base.length; n++) { lp += al * (base[n] - lp); const y = lp - x1 + R * y1; x1 = lp; y1 = y; out[n] = y; pk = Math.max(pk, Math.abs(y)); }
  const db = SOUND.dbLo + (SOUND.dbHi - SOUND.dbLo) * clamp((hU - 14) / 26, 0, 1), th = Math.tanh(1.2), g = Math.atanh(Math.pow(10, db / 20) * th) / 1.2 / (pk || 1);
  const fade = Math.round(sr * 0.05);
  for (let n = 0; n < out.length; n++) { let v = Math.tanh(1.2 * out[n] * g) / th; if (n > out.length - fade) v *= (out.length - n) / fade; out[n] = v; }
  return out;
}

// ---------- mount ----------
export function mountString(host, opts = {}) {
  const still = !!(opts.og || opts.rec || opts.card), demoQ = !!opts.demo;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = !still && matchMedia('(hover: none)').matches;
  const soundBtn = opts.soundEl;
  const offs = []; const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs[offs.length] = () => el.removeEventListener(ev, fn, o); };

  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try { if (typeof FontFace === 'function' && document.fonts) { const ff = new FontFace('Inter Var', 'url(' + new URL('./inter-var.woff2', import.meta.url).href + ')', { weight: '100 900' }); document.fonts.add(ff); fontReady = ff.load().catch(() => {}); } } catch (e) {}
  const css = document.createElement('style');
  css.textContent =
    '.sg{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.sg.sg-in{opacity:1}' +
    '.sg-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.6),0 24px 48px -18px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.4)}' +
    '.sg-panel{position:absolute;overflow:hidden;touch-action:none}' +
    '.sg-panel canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.sg-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1}' +
    '.sg-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
    '.sg-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.sg-no{font-size:13px;color:' + COLOR.muted + '}' +
    '.sg-read{font-weight:500;color:' + COLOR.text + ';font-variant-numeric:tabular-nums}' +
    '.sg-note{font-size:13px;color:' + COLOR.muted + ';text-align:right}' +
    '.sg-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.statusIdle + ';transition:background-color 160ms ease}' +
    '.sg-status.on{background:' + COLOR.statusOn + '}' +
    '.sg-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
    '.sg-input{position:absolute;margin:0;padding:0;opacity:0;pointer-events:none;-webkit-appearance:none;appearance:none;background:none}' +
    '.sg-ring{position:absolute;border-radius:25px;box-shadow:0 0 0 2px rgba(232,230,225,.6);opacity:0;pointer-events:none}' +
    '.sg-input:focus-visible ~ .sg-ring{opacity:1}' +
    'body.og .sg-hint{display:none}';
  host.appendChild(css);
  const root = document.createElement('div'); root.className = 'sg';
  const mk = (cls, parent, txt, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; if (txt) e.textContent = txt; (parent || root).appendChild(e); return e; };
  const body = mk('sg-body');
  const panel = mk('sg-panel', body); const canvas = document.createElement('canvas'); panel.appendChild(canvas);
  const brand = mk('sg-t sg-brand', body, 'LUMEN'), name = mk('sg-t sg-name', body, 'String'), no = mk('sg-t sg-no', body, 'N\u00BA 018');
  const status = mk('sg-status', body);
  const read = mk('sg-t sg-read', body), note = mk('sg-t sg-note', body);
  const input = mk('sg-input', body, '', 'input');
  input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1'; input.setAttribute('aria-label', 'Value');
  const ring = mk('sg-ring', body);
  const hint = mk('sg-hint', root, 'Press the wire, then let go');
  host.appendChild(root);
  const g = canvas.getContext('2d');

  // grain tiles (static)
  function grainURL(size, alpha, seed) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), r = xorshift(seed);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() > 0 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.round(255 * alpha * Math.abs(r())); }
    x.putImageData(im, 0, 0); return c.toDataURL();
  }
  const grain = grainURL(128, 0.045, 0x18);
  if (opts.page) { document.documentElement.style.background = COLOR.page + ' url(' + grain + ')'; document.body.style.background = 'transparent'; }
  body.style.backgroundImage = 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 42%), linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.03) 34%, transparent 48%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.25), transparent 60%), url(' + grain + ')';

  // ---------- layout ----------
  let Ly = LAND, u = 1, dpr = 1, gauge = 3, bg = null, profile = null, bodyRect = null;
  const BASE = 0.864;
  function place(el, x, base, size) { el.style.fontSize = size + 'px'; el.style.left = (x * u) + 'px'; el.style.top = (base * u - BASE * size) + 'px'; }
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    Ly = (vw < 600 && vh > vw) ? PORT : LAND;
    u = Math.min((vh * 0.8) / Ly.bh, (vw * 0.92) / Ly.bw);
    dpr = Math.min(2, devicePixelRatio || 1);
    gauge = Ly.gaugeInU ? PHYS.gauge : PHYS.gauge / u;
    const bw = Ly.bw * u, bh = Ly.bh * u, left = (vw - bw) / 2, top = (vh - bh) / 2;
    Object.assign(body.style, { left: left + 'px', top: top + 'px', width: bw + 'px', height: bh + 'px', borderRadius: (Ly.br * u) + 'px', backgroundSize: 'auto, auto, auto, 128px 128px' });
    const P = Ly.panel;
    Object.assign(panel.style, { left: P.x * u + 'px', top: P.y * u + 'px', width: P.w * u + 'px', height: P.h * u + 'px', borderRadius: P.r * u + 'px' });
    Object.assign(input.style, { left: P.x * u + 'px', top: P.y * u + 'px', width: P.w * u + 'px', height: P.h * u + 'px' });
    Object.assign(ring.style, { left: P.x * u - 3 + 'px', top: P.y * u - 3 + 'px', width: P.w * u + 6 + 'px', height: P.h * u + 6 + 'px', borderRadius: (P.r * u + 3) + 'px' });
    canvas.width = Math.round(P.w * u * dpr); canvas.height = Math.round(P.h * u * dpr);
    const e = Ly.edge;
    brand.style.left = e * u + 'px'; brand.style.top = e * u + 'px';
    const nfs = clamp(32 * u, 22, 32);
    place(name, e, Ly.bh - e, nfs);
    no.style.right = e * u + 'px'; no.style.left = 'auto'; no.style.top = ((Ly.bh - e) * u - BASE * 13) + 'px';
    const rs = Ly.read.size * u; place(read, Ly.read.x, Ly.read.base, rs);
    note.style.right = ((Ly.bw - Ly.note.x) * u) + 'px'; note.style.left = 'auto'; note.style.top = (Ly.note.base * u - BASE * 13) + 'px';
    const nw = name.getBoundingClientRect().width;
    status.style.left = (e * u + nw + 14 * u) + 'px'; status.style.top = ((Ly.bh - e - 11) * u) + 'px';
    hint.style.top = (top + bh + 24) + 'px';
    bodyRect = { left, top };
    paintPanel(); makeProfile();
  }
  // static panel: gradient, centre light band, top inner shade, +-1 dither
  function paintPanel() {
    const P = Ly.panel, W = canvas.width, H = canvas.height, k = u * dpr;
    bg = document.createElement('canvas'); bg.width = W; bg.height = H; const b = bg.getContext('2d');
    const im = b.createImageData(W, H), d = im.data, rnd = xorshift(0x0180);
    const T = COLOR.panelTop, Bt = COLOR.panelBot, wy = Ly.wire.y - P.y;
    for (let y = 0; y < H; y++) {
      const yu = y / k, f = yu / P.h, shade = 1 - 0.45 * Math.exp(-yu / 6);
      const band = COLOR.band * Math.max(0, 1 - Math.abs(yu - wy) / 40);
      for (let x = 0; x < W; x++) {
        const xu = x / k, win = sstep(P.r, P.r + 46, xu) * sstep(P.r, P.r + 46, P.w - xu);
        const i = (y * W + x) * 4, n = Math.round(rnd() * 1.0);
        for (let c = 0; c < 3; c++) d[i + c] = clamp(Math.round((T[c] + (Bt[c] - T[c]) * f + band * win) * shade) + n, 0, 255);
        d[i + 3] = 255;
      }
    }
    b.putImageData(im, 0, 0);
  }
  function makeProfile() {
    profile = document.createElement('canvas'); profile.width = 1; profile.height = 256; const p = profile.getContext('2d');
    const gr = p.createLinearGradient(0, 0, 0, 256), c = COLOR.env, A = TRAIL.envA;
    const st = [[-1, 0], [-0.96, 1], [-0.8, 0.55], [-0.45, 0.3], [0, 0.24], [0.45, 0.3], [0.8, 0.55], [0.96, 1], [1, 0]];
    for (const [r, a] of st) gr.addColorStop((r + 1) / 2, rgba(c, a * A));
    p.fillStyle = gr; p.fillRect(0, 0, 1, 256);
  }

  // ---------- engine ----------
  const HN = 96; // must cover echoes x gap (14 x 16 ms = 54 steps at 240 Hz)
  const E = {
    t: 0, rings: [], hold: null, dotA: 0.62, dotAnim: null, value: 62, wobble: 0,
    hist: Array.from({ length: HN }, () => new Float32Array(NP + 1)), histN: 0, histHead: 0,
    ticks: new Float32Array(11), status: false, settleAt: -1, script: false, scriptSilent: false, events: [],
  };
  E.ticks[stepOf(62)] = 1;
  const U = new Float32Array(NP + 1);
  function hScale() { return Ly.amp; }
  function shapeAt(t, out) {
    out.fill(0);
    for (const r of E.rings) { for (let n = 0; n < NM; n++) { const c = r.b[n] * ringFactor(r, t, n); if (c === 0) continue; const S = SINP[n]; for (let i = 0; i <= NP; i++) out[i] += c * S[i]; } }
    const h = E.hold; if (h && h.b) for (let n = 0; n < NM; n++) { const c = h.b[n]; const S = SINP[n]; for (let i = 0; i <= NP; i++) out[i] += c * S[i]; }
  }
  const uAt = (arr, a) => { const f = clamp(a, 0, 1) * NP, i = Math.min(NP - 1, Math.floor(f)), r = f - i; return arr[i] * (1 - r) + arr[i + 1] * r; };
  function record() { const slot = E.hist[E.histHead]; slot.set(U); E.histHead = (E.histHead + 1) % HN; E.histN = Math.min(HN, E.histN + 1); }
  function histAt(stepsBack, out) {
    const sb = Math.min(stepsBack, E.histN - 1); if (sb < 0) { out.set(U); return; }
    const i0 = Math.floor(sb), f = sb - i0, i1 = Math.min(E.histN - 1, i0 + 1);
    const A = E.hist[mod(E.histHead - 1 - i0, HN)], B = E.hist[mod(E.histHead - 1 - i1, HN)];
    for (let i = 0; i <= NP; i++) out[i] = A[i] * (1 - f) + B[i] * f;
  }
  function dotTo(a, dur) { E.dotAnim = { from: E.dotA, to: a, t0: E.t, dur }; }
  function press(a, h, src) {
    for (const r of E.rings) if (r.tm === Infinity) r.tm = E.t;
    if (src !== 'script' || !E.scriptSilent) muteVoices();
    E.hold = { a, target: h, lp: h, t0: E.t, d: 0, b: null, lastStep: stepOf(Math.round(a * 100)) };
    dotTo(a, DOTMOVE.press); setStatus(true);
  }
  function move(a, h) {
    const H = E.hold; if (!H) return; H.a = a; H.target = h;
    if (E.dotAnim) E.dotAnim.to = a;
    const s = stepOf(Math.round(a * 100)); if (s !== H.lastStep) { H.lastStep = s; tick(s); }
  }
  function release(src) {
    const H = E.hold; if (!H) return; E.hold = null;
    const r = { t0: E.t, a: H.a, h: H.d, b: modesOf(H.a, H.d), tm: Infinity, reduced };
    E.rings[E.rings.length] = r;
    E.value = Math.round(H.a * 100); syncAria(); E.settleAt = -1;
    E.events[E.events.length] = { tMs: Math.round(E.t * 1000), type: 'strike', value: E.value };
    if (!(src === 'script' && E.scriptSilent)) strike(stepOf(E.value), Math.abs(H.d) / hScale(), H.a);
  }
  function advance(dt) {
    const t0 = E.t; E.t += dt;
    if (E.script) runScript(t0, E.t);
    const H = E.hold;
    if (H) {
      H.lp += (H.target - H.lp) * (1 - Math.exp(-dt / PULL.follow));
      const p = easePull(clamp((E.t - H.t0 - PULL.delay) / PULL.dur, 0, 1));
      H.d = H.lp * p; H.b = modesOf(H.a, H.d);
    }
    if (E.dotAnim) { const q = clamp((E.t - E.dotAnim.t0) / E.dotAnim.dur, 0, 1); E.dotA = E.dotAnim.from + (E.dotAnim.to - E.dotAnim.from) * easeDot(q); if (q >= 1) E.dotAnim = null; }
    else if (H) E.dotA = H.a;
    // drop finished rings
    let w = 0; for (const r of E.rings) if (ringEnv(r, E.t) >= PHYS.rest) E.rings[w++] = r; E.rings.length = w;
    if (!H && !w && E.status && E.settleAt < 0) E.settleAt = E.t;
    if (E.settleAt >= 0 && E.t - E.settleAt >= STATUS.hold) { setStatus(false); E.settleAt = -1; }
    const cur = stepOf((H ? H.a : E.dotA) * 100);
    for (let k = 0; k <= 10; k++) { const tg = k === cur ? 1 : 0; const s = dt / (TICKMS / 1000); E.ticks[k] += clamp(tg - E.ticks[k], -s, s); }
    shapeAt(E.t, U); record();
  }
  // script events in loop time
  function runScript(ta, tb) {
    for (const s of SCRIPT) for (const [tt, kind] of [[s.tp, 'press'], [s.tr, 'release']]) {
      const m = Math.floor((tb - tt) / LOOP), te = tt + m * LOOP;
      if (te > ta && te <= tb) {
        if (kind === 'press') { E.events[E.events.length] = { tMs: Math.round(te * 1000), type: 'press', value: s.v }; press(s.v / 100, s.h * hScale(), 'script'); }
        else release('script');
      }
    }
  }

  // ---------- draw ----------
  const ECHO = new Float32Array(NP + 1), GK = new Float32Array(NP + 1);
  function ribbon(arr, off, w, style) {
    const W = Ly.wire, L = W.x1 - W.x0; g.beginPath();
    for (let i = 0; i <= NP; i++) { const X = W.x0 + L * i / NP, Y = W.y + arr[i] + off - w / 2; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
    for (let i = NP; i >= 0; i--) g.lineTo(W.x0 + L * i / NP, W.y + arr[i] + off + w / 2);
    g.closePath(); g.fillStyle = style; g.fill();
  }
  function rrect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function draw() {
    const P = Ly.panel, W = Ly.wire, L = W.x1 - W.x0, k = u * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.drawImage(bg, 0, 0);
    g.setTransform(k, 0, 0, k, -P.x * k, -P.y * k);
    // ticks
    for (let i = 0; i <= 10; i++) { const m = E.ticks[i], c = COLOR.tickIdle.map((v, j) => Math.round(v + (COLOR.tickOn[j] - v) * m)); g.fillStyle = 'rgb(' + c + ')'; g.fillRect(W.x0 + L * i / 10 - 0.5, Ly.tick.y0, 1, Ly.tick.y1 - Ly.tick.y0); }
    // envelope band: fundamental + second mode of the latest ring, one 2 px column at a time
    const last = E.rings[E.rings.length - 1];
    if (last && !last.reduced && !reduced) {
      const s = E.t - last.t0, m = last.tm === Infinity ? 1 : Math.exp(-PHYS.mute * Math.max(0, E.t - last.tm));
      const e1 = Math.abs(last.b[0] * Math.exp(-SIG[0] * s)) * m, e2 = Math.abs(last.b[1] * Math.exp(-SIG[1] * s)) * m;
      const fadeA = sstep(TRAIL.envFade[0], TRAIL.envFade[1], e1 + e2);
      if (fadeA > 0) {
        g.globalAlpha = fadeA; const sw = TRAIL.stripPx / u;
        for (let X = 0; X < L; X += sw) { const x = (X + sw / 2) / L, Ev = e1 * Math.abs(Math.sin(Math.PI * x)) + e2 * Math.abs(Math.sin(2 * Math.PI * x)); if (Ev < 0.05) continue; g.drawImage(profile, W.x0 + X, W.y - Ev, sw + 0.02, 2 * Ev); }
        g.globalAlpha = 1;
      }
    }
    // echo wires: the shape 24 ms, 48 ms, ... ago
    if (!reduced && (E.rings.length || E.hold)) {
      const per = TRAIL.gapMs / 1000 / DT;
      for (let j = TRAIL.echoes; j >= 1; j--) { histAt(per * j, ECHO); ribbon(ECHO, 0, gauge, rgba(COLOR.echo, TRAIL.a0 * Math.pow(TRAIL.k, j - 1))); }
    }
    // cast shadow (layered, no blur filter)
    for (const [w, a] of [[gauge + 10, 0.06], [gauge + 6, 0.08], [gauge + 2, 0.12]]) ribbon(U, 7, w, 'rgba(0,0,0,' + a + ')');
    // anchors
    const An = Ly.anchor;
    for (const x of [W.x0 - An.w, W.x1]) {
      for (const [gr, a] of [[4, 0.10], [2, 0.14]]) { g.fillStyle = 'rgba(0,0,0,' + a + ')'; rrect(x - gr / 2, W.y - An.h / 2 + 4 - gr / 2, An.w + gr, An.h + gr, An.r + gr / 2); g.fill(); }
      g.fillStyle = COLOR.anchor; rrect(x, W.y - An.h / 2, An.w, An.h, An.r); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.07)'; rrect(x + 1, W.y - An.h / 2 + 1, An.w - 2, 3, 1.5); g.fill();
    }
    // wire: body (darker towards the anchors), dark lower edge, highlight line with the bend glint
    const lg = g.createLinearGradient(W.x0, 0, W.x1, 0);
    lg.addColorStop(0, rgba(COLOR.dark, 1)); lg.addColorStop(0.12, rgba(COLOR.wire, 1)); lg.addColorStop(0.88, rgba(COLOR.wire, 1)); lg.addColorStop(1, rgba(COLOR.dark, 1));
    ribbon(U, 0, gauge, lg);
    ribbon(U, gauge * 0.325, gauge * 0.35, rgba(COLOR.dark, 1));
    const dx = L / NP, hg = g.createLinearGradient(W.x0, 0, W.x1, 0), S = GLINT.stops;
    for (let j = 0; j <= S; j++) {
      const i = Math.round(j / S * NP), sl = (U[Math.min(NP, i + 1)] - U[Math.max(0, i - 1)]) / ((Math.min(NP, i + 1) - Math.max(0, i - 1)) * dx);
      const th = Math.atan(sl), gl = GLINT.amp * Math.exp(-(((th - GLINT.theta) / GLINT.width) ** 2));
      hg.addColorStop(j / S, rgba(COLOR.hi, Math.min(1, GLINT.base + gl)));
    }
    ribbon(U, -gauge * 0.375, gauge * 0.25, hg);
    // amber: the one value marker, riding the wire
    const dX = W.x0 + L * E.dotA, dY = W.y + uAt(U, E.dotA), R = DOT.glow;
    const gw = g.createRadialGradient(dX, dY, 0, dX, dY, R), a = COLOR.amberRGB;
    gw.addColorStop(0, rgba(a, 0.22)); gw.addColorStop(0.6, rgba(a, 0.08)); gw.addColorStop(1, rgba(a, 0));
    g.fillStyle = gw; g.beginPath(); g.arc(dX, dY, R, 0, TAU); g.fill();
    g.fillStyle = COLOR.amber; g.beginPath(); g.arc(dX, dY, DOT.d / 2, 0, TAU); g.fill();
    // readout and note name
    let v;
    if (E.hold) v = Math.round(E.hold.a * 100);
    else if (last && !last.reduced && !reduced) { const s = E.t - last.t0; v = clamp(Math.round(100 * last.a + READ.wobble * (Math.abs(last.h) / (PHYS.hMax * hScale())) * Math.exp(-SIG[0] * s) * Math.cos(TAU * PHYS.f1 * s)), 0, 100); }
    else v = E.dotAnim ? Math.round(E.dotA * 100) : E.value;
    const txt = String(v); if (read.textContent !== txt) read.textContent = txt;
    const nn = SOUND.notes[stepOf(E.hold ? Math.round(E.hold.a * 100) : E.value)][0]; if (note.textContent !== nn) note.textContent = nn;
  }
  function setStatus(onState) { if (E.status === onState) return; E.status = onState; status.classList.toggle('on', onState); }
  function syncAria() { input.value = String(E.value); input.setAttribute('aria-valuetext', E.value + ', ' + SOUND.notes[stepOf(E.value)][0]); }

  // ---------- sound ----------
  let ctx = null, master = null, soundOn = true, voices = [], bases = null, lastTick = -1;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' }); master = ctx.createGain(); master.gain.value = soundOn ? 1 : 0; master.connect(ctx.destination);
      bases = SOUND.notes.map(([, f], k) => ksBase(ctx.sampleRate, f, k));
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  const audible = () => ctx && ctx.state === 'running';
  function muteVoices() {
    if (!ctx) return; const t = ctx.currentTime;
    for (const v of voices) { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, SOUND.muteS / 4); try { v.src.stop(t + SOUND.muteS * 2); } catch (e) {} }
    voices = [];
  }
  function strike(k, hU, a) {
    if (!audible()) return;
    muteVoices();
    const sr = ctx.sampleRate, data = strikeSamples(bases[k], sr, hU);
    const buf = ctx.createBuffer(1, data.length, sr); buf.copyToChannel(data, 0);
    const src = ctx.createBufferSource(); src.buffer = buf; const gn = ctx.createGain();
    let out = src; if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = 0.6 * (a - 0.5); src.connect(pn); out = pn; }
    out.connect(gn); gn.connect(master); src.start(ctx.currentTime + 0.003);
    const vo = { src, g: gn }; voices[voices.length] = vo; src.onended = () => { voices = voices.filter(x => x !== vo); };
    // release click: 3 ms of band-passed noise
    const nb = ctx.createBuffer(1, Math.round(sr * 0.003), sr), nd = nb.getChannelData(0), rnd = xorshift(0x0180 + k);
    for (let i = 0; i < nd.length; i++) nd[i] = rnd() * (1 - i / nd.length);
    const ns = ctx.createBufferSource(); ns.buffer = nb; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4000; bp.Q.value = 1.2;
    const ng = ctx.createGain(); ng.gain.value = Math.pow(10, SOUND.clickDb / 20) * 2; ns.connect(bp); bp.connect(ng); ng.connect(master); ns.start(ctx.currentTime + 0.002);
  }
  function tick(k) {
    if (!audible() || E.scriptSilent) return; const t = ctx.currentTime; if (t - lastTick < SOUND.tickGap) return; lastTick = t;
    const o = ctx.createOscillator(); o.frequency.value = SOUND.notes[k][1]; const gn = ctx.createGain(), peak = Math.pow(10, SOUND.tickDb / 20), d = SOUND.tickMs / 1000;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(peak, t + 0.002); gn.gain.setTargetAtTime(0, t + 0.002, d / 4);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + d * 2);
  }
  function setSound(v) {
    soundOn = v; if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(soundOn ? 1 : 0, t + SOUND.ramp); }
  }

  // ---------- input ----------
  let raf = 0, lastNow = 0, acc = 0, ptr = null, keyTimer = 0, hinted = false;
  const toBody = e => { const r = body.getBoundingClientRect(); return [(e.clientX - r.left) / u, (e.clientY - r.top) / u]; };
  const aOf = x => clamp((x - Ly.wire.x0) / (Ly.wire.x1 - Ly.wire.x0), 0, 1);
  function hOf(y) { const hm = PHYS.hMax * hScale(), hn = PHYS.hMin * hScale(); let h = clamp(y - Ly.wire.y, -hm, hm); if (Math.abs(h) < hn) h = (h < 0 ? -1 : 1) * hn; return h; }
  function firstGesture() { if (E.script) { E.script = false; E.scriptSilent = false; if (E.hold) { E.hold = null; } } if (!hinted) { hinted = true; hint.style.opacity = '0'; } }
  if (!still) {
    if (soundBtn) on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });
    on(panel, 'pointerdown', e => {
      if (e.button !== 0) return; e.preventDefault();
      ensureAudio(); firstGesture();
      const [x, y] = toBody(e); ptr = e.pointerId; press(aOf(x), hOf(y), 'pointer');
      try { panel.setPointerCapture(e.pointerId); } catch (err) {}
      wake();
    });
    on(panel, 'pointermove', e => { if (ptr !== e.pointerId) return; const [x, y] = toBody(e); move(aOf(x), hOf(y)); });
    const up = e => { if (ptr !== e.pointerId) return; ptr = null; release('pointer'); wake(); };
    on(panel, 'pointerup', up); on(panel, 'pointercancel', up);
    on(input, 'keydown', () => { ensureAudio(); firstGesture(); });
    on(input, 'input', () => {
      const v = clamp(parseInt(input.value, 10) || 0, 0, 100); E.value = v; syncAria();
      dotTo(v / 100, DOTMOVE.key); setStatus(true); E.settleAt = -1; wake();
      clearTimeout(keyTimer);
      keyTimer = setTimeout(() => { press(v / 100, 24 * hScale(), 'key'); setTimeout(() => { release('key'); wake(); }, (PULL.delay + PULL.dur) * 1000); wake(); }, 180);
    });
    on(window, 'resize', () => { layout(); wake(); });
  }
  function frame(now) {
    const el = Math.min(0.1, (now - lastNow) / 1000); lastNow = now; acc += el; let n = 0;
    while (acc >= DT && n < 48) { advance(DT); acc -= DT; n++; }
    if (n === 48) acc = 0;
    draw();
    const busy = E.hold || E.rings.length || E.dotAnim || E.script || E.settleAt >= 0 || E.ticks.some((m, k) => Math.abs(m - (k === stepOf((E.hold ? E.hold.a : E.dotA) * 100) ? 1 : 0)) > 1e-3);
    raf = busy ? requestAnimationFrame(frame) : 0;
  }
  function wake() { if (!raf && !still) { lastNow = performance.now(); raf = requestAnimationFrame(frame); } }

  // deterministic: rebuild the state at time t by running the script from t - 3 s
  function runTo(t) {
    E.rings = []; E.hold = null; E.dotAnim = null; E.histN = 0; E.histHead = 0; E.events = []; E.script = true; E.scriptSilent = true; E.status = false;
    const span = 3.5, t0 = t - span; E.t = t0; E.dotA = 0.9; E.value = 90; E.ticks.fill(0); E.ticks[9] = 1;
    const steps = Math.round(span / DT); for (let i = 0; i < steps; i++) { advance(t0 + (i + 1) * DT - E.t); E.t = t0 + (i + 1) * DT; }
    E.t = t;
  }

  // ---------- boot ----------
  const start = () => {
    layout(); syncAria();
    if (still) {
      runTo(0); draw(); root.classList.add('sg-in');
      window.__stringReady = true;
      return;
    }
    if (reduced) { draw(); root.classList.add('sg-in'); return; }
    if (coarse || demoQ) {
      // run the script from just before segment A (silent until the first gesture unlocks sound, ?demo keeps sound once unlocked)
      E.t = SCRIPT[2].tp - 0.24; E.script = true; E.scriptSilent = !demoQ;
    }
    draw(); root.classList.add('sg-in'); wake();
  };
  let alive = true, readyRes; const ready = new Promise(r => { readyRes = r; });
  fontReady.then(() => { if (!alive) return; start(); readyRes(api); });

  const api = {
    ready: null,
    fps: 30, frames: 225, durationMs: 7500,
    stepTime(t) { runTo(mod(Math.round(t * 240), 1800) / 240); draw(); return { t: E.t }; },
    get value() { return E.value; },
    step(n) { runTo(mod(n, 225) / 30); draw(); return { t: E.t, rings: E.rings.length }; },
    state(n) { runTo(mod(n, 225) / 30); const H = E.hold, W = Ly.wire; return { a: H ? H.a : (E.rings.length ? E.rings[E.rings.length - 1].a : E.dotA), v: E.value, h: H ? H.d : 0, dotX: W.x0 + (W.x1 - W.x0) * E.dotA, dotY: W.y + uAt(U, E.dotA), env: E.rings.reduce((s, r) => s + ringEnv(r, E.t), 0) }; },
    events() { return E.events.slice(); },
    destroy() { alive = false; cancelAnimationFrame(raf); raf = 0; clearTimeout(keyTimer); offs.forEach(f => f()); muteVoices(); if (ctx) ctx.close(); ctx = null; host.innerHTML = ''; },
  };
  api.ready = ready;
  return api;
}
