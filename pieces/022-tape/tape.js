// Lumen 022 · Tape — dual reels that shift pitch as you wind the tape.
// A cold-graphite deck with a frosted acrylic window over two reels of iron-oxide tape. The packs trade area as the
// position moves: R_L^2 + R_R^2 stays constant, and each reel turns at w = v / R, so the full left reel turns slowly
// while the small right reel spins quickly. The tape runs off the bottom of each pack, round a steel guide roller and
// across the head, where the only amber on the page sits in the reading gap.
// Drag either reel round its centre, or drag the tape run between the rollers, to wind forward or back; the drag speed
// sets the playback rate and pitch. Let go and the reels coast on their inertia, then play resumes if it was playing.
// A short press on the head, or Space, plays or pauses. ?demo runs the 7.5 s script live.

// ---------- constants ----------
export const COLOR = {
  page: '#0B0B0C', body: '#16171A', cavity: '#121316',
  tapeIn: '#2E1F19', tapeOut: '#442E24', tapeRim: '#6B4B3C', tapeRun: '#3D2A22',
  hubHi: '#B8BDC5', hubLo: '#6E747E', steel: '#9AA0A8',
  amber: '#FFB547', amberRGB: [255, 181, 71],
  text: '#E8E6E1', muted: '#8A8A8A', dim: '#6E727A', badge: '#9DA2AA', status: '#B9B6B0',
};
const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  win: { x: 52, y: 76, w: 616, h: 250, r: 22 },
  cL: [228, 196], cR: [492, 196], hub: 24, rMax: 76, rMin: 30,
  gL: [164, 286], gR: [556, 286], gr: 8, head: { x: 360, y: 294, w: 52, h: 16 }, tape: 2,
  screws: [[360, 62], [360, 342]], screwR: 4.2,
  read: { x: 76, base: 112, size: 26 }, total: { dx: 8, size: 13 }, badge: { x: 644, base: 112 },
  k: 1,
};
const PORT = {
  bw: 360, bh: 548, br: 26, edge: 24,
  win: { x: 14, y: 112, w: 332, h: 312, r: 22 },
  cL: [106, 244], cR: [254, 244], hub: 21, rMax: 64, rMin: 25,
  gL: [50, 372], gR: [310, 372], gr: 8, head: { x: 180, y: 382, w: 50, h: 16 }, tape: 2,
  screws: [[180, 94], [180, 442]], screwR: 4,
  read: { x: 34, base: 150, size: 28 }, total: { dx: 8, size: 13 }, badge: { x: 326, base: 150 },
  k: 0.86,
};
export const TAPE = { total: 180, p0: 0.38, gauge: 1.9, maxRate: 8 };
export const LOOP = 7.5;
// inertia: coast time constant after a reel is let go, spring back to the transport speed, tape-run tension wave
export const MOTION = { coastDur: 0.5, settleTau: 0.22, startTau: 0.12, stopDur: 0.12, waveMax: 3.5, waveHz: 8.5, waveDecay: 0.32 };
export const SOUND = { sr: 48000, loop: 12, musicDb: -22.7, demoBoostDb: 7.2, clickDb: -29, hissDb: -52, lp: 3200, wow: 0.003, limit: 1.2 };
export const COPY = { hint: 'Drag either reel or the bar, space to play' };

// ---------- helpers ----------
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (x, m) => ((x % m) + m) % m;
const dB = v => Math.pow(10, v / 20);
function xorshift(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = t => ((ax * t + bx) * t + cx) * t, Y = t => ((ay * t + by) * t + cy) * t, dX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x; for (let i = 0; i < 8; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= (X(t) - x) / d; t = clamp(t, 0, 1); } return Y(t); };
}
const easeFF = bez(0.45, 0, 0.3, 1), easeBrake = bez(0.3, 0, 0.2, 1), easeRW = bez(0.5, 0, 0.5, 1);
const fmtTime = s => { s = clamp(s, 0, TAPE.total); const m = Math.floor(s / 60), r = s - m * 60; return String(m).padStart(2, '0') + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
const fmtRate = r => (r < 0 ? '\u2212' : '') + Math.abs(r).toFixed(1) + '\u00D7';

// radii from area conservation; tape length L = pi (R_max^2 - R_min^2) / gauge
export function radii(p, Ly) { const a = Ly.rMin * Ly.rMin, b = Ly.rMax * Ly.rMax - a; return [Math.sqrt(a + (1 - p) * b), Math.sqrt(a + p * b)]; }
const tapeLen = Ly => Math.PI * (Ly.rMax * Ly.rMax - Ly.rMin * Ly.rMin) / TAPE.gauge;
// reel angles as a function of position: theta_L = (L / B) (R_L(p) - R_L(p0)), theta_R = -(L / B) (R_R(p) - R_R(p0))
export function anglesAt(p, Ly) {
  const B = Ly.rMax * Ly.rMax - Ly.rMin * Ly.rMin, k = 2 * tapeLen(Ly) / B, [rL, rR] = radii(p, Ly), [aL, aR] = radii(TAPE.p0, Ly);
  return [k * (rL - aL), -k * (rR - aR)];
}

// ---------- demo script ----------
// returns [p, rate, mode] at loop time t. The badge rates follow the design script (1.0x, up to 3.6x, -4.2x); the demo
// moves the position faster than a real 3-minute tape so the script reads clearly within 7.5 s.
// Closed loop: the rewind goes a little past 0.38 (to PREW) and the final 1.0x play brings the position back to exactly
// 0.38 at 7.5 s, so position, radii, reel angles and light all meet the first frame.
const Q = t => t * t * t * (t * (t * 6 - 15) + 10);   // quintic ease
const S1 = (0.44 - 0.38) / 1.6;             // p per second at 1.0x in the demo
const RAMP = 0.12;                          // spin-up from 0 to 1.0x after the rewind
const PREW = 0.38 - S1 * (1.3 - RAMP / 2);  // rewind target, so the last 1.3 s of play lands on 0.38
export function demoAt(t) {
  t = mod(t, LOOP);
  if (t < 1.6) return [0.38 + S1 * t, 1, 'play'];
  if (t < 3.4) { const q = (t - 1.6) / 1.8; return [0.44 + 0.28 * easeFF(q), 1 + 2.6 * Math.sin(Math.PI * Math.pow(q, 0.8)), 'ff']; }
  if (t < 3.65) { const q = (t - 3.4) / 0.25; return [0.72, 1.55 * (1 - easeBrake(q)), 'brake']; }
  if (t < 4.0) return [0.72, 0, 'stop'];
  if (t < 6.2) {
    // rewind: position follows a bell-shaped speed, rate goes 0 -> -4.2 -> 0
    const q = (t - 4.0) / 2.2;
    return [0.72 + (PREW - 0.72) * Q(q), -4.2 * Math.sin(Math.PI * q), 'rew'];
  }
  const d = t - 6.2;
  if (d < RAMP) { const q = d / RAMP; return [PREW + S1 * RAMP * (q * q * q - 0.5 * q * q * q * q), q * q * (3 - 2 * q), 'play']; }
  return [PREW + S1 * (RAMP / 2 + d - RAMP), 1, 'play'];
}

// ---------- page ----------
const BASE = 0.864, CAPTOP = 0.136;
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = '@font-face{font-family:"Inter Var";src:url("' + FONT_URL + '") format("woff2");font-weight:100 900;font-display:block}' +
  '.tp{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear;color:' + COLOR.text + '}' +
  '.tp.tp-in{opacity:1}' +
  '.tp-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';overflow:hidden;' +
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.6),0 24px 48px -18px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.4)}' +
  '.tp-body{touch-action:none}' +
  '.tp-body canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
  '.tp-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1}' +
  '.tp-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
  '.tp-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
  '.tp-no{font-size:13px;color:' + COLOR.muted + '}' +
  '.tp-read{font-weight:500;color:' + COLOR.text + ';font-variant-numeric:tabular-nums;letter-spacing:-.01em}' +
  '.tp-total{color:' + COLOR.dim + ';font-variant-numeric:tabular-nums}' +
  '.tp-badge{font-size:13px;color:' + COLOR.badge + ';font-variant-numeric:tabular-nums;letter-spacing:.02em}' +
  '.tp-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.status + '}' +
  '.tp-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
  '.tp-hint.tp-gone{opacity:0}' +
  '.tp-key{position:absolute;margin:0;padding:0;opacity:0;pointer-events:none;border:0;background:none}' +
  '.tp-ring{position:absolute;box-shadow:0 0 0 2px rgba(232,230,225,.6);opacity:0;pointer-events:none}' +
  '.tp-key:focus-visible ~ .tp-ring{opacity:1}' +
  '.tp-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
  'body.og .tp-hint{display:none}' +
  '@media (prefers-reduced-motion: reduce){.tp,.tp-hint{transition:none}}';

