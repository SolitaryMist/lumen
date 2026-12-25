// 024 Reel — Parallax Depth Cover Carousel + Linked Vernier Scale
// Physics & visual constants centralized at top.

export const SPRING_STIFFNESS = 280;
export const SPRING_DAMPING = 30;
export const SPRING_MASS = 1;
const REDUCED_DAMPING = 44;

const TICKS_PER_CARD = 10;
const TICK_SPACING_DESKTOP = 12;
const TICK_SPACING_MOBILE = 10;
const PARALLAX_ART_MAX = 18;
const PARALLAX_FOIL_MAX = 8;
const READOUT_SETTLE_MS = 180;
const AUDIO_MIN_INTERVAL_MS = 28;
const AUDIO_MASTER_GAIN = 0.082; // Compressor + gain guarantees peak < -20 dBFS
export const REC_DURATION = 7.5;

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
    id: 'garnet',
    num: '06',
    title: 'Velvet Refraction',
    artist: 'Clara Vance',
    catalog: 'MRN-18',
    year: '2026',
    duration: '04:05',
    bloom: [214, 74, 90],
    accent: '#E35B6B',
    draw: drawGarnet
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

function smootherstep(x) {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Smooth inertial ease with subtle <= 4px spring overshoot (~0.015 card)
function springFlickEase(p) {
  const t = clamp(p, 0, 1);
  return smootherstep(t) + Math.sin(t * Math.PI * 2.15) * Math.pow(1 - t, 2.4) * Math.pow(t, 1.3) * 0.14;
}

// Deterministic 7.50s seamless loop trajectory (Frame 0 === Frame 225)
// Starts on Cover 03 (pos=2.0), flicks +2 to Cover 05, micro-scrubs vernier, flicks back to Cover 03.
function recPosAt(u) {
  if (u < 0.12) return 2.0;
  if (u < 1.72) return 2.0 + 2.0 * springFlickEase((u - 0.12) / 1.60);
  if (u < 2.22) return 4.0;
  if (u < 2.92) return lerp(4.0, 4.62, smootherstep((u - 2.22) / 0.70));
  if (u < 3.72) return lerp(4.62, 3.58, smootherstep((u - 2.92) / 0.80));
  if (u < 4.32) return lerp(3.58, 4.0, smootherstep((u - 3.72) / 0.60));
  if (u < 4.77) return 4.0;
  if (u < 7.02) return 4.0 - 2.0 * springFlickEase((u - 4.77) / 2.25);
  return 2.0;
}

export function recTrajectory(t) {
  const u = ((t % REC_DURATION) + REC_DURATION) % REC_DURATION;
  const pos = recPosAt(u);
  const eps = 0.008;
  const uPrev = ((u - eps) + REC_DURATION) % REC_DURATION;
  const uNext = (u + eps) % REC_DURATION;
  const vel = (recPosAt(uNext) - recPosAt(uPrev)) / (2 * eps);
  const isScrub = u >= 2.22 && u < 4.32;
  const inMotion =
    (u >= 0.12 && u < 1.72) ||
    isScrub ||
    (u >= 4.77 && u < 7.02);
  const inSettleTail =
    (u >= 1.72 && u < 1.72 + READOUT_SETTLE_MS / 1000) ||
    (u >= 4.32 && u < 4.32 + READOUT_SETTLE_MS / 1000) ||
    (u >= 7.02 && u < 7.02 + READOUT_SETTLE_MS / 1000);
  const showDecimal = inMotion || inSettleTail;
  return { pos, vel: Math.abs(vel) < 0.001 ? 0 : vel, dragging: isScrub, showDecimal };
}

// ---------------------------------------------------------------------------
// Static Anti-Banding Grain & Blue-Noise-Like Dither Pattern
// ---------------------------------------------------------------------------

function createStaticGrainDataUrl() {
  if (typeof document === 'undefined') return '';
  const size = 192;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  const img = octx.createImageData(size, size);
  const d = img.data;
  // Deterministic high-frequency interleaved gradient noise (blue-noise-like +/-1 dither)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const f1 = n1 - Math.floor(n1);
      const n2 = Math.sin((x + 17) * 39.3468 + (y + 31) * 11.135) * 24634.6345;
      const f2 = n2 - Math.floor(n2);
      // Triangular PDF centered at 128 for band-free 8-bit quantization
      const v = Math.round(clamp(128 + (f1 - f2) * 127, 0, 255));
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return off.toDataURL('image/png');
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

  // Soft horizontal shadow-light transition across clay flutes (no hard mid-seam)
  const softLight = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.64);
  softLight.addColorStop(0, 'rgba(255, 210, 176, 0)');
  softLight.addColorStop(0.5, 'rgba(255, 216, 186, 0.085)');
  softLight.addColorStop(1, 'rgba(18, 11, 9, 0)');
  ctx.fillStyle = softLight;
  ctx.fillRect(0, h * 0.36, w, h * 0.28);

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

function drawGarnet(ctx, w, h) {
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
// Subtle Haptic-Style Web Audio (Peak strictly < -20 dBFS via compressor)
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
    isEnabled: () => enabled,
    destroy() {
      if (ctx) {
        const c = ctx;
        ctx = null;
        c.close().catch(() => {});
      }
    }
  };
}

