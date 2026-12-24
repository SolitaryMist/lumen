// 024 Reel — Parallax Depth Cover Carousel + Linked Vernier Ruler
// Physics & visual constants centralized at top.

const SPRING_STIFFNESS = 120;
const SPRING_DAMPING = 20;
const SPRING_MASS = 1;
const REDUCED_DAMPING = 34;

const TICKS_PER_CARD = 10;
const TICK_SPACING_DESKTOP = 11.5;
const TICK_SPACING_MOBILE = 9.5;
const AUDIO_MIN_INTERVAL_MS = 28;
const AUDIO_MASTER_GAIN = 0.085; // Compressor + gain guarantees peak <= -20 dBFS

const COVERS = [
  {
    id: 'solstice',
    num: '01',
    title: 'Solstice Study',
    artist: 'Kaito Mori',
    catalog: 'ECM-01',
    year: '2026',
    duration: '04:18',
    bloom: [255, 175, 70],
    accent: '#FFB547',
    draw: drawSolstice
  },
  {
    id: 'nocturne',
    num: '02',
    title: 'Nocturne IV',
    artist: 'Sora Takahashi',
    catalog: 'KRN-04',
    year: '2025',
    duration: '05:42',
    bloom: [92, 144, 235],
    accent: '#7BA8FF',
    draw: drawNocturne
  },
  {
    id: 'terracotta',
    num: '03',
    title: 'Fluted Clay',
    artist: 'Elena Rostova',
    catalog: 'VNL-09',
    year: '2026',
    duration: '03:54',
    bloom: [224, 114, 74],
    accent: '#E8835C',
    draw: drawTerracotta
  },
  {
    id: 'monolith',
    num: '04',
    title: 'Monolith 08',
    artist: 'Henrik Lind',
    catalog: 'ARC-12',
    year: '2024',
    duration: '06:11',
    bloom: [184, 194, 210],
    accent: '#D5DCE6',
    draw: drawMonolith
  },
  {
    id: 'dune',
    num: '05',
    title: 'Dune Horizon',
    artist: 'Amara Okafor',
    catalog: 'SLT-07',
    year: '2025',
    duration: '04:36',
    bloom: [218, 182, 134],
    accent: '#E5C69D',
    draw: drawDune
  },
  {
    id: 'ruby',
    num: '06',
    title: 'Velvet Refraction',
    artist: 'Clara Vance',
    catalog: 'MRN-18',
    year: '2026',
    duration: '04:05',
    bloom: [214, 74, 90],
    accent: '#E35B6B',
    draw: drawRuby
  },
  {
    id: 'bronze',
    num: '07',
    title: 'Bronze Echo',
    artist: 'Theo Marceau',
    catalog: 'BRZ-24',
    year: '2026',
    duration: '05:19',
    bloom: [204, 146, 94],
    accent: '#D49B6A',
    draw: drawBronze
  }
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// ---------------------------------------------------------------------------
// Procedural Editorial Album Artwork (720x720 crisp high-craft covers)
// ---------------------------------------------------------------------------

function addEditorialGrain(ctx, w, h, alpha = 0.045) {
  const off = document.createElement('canvas');
  off.width = 128;
  off.height = 128;
  const octx = off.getContext('2d');
  const img = octx.createImageData(128, 128);
  const data = img.data;
  let seed = 13379;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = (seed & 255);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = Math.round(alpha * 255);
  }
  octx.putImageData(img, 0, 0);
  const pat = ctx.createPattern(off, 'repeat');
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawSolstice(ctx, w, h) {
  // Deep espresso obsidian to warm umber
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#1B130C');
  bg.addColorStop(0.55, '#120D09');
  bg.addColorStop(1, '#26170C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Warm solar bloom behind eclipse
  const glow = ctx.createRadialGradient(w * 0.56, h * 0.44, w * 0.04, w * 0.56, h * 0.44, w * 0.58);
  glow.addColorStop(0, 'rgba(255, 206, 122, 0.92)');
  glow.addColorStop(0.28, 'rgba(235, 146, 52, 0.52)');
  glow.addColorStop(0.62, 'rgba(138, 62, 18, 0.16)');
  glow.addColorStop(1, 'rgba(20, 12, 7, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Architectural brushed gold rings
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  for (let i = 0; i < 6; i++) {
    const r = w * (0.19 + i * 0.058);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = i === 1 ? 'rgba(255, 210, 132, 0.55)' : 'rgba(255, 185, 92, ' + (0.18 - i * 0.022).toFixed(3) + ')';
    ctx.lineWidth = i === 1 ? 2.2 : 1.1;
    ctx.stroke();
  }

  // Meridian hairlines
  ctx.strokeStyle = 'rgba(255, 210, 145, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, 0);
  ctx.lineTo(w * 0.44, 0);
  ctx.moveTo(0, -h * 0.44);
  ctx.lineTo(0, h * 0.44);
  ctx.stroke();

  // Eclipse dark obsidian sphere with golden rim
  const sphere = ctx.createRadialGradient(-w * 0.06, -h * 0.06, w * 0.02, 0, 0, w * 0.24);
  sphere.addColorStop(0, '#2A2018');
  sphere.addColorStop(0.75, '#120E0B');
  sphere.addColorStop(1, '#090706');
  ctx.beginPath();
  ctx.arc(-w * 0.03, h * 0.02, w * 0.215, 0, Math.PI * 2);
  ctx.fillStyle = sphere;
  ctx.fill();

  // Crescent specular rim on sphere
  const rim = ctx.createLinearGradient(-w * 0.2, -h * 0.2, w * 0.2, h * 0.2);
  rim.addColorStop(0, 'rgba(255, 219, 150, 0)');
  rim.addColorStop(0.45, 'rgba(255, 196, 102, 0.85)');
  rim.addColorStop(0.7, 'rgba(255, 140, 42, 0.3)');
  rim.addColorStop(1, 'rgba(255, 140, 42, 0)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(-w * 0.03, h * 0.02, w * 0.215, -Math.PI * 0.42, Math.PI * 0.28);
  ctx.stroke();
  ctx.restore();

  addEditorialGrain(ctx, w, h, 0.05);
}

function drawNocturne(ctx, w, h) {
  // Deep cobalt midnight
  const bg = ctx.createLinearGradient(0, 0, w * 0.85, h);
  bg.addColorStop(0, '#0D1936');
  bg.addColorStop(0.5, '#162C5E');
  bg.addColorStop(1, '#0A1021');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal ivory light shaft
  ctx.save();
  const shaft = ctx.createLinearGradient(w * 0.1, 0, w * 0.88, h * 0.9);
  shaft.addColorStop(0, 'rgba(238, 232, 218, 0.26)');
  shaft.addColorStop(0.45, 'rgba(130, 174, 255, 0.14)');
  shaft.addColorStop(1, 'rgba(20, 42, 92, 0)');
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, 0);
  ctx.lineTo(w * 0.56, 0);
  ctx.lineTo(w * 0.96, h);
  ctx.lineTo(w * 0.52, h);
  ctx.closePath();
  ctx.fill();

  // Bauhaus stepped monoliths
  const bars = [
    { x: 0.16, y: 0.26, bw: 0.17, bh: 0.58, c1: '#234691', c2: '#0E1C3D' },
    { x: 0.36, y: 0.18, bw: 0.21, bh: 0.66, c1: '#3C6FD6', c2: '#172E66' },
    { x: 0.60, y: 0.32, bw: 0.19, bh: 0.52, c1: '#EAE4D7', c2: '#A9B2C4' }
  ];
  for (const b of bars) {
    const g = ctx.createLinearGradient(w * b.x, h * b.y, w * (b.x + b.bw), h * (b.y + b.bh));
    g.addColorStop(0, b.c1);
    g.addColorStop(1, b.c2);
    ctx.fillStyle = g;
    ctx.fillRect(w * b.x, h * b.y, w * b.bw, h * b.bh);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(w * b.x, h * b.y, w * b.bw, 2);
  }

  // Translucent ivory orb floating over intersection
  const orb = ctx.createRadialGradient(w * 0.52, h * 0.42, w * 0.01, w * 0.54, h * 0.46, w * 0.15);
  orb.addColorStop(0, 'rgba(248, 244, 235, 0.96)');
  orb.addColorStop(0.55, 'rgba(218, 212, 198, 0.85)');
  orb.addColorStop(1, 'rgba(84, 118, 188, 0.2)');
  ctx.beginPath();
  ctx.arc(w * 0.54, h * 0.46, w * 0.135, 0, Math.PI * 2);
  ctx.fillStyle = orb;
  ctx.fill();
  ctx.restore();

  addEditorialGrain(ctx, w, h, 0.045);
}

function drawTerracotta(ctx, w, h) {
  // Charcoal clay ground
  ctx.fillStyle = '#181312';
  ctx.fillRect(0, 0, w, h);

  // Sculptural fluted terracotta ribs catching raking studio light
  const count = 13;
  const padX = w * 0.08;
  const usableW = w - padX * 2;
  const ribW = usableW / count;

  for (let i = 0; i < count; i++) {
    const x = padX + i * ribW;
    const wave = Math.sin((i / (count - 1)) * Math.PI);
    const ribTop = h * (0.14 - wave * 0.05);
    const ribH = h * (0.72 + wave * 0.1);

    const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
    g.addColorStop(0, '#2B1612');
    g.addColorStop(0.28, '#B84E30');
    g.addColorStop(0.52, '#E58058');
    g.addColorStop(0.76, '#7E2E1D');
    g.addColorStop(1, '#1A0F0D');

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x + 2, ribTop, ribW - 4, ribH, (ribW - 4) * 0.48);
    ctx.fill();
  }

  // Warm diagonal studio light wash across flutes
  const wash = ctx.createRadialGradient(w * 0.28, h * 0.28, w * 0.04, w * 0.4, h * 0.4, w * 0.72);
  wash.addColorStop(0, 'rgba(255, 198, 156, 0.36)');
  wash.addColorStop(0.45, 'rgba(217, 107, 67, 0.12)');
  wash.addColorStop(1, 'rgba(16, 12, 11, 0.62)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);

  // Minimal dark architectural plinth line
  ctx.strokeStyle = 'rgba(255, 224, 200, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.5);
  ctx.lineTo(w * 0.88, h * 0.5);
  ctx.stroke();

  addEditorialGrain(ctx, w, h, 0.055);
}

function drawMonolith(ctx, w, h) {
  // Obsidian brushed steel ground
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#171A20');
  bg.addColorStop(0.5, '#0E1014');
  bg.addColorStop(1, '#1B1F27');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural ruling grid
  ctx.strokeStyle = 'rgba(216, 224, 236, 0.055)';
  ctx.lineWidth = 1;
  const step = w / 12;
  for (let i = 1; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, h);
    ctx.moveTo(0, i * step);
    ctx.lineTo(w, i * step);
    ctx.stroke();
  }

  // Faceted brushed titanium prism
  ctx.save();
  // Left lit facet
  const leftGrad = ctx.createLinearGradient(w * 0.24, h * 0.16, w * 0.52, h * 0.84);
  leftGrad.addColorStop(0, '#F0F3F8');
  leftGrad.addColorStop(0.38, '#A9B2BE');
  leftGrad.addColorStop(0.76, '#505762');
  leftGrad.addColorStop(1, '#262A32');
  ctx.fillStyle = leftGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.13);
  ctx.lineTo(w * 0.24, h * 0.34);
  ctx.lineTo(w * 0.29, h * 0.83);
  ctx.lineTo(w * 0.5, h * 0.75);
  ctx.closePath();
  ctx.fill();

  // Right shadowed facet
  const rightGrad = ctx.createLinearGradient(w * 0.5, h * 0.13, w * 0.78, h * 0.82);
  rightGrad.addColorStop(0, '#646C78');
  rightGrad.addColorStop(0.45, '#2A2F38');
  rightGrad.addColorStop(1, '#12151B');
  ctx.fillStyle = rightGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.13);
  ctx.lineTo(w * 0.76, h * 0.34);
  ctx.lineTo(w * 0.71, h * 0.83);
  ctx.lineTo(w * 0.5, h * 0.75);
  ctx.closePath();
  ctx.fill();

  // Razor-sharp center ridge highlight
  const ridge = ctx.createLinearGradient(w * 0.5, h * 0.13, w * 0.5, h * 0.75);
  ridge.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  ridge.addColorStop(0.55, 'rgba(220, 228, 240, 0.45)');
  ridge.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
  ctx.strokeStyle = ridge;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.13);
  ctx.lineTo(w * 0.5, h * 0.75);
  ctx.stroke();

  // Top specular halo
  const spec = ctx.createRadialGradient(w * 0.44, h * 0.24, 4, w * 0.44, h * 0.24, w * 0.32);
  spec.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  addEditorialGrain(ctx, w, h, 0.04);
}

