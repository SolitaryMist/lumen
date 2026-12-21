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
  bw: 360, bh: 440, br: 24, edge: 24,
  panel: { x: 16, y: 64, w: 328, h: 312, r: 20 },
  c: { x: 180, y: 212 },
  ring: { ro: 96, ri: 82 }, clip: 76.5, pivot: 80,
  read: { x: 34, base: 104, size: 28 }, ev: { x: 326, base: 104, size: 13, right: true },
  scale: { x0: 48, x1: 312, y: 344, size: 12, horizontal: true },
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
export const SPRING = { wn: 28, zeta: 0.72 };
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
    '.ap-hit{position:absolute;inset:0;outline:none}' +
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
  const g = canvas.getContext('2d');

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
      // magnetic well: gentle pull toward the nearest detent while held
      const near = Math.round(E.drag.p);
      const well = -0.06 * Math.sin(TAU * E.drag.p);
      E.p = clamp(E.drag.p + well * 0.5, -0.25, 5.25);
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
  const N = 9, STEP = TAU / N;
  const BETA0 = 0.62, KB = 0.5;
  function betaOf(a, piv) { const x = clamp(a / piv, 0.02, 0.999); return BETA0 + KB * (Math.acos(x) - Math.acos(clamp(36 * S / piv, 0.02, 0.999))); }
  // blade i: everything inside the clip circle on the outer side of its straight inner edge
  function bladePath(ctx, i, a, rot, C, piv) {
    const ai = rot + i * STEP;
    const na = ai + betaOf(a, piv);
    const nx = Math.cos(na), ny = Math.sin(na), tx = -ny, ty = nx;
    const Mx = C.x + a * nx, My = C.y + a * ny;
    const L = 400 * S, D = 400 * S;
    ctx.moveTo(Mx - tx * L, My - ty * L);
    ctx.lineTo(Mx + tx * L, My + ty * L);
    ctx.lineTo(Mx + tx * L + nx * D, My + ty * L + ny * D);
    ctx.lineTo(Mx - tx * L + nx * D, My - ty * L + ny * D);
    ctx.closePath();
    return { Mx, My, nx, ny, tx, ty, na, ai };
  }
  function bladeFill(C, clip) {
    const bgd = g.createLinearGradient(C.x - clip * 0.8, C.y - clip, C.x + clip * 0.6, C.y + clip);
    bgd.addColorStop(0, '#2C2F36'); bgd.addColorStop(0.45, '#23262B'); bgd.addColorStop(1, '#191B1F');
    return bgd;
  }
  function paintBlade(i, a, rot, C, piv, clip) {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 4 * S * k; g.shadowOffsetX = 2 * S * k; g.shadowOffsetY = 3 * S * k;
    g.beginPath(); const inf = bladePath(g, i, a, rot, C, piv);
    g.fillStyle = bladeFill(C, clip); g.fill();
    g.restore();
    brushed(i, a, rot, C, piv);
    bevel(inf);
    return inf;
  }

  // faint one-direction brushed texture on the blade surface, clipped to this blade
  let brush = null;
  function brushed(i, a, rot, C, piv) {
    if (!brush) {
      brush = document.createElement('canvas'); brush.width = brush.height = 128; const x = brush.getContext('2d');
      const rnd = xorshift(0x021b);
      for (let y = 0; y < 128; y++) { const v = rnd(); x.fillStyle = v > 0 ? 'rgba(255,255,255,' + (0.04 * Math.abs(v)).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.10 * Math.abs(v)).toFixed(3) + ')'; x.fillRect(0, y, 128, 1); }
    }
    g.save(); g.beginPath(); bladePath(g, i, a, rot, C, piv); g.clip();
    g.save(); g.translate(C.x, C.y); g.rotate(-Math.PI / 4 + i * STEP);
    g.fillStyle = g.createPattern(brush, 'repeat'); g.fillRect(-200 * S, -200 * S, 400 * S, 400 * S);
    g.restore(); g.restore();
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
    annulus(C, ro, ro - 1.2 * S, Math.PI * 0.75, Math.PI * 1.75, 'rgba(255,255,255,0.14)');
    annulus(C, ro, ro - 1.2 * S, -Math.PI * 0.25, Math.PI * 0.75, 'rgba(0,0,0,0.45)');
    annulus(C, ri + 1.2 * S, ri, 0, TAU, 'rgba(0,0,0,0.5)');
  }
  function annulus(C, r1, r0, a0, a1, style) {
    g.beginPath(); g.arc(C.x, C.y, r1, a0, a1); g.arc(C.x, C.y, r0, a1, a0, true); g.closePath(); g.fillStyle = style; g.fill();
  }

  function drawBlades(C, a, ringRot, p) {
    const clip = Ly.clip, piv = Ly.pivot;
    const rot = -Math.PI / 2 + ringRot;
    g.save(); g.beginPath(); ring(g, C, Ly.ring.ri); g.clip();
    const tg = g.createRadialGradient(C.x, C.y, clip * 0.6, C.x, C.y, Ly.ring.ri);
    tg.addColorStop(0, '#141518'); tg.addColorStop(1, '#0E0F11');
    g.fillStyle = tg; g.fillRect(C.x - Ly.ring.ri, C.y - Ly.ring.ri, Ly.ring.ri * 2, Ly.ring.ri * 2);
    g.beginPath(); ring(g, C, clip); g.clip();
    g.fillStyle = COLOR.hole; g.fillRect(C.x - clip, C.y - clip, clip * 2, clip * 2);
    drawLight(C, a, p);
    const info = [];
    for (let i = 0; i < N; i++) info[i] = paintBlade(i, a, rot, C, piv, clip);
    // cyclic overlap: blade 8 lies over the trailing part of blade 0, blade 0 lies over blade 8 on its leading part
    g.save();
    const lead = rot + betaOf(a, piv);
    g.beginPath(); g.moveTo(C.x, C.y); g.arc(C.x, C.y, clip * 1.5, lead - STEP * 0.15, lead + STEP * 0.62); g.closePath(); g.clip();
    paintBlade(0, a, rot, C, piv, clip);
    g.restore();
    // warm edge reflection where each blade meets the opening
    const warm = 0.18 * (0.45 + 0.55 * (1 - a / (56 * S)));
    for (let i = 0; i < N; i++) {
      const inf = info[i], L = 90 * S, o = 1.5 * S;
      g.beginPath();
      g.moveTo(inf.Mx - inf.tx * L, inf.My - inf.ty * L);
      g.lineTo(inf.Mx + inf.tx * L, inf.My + inf.ty * L);
      g.lineTo(inf.Mx + inf.tx * L + inf.nx * o, inf.My + inf.ty * L + inf.ny * o);
      g.lineTo(inf.Mx - inf.tx * L + inf.nx * o, inf.My - inf.ty * L + inf.ny * o);
      g.closePath(); g.fillStyle = 'rgba(255,181,71,' + warm.toFixed(3) + ')'; g.fill();
    }
    g.restore(); g.restore();
  }
  function bevel(inf, a) {
    const lit = -(-inf.ny - inf.nx) / Math.SQRT2; // edge faces centre; outward normal vs light from top-left
    const face = (inf.nx + inf.ny) / Math.SQRT2; // +1 when the edge faces bottom-right? 
    const t = clamp((-(inf.nx + inf.ny) / Math.SQRT2 + 1) / 2, 0, 1);
    const A = hex(COLOR.bevelDark), B = hex(COLOR.bevelLit);
    const col = A.map((v, j) => Math.round(lerp(v, B[j], t)));
    const L = 80 * S, w = Math.max(0.8, 1 * S);
    g.beginPath();
    g.moveTo(inf.Mx - inf.tx * L, inf.My - inf.ty * L); g.lineTo(inf.Mx + inf.tx * L, inf.My + inf.ty * L);
    g.lineTo(inf.Mx + inf.tx * L + inf.nx * w, inf.My + inf.ty * L + inf.ny * w); g.lineTo(inf.Mx - inf.tx * L + inf.nx * w, inf.My - inf.ty * L + inf.ny * w);
    g.closePath(); g.fillStyle = 'rgb(' + col + ')'; g.fill();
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
      master.connect(ctx.destination);
      const len = Math.round(ctx.sampleRate * 0.08); noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = noiseBuf.getChannelData(0), rnd = xorshift(0x021);
      for (let i = 0; i < len; i++) d[i] = rnd();
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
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
      D.p = clamp(D.p + dp, -0.2, 5.2);
      wake();
    });
    const up = e => {
      const D = E.drag; if (!D || D.id !== e.pointerId) return;
      E.drag = null;
      setTarget(clamp(Math.round(D.p), 0, 5), 'drag');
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
    if (demoQ && !reduced) { E.demo = true; E.demoLast = 0; E.t = 0; }
    draw(); root.classList.add('ap-in');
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
