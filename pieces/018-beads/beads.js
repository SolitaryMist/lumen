// Beads — a quantity stepper whose number is porcelain beads strung on a rail.
// + releases a bead from the left end of the rail; it strikes the stack and the impulse travels bead by bead to the
// right stop, where the end bead lifts a little on the string. − draws the leftmost bead away with a reverse tug.
// Every collision rings a synthesized porcelain chime, one step higher per bead along the chain (Web Audio, no files).
// Physics runs on a fixed 1/240 s step, so the same input always gives the same motion.
// All tuning values live in the constants below.

// ---------- constants ----------
export const AMBER = '#FFB547';
export const COLORS = {
  bg: '#0B0B0C', panel: '#151517', text: '#E8E6E1', mute: '#8A8A8A',
  // indigo glaze: light pole → body → shadow side → terminator
  glaze: ['#8E9BD2', '#36448F', '#1C255E', '#0D1233'],
  spec: [236, 240, 255], specA: 0.72,   // the highlight never reaches pure white
  rail: ['#2A2A2D', '#77777C', '#2A2A2D'], stop: '#4A4A4E',
};
// scene in rail units (u); the canvas maps them to pixels
export const SCENE = { w: 640, h: 150, railY: 86, railL: 24, railR: 616, stopW: 5, stopH: 26, R: 20, gap: 8, shadowDy: 27 };
export const COUNT = { min: 0, max: 12, start: 6 };
export const PHYS = {
  dt: 1 / 240, iters: 4,
  v0: 540,          // release speed of a new bead, u/s
  vOut: 380,        // speed of a bead drawn away by −
  e: 0.97,          // bead–bead restitution
  eWall: 0.55,      // the right stop
  k: 40, zeta: 0.35, // each settled bead is held to its slot by a soft spring
  freeDrag: 0.25,   // per-second velocity loss while in flight
  hopK: 0.9, hopMax: 7, g: 2600, hopE: 0.25,   // the end-bead hop: vy = hopK·|v|, capped so it rises ≤ hopMax u
  tug: { v: 120, delay: 0.026, fall: 0.72 },    // − : the stack is tugged left, bead by bead
  sleep: 0.4,       // u/s: below this everything is at rest and the loop sleeps
};
export const SOUND = {
  base: 784,  // G5
  steps: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28],   // pentatonic, one step per bead along the chain
  partials: [[1, 1, 0.9], [2.76, 0.42, 0.42], [5.40, 0.18, 0.2], [8.93, 0.08, 0.1]],   // [ratio, gain, decay s]
  click: { hz: 5200, q: 0.9, gain: 0.08, dur: 0.008 },
  vRef: 450, minV: 18, master: 0.16, outPitch: 0.89, ramp: 0.02, gapMin: 0.012,
};
export const ENTRY = { at: 520 };   // the first bead is released this long after the page shows
export const REDUCED = { ms: 200 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const slotX = (i, n) => SCENE.railR - SCENE.stopW - SCENE.R - (n - 1 - i) * (2 * SCENE.R + SCENE.gap);

// ---------- physics (pure) ----------
export function createWorld(n0 = COUNT.start) {
  const W = { beads: [], t: 0, events: [], tugs: [], id: 0, newest: -1 };
  for (let i = 0; i < n0; i++) W.beads.push(bead(W, slotX(i, n0), false));
  return W;
}
function bead(W, x, free) { return { id: W.id++, x, v: 0, y: 0, vy: 0, free, out: false, a: 1, chain: 0 }; }
const live = W => W.beads.filter(b => !b.out);
export function countOf(W) { return live(W).length; }
export function add(W) {
  if (countOf(W) >= COUNT.max) return false;
  const b = bead(W, SCENE.railL + SCENE.stopW + SCENE.R, true); b.v = PHYS.v0; b.a = 0; b.chain = 0;
  W.beads.unshift(b); W.newest = b.id; return true;
}
export function remove(W) {
  const L = live(W); if (!L.length) return false;
  // the leftmost bead still on the stack (not one in flight)
  const b = L.find(q => !q.free) || L[0];
  b.out = true; b.free = true; b.v = -PHYS.vOut;
  const rest = L.filter(q => q !== b && !q.free);
  let s = PHYS.tug.v;
  rest.forEach((q, j) => { W.tugs.push({ at: W.t + (j + 1) * PHYS.tug.delay, id: q.id, v: -s, j }); s *= PHYS.tug.fall; });
  W.events.push({ type: 'out', t: W.t, v: PHYS.vOut, j: 0, x: b.x });
  if (W.newest === b.id) W.newest = -1;
  return true;
}
export function step(W) {
  const dt = PHYS.dt, R = SCENE.R, D = 2 * R, xs = SCENE.railR - SCENE.stopW - R, xl = SCENE.railL + SCENE.stopW + R;
  W.t += dt;
  for (let i = W.tugs.length - 1; i >= 0; i--) {
    const g = W.tugs[i]; if (g.at > W.t) continue; W.tugs.splice(i, 1);
    const q = W.beads.find(b => b.id === g.id); if (q && !q.out) { q.v += g.v; W.events.push({ type: 'tug', t: W.t, v: -g.v, j: g.j + 1, x: q.x }); }
  }
  const L = live(W), n = L.length, c = 2 * PHYS.zeta * Math.sqrt(PHYS.k);
  L.forEach((b, i) => {
    if (b.free) b.v *= 1 - PHYS.freeDrag * dt;
    else b.v += (-PHYS.k * (b.x - slotX(i, n)) - c * b.v) * dt;
    b.x += b.v * dt;
    if (b.a < 1) b.a = Math.min(1, b.a + dt / 0.09);
    if (b.y > 0 || b.vy !== 0) { b.vy -= PHYS.g * dt; b.y += b.vy * dt; if (b.y <= 0) { const imp = -b.vy; b.y = 0; b.vy = imp * PHYS.hopE > 40 ? imp * PHYS.hopE : 0; if (imp > 60) W.events.push({ type: 'land', t: W.t, v: imp, j: 0, x: b.x }); } }
  });
  for (let it = 0; it < PHYS.iters; it++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = L[i], b = L[i + 1], d = b.x - a.x;
      if (d < D) {
        const rel = a.v - b.v;
        if (rel > 0) {
          const e = PHYS.e, va = ((1 - e) * a.v + (1 + e) * b.v) / 2, vb = ((1 + e) * a.v + (1 - e) * b.v) / 2;
          a.v = va; b.v = vb;
          if (a.free) { a.free = false; }
          b.chain = a.chain + 1;
          if (rel > SOUND.minV) W.events.push({ type: 'hit', t: W.t, v: rel, j: b.chain, x: (a.x + b.x) / 2 });
        }
        const o = (D - d) / 2; a.x -= o; b.x += o;
      }
    }
    if (n) {
      const z = L[n - 1];
      if (z.x > xs) { z.x = xs; if (z.v > 0) { const v = z.v; z.v = -PHYS.eWall * v; z.free = false; if (v > SOUND.minV) {
        W.events.push({ type: 'stop', t: W.t, v, j: z.chain + 1, x: z.x });
        const vy = Math.min(PHYS.hopK * v, Math.sqrt(2 * PHYS.g * PHYS.hopMax)); if (vy > 30 && z.y === 0) z.vy = vy; } } }
      const f = L[0]; if (f.x < xl && f.v < 0 && !f.free) { f.x = xl; f.v = 0; }
    }
  }
  // beads drawn away fade as they reach the left end, then leave
  for (let i = W.beads.length - 1; i >= 0; i--) {
    const b = W.beads[i]; if (!b.out || b.hold) continue;
    b.v *= 1 - PHYS.freeDrag * dt; b.x += b.v * dt; b.a = clamp((b.x - (xl - 2 * R)) / (2.5 * R), 0, 1);
    if (b.a <= 0) W.beads.splice(i, 1);
  }
}
export function atRest(W) {
  return !W.tugs.length && W.beads.every(b => !b.out && !b.free && Math.abs(b.v) < PHYS.sleep && b.y === 0 && b.vy === 0 && b.a >= 1);
}