function drawDune(ctx, w, h) {
  // Warm twilight sky to espresso
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2B2118');
  sky.addColorStop(0.45, '#594230');
  sky.addColorStop(0.7, '#1D150F');
  sky.addColorStop(1, '#120D0A');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft warm horizon haze
  const haze = ctx.createRadialGradient(w * 0.62, h * 0.36, w * 0.03, w * 0.62, h * 0.36, w * 0.55);
  haze.addColorStop(0, 'rgba(246, 224, 190, 0.65)');
  haze.addColorStop(0.45, 'rgba(212, 168, 118, 0.22)');
  haze.addColorStop(1, 'rgba(30, 22, 16, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Three layered chiaroscuro sand dunes
  const dunes = [
    { y0: 0.46, cp1y: 0.36, cp2y: 0.58, y1: 0.44, top: '#E8CFA9', bot: '#7D5C3E' },
    { y0: 0.58, cp1y: 0.68, cp2y: 0.48, y1: 0.62, top: '#C49D74', bot: '#463122' },
    { y0: 0.72, cp1y: 0.62, cp2y: 0.84, y1: 0.74, top: '#8C6746', bot: '#1A120D' }
  ];
  for (const d of dunes) {
    const g = ctx.createLinearGradient(0, h * (d.y0 - 0.1), 0, h);
    g.addColorStop(0, d.top);
    g.addColorStop(1, d.bot);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h * d.y0);
    ctx.bezierCurveTo(w * 0.34, h * d.cp1y, w * 0.68, h * d.cp2y, w, h * d.y1);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  }

  // Fine gold-foil sun disc
  ctx.beginPath();
  ctx.arc(w * 0.64, h * 0.29, w * 0.068, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(248, 231, 202, 0.92)';
  ctx.fill();

  addEditorialGrain(ctx, w, h, 0.055);
}

function drawRuby(ctx, w, h) {
  // Cool slate charcoal background
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#1A1C24');
  bg.addColorStop(0.55, '#111319');
  bg.addColorStop(1, '#221218');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Architectural vertical louvers
  for (let i = 0; i < 22; i++) {
    const x = (i / 22) * w;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, 0, w / 44, h);
  }

  // Overlapping translucent ruby optical lenses
  const lenses = [
    { x: 0.42, y: 0.46, r: 0.28, c0: 'rgba(232, 68, 86, 0.88)', c1: 'rgba(116, 18, 34, 0.28)' },
    { x: 0.60, y: 0.54, r: 0.24, c0: 'rgba(255, 118, 128, 0.66)', c1: 'rgba(84, 14, 28, 0.22)' }
  ];
  for (const l of lenses) {
    const g = ctx.createRadialGradient(
      w * (l.x - 0.06), h * (l.y - 0.06), w * 0.02,
      w * l.x, h * l.y, w * l.r
    );
    g.addColorStop(0, l.c0);
    g.addColorStop(0.7, l.c1);
    g.addColorStop(1, 'rgba(30, 8, 14, 0)');
    ctx.beginPath();
    ctx.arc(w * l.x, h * l.y, w * l.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Crisp optical glass ring
    ctx.beginPath();
    ctx.arc(w * l.x, h * l.y, w * l.r * 0.88, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 198, 204, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Specular glint
  const glint = ctx.createRadialGradient(w * 0.37, h * 0.36, 2, w * 0.37, h * 0.36, w * 0.14);
  glint.addColorStop(0, 'rgba(255, 232, 236, 0.72)');
  glint.addColorStop(1, 'rgba(255, 232, 236, 0)');
  ctx.fillStyle = glint;
  ctx.fillRect(0, 0, w, h);

  addEditorialGrain(ctx, w, h, 0.045);
}

function drawBronze(ctx, w, h) {
  // Midnight slate ground
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#2B1F16');
  bg.addColorStop(0.55, '#141317');
  bg.addColorStop(1, '#0A0C12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);

  // Spun bronze acoustic disc
  const disc = ctx.createLinearGradient(-w * 0.34, -h * 0.34, w * 0.34, h * 0.34);
  disc.addColorStop(0, '#E8B88A');
  disc.addColorStop(0.32, '#9E693D');
  disc.addColorStop(0.54, '#3D2617');
  disc.addColorStop(0.76, '#B88052');
  disc.addColorStop(1, '#261910');
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.33, 0, Math.PI * 2);
  ctx.fillStyle = disc;
  ctx.fill();

  // Etched concentric acoustic grooves
  for (let i = 1; i <= 18; i++) {
    const r = w * (0.075 + i * 0.014);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 222, 186, 0.24)' : 'rgba(18, 12, 8, 0.34)';
    ctx.lineWidth = i % 3 === 0 ? 1.2 : 0.9;
    ctx.stroke();
  }

  // Center spindle recess
  const hub = ctx.createRadialGradient(-4, -4, 2, 0, 0, w * 0.065);
  hub.addColorStop(0, '#1D1714');
  hub.addColorStop(1, '#0A090B');
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = hub;
  ctx.fill();
  ctx.strokeStyle = 'rgba(240, 194, 146, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  addEditorialGrain(ctx, w, h, 0.048);
}

// ---------------------------------------------------------------------------
// Subtle Haptic-Style Web Audio (Peak strictly <= -20 dBFS via compressor)
// ---------------------------------------------------------------------------

function createTickAudio() {
  let ctx = null;
  let comp = null;
  let master = null;
  let noiseBuf = null;
  let enabled = true;
  let lastTickMs = 0;

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 6;
      comp.ratio.value = 12;
      comp.attack.value = 0.001;
      comp.release.value = 0.04;

      master = ctx.createGain();
      master.gain.value = AUDIO_MASTER_GAIN;

      comp.connect(master);
      master.connect(ctx.destination);

      // Short filtered white-noise buffer for mechanical transient
      const len = Math.floor(ctx.sampleRate * 0.02);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tick(isMajor, speed = 1) {
    if (!enabled) return;
    const nowMs = performance.now();
    if (!isMajor && nowMs - lastTickMs < AUDIO_MIN_INTERVAL_MS) return;
    lastTickMs = nowMs;

    const ac = ensureContext();
    if (!ac || ac.state !== 'running') return;

    const t = ac.currentTime;
    const spd = clamp(Math.abs(speed), 0.2, 8);
    const velScale = clamp(0.55 + spd * 0.09, 0.55, 1.0);

    // 1. Crisp micro-transient sine ping
    const osc = ac.createOscillator();
    const gOsc = ac.createGain();
    const baseFreq = isMajor ? 1080 + spd * 45 : 1620 + spd * 60;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.52, t + (isMajor ? 0.016 : 0.009));

    const amp = (isMajor ? 0.65 : 0.28) * velScale;
    gOsc.gain.setValueAtTime(0.0001, t);
    gOsc.gain.linearRampToValueAtTime(amp, t + 0.0012);
    gOsc.gain.exponentialRampToValueAtTime(0.0001, t + (isMajor ? 0.018 : 0.01));

    osc.connect(gOsc);
    gOsc.connect(comp);
    osc.start(t);
    osc.stop(t + 0.022);

    // 2. Bandpass mechanical click transient
    if (noiseBuf) {
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const filt = ac.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = isMajor ? 2700 : 3500;
      filt.Q.value = 3.8;

      const gNoise = ac.createGain();
      gNoise.gain.setValueAtTime((isMajor ? 0.5 : 0.22) * velScale, t);
      gNoise.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);

      src.connect(filt);
      filt.connect(gNoise);
      gNoise.connect(comp);
      src.start(t);
    }
  }

  return {
    unlock: () => ensureContext(),
    tick,
    setEnabled(val) {
      enabled = Boolean(val);
    },
    isEnabled: () => enabled
  };
}