// grain tiles (static)
function grainURL(size, alpha, seed) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), r = xorshift(seed);
  for (let i = 0; i < im.data.length; i += 4) { const v = r() > 0.5 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.round(255 * alpha); }
  x.putImageData(im, 0, 0); return c.toDataURL();
}
function noiseTile(size, amp, seed) {   // +-amp level signed noise, alpha carries |n|
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), r = xorshift(seed);
  for (let i = 0; i < im.data.length; i += 4) { const v = r(); im.data[i] = im.data[i + 1] = im.data[i + 2] = v > 0.5 ? 255 : 0; im.data[i + 3] = Math.round(amp * Math.abs(v - 0.5) * 2); }
  x.putImageData(im, 0, 0); return c;
}

// ---------- mount ----------
export function mountTape(host, opts = {}) {
  const still = !!(opts.og || opts.rec || opts.card), demo = still || !!opts.demo;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const offs = []; const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs[offs.length] = () => el.removeEventListener(ev, fn, o); };

  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try { if (typeof FontFace === 'function' && document.fonts) { const ff = new FontFace('Inter Var', 'url(' + FONT_URL + ')', { weight: '100 900' }); document.fonts.add(ff); fontReady = ff.load().catch(() => {}); } } catch (e) {}
  const css = document.createElement('style'); css.textContent = STYLE; host.appendChild(css);
  const root = document.createElement('div'); root.className = 'tp';
  const mk = (cls, parent, txt, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; if (txt) e.textContent = txt; (parent || root).appendChild(e); return e; };
  const body = mk('tp-body');
  const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); body.appendChild(canvas);
  const brand = mk('tp-t tp-brand', body, 'LUMEN'), name = mk('tp-t tp-name', body, 'Tape'), no = mk('tp-t tp-no', body, 'N\u00BA 022');
  const status = mk('tp-status', body);
  const read = mk('tp-t tp-read', body), total = mk('tp-t tp-total', body, '/ 03:00'), badge = mk('tp-t tp-badge', body);
  const key = mk('tp-key', body, '', 'button'); key.type = 'button'; key.setAttribute('role', 'spinbutton');
  key.setAttribute('aria-label', 'Tape position'); key.setAttribute('aria-valuemin', '0'); key.setAttribute('aria-valuemax', String(TAPE.total));
  const ring = mk('tp-ring', body);
  const live = mk('tp-sr', body); live.setAttribute('aria-live', 'polite');
  const hint = mk('tp-hint', root, COPY.hint);
  host.appendChild(root);
  const g = canvas.getContext('2d');

  const grain = grainURL(128, 0.03, 0x21);
  if (opts.page) { document.documentElement.style.background = COLOR.page + ' url(' + grain + ')'; document.body.style.background = 'transparent'; }
  body.style.backgroundImage = 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 42%), linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.03) 34%, transparent 48%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.25), transparent 60%), url(' + grain + ')';
  const dither = noiseTile(64, 3, 0xd21);

  // ---------- layout ----------
  let Ly = LAND, u = 1, dpr = 1, Ltot = tapeLen(LAND);
  const BASE_ = BASE;
  function place(el, x, base, size) { el.style.fontSize = size + 'px'; el.style.left = (x * u) + 'px'; el.style.top = (base * u - BASE_ * size) + 'px'; }
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    Ly = (!still && vw < 600 && vh > vw) || opts.card ? PORT : LAND;
    if (opts.rec) u = (vh * 0.8) / Ly.bh; else if (opts.og) u = 7 / 6;
    else u = Math.min((vh * 0.8) / Ly.bh, (vw * 0.92) / Ly.bw);
    if (opts.card) u = Math.min((vw * 0.84) / Ly.bw, (vh * 0.8) / Ly.bh);
    dpr = opts.rec ? 1 : Math.min(2, devicePixelRatio || 1);
    Ltot = tapeLen(Ly);
    const bw = Ly.bw * u, bh = Ly.bh * u, left = (vw - bw) / 2, top = (vh - bh) / 2;
    Object.assign(body.style, { left: left + 'px', top: top + 'px', width: bw + 'px', height: bh + 'px', borderRadius: (Ly.br * u) + 'px' });
    canvas.width = Math.round(bw * dpr); canvas.height = Math.round(bh * dpr);
    const e = Ly.edge;
    brand.style.left = e * u + 'px'; brand.style.top = (e * u) + 'px';
    const nfs = clamp(32 * u, 22, 32);
    place(name, e, Ly.bh - e, nfs);
    no.style.right = e * u + 'px'; no.style.left = 'auto'; no.style.top = ((Ly.bh - e) * u - BASE * 13) + 'px';
    const rs = Math.max(16, Ly.read.size * u); place(read, Ly.read.x, Ly.read.base, rs);
    const ts = Math.max(11, Ly.total.size * u);
    total.style.fontSize = ts + 'px'; total.style.top = (Ly.read.base * u - BASE * ts) + 'px';
    badge.style.right = ((Ly.bw - Ly.badge.x) * u) + 'px'; badge.style.left = 'auto'; badge.style.top = (Ly.badge.base * u - BASE * Math.max(11, 13 * u)) + 'px';
    badge.style.fontSize = Math.max(11, 13 * u) + 'px';
    const nw = name.getBoundingClientRect().width;
    status.style.left = (e * u + nw + 14 * u) + 'px'; status.style.top = ((Ly.bh - e - 11) * u) + 'px';
    const W = Ly.win;
    Object.assign(key.style, { left: W.x * u + 'px', top: W.y * u + 'px', width: W.w * u + 'px', height: W.h * u + 'px' });
    Object.assign(ring.style, { left: (W.x * u - 3) + 'px', top: (W.y * u - 3) + 'px', width: (W.w * u + 6) + 'px', height: (W.h * u + 6) + 'px', borderRadius: (W.r * u + 3) + 'px' });
    hint.style.top = (top + bh + 24) + 'px';
    staticLayer = null;
  }
  function placeTotal() {
    const rw = read.getBoundingClientRect().width;
    total.style.left = (Ly.read.x * u + rw + Ly.total.dx * u) + 'px';
  }

  // ---------- state ----------
  const S = {
    t: 0, p: TAPE.p0, v: 0, rate: 1, playing: true, mode: 'play',
    thL: 0, thR: 0, prevP: TAPE.p0,
    drag: null, coast: false, wasPlaying: false, resumeAt: -1, stopT: -1, startT: -1, seek: null,
    wave: 0, wavePh: 0, accPrev: 0, led: 1, demoRate: 1, loopI: 0, lastRateShown: 1,
  };
  function init() {
    Object.assign(S, { t: 0, p: TAPE.p0, v: demo ? 1 : 1, playing: true, mode: 'play', thL: 0, thR: 0, prevP: TAPE.p0, drag: null, coast: false,
      resumeAt: -1, stopT: -1, startT: -1, seek: null, wave: 0, wavePh: 0, accPrev: 0, led: 1, loopI: 0 });
  }
  const rateOf = () => S.v;   // transport rate in multiples of normal play

  // ---------- simulation ----------
  function syncAngles() { [S.thL, S.thR] = anglesAt(S.p, Ly); }
  function advance(dt, v) {   // move position by rate v for dt; reel angles follow from the position
    S.p = clamp(S.p + v * dt / TAPE.total, 0, 1);
    syncAngles();
  }
  function demoState(t) {
    const tt = mod(t, LOOP), d = demoAt(tt);
    S.p = d[0]; S.v = d[1]; S.demoRate = d[1];
    S.mode = d[2] === 'brake' ? 'brake' : d[2];
    [S.thL, S.thR] = anglesAt(S.p, Ly);
    const e = 1 / 240, a0 = demoAt(tt - e)[1], a1 = demoAt(tt + e)[1];
    const acc = (a1 - a0) / (2 * e);
    S.wave = reduced ? 0 : Math.min(MOTION.waveMax * Ly.k, Math.abs(acc) * 0.12);
    S.wavePh = tt * 2 * Math.PI * MOTION.waveHz;
    S.playing = Math.abs(S.v) > 0.05;
    S.led = ledTarget(tt);
  }
  function step(dt) {
    S.t += dt;
    const vPrev = S.v;
    if (demo) demoState(S.t);
    else {
      if (S.drag) {
        // position is driven by the pointer; v is estimated from recent motion
      } else if (S.seek) {
        const k = 1 - Math.exp(-dt / 0.08); const np = S.p + (S.seek.to - S.p) * k;
        S.v = (np - S.p) / dt * TAPE.total; advance(dt, S.v);
        if (Math.abs(S.seek.to - S.p) < 2e-4) { S.p = S.seek.to; S.seek = null; S.coast = true; S.coastT = 0; S.coastFrom = S.v; }
      } else if (S.coast) {
        S.coastT += dt;
        const q = clamp(S.coastT / MOTION.coastDur, 0, 1), target = S.wasPlaying ? 1 : 0;
        // fast reel spin first bleeds off, then the rate eases into the target
        const e = q * q * (3 - 2 * q);
        S.v = mix(S.coastFrom, target, e);
        advance(dt, S.v);
        if (q >= 1) {
          S.coast = false; S.v = target;
          if (S.wasPlaying) { S.playing = true; S.startT = -1; sfx('start'); }
        }
      } else if (S.playing) {
        const target = 1;
        if (S.stopT >= 0) {   // tape stop: rate falls to 0
          const q = (S.t - S.stopT) / MOTION.stopDur; S.v = S.stopFrom * (1 - sstep(0, 1, q));
          if (q >= 1) { S.v = 0; S.stopT = -1; S.playing = false; }
        } else {
          const tau = S.startT >= 0 ? MOTION.startTau : MOTION.settleTau;
          S.v += (target - S.v) * (1 - Math.exp(-dt / tau));
          if (S.startT >= 0 && S.t - S.startT > 0.6) S.startT = -1;
          if (Math.abs(target - S.v) < 1e-3) S.v = target;
        }
        advance(dt, S.v);
        if (S.p >= 1 && S.playing) { S.playing = false; S.v = 0; sfx('stop'); }
      } else S.v = 0;
    }
    // tape tension wave excited by acceleration
    const acc = (S.v - vPrev) / dt;
    if (!reduced && Math.abs(acc) > 6) S.wave = Math.min(MOTION.waveMax * Ly.k * 1.6, S.wave + Math.abs(acc) * dt * 0.05);
    S.wave *= Math.exp(-dt / MOTION.waveDecay);
    S.wavePh += dt * 2 * Math.PI * MOTION.waveHz * (1 + 0.15 * Math.min(3, Math.abs(S.v)));
    if (demo) { audioFrame(); return; }
    // LED: 18% paused, breathing while playing, brighter with speed
    const moving = Math.abs(S.v) > 0.05;
    let target = moving ? 1 : 0.18;
    if (moving) target = Math.min(1.3, 1 + 0.1 * (Math.abs(S.v) - 1 > 0 ? Math.abs(S.v) - 1 : 0)) * (reduced ? 1 : 1 + 0.04 * Math.sin(S.t * 2 * Math.PI / 2.5));
    S.led += (target - S.led) * (1 - Math.exp(-dt / 0.08));
    audioFrame();
  }

  function ledTarget(tt) {
    const moving = Math.abs(S.v) > 0.05;
    if (!moving) return 0.18;
    const breathe = reduced ? 1 : 1 + 0.04 * Math.sin(tt * 2 * Math.PI / 2.5);   // 2.5 s: three breaths per 7.5 s loop
    return Math.min(1.3, 1 + 0.1 * Math.max(0, Math.abs(S.v) - 1)) * breathe;
  }

  // ---------- geometry of the tape run ----------
  // external tangent from reel pack (centre c, radius R) to guide roller g, taking the side that leaves the pack bottom
  function tangent(c, R, gc, gr, side) {
    const dx = gc[0] - c[0], dy = gc[1] - c[1], d = Math.hypot(dx, dy), base = Math.atan2(dy, dx);
    const a = Math.acos(clamp((R - gr) / d, -1, 1));
    const ang = base + side * a;
    return { p1: [c[0] + R * Math.cos(ang), c[1] + R * Math.sin(ang)], p2: [gc[0] + gr * Math.cos(ang), gc[1] + gr * Math.sin(ang)], a1: ang };
  }

  // ---------- drawing ----------
  let staticLayer = null;
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function buildStatic() {
    const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d');
    x.scale(u * dpr, u * dpr);
    const W = Ly.win;
    // cavity
    rr(x, W.x, W.y, W.w, W.h, W.r);
    const cg = x.createLinearGradient(0, W.y, 0, W.y + W.h); cg.addColorStop(0, '#0F1012'); cg.addColorStop(1, COLOR.cavity);
    x.fillStyle = cg; x.fill();
    // inner top shade
    x.save(); rr(x, W.x, W.y, W.w, W.h, W.r); x.clip();
    const sh = x.createLinearGradient(0, W.y, 0, W.y + 18); sh.addColorStop(0, 'rgba(0,0,0,.605)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = sh; x.fillRect(W.x, W.y, W.w, 20);
    x.restore();
    // window rim: dark outer edge then glass inner edge
    rr(x, W.x - 0.5, W.y - 0.5, W.w + 1, W.h + 1, W.r + 0.5); x.lineWidth = 1; x.lineJoin = 'round';
    x.fillStyle = 'rgba(0,0,0,0)';
    rimLine(x, W.x - 1, W.y - 1, W.w + 2, W.h + 2, W.r + 1, 'rgba(0,0,0,.55)');
    rimLine(x, W.x + 0.5, W.y + 0.5, W.w - 1, W.h - 1, W.r - 0.5, 'rgba(255,255,255,0.09)');
    // screws above and below the window
    for (const [sx, sy] of Ly.screws) screw(x, sx, sy, Ly.screwR);
    const dp = x.createPattern(dither, 'repeat'); x.fillStyle = dp; x.fillRect(0, 0, Ly.bw, Ly.bh);
    staticLayer = c;
  }
  function rimLine(x, X, Y, w, h, r, col) {   // 1px rounded-rect outline drawn as a filled ring (no outline API)
    x.save(); x.beginPath();
    const add = (X, Y, w, h, r, rev) => { if (!rev) { x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); } };
    add(X, Y, w, h, r); x.closePath();
    const i = 1; x.moveTo(X + i + r, Y + i); x.arcTo(X + i, Y + i, X + i, Y + i + h, r); x.arcTo(X + i, Y + i + h - i, X + i + w, Y + i + h - i, r); x.arcTo(X + w - i, Y + h - i, X + w - i, Y + i, r); x.arcTo(X + w - i, Y + i, X + i, Y + i, r);
    x.closePath(); x.fillStyle = col; x.fill('evenodd'); x.restore();
  }
  function screw(x, sx, sy, r) {
    x.beginPath(); x.arc(sx, sy + 0.6, r + 0.6, 0, TAU); x.fillStyle = 'rgba(0,0,0,.45)'; x.fill();
    const gd = x.createRadialGradient(sx - r * 0.4, sy - r * 0.4, r * 0.1, sx, sy, r); gd.addColorStop(0, '#7C828B'); gd.addColorStop(1, '#3A3E45');
    x.beginPath(); x.arc(sx, sy, r, 0, TAU); x.fillStyle = gd; x.fill();
    x.save(); x.translate(sx, sy); x.rotate(-0.5); x.fillStyle = 'rgba(10,11,12,.75)'; x.fillRect(-r * 0.75, -0.55, r * 1.5, 1.1); x.restore();
  }
  function ringFill(x, cx, cy, r0, r1, col) {
    // closed subpaths (a full circle from 0 to exactly TAU); the hole is cut by the nonzero rule via opposite winding
    x.beginPath(); x.arc(cx, cy, r1, 0, TAU); x.closePath();
    if (r0 > 0) { x.moveTo(cx + r0, cy); x.arc(cx, cy, r0, 0, TAU, true); x.closePath(); }
    x.fillStyle = col; x.fill();
  }
  function quad(x, a, b, w, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    x.beginPath(); x.moveTo(a[0] + nx, a[1] + ny); x.lineTo(b[0] + nx, b[1] + ny); x.lineTo(b[0] - nx, b[1] - ny); x.lineTo(a[0] - nx, a[1] - ny); x.closePath(); x.fillStyle = col; x.fill();
  }
  // arc band of tape around a roller from angle a0 to a1
  function arcBand(x, c, r, a0, a1, w, col, dir) {
    x.beginPath(); x.arc(c[0], c[1], r + w / 2, a0, a1, dir); x.arc(c[0], c[1], r - w / 2, a1, a0, !dir); x.closePath(); x.fillStyle = col; x.fill();
  }

  function drawReel(x, c, R, th, hubR) {
    const [cx, cy] = c;
    // shadow under the pack
    x.beginPath(); x.arc(cx, cy + 2.5 * Ly.k, R + 2, 0, TAU); x.fillStyle = 'rgba(0,0,0,.45)'; x.fill();
    // pack: warm brown radial base with fine concentric layer rings
    const pg = x.createRadialGradient(cx - R * 0.25, cy - R * 0.3, hubR * 0.5, cx, cy, R);
    pg.addColorStop(0, '#4A3328'); pg.addColorStop(0.55, COLOR.tapeOut); pg.addColorStop(1, COLOR.tapeIn);
    x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fillStyle = pg; x.fill();
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip();
    const step = 1.35 * Ly.k + 0.25;
    for (let r = hubR + 2, i = 0; r < R - 0.6; r += step, i++) {
      const a = 1.15 * (0.05 + 0.05 * (0.5 + 0.5 * Math.sin(i * 2.3)));
      ringFill(x, cx, cy, r, r + 0.45, 'rgba(20,12,9,' + a.toFixed(3) + ')');
    }
    // silky sheen turning with the reel
    x.translate(cx, cy); x.rotate(th);
    if (x.createConicGradient) {
      const sg = x.createConicGradient(0, 0, 0);
      sg.addColorStop(0, 'rgba(255,214,180,0)'); sg.addColorStop(0.12, 'rgba(255,214,180,.07)'); sg.addColorStop(0.24, 'rgba(255,214,180,0)');
      sg.addColorStop(0.5, 'rgba(255,214,180,0)'); sg.addColorStop(0.62, 'rgba(255,214,180,.05)'); sg.addColorStop(0.74, 'rgba(255,214,180,0)'); sg.addColorStop(1, 'rgba(255,214,180,0)');
      x.fillStyle = sg; x.fillRect(-R, -R, 2 * R, 2 * R);
    }
    x.restore();
    // outer rim highlight
    ringFill(x, cx, cy, R - 0.7 * Ly.k, R, 'rgba(107,75,60,.85)');
    ringFill(x, cx, cy, R, R + 0.6, 'rgba(0,0,0,.5)');
    // hub: brushed aluminium
    x.beginPath(); x.arc(cx, cy + 1, hubR + 1.2, 0, TAU); x.fillStyle = 'rgba(0,0,0,.5)'; x.fill();
    x.save(); x.beginPath(); x.arc(cx, cy, hubR, 0, TAU); x.clip();
    x.translate(cx, cy); x.rotate(th);
    if (x.createConicGradient) {
      const hg = x.createConicGradient(-0.8, 0, 0);
      const stops = [[0, '#6E747E'], [0.1, '#C9CED5'], [0.22, '#8A909A'], [0.36, '#5F656E'], [0.5, '#B8BDC5'], [0.62, '#D3D7DD'], [0.75, '#7A808A'], [0.88, '#9BA1AA'], [1, '#6E747E']];
      for (const [o, col] of stops) hg.addColorStop(o, col);
      x.fillStyle = hg;
    } else x.fillStyle = COLOR.hubHi;
    x.fillRect(-hubR, -hubR, 2 * hubR, 2 * hubR);
    const vg = x.createRadialGradient(0, 0, hubR * 0.2, 0, 0, hubR); vg.addColorStop(0, 'rgba(255,255,255,.10)'); vg.addColorStop(0.8, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)');
    x.fillStyle = vg; x.fillRect(-hubR, -hubR, 2 * hubR, 2 * hubR);
    // three-prong drive: dark centre well with three teeth
    x.beginPath(); x.arc(0, 0, hubR * 0.5, 0, TAU); x.fillStyle = '#1A1B1E'; x.fill();
    for (let i = 0; i < 3; i++) {
      x.save(); x.rotate(i * 2 * Math.PI / 3);
      x.fillStyle = '#AEB4BC'; x.beginPath(); x.moveTo(-hubR * 0.1, -hubR * 0.5); x.lineTo(hubR * 0.1, -hubR * 0.5); x.lineTo(hubR * 0.13, -hubR * 0.2); x.lineTo(-hubR * 0.13, -hubR * 0.2); x.closePath(); x.fill();
      x.restore();
    }
    x.beginPath(); x.arc(0, 0, hubR * 0.16, 0, TAU); x.fillStyle = '#8C929B'; x.fill();
    // three tiny screws on the hub ring
    for (let i = 0; i < 3; i++) {
      const a = i * 2 * Math.PI / 3 + Math.PI / 3, rr0 = hubR * 0.74;
      x.beginPath(); x.arc(Math.cos(a) * rr0, Math.sin(a) * rr0, hubR * 0.075, 0, TAU); x.fillStyle = 'rgba(40,43,48,.8)'; x.fill();
    }
    x.restore();
    ringFill(x, cx, cy, hubR - 0.8, hubR, 'rgba(255,255,255,.18)');
    ringFill(x, cx, cy, hubR, hubR + 0.8, 'rgba(0,0,0,.55)');
  }

  function drawRoller(x, c, r, th) {
    const [cx, cy] = c;
    x.beginPath(); x.arc(cx, cy + 1.2, r + 1, 0, TAU); x.fillStyle = 'rgba(0,0,0,.5)'; x.fill();
    const gd = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r); gd.addColorStop(0, '#D5D9DE'); gd.addColorStop(0.6, COLOR.steel); gd.addColorStop(1, '#4C5159');
    x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = gd; x.fill();
    x.save(); x.translate(cx, cy); x.rotate(th * 0.5); x.fillStyle = 'rgba(30,32,36,.55)'; x.fillRect(-r * 0.55, -0.5, r * 1.1, 1); x.restore();
    x.beginPath(); x.arc(cx, cy, r * 0.22, 0, TAU); x.fillStyle = '#2A2D32'; x.fill();
  }

  function draw() {
    if (!staticLayer) buildStatic();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(staticLayer, 0, 0);
    g.save(); g.scale(u * dpr, u * dpr);
    const W = Ly.win;
    g.beginPath(); rr(g, W.x, W.y, W.w, W.h, W.r); g.clip();
    const p = S.p, [rL, rR] = radii(p, Ly), tw = Ly.tape;
    // tape path
    const tL = tangent(Ly.cL, rL + tw / 2, Ly.gL, Ly.gr + tw / 2, +1);
    const tR = tangent(Ly.cR, rR + tw / 2, Ly.gR, Ly.gr + tw / 2, -1);
    const runY = Ly.gL[1] + Ly.gr + tw / 2;
    const segs = [];
    // left straight from pack to roller, with tension wave
    const wave = reduced ? 0 : S.wave;
    const wavy = (a, b, ph) => {
      const n = 18, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l, pts = [];
      for (let i = 0; i <= n; i++) { const s = i / n, o = wave * Math.sin(Math.PI * s) * Math.sin(2 * Math.PI * 1.5 * s + S.wavePh + ph); pts[pts.length] = ([a[0] + dx * s + nx * o, a[1] + dy * s + ny * o]); }
      return pts;
    };
    const poly = (pts, w, col) => { for (let i = 0; i < pts.length - 1; i++) quad(g, pts[i], pts[i + 1], w, col); for (const q of pts) { g.beginPath(); g.arc(q[0], q[1], w / 2, 0, TAU); g.fillStyle = col; g.fill(); } };
    const col = COLOR.tapeRun, hi = 'rgba(140,100,78,.55)';
    poly(wavy(tL.p1, tL.p2, 0), tw, col);
    poly(wavy(tR.p1, tR.p2, 1.7), tw, col);
    // around rollers: from tangent point to bottom
    const aL2 = Math.atan2(tL.p2[1] - Ly.gL[1], tL.p2[0] - Ly.gL[0]);
    arcBand(g, Ly.gL, Ly.gr + tw / 2, aL2, Math.PI / 2, tw, col, false);
    const aR2 = Math.atan2(tR.p2[1] - Ly.gR[1], tR.p2[0] - Ly.gR[0]);
    arcBand(g, Ly.gR, Ly.gr + tw / 2, Math.PI / 2, aR2, tw, col, false);
    // bottom run across the head, slight wave
    const bL = [Ly.gL[0], runY], bR = [Ly.gR[0], runY];
    poly(wavy(bL, bR, 3.1).map(q => [q[0], q[1]]), tw, col);
    void segs; void hi;
    // recessed position scale between the bottom rollers: a faint groove, 7 fine ticks, a small grey marker
    {
      const k = Ly.k, x0 = Ly.gL[0], x1 = Ly.gR[0], gy0 = runY + 6 * k, gh = 2 * k;
      rr(g, x0, gy0, x1 - x0, gh, gh / 2); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fill();
      g.fillStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 7; i++) { const tx = x0 + (x1 - x0) * i / 6; g.fillRect(tx - 0.25 * k, gy0 - 0.5 * k, 0.5 * k, 1 * k); }
      const mx = x0 + (x1 - x0) * clamp(p, 0, 1), my = gy0 - 1.2 * k, mw = 1.8 * k;
      g.beginPath(); g.moveTo(mx - mw, my - 2.2 * k); g.lineTo(mx + mw, my - 2.2 * k); g.lineTo(mx, my); g.closePath();
      g.fillStyle = 'rgba(157,162,170,0.55)'; g.fill();
    }
    // reels
    drawReel(g, Ly.cL, rL, S.thL, Ly.hub);
    drawReel(g, Ly.cR, rR, S.thR, Ly.hub);
    drawRoller(g, Ly.gL, Ly.gr, S.thL * rL / Ly.gr);
    drawRoller(g, Ly.gR, Ly.gr, S.thR * rR / Ly.gr);
    // head assembly
    const H = Ly.head;
    g.beginPath(); rr(g, H.x - H.w / 2, H.y - H.h / 2 + 1.5, H.w, H.h, 3); g.fillStyle = 'rgba(0,0,0,.55)'; g.fill();
    const hg = g.createLinearGradient(0, H.y - H.h / 2, 0, H.y + H.h / 2); hg.addColorStop(0, '#3B3F46'); hg.addColorStop(0.5, '#26292E'); hg.addColorStop(1, '#1A1C20');
    rr(g, H.x - H.w / 2, H.y - H.h / 2, H.w, H.h, 3); g.fillStyle = hg; g.fill();
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(H.x - H.w / 2 + 3, H.y - H.h / 2 + 0.6, H.w - 6, 0.7);
    // amber: radial glow then the 2.5 x 10 slit
    const led = S.led, A = COLOR.amberRGB;
    const gy = H.y + H.h / 2 - 1.5 * Ly.k, gr0 = 16 * Ly.k;
    const lg = g.createRadialGradient(H.x, gy, 0, H.x, gy, gr0); lg.addColorStop(0, 'rgba(' + A + ',' + (0.55 * led).toFixed(3) + ')'); lg.addColorStop(0.45, 'rgba(' + A + ',' + (0.18 * led).toFixed(3) + ')'); lg.addColorStop(1, 'rgba(' + A + ',0)');
    g.fillStyle = lg; g.fillRect(H.x - gr0, gy - gr0, gr0 * 2, gr0 * 2);
    const sw = 2.5 * Ly.k, shh = 10 * Ly.k;
    rr(g, H.x - sw / 2, gy - shh / 2, sw, shh, sw / 2); g.fillStyle = 'rgba(' + A + ',' + clamp(0.25 + 0.75 * led, 0, 1).toFixed(3) + ')'; g.fill();
    g.fillStyle = 'rgba(255,226,176,' + clamp(led * 0.8, 0, 0.9).toFixed(3) + ')'; g.fillRect(H.x - sw / 6, gy - shh / 2 + 1.5, sw / 3, shh - 3);
    // frosted acrylic cover: two diagonal reflection bands and inner edge light
    g.save(); rr(g, W.x, W.y, W.w, W.h); void 0; g.restore();
    g.save(); rr(g, W.x, W.y, W.w, W.h, W.r); g.clip();
    const dg = g.createLinearGradient(W.x, W.y, W.x + W.w, W.y + W.h);
    dg.addColorStop(0.18, 'rgba(255,255,255,0)'); dg.addColorStop(0.30, 'rgba(255,255,255,0.045)'); dg.addColorStop(0.40, 'rgba(255,255,255,0)');
    dg.addColorStop(0.52, 'rgba(255,255,255,0)'); dg.addColorStop(0.60, 'rgba(255,255,255,0.02)'); dg.addColorStop(0.68, 'rgba(255,255,255,0)');
    g.fillStyle = dg; g.fillRect(W.x, W.y, W.w, W.h);
    g.restore();
    g.restore();
    labels();
  }
  let lastRead = '', lastBadge = '';
  function labels() {
    const txt = fmtTime(S.p * TAPE.total);
    if (txt !== lastRead) { read.textContent = txt; lastRead = txt; placeTotal(); }
    let b;
    if (demo) b = S.mode === 'stop' ? 'PAUSED' : fmtRate(S.v);
    else if (S.drag || S.coast || S.seek) b = Math.abs(S.v) < 0.05 ? (S.playing || S.wasPlaying ? fmtRate(0) : 'PAUSED') : fmtRate(S.v);
    else if (!S.playing && S.stopT < 0) b = 'PAUSED';
    else b = fmtRate(S.v);
    if (b !== lastBadge) { badge.textContent = b; lastBadge = b; }
    key.setAttribute('aria-valuenow', (S.p * TAPE.total).toFixed(1));
    key.setAttribute('aria-valuetext', fmtTime(S.p * TAPE.total) + (S.playing ? ', playing' : ', paused'));
  }

  // ---------- audio ----------
  let audio = null, soundOn = true, quiet = false;
  const SR = SOUND.sr;
  function biquad(type, f, q, sr) {
    const w = 2 * Math.PI * f / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al; let b0, b1, b2;
    if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  }
  // 12 s loop: Cmaj9 -> Amin9 -> Fmaj9 -> G6, electric-piano voices, tape saturation, 3.2 kHz low-pass, 0.3% wow
  function renderMusic() {
    const sr = SR, N = Math.round(SOUND.loop * sr), L = new Float32Array(N), R = new Float32Array(N);
    const chords = [[48, 52, 55, 59, 62], [45, 48, 52, 55, 59], [41, 45, 48, 52, 55], [43, 47, 50, 52, 57]];
    const hz = m => 440 * Math.pow(2, (m - 69) / 12);
    const rnd = xorshift(0x0217);
    chords.forEach((ch, ci) => {
      const t0 = ci * 3;
      ch.forEach((m, vi) => {
        const f = hz(m), pan = (vi - 2) / 2 * 0.35, gl = Math.min(1, 1 - pan), gr = Math.min(1, 1 + pan);
        const amp = (vi === 0 ? 0.9 : 0.55) / (1 + vi * 0.15), vel = 0.9 + 0.1 * rnd();
        const start = Math.round((t0 + vi * 0.012) * sr), dur = Math.round(3.6 * sr);
        for (let i = 0; i < dur; i++) {
          const t = i / sr, n = (start + i) % N;
          const env = Math.min(1, t / 0.012) * Math.exp(-t / 1.9);
          const trem = 1 + 0.06 * Math.sin(2 * Math.PI * 4.3 * t + vi);
          const ph = 2 * Math.PI * f * t;
          const s = (Math.sin(ph) + 0.32 * Math.sin(2 * ph) * Math.exp(-t / 0.6) + 0.12 * Math.sin(3 * ph) * Math.exp(-t / 0.25) + 0.18 * Math.sin(2 * Math.PI * f * 2.002 * t) * 0.5) * env * amp * vel * trem;
          L[n] += s * gl; R[n] += s * gr;
        }
        if (vi === 0) {   // soft bass an octave down
          const fb = f / 2;
          for (let i = 0; i < dur; i++) { const t = i / sr, n = (start + i) % N; const env = Math.min(1, t / 0.02) * Math.exp(-t / 2.4); const s = 0.7 * Math.sin(2 * Math.PI * fb * t) * env; L[n] += s; R[n] += s; }
        }
      });
    });
    const lpL = biquad('lp', SOUND.lp, 0.7, sr), lpR = biquad('lp', SOUND.lp, 0.7, sr);
    const hpL = biquad('hp', 60, 0.7, sr), hpR = biquad('hp', 60, 0.7, sr);
    for (let i = 0; i < N; i++) {
      L[i] = hpL(lpL(Math.tanh(1.3 * L[i]) / 1.3)); R[i] = hpR(lpR(Math.tanh(1.3 * R[i]) / 1.3));
    }
    // wow and flutter: resample with a slowly modulated delay
    const wob = new Float32Array(N), wobR = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / sr, d = (SOUND.wow / (2 * Math.PI * 0.7)) * sr * Math.sin(2 * Math.PI * 0.7 * t) + (0.0006 / (2 * Math.PI * 6.1)) * sr * Math.sin(2 * Math.PI * 6.1 * t);
      const x = mod(i + d, N), j = Math.floor(x), fr = x - j, k = (j + 1) % N;
      wob[i] = L[j] * (1 - fr) + L[k] * fr; wobR[i] = R[j] * (1 - fr) + R[k] * fr;
    }
    // very light hiss
    const hiss = dB(SOUND.hissDb), hl = biquad('hp', 1800, 0.7, sr), hr = biquad('hp', 1800, 0.7, sr);
    let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(wob[i]), Math.abs(wobR[i]));
    const kk = dB(SOUND.musicDb) / (pk || 1);
    for (let i = 0; i < N; i++) { wob[i] = wob[i] * kk + hl(rnd() * 2 - 1) * hiss; wobR[i] = wobR[i] * kk + hr(rnd() * 2 - 1) * hiss; }
    return [wob, wobR];
  }
  function renderClick(kind) {
    const sr = SR, n = Math.round((kind === 'stop' ? 0.09 : 0.06) * sr), d = new Float32Array(n), rnd = xorshift(kind === 'stop' ? 0x55 : kind === 'start' ? 0x66 : 0x77);
    const bp = biquad('bp', 1600, 1.1, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const low = Math.sin(2 * Math.PI * 80 * t) * Math.exp(-t / 0.018) * 0.9;
      const met = bp(rnd() * 2 - 1) * (t < 0.018 ? Math.exp(-t / 0.004) : 0) * 1.4;
      d[i] = low + met;
    }
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = dB(SOUND.clickDb) / (pk || 1); for (let i = 0; i < n; i++) d[i] *= k;
    return d;
  }
  const WORKLET = `
class TapeReader extends AudioWorkletProcessor {
  constructor() { super(); this.L = null; this.R = null; this.pos = 0; this.rate = 0; this.target = 0; this.gain = 0; this.lp = [0, 0];
    this.port.onmessage = e => { const m = e.data; if (m.L) { this.L = m.L; this.R = m.R; } if (m.rate !== undefined) this.target = m.rate; if (m.seek !== undefined) this.pos = m.seek; }; }
  process(inputs, outputs) {
    const o = outputs[0], ol = o[0], orr = o[1] || o[0]; if (!this.L) { ol.fill(0); if (o[1]) o[1].fill(0); return true; }
    const N = this.L.length, r = this.target;
    const mag = Math.abs(r), audible = Math.min(1, mag / 0.08) * (mag > 0.001 ? 1 : 0);
    const cut = 1 / (1 + Math.max(0, mag - 2) * 0.35);
    for (let i = 0; i < ol.length; i++) {
      this.rate += (r - this.rate) * 0.002;
      this.gain += (audible - this.gain) * 0.0015;
      let x = this.pos, j = Math.floor(x), f = x - j; j = ((j % N) + N) % N; const k = (j + 1) % N;
      let a = this.L[j] * (1 - f) + this.L[k] * f, b = this.R[j] * (1 - f) + this.R[k] * f;
      this.lp[0] += (a - this.lp[0]) * cut; this.lp[1] += (b - this.lp[1]) * cut;
      ol[i] = this.lp[0] * this.gain; orr[i] = this.lp[1] * this.gain;
      this.pos += this.rate; if (this.pos >= N) this.pos -= N; else if (this.pos < 0) this.pos += N;
    }
    return true;
  }
}
registerProcessor('tape-reader', TapeReader);
`;
  let audioStarting = false;
  async function ensureAudio() {
    if (audio || still || audioStarting) return audio;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    audioStarting = true;
    let ac; try { ac = new AC({ sampleRate: SR }); } catch { ac = new AC(); }
    const out = ac.createGain(), lim = ac.createWaveShaper();
    // safety limiter: linear below the threshold, then bends toward a ceiling of -22.5 dBFS
    const C = dB(-21.2), TH = dB(-23.5);
    const curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, m = Math.abs(x); curve[i] = Math.sign(x) * (m <= TH ? m : TH + (C - TH) * Math.tanh((m - TH) / (C - TH))); }
    lim.curve = curve; out.gain.value = soundOn ? 1 : 0; out.connect(lim); lim.connect(ac.destination);
    const clicks = {}; for (const k of ['start', 'stop', 'clunk']) { const d = renderClick(k); const b = ac.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); clicks[k] = b; }
    if (demo) out.gain.value = soundOn ? dB(SOUND.demoBoostDb) : 0;
    const A = { ac, out, clicks, node: null, el: null, pending: 1 }; audio = A;
    const [L, R] = renderMusic();
    try {
      if (ac.audioWorklet) {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
        await ac.audioWorklet.addModule(url); URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(ac, 'tape-reader', { outputChannelCount: [2] });
        node.port.postMessage({ L, R }); node.connect(out); A.node = node;
      } else throw new Error('no worklet');
    } catch (e) {
      const node = ac.createScriptProcessor(1024, 0, 2); A.el = makeReader(L, R, ac.sampleRate); node.onaudioprocess = ev => A.el(ev.outputBuffer); node.connect(out);
    }
    audioStarting = false; return A;
  }
  function makeReader(L, R, sr) {   // fallback reader with the same behaviour
    const N = L.length, k0 = sr / SR; let pos = 0, rate = 0, gain = 0, l0 = 0, l1 = 0, target = 1;
    const f = buf => { const ol = buf.getChannelData(0), orr = buf.getChannelData(1), r = target, mag = Math.abs(r), audible = mag > 0.001 ? Math.min(1, mag / 0.08) : 0, cut = 1 / (1 + Math.max(0, mag - 2) * 0.35);
      for (let i = 0; i < ol.length; i++) { rate += (r - rate) * 0.002; gain += (audible - gain) * 0.0015; const j = Math.floor(pos), fr = pos - j, k = (j + 1) % N;
        const a = L[j] * (1 - fr) + L[k] * fr, b = R[j] * (1 - fr) + R[k] * fr; l0 += (a - l0) * cut; l1 += (b - l1) * cut; ol[i] = l0 * gain; orr[i] = l1 * gain;
        pos += rate * k0; if (pos >= N) pos -= N; else if (pos < 0) pos += N; } };
    f.set = r => { target = r; }; return f;
  }
  function setMusicRate(r) {
    if (!audio) return; const k = audio.ac.sampleRate / SR;
    if (audio.node) audio.node.port.postMessage({ rate: r / k }); else if (audio.el) audio.el.set(r / k * (SR / audio.ac.sampleRate) * k);
  }
  function unlock() { ensureAudio().then(A => { if (A && A.ac.state === 'suspended') A.ac.resume(); }); }
  function sfx(kind) {
    if (!audio || !soundOn || quiet || still) return; const A = audio;
    const s = A.ac.createBufferSource(); s.buffer = A.clicks[kind] || A.clicks.clunk; s.connect(A.out); s.start();
  }
  function audioFrame() {
    if (!audio) return;
    let r = S.v;
    if (!demo && !S.playing && !S.drag && !S.coast && !S.seek && S.stopT < 0) r = 0;
    setMusicRate(clamp(r, -TAPE.maxRate, TAPE.maxRate));
  }

  // ---------- transport actions ----------
  function toggle() {
    if (S.drag) return;
    if (S.playing) { S.stopT = S.t; S.stopFrom = S.v; sfx('stop'); live.textContent = 'Paused'; }
    else { if (S.p >= 1) S.p = 0; S.playing = true; S.coast = false; S.startT = S.t; sfx('start'); live.textContent = 'Playing'; }
  }
  function seekBy(sec) {
    const to = clamp(S.p + sec / TAPE.total, 0, 1); S.seek = { to }; S.coast = false; S.wasPlaying = S.playing && S.stopT < 0; S.playing = false;
    S.seek.done = () => {};
  }
  // after a seek finishes, coast logic resumes play if it was playing
  const _step = step;

  // ---------- input ----------
  const toU = e => { const r = body.getBoundingClientRect(); return [(e.clientX - r.left) / u, (e.clientY - r.top) / u]; };
  let hinted = false; const firstUse = () => { if (!hinted) { hinted = true; hint.classList.add('tp-gone'); } };
  function onDown(e) {
    if (still || demo) { unlock(); return; }
    unlock(); firstUse();
    const [x, y] = toU(e);
    const dL = Math.hypot(x - Ly.cL[0], y - Ly.cL[1]), dR = Math.hypot(x - Ly.cR[0], y - Ly.cR[1]);
    const [rL, rR] = radii(S.p, Ly);
    let kind = 'tap';
    const pad = Ly === PORT ? 16 : 8;
    if (dL <= Math.max(rL, Ly.rMin) + pad && dL > Ly.hub * 0.3) kind = 'reelL'; else if (dR <= Math.max(rR, Ly.rMin) + pad && dR > Ly.hub * 0.3) kind = 'reelR';
    else if (y > Ly.gL[1] - (Ly === PORT ? 30 : 18) && y < Ly.bh - 44 && x > Ly.gL[0] - 24 && x < Ly.gR[0] + 24) kind = 'bar';
    const c = kind === 'reelR' ? Ly.cR : Ly.cL;
    S.drag = { id: e.pointerId, kind, x0: x, y0: y, t0: performance.now(), moved: false, lastX: x, lastA: Math.atan2(y - c[1], x - c[0]), lastMs: performance.now(), moveMs: performance.now(), vEst: 0, p0: S.p, c };
    S.seek = null;
    try { body.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    const D = S.drag; if (!D || D.id !== e.pointerId) return;
    const [x, y] = toU(e);
    if (!D.moved && Math.hypot(x - D.x0, y - D.y0) > 4) {
      D.moved = true;
      if (D.kind !== 'tap') { D.wasPlaying = S.playing && S.stopT < 0; S.wasPlaying = D.wasPlaying; S.playing = false; S.coast = false; S.stopT = -1; }
    }
    if (!D.moved || D.kind === 'tap') return;
    let dp = 0;
    if (D.kind === 'bar') {
      const span = (Ly.gR[0] - Ly.gL[0]);
      dp = (x - D.lastX) / span * 0.5;
    } else {
      const a = Math.atan2(y - D.c[1], x - D.c[0]); let da = a - D.lastA; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      D.lastA = a;
      const R = D.kind === 'reelL' ? radii(S.p, Ly)[0] : radii(S.p, Ly)[1];
      // turning a reel counter-clockwise (negative canvas angle) winds forward
      dp = -da * R / Ltot;   // 1:1: the grabbed reel turns exactly with the pointer
    }
    D.lastX = x;
    const p0 = S.p; S.p = clamp(S.p + dp, 0, 1);
    const real = S.p - p0; syncAngles();
    const now = performance.now(); const dtm = Math.max(1 / 240, (now - D.lastMs) / 1000); D.lastMs = now; D.moveMs = now;
    const inst = real / dtm * TAPE.total;
    D.vEst += (inst - D.vEst) * 0.5; S.v = clamp(D.vEst, -TAPE.maxRate, TAPE.maxRate);
  }
  function onUp(e) {
    const D = S.drag; if (!D || D.id !== e.pointerId) return; S.drag = null;
    if (!D.moved) { if (performance.now() - D.t0 < 600) toggle(); return; }
    if (D.kind === 'tap') return;
    S.coast = true; S.coastT = 0; S.coastFrom = clamp(D.vEst, -TAPE.maxRate, TAPE.maxRate); S.v = S.coastFrom;
  }
  on(body, 'pointerdown', onDown); on(body, 'pointermove', onMove); on(body, 'pointerup', onUp); on(body, 'pointercancel', onUp);
  on(window, 'keydown', e => {
    if (still || demo || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('.links')) return;
    unlock(); firstUse();
    const k = e.key;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); toggle(); return; }
    const m = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 15, PageDown: -15 }[k];
    if (m) { e.preventDefault(); seekBy(m); }
    if (k === 'Home') { e.preventDefault(); seekBy(-S.p * TAPE.total); }
    if (k === 'End') { e.preventDefault(); seekBy((1 - S.p) * TAPE.total); }
  });
  if (opts.soundEl) on(opts.soundEl, 'click', () => {
    soundOn = !soundOn; opts.soundEl.setAttribute('aria-pressed', String(soundOn)); opts.soundEl.querySelector('b').textContent = soundOn ? 'On' : 'Off';
    ensureAudio().then(A => { if (A) { if (A.ac.state === 'suspended') A.ac.resume(); A.out.gain.setTargetAtTime(soundOn ? (demo ? dB(SOUND.demoBoostDb) : 1) : 0, A.ac.currentTime, 0.02); } });
  });

  // ---------- run ----------
  let frozen = false, raf = 0, last = 0, acc = 0, frames = 0, fpsT = 0, fps = 0;
  const DT = 1 / 120;
  function start() {
    layout(); init(); draw(); root.classList.add('tp-in');
    if (still) { window.__tapeReady = true; return; }
    const loop = now => {
      raf = requestAnimationFrame(loop);
      if (frozen) return;
      if (!last) last = now; const dt = Math.min(0.1, (now - last) / 1000); last = now;
      acc += dt; let n = 0; while (acc >= DT && n < 16) { step(DT); acc -= DT; n++; }
      // drag velocity decays toward zero when the pointer rests
      if (S.drag && S.drag.moved && performance.now() - S.drag.moveMs > 60) { S.drag.vEst *= 0.8; S.v = S.drag.vEst; }
      if (S.seek === null && S.wasPlaying && !S.coast && !S.playing && false) {}
      draw();
      frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
    };
    raf = requestAnimationFrame(loop);
  }
  const ready = fontReady.then(start);
  const ro = new ResizeObserver(() => { if (!opts.rec) { layout(); if (still) draw(); } }); ro.observe(host);
  return {
    ready,
    frame(n) { frozen = true; quiet = true; init(); S.t = n / 30; if (demo) demoState(S.t); draw(); const [rL, rR] = radii(S.p, Ly); return { frame: n, t: n / 30, p: S.p, rL, rR, thL: S.thL, thR: S.thR, led: S.led, wave: S.wave, v: S.v }; },
    stats: () => ({ fps: Math.round(fps), p: S.p, thL: S.thL, thR: S.thR, coast: S.coast, u, body: (() => { const r = body.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })(), centres: [Ly.cL, Ly.cR], v: S.v, playing: S.playing, r: radii(S.p, Ly), mode: S.mode, led: S.led, audio: !!audio, layout: Ly === PORT ? 'port' : 'land' }),
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); offs.forEach(f => f()); if (audio) audio.ac.close(); root.remove(); css.remove(); },
  };
}