// ---------- sound ----------
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ctx = new AC(), master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
  master.gain.value = SOUND.master; master.connect(comp); comp.connect(ctx.destination);
  let noise = null;
  const noiseBuf = () => { if (noise) return noise; const n = Math.round(ctx.sampleRate * 0.02); noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0); let s = 0x18b; for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; } return noise; };
  let last = -1;
  return {
    ctx, master,
    chime(j, v, pan, pitchMul = 1, at = 0) {
      const t0 = Math.max(ctx.currentTime + 0.005 + at, last + SOUND.gapMin); last = t0;
      const amp = clamp(v / SOUND.vRef, 0.05, 1) ** 0.8, st = SOUND.steps[clamp(j, 0, SOUND.steps.length - 1)];
      const f0 = SOUND.base * 2 ** (st / 12) * pitchMul, p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const out = ctx.createGain(); out.gain.value = 1; if (p) { p.pan.value = clamp(pan, -0.8, 0.8); out.connect(p); p.connect(master); } else out.connect(master);
      for (const [r, g, dec] of SOUND.partials) {
        const f = f0 * r; if (f > 16000) continue;
        const o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
        const d = dec * (0.6 + 0.4 * amp);
        e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g * amp * 0.3, t0 + 0.0015); e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e); e.connect(out); o.start(t0); o.stop(t0 + d + 0.02);
      }
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ce = ctx.createGain();
      s.buffer = noiseBuf(); bp.type = 'bandpass'; bp.frequency.value = SOUND.click.hz; bp.Q.value = SOUND.click.q;
      ce.gain.setValueAtTime(SOUND.click.gain * amp, t0); ce.gain.exponentialRampToValueAtTime(0.0001, t0 + SOUND.click.dur);
      s.connect(bp); bp.connect(ce); ce.connect(out); s.start(t0); s.stop(t0 + 0.02);
    },
  };
}

