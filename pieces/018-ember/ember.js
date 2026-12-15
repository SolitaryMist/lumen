// Ember — a stick of incense as a countdown.
// The stick's remaining length is the time left. The glowing tip is the amber dot; ash builds on top of it and, once it
// is too long, cracks, breaks off and falls into the dish. Smoke is a line of particles that rises, waves and curls.
// Tap to pause or resume, drag along the stick to set the time, tap again to relight when it has burned down.
// Every tuning value lives in the constants below; the page and the ?rec mode share them.

// ---------- constants ----------
export const COLOR = {
  bg0: [33, 29, 25], bg1: [21, 19, 17], bg2: [12, 11, 10],   // warm charcoal: centre, mid, edge
  stick: ['#BFB6A6', '#F3EEE4', '#E6DFD2', '#A99F8E'],        // bone white across the cylinder (left edge → right edge)
  speck: 'rgba(120,104,86,0.22)',
  char: '#3A2E26',                                            // the burned band under the tip
  amber: [255, 181, 71], amberHot: [255, 226, 176],
  ashLow: [74, 63, 56], ashMid: [143, 136, 128], ashTop: [176, 170, 162],
  smoke: [222, 216, 206], smokeWarm: [255, 214, 160],
  dish: '#25211D', dishRim: 'rgba(232,226,214,0.10)', holder: '#2E2924',
  text: '#CFC8BC', textDim: '#7C756B',
};
// scene in units u (u = viewport height / 1000 in landscape)
export const SCENE = { plateDy: 320, holderH: 34, holderW: 60, dishRx: 220, dishRy: 16, L: 600, stickW: 26, ashW: 28,
  readDy: 64, hintDy: 98 };
// ?card and ?og frame the tip: the scale is zoom × (height / 1000) and the tip sits at tipAt of the height
export const FOCUS = { zoom: 2, tipAt: 0.54 };
export const TIME = { max: 180, min: 15, start: 150, snap: 5, step: 15 };     // seconds; full stick = max
export const ASH = { seed: 0x018e, grow: 1.0, thMin: 60, thMax: 84, keep: [0.1, 0.24], crack: 0.82, leanDeg: 7,
  firstBreak: 1.2, g: 2400, vx: [60, 110], spin: [1.5, 3.5], crumbs: [5, 8], crumbLife: 2.2, bounce: 0.28 };
export const HEAT = { onTau: 0.35, offTau: 0.6, paused: 0.12, glowR: 90, waver: [[1.3, 0.025], [2.9, 0.018], [5.3, 0.012]] };
export const CRACKLE = { seed: 0x5eed, rate: 2.6, spike: 0.6, spikeTau: 0.09, sparkOver: 0.72, sparkLife: 0.45, sparkMax: 6 };
// smoke: every particle sits on an analytic path set by its emission time te and age a; the te-terms run at multiples of
// 2π/7.5 s so the whole plume repeats on a 7.5 s period when the source is still
const LOOP = 7.5, W0 = 2 * Math.PI / LOOP;
export const SMOKE = { rate: 60, life: 4.4, rateM: 40, lifeM: 3.8, v0: 66, acc: 14, laminar: 0.8, grow: 1.8,
  a1: 12, w1: 1.6, o1: 3 * W0, a2: 5, w2: 3.1, o2: 5 * W0, curl: 4, w3: 2.4, o3: 4 * W0, split: 30, o4: 2 * W0,
  driftX: 3.2, alpha: 0.42, alpha2: 0.2, width: 1.3, widen: 1.4, haze: 4, hazeA: 0.1, dot: 1.2, minDotPx: 2,
  wind: { r: 90, k: 0.55, damp: 1.6 } };
export const SPRING = { k: 120, c: 20 };
export const SOUND = { master: 0.8, crackle: [0.018, 0.04], crackleHz: [2200, 5200], tick: 0.05, tickHz: [2100, 1450],
  step: 0.012, relight: 0.03 };
export const REC = { fps: 30, frames: 225, dt: 1 / 120, preroll: 4.5, w: 1920, h: 1080 };
export const COPY = { run: 'tap to pause · drag along the stick to set the time', pause: 'tap to resume',
  end: 'tap to light it again', drag: 'release to set' };

