// Lumen 024 — Deck
// Interruptible card stack with shared-element in-place expansion.

const CONFIG = {
  // Real rAF spring parameters (stiffness, damping, mass)
  stackSpring:  { k: 245, d: 24, m: 1 },
  expandSpring: { k: 215, d: 25.5, m: 1 },
  depthSpring:  { k: 200, d: 23, m: 1 },
  flingDistance: 108,
  flingVelocity: 500,
  dismissThreshold: 0.62,
  dismissVelocity: 460,
  tapMaxMove: 9,
  tapMaxMs: 320,
  torqueFactor: 0.044,
  accentHex: '#FFB547',
  audio: {
    // Master gain + compressor keeps peaks strictly <= -20 dBFS
    masterGain: 0.085,
    compThreshold: -24,
    compKnee: 6,
    compRatio: 12,
    compAttack: 0.002,
    compRelease: 0.08,
  },
};

const CARDS = [
  {
    id: 'amber-meridian',
    indexLabel: '01 / 05',
    eyebrow: 'AMBIENT · MODULAR',
    title: 'Amber Meridian',
    artist: 'Kaito Mori',
    duration: '42:18',
    edition: 'ECM · 24-BIT',
    ambientCore: 'rgba(255, 181, 71, 0.14)',
    ambientMid: 'rgba(196, 109, 40, 0.05)',
    artStyle: 'meridian',
    palette: ['#130F0B', '#2B1B0F', '#C46D28', '#FFB547', '#F6E7CE'],
    initialProgress: 0.34,
    tracks: [
      { name: 'Solstice Harmonics', sec: 268 },
      { name: 'Brass & Tape Loop II', sec: 314 },
      { name: 'Warm Meridian', sec: 242 },
      { name: 'Quiet Dusk Study', sec: 295 },
    ],
  },
  {
    id: 'quiet-architecture',
    indexLabel: '02 / 05',
    eyebrow: 'DESIGN PODCAST · EP. 14',
    title: 'Quiet Architecture',
    artist: 'Sora & Lin',
    duration: '38:04',
    edition: 'STEREO · 48KHZ',
    ambientCore: 'rgba(176, 190, 208, 0.12)',
    ambientMid: 'rgba(110, 124, 142, 0.045)',
    artStyle: 'brutalist',
    palette: ['#0F1216', '#1C222B', '#647285', '#B9C4D2', '#EEF2F7'],
    initialProgress: 0.22,
    tracks: [
      { name: 'Spaces Between Frames', sec: 482 },
      { name: 'Tactile Physics in UI', sec: 615 },
      { name: 'Why Springs Beat Curves', sec: 538 },
      { name: 'Restraint & Light', sec: 649 },
    ],
  },
  {
    id: 'cobalt-nocturne',
    indexLabel: '03 / 05',
    eyebrow: 'FELT PIANO · TAPE',
    title: 'Cobalt Nocturne',
    artist: 'Nadia Vesper',
    duration: '34:50',
    edition: 'ANALOG MASTER',
    ambientCore: 'rgba(72, 126, 212, 0.14)',
    ambientMid: 'rgba(38, 72, 138, 0.05)',
    artStyle: 'nocturne',
    palette: ['#0A101D', '#152544', '#2D5DA8', '#89B0E6', '#EFEAE1'],
    initialProgress: 0.48,
    tracks: [
      { name: 'Blue Hour Prelude', sec: 224 },
      { name: 'Felt Hammers in Rain', sec: 286 },
      { name: 'Nocturne in Fourths', sec: 312 },
      { name: 'Ivory Afterimage', sec: 258 },
    ],
  },
  {
    id: 'terracotta-field',
    indexLabel: '04 / 05',
    eyebrow: 'FIELD RECORDING · ACOUSTIC',
    title: 'Terracotta Field',
    artist: 'Marek Sol',
    duration: '51:12',
    edition: 'BINAURAL MIX',
    ambientCore: 'rgba(208, 108, 76, 0.14)',
    ambientMid: 'rgba(148, 68, 44, 0.05)',
    artStyle: 'contour',
    palette: ['#150F0D', '#2D1A14', '#A84E34', '#D97B59', '#F2D8C9'],
    initialProgress: 0.19,
    tracks: [
      { name: 'Red Clay Wind', sec: 342 },
      { name: 'Canyon Resonance', sec: 396 },
      { name: 'Kiln & Cedar', sec: 288 },
      { name: 'Late Sun Over Ridge', sec: 364 },
    ],
  },
  {
    id: 'titanium-drift',
    indexLabel: '05 / 05',
    eyebrow: 'MINIMAL · GENERATIVE',
    title: 'Titanium Drift',
    artist: 'Elias K.',
    duration: '46:30',
    edition: 'EDITION 024',
    ambientCore: 'rgba(205, 194, 178, 0.12)',
    ambientMid: 'rgba(140, 130, 118, 0.045)',
    artStyle: 'prism',
    palette: ['#121110', '#23211E', '#787168', '#C4B9AA', '#F2ECE3'],
    initialProgress: 0.61,
    tracks: [
      { name: 'Machined Pulse', sec: 304 },
      { name: 'Phase Pendulum', sec: 276 },
      { name: 'Brushed Alloy', sec: 332 },
      { name: 'Zero Gravity Drift', sec: 288 },
    ],
  },
];

// --- Utilities ---
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const formatTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

function stepSpring(state, target, params, dt) {
  const f = -params.k * (state.x - target) - params.d * state.v;
  const a = f / params.m;
  state.v += a * dt;
  state.x += state.v * dt;
  if (Math.abs(state.v) < 0.0008 && Math.abs(state.x - target) < 0.0008) {
    state.x = target;
    state.v = 0;
  }
}