// ---------------------------------------------------------------------------
// Self-contained style injection for embedded React / Vue mounts
// ---------------------------------------------------------------------------

function ensureEmbeddedStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('reel-core-styles') || document.getElementById('reel-embedded-styles')) return;
  const style = document.createElement('style');
  style.id = 'reel-embedded-styles';
  style.textContent = `
    .reel-embed-root { position: relative; width: 100%; height: 100%; min-height: 480px; background: #0A0B0D; color: #F2F0EC; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: "Inter Var", ui-sans-serif, system-ui, -apple-system, sans-serif; user-select: none; -webkit-user-select: none; --bg: #0A0B0D; --ink: #F2F0EC; --ink-muted: #8B8F98; --ink-dim: #525660; --amber: #FFB547; --card-size: clamp(208px, min(40vh, 66vw), 340px); --radius: 22px; --bloom-r: 224; --bloom-g: 114; --bloom-b: 74; }
    .reel-embed-root .ambient-layer { position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
    .reel-embed-root .ambient-bloom { position: absolute; left: 50%; top: 44%; width: min(920px, 130%); height: min(760px, 95%); transform: translate(-50%, -50%); background: radial-gradient(ellipse 56% 52% at 50% 48%, rgba(var(--bloom-r), var(--bloom-g), var(--bloom-b), 0.22) 0%, rgba(var(--bloom-r), var(--bloom-g), var(--bloom-b), 0.08) 60%, rgba(var(--bloom-r), var(--bloom-g), var(--bloom-b), 0) 100%); }
    .reel-embed-root .ambient-vignette { position: absolute; inset: 0; background: radial-gradient(ellipse 82% 76% at 50% 48%, rgba(10, 11, 13, 0) 35%, rgba(6, 7, 9, 0.58) 100%); }
    .reel-embed-root .ambient-grain { position: absolute; inset: 0; opacity: 0.03; background-repeat: repeat; background-size: 192px 192px; }
    .reel-embed-root .stage-shell { position: relative; z-index: 1; width: 100%; display: flex; flex-direction: column; align-items: center; gap: clamp(16px, 3vh, 30px); }
    .reel-embed-root .carousel-viewport { position: relative; width: 100%; height: calc(var(--card-size) + 28px); display: flex; align-items: center; justify-content: center; perspective: 1200px; touch-action: none; outline: none; }
    .reel-embed-root .carousel-track { position: relative; width: var(--card-size); height: var(--card-size); transform-style: preserve-3d; }
    .reel-embed-root .cover-card { position: absolute; inset: 0; border-radius: var(--radius); transform-origin: center center; will-change: transform, opacity; backface-visibility: hidden; }
    .reel-embed-root .cover-frame { position: relative; width: 100%; height: 100%; border-radius: var(--radius); overflow: hidden; background: #14161A; box-shadow: 0 30px 68px rgba(0,0,0,0.68), 0 10px 24px rgba(0,0,0,0.44); isolation: isolate; }
    .reel-embed-root .cover-art-wrap { position: absolute; inset: -12%; width: 124%; height: 124%; will-change: transform; }
    .reel-embed-root .cover-art-canvas { width: 100%; height: 100%; display: block; }
    .reel-embed-root .cover-foil { position: absolute; inset: 0; padding: 16px 18px; display: flex; flex-direction: column; justify-content: space-between; pointer-events: none; }
    .reel-embed-root .foil-top, .reel-embed-root .foil-bottom { display: flex; align-items: center; justify-content: space-between; font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: rgba(255,255,255,0.68); font-variant-numeric: tabular-nums; }
    .reel-embed-root .foil-badge { padding: 3px 7px; border-radius: 999px; background: rgba(10,11,13,0.34); border: 1px solid rgba(255,255,255,0.14); }
    .reel-embed-root .cover-sheen, .reel-embed-root .cover-rim, .reel-embed-root .cover-scrim { position: absolute; inset: 0; border-radius: var(--radius); pointer-events: none; }
    .reel-embed-root .cover-sheen { background: linear-gradient(132deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 26%, rgba(255,255,255,0) 56%, rgba(0,0,0,0.18) 100%); }
    .reel-embed-root .cover-rim { box-shadow: inset 0 1px 0 rgba(255,255,255,0.24), inset 0 0 0 1px rgba(255,255,255,0.08); }
    .reel-embed-root .cover-scrim { background: #08090B; }
    .reel-embed-root .vernier-wrap { position: relative; width: min(560px, 88%); display: flex; flex-direction: column; align-items: center; gap: 4px; touch-action: none; }
    .reel-embed-root .vernier-canvas { width: 100%; height: 62px; display: block; }
    .reel-embed-root .vernier-readout { display: flex; align-items: center; gap: 8px; font-size: 11px; letter-spacing: 0.14em; font-variant-numeric: tabular-nums; color: #525660; }
    .reel-embed-root .vernier-readout .val { color: #FFB547; font-weight: 560; }
    .reel-embed-root .meta-panel { position: relative; width: min(460px, 86%); min-height: 60px; text-align: center; pointer-events: none; }
    .reel-embed-root .meta-slot { position: relative; width: 100%; height: 32px; overflow: hidden; }
    .reel-embed-root .meta-sub-slot { position: relative; width: 100%; height: 22px; margin-top: 3px; overflow: hidden; }
    .reel-embed-root .meta-title { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; margin: 0; font-size: 22px; font-weight: 560; letter-spacing: -0.025em; color: #F2F0EC; transition: transform 0.22s cubic-bezier(0.22,1,0.36,1), opacity 0.22s ease; }
    .reel-embed-root .meta-sub { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0; font-size: 13px; color: #8B8F98; transition: transform 0.22s cubic-bezier(0.22,1,0.36,1) 0.04s, opacity 0.22s ease 0.04s; }
    .reel-embed-root .meta-enter-next { transform: translateY(10px); opacity: 0; }
    .reel-embed-root .meta-enter-prev { transform: translateY(-10px); opacity: 0; }
    .reel-embed-root .meta-active { transform: translateY(0); opacity: 1; }
    .reel-embed-root .meta-exit-next { transform: translateY(-10px); opacity: 0; }
    .reel-embed-root .meta-exit-prev { transform: translateY(10px); opacity: 0; }
  `;
  document.head.appendChild(style);
}