// ---------- page ----------
const FONT_URL = new URL('./inter-var.woff2', import.meta.url).href;
const STYLE = `
@font-face { font-family: "Inter Var"; src: url("${FONT_URL}") format("woff2"); font-weight: 100 900; font-display: block; }
.bd-root { position: relative; overflow: hidden; background: #0B0B0C; color: #E8E6E1; font-family: "Inter Var", ui-sans-serif, system-ui, sans-serif; }
.bd-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; opacity: 0; transition: opacity 200ms linear; }
.bd-ready .bd-stage { opacity: 1; }
.bd-body { position: relative; border-radius: 28px; padding: 28px 32px 30px;
  background: linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0) 42%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,0.25), transparent 60%), #151517;
  box-shadow: 0 2px 6px rgba(0,0,0,0.7), 0 30px 60px -30px rgba(0,0,0,0.8), inset 0 -1px 0 rgba(0,0,0,0.6);
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.bd-body::after { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none;
  background: linear-gradient(160deg, rgba(255,255,255,0.14), rgba(255,255,255,0.03) 40%, rgba(255,255,255,0.02));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
.bd-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; line-height: 1; color: #8A8A8A; }
.bd-brand { font-weight: 600; letter-spacing: 0.12em; }
.bd-no { font-variant-numeric: tabular-nums; }
.bd-canvas { display: block; margin: 10px 0 6px; touch-action: manipulation; }
.bd-row { display: flex; align-items: center; justify-content: space-between; }
.bd-name { font-size: 28px; font-weight: 500; letter-spacing: -0.03em; line-height: 1; }
.bd-step { display: flex; align-items: center; gap: 6px; }
.bd-btn { width: 44px; height: 44px; border-radius: 50%; border: 0; padding: 0; margin: 0; font: inherit; font-size: 22px; line-height: 1; color: #E8E6E1;
  background: radial-gradient(circle at 50% 30%, #222225, #1A1A1C); box-shadow: inset 0 1px 0 rgba(255,255,255,0.08), 0 1px 2px rgba(0,0,0,0.6);
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; transition: transform 120ms ease-out, opacity 150ms linear, color 150ms; }
.bd-btn:active { transform: scale(0.94); }
.bd-btn:focus-visible { outline: 2px solid rgba(232,230,225,0.6); outline-offset: 3px; }
.bd-btn[aria-disabled="true"] { opacity: 0.35; }
.bd-val { min-width: 2.2ch; text-align: center; font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; color: #E8E6E1; }
.bd-hint { margin: 22px 0 0; font-size: 13px; line-height: 1; color: #8A8A8A; }
@media (prefers-reduced-motion: reduce) { .bd-stage, .bd-btn { transition: none; } }
`;
const TEMPLATE = id => `
<div class="bd-stage">
  <div class="bd-body">
    <div class="bd-head"><span class="bd-brand">LUMEN</span><span class="bd-no">Nº 018</span></div>
    <canvas class="bd-canvas" aria-hidden="true"></canvas>
    <div class="bd-row">
      <span class="bd-name" id="${id}-t">Beads</span>
      <div class="bd-step" role="group" aria-labelledby="${id}-t">
        <button class="bd-btn bd-minus" type="button" aria-label="One fewer">−</button>
        <output class="bd-val" aria-live="polite"></output>
        <button class="bd-btn bd-plus" type="button" aria-label="One more">+</button>
      </div>
    </div>
  </div>
  <p class="bd-hint">Press + or −, or use the arrow keys</p>
</div>`;
function injectStyle() {
  if (document.getElementById('bd-style')) return;
  const el = document.createElement('style'); el.id = 'bd-style'; el.textContent = STYLE; document.head.appendChild(el);
}