// --- Subtle Web Audio Engine (strictly <= -20 dBFS via compressor) ---
class DeckAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
  }

  ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = CONFIG.audio.compThreshold;
      comp.knee.value = CONFIG.audio.compKnee;
      comp.ratio.value = CONFIG.audio.compRatio;
      comp.attack.value = CONFIG.audio.compAttack;
      comp.release.value = CONFIG.audio.compRelease;

      const gain = this.ctx.createGain();
      gain.gain.value = CONFIG.audio.masterGain;

      gain.connect(comp);
      comp.connect(this.ctx.destination);
      this.master = gain;

      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.12) * 0.35;
      }
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playWhisper() {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.05);
  }

  playFling(dir = 1) {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuf) return;
    const now = ctx.currentTime;

    // Paper-card slide whoosh
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(dir > 0 ? 820 : 1100, now);
    bp.frequency.exponentialRampToValueAtTime(dir > 0 ? 1950 : 1550, now + 0.085);
    bp.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.45, now + 0.015);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    src.start(now);
    src.stop(now + 0.11);

    // Subtle mechanical settle thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.075);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now + 0.02);
    og.gain.linearRampToValueAtTime(0.32, now + 0.028);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(og);
    og.connect(this.master);
    osc.start(now + 0.02);
    osc.stop(now + 0.095);
  }

  playExpand(opening = true) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const freqs = opening ? [392, 587.3] : [523.2, 349.2];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.022);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + idx * 0.022);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.28 : 0.18, now + idx * 0.022 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.022 + 0.075);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.022);
      osc.stop(now + idx * 0.022 + 0.085);
    });
  }

  playTick() {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.022);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.03);
  }
}