// ---------- helpers ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a.toFixed(4) + ')';
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const fmt = s => { s = Math.max(0, Math.ceil(s - 1e-6)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

const SPECKS = (() => { const r = rng(0x5bec); return Array.from({ length: 40 }, () => [r() * 590, 0.1 + r() * 0.8]); })();

// ---------- styles ----------
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const CSS = '@font-face{font-family:"Inter Var";src:url("' + FONT_URL + '") format("woff2");font-weight:100 900;font-display:swap}' +
  '.em-root{position:absolute;inset:0;touch-action:none;user-select:none;-webkit-user-select:none;outline:none}' +
  '.em-root canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
  '.em-ui{position:absolute;left:0;right:0;text-align:center;pointer-events:none;font-variant-numeric:tabular-nums}' +
  '.em-read{font-weight:450;letter-spacing:0.04em;color:' + COLOR.text + ';transition:opacity .3s ease,color .3s ease}' +
  '.em-read.dim{opacity:.45}.em-read.hot{color:rgb(' + COLOR.amber.join(',') + ')}' +
  '.em-hint{color:' + COLOR.textDim + ';letter-spacing:0.02em;transition:opacity .4s ease}' +
  '.em-root:focus-visible .em-read{outline:2px solid rgba(232,230,225,.5);outline-offset:6px;border-radius:4px}' +
  '.em-rec .em-hint,.em-focus .em-read{display:none}' +
  '.em-root{opacity:0;transition:opacity .5s ease}.em-root.em-ready{opacity:1}.em-rec.em-root{transition:none}' +
  '@media (prefers-reduced-motion: reduce){.em-root{transition:none}}';

// ---------- mount ----------
export function mountEmber(host, opts = {}) {
  const rec = !!opts.rec, card = !!opts.card, og = !!opts.og, focus = card || og, still = rec || focus;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = !still && (matchMedia('(pointer: coarse)').matches || innerWidth < 760);
  if (!document.getElementById('em-css')) { const st = document.createElement('style'); st.id = 'em-css'; st.textContent = CSS; document.head.appendChild(st); }
  const root = document.createElement('div');
  root.className = 'em-root' + (rec || focus ? ' em-rec' : '') + (focus ? ' em-focus' : '');
  root.tabIndex = 0; root.setAttribute('role', 'spinbutton');
  root.setAttribute('aria-label', 'Incense timer'); root.setAttribute('aria-valuemin', String(TIME.min)); root.setAttribute('aria-valuemax', String(TIME.max));
  const cv = document.createElement('canvas'), read = document.createElement('div'), hint = document.createElement('div');
  read.className = 'em-ui em-read'; hint.className = 'em-ui em-hint';
  root.append(cv, read, hint); host.appendChild(root);
  const ctx = cv.getContext('2d');

  const rate = mobile ? SMOKE.rateM : SMOKE.rate, life = mobile ? SMOKE.lifeM : SMOKE.life;
  const fils = mobile ? 1 : 2;
  const CAP = Math.ceil(rate * life * fils) + 8;
  // particle ring: te, x0, y0 (relative to the base), strength, filament, wind offsets
  const P = { te: new Float64Array(CAP), x0: new Float32Array(CAP), y0: new Float32Array(CAP), s: new Float32Array(CAP), f: new Uint8Array(CAP),
    ox: new Float32Array(CAP), oy: new Float32Array(CAP), vx: new Float32Array(CAP), vy: new Float32Array(CAP), n: 0, head: 0 };

  let W = 0, H = 0, dpr = 1, u = 1, cx = 0, plateY = 0, baseY = 0, bg = null;
  let S;   // simulation state
  let audio = null, soundOn = true, quiet = true;

  function init() {
    const r1 = rng(ASH.seed), r2 = rng(CRACKLE.seed);
    const th = mix(ASH.thMin, ASH.thMax, r1());
    const remaining = TIME.start + REC.preroll;
    const ashRate = SCENE.L / TIME.max * ASH.grow;
    S = { t: -REC.preroll, remaining, lastSet: TIME.start, running: true, ended: false, dragging: false,
      len: remaining / TIME.max * SCENE.L, lenV: 0, heat: 1, spike: 0, emitAcc: 0,
      ash: Math.max(0, th - (ASH.firstBreak + REC.preroll) * ashRate), th, r1, r2,
      falling: [], crumbs: [], sparks: [], lastStep: Math.round(remaining / TIME.step) };
    P.n = 0; P.head = 0;
  }
  const targetLen = () => clamp(S.remaining, 0, TIME.max) / TIME.max * SCENE.L;
  const lean = () => (S.ash / S.th) ** 2 * ASH.leanDeg * Math.PI / 180;   // ash leans to the right as it grows

  function breakAsh(frac) {
    if (S.ash < 2) return;
    const keep = frac == null ? mix(ASH.keep[0], ASH.keep[1], S.r1()) : frac;
    const pieceLen = S.ash * (1 - keep), stub = S.ash * keep, a = lean();
    const topY = baseY - S.len * u;   // the tip, in px
    // the piece's centre in px, rotated about the tip
    const d = (stub + pieceLen / 2) * u;
    S.falling.push({ x: cx + Math.sin(a) * d, y: topY - Math.cos(a) * d, a, len: pieceLen, vx: mix(ASH.vx[0], ASH.vx[1], S.r1()) * u,
      vy: 0, va: mix(ASH.spin[0], ASH.spin[1], S.r1()), fade: reduced ? 1 : 0 });
    S.ash = stub; S.th = mix(ASH.thMin, ASH.thMax, S.r1());
  }

  function emit(dt) {
    if (reduced && !quiet) return;   // reduced motion: the plume made in the preroll is held still and fades with the heat
    const strength = S.heat;
    if (strength < 0.04) { S.emitAcc = 0; return; }
    S.emitAcc += dt * rate;
    while (S.emitAcc >= 1) {
      S.emitAcc -= 1;
      const te = S.t - S.emitAcc / rate;
      for (let f = 0; f < fils; f++) {
        const i = P.head; P.head = (P.head + 1) % CAP; P.n = Math.min(CAP, P.n + 1);
        P.te[i] = te; P.x0[i] = Math.sin(lean()) * 3; P.y0[i] = S.len + 3 + S.ash * 0.35; P.s[i] = strength; P.f[i] = f;
        P.ox[i] = P.oy[i] = P.vx[i] = P.vy[i] = 0;
      }
    }
  }

  function step(dt) {
    S.t += dt;
    const live = !quiet;
    if (S.running && !S.ended && !S.dragging) {
      const before = targetLen();
      S.remaining = Math.max(0, S.remaining - dt);
      S.ash += (before - targetLen()) * ASH.grow;
      if (S.remaining <= 0) { S.ended = true; S.running = false; }
    }
    // length follows the target on a spring (burning is slow, so it sits on it; drags and relights swing to it)
    const tl = targetLen();
    if (reduced) { S.len = tl; S.lenV = 0; }
    else { const a = SPRING.k * (tl - S.len) - SPRING.c * S.lenV; S.lenV += a * dt; S.len += S.lenV * dt; }
    // heat
    const ht = S.ended ? 0 : S.running ? 1 : HEAT.paused;
    S.heat += (ht - S.heat) * (1 - Math.exp(-dt / (ht > S.heat ? HEAT.onTau : HEAT.offTau)));
    S.spike *= Math.exp(-dt / CRACKLE.spikeTau);
    // crackle
    if (S.heat > 0.5 && S.r2() < CRACKLE.rate * dt * S.heat) {
      const k = S.r2(); S.spike = Math.max(S.spike, CRACKLE.spike * (0.4 + 0.6 * k));
      if (k > CRACKLE.sparkOver && S.sparks.length < CRACKLE.sparkMax && !reduced)
        S.sparks.push({ x: (S.r2() - 0.5) * 4, y: S.len + 2, vx: (S.r2() - 0.5) * 80, vy: 60 + 70 * S.r2(), age: 0 });
      if (live) sCrackle(k);
    }
    // ash
    if (S.ash >= S.th) breakAsh();
    for (const p of S.falling) {
      if (p.fade) { p.fade += dt / 0.2; continue; }
      p.vy += ASH.g * u * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      const reach = Math.abs(Math.cos(p.a)) * p.len * u / 2 + 2 * u;
      if (p.y + reach >= plateY) {
        p.landed = true;
        const n = Math.round(mix(ASH.crumbs[0], ASH.crumbs[1], S.r1()));
        for (let j = 0; j < n; j++) S.crumbs.push({ x: p.x + (S.r1() - 0.5) * p.len * u * 0.6, y: plateY - u * 1.5, vx: (S.r1() - 0.5) * 120 * u,
          vy: -(40 + 90 * S.r1()) * u, r: mix(2.4, 5.2, S.r1()), c: mix(0.6, 1, S.r1()), age: 0, b: 0 });
        if (live) sTick();
      }
    }
    S.falling = S.falling.filter(p => !p.landed && !(p.fade >= 1));
    for (const c of S.crumbs) {
      c.age += dt;
      if (c.b < 2) { c.vy += ASH.g * u * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y >= plateY - u) { c.y = plateY - u; c.vy *= -ASH.bounce; c.vx *= 0.5; c.b++; } }
    }
    S.crumbs = S.crumbs.filter(c => c.age < ASH.crumbLife);
    for (const s of S.sparks) { s.age += dt; s.vy -= 160 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    S.sparks = S.sparks.filter(s => s.age < CRACKLE.sparkLife);
    // smoke
    emit(dt);
    if (!still && wind.active) {
      const kd = Math.exp(-SMOKE.wind.damp * dt);
      for (let i = 0; i < P.n; i++) { P.vx[i] *= kd; P.vy[i] *= kd; P.ox[i] += P.vx[i] * dt; P.oy[i] += P.vy[i] * dt; }
    }
  }

  // ---------- smoke path ----------
  const sp = { x: 0, y: 0 };
  function smokeAt(te, a, f) {
    const g = sstep(SMOKE.laminar, SMOKE.laminar + SMOKE.grow, a), amp = g * (0.4 + 0.6 * a);
    let x = amp * (SMOKE.a1 * Math.sin(SMOKE.w1 * a - SMOKE.o1 * te) + SMOKE.a2 * Math.sin(SMOKE.w2 * a - SMOKE.o2 * te + 1.3));
    const c = SMOKE.curl * g * g * a;
    x += c * Math.cos(SMOKE.w3 * a - SMOKE.o3 * te) + SMOKE.driftX * a * a;
    let y = SMOKE.v0 * a + 0.5 * SMOKE.acc * a * a + c * Math.sin(SMOKE.w3 * a - SMOKE.o3 * te);
    if (f) { const k = sstep(1.0, 3.4, a); x += SMOKE.split * k * Math.sin(SMOKE.o4 * te + 0.7) * (0.6 + 0.4 * Math.sin(1.7 * a)); y -= 10 * k; }
    sp.x = x; sp.y = y; return sp;
  }

  // ---------- pointer wind ----------
  const wind = { active: false, x: 0, y: 0, vx: 0, vy: 0, t: 0 };
  function applyWind(px, py, vx, vy) {
    if (reduced || still) return;
    wind.active = true;
    const R = SMOKE.wind.r * u, tnow = S.t;
    for (let i = 0; i < P.n; i++) {
      const a = tnow - P.te[i]; if (a > life) continue;
      const q = smokeAt(P.te[i], a, P.f[i]);
      const x = cx + (P.x0[i] + q.x) * u + P.ox[i], y = baseY - (P.y0[i] + q.y) * u + P.oy[i];
      const d2 = (x - px) ** 2 + (y - py) ** 2; if (d2 > R * R) continue;
      const w = (1 - Math.sqrt(d2) / R) ** 2 * SMOKE.wind.k;
      P.vx[i] += vx * w; P.vy[i] += vy * w;
    }
  }

  // ---------- layout ----------
  function resize() {
    if (rec) { W = REC.w; H = REC.h; dpr = 1; }
    else { const r = host.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); dpr = Math.min(devicePixelRatio || 1, 2); }
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (rec) { root.style.width = W + 'px'; root.style.height = H + 'px'; }
    u = Math.min(H / 1000, W / 560);
    cx = Math.round(W / 2 * dpr) / dpr;
    plateY = H * 0.5 + SCENE.plateDy * u; baseY = plateY - SCENE.holderH * u;
    if (focus) { u = H / 1000 * FOCUS.zoom; baseY = H * FOCUS.tipAt + TIME.start / TIME.max * SCENE.L * u; plateY = baseY + SCENE.holderH * u; }
    const rs = Math.max(15, 24 * u), hs = Math.max(12, 13 * u);
    read.style.top = (plateY + SCENE.readDy * u - rs / 2) + 'px'; read.style.fontSize = rs + 'px';
    hint.style.top = (plateY + SCENE.hintDy * u - hs / 2) + 'px'; hint.style.fontSize = hs + 'px';
    bg = makeBg();
  }
  // background: warm charcoal radial falloff with a static ±1 blue-ish noise dither (same every frame)
  function makeBg() {
    const w = cv.width, h = cv.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data, r = rng(0xd17);
    const ex = cx * dpr, ey = (baseY - SCENE.L * 0.45 * u) * dpr, R = Math.hypot(w, h) * 0.62;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const t = Math.min(1, Math.hypot(x - ex, (y - ey) * 1.15) / R);
      const c3 = t < 0.55 ? mixc(COLOR.bg0, COLOR.bg1, sstep(0, 0.55, t)) : mixc(COLOR.bg1, COLOR.bg2, sstep(0.55, 1, t));
      const n = (r() + r() - 1);   // triangular ±1
      d[i] = c3[0] + n; d[i + 1] = c3[1] + n; d[i + 2] = c3[2] + n; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); return c;
  }

  // ---------- draw ----------
  const BUCKETS = 14;
  const segs = Array.from({ length: BUCKETS }, () => []), dots = Array.from({ length: BUCKETS }, () => []);
  let drawn = 0;
  function glowNow() {
    let f = 1; for (const [hz, a] of HEAT.waver) f -= a * (1 - Math.cos(2 * Math.PI * hz * S.t));   // all cosines peak at t = 0
    if (reduced) f = 1;
    return S.heat * (f + (1 - f) * Math.min(1, S.spike / CRACKLE.spike));
  }
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const topY = baseY - S.len * u, g = glowNow();

    // ember light on the wall
    if (g > 0.01) {
      const R = HEAT.glowR * u * (0.6 + 0.4 * g) * 2.2, gr = ctx.createRadialGradient(cx, topY - 2 * u, 0, cx, topY - 2 * u, R);
      gr.addColorStop(0, rgba(COLOR.amber, 0.24 * g)); gr.addColorStop(0.6, rgba(COLOR.amber, 0.06 * g)); gr.addColorStop(1, rgba(COLOR.amber, 0));
      ctx.fillStyle = gr; ctx.fillRect(cx - R, topY - 2 * u - R, R * 2, R * 2);
    }

    // smoke (behind the stick)
    for (let b = 0; b < BUCKETS; b++) { segs[b].length = 0; dots[b].length = 0; }
    drawn = 0;
    const n = P.n, minDot = SMOKE.minDotPx / dpr;
    let prev = -1, px = 0, py = 0, pa = 0;
    for (let f = 0; f < fils; f++) {
      prev = -1;
      for (let k = 0; k < n; k++) {
        const i = (P.head - n + k + CAP * 2) % CAP; if (P.f[i] !== f) continue;
        const a = S.t - P.te[i];
        if (a < 0 || a > life) { prev = -1; continue; }
        const q = smokeAt(P.te[i], a, f);
        const x = cx + (P.x0[i] + q.x) * u + P.ox[i], y = baseY - (P.y0[i] + q.y) * u + P.oy[i];
        const al = (f ? SMOKE.alpha2 : SMOKE.alpha) * (reduced ? S.heat : P.s[i]) * sstep(0, 0.18, a) * (1 - a / life) ** 1.6;
        drawn++;
        if (al > 0.004) {
          const bi = Math.min(BUCKETS - 1, Math.floor(al / SMOKE.alpha * BUCKETS));
          const sz = Math.max(minDot, SMOKE.dot * u * (1 + a * 0.25));
          dots[bi].push(x - sz / 2, y - sz / 2, sz);
          if (prev >= 0) { const sa = Math.min(al, pa), sb = Math.min(BUCKETS - 1, Math.floor(sa / SMOKE.alpha * BUCKETS)); segs[sb].push(px, py, x, y); }
        }
        prev = i; px = x; py = y; pa = al;
      }
    }
    ctx.lineCap = 'round';
    for (let b = 0; b < BUCKETS; b++) {
      const al = (b + 0.5) / BUCKETS * SMOKE.alpha;
      const s = segs[b]; if (s.length) {
        ctx.strokeStyle = rgba(COLOR.smoke, al * 0.8); ctx.lineWidth = Math.max(1 / dpr, SMOKE.width * u * (1 + (1 - b / BUCKETS) * SMOKE.widen));
        ctx.beginPath(); for (let j = 0; j < s.length; j += 4) { ctx.moveTo(s[j], s[j + 1]); ctx.lineTo(s[j + 2], s[j + 3]); } ctx.stroke();
      }
      if (s.length && SMOKE.haze) {
        ctx.strokeStyle = rgba(COLOR.smoke, al * SMOKE.hazeA); ctx.lineWidth = SMOKE.width * SMOKE.haze * u * (1 + (1 - b / BUCKETS) * SMOKE.widen * 2);
        ctx.beginPath(); for (let j = 0; j < s.length; j += 4) { ctx.moveTo(s[j], s[j + 1]); ctx.lineTo(s[j + 2], s[j + 3]); } ctx.stroke();
      }
      const d = dots[b]; if (d.length) {
        ctx.fillStyle = rgba(COLOR.smoke, Math.min(1, al * 1.1));
        for (let j = 0; j < d.length; j += 3) ctx.fillRect(d[j], d[j + 1], d[j + 2], d[j + 2]);
      }
    }

    // dish and holder
    ctx.fillStyle = COLOR.dish; ctx.beginPath(); ctx.ellipse(cx, plateY, SCENE.dishRx * u, SCENE.dishRy * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLOR.dishRim; ctx.lineWidth = Math.max(1 / dpr, u); ctx.beginPath(); ctx.ellipse(cx, plateY, SCENE.dishRx * u, SCENE.dishRy * u, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    const hw = SCENE.holderW * u / 2;
    ctx.fillStyle = COLOR.holder; ctx.beginPath(); ctx.roundRect(cx - hw, baseY - u, hw * 2, SCENE.holderH * u + u, [3 * u, 3 * u, 1, 1]); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,220,0.05)'; ctx.fillRect(cx - hw, baseY - u, hw * 2, u);
    // holder catches a little of the ember light
    if (g > 0.01) { ctx.fillStyle = rgba(COLOR.amber, 0.035 * g * clamp(1 - S.len / SCENE.L, 0.2, 1)); ctx.fillRect(cx - hw, baseY - u, hw * 2, u * 2); }

    // crumbs on the dish
    for (const c of S.crumbs) {
      const al = 1 - sstep(ASH.crumbLife * 0.45, ASH.crumbLife, c.age), sz = Math.max(minDot, c.r * u);
      ctx.fillStyle = rgba(mixc(COLOR.ashMid, COLOR.ashTop, c.c), al * 0.9); ctx.fillRect(c.x - sz / 2, c.y - sz, sz, sz);
    }

    // stick
    const sw = SCENE.stickW * u, sx = cx - sw / 2, len = Math.max(0, S.len * u);
    if (len > 0.5) {
      const lg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
      COLOR.stick.forEach((c, i) => lg.addColorStop([0, 0.32, 0.6, 1][i], c));
      ctx.fillStyle = lg; ctx.fillRect(sx, topY, sw, len);
      ctx.fillStyle = COLOR.speck;
      for (const [yy, xx] of SPECKS) { if (yy > S.len - 4) continue;
        ctx.fillRect(sx + xx * sw, baseY - yy * u, Math.max(minDot, 1.6 * u), Math.max(minDot, 1.6 * u)); }
      // the burned band under the tip
      const bh = Math.min(len, 6 * u), cg = ctx.createLinearGradient(0, topY, 0, topY + bh);
      cg.addColorStop(0, COLOR.char); cg.addColorStop(1, 'rgba(58,46,38,0)');
      ctx.fillStyle = cg; ctx.fillRect(sx, topY, sw, bh);
    }

    // ash column, leaning about the tip
    const a = lean();
    if (S.ash > 0.3 && len > 0.5) {
      ctx.save(); ctx.translate(cx, topY); ctx.rotate(a);
      drawAsh(S.ash, true, g);
      ctx.restore();
    }
    for (const p of S.falling) {
      ctx.save(); ctx.globalAlpha = 1 - (p.fade || 0); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.translate(0, p.len * u / 2);
      drawAsh(p.len, false, 0); ctx.restore();
    }

    // the tip: the amber dot
    if (len > 0.5 || g > 0.02) {
      const hot = mixc(COLOR.amber, COLOR.amberHot, clamp(g * 1.2 - 0.3, 0, 1) * 0.6);
      ctx.fillStyle = rgba(hot, clamp(0.25 + 0.75 * g, 0, 1) * (len > 0.5 ? 1 : g));
      ctx.beginPath(); ctx.ellipse(cx, topY - 1.4 * u, SCENE.ashW * u * 0.54, Math.max(2.4 * u, minDot), 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(COLOR.amberHot, 0.8 * g); ctx.beginPath(); ctx.ellipse(cx, topY - 1.4 * u, SCENE.ashW * u * 0.3, Math.max(1.1 * u, minDot / 2), 0, 0, Math.PI * 2); ctx.fill();
      const cg = ctx.createRadialGradient(cx, topY - 1.5 * u, 0, cx, topY - 1.5 * u, 22 * u);
      cg.addColorStop(0, rgba(COLOR.amberHot, 0.55 * g)); cg.addColorStop(1, rgba(COLOR.amber, 0));
      ctx.fillStyle = cg; ctx.fillRect(cx - 22 * u, topY - 23.5 * u, 44 * u, 44 * u);
    }
    for (const s of S.sparks) {
      const al = 1 - s.age / CRACKLE.sparkLife, sz = Math.max(minDot, 1.3 * u);
      ctx.fillStyle = rgba(COLOR.amberHot, al); ctx.fillRect(cx + s.x * u - sz / 2, baseY - s.y * u - sz / 2, sz, sz);
    }

    // ui
    read.textContent = fmt(S.remaining);
    read.classList.toggle('dim', !S.running && !S.dragging);
    read.classList.toggle('hot', S.dragging);
    hint.textContent = S.dragging ? COPY.drag : S.ended ? COPY.end : S.running ? COPY.run : COPY.pause;
  }
  // ash drawn upward from (0,0); attached ash glows at its foot and shows a crack once it is close to breaking
  function drawAsh(h, attached, g) {
    const w = SCENE.ashW * u, hp = h * u;
    const lg = ctx.createLinearGradient(0, 0, 0, -hp);
    lg.addColorStop(0, rgba(COLOR.ashLow, 1)); lg.addColorStop(Math.min(0.5, 6 / Math.max(h, 1)), rgba(COLOR.ashMid, 1)); lg.addColorStop(1, rgba(COLOR.ashTop, 1));
    ctx.fillStyle = lg;
    ctx.beginPath();
    const steps = Math.max(3, Math.round(h / 3));
    ctx.moveTo(-w / 2, 0);
    for (let j = 1; j <= steps; j++) { const y = j / steps; ctx.lineTo(-w / 2 - Math.sin(j * 2.3 + h * 0.0) * 0.35 * u, -y * hp); }
    ctx.lineTo(w / 2 - 0.6 * u, -hp - 0.8 * u);
    for (let j = steps; j >= 0; j--) { const y = j / steps; ctx.lineTo(w / 2 + Math.sin(j * 1.7 + 0.5) * 0.35 * u, -y * hp); }
    ctx.closePath(); ctx.fill();
    // fine rings across the ash
    ctx.fillStyle = 'rgba(40,34,30,0.08)';
    for (let y = 3, j = 0; y < h - 1; j++, y += 2.4 + ((j * 0.618) % 1) * 2.2) ctx.fillRect(-w / 2, -y * u, w * (0.5 + ((j * 0.382) % 1) * 0.5), Math.max(1 / dpr, 0.4 * u));
    // soft side shading so the column reads round
    const sg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0); sg.addColorStop(0, 'rgba(20,17,15,0.28)'); sg.addColorStop(0.35, 'rgba(255,250,240,0.06)'); sg.addColorStop(1, 'rgba(20,17,15,0.34)');
    ctx.fillStyle = sg; ctx.fillRect(-w / 2 - u, -hp - u, w + 2 * u, hp + u);
    if (attached) {
      if (g > 0.01) { const eg = ctx.createLinearGradient(0, 0, 0, -4 * u); eg.addColorStop(0, rgba(COLOR.amber, 0.7 * g)); eg.addColorStop(1, rgba(COLOR.amber, 0));
        ctx.fillStyle = eg; ctx.fillRect(-w / 2, -4 * u, w, 4 * u); }
      const c = sstep(ASH.crack, 1, S.ash / S.th);
      if (c > 0) {   // the crack opens where the next break will happen (just above the stub)
        const y = -(S.ash * mix(ASH.keep[0], ASH.keep[1], 0.5) + 1) * u;
        const cc = Math.sqrt(c);
        ctx.fillStyle = rgba([20, 16, 14], 0.95 * cc); ctx.fillRect(-w / 2 - 0.5 * u, y - cc * 0.9 * u, w * (0.6 + 0.4 * c) + 0.5 * u, Math.max(1 / dpr, cc * 1.8 * u));
        ctx.fillStyle = rgba(COLOR.ashTop, 0.5 * cc); ctx.fillRect(-w / 2, y - cc * 0.9 * u - Math.max(1 / dpr, 0.5 * u), w * (0.6 + 0.4 * c), Math.max(1 / dpr, 0.5 * u));
      }
    }
  }

  // ---------- audio (synthesized) ----------
  function ensureAudio() {
    if (audio || rec) return audio;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const ac = new AC(), out = ac.createGain(); out.gain.value = soundOn ? SOUND.master : 0; out.connect(ac.destination);
    const len = Math.round(ac.sampleRate * 0.05), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0), r = rng(0xa5);
    for (let i = 0; i < len; i++) d[i] = (r() * 2 - 1);
    audio = { ac, out, noise: buf };
    return audio;
  }
  function burst(gain, hz, q, dur, pan) {
    const A = audio; if (!A || !soundOn) return; const t = A.ac.currentTime + 0.005;
    const s = A.ac.createBufferSource(); s.buffer = A.noise; s.playbackRate.value = 0.8 + Math.random() * 0.6;
    const bp = A.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz; bp.Q.value = q;
    const gn = A.ac.createGain(); gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(gain, t + 0.0015); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = A.ac.createStereoPanner ? A.ac.createStereoPanner() : null;
    s.connect(bp); bp.connect(gn); if (p) { p.pan.value = pan || 0; gn.connect(p); p.connect(A.out); } else gn.connect(A.out);
    s.start(t); s.stop(t + dur + 0.02);
  }
  function tone(gain, f0, f1, tau, pan) {
    const A = audio; if (!A || !soundOn) return; const t = A.ac.currentTime + 0.005;
    const o = A.ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + tau * 3);
    const gn = A.ac.createGain(); gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(gain, t + 0.002); gn.gain.setTargetAtTime(0, t + 0.002, tau);
    const p = A.ac.createStereoPanner ? A.ac.createStereoPanner() : null;
    o.connect(gn); if (p) { p.pan.value = pan || 0; gn.connect(p); p.connect(A.out); } else gn.connect(A.out);
    o.start(t); o.stop(t + tau * 8);
  }
  const sCrackle = k => burst(mix(SOUND.crackle[0], SOUND.crackle[1], k), mix(SOUND.crackleHz[0], SOUND.crackleHz[1], Math.random()), 1.4, 0.012 + 0.02 * k, (Math.random() - 0.5) * 0.3);
  const sTick = () => { tone(SOUND.tick, SOUND.tickHz[0], SOUND.tickHz[1], 0.03, 0.25); burst(SOUND.tick * 0.5, 3000, 0.8, 0.02, 0.25);
    setTimeout(() => burst(SOUND.tick * 0.25, 4200, 1, 0.012, 0.3), 70); setTimeout(() => burst(SOUND.tick * 0.15, 3600, 1, 0.01, 0.2), 140); };
  const sStep = () => tone(SOUND.step, 1800, 1700, 0.012, 0);
  const sRelight = () => { burst(SOUND.relight, 900, 0.5, 0.25, 0); setTimeout(() => sCrackle(0.8), 120); };

  // ---------- input ----------
  const drag = { id: null, x0: 0, y0: 0, t0: 0, onStick: false, moved: false, wasRunning: false, wasEnded: false };
  let lastMove = null;
  root.addEventListener('pointerdown', e => {
    if (still) return;
    const A = ensureAudio(); if (A && A.ac.state === 'suspended') A.ac.resume();
    const r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    drag.id = e.pointerId; drag.x0 = x; drag.y0 = y; drag.t0 = performance.now(); drag.moved = false;
    drag.onStick = Math.abs(x - cx) < Math.max(SCENE.stickW * 2 * u, 28) && y > baseY - (SCENE.L + 60) * u && y < plateY + 20 * u;
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', e => {
    const r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now();
    if (lastMove && !still) { const dt = Math.max(8, now - lastMove.t) / 1000; applyWind(x, y, (x - lastMove.x) / dt * 0.016, (y - lastMove.y) / dt * 0.016); }
    lastMove = { x, y, t: now };
    if (drag.id !== e.pointerId) return;
    if (!drag.moved && drag.onStick && Math.abs(y - drag.y0) > 4 * u + 3) {
      drag.moved = true; drag.wasRunning = S.running; drag.wasEnded = S.ended;
      S.dragging = true; S.ended = false; breakAsh(0);
    }
    if (S.dragging) setTime((baseY - y) / u / SCENE.L * TIME.max);
  });
  const end = e => {
    if (drag.id !== e.pointerId) return; drag.id = null;
    if (S.dragging) { S.dragging = false; S.lastSet = S.remaining; if (drag.wasEnded) { S.running = true; sRelight(); } }
    else if (!drag.moved && performance.now() - drag.t0 < 500) toggle();
  };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  function setTime(s) {
    s = clamp(Math.round(s / TIME.snap) * TIME.snap, TIME.min, TIME.max);
    if (s !== S.remaining) { const st = Math.round(s / TIME.step); if (st !== S.lastStep) { S.lastStep = st; sStep(); } }
    S.remaining = s; aria();
  }
  function toggle() {
    if (S.ended) { S.ended = false; S.remaining = S.lastSet; S.ash = 0; S.running = true; sRelight(); }
    else S.running = !S.running;
    aria();
  }
  root.addEventListener('keydown', e => {
    if (still) return;
    const A = ensureAudio(); if (A && A.ac.state === 'suspended') A.ac.resume();
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); return; }
    let s = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') s = S.remaining + TIME.step;
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') s = S.remaining - TIME.step;
    if (e.key === 'Home') s = TIME.min; if (e.key === 'End') s = TIME.max;
    if (s != null) { e.preventDefault(); if (S.ended) S.ended = false; breakAsh(0); setTime(s); S.lastSet = S.remaining; }
  });
  function aria() {
    const r = Math.ceil(S.remaining), m = Math.floor(r / 60), s = r % 60;
    root.setAttribute('aria-valuenow', String(r));
    root.setAttribute('aria-valuetext', m + ' min ' + s + ' s left, ' + (S.ended ? 'burned out' : S.running ? 'burning' : 'paused'));
  }
  if (opts.soundEl) opts.soundEl.addEventListener('click', () => {
    soundOn = !soundOn; opts.soundEl.setAttribute('aria-pressed', String(soundOn)); opts.soundEl.querySelector('b').textContent = soundOn ? 'On' : 'Off';
    const A = ensureAudio(); if (A) { if (A.ac.state === 'suspended') A.ac.resume(); A.out.gain.setTargetAtTime(soundOn ? SOUND.master : 0, A.ac.currentTime, 0.02); }
  });

  // ---------- run ----------
  resize(); init();
  const prerollSteps = Math.round(REC.preroll / REC.dt);
  function stepTo(n) { for (let i = 0; i < n; i++) step(REC.dt); }
  // ?rec: frame n is the state at t = n / 30 after a fixed preroll, stepped at 1/120 s from a seeded start
  function recFrame(n) { quiet = true; init(); stepTo(prerollSteps + Math.round(n / REC.fps / REC.dt)); draw(); aria();
    return { frame: n, t: n / REC.fps, remaining: S.remaining, ash: S.ash, th: S.th, glow: glowNow(), particles: drawn, falling: S.falling.length, crumbs: S.crumbs.length }; }
  let raf = 0, acc = 0, last = 0, frames = 0, fpsT = 0, fps = 0;
  if (still) { recFrame(0); root.classList.add('em-ready'); window.__emberReady = true; }
  else {
    stepTo(prerollSteps); quiet = false; aria();
    const loop = now => {
      raf = requestAnimationFrame(loop);
      if (!last) last = now;
      let dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!reduced) { acc += dt; while (acc >= REC.dt) { step(REC.dt); acc -= REC.dt; } }
      else { // reduced motion: time, ash and countdown advance; the smoke plume is held still
        acc += dt; while (acc >= REC.dt) { const t0 = S.t; step(REC.dt); for (let i = 0; i < P.n; i++) P.te[i] += S.t - t0; acc -= REC.dt; } }
      draw();
      frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
    };
    raf = requestAnimationFrame(loop);
    requestAnimationFrame(() => root.classList.add('em-ready'));
  }
  const ro = new ResizeObserver(() => { if (!rec) { resize(); if (still) draw(); } }); ro.observe(host);
  return {
    frame: recFrame,
    stats: () => ({ fps: Math.round(fps), particles: drawn, cap: CAP, remaining: S.remaining, running: S.running, ash: S.ash, th: S.th }),
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); if (audio) audio.ac.close(); root.remove(); },
  };
}
