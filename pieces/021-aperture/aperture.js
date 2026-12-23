// Lumen 021 · Aperture: a 6-stop aperture selector made of 9 matte black anodized aluminium blades.
// Turn the outer ring or pick a stop on the right scale; the blades open and close together and settle with a ratchet detent.

export const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  panel: { x: 52, y: 76, w: 616, h: 260, r: 22 },
  c: { x: 360, y: 206 },
  ring: { ro: 108, ri: 92 }, clip: 86, pivot: 90,
  read: { x: 86, base: 214, size: 36 }, ev: { x: 86, base: 238, size: 13 },
  scale: { x0: 596, x1: 634, y0: 128, dy: 31, size: 13 },
};
export const PORT = {
  bw: 360, bh: 480, br: 24, edge: 24,
  panel: { x: 14, y: 58, w: 332, h: 356, r: 20 },
  c: { x: 180, y: 228 },
  ring: { ro: 124, ri: 106 }, clip: 99, pivot: 104,
  read: { x: 32, base: 104, size: 32 }, ev: { x: 328, base: 104, size: 13, right: true },
  scale: { x0: 44, x1: 316, y: 390, size: 13, horizontal: true },
};
export const COLOR = {
  page: '#0B0B0C', body: '#16171A', panelTop: '#191B1F', panelBot: '#121316',
  ring: '#2A2D33', mark: '#D8DCE2', bladeTop: '#1F2126', bladeBot: '#16181C',
  bevelLit: '#585E68', bevelDark: '#2C3037', hole: '#0C0B0A',
  amber: '#FFB547', core: '#FFE2A8',
  text: '#E8E6E1', muted: '#8A8A8A', evText: '#7C8088', statusIdle: '#4B4E54', statusOn: '#B9B6B0',
};
export const STOPS = ['f/1.4', 'f/2', 'f/2.8', 'f/4', 'f/5.6', 'f/11'];
export const RADII = [56, 46, 36, 27, 19, 11];
export const EVS = ['EV 0.0', 'EV \u22121.0', 'EV \u22122.0', 'EV \u22123.0', 'EV \u22124.0', 'EV \u22126.0'];
export const SPRING = { wn: 28, zeta: 0.69 };
export const RING = { perStop: 14 * Math.PI / 180, detents: 72 };
export const START = 2;
export const LOOP = 7.5, DT = 1 / 240;
// demo timeline: [time, target stop]; spring carries the motion between targets

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (a, b) => ((a % b) + b) % b;
const lerp = (a, b, t) => a + (b - a) * t;
function radiusAt(p) {
  const i = clamp(Math.floor(p), 0, 5), j = Math.min(5, i + 1), f = clamp(p - i, 0, 1);
  return lerp(RADII[i], RADII[j], f);
}
function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function xorshift(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 * 2 - 1; }; }