// --- Bespoke Procedural Editorial Artwork Renderer ---
function renderArtwork(canvas, card) {
  const w = 640;
  const h = 552;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const [c0, c1, c2, c3, c4] = card.palette;

  // Base editorial gradient
  const bg = ctx.createLinearGradient(0, 0, w * 0.85, h);
  bg.addColorStop(0, c1);
  bg.addColorStop(0.58, c0);
  bg.addColorStop(1, '#090A0C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();

  if (card.artStyle === 'meridian') {
    // Architectural sun-arc & concentric brass meridian rings
    const cx = w * 0.54;
    const cy = h * 0.48;
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.52);
    glow.addColorStop(0, 'rgba(255, 181, 71, 0.48)');
    glow.addColorStop(0.45, 'rgba(196, 109, 40, 0.18)');
    glow.addColorStop(1, 'rgba(19, 15, 11, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Concentric precision rings
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, 48 * i, 0, Math.PI * 2);
      ctx.strokeStyle = i === 3 ? 'rgba(255, 181, 71, 0.42)' : 'rgba(246, 231, 206, 0.11)';
      ctx.lineWidth = i === 3 ? 1.8 : 1;
      ctx.stroke();
    }

    // Glowing solar disc clipped by meridian horizon
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.clip();
    const sun = ctx.createLinearGradient(cx - 80, cy - 90, cx + 80, cy + 90);
    sun.addColorStop(0, c4);
    sun.addColorStop(0.42, c3);
    sun.addColorStop(1, c2);
    ctx.fillStyle = sun;
    ctx.fillRect(cx - 100, cy - 100, 200, 200);
    // Horizontal architectural shadow bands
    ctx.fillStyle = 'rgba(19, 15, 11, 0.28)';
    for (let y = cy + 12; y < cy + 100; y += 16) {
      ctx.fillRect(cx - 110, y, 220, 6);
    }
    ctx.restore();

    // Diagonal brass meridian hairlines
    ctx.strokeStyle = 'rgba(255, 181, 71, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.14, h * 0.84);
    ctx.lineTo(w * 0.88, h * 0.16);
    ctx.stroke();

    // Architectural axis ticks
    ctx.fillStyle = 'rgba(246, 231, 206, 0.45)';
    for (let i = 0; i < 16; i++) {
      const tx = w * 0.12 + i * 28;
      ctx.fillRect(tx, h * 0.82, 1, i % 4 === 0 ? 12 : 6);
    }
  } else if (card.artStyle === 'brutalist') {
    // Stepped architectural light-well & brushed slate monoliths
    const light = ctx.createRadialGradient(w * 0.72, h * 0.22, 10, w * 0.72, h * 0.22, w * 0.65);
    light.addColorStop(0, 'rgba(238, 242, 247, 0.28)');
    light.addColorStop(0.5, 'rgba(185, 196, 210, 0.08)');
    light.addColorStop(1, 'rgba(15, 18, 22, 0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);

    // Architectural grid
    ctx.strokeStyle = 'rgba(238, 242, 247, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 64; x < w; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 64; y < h; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Stepped concrete / brushed titanium slabs
    const slabs = [
      { x: 96, y: 112, rw: 260, rh: 330, a: 0.14 },
      { x: 164, y: 158, rw: 260, rh: 284, a: 0.24 },
      { x: 232, y: 204, rw: 260, rh: 238, a: 0.36 },
      { x: 300, y: 250, rw: 244, rh: 192, a: 0.54 },
    ];
    slabs.forEach((s, idx) => {
      const g = ctx.createLinearGradient(s.x, s.y, s.x + s.rw, s.y + s.rh);
      g.addColorStop(0, `rgba(238, 242, 247, ${s.a})`);
      g.addColorStop(1, `rgba(30, 36, 46, ${0.75 + idx * 0.05})`);
      ctx.fillStyle = g;
      ctx.fillRect(s.x, s.y, s.rw, s.rh);
      ctx.strokeStyle = 'rgba(238, 242, 247, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.rw - 1, s.rh - 1);
    });

    // Single warm amber architectural pinpoint
    ctx.beginPath();
    ctx.arc(340, 290, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#FFB547';
    ctx.fill();
  } else if (card.artStyle === 'nocturne') {
    // Deep cobalt acoustic wave-field & ivory horizon monolith
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.42, w * 0.58);
    glow.addColorStop(0, 'rgba(72, 126, 212, 0.44)');
    glow.addColorStop(0.55, 'rgba(45, 93, 168, 0.14)');
    glow.addColorStop(1, 'rgba(10, 16, 29, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Acoustic harmonic curves
    for (let i = 0; i < 18; i++) {
      const t = i / 17;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const nx = x / w;
        const amp = 26 + t * 52;
        const y = h * (0.28 + t * 0.46) + Math.sin(nx * Math.PI * 2.4 + t * 1.9) * amp * Math.sin(nx * Math.PI);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i === 8
        ? 'rgba(239, 234, 225, 0.68)'
        : `rgba(137, 176, 230, ${0.12 + (1 - Math.abs(t - 0.5) * 2) * 0.24})`;
      ctx.lineWidth = i === 8 ? 2 : 1.1;
      ctx.stroke();
    }

    // Ivory crescent monolith
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.34, 54, 0, Math.PI * 2);
    const moon = ctx.createLinearGradient(w * 0.5 - 50, h * 0.34 - 50, w * 0.5 + 50, h * 0.34 + 50);
    moon.addColorStop(0, c4);
    moon.addColorStop(1, 'rgba(137, 176, 230, 0.35)');
    ctx.fillStyle = moon;
    ctx.fill();
  } else if (card.artStyle === 'contour') {
    // Topographic terracotta ridge contours
    const glow = ctx.createRadialGradient(w * 0.35, h * 0.35, 16, w * 0.35, h * 0.35, w * 0.62);
    glow.addColorStop(0, 'rgba(217, 123, 89, 0.42)');
    glow.addColorStop(0.5, 'rgba(168, 78, 52, 0.16)');
    glow.addColorStop(1, 'rgba(21, 15, 13, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Organic concentric contour rings
    const cx = w * 0.46;
    const cy = h * 0.48;
    for (let r = 34; r <= 310; r += 22) {
      ctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.06) {
        const wobble = Math.sin(a * 3 + r * 0.015) * 14 + Math.cos(a * 2 - r * 0.01) * 18;
        const px = cx + Math.cos(a) * (r * 1.15 + wobble);
        const py = cy + Math.sin(a) * (r * 0.78 + wobble * 0.7);
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const highlight = r === 122 || r === 210;
      ctx.strokeStyle = highlight ? 'rgba(242, 216, 201, 0.56)' : 'rgba(217, 123, 89, 0.22)';
      ctx.lineWidth = highlight ? 1.8 : 1.1;
      ctx.stroke();
    }

    // Precision meridian crosshair
    ctx.strokeStyle = 'rgba(242, 216, 201, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 54); ctx.lineTo(cx, h - 54);
    ctx.moveTo(64, cy); ctx.lineTo(w - 64, cy);
    ctx.stroke();
  } else {
    // Titanium Drift — machined geometric prism & brushed pendulum arcs
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.46, 12, w * 0.5, h * 0.46, w * 0.56);
    glow.addColorStop(0, 'rgba(242, 236, 227, 0.24)');
    glow.addColorStop(0.55, 'rgba(196, 185, 170, 0.08)');
    glow.addColorStop(1, 'rgba(18, 17, 16, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Brushed metallic vertical sheen bands
    for (let i = 0; i < 9; i++) {
      const bx = 76 + i * 58;
      const g = ctx.createLinearGradient(bx, 70, bx + 44, h - 70);
      g.addColorStop(0, 'rgba(242, 236, 227, 0.02)');
      g.addColorStop(0.5, `rgba(242, 236, 227, ${0.05 + (i % 3) * 0.035})`);
      g.addColorStop(1, 'rgba(242, 236, 227, 0.01)');
      ctx.fillStyle = g;
      ctx.fillRect(bx, 70, 40, h - 140);
    }

    // Center machined diamond prism
    ctx.save();
    ctx.translate(w * 0.5, h * 0.48);
    ctx.rotate(Math.PI / 4);
    const pg = ctx.createLinearGradient(-110, -110, 110, 110);
    pg.addColorStop(0, c4);
    pg.addColorStop(0.48, c3);
    pg.addColorStop(1, c1);
    ctx.fillStyle = pg;
    ctx.fillRect(-98, -98, 196, 196);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-98, -98, 196, 196);
    ctx.strokeStyle = 'rgba(18, 17, 16, 0.45)';
    ctx.strokeRect(-66, -66, 132, 132);
    ctx.restore();
  }

  // Subtle editorial micro-typography stamp in bottom-right of artwork
  ctx.fillStyle = 'rgba(244, 242, 237, 0.46)';
  ctx.font = '500 13px "Inter Var", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(card.edition, w - 26, h - 24);

  // Subtle film grain overlay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  let seed = card.id.length * 1337;
  for (let i = 0; i < 650; i++) {
    seed = (seed * 16807) % 2147483647;
    const gx = (seed % w);
    seed = (seed * 16807) % 2147483647;
    const gy = (seed % h);
    ctx.fillRect(gx, gy, 1.5, 1.5);
  }

  ctx.restore();
}

// --- SVG Icons ---
const ICONS = {
  close: '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 3l8 8M11 3l-8 8"/></svg>',
  prev: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M3.5 3.5v9a.75.75 0 01-1.5 0v-9a.75.75 0 011.5 0zm9.72-.16a.75.75 0 01.78.73v7.86a.75.75 0 01-1.17.62L6.3 8.62a.75.75 0 010-1.24l6.53-3.93a.75.75 0 01.39-.11z"/></svg>',
  next: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M12.5 3.5v9a.75.75 0 001.5 0v-9a.75.75 0 00-1.5 0zM2.78 3.34a.75.75 0 00-.78.73v7.86a.75.75 0 001.17.62l6.53-3.93a.75.75 0 000-1.24L3.17 3.45a.75.75 0 00-.39-.11z"/></svg>',
  play: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M4.5 3.1a.8.8 0 011.21-.68l8.1 4.9a.8.8 0 010 1.36l-8.1 4.9A.8.8 0 014.5 12.9V3.1z"/></svg>',
  pause: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="3" width="3.2" height="10" rx="1"/><rect x="9.3" y="3" width="3.2" height="10" rx="1"/></svg>',
};