// ---------------------------------------------------------------------------
// Main Mount Function
// ---------------------------------------------------------------------------

export function mountReel(root, opts = {}) {
  const { demo = false, og = false, soundEl = null, bloomEl = null } = opts;
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const audio = createTickAudio();

  if (soundEl) {
    soundEl.addEventListener('click', () => {
      const next = !audio.isEnabled();
      audio.setEnabled(next);
      soundEl.setAttribute('aria-pressed', String(next));
      soundEl.innerHTML = next ? 'Sound <b>On</b>' : 'Sound <b>Off</b>';
      if (next) {
        audio.unlock();
        audio.tick(true, 1.2);
      }
    });
  }

  // Build DOM structure
  const shell = document.createElement('div');
  shell.className = 'stage-shell';

  const viewport = document.createElement('div');
  viewport.className = 'carousel-viewport';
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-roledescription', 'carousel');
  viewport.setAttribute('aria-label', 'Curated album covers');
  viewport.tabIndex = 0;

  const track = document.createElement('div');
  track.className = 'carousel-track';
  viewport.appendChild(track);

  // Create 7 cover cards
  const cardRefs = COVERS.map((item, idx) => {
    const card = document.createElement('div');
    card.className = 'cover-card';
    card.dataset.index = String(idx);

    const frame = document.createElement('div');
    frame.className = 'cover-frame';

    const artWrap = document.createElement('div');
    artWrap.className = 'cover-art-wrap';

    const canvas = document.createElement('canvas');
    canvas.className = 'cover-art-canvas';
    canvas.width = 720;
    canvas.height = 720;
    const cctx = canvas.getContext('2d');
    item.draw(cctx, 720, 720);
    artWrap.appendChild(canvas);

    const foil = document.createElement('div');
    foil.className = 'cover-foil';
    foil.innerHTML =
      '<div class="foil-top">' +
        '<span class="foil-badge">' + item.catalog + '</span>' +
        '<span>' + item.num + '</span>' +
      '</div>' +
      '<div class="foil-bottom">' +
        '<span>' + item.year + '</span>' +
        '<span>' + item.duration + '</span>' +
      '</div>';

    const sheen = document.createElement('div');
    sheen.className = 'cover-sheen';

    const rim = document.createElement('div');
    rim.className = 'cover-rim';

    const scrim = document.createElement('div');
    scrim.className = 'cover-scrim';

    frame.appendChild(artWrap);
    frame.appendChild(foil);
    frame.appendChild(sheen);
    frame.appendChild(rim);
    frame.appendChild(scrim);
    card.appendChild(frame);
    track.appendChild(card);

    return { card, artWrap, foil, sheen, rim, scrim };
  });

  // Vernier Ruler
  const vernierWrap = document.createElement('div');
  vernierWrap.className = 'vernier-wrap';
  vernierWrap.setAttribute('aria-hidden', 'true');

  const vernierCanvas = document.createElement('canvas');
  vernierCanvas.className = 'vernier-canvas';
  vernierWrap.appendChild(vernierCanvas);

  const readout = document.createElement('div');
  readout.className = 'vernier-readout';
  readout.innerHTML = '<span class="val" id="vernier-val">01.00</span><span>/</span><span>07.00</span>';
  vernierWrap.appendChild(readout);
  const readoutValEl = readout.querySelector('.val');

  // Staggered Track Metadata Panel
  const metaPanel = document.createElement('div');
  metaPanel.className = 'meta-panel';
  metaPanel.setAttribute('aria-live', 'polite');

  const titleSlot = document.createElement('div');
  titleSlot.className = 'meta-slot';
  const subSlot = document.createElement('div');
  subSlot.className = 'meta-sub-slot';
  metaPanel.appendChild(titleSlot);
  metaPanel.appendChild(subSlot);

  shell.appendChild(viewport);
  shell.appendChild(vernierWrap);
  shell.appendChild(metaPanel);
  root.appendChild(shell);

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = 'Drag, scroll, or press ← →';
  if (demo || og) hint.classList.add('hidden');
  document.body.appendChild(hint);

  // Cached layout metrics (never read layout inside rAF!)
  let cardSize = 320;
  let vernierW = 560;
  let vernierH = 58;
  let vernierDpr = 1;
  let isMobile = false;
  const vCtx = vernierCanvas.getContext('2d');

  function measureLayout() {
    isMobile = window.innerWidth <= 760;
    const rect = track.getBoundingClientRect();
    if (rect.width > 0) cardSize = rect.width;

    const vRect = vernierCanvas.getBoundingClientRect();
    if (vRect.width > 0 && vRect.height > 0) {
      vernierW = vRect.width;
      vernierH = vRect.height;
      vernierDpr = Math.min(window.devicePixelRatio || 1, 2);
      vernierCanvas.width = Math.round(vernierW * vernierDpr);
      vernierCanvas.height = Math.round(vernierH * vernierDpr);
    }
  }
  measureLayout();
  window.addEventListener('resize', measureLayout, { passive: true });

  // -------------------------------------------------------------------------
  // Physics State
  // -------------------------------------------------------------------------
  const N = COVERS.length;
  let pos = 2; // Continuous index [0 .. N-1] (starts centered with symmetric flanking covers)
  let vel = 0;            // Cards per second
  let target = pos;
  let dragging = false;
  let dragSource = 'carousel'; // 'carousel' | 'vernier'
  let activePointerId = null;
  let dragStartX = 0;
  let dragStartPos = 0;
  let dragMoved = 0;
  let lastPointerX = 0;
  let lastPointerT = 0;
  let dragVelEma = 0;

  let activeIdx = Math.round(pos);
  let lastMajorAudioIdx = activeIdx;
  let lastMinorAudioStep = Math.round(pos * 5);
  let userInteracted = false;
  let demoActive = demo && !reducedMotion;
  let demoTimer = 0;
  let demoStepIdx = 0;
  const DEMO_SCRIPT = [
    { target: 3, wait: 1.45 },
    { target: 4, wait: 1.55 },
    { target: 5, wait: 1.55 },
    { target: 1, wait: 1.85 },
    { target: 2, wait: 1.65 }
  ];

  // Staggered Metadata Rendering
  let currentTitleEl = null;
  let currentSubEl = null;

  function renderMeta(index, direction = 1, instant = false) {
    const item = COVERS[clamp(index, 0, N - 1)];
    const enterCls = direction >= 0 ? 'meta-enter-next' : 'meta-enter-prev';
    const exitCls = direction >= 0 ? 'meta-exit-next' : 'meta-exit-prev';

    const nextTitle = document.createElement('h2');
    nextTitle.className = 'meta-title ' + (instant ? 'meta-active' : enterCls);
    nextTitle.textContent = item.title;

    const nextSub = document.createElement('p');
    nextSub.className = 'meta-sub ' + (instant ? 'meta-active' : enterCls);
    nextSub.innerHTML =
      '<span>' + item.artist + '</span>' +
      '<span class="sep">·</span>' +
      '<span>' + item.catalog + '</span>' +
      '<span class="sep">·</span>' +
      '<span>' + item.year + '</span>';

    titleSlot.appendChild(nextTitle);
    subSlot.appendChild(nextSub);

    const prevTitle = currentTitleEl;
    const prevSub = currentSubEl;
    currentTitleEl = nextTitle;
    currentSubEl = nextSub;

    if (!instant) {
      // Force transition on next frame without reading layout synchronously inside rAF
      requestAnimationFrame(() => {
        nextTitle.classList.remove(enterCls);
        nextTitle.classList.add('meta-active');
        nextSub.classList.remove(enterCls);
        nextSub.classList.add('meta-active');

        if (prevTitle) {
          prevTitle.classList.remove('meta-active');
          prevTitle.classList.add(exitCls);
          setTimeout(() => prevTitle.remove(), 480);
        }
        if (prevSub) {
          prevSub.classList.remove('meta-active');
          prevSub.classList.add(exitCls);
          setTimeout(() => prevSub.remove(), 520);
        }
      });
    } else {
      if (prevTitle) prevTitle.remove();
      if (prevSub) prevSub.remove();
    }
  }
  renderMeta(activeIdx, 1, true);

  function markInteracted() {
    if (!userInteracted) {
      userInteracted = true;
      demoActive = false;
      hint.classList.add('hidden');
      audio.unlock();
    }
  }

  function applyRubberBand(raw) {
    if (raw < 0) {
      const over = -raw;
      return -(over * 0.28) / (1 + over * 0.35);
    }
    if (raw > N - 1) {
      const over = raw - (N - 1);
      return (N - 1) + (over * 0.28) / (1 + over * 0.35);
    }
    return raw;
  }

  // -------------------------------------------------------------------------
  // Pointer Interaction (Carousel + Vernier Ruler)
  // -------------------------------------------------------------------------

  function onPointerDown(e, source) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    markInteracted();
    activePointerId = e.pointerId;
    dragSource = source;
    dragging = true;
    vel = 0;
    dragVelEma = 0;
    dragStartX = e.clientX;
    lastPointerX = e.clientX;
    lastPointerT = performance.now();
    dragStartPos = pos;
    dragMoved = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
    const now = performance.now();
    const dxTotal = e.clientX - dragStartX;
    const dxStep = e.clientX - lastPointerX;
    const dt = Math.max(4, now - lastPointerT) / 1000;
    dragMoved = Math.max(dragMoved, Math.abs(dxTotal));

    const tickPx = isMobile ? TICK_SPACING_MOBILE : TICK_SPACING_DESKTOP;
    const pixelsPerCard = dragSource === 'vernier'
      ? tickPx * TICKS_PER_CARD
      : cardSize * (isMobile ? 0.88 : 0.82);

    const rawPos = dragStartPos - dxTotal / pixelsPerCard;
    pos = applyRubberBand(rawPos);
    target = clamp(Math.round(pos), 0, N - 1);

    const instVel = -(dxStep / pixelsPerCard) / dt;
    dragVelEma = lerp(dragVelEma, clamp(instVel, -18, 18), 0.35);

    lastPointerX = e.clientX;
    lastPointerT = now;
  }

  function onPointerUp(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;

    // Tap side card to spring directly to it
    if (dragSource === 'carousel' && dragMoved < 7) {
      const hitCard = e.target && e.target.closest ? e.target.closest('.cover-card') : null;
      if (hitCard && hitCard.dataset.index != null) {
        const idx = Number(hitCard.dataset.index);
        if (!Number.isNaN(idx) && idx !== Math.round(pos)) {
          target = clamp(idx, 0, N - 1);
          vel = Math.sign(target - pos) * 1.6;
          return;
        }
      }
    }

    // Carry release velocity into damped harmonic spring with inertial projection
    const now = performance.now();
    const stale = now - lastPointerT > 95;
    vel = stale ? 0 : dragVelEma;

    let projected = pos + vel * 0.22;
    let snapped = Math.round(projected);

    // Ensure brisk short flicks reliably advance by at least 1 card
    if (Math.abs(vel) > 1.35 && snapped === Math.round(dragStartPos)) {
      snapped += Math.sign(vel);
    }
    target = clamp(snapped, 0, N - 1);
  }

  viewport.addEventListener('pointerdown', (e) => onPointerDown(e, 'carousel'));
  viewport.addEventListener('pointermove', onPointerMove);
  viewport.addEventListener('pointerup', onPointerUp);
  viewport.addEventListener('pointercancel', onPointerUp);

  vernierWrap.addEventListener('pointerdown', (e) => onPointerDown(e, 'vernier'));
  vernierWrap.addEventListener('pointermove', onPointerMove);
  vernierWrap.addEventListener('pointerup', onPointerUp);
  vernierWrap.addEventListener('pointercancel', onPointerUp);

  // Wheel / Trackpad support (horizontal & vertical)
  let wheelSnapTimer = null;
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    markInteracted();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const step = delta / (cardSize * 1.15);
    pos = applyRubberBand(pos + step);
    vel = clamp(step * 18, -10, 10);
    target = clamp(Math.round(pos + vel * 0.12), 0, N - 1);

    if (wheelSnapTimer) clearTimeout(wheelSnapTimer);
    wheelSnapTimer = setTimeout(() => {
      target = clamp(Math.round(pos), 0, N - 1);
    }, 90);
  }, { passive: false });

  // Keyboard Navigation
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      markInteracted();
      target = clamp(target + 1, 0, N - 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      markInteracted();
      target = clamp(target - 1, 0, N - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      markInteracted();
      target = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      markInteracted();
      target = N - 1;
    } else if (e.key >= '1' && e.key <= String(N)) {
      markInteracted();
      target = Number(e.key) - 1;
    }
  });

  // -------------------------------------------------------------------------
  // Vernier Ruler Renderer (High-DPI Canvas, zero DOM thrashing)
  // -------------------------------------------------------------------------

  function drawVernier(currentPos) {
    const w = vernierW;
    const h = vernierH;
    const ctx = vCtx;
    ctx.save();
    ctx.setTransform(vernierDpr, 0, 0, vernierDpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const tickPx = isMobile ? TICK_SPACING_MOBILE : TICK_SPACING_DESKTOP;
    const totalTicks = (N - 1) * TICKS_PER_CARD;
    const baseBottom = h - 6;

    // Subtle center amber underglow
    const glow = ctx.createRadialGradient(cx, baseBottom - 14, 2, cx, baseBottom - 14, 78);
    glow.addColorStop(0, 'rgba(255, 181, 71, 0.22)');
    glow.addColorStop(0.55, 'rgba(255, 181, 71, 0.06)');
    glow.addColorStop(1, 'rgba(255, 181, 71, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 84, 0, 168, h);

    // Draw ticks from 0 to totalTicks
    for (let t = 0; t <= totalTicks; t++) {
      const tickCardPos = t / TICKS_PER_CARD;
      const x = cx + (tickCardPos - currentPos) * TICKS_PER_CARD * tickPx;
      if (x < -12 || x > w + 12) continue;

      const dist = Math.abs(x - cx);
      const edgeFade = clamp(1 - Math.max(0, dist - w * 0.34) / (w * 0.16), 0, 1);
      if (edgeFade <= 0.01) continue;

      const isMajor = (t % TICKS_PER_CARD) === 0;
      const isMid = !isMajor && (t % (TICKS_PER_CARD / 2)) === 0;

      // Smooth cosine proximity boost near center pointer
      const focus = Math.exp(-(dist * dist) / (2 * 36 * 36));
      const amberMix = Math.exp(-(dist * dist) / (2 * 16 * 16));

      const baseLen = isMajor ? 17 : isMid ? 11 : 6.5;
      const len = baseLen + focus * (isMajor ? 9 : 6.5);

      // Color interpolation: muted cool grey -> warm bone -> Lumen amber at center
      const r = Math.round(lerp(lerp(96, 232, focus), 255, amberMix));
      const g = Math.round(lerp(lerp(100, 230, focus), 181, amberMix));
      const b = Math.round(lerp(lerp(110, 225, focus), 71, amberMix));
      const alpha = edgeFade * lerp(isMajor ? 0.62 : 0.34, 1.0, focus);

      ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, baseBottom);
      ctx.lineTo(x, baseBottom - len);
      ctx.stroke();

      // Major index numbers above tall ticks
      if (isMajor) {
        const num = String(Math.round(tickCardPos) + 1).padStart(2, '0');
        const txtAlpha = edgeFade * lerp(0.32, 0.96, focus);
        ctx.fillStyle = amberMix > 0.45
          ? 'rgba(255, 181, 71,' + txtAlpha.toFixed(3) + ')'
          : 'rgba(218, 216, 212,' + txtAlpha.toFixed(3) + ')';
        ctx.font = '500 9.5px "Inter Var", ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(num, x, 11);
      }
    }

    // Center hairline indicator & amber diamond pip (clean clearance below major index labels)
    ctx.strokeStyle = 'rgba(255, 181, 71, 0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom + 2);
    ctx.lineTo(cx, baseBottom - 28);
    ctx.stroke();

    ctx.fillStyle = '#FFB547';
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom - 35);
    ctx.lineTo(cx + 3.0, baseBottom - 31.8);
    ctx.lineTo(cx, baseBottom - 28.6);
    ctx.lineTo(cx - 3.0, baseBottom - 31.8);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Render Frame (Transforms, Multi-Plane Parallax, Ambient Bloom, Ruler)
  // -------------------------------------------------------------------------

  function renderFrame() {
    const lean = reducedMotion ? 0 : clamp(vel * 1.45, -7.5, 7.5);

    // 1. Update each card transform & internal parallax
    for (let i = 0; i < N; i++) {
      const d = i - pos;
      const absD = Math.abs(d);
      const ref = cardRefs[i];

      // Non-linear spatial rhythm: generous center clearance, tighter outer stack
      const spreadX = Math.tanh(d * 1.15) * (cardSize * 0.16) + d * (cardSize * (isMobile ? 0.78 : 0.76));
      const scale = 0.56 + 0.44 / (1 + 0.78 * d * d);
      const rotY = reducedMotion ? 0 : clamp(-d * 15 + lean, -28, 28);
      const tz = -absD * 78;
      const ty = Math.min(d * d * 4.5, 22);
      const focus = clamp(1 - absD * 0.9, 0, 1);

      const cardOpacity = clamp(1 - Math.max(0, absD - 2.0) * 0.45, 0, 1);
      ref.card.style.opacity = cardOpacity.toFixed(3);
      ref.card.style.zIndex = String(20 - Math.round(absD * 4));
      ref.card.style.transform =
        'translate3d(' + spreadX.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,' + tz.toFixed(1) + 'px) ' +
        'rotateY(' + rotY.toFixed(2) + 'deg) ' +
        'scale(' + scale.toFixed(4) + ')';

      // Multi-plane internal window parallax (art layer vs foreground foil)
      const artTx = reducedMotion ? 0 : clamp(d * -38, -46, 46);
      const artScale = 1.03 + (1 - focus) * 0.065;
      ref.artWrap.style.transform =
        'translate3d(' + artTx.toFixed(2) + 'px, 0px, 0px) scale(' + artScale.toFixed(4) + ')';

      const foilTx = reducedMotion ? 0 : clamp(d * -14, -18, 18);
      ref.foil.style.transform = 'translate3d(' + foilTx.toFixed(2) + 'px, 0px, 0px)';
      ref.foil.style.opacity = (0.35 + focus * 0.65).toFixed(3);

      // Specular sheen peaks at active center
      ref.sheen.style.opacity = (0.28 + focus * 0.72).toFixed(3);
      ref.rim.style.opacity = (0.35 + focus * 0.65).toFixed(3);

      // Depth dimming scrim
      const scrimOp = clamp(absD * 0.34, 0, 0.68);
      ref.scrim.style.opacity = scrimOp.toFixed(3);
    }

    // 2. Interpolate Ambient Color Bloom smoothly between adjacent covers
    if (bloomEl) {
      const clampedPos = clamp(pos, 0, N - 1);
      const i0 = Math.floor(clampedPos);
      const i1 = Math.min(N - 1, i0 + 1);
      const frac = clampedPos - i0;
      const c0 = COVERS[i0].bloom;
      const c1 = COVERS[i1].bloom;
      const r = Math.round(lerp(c0[0], c1[0], frac));
      const g = Math.round(lerp(c0[1], c1[1], frac));
      const b = Math.round(lerp(c0[2], c1[2], frac));
      document.documentElement.style.setProperty('--bloom-r', String(r));
      document.documentElement.style.setProperty('--bloom-g', String(g));
      document.documentElement.style.setProperty('--bloom-b', String(b));
    }

    // 3. Vernier ruler & tabular readout
    drawVernier(pos);
    if (readoutValEl) {
      const displayVal = clamp(pos + 1, 1, N);
      readoutValEl.textContent = displayVal.toFixed(2).padStart(5, '0');
    }

    // 4. Staggered metadata & audio ticks when crossing active index or minor notch
    const nearest = clamp(Math.round(pos), 0, N - 1);
    if (nearest !== activeIdx) {
      const dir = nearest > activeIdx ? 1 : -1;
      activeIdx = nearest;
      renderMeta(activeIdx, dir, false);
    }

    if (nearest !== lastMajorAudioIdx) {
      lastMajorAudioIdx = nearest;
      if (userInteracted) audio.tick(true, Math.max(Math.abs(vel), 1.0));
    } else {
      const minorStep = Math.round(pos * 5);
      if (minorStep !== lastMinorAudioStep) {
        lastMinorAudioStep = minorStep;
        if (userInteracted && (dragging || Math.abs(vel) > 0.35)) {
          audio.tick(false, Math.abs(vel));
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Main rAF Loop
  // -------------------------------------------------------------------------

  let lastFrameT = performance.now();
  let rafId = 0;

  function step(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameT) / 1000));
    lastFrameT = now;

    if (demoActive && !dragging) {
      demoTimer += dt;
      const curStep = DEMO_SCRIPT[demoStepIdx];
      if (demoTimer >= curStep.wait) {
        demoTimer = 0;
        target = curStep.target;
        demoStepIdx = (demoStepIdx + 1) % DEMO_SCRIPT.length;
      }
    }

    if (!dragging) {
      // Damped harmonic spring ODE
      const damp = reducedMotion ? REDUCED_DAMPING : SPRING_DAMPING;
      const force = -SPRING_STIFFNESS * (pos - target) - damp * vel;
      const acc = force / SPRING_MASS;
      vel += acc * dt;
      pos += vel * dt;

      // Settle cleanly when imperceptibly close
      if (Math.abs(pos - target) < 0.0004 && Math.abs(vel) < 0.002) {
        pos = target;
        vel = 0;
      }
    }

    renderFrame();
    rafId = requestAnimationFrame(step);
  }

  renderFrame();
  rafId = requestAnimationFrame(step);

  return {
    goTo(idx) {
      demoActive = false;
      target = clamp(Math.round(idx), 0, N - 1);
    },
    setPos(p, v = 0) {
      demoActive = false;
      dragging = false;
      pos = clamp(Number(p), 0, N - 1);
      target = pos;
      vel = Number(v) || 0;
      renderFrame();
    },
    getState() {
      return { pos, vel, target, activeIdx, demoActive };
    },
    destroy() {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measureLayout);
    }
  };
}