export function mountAperture(host, opts = {}) {
  const still = !!(opts.og || opts.rec || opts.card), demoQ = !!opts.demo;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const soundBtn = opts.soundEl;
  const offs = []; const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs[offs.length] = () => el.removeEventListener(ev, fn, o); };

  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try { if (typeof FontFace === 'function' && document.fonts) { const ff = new FontFace('Inter Var', 'url(' + new URL('./inter-var.woff2', import.meta.url).href + ')', { weight: '100 900' }); document.fonts.add(ff); fontReady = ff.load().catch(() => {}); } } catch (e) {}

  const css = document.createElement('style');
  css.textContent =
    '.ap{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.ap.ap-in{opacity:1}' +
    '.ap-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.6),0 24px 48px -18px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.4)}' +
    '.ap-body canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.ap-hit{position:absolute;inset:0;outline:none;touch-action:none}' +
    '.ap-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1}' +
    '.ap-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
    '.ap-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.ap-no{font-size:13px;color:' + COLOR.muted + '}' +
    '.ap-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.statusIdle + ';transition:background-color 160ms ease}' +
    '.ap-status.on{background:' + COLOR.statusOn + '}' +
    '.ap-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
    '.ap-focus{position:absolute;border-radius:50%;box-shadow:0 0 0 2px rgba(232,230,225,.55);opacity:0;pointer-events:none}' +
    '.ap-hit:focus-visible ~ .ap-focus{opacity:1}' +
    '.ap-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    'body.og .ap-hint{display:none}';
  host.appendChild(css);

  const root = document.createElement('div'); root.className = 'ap';
  const mk = (cls, parent, txt, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; if (txt) e.textContent = txt; (parent || root).appendChild(e); return e; };
  const body = mk('ap-body');
  const canvas = document.createElement('canvas'); body.appendChild(canvas);
  const hit = mk('ap-hit', body); hit.tabIndex = 0; hit.setAttribute('role', 'spinbutton');
  hit.setAttribute('aria-label', 'Aperture stop'); hit.setAttribute('aria-valuemin', '0'); hit.setAttribute('aria-valuemax', '5');
  hit.setAttribute('aria-orientation', 'vertical');
  const focusRing = mk('ap-focus', body);
  const brand = mk('ap-t ap-brand', body, 'LUMEN'), name = mk('ap-t ap-name', body, 'Aperture'), no = mk('ap-t ap-no', body, 'N\u00BA 021');
  const status = mk('ap-status', body);
  const live = mk('ap-sr', body); live.setAttribute('aria-live', 'polite');
  const hint = mk('ap-hint', root, 'Turn the ring or pick a stop');
  host.appendChild(root);
  let g = canvas.getContext('2d');

  function grainURL(size, alpha, seed) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), r = xorshift(seed);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() > 0 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.round(255 * alpha * Math.abs(r())); }
    x.putImageData(im, 0, 0); return c.toDataURL();
  }
  const grain = grainURL(128, 0.03, 0x21);
  if (opts.page) { document.documentElement.style.background = COLOR.page + ' url(' + grain + ')'; document.body.style.background = 'transparent'; }
  body.style.backgroundImage = 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 42%), linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.03) 34%, transparent 48%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.25), transparent 60%), url(' + grain + ')';

  // ---------- layout ----------
  let Ly = LAND, u = 1, dpr = 1, k = 1, base = null, top = 0, left = 0, S = 1;
  const BASE = 0.864;
  function place(el, x, bl, size) { el.style.fontSize = size + 'px'; el.style.left = (x * u) + 'px'; el.style.top = (bl * u - BASE * size) + 'px'; }
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    Ly = (vw < 600 && vh > vw) ? PORT : LAND;
    S = Ly.ring.ro / LAND.ring.ro;
    u = Math.min((vh * 0.8) / Ly.bh, (vw * 0.92) / Ly.bw);
    dpr = Math.min(2, devicePixelRatio || 1); k = u * dpr;
    const bw = Ly.bw * u, bh = Ly.bh * u; left = (vw - bw) / 2; top = (vh - bh) / 2;
    Object.assign(body.style, { left: left + 'px', top: top + 'px', width: bw + 'px', height: bh + 'px', borderRadius: (Ly.br * u) + 'px', backgroundSize: 'auto, auto, auto, 128px 128px' });
    canvas.width = Math.round(bw * dpr); canvas.height = Math.round(bh * dpr);
    const e = Ly.edge;
    brand.style.left = e * u + 'px'; brand.style.top = e * u + 'px';
    const nfs = clamp(32 * u, 22, 32);
    place(name, e, Ly.bh - e, nfs);
    no.style.right = e * u + 'px'; no.style.left = 'auto'; no.style.top = ((Ly.bh - e) * u - BASE * 13) + 'px';
    const nw = name.getBoundingClientRect().width;
    status.style.left = (e * u + nw + 14 * u) + 'px'; status.style.top = ((Ly.bh - e - 11) * u) + 'px';
    hint.style.top = (top + bh + 24) + 'px';
    const C = Ly.c, R = Ly.ring.ro;
    Object.assign(focusRing.style, { left: (C.x - R) * u - 4 + 'px', top: (C.y - R) * u - 4 + 'px', width: 2 * R * u + 8 + 'px', height: 2 * R * u + 8 + 'px' });
    paintBase();
  }

  // static layer: body already painted by CSS; panel gradient + vignette + blue-noise-ish dither, ring well
  function paintBase() {
    base = document.createElement('canvas'); base.width = canvas.width; base.height = canvas.height;
    const b = base.getContext('2d'); b.setTransform(k, 0, 0, k, 0, 0);
    const P = Ly.panel;
    b.save(); b.beginPath(); b.roundRect(P.x, P.y, P.w, P.h, P.r); b.clip();
    const lg = b.createLinearGradient(0, P.y, 0, P.y + P.h); lg.addColorStop(0, COLOR.panelTop); lg.addColorStop(1, COLOR.panelBot);
    b.fillStyle = lg; b.fillRect(P.x, P.y, P.w, P.h);
    const C = Ly.c;
    const vg = b.createRadialGradient(C.x, C.y, Ly.ring.ro, C.x, C.y, P.w * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    b.fillStyle = vg; b.fillRect(P.x, P.y, P.w, P.h);
    // recessed panel lip
    b.lineWidth = 1 / u * u; 
    b.restore();
    b.save(); b.beginPath(); b.roundRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1, P.r); b.lineWidth = 1;
    b.beginPath(); b.roundRect(P.x, P.y, P.w, P.h, P.r); b.roundRect(P.x + 1, P.y + 1, P.w - 2, P.h - 2, P.r - 1); b.fillStyle = 'rgba(0,0,0,0.55)'; b.fill('evenodd'); b.restore();
    b.save(); b.beginPath(); b.roundRect(P.x, P.y + 1, P.w, P.h - 1, P.r); b.roundRect(P.x + 1, P.y + 2, P.w - 2, P.h - 2, P.r - 1); b.fillStyle = 'rgba(255,255,255,0.045)'; b.fill('evenodd'); b.restore();
    // dither +-1 over panel
    const im = b.getImageData(0, 0, base.width, base.height), d = im.data, rnd = xorshift(0x0210);
    for (let i = 0; i < d.length; i += 4) { const n = Math.round(rnd()); d[i] = clamp(d[i] + n, 0, 255); d[i + 1] = clamp(d[i + 1] + n, 0, 255); d[i + 2] = clamp(d[i + 2] + n, 0, 255); }
    b.putImageData(im, 0, 0);
  }

  // ---------- state ----------
  const E = { t: 0, p: START, v: 0, target: START, settled: START, lastDet: START, drag: null, demo: false, demoIdx: 0, statusT: -1, events: [] };
  const bladesDrawn = [];

  // magnetic detent shaping: near a stop the ring holds (slope < 1), between stops it lets go and catches up (slope > 1)
  const MAG = 0.62;
  function magnet(x) { return x - MAG / TAU * Math.sin(TAU * x); }
  function resist(x, dp) {
    const nx = x + dp;
    void 0;
    return clamp(nx, -0.15, 5.15);
  }
  function spring(dt) {
    if (E.drag) return;
    const wn = SPRING.wn, z = reduced ? 1 : SPRING.zeta;
    const a = -wn * wn * (E.p - E.target) - 2 * z * wn * E.v;
    E.v += a * dt; E.p += E.v * dt;
    if (Math.abs(E.p - E.target) < 2e-4 && Math.abs(E.v) < 2e-3) { E.p = E.target; E.v = 0; }
  }
  function detentCheck(src) {
    const d = clamp(Math.round(E.p), 0, 5);
    if (d !== E.lastDet) {
      const dir = d > E.lastDet ? 1 : -1;
      for (let s = E.lastDet + dir; dir > 0 ? s <= d : s >= d; s += dir) { E.events[E.events.length] = { t: +E.t.toFixed(3), stop: s, src }; if (src !== 'silent') ratchet(s); }
      E.lastDet = d;
    }
  }
  function setTarget(n, src) {
    n = clamp(n, 0, 5); E.target = n; E.settled = n; syncAria();
    if (reduced) { if (n !== Math.round(E.p)) { E.p = n; E.v = 0; E.lastDet = n; E.events[E.events.length] = { t: +E.t.toFixed(3), stop: n, src }; if (src !== 'silent') ratchet(n); } }
    setStatus(); wake();
  }
  function setStatus() { status.classList.toggle('on', !!E.drag || Math.abs(E.p - E.target) > 1e-3 || Math.abs(E.v) > 1e-3); }

  function advance(dt) {
    E.t += dt;
    if (E.demo) runDemo();
    if (E.drag) {
      // follow the magnetically shaped drag position with a short lag, so each detent releases with a small snap
      const goal = magnet(E.drag.p);
      E.p += (goal - E.p) * (1 - Math.exp(-dt / 0.028));
    } else spring(dt);
    detentCheck(E.demo ? 'demo' : 'user');
    setStatus();
  }
  // demo path: piecewise eased moves through the script, returns the commanded position at loop time tl
  function demoPath(tl) {
    const seg = (t0, t1, a, b, e) => { const q = clamp((tl - t0) / (t1 - t0), 0, 1); return lerp(a, b, e ? 1 - Math.pow(1 - q, 3) : q * q * (3 - 2 * q)); };
    if (tl < 0.40) return 2;
    if (tl < 0.80) return seg(0.40, 0.80, 2, 1);
    if (tl < 0.92) return 1;
    if (tl < 1.30) return seg(0.92, 1.30, 1, 0);
    if (tl < 2.05) return 0;
    if (tl < 2.40) return seg(2.05, 2.40, 0, 1);
    if (tl < 2.55) return 1;
    if (tl < 2.90) return seg(2.55, 2.90, 1, 2);
    if (tl < 3.05) return 2;
    if (tl < 3.40) return seg(3.05, 3.40, 2, 3);
    if (tl < 3.60) return 3;
    if (tl < 3.80) return seg(3.60, 3.80, 3, 4);
    if (tl < 3.95) return 4;
    if (tl < 4.30) return seg(3.95, 4.30, 4, 5);
    if (tl < 5.50) return 5;
    if (tl < 6.70) return seg(5.50, 6.70, 5, 2, true);
    return 2;
  }
  function runDemo() {
    const tl = mod(E.t, LOOP);
    if (tl < E.demoLast - 1) { E.p = 2; E.v = 0; E.lastDet = 2; }
    E.demoLast = tl;
    E.target = demoPath(tl);
    E.settled = clamp(Math.round(E.p), 0, 5);
    syncAria();
  }

  // ---------- geometry ----------
  // Each blade is a circular arc edge: the blade is the exterior of a circle of radius RB whose centre Q lies
  // opposite the blade, so the arc passes at distance a (the opening radius) from the optical centre.
  const N = 9, STEP = TAU / N;
  const RB = 118;            // arc radius in landscape u (polish list: R_blade ≈ 118u)
  const SWING = 0.55;        // blade swing (rad) from f/1.4 to f/11, linkage rotation
  function swingOf(a) { return SWING * (RADII[0] * S - a) / ((RADII[0] - RADII[5]) * S); }
  function bladeGeom(i, a, rot) {
    const phi = rot + i * STEP + swingOf(a);
    const Rb = RB * S, d = Rb - a;
    return { phi, Rb, qx: -Math.cos(phi) * d, qy: -Math.sin(phi) * d };
  }
  // path of blade i: outside its arc circle, inside a generous box
  function bladePath(ctx, gm, C) {
    const B = 420 * S;
    ctx.moveTo(C.x - B, C.y - B); ctx.lineTo(C.x + B, C.y - B); ctx.lineTo(C.x + B, C.y + B); ctx.lineTo(C.x - B, C.y + B); ctx.closePath();
    ctx.moveTo(C.x + gm.qx + gm.Rb, C.y + gm.qy); ctx.arc(C.x + gm.qx, C.y + gm.qy, gm.Rb, 0, TAU);
  }
  function bladeFill(C, clip, i, rot) {
    // per-blade tone: blades facing the top-left light are slightly lighter, so layers read apart on the dark floor
    const ang = rot + i * STEP + swingOf(clip);
    const lit = -(Math.cos(ang) + Math.sin(ang)) / Math.SQRT2; // -1..1
    const lift = Math.round(6 * lit);
    const c0 = [36 + lift, 39 + lift, 45 + lift], c1 = [28 + lift, 31 + lift, 36 + lift], c2 = [19 + lift, 21 + lift, 25 + lift];
    const bgd = g.createLinearGradient(C.x - clip * 0.8, C.y - clip, C.x + clip * 0.6, C.y + clip);
    bgd.addColorStop(0, 'rgb(' + c0 + ')'); bgd.addColorStop(0.5, 'rgb(' + c1 + ')'); bgd.addColorStop(1, 'rgb(' + c2 + ')');
    return bgd;
  }
  // brushed streaks plus static +-1 noise, generated once per layout
  let brush = null, brushKey = '';
  function brushTile() {
    const key = dpr + 'x' + S;
    if (brush && brushKey === key) return brush;
    brushKey = key;
    const size = 256; brush = document.createElement('canvas'); brush.width = brush.height = size; const x = brush.getContext('2d');
    const im = x.createImageData(size, size), rnd = xorshift(0x021b);
    const streak = new Float32Array(size); for (let y = 0; y < size; y++) streak[y] = rnd();
    for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) {
      const j = (y * size + xx) * 4;
      const n = rnd(); const v = Math.round(n * 1.0 + streak[y] * 1.4);
      im.data[j] = im.data[j + 1] = im.data[j + 2] = v > 0 ? 255 : 0;
      im.data[j + 3] = Math.min(255, Math.abs(v) * 2.5);
    }
    x.putImageData(im, 0, 0);
    return brush;
  }
  // draw one blade with its shadow, texture and machined edge highlight
  function paintBlade(i, a, rot, C, clip) {
    const gm = bladeGeom(i, a, rot);
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.58)'; g.shadowBlur = 3.5 * S * k; g.shadowOffsetX = 2 * S * k; g.shadowOffsetY = 3 * S * k;
    g.beginPath(); bladePath(g, gm, C); g.fillStyle = bladeFill(C, clip, i, rot); g.fill('evenodd');
    g.restore();
    g.save(); g.beginPath(); bladePath(g, gm, C); g.clip('evenodd');
    g.save(); g.translate(C.x, C.y); g.rotate(gm.phi + Math.PI / 2);
    g.fillStyle = g.createPattern(brushTile(), 'repeat'); g.fillRect(-200 * S, -200 * S, 400 * S, 400 * S);
    g.restore();
    g.restore();
    edgeLine(gm, C);
    return gm;
  }
  // machined bevel along the arc edge: width 1.5u (>= 3px at 1080p), brightness by facing to the top-left light
  function edgeLine(gm, C) {
    const qx = C.x + gm.qx, qy = C.y + gm.qy;
    const w = 1.5 * S;
    const steps = 28, span = 1.25;
    const A = hex('#25282E'), Bl = hex('#4B515B');
    for (let j = 0; j < steps; j++) {
      const t0 = gm.phi - span + (2 * span) * j / steps, t1 = gm.phi - span + (2 * span) * (j + 1.15) / steps;
      const tm = (t0 + t1) / 2;
      const facing = -(Math.cos(tm) + Math.sin(tm)) / Math.SQRT2;
      const f = clamp((facing + 1) / 2, 0, 1);
      const col = A.map((v, q) => Math.round(lerp(v, Bl[q], f * f)));
      g.beginPath();
      g.arc(qx, qy, gm.Rb + w, t0, t1);
      g.arc(qx, qy, gm.Rb, t1, t0, true);
      g.closePath(); g.fillStyle = 'rgb(' + col + ')'; g.fill();
    }
  }

  // ---------- draw ----------
  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);
    const C = Ly.c, p = clamp(E.p, -0.3, 5.3), a = radiusAt(clamp(p, 0, 5)) * S * (p < 0 ? 1.01 : 1);
    const ringRot = (p - START) * RING.perStop;
    drawRing(C, ringRot);
    drawBlades(C, a, ringRot, p);
    drawText(p);
  }
  function ring(ctx, C, r) { ctx.moveTo(C.x + r, C.y); ctx.arc(C.x, C.y, r, 0, TAU); }
  function drawRing(C, rot) {
    const ro = Ly.ring.ro, ri = Ly.ring.ri;
    // drop shadow under the ring
    for (const [gr, al] of [[10, 0.10], [6, 0.14], [3, 0.18]]) { g.fillStyle = 'rgba(0,0,0,' + al + ')'; g.beginPath(); ring(g, { x: C.x, y: C.y + 3 }, ro + gr * 0.5); g.arc(C.x, C.y + 3, ro - 1, 0, TAU, true); g.fill('evenodd'); }
    g.save(); g.beginPath(); ring(g, C, ro); g.arc(C.x, C.y, ri, 0, TAU, true); g.clip('evenodd');
    const bg = g.createLinearGradient(C.x - ro, C.y - ro, C.x + ro, C.y + ro);
    bg.addColorStop(0, '#3A3E46'); bg.addColorStop(0.35, COLOR.ring); bg.addColorStop(1, '#1B1D21');
    g.fillStyle = bg; g.fillRect(C.x - ro, C.y - ro, ro * 2, ro * 2);
    // 72 knurl grooves, rotate with the ring
    const n = RING.detents;
    for (let i = 0; i < n; i++) {
      const t = rot + i * TAU / n;
      const c = Math.cos(t), s = Math.sin(t);
      const lit = -(c + s) / Math.SQRT2; // top-left light
      g.beginPath();
      const w = 0.9 * S;
      const r0 = ro - 1.5 * S, r1 = ro - 7 * S;
      g.moveTo(C.x + c * r0 - s * w, C.y + s * r0 + c * w); g.lineTo(C.x + c * r1 - s * w, C.y + s * r1 + c * w);
      g.lineTo(C.x + c * r1 + s * w, C.y + s * r1 - c * w); g.lineTo(C.x + c * r0 + s * w, C.y + s * r0 - c * w); g.closePath();
      g.fillStyle = lit > 0 ? 'rgba(255,255,255,' + (0.05 + 0.07 * lit).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.22 - 0.1 * lit).toFixed(3) + ')';
      g.fill();
      // groove shadow line
      g.beginPath(); g.moveTo(C.x + c * r0 + s * w, C.y + s * r0 - c * w); g.lineTo(C.x + c * r1 + s * w, C.y + s * r1 - c * w);
      g.lineTo(C.x + c * r1 + s * (w + 0.6), C.y + s * r1 - c * (w + 0.6)); g.lineTo(C.x + c * r0 + s * (w + 0.6), C.y + s * r0 - c * (w + 0.6)); g.closePath();
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill();
    }
    // index mark at the ring's top, turns with the ring: 2u x 8u
    g.save(); g.translate(C.x, C.y); g.rotate(rot);
    g.fillStyle = COLOR.mark; g.fillRect(-1 * S, -ro + 2 * S, 2 * S, 8 * S);
    g.restore();
    g.restore();
    // rim edges: top-left highlight, bottom-right dark edge (narrow filled annuli)
    // outer rim edge: one full ring with a 135 degree linear gradient, light at top-left, dark at bottom-right
    const rim = g.createLinearGradient(C.x - ro * Math.SQRT1_2, C.y - ro * Math.SQRT1_2, C.x + ro * Math.SQRT1_2, C.y + ro * Math.SQRT1_2);
    rim.addColorStop(0, 'rgba(255,255,255,0.14)');
    rim.addColorStop(0.42, 'rgba(255,255,255,0.05)');
    rim.addColorStop(0.58, 'rgba(0,0,0,0.12)');
    rim.addColorStop(1, 'rgba(0,0,0,0.45)');
    annulus(C, ro, ro - 1.2 * S, 0, TAU, rim);
    annulus(C, ri + 1.2 * S, ri, 0, TAU, 'rgba(0,0,0,0.5)');
  }
  function annulus(C, r1, r0, a0, a1, style) {
    g.beginPath(); g.arc(C.x, C.y, r1, a0, a1); g.arc(C.x, C.y, r0, a1, a0, true); g.closePath(); g.fillStyle = style; g.fill();
  }

  let layer = null;
  function getLayer() {
    if (!layer || layer.width !== canvas.width || layer.height !== canvas.height) { layer = document.createElement('canvas'); layer.width = canvas.width; layer.height = canvas.height; }
    return layer;
  }
  function drawBlades(C, a, ringRot, p) {
    const clip = Ly.clip;
    const rot = -Math.PI / 2 + ringRot;
    g.save(); g.beginPath(); ring(g, C, Ly.ring.ri); g.clip();
    const tg = g.createRadialGradient(C.x, C.y, clip * 0.6, C.x, C.y, Ly.ring.ri);
    tg.addColorStop(0, '#141518'); tg.addColorStop(1, '#0E0F11');
    g.fillStyle = tg; g.fillRect(C.x - Ly.ring.ri, C.y - Ly.ring.ri, Ly.ring.ri * 2, Ly.ring.ri * 2);
    g.beginPath(); ring(g, C, clip); g.clip();
    g.fillStyle = COLOR.hole; g.fillRect(C.x - clip, C.y - clip, clip * 2, clip * 2);
    drawLight(C, a, p);
    // cyclic stacking: blade i lies under blade i+1, and blade 8 lies under blade 0.
    // draw blade 0 first, then 1..8 (8 ends up over 0), then put blade 0 back on top everywhere except under blade 1.
    paintBlade(0, a, rot, C, clip);
    for (let i = 1; i < N; i++) paintBlade(i, a, rot, C, clip);
    const L = getLayer(), lg = L.getContext('2d');
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, L.width, L.height);
    lg.setTransform(k, 0, 0, k, 0, 0);
    lg.beginPath(); ring(lg, C, clip); lg.clip();
    const save = g; g = lg;
    paintBlade(0, a, rot, C, clip);
    lg.globalCompositeOperation = 'destination-out';
    // blades 1..4 are stacked above blade 0, so cut all of them out of the redrawn blade 0 (cutting only blade 1
    // let the back of blade 0 cover blades 2..4 near the top and left, leaving a texture step)
    lg.fillStyle = '#000';
    for (let j = 1; j <= 4; j++) { lg.beginPath(); bladePath(lg, bladeGeom(j, a, rot), C); lg.fill('evenodd'); }
    lg.globalCompositeOperation = 'source-over';
    g = save;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(L, 0, 0); g.restore();
    // warm edge reflection only near the opening: from the opening rim, fading to 0 about 20u further out along the arc
    const warmMax = 0.28 * (0.6 + 0.4 * (1 - a / (56 * S)));
    const inHole = (x, y) => { for (let j = 0; j < N; j++) { const go = bladeGeom(j, a, rot); if (Math.hypot(x - C.x - go.qx, y - C.y - go.qy) > go.Rb + 0.01) return false; } return true; };
    for (let i = 0; i < N; i++) {
      const gm = bladeGeom(i, a, rot), qx = C.x + gm.qx, qy = C.y + gm.qy, o = 1.5 * S;
      const steps = 48, span = 1.3;
      for (let q = 0; q < steps; q++) {
        const t0 = gm.phi - span + 2 * span * q / steps, t1 = gm.phi - span + 2 * span * (q + 1.1) / steps, tm = (t0 + t1) / 2;
        const px = qx + gm.Rb * Math.cos(tm), py = qy + gm.Rb * Math.sin(tm);
        // distance along the arc from the nearest point that borders the opening
        let best = Infinity;
        for (let m = -40; m <= 40; m++) {
          const tt = tm + m * 0.012;
          if (inHole(qx + (gm.Rb - 0.6 * S) * Math.cos(tt), qy + (gm.Rb - 0.6 * S) * Math.sin(tt))) best = Math.min(best, Math.abs(m * 0.012) * gm.Rb);
        }
        const radial = Math.hypot(px - C.x, py - C.y) - a;
        const dist = Math.max(best === Infinity ? 0 : best, radial);
        if (dist >= 20 * S) continue;
        const al = warmMax * (1 - dist / (20 * S));
        g.beginPath();
        g.arc(qx, qy, gm.Rb, t0, t1);
        g.arc(qx, qy, gm.Rb + o, t1, t0, true);
        g.closePath(); g.fillStyle = 'rgba(255,181,71,' + al.toFixed(3) + ')'; g.fill();
      }
    }
    g.restore(); g.restore();
  }
  function drawLight(C, a, p) {
    const f = a / (56 * S); // 1 open .. ~0.2 closed
    const glowR = a * (1.2 + 1.6 * f) + 6 * S;
    const gg = g.createRadialGradient(C.x, C.y, 0, C.x, C.y, glowR);
    gg.addColorStop(0, 'rgba(255,181,71,' + (0.55 + 0.35 * f).toFixed(3) + ')');
    gg.addColorStop(0.35, 'rgba(255,170,60,' + (0.22 + 0.25 * f).toFixed(3) + ')');
    gg.addColorStop(1, 'rgba(255,150,40,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(C.x, C.y, glowR, 0, TAU); g.fill();
    const rc = Math.max(1.2 * S, a * 0.36);
    const cg = g.createRadialGradient(C.x - rc * 0.2, C.y - rc * 0.2, 0, C.x, C.y, rc);
    cg.addColorStop(0, COLOR.core); cg.addColorStop(0.55, COLOR.amber); cg.addColorStop(1, 'rgba(255,150,50,0.85)');
    g.fillStyle = cg; g.beginPath(); g.arc(C.x, C.y, rc, 0, TAU); g.fill();
  }
  function drawText(p) {
    const idx = clamp(Math.round(E.settled), 0, 5);
    const shown = STOPS[idx];
    g.textBaseline = 'alphabetic';
    g.fillStyle = COLOR.text; g.font = '500 ' + (Ly.read.size) + 'px "Inter Var", sans-serif';
    g.textAlign = 'left'; g.fillText(shown, Ly.read.x, Ly.read.base);
    g.fillStyle = COLOR.evText; g.font = '400 ' + Ly.ev.size + 'px "Inter Var", sans-serif';
    if (Ly.ev.right) { g.textAlign = 'right'; g.fillText(EVS[idx], Ly.ev.x, Ly.ev.base); } else g.fillText(EVS[idx], Ly.ev.x, Ly.ev.base);
    const sc = Ly.scale;
    g.font = '500 ' + sc.size + 'px "Inter Var", sans-serif';
    for (let i = 0; i < 6; i++) {
      const on = i === idx;
      g.fillStyle = on ? COLOR.text : '#6A6E76';
      if (sc.horizontal) {
        const x = lerp(sc.x0, sc.x1, i / 5); g.textAlign = 'center'; g.fillText(STOPS[i], x, sc.y);
        if (on) { g.fillStyle = COLOR.text; g.fillRect(x - 2 * S, sc.y + 7, 4 * S, 1.5); }
      } else {
        const y = sc.y0 + i * sc.dy; g.textAlign = 'right'; g.fillText(STOPS[i], sc.x1, y + sc.size * 0.36);
        if (on) { g.fillStyle = COLOR.text; g.fillRect(sc.x1 + 6, y - 0.75, 4, 1.5); }
      }
    }
  }
  function syncAria() {
    const i = clamp(Math.round(E.settled), 0, 5);
    hit.setAttribute('aria-valuenow', String(i)); hit.setAttribute('aria-valuetext', STOPS[i] + ', ' + EVS[i]);
    live.textContent = STOPS[i];
  }

  // ---------- sound ----------
  let ctx = null, master = null, soundOn = true, noiseBuf = null;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' }); master = ctx.createGain(); master.gain.value = soundOn ? 1 : 0;
      // safety limiter on the main bus: linear below -24 dBFS, saturating towards a ceiling of -22.5 dBFS
      const lim = ctx.createWaveShaper(); lim.curve = limiterCurve(); lim.oversample = '4x';
      master.connect(lim); lim.connect(ctx.destination);
      const len = Math.round(ctx.sampleRate * 0.08); noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = noiseBuf.getChannelData(0), rnd = xorshift(0x021);
      for (let i = 0; i < len; i++) d[i] = rnd();
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  function limiterCurve() {
    const n = 4096, c = new Float32Array(n), th = Math.pow(10, -24 / 20), ceil = Math.pow(10, -22.5 / 20);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
      const y = ax <= th ? ax : th + (ceil - th) * Math.tanh((ax - th) / (ceil - th));
      c[i] = Math.sign(x) * y;
    }
    return c;
  }
  function ratchet(stop) {
    if (!ctx || ctx.state !== 'running' || !soundOn) return;
    const t = ctx.currentTime + 0.002, s = clamp(stop, 0, 5);
    const up = s / 5; // smaller opening, slightly higher pitch
    // 1) blade metal short pulse: high-pass 1.8k + band-pass 2600 + s*320, Q 3.5, decay 26 ms
    const n = ctx.createBufferSource(); n.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + s * 320; bp.Q.value = 3.5;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.10, t + 0.0015); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);
    n.connect(hp); hp.connect(bp); bp.connect(ng); ng.connect(master); n.start(t); n.stop(t + 0.05);
    // 2) ratchet seat: sine sweep 360 -> 110 Hz over 18 ms, decay 22 ms, plus a light wooden harmonic
    const o = ctx.createOscillator(); o.type = 'sine';
    const f0 = 360 * (1 + 0.18 * up), f1 = 110 * (1 + 0.18 * up);
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.018);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.048, t + 0.001); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
    o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.04);
    const h = ctx.createOscillator(); h.type = 'triangle'; h.frequency.setValueAtTime(f0 * 2.7, t); h.frequency.exponentialRampToValueAtTime(f1 * 2.4, t + 0.016);
    const hg = ctx.createGain(); hg.gain.setValueAtTime(0.0001, t); hg.gain.exponentialRampToValueAtTime(0.012, t + 0.001); hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    h.connect(hg); hg.connect(master); h.start(t); h.stop(t + 0.03);
  }
  function setSound(v) {
    soundOn = v; if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(soundOn ? 1 : 0, t + 0.02); }
  }

  // ---------- input ----------
  let raf = 0, lastNow = 0, acc = 0, hinted = false, wheelAcc = 0, wheelT = 0;
  const toBody = e => { const r = body.getBoundingClientRect(); return [(e.clientX - r.left) / u, (e.clientY - r.top) / u]; };
  function firstGesture() { if (E.demo) { E.demo = false; } if (!hinted) { hinted = true; hint.style.opacity = '0'; } }
  function scaleHit(x, y) {
    const sc = Ly.scale;
    for (let i = 0; i < 6; i++) {
      if (sc.horizontal) { const cx = lerp(sc.x0, sc.x1, i / 5); if (Math.abs(x - cx) < 22 && Math.abs(y - sc.y) < 18) return i; }
      else { const cy = sc.y0 + i * sc.dy; if (x > sc.x0 - 26 && x < sc.x1 + 24 && Math.abs(y - cy) < sc.dy / 2) return i; }
    }
    return -1;
  }
  if (!still) {
    if (soundBtn) { on(soundBtn, 'pointerup', () => { ensureAudio(); setSound(!soundOn); }); on(soundBtn, 'keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ensureAudio(); setSound(!soundOn); } }); }
    on(hit, 'pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.cancelable) e.preventDefault(); // keep a vertical drag on the ring from turning into a page gesture
      ensureAudio(); firstGesture();
      const [x, y] = toBody(e);
      const si = scaleHit(x, y);
      if (si >= 0) { setTarget(si, 'scale'); hit.focus({ preventScroll: true }); return; }
      const C = Ly.c, dx = x - C.x, dy = y - C.y, r = Math.hypot(dx, dy);
      if (r > Ly.ring.ro + 14) return;
      E.drag = { id: e.pointerId, ang: Math.atan2(dy, dx), x, y, p: E.p, moved: false, r };
      E.v = 0; try { hit.setPointerCapture(e.pointerId); } catch (err) {}
      hit.focus({ preventScroll: true });
      setStatus(); wake();
    });
    on(hit, 'pointermove', e => {
      const D = E.drag; if (!D || D.id !== e.pointerId) return;
      const [x, y] = toBody(e), C = Ly.c, dx = x - C.x, dy = y - C.y, r = Math.hypot(dx, dy);
      let dp;
      if (D.r > 30 * S && r > 24 * S) {
        const ang = Math.atan2(dy, dx); let da = ang - D.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
        D.ang = ang; dp = da / RING.perStop;
      } else {
        dp = ((x - D.x) + (y - D.y)) / (26 * S); D.ang = Math.atan2(dy, dx);
      }
      D.x = x; D.y = y;
      if (Math.abs(dp) > 0.001) D.moved = true;
      D.p = clamp(D.p + dp, -0.15, 5.15);
      wake();
    });
    const up = e => {
      const D = E.drag; if (!D || D.id !== e.pointerId) return;
      E.drag = null;
      // settle on the detent the shaped position is in; give a little velocity toward it for the elastic landing
      const n = clamp(Math.round(D.p), 0, 5);
      setTarget(n, 'drag');
    };
    on(hit, 'pointerup', up); on(hit, 'pointercancel', up);
    on(hit, 'wheel', e => {
      e.preventDefault(); ensureAudio(); firstGesture();
      const now = performance.now(); if (now - wheelT > 240) wheelAcc = 0; wheelT = now;
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) > 40) { const dir = wheelAcc > 0 ? 1 : -1; wheelAcc = 0; setTarget(E.settled + dir, 'wheel'); }
    }, { passive: false });
    on(hit, 'keydown', e => {
      ensureAudio(); firstGesture();
      let n = null;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') n = E.settled - 1;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') n = E.settled + 1;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = 5;
      if (n === null) return;
      e.preventDefault(); setTarget(n, 'key');
    });
    on(window, 'resize', () => { layout(); draw(); });
  }
  function frame(now) {
    const el = Math.min(0.1, (now - lastNow) / 1000); lastNow = now; acc += el; let n = 0;
    while (acc >= DT && n < 48) { advance(DT); acc -= DT; n++; }
    if (n === 48) acc = 0;
    draw();
    const busy = E.demo || E.drag || Math.abs(E.p - E.target) > 1e-4 || Math.abs(E.v) > 1e-3;
    raf = busy ? requestAnimationFrame(frame) : 0;
  }
  function wake() { if (!raf && !still) { lastNow = performance.now(); raf = requestAnimationFrame(frame); } }

  const start = () => {
    layout(); syncAria();
    if (demoQ && !reduced) { E.demo = true; E.demoLast = 0; E.t = 0; hint.style.display = 'none'; }
    draw();
    // deterministic capture modes show the finished frame at once, with no entrance fade
    if (still || demoQ) root.style.transition = 'none';
    root.classList.add('ap-in');
    if (still) window.__apertureReady = true;
    wake();
  };
  let alive = true, readyRes; const ready = new Promise(r => { readyRes = r; });
  fontReady.then(() => { if (!alive) return; start(); readyRes(api); });
  const api = {
    ready: null,
    stop() { return E.settled; },
    pos() { return E.p; },
    events() { return E.events.slice(); },
    set(n) { setTarget(n, 'api'); },
    destroy() { alive = false; cancelAnimationFrame(raf); raf = 0; offs.forEach(f => f()); if (ctx) ctx.close(); ctx = null; host.innerHTML = ''; },
  };
  api.ready = ready;
  return api;
}