let N_INST = 0;
export function mountBeads(root, opts = {}) {
  injectStyle();
  const host = document.createElement('div'); host.className = 'bd-root'; host.style.cssText = 'position:absolute;inset:0;';
  const uid = 'bd' + (++N_INST); host.innerHTML = TEMPLATE(uid);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(host);
  const $ = s => host.querySelector(s);
  const canvas = $('.bd-canvas'), g = canvas.getContext('2d'), val = $('.bd-val'), plus = $('.bd-plus'), minus = $('.bd-minus'), hint = $('.bd-hint');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!matchMedia('(hover: hover)').matches) hint.textContent = 'Tap + or −';
  let soundBtn = opts.soundEl || null, soundOn = true;
  const offs = [], on = (el, t, fn, o) => { el.addEventListener(t, fn, o); offs.push(() => el.removeEventListener(t, fn, o)); };
  let raf = 0, destroyed = false, running = false, last = 0, acc = 0;
  const W = createWorld();
  const fades = [];   // reduced motion: {id, from, to, t0}

  // layout
  let u = 1, dpr = 1;
  function layout() {
    const vw = host.clientWidth, vh = host.clientHeight;
    u = Math.min((vw - (vw < 600 ? 56 : 88)) / SCENE.w, (vh * 0.5) / SCENE.h, 1.25);
    u = Math.max(u, 0.3);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = (SCENE.w * u).toFixed(2) + 'px'; canvas.style.height = (SCENE.h * u).toFixed(2) + 'px';
    canvas.width = Math.round(SCENE.w * u * dpr); canvas.height = Math.round(SCENE.h * u * dpr);
    $('.bd-body').style.padding = vw < 600 ? '22px 16px 22px' : '';
    draw();
  }

  // drawing
  function draw() {
    const s = u * dpr, R = SCENE.R, y0 = SCENE.railY;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(s, 0, 0, s, 0, 0);
    const beads = W.beads;
    // contact shadows on the panel below the rail
    for (const b of beads) {
      const lift = b.y / PHYS.hopMax, a = 0.55 * b.a * (1 - 0.35 * lift);
      const rg = g.createRadialGradient(b.x, y0 + SCENE.shadowDy, 0, b.x, y0 + SCENE.shadowDy, R * 1.25 * (1 + 0.15 * lift));
      rg.addColorStop(0, 'rgba(0,0,0,' + a.toFixed(3) + ')'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(0, y0 + SCENE.shadowDy); g.scale(1, 0.28); g.translate(0, -(y0 + SCENE.shadowDy));
      g.fillStyle = rg; g.beginPath(); g.arc(b.x, y0 + SCENE.shadowDy, R * 1.3, 0, 7); g.fill(); g.restore();
    }
    // rail and stops
    const lg = g.createLinearGradient(0, y0 - 1.5, 0, y0 + 1.5);
    lg.addColorStop(0, COLORS.rail[0]); lg.addColorStop(0.45, COLORS.rail[1]); lg.addColorStop(1, COLORS.rail[2]);
    g.fillStyle = lg; g.fillRect(SCENE.railL, y0 - 1.5, SCENE.railR - SCENE.railL, 3);
    g.fillStyle = COLORS.stop;
    for (const x of [SCENE.railL, SCENE.railR - SCENE.stopW]) { g.beginPath(); g.roundRect(x, y0 - SCENE.stopH / 2, SCENE.stopW, SCENE.stopH, 2.5); g.fill(); }
    // beads
    for (const b of beads) {
      const cx = b.x, cy = y0 - b.y;
      g.globalAlpha = b.a;
      const lx = cx - 0.34 * R, ly = cy - 0.42 * R;
      const body = g.createRadialGradient(lx, ly, 0, cx + 0.1 * R, cy + 0.1 * R, R * 1.08);
      body.addColorStop(0, COLORS.glaze[0]); body.addColorStop(0.38, COLORS.glaze[1]); body.addColorStop(0.8, COLORS.glaze[2]); body.addColorStop(1, COLORS.glaze[3]);
      g.fillStyle = body; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
      // bounce light from the panel along the lower edge
      const bl = g.createLinearGradient(0, cy + 0.4 * R, 0, cy + R);
      bl.addColorStop(0, 'rgba(120,140,220,0)'); bl.addColorStop(1, 'rgba(120,140,220,0.22)');
      g.fillStyle = bl; g.beginPath(); g.arc(cx, cy, R - 0.6, 0, 7); g.fill();
      // the bore: rail entry shadows on both sides
      g.fillStyle = 'rgba(5,7,20,0.55)';
      g.beginPath(); g.ellipse(cx - R + 1.2, cy, 1.4, 2.6, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(cx + R - 1.2, cy, 1.4, 2.6, 0, 0, 7); g.fill();
      // glaze highlight: soft and capped below white
      const sp = g.createRadialGradient(lx, ly, 0, lx, ly, 0.3 * R), [sr, sg, sb] = COLORS.spec;
      sp.addColorStop(0, 'rgba(' + sr + ',' + sg + ',' + sb + ',' + COLORS.specA + ')'); sp.addColorStop(0.35, 'rgba(' + sr + ',' + sg + ',' + sb + ',' + (COLORS.specA * 0.35).toFixed(3) + ')'); sp.addColorStop(1, 'rgba(' + sr + ',' + sg + ',' + sb + ',0)');
      g.fillStyle = sp; g.beginPath(); g.arc(lx, ly, 0.3 * R, 0, 7); g.fill();
      // a faint second reflection, low on the far side: reads as glaze, not plastic
      const s2 = g.createRadialGradient(cx + 0.42 * R, cy + 0.5 * R, 0, cx + 0.42 * R, cy + 0.5 * R, 0.42 * R);
      s2.addColorStop(0, 'rgba(170,185,235,0.16)'); s2.addColorStop(1, 'rgba(170,185,235,0)');
      g.fillStyle = s2; g.beginPath(); g.arc(cx + 0.42 * R, cy + 0.5 * R, 0.42 * R, 0, 7); g.fill();
      // rim
      g.strokeStyle = 'rgba(160,175,240,0.18)'; g.lineWidth = 0.8; g.beginPath(); g.arc(cx, cy, R - 0.4, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
      // the newest bead carries the amber mark
      if (b.id === W.newest) {
        const gl = g.createRadialGradient(cx, cy - R - 9, 0, cx, cy - R - 9, 9);
        gl.addColorStop(0, 'rgba(255,181,71,0.22)'); gl.addColorStop(0.6, 'rgba(255,181,71,0.08)'); gl.addColorStop(1, 'rgba(255,181,71,0)');
        g.fillStyle = gl; g.beginPath(); g.arc(cx, cy - R - 9, 9, 0, 7); g.fill();
        g.fillStyle = AMBER; g.beginPath(); g.arc(cx, cy - R - 9, 2.2, 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  // sound
  let audio = null;
  const ensureAudio = () => { if (!audio) audio = makeAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume(); return audio; };
  const panOf = x => (x / SCENE.w) * 2 - 1;
  function flushEvents() {
    const ev = W.events.splice(0);
    if (!audio || !soundOn || audio.ctx.state !== 'running') return;
    for (const e of ev) {
      if (e.type === 'hit' || e.type === 'stop') audio.chime(e.j - 1, e.v, panOf(e.x));
      else if (e.type === 'land') audio.chime(SOUND.steps.length - 1, e.v * 0.6, panOf(e.x), 1.5);
      else if (e.type === 'out') audio.chime(2, e.v * 0.8, panOf(e.x), SOUND.outPitch);
      else if (e.type === 'tug') audio.chime(Math.max(0, 6 - e.j), e.v, panOf(e.x), SOUND.outPitch);
    }
  }
  function setSound(v) {
    soundOn = v;
    if (soundBtn) { soundBtn.setAttribute('aria-pressed', String(v)); soundBtn.innerHTML = 'Sound <b>' + (v ? 'On' : 'Off') + '</b>'; }
  }
  if (soundBtn) on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });

  // loop: fixed steps, sleeps when everything is at rest
  function tick(now) {
    if (destroyed) return;
    const el = Math.min(0.1, (now - last) / 1000); last = now; acc += el;
    while (acc >= PHYS.dt) { step(W); acc -= PHYS.dt; }
    if (fades.length) {
      for (let i = fades.length - 1; i >= 0; i--) { const f = fades[i], m = clamp((now - f.t0) / REDUCED.ms, 0, 1), b = W.beads.find(q => q.id === f.id);
        if (b) b.a = f.from + (f.to - f.from) * m; if (m >= 1) { fades.splice(i, 1); if (f.to === 0) W.beads = W.beads.filter(q => q.id !== f.id); } }
    }
    flushEvents(); draw();
    if (atRest(W) && !fades.length) { running = false; acc = 0; return; }
    raf = requestAnimationFrame(tick);
  }
  function wake() { if (running || destroyed) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); }

  function sync() {
    const n = countOf(W); val.textContent = String(n);
    plus.setAttribute('aria-disabled', String(n >= COUNT.max)); minus.setAttribute('aria-disabled', String(n <= COUNT.min));
  }
  function inc() {
    if (reduced) {
      const n = countOf(W); if (n >= COUNT.max) return;
      const b = bead(W, 0, false); b.a = 0; W.beads.unshift(b); W.newest = b.id;
      const L = live(W); L.forEach((q, i) => { q.x = slotX(i, L.length); q.v = 0; });
      fades.push({ id: b.id, from: 0, to: 1, t0: performance.now() });
      if (audio && soundOn) audio.chime(4, 260, panOf(b.x));
    } else if (!add(W)) return;
    sync(); wake();
  }
  function dec() {
    if (reduced) {
      const L = live(W); if (!L.length) return; const b = L[0]; b.out = true;
      fades.push({ id: b.id, from: 1, to: 0, t0: performance.now() }); if (W.newest === b.id) W.newest = -1;
      // reduced motion: the bead stays put and fades (hold keeps step() from moving it)
      b.v = 0; b.hold = true; if (audio && soundOn) audio.chime(2, 220, panOf(b.x), SOUND.outPitch);
    } else if (!remove(W)) return;
    sync(); wake();
  }
  on(plus, 'click', () => { ensureAudio(); inc(); });
  on(minus, 'click', () => { ensureAudio(); dec(); });
  on(host, 'keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === '+' || e.key === '=') { e.preventDefault(); ensureAudio(); inc(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === '-' || e.key === '_') { e.preventDefault(); ensureAudio(); dec(); }
  });

  // boot
  (async () => {
    try { await document.fonts.load('500 28px "Inter Var"'); } catch (err) {}
    if (destroyed) return;
    layout(); sync();
    if (window.ResizeObserver) { const ro = new ResizeObserver(layout); ro.observe(host); offs.push(() => ro.disconnect()); }
    requestAnimationFrame(() => host.classList.add('bd-ready'));
    if (!reduced) { const id = setTimeout(() => { if (countOf(W) === COUNT.start) inc(); }, ENTRY.at); offs.push(() => clearTimeout(id)); }
  })();

  return {
    world: W, inc, dec, count: () => countOf(W),
    destroy() {
      if (destroyed) return; destroyed = true; cancelAnimationFrame(raf);
      offs.splice(0).forEach(fn => fn());
      if (audio) audio.ctx.close().catch(() => {});
      host.remove();
    },
  };
}