// --- Main Mount ---
export function mountDeck(root, opts = {}) {
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const audio = new DeckAudio();

  if (opts.soundEl) {
    const syncSoundBtn = () => {
      opts.soundEl.setAttribute('aria-pressed', String(audio.enabled));
      opts.soundEl.innerHTML = `Sound <b>${audio.enabled ? 'On' : 'Off'}</b>`;
    };
    syncSoundBtn();
    opts.soundEl.addEventListener('click', () => {
      audio.enabled = !audio.enabled;
      syncSoundBtn();
      if (audio.enabled) audio.playTick();
    });
  }

  // Build stage DOM
  const stage = document.createElement('div');
  stage.className = 'deck-stage';

  const ambient = document.createElement('div');
  ambient.className = 'deck-ambient';
  const vignette = document.createElement('div');
  vignette.className = 'deck-vignette';
  const stackEl = document.createElement('div');
  stackEl.className = 'deck-stack';

  const hud = document.createElement('div');
  hud.className = 'deck-hud';
  const dotsEl = document.createElement('div');
  dotsEl.className = 'deck-dots';
  const hintEl = document.createElement('div');
  hintEl.className = 'deck-hint';
  hintEl.textContent = 'Drag · Tap to Expand · ← →';
  hud.append(dotsEl, hintEl);

  stage.append(ambient, vignette, stackEl, hud);
  root.appendChild(stage);

  // Build dot indicators
  const dotEls = CARDS.map(() => {
    const d = document.createElement('div');
    d.className = 'deck-dot';
    dotsEl.appendChild(d);
    return d;
  });

  // Geometry cache (computed once on mount + resize, never read in rAF)
  let geo = {};
  function computeGeometry() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw <= 480;

    const expW = mobile ? Math.min(vw - 24, 400) : Math.min(512, vw - 48);
    const expH = mobile ? Math.min(vh - 112, 578) : Math.min(572, vh - 120);

    const colW = mobile ? Math.min(312, expW - 22) : Math.min(348, expW - 100);
    const colH = mobile ? Math.min(410, expH - 130) : Math.min(448, expH - 130);

    const insX = (expW - colW) * 0.5;
    const insT = (expH - colH) * 0.5 - (mobile ? 18 : 22);
    const insB = expH - colH - insT;

    const padCol = mobile ? 14 : 16;
    const padExp = mobile ? 18 : 24;

    // Collapsed artwork rect
    const artColW = colW - padCol * 2;
    const artColH = Math.round(colH * 0.60);
    const artColX = insX + padCol;
    const artColY = insT + padCol;

    // Expanded artwork rect (compact square editorial header on left)
    const artExpSize = mobile ? 96 : 118;
    const artExpX = padExp;
    const artExpY = 34;

    // Meta text block
    const metaColX = insX + padCol + 2;
    const metaColY = artColY + artColH + 16;
    const metaColW = colW - padCol * 2 - 4;

    const metaExpX = artExpX + artExpSize + (mobile ? 14 : 20);
    const metaExpY = artExpY + (mobile ? 16 : 24);
    const metaExpW = expW - metaExpX - padExp - 36;

    // Signature Amber Bridge bar
    const barColX = metaColX;
    const barColY = insT + colH - 46;
    const barColW = metaColW;

    const barExpX = padExp;
    const barExpY = artExpY + artExpSize + 20;
    const barExpW = expW - padExp * 2;

    // Collapsed footer
    const footColX = metaColX;
    const footColY = insT + colH - 25;
    const footColW = metaColW;

    // Details section top
    const detTop = barExpY + 46;

    geo = {
      vw, vh, mobile,
      expW, expH, colW, colH,
      insX, insT, insB,
      artColW, artColH, artColX, artColY,
      artExpSize, artExpX, artExpY,
      metaColX, metaColY, metaColW,
      metaExpX, metaExpY, metaExpW,
      barColX, barColY, barColW,
      barExpX, barExpY, barExpW,
      footColX, footColY, footColW,
      detTop,
    };

    stackEl.style.setProperty('--exp-w', `${expW}px`);
    stackEl.style.setProperty('--exp-h', `${expH}px`);
  }

  computeGeometry();

  // State per card
  const order = CARDS.map((_, i) => i); // order[0] is front card
  const cardStates = CARDS.map((c, idx) => ({
    idx,
    data: c,
    activeTrack: 0,
    progress: c.initialProgress,
    playing: false,
    // Springs for position, rotation, depth, expansion
    x: { x: 0, v: 0 },
    y: { x: 0, v: 0 },
    rot: { x: 0, v: 0 },
    depth: { x: idx, v: 0 }, // 0 = front, 1 = second, 2 = third, 3+ = back
    expand: { x: 0, v: 0 },
    flinging: false,
    flingDir: 0,
    flingTimer: 0,
  }));

  // Build card DOM elements
  const cardEls = cardStates.map((st) => {
    const c = st.data;
    const el = document.createElement('article');
    el.className = 'deck-card';
    el.dataset.id = c.id;

    const shell = document.createElement('div');
    shell.className = 'card-shell';

    const clip = document.createElement('div');
    clip.className = 'card-clip';

    const grabber = document.createElement('div');
    grabber.className = 'card-grabber';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'card-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close detail view');
    closeBtn.innerHTML = ICONS.close;

    const artWrap = document.createElement('div');
    artWrap.className = 'card-art-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'card-art-canvas';
    renderArtwork(canvas, c);
    const badge = document.createElement('div');
    badge.className = 'card-badge';
    badge.textContent = c.indexLabel;
    artWrap.append(canvas, badge);

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    meta.innerHTML = `
      <div class="card-eyebrow">${c.eyebrow}</div>
      <h2 class="card-title">${c.title}</h2>
      <p class="card-artist">${c.artist}</p>
    `;

    const amberBridge = document.createElement('div');
    amberBridge.className = 'card-amber-bridge';
    amberBridge.innerHTML = `
      <div class="amber-track">
        <div class="amber-fill"></div>
        <div class="amber-knob"></div>
      </div>
      <div class="amber-times">
        <span class="t-elapsed">00:00</span>
        <span class="t-total">00:00</span>
      </div>
    `;

    const colFoot = document.createElement('div');
    colFoot.className = 'card-col-foot';
    colFoot.innerHTML = `<span>${c.tracks.length} tracks · Tap to open</span><span class="dur">${c.duration}</span>`;

    const details = document.createElement('div');
    details.className = 'card-details';
    details.innerHTML = `
      <div class="player-controls">
        <div class="player-meta-pill">
          <span class="live-dot"></span>
          <span class="play-state-label">Ready</span>
        </div>
        <div class="transport">
          <button class="ctrl-btn btn-prev" type="button" aria-label="Previous track">${ICONS.prev}</button>
          <button class="ctrl-btn primary btn-play" type="button" aria-label="Play or pause">${ICONS.play}</button>
          <button class="ctrl-btn btn-next" type="button" aria-label="Next track">${ICONS.next}</button>
        </div>
      </div>
      <ul class="track-list"></ul>
      <div class="card-notes">
        <span>${c.edition}</span>
        <span class="dismiss-cue">Pull down to return</span>
      </div>
    `;

    const trackListEl = details.querySelector('.track-list');
    const trackBtnEls = c.tracks.map((tr, ti) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'track-item';
      btn.innerHTML = `
        <span class="track-num">${String(ti + 1).padStart(2, '0')}</span>
        <span class="track-name">${tr.name}</span>
        <span class="track-dur">${formatTime(tr.sec)}</span>
      `;
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        stopDemo();
        st.activeTrack = ti;
        st.progress = 0.02;
        st.playing = true;
        audio.playTick();
        syncPlayerUI(st);
      });
      li.appendChild(btn);
      trackListEl.appendChild(li);
      return btn;
    });

    clip.append(grabber, closeBtn, artWrap, meta, amberBridge, colFoot, details);
    el.append(shell, clip);
    stackEl.appendChild(el);

    st.el = el;
    st.closeBtn = closeBtn;
    st.amberBridge = amberBridge;
    st.amberTrack = amberBridge.querySelector('.amber-track');
    st.elapsedEl = amberBridge.querySelector('.t-elapsed');
    st.totalEl = amberBridge.querySelector('.t-total');
    st.playBtn = details.querySelector('.btn-play');
    st.prevBtn = details.querySelector('.btn-prev');
    st.nextBtn = details.querySelector('.btn-next');
    st.liveDot = details.querySelector('.live-dot');
    st.playLabel = details.querySelector('.play-state-label');
    st.trackBtnEls = trackBtnEls;

    // Transport buttons
    closeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopDemo();
      setExpanded(false);
    });

    st.playBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    st.playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopDemo();
      st.playing = !st.playing;
      audio.playTick();
      syncPlayerUI(st);
    });

    st.prevBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    st.prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopDemo();
      st.activeTrack = (st.activeTrack - 1 + c.tracks.length) % c.tracks.length;
      st.progress = 0;
      audio.playTick();
      syncPlayerUI(st);
    });

    st.nextBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    st.nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      stopDemo();
      st.activeTrack = (st.activeTrack + 1) % c.tracks.length;
      st.progress = 0;
      audio.playTick();
      syncPlayerUI(st);
    });

    // Interactive amber scrubber when expanded
    let scrubbing = false;
    const seekFromEvent = (e) => {
      const rect = st.amberTrack.getBoundingClientRect();
      if (rect.width > 0) {
        st.progress = clamp((e.clientX - rect.left) / rect.width, 0, 1);
        syncPlayerUI(st);
      }
    };
    amberBridge.addEventListener('pointerdown', (e) => {
      if (st.expand.x < 0.6) return;
      e.stopPropagation();
      stopDemo();
      scrubbing = true;
      amberBridge.setPointerCapture(e.pointerId);
      seekFromEvent(e);
      audio.playTick();
    });
    amberBridge.addEventListener('pointermove', (e) => {
      if (!scrubbing) return;
      e.stopPropagation();
      seekFromEvent(e);
    });
    const endScrub = (e) => {
      if (!scrubbing) return;
      scrubbing = false;
      try { amberBridge.releasePointerCapture(e.pointerId); } catch {}
    };
    amberBridge.addEventListener('pointerup', endScrub);
    amberBridge.addEventListener('pointercancel', endScrub);

    syncPlayerUI(st);
    return el;
  });

  function syncPlayerUI(st) {
    const tr = st.data.tracks[st.activeTrack];
    st.el.style.setProperty('--prog', st.progress.toFixed(4));
    st.elapsedEl.textContent = formatTime(st.progress * tr.sec);
    st.totalEl.textContent = formatTime(tr.sec);
    st.playBtn.innerHTML = st.playing ? ICONS.pause : ICONS.play;
    st.liveDot.classList.toggle('is-playing', st.playing);
    st.playLabel.textContent = st.playing ? 'Now Playing' : 'Paused';
    st.trackBtnEls.forEach((btn, i) => {
      btn.classList.toggle('is-active', i === st.activeTrack);
    });
  }

  // Global interaction state
  let expandTarget = 0; // 0 = stack, 1 = expanded front card
  let drag = null; // { mode: 'stack' | 'dismiss', pointerId, startX, startY, lastX, lastY, lastT, vx, vy, torqueSign, startExpand, moved, startTime }
  let demoActive = Boolean(opts.demo && !reducedMotion);
  let demoTime = 0;

  function stopDemo() {
    demoActive = false;
  }

  function updateAmbientAndDots() {
    const front = cardStates[order[0]];
    ambient.style.setProperty('--ambient-core', front.data.ambientCore);
    ambient.style.setProperty('--ambient-mid', front.data.ambientMid);
    dotEls.forEach((d, i) => {
      d.classList.toggle('is-active', i === front.idx);
    });
  }

  function setExpanded(open, initialVel = 0) {
    const front = cardStates[order[0]];
    expandTarget = open ? 1 : 0;
    if (initialVel) front.expand.v = initialVel;
    if (open) {
      front.playing = true;
      syncPlayerUI(front);
      audio.playExpand(true);
    } else {
      audio.playExpand(false);
    }
  }

  function cycleFrontCard(dir = 1, vx = 0, vy = 0) {
    const frontIdx = order[0];
    const front = cardStates[frontIdx];
    front.flinging = true;
    front.flingDir = dir;
    front.flingTimer = 0;
    front.x.v = vx || dir * 920;
    front.y.v = vy || -140;
    front.rot.v = dir * 32;

    // Move front card to back of logical order immediately so next card becomes front
    order.shift();
    order.push(frontIdx);
    expandTarget = 0;

    audio.playFling(dir);
    updateAmbientAndDots();
  }

  // Pointer interaction on stack
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const front = cardStates[order[0]];
    const isCardTarget = e.target.closest('.deck-card.is-front');
    if (!isCardTarget) {
      // Tap outside expanded card dismisses it
      if (expandTarget > 0.5 || front.expand.x > 0.25) {
        stopDemo();
        setExpanded(false);
      }
      return;
    }

    stopDemo();
    const rect = stackEl.getBoundingClientRect();
    const localY = (e.clientY - rect.top) / rect.height;
    const torqueSign = localY < 0.52 ? 1 : -0.65;

    const mode = (expandTarget > 0.5 || front.expand.x > 0.14) ? 'dismiss' : 'stack';
    drag = {
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: performance.now(),
      vx: 0,
      vy: 0,
      torqueSign,
      startExpand: front.expand.x,
      moved: 0,
      startTime: performance.now(),
    };
    stage.setPointerCapture(e.pointerId);
    if (mode === 'stack') audio.playWhisper();
  });

  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const now = performance.now();
    const dt = Math.max(0.004, (now - drag.lastT) / 1000);
    const dxStep = e.clientX - drag.lastX;
    const dyStep = e.clientY - drag.lastY;
    drag.vx = lerp(drag.vx, dxStep / dt, 0.45);
    drag.vy = lerp(drag.vy, dyStep / dt, 0.45);
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastT = now;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));

    const front = cardStates[order[0]];
    if (drag.mode === 'stack') {
      front.x.x = dx;
      front.y.x = dy * 0.58;
      front.rot.x = clamp(dx * CONFIG.torqueFactor * drag.torqueSign, -16, 16);
      front.x.v = 0;
      front.y.v = 0;
      front.rot.v = 0;
    } else {
      // Interruptible pull-to-dismiss scrubbing with rubber-band resistance upward
      if (dy >= 0) {
        const nextExp = clamp(drag.startExpand - dy / 340, 0, 1);
        front.expand.x = nextExp;
        front.expand.v = 0;
        front.y.x = dy * 0.22;
        front.x.x = dx * 0.14;
      } else {
        // Rubber-band pull upward
        const pull = -Math.pow(-dy, 0.72) * 1.1;
        front.expand.x = clamp(drag.startExpand, 0, 1);
        front.y.x = pull;
        front.x.x = dx * 0.08;
      }
    }
  });

  function finishDrag(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    try { stage.releasePointerCapture(e.pointerId); } catch {}

    const front = cardStates[order[0]];
    const dx = e.clientX - drag.startX;
    const elapsed = performance.now() - drag.startTime;

    if (drag.mode === 'stack') {
      if (drag.moved < CONFIG.tapMaxMove && elapsed < CONFIG.tapMaxMs) {
        // Clean tap -> expand in-place!
        front.x.v = 0;
        front.y.v = 0;
        setExpanded(true);
      } else if (Math.abs(dx) > CONFIG.flingDistance || Math.abs(drag.vx) > CONFIG.flingVelocity) {
        const dir = (Math.abs(drag.vx) > 120 ? Math.sign(drag.vx) : Math.sign(dx)) || 1;
        cycleFrontCard(dir, clamp(drag.vx * 1.1, -1800, 1800), clamp(drag.vy * 0.6, -600, 600));
      } else {
        // Preserve velocity on spring-back
        front.x.v = clamp(drag.vx * 0.45, -700, 700);
        front.y.v = clamp(drag.vy * 0.35, -500, 500);
      }
    } else {
      // Pull-to-dismiss release
      if (drag.moved < CONFIG.tapMaxMove && elapsed < CONFIG.tapMaxMs) {
        // Keep expanded on tiny tap
        expandTarget = 1;
      } else if (front.expand.x < CONFIG.dismissThreshold || drag.vy > CONFIG.dismissVelocity) {
        expandTarget = 0;
        front.expand.v = -clamp(drag.vy / 340, 0.5, 4.5);
        front.y.v = clamp(drag.vy * 0.35, -400, 600);
        audio.playExpand(false);
      } else {
        expandTarget = 1;
        front.expand.v = clamp(-drag.vy / 340, -2, 3);
      }
    }

    drag = null;
  }

  stage.addEventListener('pointerup', finishDrag);
  stage.addEventListener('pointercancel', finishDrag);

  // Keyboard support
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      stopDemo();
      if (expandTarget < 0.5) cycleFrontCard(1, 980, -90);
    } else if (e.key === 'ArrowLeft') {
      stopDemo();
      if (expandTarget < 0.5) cycleFrontCard(-1, -980, -90);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (e.target && e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      stopDemo();
      setExpanded(expandTarget < 0.5);
    } else if (e.key === 'Escape') {
      if (expandTarget > 0.5) {
        stopDemo();
        setExpanded(false);
      }
    }
  });

  window.addEventListener('resize', computeGeometry);

  // --- Choreographed ?demo loop ---
  // Showcases: drag-cycle -> tap-expand -> pull-to-dismiss mid-flight -> fling left
  let demoStage = 0;
  function updateDemo(dt) {
    if (!demoActive) return;
    demoTime += dt;
    const front = cardStates[order[0]];
    const cycle = demoTime % 8.4;

    if (cycle < 1.1) {
      demoStage = 0;
    } else if (cycle < 2.05) {
      // Smooth diagonal drag right showing layers 2 & 3 rising & unblurring
      const t = (cycle - 1.1) / 0.95;
      const ease = 1 - Math.pow(1 - t, 3);
      front.x.x = ease * 138;
      front.y.x = -ease * 22;
      front.rot.x = ease * 6.4;
      demoStage = 1;
    } else if (cycle < 2.2 && demoStage === 1) {
      cycleFrontCard(1, 1080, -130);
      demoStage = 2;
    } else if (cycle >= 3.0 && cycle < 3.2 && demoStage === 2) {
      setExpanded(true);
      demoStage = 3;
    } else if (cycle >= 5.1 && cycle < 6.05 && demoStage === 3) {
      // Interactive pull-down scrub halfway
      const t = (cycle - 5.1) / 0.95;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      front.expand.x = lerp(1, 0.44, ease);
      front.expand.v = 0;
      front.y.x = ease * 42;
    } else if (cycle >= 6.05 && cycle < 6.25 && demoStage === 3) {
      expandTarget = 0;
      front.expand.v = -2.2;
      audio.playExpand(false);
      demoStage = 4;
    } else if (cycle >= 7.1 && cycle < 7.85 && demoStage === 4) {
      const t = (cycle - 7.1) / 0.75;
      const ease = 1 - Math.pow(1 - t, 3);
      front.x.x = -ease * 130;
      front.y.x = -ease * 16;
      front.rot.x = -ease * 5.8;
    } else if (cycle >= 7.85 && demoStage === 4) {
      cycleFrontCard(-1, -1040, -110);
      demoStage = 5;
    }
  }

  // --- Main rAF Physics & Render Loop ---
  updateAmbientAndDots();
  let lastNow = performance.now();
  let rafId = 0;

  function tick(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    updateDemo(dt);

    const frontSt = cardStates[order[0]];
    const frontDragProg = (drag && drag.mode === 'stack') || (demoActive && (demoStage === 1 || demoStage === 4))
      ? clamp(Math.hypot(frontSt.x.x, frontSt.y.x * 0.6) / CONFIG.flingDistance, 0, 1)
      : 0;

    // Advance playback progress for playing card
    if (frontSt.playing) {
      const tr = frontSt.data.tracks[frontSt.activeTrack];
      frontSt.progress += dt / tr.sec;
      if (frontSt.progress >= 1) {
        frontSt.activeTrack = (frontSt.activeTrack + 1) % frontSt.data.tracks.length;
        frontSt.progress = 0;
      }
      syncPlayerUI(frontSt);
    }

    // Update each card's springs and DOM styles
    const frontExp = clamp(frontSt.expand.x, 0, 1);

    for (let slot = 0; slot < order.length; slot++) {
      const st = cardStates[order[slot]];
      const isFront = slot === 0;
      const el = st.el;

      // Target depth slot: layers 1 & 2 smoothly rise toward front as top card is dragged
      let targetDepth = slot;
      if (!isFront && slot <= 3) {
        targetDepth = Math.max(0, slot - frontDragProg);
      }

      if (st.flinging) {
        st.flingTimer += dt;
        // Arc away with momentum then tuck cleanly to back
        if (st.flingTimer < 0.22) {
          st.x.x += st.x.v * dt;
          st.y.x += st.y.v * dt;
          st.y.v += 920 * dt; // subtle gravity arc
          st.rot.x += st.rot.v * dt;
          st.depth.x = lerp(st.depth.x, 0.2, 12 * dt);
        } else {
          st.flinging = false;
          st.x.x = 0; st.x.v = 0;
          st.y.x = 0; st.y.v = 0;
          st.rot.x = 0; st.rot.v = 0;
          st.depth.x = order.length - 1;
          st.depth.v = 0;
        }
      } else {
        // Spring depth
        if (reducedMotion) {
          st.depth.x = targetDepth;
        } else {
          stepSpring(st.depth, targetDepth, CONFIG.depthSpring, dt);
        }

        // Spring position & rotation when not directly held
        const held = isFront && (drag !== null || (demoActive && (demoStage === 1 || demoStage === 4)));
        if (!held) {
          if (reducedMotion) {
            st.x.x = 0; st.y.x = 0; st.rot.x = 0;
          } else {
            stepSpring(st.x, 0, CONFIG.stackSpring, dt);
            stepSpring(st.y, 0, CONFIG.stackSpring, dt);
            stepSpring(st.rot, 0, CONFIG.stackSpring, dt);
          }
        }

        // Spring expansion
        const targetExp = isFront ? expandTarget : 0;
        const holdingDismiss = isFront && ((drag && drag.mode === 'dismiss') || (demoActive && demoStage === 3 && (demoTime % 8.4) >= 5.1));
        if (!holdingDismiss) {
          if (reducedMotion) {
            st.expand.x = targetExp;
          } else {
            stepSpring(st.expand, targetExp, CONFIG.expandSpring, dt);
          }
        }
      }

      const d = st.depth.x;
      const e = clamp(st.expand.x, 0, 1);

      // Stack depth transforms (layers behind front softly recede further when front expands)
      const rec = isFront ? 0 : frontExp;
      const stackScale = Math.max(0.78, 1 - d * 0.056 - rec * 0.055);
      const stackY = d * 30 + rec * 22;
      let opacity = 1;
      let blur = 0;
      let bright = 1;

      if (st.flinging) {
        opacity = clamp(1 - st.flingTimer / 0.21, 0, 1);
      } else if (!isFront) {
        opacity = clamp(1 - d * 0.24, 0, 1) * (1 - rec * 0.86);
        blur = Math.min(5.5, d * 1.15 + rec * 3.5);
        bright = Math.max(0.58, 1 - d * 0.13 - rec * 0.15);
      }

      // Apply outer card transform
      const tx = st.x.x;
      const ty = st.y.x + stackY;
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${st.rot.x.toFixed(2)}deg) scale(${stackScale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = blur > 0.05 || bright < 0.995
        ? `blur(${blur.toFixed(2)}px) brightness(${bright.toFixed(3)})`
        : 'none';
      el.style.zIndex = st.flinging ? 15 : String(10 - slot);
      el.classList.toggle('is-front', isFront);
      el.classList.toggle('is-expanded', isFront && e > 0.65);

      // Shared-element continuous morph properties
      const insX = lerp(geo.insX, 0, e);
      const insT = lerp(geo.insT, 0, e);
      const insB = lerp(geo.insB, 0, e);
      const cardR = lerp(24, 28, e);

      el.style.setProperty('--ins-x', `${insX.toFixed(2)}px`);
      el.style.setProperty('--ins-t', `${insT.toFixed(2)}px`);
      el.style.setProperty('--ins-b', `${insB.toFixed(2)}px`);
      el.style.setProperty('--card-r', `${cardR.toFixed(2)}px`);

      // Artwork shared-element transform (base size = collapsed size, scaled smoothly to expanded header square)
      const artSx = lerp(1, geo.artExpSize / geo.artColW, e);
      const artSy = lerp(1, geo.artExpSize / geo.artColH, e);
      const artX = lerp(geo.artColX, geo.artExpX, e);
      const artY = lerp(geo.artColY, geo.artExpY, e);
      const artR = lerp(16, 14 / Math.max(0.3, artSx), e);

      el.style.setProperty('--art-w', `${geo.artColW}px`);
      el.style.setProperty('--art-h', `${geo.artColH}px`);
      el.style.setProperty('--art-x', `${artX.toFixed(2)}px`);
      el.style.setProperty('--art-y', `${artY.toFixed(2)}px`);
      el.style.setProperty('--art-sx', artSx.toFixed(4));
      el.style.setProperty('--art-sy', artSy.toFixed(4));
      el.style.setProperty('--art-r', `${artR.toFixed(2)}px`);

      // Meta text shared-element glide
      const metaX = lerp(geo.metaColX, geo.metaExpX, e);
      const metaY = lerp(geo.metaColY, geo.metaExpY, e);
      const metaW = lerp(geo.metaColW, geo.metaExpW, e);
      el.style.setProperty('--meta-x', `${metaX.toFixed(2)}px`);
      el.style.setProperty('--meta-y', `${metaY.toFixed(2)}px`);
      el.style.setProperty('--meta-w', `${metaW.toFixed(1)}px`);

      // Signature warm amber progress bridge
      const barX = lerp(geo.barColX, geo.barExpX, e);
      const barY = lerp(geo.barColY, geo.barExpY, e);
      const barW = lerp(geo.barColW, geo.barExpW, e);
      const barH = lerp(2.2, 4, e);
      el.style.setProperty('--bar-x', `${barX.toFixed(2)}px`);
      el.style.setProperty('--bar-y', `${barY.toFixed(2)}px`);
      el.style.setProperty('--bar-w', `${barW.toFixed(1)}px`);
      el.style.setProperty('--bar-h', `${barH.toFixed(2)}px`);

      // Collapsed footer
      el.style.setProperty('--foot-x', `${geo.footColX}px`);
      el.style.setProperty('--foot-y', `${geo.footColY}px`);
      el.style.setProperty('--foot-w', `${geo.footColW}px`);
      el.style.setProperty('--col-o', clamp(1 - e * 2.4, 0, 1).toFixed(3));

      // Expanded detail layer staggered reveal
      const expO = clamp((e - 0.28) / 0.72, 0, 1);
      const detO = clamp((e - 0.36) / 0.64, 0, 1);
      el.style.setProperty('--exp-o', expO.toFixed(3));
      el.style.setProperty('--det-o', detO.toFixed(3));
      el.style.setProperty('--det-y', `${geo.detTop}px`);
      el.style.setProperty('--det-ty', `${((1 - detO) * 18).toFixed(2)}px`);
      el.style.setProperty('--grab-y', `${((1 - expO) * -6).toFixed(2)}px`);
      el.style.setProperty('--close-s', lerp(0.84, 1, expO).toFixed(3));
      el.style.setProperty('--knob-s', lerp(0.55, 1, expO).toFixed(3));
    }

    // Stage ambient & HUD sync
    ambient.style.setProperty('--ambient-s', lerp(1, 1.18, frontExp).toFixed(3));
    ambient.style.setProperty('--ambient-o', lerp(0.85, 1, frontExp).toFixed(3));
    vignette.style.setProperty('--dim-o', frontExp.toFixed(3));
    hud.style.setProperty('--hud-o', clamp(1 - frontExp * 2.2, 0, 1).toFixed(3));
    hud.style.setProperty('--hud-y', `${(frontExp * 12).toFixed(2)}px`);

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', computeGeometry);
    },
    cycleNext() { stopDemo(); cycleFrontCard(1, 980, -90); },
    cyclePrev() { stopDemo(); cycleFrontCard(-1, -980, -90); },
    expand() { stopDemo(); setExpanded(true); },
    collapse() { stopDemo(); setExpanded(false); },
    setDragPreview(dx, dy) {
      stopDemo();
      const front = cardStates[order[0]];
      front.x.x = dx;
      front.y.x = dy;
      front.rot.x = clamp(dx * CONFIG.torqueFactor, -16, 16);
      // Also set drag-like state for back layers
      drag = { mode: 'stack', pointerId: -1, startX: 0, startY: 0, lastX: dx, lastY: dy, lastT: performance.now(), vx: 0, vy: 0, torqueSign: 1, startExpand: 0, moved: Math.hypot(dx, dy), startTime: performance.now() };
    },
    clearDragPreview() {
      drag = null;
    },
    getState() {
      const front = cardStates[order[0]];
      return { frontId: front.data.id, expand: front.expand.x, playing: front.playing };
    },
  };
}