// ---------------------------------------------------------------------------
// Mount 024 Reel
// ---------------------------------------------------------------------------

export function mountReel(root, opts = {}) {
  const { og = false, rec = false, card = false, demo = false, soundEl = null, bloomEl = null, grainEl = null } = opts;
  ensureEmbeddedStyles();

  const mq = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let reducedMotion = mq ? mq.matches : false;
  const onMotionChange = (e) => { reducedMotion = e.matches; };
  if (mq && mq.addEventListener) mq.addEventListener('change', onMotionChange);

  const audio = createTickAudio();
  const isEmbedded = !bloomEl;
  let localAmbient = null;
  let activeBloomEl = bloomEl;
  let activeGrainEl = grainEl;

  if (isEmbedded) {
    root.classList.add('reel-embed-root');
    localAmbient = document.createElement('div');
    localAmbient.className = 'ambient-layer';
    localAmbient.setAttribute('aria-hidden', 'true');
    const bDiv = document.createElement('div');
    bDiv.className = 'ambient-bloom';
    const vDiv = document.createElement('div');
    vDiv.className = 'ambient-vignette';
    const gDiv = document.createElement('div');
    gDiv.className = 'ambient-grain';
    localAmbient.appendChild(bDiv);
    localAmbient.appendChild(vDiv);
    localAmbient.appendChild(gDiv);
    root.appendChild(localAmbient);
    activeBloomEl = bDiv;
    activeGrainEl = gDiv;
  }

  // Apply static 3% blue-noise-like dither once (zero frame-to-frame flicker)
  if (activeGrainEl) {
    const grainUrl = createStaticGrainDataUrl();
    if (grainUrl) {
      activeGrainEl.style.backgroundImage = 'url(' + grainUrl + ')';
    }
  }

  const onSoundClick = () => {
    const next = !audio.isEnabled();
    audio.setEnabled(next);
    if (soundEl) {
      soundEl.setAttribute('aria-pressed', String(next));
      soundEl.innerHTML = 'Sound <b>' + (next ? 'On' : 'Off') + '</b>';
    }
    if (next) {
      audio.unlock();
      audio.tick(true, 1.2);
    }
  };
  if (soundEl) {
    soundEl.addEventListener('click', onSoundClick);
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

  const cardRefs = COVERS.map((item, idx) => {
    const el = document.createElement('div');
    el.className = 'cover-card';
    el.dataset.index = String(idx);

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
    el.appendChild(frame);
    track.appendChild(el);

    return { card: el, artWrap, foil, sheen, rim, scrim };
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
  readout.innerHTML = '<span class="val" id="vernier-val">03</span><span>/</span><span>07</span>';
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

  let hint = null;
  if (!isEmbedded) {
    hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Drag, scroll, or press ← →';
    if (demo || og || rec || card) hint.classList.add('hidden');
    document.body.appendChild(hint);
  }

  // Cached layout metrics (never read layout inside rAF)
  let cardSize = 320;
  let vernierW = 560;
  let vernierH = 62;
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
  // Physics & Loop State
  // -------------------------------------------------------------------------
  const N = COVERS.length;
  let pos = 2; // Start centered on Cover 03 (Fluted Clay)
  let vel = 0;
  let target = pos;
  let dragging = false;
  let dragSource = 'carousel';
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

  // Readout decimal vs integer settle state
  let showDecimal = false;
  let settledSinceMs = null;

  // Deterministic ?rec / ?demo state
  let recLive = rec;
  let recManualSeek = false;
  let recElapsed = 0;
  let demoActive = demo && !rec && !reducedMotion;
  let demoElapsed = 0;

  // Staggered Metadata Rendering
  let currentTitleEl = null;
  let currentSubEl = null;
  const pendingMetaTimers = new Set();

  function renderMeta(index, direction = 1, instant = false) {
    const item = COVERS[clamp(index, 0, N - 1)];
    const enterCls = direction >= 0 ? 'meta-enter-next' : 'meta-enter-prev';
    const exitCls = direction >= 0 ? 'meta-exit-next' : 'meta-exit-prev';

    if (instant) {
      titleSlot.innerHTML = '';
      subSlot.innerHTML = '';
    }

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

    const prevTitle = instant ? null : currentTitleEl;
    const prevSub = instant ? null : currentSubEl;
    currentTitleEl = nextTitle;
    currentSubEl = nextSub;

    if (!instant) {
      requestAnimationFrame(() => {
        if (prevTitle) {
          prevTitle.classList.remove('meta-active');
          prevTitle.classList.add(exitCls);
          const tid = setTimeout(() => {
            pendingMetaTimers.delete(tid);
            if (prevTitle.parentNode) prevTitle.remove();
          }, 300);
          pendingMetaTimers.add(tid);
        }
        if (prevSub) {
          prevSub.classList.remove('meta-active');
          prevSub.classList.add(exitCls);
          const sid = setTimeout(() => {
            pendingMetaTimers.delete(sid);
            if (prevSub.parentNode) prevSub.remove();
          }, 340);
          pendingMetaTimers.add(sid);
        }
        nextTitle.classList.remove(enterCls);
        nextTitle.classList.add('meta-active');
        nextSub.classList.remove(enterCls);
        nextSub.classList.add('meta-active');
      });
    }
  }

  renderMeta(activeIdx, 1, true);

  function markInteracted() {
    if (demoActive) demoActive = false;
    if (recLive) { recLive = false; recManualSeek = false; }
    if (!userInteracted) {
      userInteracted = true;
      if (hint) hint.classList.add('hidden');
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
  // Pointer, Wheel & Keyboard Interaction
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

    const now = performance.now();
    const stale = now - lastPointerT > 95;
    vel = stale ? 0 : dragVelEma;

    const projected = pos + vel * 0.22;
    let snapped = Math.round(projected);

    if (Math.abs(vel) > 1.35 && snapped === Math.round(dragStartPos)) {
      snapped += Math.sign(vel);
    }
    target = clamp(snapped, 0, N - 1);
  }

  const onViewportDown = (e) => onPointerDown(e, 'carousel');
  const onVernierDown = (e) => onPointerDown(e, 'vernier');

  viewport.addEventListener('pointerdown', onViewportDown);
  viewport.addEventListener('pointermove', onPointerMove);
  viewport.addEventListener('pointerup', onPointerUp);
  viewport.addEventListener('pointercancel', onPointerUp);

  vernierWrap.addEventListener('pointerdown', onVernierDown);
  vernierWrap.addEventListener('pointermove', onPointerMove);
  vernierWrap.addEventListener('pointerup', onPointerUp);
  vernierWrap.addEventListener('pointercancel', onPointerUp);

  let wheelSnapTimer = null;
  const onWheel = (e) => {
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
  };
  viewport.addEventListener('wheel', onWheel, { passive: false });

  const onKeyDown = (e) => {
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
  };
  window.addEventListener('keydown', onKeyDown);

  // -------------------------------------------------------------------------
  // Vernier Ruler Renderer (Pixel-aligned >= 2px lines, single amber accent)
  // -------------------------------------------------------------------------

  function snapPx(val) {
    return Math.round(val * vernierDpr) / vernierDpr;
  }

  function drawVernier(currentPos) {
    const w = vernierW;
    const h = vernierH;
    const ctx = vCtx;
    ctx.save();
    ctx.setTransform(vernierDpr, 0, 0, vernierDpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = snapPx(w * 0.5);
    const tickPx = isMobile ? TICK_SPACING_MOBILE : TICK_SPACING_DESKTOP;
    const totalTicks = (N - 1) * TICKS_PER_CARD;
    const baseBottom = snapPx(h - 6);

    // Subtle center amber underglow
    const glow = ctx.createRadialGradient(cx, baseBottom - 14, 2, cx, baseBottom - 14, 76);
    glow.addColorStop(0, 'rgba(255, 181, 71, 0.20)');
    glow.addColorStop(0.6, 'rgba(255, 181, 71, 0.06)');
    glow.addColorStop(1, 'rgba(255, 181, 71, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 82, 0, 164, h);

    for (let t = 0; t <= totalTicks; t++) {
      const tickCardPos = t / TICKS_PER_CARD;
      const rawX = cx + (tickCardPos - currentPos) * TICKS_PER_CARD * tickPx;
      if (rawX < -12 || rawX > w + 12) continue;

      const x = snapPx(rawX);
      const dist = Math.abs(x - cx);
      const edgeFade = clamp(1 - Math.max(0, dist - w * 0.34) / (w * 0.16), 0, 1);
      if (edgeFade <= 0.01) continue;

      const isMajor = (t % TICKS_PER_CARD) === 0;
      const isMid = !isMajor && (t % (TICKS_PER_CARD / 2)) === 0;

      const focus = Math.exp(-(dist * dist) / (2 * 36 * 36));
      const amberMix = Math.exp(-(dist * dist) / (2 * 12 * 12));

      const baseLen = isMajor ? 16 : isMid ? 11 : 7;
      const len = Math.round(baseLen + focus * (isMajor ? 9 : 6));

      const r = Math.round(lerp(lerp(96, 232, focus), 255, amberMix));
      const g = Math.round(lerp(lerp(100, 230, focus), 181, amberMix));
      const b = Math.round(lerp(lerp(110, 225, focus), 71, amberMix));
      const alpha = edgeFade * lerp(isMajor ? 0.62 : 0.34, 1.0, focus);

      ctx.strokeStyle = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, baseBottom);
      ctx.lineTo(x, baseBottom - len);
      ctx.stroke();

      if (isMajor) {
        const num = String(Math.round(tickCardPos) + 1).padStart(2, '0');
        const txtAlpha = edgeFade * lerp(0.32, 0.96, focus);
        ctx.fillStyle = amberMix > 0.48
          ? 'rgba(255, 181, 71,' + txtAlpha.toFixed(3) + ')'
          : 'rgba(218, 216, 212,' + txtAlpha.toFixed(3) + ')';
        ctx.font = '500 10px "Inter Var", ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(num, x, 11);
      }
    }

    // Center focal indicator (>= 2px crisp line) & amber diamond pointer
    ctx.strokeStyle = 'rgba(255, 181, 71, 0.96)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom + 2);
    ctx.lineTo(cx, baseBottom - 28);
    ctx.stroke();

    ctx.fillStyle = '#FFB547';
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom - 35);
    ctx.lineTo(cx + 3.2, baseBottom - 31.6);
    ctx.lineTo(cx, baseBottom - 28.2);
    ctx.lineTo(cx - 3.2, baseBottom - 31.6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // Render Frame (Transforms, +/-18px Dual-Layer Parallax, Bloom, Readout)
  // -------------------------------------------------------------------------

  function renderFrame(nowMs, forcedShowDecimal = null, instantMeta = false) {
    const lean = reducedMotion ? 0 : clamp(vel * 1.4, -7.5, 7.5);

    for (let i = 0; i < N; i++) {
      const d = i - pos;
      const absD = Math.abs(d);
      const ref = cardRefs[i];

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

      // Dual-layer internal window parallax (+/-18px art, +/-8px foil, 0 at rest)
      const artTx = reducedMotion ? 0 : clamp(d * -PARALLAX_ART_MAX, -PARALLAX_ART_MAX, PARALLAX_ART_MAX);
      const artScale = reducedMotion ? 1 : (1.02 + (1 - focus) * 0.045);
      ref.artWrap.style.transform =
        'translate3d(' + artTx.toFixed(2) + 'px, 0px, 0px) scale(' + artScale.toFixed(4) + ')';

      const foilTx = reducedMotion ? 0 : clamp(d * -PARALLAX_FOIL_MAX, -PARALLAX_FOIL_MAX, PARALLAX_FOIL_MAX);
      ref.foil.style.transform = 'translate3d(' + foilTx.toFixed(2) + 'px, 0px, 0px)';
      ref.foil.style.opacity = (0.35 + focus * 0.65).toFixed(3);

      ref.sheen.style.opacity = (0.28 + focus * 0.72).toFixed(3);
      ref.rim.style.opacity = (0.35 + focus * 0.65).toFixed(3);

      const scrimOp = clamp(absD * 0.34, 0, 0.68);
      ref.scrim.style.opacity = scrimOp.toFixed(3);
    }

    // Smooth ambient color bloom interpolation
    if (activeBloomEl) {
      const clampedPos = clamp(pos, 0, N - 1);
      const i0 = Math.floor(clampedPos);
      const i1 = Math.min(N - 1, i0 + 1);
      const frac = clampedPos - i0;
      const c0 = COVERS[i0].bloom;
      const c1 = COVERS[i1].bloom;
      const r = Math.round(lerp(c0[0], c1[0], frac));
      const g = Math.round(lerp(c0[1], c1[1], frac));
      const b = Math.round(lerp(c0[2], c1[2], frac));
      const cssTarget = isEmbedded ? root : document.documentElement;
      cssTarget.style.setProperty('--bloom-r', String(r));
      cssTarget.style.setProperty('--bloom-g', String(g));
      cssTarget.style.setProperty('--bloom-b', String(b));
    }

    // Vernier ruler & smart integer/decimal readout
    drawVernier(pos);

    if (forcedShowDecimal !== null) {
      showDecimal = forcedShowDecimal;
    } else {
      const moving = dragging || Math.abs(vel) > 0.04 || Math.abs(pos - target) > 0.015;
      if (moving) {
        showDecimal = true;
        settledSinceMs = null;
      } else {
        if (settledSinceMs === null) settledSinceMs = nowMs;
        if (nowMs - settledSinceMs >= READOUT_SETTLE_MS) {
          showDecimal = false;
        }
      }
    }

    if (readoutValEl) {
      const displayVal = clamp(pos + 1, 1, N);
      readoutValEl.textContent = showDecimal
        ? displayVal.toFixed(2).padStart(5, '0')
        : String(Math.round(displayVal)).padStart(2, '0');
    }

    // Staggered metadata & audio ticks
    const nearest = clamp(Math.round(pos), 0, N - 1);
    if (nearest !== activeIdx) {
      const dir = nearest > activeIdx ? 1 : -1;
      activeIdx = nearest;
      renderMeta(activeIdx, dir, instantMeta);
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

    if (recLive && !recManualSeek) {
      recElapsed = (recElapsed + dt) % REC_DURATION;
      const st = recTrajectory(recElapsed);
      pos = st.pos;
      vel = st.vel;
      target = Math.round(pos);
      renderFrame(now, st.showDecimal, false);
    } else if (demoActive && !dragging) {
      demoElapsed = (demoElapsed + dt) % REC_DURATION;
      const st = recTrajectory(demoElapsed);
      pos = st.pos;
      vel = st.vel;
      target = Math.round(pos);
      renderFrame(now, st.showDecimal, false);
    } else if (!recManualSeek) {
      if (!dragging) {
        const damp = reducedMotion ? REDUCED_DAMPING : SPRING_DAMPING;
        const force = -SPRING_STIFFNESS * (pos - target) - damp * vel;
        const acc = force / SPRING_MASS;
        vel += acc * dt;
        pos += vel * dt;

        if (Math.abs(pos - target) < 0.0004 && Math.abs(vel) < 0.002) {
          pos = target;
          vel = 0;
        }
      }
      renderFrame(now, null, false);
    }

    rafId = requestAnimationFrame(step);
  }

  renderFrame(performance.now(), false, true);
  rafId = requestAnimationFrame(step);

  return {
    ready: Promise.resolve(),
    goTo(idx) {
      demoActive = false;
      recLive = false;
      recManualSeek = false;
      target = clamp(Math.round(idx), 0, N - 1);
    },
    setPos(p, v = 0, forceDecimal = null) {
      demoActive = false;
      recLive = false;
      recManualSeek = false;
      dragging = false;
      pos = clamp(Number(p), 0, N - 1);
      target = pos;
      vel = Number(v) || 0;
      settledSinceMs = forceDecimal === false ? performance.now() - READOUT_SETTLE_MS - 10 : null;
      renderFrame(performance.now(), forceDecimal, true);
    },
    seekRec(tSec) {
      recLive = true;
      recManualSeek = true;
      demoActive = false;
      dragging = false;
      recElapsed = ((Number(tSec) % REC_DURATION) + REC_DURATION) % REC_DURATION;
      const st = recTrajectory(recElapsed);
      pos = st.pos;
      vel = st.vel;
      target = Math.round(pos);
      renderFrame(performance.now(), st.showDecimal, true);
      return { t: recElapsed, ...st, activeIdx };
    },
    getRecDuration() {
      return REC_DURATION;
    },
    getState() {
      return { pos, vel, target, activeIdx, showDecimal, demoActive, recLive };
    },
    destroy() {
      cancelAnimationFrame(rafId);
      if (wheelSnapTimer) clearTimeout(wheelSnapTimer);
      for (const tid of pendingMetaTimers) clearTimeout(tid);
      pendingMetaTimers.clear();
      window.removeEventListener('resize', measureLayout);
      window.removeEventListener('keydown', onKeyDown);
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMotionChange);
      if (soundEl) soundEl.removeEventListener('click', onSoundClick);
      viewport.removeEventListener('pointerdown', onViewportDown);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerup', onPointerUp);
      viewport.removeEventListener('pointercancel', onPointerUp);
      viewport.removeEventListener('wheel', onWheel);
      vernierWrap.removeEventListener('pointerdown', onVernierDown);
      vernierWrap.removeEventListener('pointermove', onPointerMove);
      vernierWrap.removeEventListener('pointerup', onPointerUp);
      vernierWrap.removeEventListener('pointercancel', onPointerUp);
      audio.destroy();
      if (shell.parentNode) shell.remove();
      if (localAmbient && localAmbient.parentNode) localAmbient.remove();
      if (hint && hint.parentNode) hint.remove();
      if (isEmbedded) root.classList.remove('reel-embed-root');
    }
  };
}
