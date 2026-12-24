// Lumen 024 · Enamel — Kiln-fired glass enamel inlaid in metal with backlit detent.
// Cloisonne titanium-nickel bezel, concave meniscus vitreous glaze, two-stage physical travel,
// 65% tactile detent latch, warm amber subsurface glow beneath cool studio reflections.

// ---------- constants (024 design spec) ----------
export const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  bezel: { cx: 360, cy: 196, s: 184, r: 44 },
  readoutY: 334,
};
export const PORT = {
  bw: 360, bh: 480, br: 24, edge: 24,
  bezel: { cx: 180, cy: 214, s: 196, r: 46 },
  readoutY: 360,
};
export const TRAVEL = {
  max: 4.5,
  latchRatio: 0.65,
  latchU: 4.5 * 0.65,
  onRest: 1.6,
  offRest: 0.0,
  mmMax: 2.4,
  pressRate: 34.0, // reaches 65% detent in ~95 ms for tactile 2-stage travel
};
export const SPRING = { wn: 42, zeta: 0.62 };
export const BLOOM = { onDur: 0.18, offDur: 0.26 };
export const TILT_MAX_RAD = 22 * Math.PI / 180;
export const DPR_MAX = 2.0;
export const LOOP = 7.5;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mod = (a, b) => ((a % b) + b) % b;
const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };

// Unconditionally stable exact analytical damped harmonic oscillator step (wn=42, zeta=0.62)
function stepSpring(x, v, target, dt) {
  const dx = x - target;
  const wn = SPRING.wn, z = SPRING.zeta;
  const wd = wn * Math.sqrt(1 - z * z);
  const env = Math.exp(-z * wn * dt);
  const cos = Math.cos(wd * dt);
  const sin = Math.sin(wd * dt);
  const A = dx;
  const B = (v + z * wn * dx) / wd;
  const nx = target + env * (A * cos + B * sin);
  const nv = env * ((-z * wn * A + wd * B) * cos + (-z * wn * B - wd * A) * sin);
  return [nx, nv];
}


// cubic-bezier(0.22, 1, 0.36, 1) for 180 ms amber subsurface bloom
function cubicBloom(t) {
  const x = clamp(t, 0, 1);
  // Newton solve for Bx(s) = x with P1=(0.22, 1), P2=(0.36, 1)
  let s = x;
  for (let i = 0; i < 5; i++) {
    const u = 1 - s;
    const bx = 3 * u * u * s * 0.22 + 3 * u * s * s * 0.36 + s * s * s;
    const dbx = 3 * u * u * 0.22 + 6 * u * s * (0.36 - 0.22) + 3 * s * s * (1 - 0.36);
    if (Math.abs(dbx) < 1e-5) break;
    s = clamp(s - (bx - x) / dbx, 0, 1);
  }
  const u = 1 - s;
  return 3 * u * u * s * 1.0 + 3 * u * s * s * 1.0 + s * s * s;
}

function xorshift(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return (x / 4294967296) * 2 - 1;
  };
}

// ---------- WebGL2 Shaders ----------
const VS2 = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FS2 = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uSpan;      // canvas span in body units (e.g. 276u)
uniform float uHalf;      // bezel half-size (92u land / 98u port)
uniform float uRad;       // bezel corner radius (44u land / 46u port)
uniform float uPx;        // 1 device pixel in body units
uniform vec2 uTilt;       // normalized light tilt [-1, 1]
uniform float uTravel;    // cap travel [0, 4.5] in body units
uniform float uGlow;      // master amber subsurface intensity [0, 1]
uniform float uBloom;     // radial bloom expansion [0, 1]
uniform float uPrewarm;   // Stage 1 pre-warm glow [0, 1]

const float PI = 3.14159265359;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - (b - vec2(r));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

// Open concentric horological ring (open at 12 o'clock)
float sdOpenRing(vec2 p, float rad, float halfGap) {
  float a = atan(p.x, -p.y); // 0 at 12 o'clock (y negative)
  if (abs(a) < halfGap) {
    vec2 tip = vec2(sin(halfGap) * sign(p.x == 0.0 ? 1.0 : p.x), -cos(halfGap)) * rad;
    return length(p - tip);
  }
  return abs(length(p) - rad);
}

// Inlaid minimalist geometric cloisonne emblem (centerline distance)
float sdEmblemCenter(vec2 p) {
  float dRing = sdOpenRing(p, 29.0, 0.44);
  float dBar = sdSegment(p, vec2(0.0, -37.5), vec2(0.0, -4.5));
  return min(dRing, dBar);
}

// Value noise & subtle fbm for kiln-fired glass micro-depth
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.02 + vec2(13.1, 7.7);
    amp *= 0.5;
  }
  return v;
}

// GGX isotropic / anisotropic microfacet helper
float ggxD(float ndh, float alpha) {
  float a2 = alpha * alpha;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

// Concave meniscus + gentle dome enamel heightfield
float enamelHeight(vec2 q, float bCap, float rCap) {
  float dCap = sdRoundBox(q, vec2(bCap), rCap);
  float dOuterWall = max(-(dCap + 3.5), 0.0);
  float dEmbWall = max(sdEmblemCenter(q) - 1.35, 0.0);
  float dWall = min(dOuterWall, dEmbWall);

  // Pillowed grand-feu watch-crystal dome so studio light ribbon bends gracefully across cap
  float dome = -0.00145 * dot(q, q);
  // Real kiln-fired concave meniscus climbing gently up against every metal cloisonne wire
  float meniscus = 1.32 * exp(-dWall / 4.8);
  // Subtle organic hand-fired vitreous undulation
  float kiln = 0.09 * sin(q.x * 0.041 + q.y * 0.019) * cos(q.y * 0.037 - q.x * 0.024);
  return dome + meniscus + kiln;
}

// Studio overhead softbox reflection evaluated along reflected direction R
vec3 sampleStudio(vec3 R, vec2 tiltRad, float sharpness) {
  // Tilt the virtual studio softbox light dome by +-22 deg
  float cx = cos(tiltRad.x), sx = sin(tiltRad.x);
  float cy = cos(tiltRad.y), sy = sin(tiltRad.y);
  vec3 dir = R;
  dir = vec3(dir.x * cx - dir.z * sx, dir.y, dir.x * sx + dir.z * cx);
  dir = vec3(dir.x, dir.y * cy - dir.z * sy, dir.y * sy + dir.z * cy);

  // Project onto overhead studio light ceiling (z > 0)
  vec2 sky = dir.xy / max(dir.z + 0.12, 0.15);

  // Rotate studio softbox strip by -26 deg for watchmaking editorial gleam
  float ca = cos(-0.45), sa = sin(-0.45);
  vec2 s1 = mat2(ca, -sa, sa, ca) * (sky - vec2(-0.04, -0.10));

  // Primary overhead studio diffuser ribbon (razor-sharp cool-white light strip)
  float stripX = 1.0 - smoothstep(0.045, 0.045 + 0.095 / sharpness, abs(s1.x));
  float stripY = 1.0 - smoothstep(0.55, 0.95, abs(s1.y));
  float mainBar = stripX * stripY;

  // Tighter hot specular core inside the softbox strip
  float coreX = 1.0 - smoothstep(0.014, 0.014 + 0.042 / sharpness, abs(s1.x));
  float coreY = 1.0 - smoothstep(0.45, 0.82, abs(s1.y));
  float hotCore = coreX * coreY;

  // Subtle secondary cool rim bounce card on opposite side
  vec2 s2 = mat2(ca, -sa, sa, ca) * (sky - vec2(0.42, 0.34));
  float fillCard = (1.0 - smoothstep(0.06, 0.22, abs(s2.x))) * (1.0 - smoothstep(0.35, 0.75, abs(s2.y)));

  // Restrained cold studio sky gradient (keeps obsidian glass deep & dark)
  float skyGrad = smoothstep(-0.7, 1.0, -sky.y) * 0.045;

  vec3 col = vec3(0.74, 0.82, 0.94) * skyGrad;
  col += vec3(0.82, 0.88, 0.98) * fillCard * 0.16;
  col += vec3(0.92, 0.96, 1.00) * mainBar * 0.68;
  col += vec3(1.00, 1.00, 1.00) * hotCore * 0.62;
  return col;
}

void main() {
  // Body-unit coordinates centered at bezel center, +y down
  vec2 p = vec2((vUv.x - 0.5) * uSpan, (0.5 - vUv.y) * uSpan);
  float aa = max(uPx * 1.15, 0.25);

  vec2 tiltRad = uTilt * 0.38397; // +-22 deg
  vec3 V = normalize(vec3(p * 0.0014, 1.0));
  vec3 L = normalize(vec3(-0.34 + uTilt.x * 0.52, -0.46 + uTilt.y * 0.52, 0.88));
  vec3 H = normalize(L + V);

  // ---------- 1. Card background & Bezel SDF ----------
  float dBezel = sdRoundBox(p, vec2(uHalf), uRad);

  // Transparent outside bezel shadow footprint so card CSS shows cleanly
  float outerFootprint = 1.0 - smoothstep(10.0, 26.0, dBezel);

  // Grounded machined bezel drop shadow on card
  float shadowOffset = sdRoundBox(p - vec2(0.0, 4.5), vec2(uHalf + 5.5), uRad + 5.5);
  float dropShadow = (1.0 - smoothstep(-2.0, 18.0, shadowOffset)) * 0.62;

  // Subtle warm ambient halo on card around bezel when ON (solid radial falloff)
  float haloR = length(p) / (uHalf * 1.48);
  float warmHalo = pow(clamp(1.0 - haloR, 0.0, 1.0), 2.2) * uGlow * 0.13;

  // Card base under shadow/halo (blended with alpha)
  vec3 col = vec3(0.04, 0.042, 0.048);
  float alpha = clamp(dropShadow + warmHalo * 2.2, 0.0, 1.0);
  if (warmHalo > 0.001) {
    col = mix(col, vec3(1.0, 0.68, 0.25), clamp(warmHalo / max(alpha, 0.001), 0.0, 0.65));
  }

  // ---------- 2. Recessed Dark Titanium Bezel ----------
  float bezelOuterEdge = dBezel - 7.5;
  float inBezelOuter = 1.0 - smoothstep(-aa, aa, bezelOuterEdge);

  if (inBezelOuter > 0.001) {
    // Outward gradient of bezel SDF for machined chamfer normals
    vec2 gBezel = normalize(vec2(
      sdRoundBox(p + vec2(0.5, 0.0), vec2(uHalf), uRad) - sdRoundBox(p - vec2(0.5, 0.0), vec2(uHalf), uRad),
      sdRoundBox(p + vec2(0.0, 0.5), vec2(uHalf), uRad) - sdRoundBox(p - vec2(0.0, 0.5), vec2(uHalf), uRad)
    ) + 1e-5);

    // Fine machined circumferential micro-brushing on titanium bezel
    float brush = 0.5 + 0.5 * sin(dBezel * 9.5 + vnoise(p * 0.25) * 1.4);

    vec3 bezelCol = vec3(0.035, 0.039, 0.047); // deep #090A0C shadow well base

    if (dBezel >= -8.0) {
      vec3 nBez;
      if (dBezel > 1.2) {
        // Outer machined 45 deg chamfer (sloping outward)
        float t = clamp((dBezel - 1.2) / 6.3, 0.0, 1.0);
        nBez = normalize(vec3(gBezel * (0.58 + 0.20 * t), 0.78));
      } else if (dBezel > -0.6) {
        // Razor-crisp top rim crown
        nBez = normalize(vec3(gBezel * 0.12, 0.99));
      } else {
        // Inner recessed chamfer wall sloping into the dark well
        float t = clamp((-0.6 - dBezel) / 7.4, 0.0, 1.0);
        nBez = normalize(vec3(-gBezel * (0.72 + 0.15 * t), 0.64));
      }

      float ndl = max(dot(nBez, L), 0.0);
      float ndh = max(dot(nBez, H), 0.0);
      float spec = ggxD(ndh, dBezel > -0.6 && dBezel <= 1.2 ? 0.18 : 0.28) * 0.22;

      // Dark anodized titanium base (#181A1F)
      vec3 tiBase = vec3(0.105, 0.112, 0.128) * (0.94 + 0.10 * brush);
      // Cool studio reflection on chamfered titanium
      vec3 rBez = reflect(-V, nBez);
      vec3 envBez = sampleStudio(rBez, tiltRad, 1.1) * 0.18;

      bezelCol = tiBase * (0.42 + 0.85 * ndl) + vec3(0.76, 0.81, 0.88) * spec + envBez;

      // Crisp specular catchline along the top rim ridge
      float crownLine = exp(-pow((dBezel - 0.5) / 0.9, 2.0));
      float crownLight = clamp(dot(gBezel, normalize(vec2(-0.65 + uTilt.x * 0.4, -0.75 + uTilt.y * 0.4))) * 0.5 + 0.5, 0.0, 1.0);
      bezelCol += vec3(0.68, 0.72, 0.78) * crownLine * (0.10 + 0.28 * crownLight);

      // Inner recessed wall: darken with depth + catch warm amber bounce when ON
      if (dBezel < -0.6) {
        float wellDepth = clamp((-0.6 - dBezel) / 7.4, 0.0, 1.0);
        bezelCol *= mix(0.95, 0.34, wellDepth);
        // Warm amber grazing reflection cast by the glowing enamel onto the inner titanium bevel
        float amberBounce = uGlow * (0.18 + 0.42 * wellDepth) * (0.75 + 0.25 * clamp(dot(-gBezel, vec2(uTilt.x, uTilt.y)), -1.0, 1.0));
        bezelCol += vec3(1.0, 0.62, 0.20) * amberBounce * 0.38;
      }
    }

    // ---------- 3. Moving Enamel Cap inside the Recessed Well ----------
    float travelNorm = clamp(uTravel / 4.5, 0.0, 1.0);
    float capScale = 1.0 - 0.032 * travelNorm;
    vec2 capOffset = vec2(0.0, uTravel * 0.46);
    vec2 q = (p - capOffset) / capScale;

    float bCap = uHalf - 9.2;
    float rCap = uRad - 9.2;
    float dCap = sdRoundBox(q, vec2(bCap), rCap);

    // Physical crevice shadow cast around cap inside the well (deepens with travel)
    float wellCrevice = exp(-max(dCap, 0.0) / (2.8 + 2.4 * travelNorm));
    bezelCol *= 1.0 - wellCrevice * (0.68 + 0.24 * travelNorm);

    // Subtle warm spill into the well gap when ON
    if (dCap > 0.0 && dCap < 6.0 && uGlow > 0.001) {
      float gapGlow = exp(-dCap / 2.2) * uGlow * (1.0 - 0.35 * travelNorm);
      bezelCol += vec3(1.0, 0.58, 0.16) * gapGlow * 0.36;
    }

    float inCap = 1.0 - smoothstep(-aa, aa, dCap);

    if (inCap > 0.001) {
      // Cloisonne wire geometry:
      // Outer wire rim: dCap in [-3.5, 0.0] (3.5u wide)
      float dOuterWire = abs(dCap + 1.75) - 1.75; // <= 0 inside outer wire
      // Inner geometric emblem wire: 2.7u wide (half-width 1.35u)
      float dEmbDist = sdEmblemCenter(q);
      float dEmbWire = dEmbDist - 1.35; // <= 0 inside emblem wire

      float dWire = min(dOuterWire, dEmbWire);
      float wireMask = 1.0 - smoothstep(-aa * 0.9, aa * 0.9, dWire);

      // ----- A. Kiln-Fired Concave Meniscus Glass Enamel -----
      float eps = 0.35;
      float h0 = enamelHeight(q, bCap, rCap);
      float hx = enamelHeight(q + vec2(eps, 0.0), bCap, rCap);
      float hy = enamelHeight(q + vec2(0.0, eps), bCap, rCap);
      vec3 Nglass = normalize(vec3(-(hx - h0) / eps, -(hy - h0) / eps, 1.0));

      // Distance to nearest cloisonne metal wall (for meniscus caustics & thickness)
      float dWall = min(max(-(dCap + 3.5), 0.0), max(dEmbDist - 1.35, 0.0));

      // Optical refraction parallax into the enamel depth
      vec2 qRefr = q - Nglass.xy * 12.5 + uTilt * 3.2;

      // Deep smoked-obsidian vitreous base (#1B1A19 -> #121110)
      float radNorm = clamp(length(qRefr) / (bCap * 1.05), 0.0, 1.0);
      float kilnGrain = fbm(qRefr * 0.045 + vec2(2.4, -1.7));
      vec3 offBase = mix(vec3(0.095, 0.090, 0.088), vec3(0.048, 0.045, 0.044), radNorm);
      offBase *= 0.92 + 0.16 * kilnGrain;
      // Subtle vitreous depth inside dark smoked enamel
      offBase += vec3(0.010, 0.014, 0.020) * (1.0 - radNorm) * (0.55 + 0.45 * kilnGrain);

      // Subsurface warm amber filament + translucent scattering
      // Primary filament source sits directly beneath the center power/filament emblem
      float dFilBar = sdSegment(qRefr, vec2(0.0, -34.0), vec2(0.0, -2.0));
      float dFilCore = length(qRefr - vec2(0.0, -6.0));
      float dFilRing = abs(length(qRefr) - 27.5);

      // Radial bloom wave expanding outward from center filament (180 ms cubic-bezier)
      float bloomFront = uBloom * 1.48;
      float bloomWave = 1.0 - smoothstep(bloomFront - 0.38, bloomFront + 0.08, radNorm);
      float glowActive = uGlow * bloomWave;

      // Stage 1 pre-warm ember (15% glow concentrated right beneath center filament)
      float prewarmCore = exp(-dFilBar * 0.065) * 0.65 + exp(-dFilCore * 0.045) * 0.45;
      float prewarmAmt = uPrewarm * 0.28 * prewarmCore;

      // Multi-layer wine-amber subsurface light distribution
      float hotFil = exp(-dFilBar * 0.052) * 0.85 + exp(-dFilCore * 0.026) * 0.65 + exp(-dFilRing * 0.075) * 0.32;
      float midScatter = exp(-radNorm * 1.65) * (0.85 + 0.30 * kilnGrain);
      float edgeWine = exp(-radNorm * 0.72) * (0.78 + 0.22 * kilnGrain);

      // Thicker glass near meniscus absorbs slightly more while concentrating bright golden caustics on bevels
      float meniscusAtten = mix(0.84, 1.0, smoothstep(0.0, 9.0, dWall));

      vec3 amberCore = vec3(1.000, 0.710, 0.278); // #FFB547
      vec3 amberMid  = vec3(0.855, 0.445, 0.118); // rich honey-amber
      vec3 amberWine = vec3(0.561, 0.290, 0.071); // #8F4A12 deep wine-amber

      vec3 sss = vec3(0.0);
      sss += amberWine * edgeWine * 0.62;
      sss += amberMid  * midScatter * 0.74;
      sss += amberCore * clamp(hotFil, 0.0, 1.20) * 0.72;
      sss *= meniscusAtten * glowActive;

      // Add Stage 1 pre-warm glow (subtle 15% filament ember before detent)
      sss += mix(amberMid, amberCore, 0.60) * prewarmAmt * 0.85;

      // Internal caustics dancing along the inner bevel of the metal cloisonne walls
      float causticShift = 0.65 + 0.35 * sin(atan(q.y, q.x) * 2.0 - uTilt.x * 2.8 + uTilt.y * 1.9);
      float causticBand = exp(-dWall / 3.4) * (0.55 + 0.45 * smoothstep(0.0, 2.0, dWall));
      vec3 innerCaustics = mix(amberMid, amberCore, 0.68) * causticBand * causticShift * glowActive * 0.62;

      // Subtle dark contact AO right at the metal-glass seam in OFF state
      float seamAO = mix(0.62, 1.0, smoothstep(0.0, 3.0, dWall));
      vec3 enamelInterior = offBase * seamAO + sss + innerCaustics;

      // Slight darkening when deeply pressed into the recessed well
      enamelInterior *= 1.0 - 0.12 * travelNorm;

      // Cool studio reflection on top glass surface (Fresnel-layered over warm interior!)
      float ndv = max(dot(Nglass, V), 0.0);
      float fresnel = 0.052 + 0.948 * pow(1.0 - ndv, 5.0);
      vec3 Rglass = reflect(-V, Nglass);
      vec3 studioRefl = sampleStudio(Rglass, tiltRad, 1.55);

      // Extra razor-crisp meniscus gleam where curved glass catches overhead softbox
      float meniscusRim = exp(-dWall / 3.4) * (0.30 + 0.70 * fresnel);
      vec3 glassCol = enamelInterior * (1.0 - fresnel * 0.55) + studioRefl * (0.22 + 0.95 * fresnel) + studioRefl * meniscusRim * 0.24;

      // ----- B. Raised Brushed Warm-Nickel / Champagne-Titanium Cloisonne Wire -----
      vec3 wireCol = vec3(0.0);
      if (wireMask > 0.001) {
        // Compute local wire profile (-1 at inner edge, 0 at crown, +1 at outer edge) and gradient
        vec2 gWire;
        float prof;
        bool isOuter = dOuterWire < dEmbWire;
        if (isOuter) {
          gWire = normalize(vec2(
            sdRoundBox(q + vec2(0.4, 0.0), vec2(bCap), rCap) - sdRoundBox(q - vec2(0.4, 0.0), vec2(bCap), rCap),
            sdRoundBox(q + vec2(0.0, 0.4), vec2(bCap), rCap) - sdRoundBox(q - vec2(0.0, 0.4), vec2(bCap), rCap)
          ) + 1e-5);
          prof = clamp((dCap + 1.75) / 1.75, -1.0, 1.0);
        } else {
          gWire = normalize(vec2(
            sdEmblemCenter(q + vec2(0.35, 0.0)) - sdEmblemCenter(q - vec2(0.35, 0.0)),
            sdEmblemCenter(q + vec2(0.0, 0.35)) - sdEmblemCenter(q - vec2(0.0, 0.35))
          ) + 1e-5);
          prof = clamp(dEmbDist / 1.35, 0.0, 1.0);
        }

        // Rounded dome cross-section normal of raised cloisonne wire
        float slope = clamp(prof * 0.82, -0.92, 0.92);
        vec3 Nwire = normalize(vec3(gWire * slope, sqrt(max(1.0 - slope * slope, 0.08))));

        // Tangential brushed anisotropy along the cloisonne wire
        vec2 tWire = vec2(-gWire.y, gWire.x);
        float anisoCoord = dot(q, tWire);
        float fineBrush = 0.5 + 0.5 * sin(dot(q, gWire) * 14.0 + vnoise(q * 0.35) * 1.8);

        // Anisotropic GGX specular stretched along tangent
        float ndhW = max(dot(Nwire, H), 0.0);
        float tdh = dot(vec3(tWire, 0.0), H);
        float bdh = dot(vec3(gWire, 0.0), H);
        float ax = 0.16, ay = 0.36;
        float denom = (tdh * tdh) / (ax * ax) + (bdh * bdh) / (ay * ay) + ndhW * ndhW;
        float anisoSpec = 1.0 / max(PI * ax * ay * denom * denom, 1e-4);

        // Warm-nickel / champagne-titanium metallic albedo
        vec3 metalBase = vec3(0.68, 0.65, 0.60) * (0.92 + 0.12 * fineBrush);
        vec3 Rwire = reflect(-V, Nwire);
        vec3 envWire = sampleStudio(Rwire, tiltRad, 1.3);

        // Cool studio metal reflection on top & outer bevel
        wireCol = metalBase * (0.26 + 0.55 * max(dot(Nwire, L), 0.0)) + metalBase * envWire * 0.95 + vec3(0.95, 0.96, 1.0) * clamp(anisoSpec * 0.08, 0.0, 1.1);

        // Warm amber caustic rim contrast on the inner bevel facing the glowing enamel!
        float innerBevelFactor = isOuter ? smoothstep(0.35, -0.95, prof) : smoothstep(0.05, 0.95, prof);
        float wireWarm = (glowActive * 0.95 + uPrewarm * 0.25) * innerBevelFactor;
        wireCol += vec3(1.0, 0.66, 0.22) * wireWarm * 0.62;

        // Darken wire slightly as cap descends into well
        wireCol *= 1.0 - 0.10 * travelNorm;
      }

      vec3 capCol = mix(glassCol, wireCol, wireMask);

      // Subtle outer lip bevel darkening on the very edge of the cap
      float capEdgeShadow = smoothstep(-1.1, 0.0, dCap);
      capCol *= mix(1.0, 0.62, capEdgeShadow);

      bezelCol = mix(bezelCol, capCol, inCap);
    }

    col = mix(col, bezelCol, inBezelOuter);
    alpha = max(alpha, inBezelOuter);
  }

  // Filmic soft shoulder tone-map to preserve hot speculars and amber richness
  col = col / (1.0 + col * 0.22);
  // Subtle dither to prevent 8-bit banding in dark obsidian/wine-amber gradients
  float dith = (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
  col = clamp(col + dith, 0.0, 1.0);

  fragColor = vec4(col * alpha, alpha * outerFootprint + (1.0 - outerFootprint) * alpha);
}
`;

// ---------- Static 3% grain data URI ----------
function makeGrainUrl() {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const g = c.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(96, 96);
  const d = img.data;
  const rnd = xorshift(0x024E);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(128 + rnd() * 90);
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 10; // ~3.5% static grain
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

export function mountEnamel(host, opts = {}) {
  const still = Boolean(opts.og || opts.card);
  const rec = Boolean(opts.rec);
  const soundBtn = opts.soundEl || null;
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- DOM construction ----------
  host.innerHTML = '';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:relative;width:100%;height:100%;display:grid;place-items:center;background:#0B0B0C;overflow:hidden;user-select:none;-webkit-user-select:none;';

  const grain = document.createElement('div');
  const grainUrl = makeGrainUrl();
  grain.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0.75;background-image:url(' + grainUrl + ');background-repeat:repeat;';
  stage.appendChild(grain);

  const body = document.createElement('div');
  body.style.cssText = [
    'position:relative',
    'background:linear-gradient(135deg,#1A1C20 0%,#16171A 46%,#131417 100%)',
    'box-shadow:0 30px 80px rgba(0,0,0,0.68),0 1px 0 rgba(255,255,255,0.065) inset,0 -1px 0 rgba(0,0,0,0.55) inset',
    'overflow:hidden',
    'will-change:transform',
  ].join(';');

  // Subtle 135 deg brushed metallic sheen overlay on card body
  const sheen = document.createElement('div');
  sheen.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(135deg,rgba(255,255,255,0.012) 0px,rgba(255,255,255,0.012) 1px,transparent 1px,transparent 3px);';
  body.appendChild(sheen);

  // Canvas for WebGL2 Bezel + Cloisonne Enamel Cap
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;pointer-events:none;display:block;';
  body.appendChild(canvas);

  // Accessible switch hit target over the bezel
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', 'false');
  btn.setAttribute('aria-label', 'Enamel switch');
  btn.style.cssText = 'position:absolute;background:transparent;border:0;padding:0;margin:0;outline:none;touch-action:none;-webkit-tap-highlight-color:transparent;';
  body.appendChild(btn);

  // Focus ring overlay (keyboard accessible, invisible on pointer)
  const focusRing = document.createElement('div');
  focusRing.style.cssText = 'position:absolute;pointer-events:none;opacity:0;transition:opacity 0.14s ease;border:2px solid rgba(255,181,71,0.65);box-sizing:border-box;';
  body.appendChild(focusRing);

  // Minimal tabular status readout below the bezel
  const readout = document.createElement('div');
  readout.style.cssText = 'position:absolute;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:10px;pointer-events:none;font-variant-numeric:tabular-nums;letter-spacing:0.12em;text-transform:uppercase;';
  const dot = document.createElement('span');
  dot.style.cssText = 'display:inline-block;border-radius:50%;background:#4B4E54;transition:background-color 0.16s ease,box-shadow 0.16s ease;';
  const stateTxt = document.createElement('span');
  stateTxt.textContent = 'STANDBY';
  stateTxt.style.cssText = 'font-weight:500;color:#9A9B9F;';
  const sep = document.createElement('span');
  sep.textContent = '·';
  sep.style.cssText = 'color:#52555C;';
  const depthTxt = document.createElement('span');
  depthTxt.textContent = '0.0mm';
  depthTxt.style.cssText = 'font-weight:400;color:#9A9B9F;min-width:4.4em;text-align:left;text-transform:none;';
  readout.append(dot, stateTxt, sep, depthTxt);
  body.appendChild(readout);

  stage.appendChild(body);
  host.appendChild(stage);

  // ---------- Layout ----------
  let M = LAND, u = 1, canvasSpan = 280;

  function layout() {
    const w = host.clientWidth || window.innerWidth || 1280;
    const h = host.clientHeight || window.innerHeight || 720;
    const portrait = !opts.og && !rec && (opts.card || h > w * 1.15 || w < 540);
    M = portrait ? PORT : LAND;

    const padX = portrait ? 16 : 36;
    const padY = portrait ? 56 : 56;
    const availW = Math.max(240, w - padX * 2);
    const availH = Math.max(240, h - padY * 2);
    u = Math.min(availW / M.bw, availH / M.bh, portrait ? 1.15 : 1.38);

    const bwPx = Math.round(M.bw * u);
    const bhPx = Math.round(M.bh * u);
    body.style.width = bwPx + 'px';
    body.style.height = bhPx + 'px';
    body.style.borderRadius = Math.round(M.br * u) + 'px';

    const bz = M.bezel;
    canvasSpan = bz.s + 92; // generous margin for shadow + warm ambient halo
    const cCss = Math.round(canvasSpan * u);
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
    const cDev = Math.max(64, Math.round(cCss * dpr));
    if (canvas.width !== cDev || canvas.height !== cDev) {
      canvas.width = cDev;
      canvas.height = cDev;
    }
    canvas.style.width = cCss + 'px';
    canvas.style.height = cCss + 'px';
    canvas.style.left = Math.round((bz.cx - canvasSpan * 0.5) * u) + 'px';
    canvas.style.top = Math.round((bz.cy - canvasSpan * 0.5) * u) + 'px';

    const hitSize = Math.round((bz.s + 14) * u);
    btn.style.width = hitSize + 'px';
    btn.style.height = hitSize + 'px';
    btn.style.left = Math.round((bz.cx - (bz.s + 14) * 0.5) * u) + 'px';
    btn.style.top = Math.round((bz.cy - (bz.s + 14) * 0.5) * u) + 'px';
    btn.style.borderRadius = Math.round((bz.r + 7) * u) + 'px';

    const frSize = Math.round((bz.s + 22) * u);
    focusRing.style.width = frSize + 'px';
    focusRing.style.height = frSize + 'px';
    focusRing.style.left = Math.round((bz.cx - (bz.s + 22) * 0.5) * u) + 'px';
    focusRing.style.top = Math.round((bz.cy - (bz.s + 22) * 0.5) * u) + 'px';
    focusRing.style.borderRadius = Math.round((bz.r + 11) * u) + 'px';

    const fs = Math.max(11, Math.round(12 * u));
    readout.style.top = Math.round(M.readoutY * u) + 'px';
    readout.style.fontSize = fs + 'px';
    const dotSz = Math.max(5, Math.round(6 * u));
    dot.style.width = dotSz + 'px';
    dot.style.height = dotSz + 'px';
  }

  // ---------- WebGL2 Init ----------
  let gl = null, prog = null, loc = null, vao = null;
  function initGL() {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) return false;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('Enamel shader error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VS2);
    const fs = compile(gl.FRAGMENT_SHADER, FS2);
    if (!vs || !fs) { gl = null; return false; }

    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('Enamel link error:', gl.getProgramInfoLog(prog));
      gl = null;
      return false;
    }

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    loc = {
      uSpan: gl.getUniformLocation(prog, 'uSpan'),
      uHalf: gl.getUniformLocation(prog, 'uHalf'),
      uRad: gl.getUniformLocation(prog, 'uRad'),
      uPx: gl.getUniformLocation(prog, 'uPx'),
      uTilt: gl.getUniformLocation(prog, 'uTilt'),
      uTravel: gl.getUniformLocation(prog, 'uTravel'),
      uGlow: gl.getUniformLocation(prog, 'uGlow'),
      uBloom: gl.getUniformLocation(prog, 'uBloom'),
      uPrewarm: gl.getUniformLocation(prog, 'uPrewarm'),
    };
    return true;
  }

  // ---------- 2D Canvas Fallback ----------
  function renderFallback() {
    const g = canvas.getContext('2d');
    if (!g) return;
    const w = canvas.width, h = canvas.height;
    const pxPerU = w / canvasSpan;
    const cx = w * 0.5, cy = h * 0.5;
    g.clearRect(0, 0, w, h);

    const rr = (x, y, rw, rh, r) => {
      g.beginPath();
      g.roundRect(x, y, rw, rh, r);
    };

    const bzS = M.bezel.s * pxPerU;
    const bzR = M.bezel.r * pxPerU;
    // Outer bezel
    rr(cx - bzS * 0.54, cy - bzS * 0.54, bzS * 1.08, bzS * 1.08, bzR * 1.08);
    g.fillStyle = '#1B1D22';
    g.fill();
    // Deep well
    rr(cx - bzS * 0.48, cy - bzS * 0.48, bzS * 0.96, bzS * 0.96, bzR * 0.96);
    g.fillStyle = '#090A0C';
    g.fill();

    // Moving cap
    const sc = 1 - 0.032 * (S.travel / TRAVEL.max);
    const capS = (M.bezel.s - 18.4) * pxPerU * sc;
    const capR = (M.bezel.r - 9.2) * pxPerU * sc;
    const capY = cy + S.travel * 0.46 * pxPerU;

    rr(cx - capS * 0.5, capY - capS * 0.5, capS, capS, capR);
    const grd = g.createRadialGradient(cx, capY, 0, cx, capY, capS * 0.65);
    if (S.glow > 0.02) {
      grd.addColorStop(0, 'rgba(255,181,71,' + (0.9 * S.glow) + ')');
      grd.addColorStop(0.55, 'rgba(143,74,18,' + (0.85 * S.glow) + ')');
      grd.addColorStop(1, '#121110');
    } else {
      grd.addColorStop(0, '#1B1A19');
      grd.addColorStop(1, '#121110');
    }
    g.fillStyle = grd;
    g.fill();
    g.lineWidth = Math.max(2, 3.5 * pxPerU * sc);
    g.strokeStyle = S.glow > 0.2 ? '#D9BA8C' : '#A9A39A';
    g.stroke();

    // Studio sheen bar
    g.save();
    rr(cx - capS * 0.48, capY - capS * 0.48, capS * 0.96, capS * 0.96, capR * 0.96);
    g.clip();
    g.translate(cx + S.tiltX * capS * 0.25, capY + S.tiltY * capS * 0.25);
    g.rotate(-0.42);
    const sGrd = g.createLinearGradient(-capS * 0.25, 0, capS * 0.25, 0);
    sGrd.addColorStop(0, 'rgba(235,244,255,0)');
    sGrd.addColorStop(0.5, 'rgba(235,244,255,0.22)');
    sGrd.addColorStop(1, 'rgba(235,244,255,0)');
    g.fillStyle = sGrd;
    g.fillRect(-capS * 0.3, -capS, capS * 0.6, capS * 2);
    g.restore();
  }

  // ---------- Procedural Web Audio (Precision Micro-Switch, peak <= -20 dBFS) ----------
  let audioCtx = null, master = null, soundOn = true, noiseBuf = null;
  const sndRnd = xorshift(0x024A);

  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      audioCtx = new AC({ latencyHint: 'interactive' });
      master = audioCtx.createGain();
      master.gain.value = 0;

      // Compressor + soft-knee brickwall limiter ceiling at -21.5 dBFS (strictly <= -20 dBFS)
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -25.0;
      comp.knee.value = 3.0;
      comp.ratio.value = 12.0;
      comp.attack.value = 0.0015;
      comp.release.value = 0.08;

      const wall = audioCtx.createWaveShaper();
      const N = 8192;
      const curve = new Float32Array(N);
      const knee = Math.pow(10, -23.5 / 20);
      const ceil = Math.pow(10, -21.5 / 20); // 0.0841 linear peak (strictly <= 0.100 = -20 dBFS)
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * 2 - 1;
        const a = Math.abs(x);
        const y = a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee));
        curve[i] = Math.sign(x) * y;
      }
      wall.curve = curve;
      wall.oversample = '4x';

      master.connect(comp);
      comp.connect(wall);
      wall.connect(audioCtx.destination);
      if (soundOn) master.gain.setTargetAtTime(0.85, audioCtx.currentTime + 0.008, 0.015);

      const len = Math.round(audioCtx.sampleRate * 0.5);
      noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = sndRnd();
    }
    if (audioCtx.state !== 'running') audioCtx.resume();
    return audioCtx;
  }

  const canPlay = () => audioCtx && audioCtx.state === 'running' && soundOn && !still;

  // Event 1: Press-in muted low-mid mechanical travel thud (180 Hz short pitch-drop, 12 ms)
  function playPressIn() {
    if (!canPlay()) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(78, t + 0.012);

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.048, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);

    osc.connect(lp); lp.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + 0.02);
  }

  // Event 2: Crisp Swiss watch-grade micro-switch detent at 65%
  // 2 ms high-pass transient at 3.4 kHz + subtle metallic ring at 1.8 kHz
  function playDetent(toOn) {
    if (!canPlay()) return;
    const t = audioCtx.currentTime;

    // 2 ms crisp high-pass mechanical transient at 3.4 kHz
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = audioCtx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = toOn ? 3550 : 3200;
    hp.Q.value = 2.6;

    const ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(toOn ? 0.072 : 0.062, t + 0.0006);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.0032);
    src.connect(hp); hp.connect(ng); ng.connect(master);
    src.start(t, Math.abs(sndRnd()) * 0.3);
    src.stop(t + 0.01);

    // Subtle metallic escapement ring at ~1.8 kHz (brighter when latching ON, deeper when OFF)
    const ringFreq = toOn ? 1920 : 1660;
    const osc1 = audioCtx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(ringFreq, t);
    osc1.frequency.exponentialRampToValueAtTime(ringFreq * 0.96, t + 0.026);
    const rg1 = audioCtx.createGain();
    rg1.gain.setValueAtTime(0.0001, t);
    rg1.gain.linearRampToValueAtTime(toOn ? 0.024 : 0.018, t + 0.001);
    rg1.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
    osc1.connect(rg1); rg1.connect(master);
    osc1.start(t); osc1.stop(t + 0.035);

    // Secondary harmonic sparkle for Swiss watch escapement sheen
    const osc2 = audioCtx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(toOn ? 3640 : 3080, t);
    const rg2 = audioCtx.createGain();
    rg2.gain.setValueAtTime(0.0001, t);
    rg2.gain.linearRampToValueAtTime(toOn ? 0.011 : 0.007, t + 0.0008);
    rg2.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
    osc2.connect(rg2); rg2.connect(master);
    osc2.start(t); osc2.stop(t + 0.02);
  }

  function setSound(v) {
    soundOn = v;
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
    if (master && audioCtx) {
      const t = audioCtx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(soundOn ? 0.85 : 0, t, 0.015);
    }
  }

  // ---------- Physics & State ----------
  const S = {
    on: false,
    pressed: false,
    latchedThisPress: false,
    travel: 0,        // current cap travel [0, 4.5]
    travelV: 0,       // spring velocity
    glow: 0,          // master amber intensity [0, 1]
    bloom: 0,         // radial bloom [0, 1]
    bloomT: 0,        // timer for 180 ms bloom / 260 ms cooldown
    bloomDir: 0,      // +1 turning on, -1 turning off
    prewarm: 0,       // Stage 1 pre-warm [0, 1]
    tiltX: -0.35,     // current damped light tilt [-1, 1]
    tiltY: -0.22,
    targetTiltX: -0.35,
    targetTiltY: -0.22,
    demo: Boolean(opts.demo || rec),
    demoT: 0,
    manualPose: false,
    pointerOver: false,
    idleT: 0,
  };

  function updateAriaAndReadout() {
    btn.setAttribute('aria-checked', String(S.on));
    const mm = (clamp(S.travel / TRAVEL.max, 0, 1) * TRAVEL.mmMax).toFixed(1) + 'mm';
    if (depthTxt.textContent !== mm) depthTxt.textContent = mm;

    const label = S.on ? 'ACTIVE' : 'STANDBY';
    if (stateTxt.textContent !== label) {
      stateTxt.textContent = label;
      stateTxt.style.color = S.on ? '#E8E6E1' : '#9A9B9F';
    }
    if (S.on) {
      dot.style.backgroundColor = '#FFB547';
      dot.style.boxShadow = '0 0 8px rgba(255,181,71,0.75)';
    } else if (S.prewarm > 0.15) {
      dot.style.backgroundColor = '#B37328';
      dot.style.boxShadow = '0 0 5px rgba(255,181,71,0.35)';
    } else {
      dot.style.backgroundColor = '#4B4E54';
      dot.style.boxShadow = 'none';
    }
  }

  function triggerLatch() {
    S.latchedThisPress = true;
    S.on = !S.on;
    S.bloomDir = S.on ? 1 : -1;
    S.bloomT = 0;
    // Tactile detent snap impulse pushes cap cleanly past 65% toward bottom-out
    S.travelV = Math.max(S.travelV, 26.0);
    playDetent(S.on);
    updateAriaAndReadout();
  }

  function beginPress() {
    if (S.pressed) return;
    S.pressed = true;
    S.latchedThisPress = false;
    playPressIn();
  }

  function endPress() {
    if (!S.pressed) return;
    S.pressed = false;
    // If released before 65% travel, cancel toggle cleanly and rebound to resting depth
  }

  // ---------- ?demo 7.5s seamless loop evaluation ----------
  // Frame 0: OFF, softbox reflection gliding steadily across meniscus
  // 0.0-1.6s: light sweeps across domed glaze and cloisonne wire
  // 1.6-2.3s: 2-stage press depresses cap (0 -> 4.5u), snaps past 65% detent, amber blooms
  // 2.3-4.8s: ON state, light sweeps back across glowing enamel
  // 4.8-5.6s: second press depresses and unlatches back to OFF, amber cools in 260ms
  // 5.6-7.5s: light returns seamlessly to frame 0 angle
  function evalDemoPose(tRaw) {
    const t = mod(tRaw, LOOP);
    const phi = (t / LOOP) * Math.PI * 2;

    // Periodic studio light sweep (exact C-infinity seamless at t=0 and t=7.5)
    S.tiltX = -0.62 * Math.cos(phi) + 0.14 * Math.sin(2 * phi);
    S.tiltY = -0.28 * Math.sin(phi) - 0.16 * Math.cos(phi);
    S.targetTiltX = S.tiltX;
    S.targetTiltY = S.tiltY;

    // Press 1: 1.60s -> 2.30s (latch ON at 1.82s)
    // Press 2: 4.80s -> 5.60s (unlatch OFF at 5.02s)
    const isOn = t >= 1.82 && t < 5.02;
    S.on = isOn;

    // Travel profile with 2-stage depression and damped spring settle (wn=42, zeta=0.62)
    let travel = isOn ? TRAVEL.onRest : TRAVEL.offRest;
    let prewarm = 0;

    if (t >= 1.60 && t < 1.82) {
      // Stage 1 press-in (0 -> 65%)
      const p = (t - 1.60) / 0.22;
      travel = lerp(0.0, TRAVEL.latchU, p * p * (2.0 - p));
      prewarm = sstep(0.15, 0.95, p);
    } else if (t >= 1.82 && t < 2.04) {
      // Stage 2 detent snap through bottom-out (65% -> 100% = 4.5u)
      const p = (t - 1.82) / 0.22;
      travel = lerp(TRAVEL.latchU, TRAVEL.max, sstep(0, 0.35, p));
    } else if (t >= 2.04 && t < 2.55) {
      // Spring settle from 4.5u -> 1.6u (wn=42, zeta=0.62)
      const dt = t - 2.04;
      const wd = SPRING.wn * Math.sqrt(1 - SPRING.zeta * SPRING.zeta);
      const env = Math.exp(-SPRING.zeta * SPRING.wn * dt);
      travel = TRAVEL.onRest + (TRAVEL.max - TRAVEL.onRest) * env * (Math.cos(wd * dt) + (SPRING.zeta * SPRING.wn / wd) * Math.sin(wd * dt));
    } else if (t >= 4.80 && t < 5.02) {
      // Second press Stage 1 (1.6u -> 65% = 2.925u)
      const p = (t - 4.80) / 0.22;
      travel = lerp(TRAVEL.onRest, TRAVEL.latchU, p * p * (2.0 - p));
    } else if (t >= 5.02 && t < 5.24) {
      // Second press Stage 2 bottom-out (2.925u -> 4.5u)
      const p = (t - 5.02) / 0.22;
      travel = lerp(TRAVEL.latchU, TRAVEL.max, sstep(0, 0.35, p));
    } else if (t >= 5.24 && t < 5.75) {
      // Spring rebound from 4.5u -> 0.0u (wn=42, zeta=0.62)
      const dt = t - 5.24;
      const wd = SPRING.wn * Math.sqrt(1 - SPRING.zeta * SPRING.zeta);
      const env = Math.exp(-SPRING.zeta * SPRING.wn * dt);
      travel = TRAVEL.offRest + (TRAVEL.max - TRAVEL.offRest) * env * (Math.cos(wd * dt) + (SPRING.zeta * SPRING.wn / wd) * Math.sin(wd * dt));
    }

    S.travel = clamp(travel, 0, TRAVEL.max);
    S.prewarm = prewarm;

    // Glow & 180 ms cubic-bezier bloom / 260 ms cooldown
    if (t >= 1.82 && t < 5.02) {
      const bt = clamp((t - 1.82) / BLOOM.onDur, 0, 1);
      const b = cubicBloom(bt);
      S.bloom = b;
      S.glow = b;
    } else if (t >= 5.02 && t < 5.02 + BLOOM.offDur) {
      const ct = clamp((t - 5.02) / BLOOM.offDur, 0, 1);
      S.glow = 1.0 - sstep(0, 1, ct);
      S.bloom = 1.0;
    } else {
      S.glow = 0;
      S.bloom = 0;
    }
    updateAriaAndReadout();
  }

  // ---------- Interactive Physics Step ----------
  function stepInteractive(dt) {
    // Tilt damping (silky studio reflection response)
    const tiltAlpha = reduceMotion ? 1.0 : 1.0 - Math.exp(-dt * 12.0);
    if (!S.pointerOver && !S.pressed && !reduceMotion) {
      // Gentle resting studio breathing when idle so enamel always feels alive
      S.idleT += dt;
      S.targetTiltX = -0.35 + 0.14 * Math.sin(S.idleT * 0.55);
      S.targetTiltY = -0.22 + 0.08 * Math.cos(S.idleT * 0.43);
    }
    S.tiltX = lerp(S.tiltX, S.targetTiltX, tiltAlpha);
    S.tiltY = lerp(S.tiltY, S.targetTiltY, tiltAlpha);

    // Two-stage travel & spring settle (wn = 42, zeta = 0.62)
    if (S.pressed) {
      if (!S.latchedThisPress) {
        // Stage 1: progressive resistance toward 65% detent
        const progress = clamp(S.travel / TRAVEL.latchU, 0, 1);
        const resistance = 1.0 - 0.35 * progress;
        S.travel += TRAVEL.pressRate * resistance * dt;
        S.travelV = 0;
        if (!S.on) {
          S.prewarm = clamp(sstep(0.08, 0.95, progress), 0, 1);
        }
        if (S.travel >= TRAVEL.latchU) {
          S.travel = TRAVEL.latchU;
          S.prewarm = 0;
          triggerLatch();
        }
      } else {
        // Stage 2: snapped past detent, settle cleanly at bottom-out (4.5u)
        const target = TRAVEL.max;
        if (reduceMotion) {
          S.travel = target;
          S.travelV = 0;
        } else {
          const [nx, nv] = stepSpring(S.travel, S.travelV, target, dt);
          S.travel = clamp(nx, 0, TRAVEL.max);
          S.travelV = nv;
        }
      }
    } else {
      // Released: rebound/settle to latched depth (1.6u ON, 0.0u OFF)
      S.prewarm = Math.max(0, S.prewarm - dt * 8.0);
      const target = S.on ? TRAVEL.onRest : TRAVEL.offRest;
      if (reduceMotion) {
        S.travel = target;
        S.travelV = 0;
      } else {
        const [nx, nv] = stepSpring(S.travel, S.travelV, target, dt);
        S.travel = clamp(nx, 0, TRAVEL.max);
        S.travelV = nv;
      }
    }

    // Subsurface glow & 180 ms bloom / 260 ms cooldown
    if (S.bloomDir === 1) {
      S.bloomT += dt;
      const p = reduceMotion ? 1.0 : clamp(S.bloomT / BLOOM.onDur, 0, 1);
      const b = cubicBloom(p);
      S.bloom = b;
      S.glow = b;
      if (p >= 1.0) S.bloomDir = 0;
    } else if (S.bloomDir === -1) {
      S.bloomT += dt;
      const p = reduceMotion ? 1.0 : clamp(S.bloomT / BLOOM.offDur, 0, 1);
      S.glow = 1.0 - sstep(0, 1, p);
      if (p >= 1.0) {
        S.glow = 0;
        S.bloom = 0;
        S.bloomDir = 0;
      }
    } else {
      S.glow = S.on ? 1.0 : 0.0;
      S.bloom = S.on ? 1.0 : 0.0;
    }

    updateAriaAndReadout();
  }

  // ---------- Render ----------
  function render() {
    if (gl && prog) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform1f(loc.uSpan, canvasSpan);
      gl.uniform1f(loc.uHalf, M.bezel.s * 0.5);
      gl.uniform1f(loc.uRad, M.bezel.r);
      gl.uniform1f(loc.uPx, canvasSpan / Math.max(canvas.width, 1));
      gl.uniform2f(loc.uTilt, S.tiltX, S.tiltY);
      gl.uniform1f(loc.uTravel, S.travel);
      gl.uniform1f(loc.uGlow, S.glow);
      gl.uniform1f(loc.uBloom, S.bloom);
      gl.uniform1f(loc.uPrewarm, S.prewarm);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    } else {
      renderFallback();
    }
  }

  // ---------- Events ----------
  const offs = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs.push(() => el.removeEventListener(ev, fn, o)); };

  function updatePointerTilt(e) {
    const r = body.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    const ny = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    S.targetTiltX = nx;
    S.targetTiltY = ny;
  }

  function isInsideBezel(e) {
    const r = btn.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  function exitDemo() {
    if (S.demo) {
      S.demo = false;
      S.manualPose = false;
    }
  }

  let activePtr = null;
  let keyDown = false;

  if (!still) {
    if (soundBtn) {
      on(soundBtn, 'pointerup', (e) => {
        if (e.button !== 0) return;
        ensureAudio();
        setSound(!soundOn);
      });
      on(soundBtn, 'keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          ensureAudio();
          setSound(!soundOn);
        }
      });
    }

    on(stage, 'pointermove', (e) => {
      if (S.demo) return;
      S.pointerOver = true;
      updatePointerTilt(e);
      // Cancel Stage 1 press if pointer drags outside bezel before 65% latch
      if (activePtr === e.pointerId && S.pressed && !S.latchedThisPress && !isInsideBezel(e)) {
        endPress();
        activePtr = null;
      }
    });

    on(stage, 'pointerleave', () => {
      S.pointerOver = false;
    });

    on(btn, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      ensureAudio();
      exitDemo();
      S.pointerOver = true;
      updatePointerTilt(e);
      activePtr = e.pointerId;
      beginPress();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    });

    const releasePtr = (e) => {
      if (activePtr !== e.pointerId) return;
      activePtr = null;
      endPress();
    };
    on(btn, 'pointerup', releasePtr);
    on(btn, 'pointercancel', releasePtr);

    on(btn, 'focus', () => {
      if (activePtr === null) focusRing.style.opacity = '1';
    });
    on(btn, 'blur', () => {
      focusRing.style.opacity = '0';
      if (keyDown) { keyDown = false; endPress(); }
    });

    on(btn, 'keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (e.repeat || keyDown) return;
        ensureAudio();
        exitDemo();
        keyDown = true;
        beginPress();
      }
    });

    on(btn, 'keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!keyDown) return;
        keyDown = false;
        endPress();
      }
    });
  }

  on(window, 'resize', () => { layout(); render(); });

  // ---------- Loop ----------
  layout();
  initGL();

  if (still) {
    // Rich hero still pose (ON state with studio reflection gleam)
    evalDemoPose(opts.card ? 3.1 : 3.25);
    render();
  } else if (S.demo) {
    evalDemoPose(0);
    render();
  } else {
    updateAriaAndReadout();
    render();
  }

  let alive = true, raf = 0, lastTs = 0, fps = 60;
  function tick(ts) {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60;
    lastTs = ts;
    if (dt > 0) fps = fps * 0.9 + (1 / dt) * 0.1;

    if (!S.manualPose) {
      if (S.demo) {
        S.demoT = mod(S.demoT + dt, LOOP);
        evalDemoPose(S.demoT);
      } else {
        stepInteractive(dt);
      }
    }
    render();
  }

  if (!still && !rec) {
    raf = requestAnimationFrame(tick);
  }

  function pose(t) {
    S.manualPose = true;
    S.demo = true;
    S.demoT = mod(t, LOOP);
    evalDemoPose(S.demoT);
    render();
    return api.state();
  }

  function setState(patch = {}) {
    S.manualPose = true;
    S.demo = false;
    if (typeof patch.on === 'boolean') S.on = patch.on;
    if (typeof patch.travel === 'number') S.travel = clamp(patch.travel, 0, TRAVEL.max);
    if (typeof patch.glow === 'number') S.glow = clamp(patch.glow, 0, 1);
    if (typeof patch.bloom === 'number') S.bloom = clamp(patch.bloom, 0, 1);
    if (typeof patch.prewarm === 'number') S.prewarm = clamp(patch.prewarm, 0, 1);
    if (typeof patch.tiltX === 'number') { S.tiltX = clamp(patch.tiltX, -1, 1); S.targetTiltX = S.tiltX; }
    if (typeof patch.tiltY === 'number') { S.tiltY = clamp(patch.tiltY, -1, 1); S.targetTiltY = S.tiltY; }
    updateAriaAndReadout();
    render();
    return api.state();
  }

  // Offline audio peak verification (confirms peak <= -20 dBFS)
  async function measureAudioPeak() {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return null;
    const sr = 48000;
    const oc = new OAC(2, sr * 1, sr);
    const m = oc.createGain();
    m.gain.value = 0.85;
    const comp = oc.createDynamicsCompressor();
    comp.threshold.value = -25.0; comp.knee.value = 3.0; comp.ratio.value = 12.0; comp.attack.value = 0.0015; comp.release.value = 0.08;
    const wall = oc.createWaveShaper();
    const N = 8192, curve = new Float32Array(N);
    const knee = Math.pow(10, -23.5 / 20), ceil = Math.pow(10, -21.5 / 20);
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)));
    }
    wall.curve = curve; wall.oversample = '4x';
    m.connect(comp); comp.connect(wall); wall.connect(oc.destination);

    const nb = oc.createBuffer(1, sr * 0.5, sr);
    const nd = nb.getChannelData(0);
    const r = xorshift(0x024A);
    for (let i = 0; i < nd.length; i++) nd[i] = r();

    // Press-in at 0.05s, Detent ON at 0.20s, Detent OFF at 0.50s
    const t0 = 0.05;
    const o0 = oc.createOscillator(); o0.type = 'triangle'; o0.frequency.setValueAtTime(180, t0); o0.frequency.exponentialRampToValueAtTime(78, t0 + 0.012);
    const g0 = oc.createGain(); g0.gain.setValueAtTime(0.0001, t0); g0.gain.linearRampToValueAtTime(0.048, t0 + 0.002); g0.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.015);
    o0.connect(g0); g0.connect(m); o0.start(t0); o0.stop(t0 + 0.02);

    for (const [td, toOn] of [[0.20, true], [0.50, false]]) {
      const src = oc.createBufferSource(); src.buffer = nb;
      const hp = oc.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = toOn ? 3550 : 3200; hp.Q.value = 2.6;
      const ng = oc.createGain(); ng.gain.setValueAtTime(0.0001, td); ng.gain.linearRampToValueAtTime(toOn ? 0.072 : 0.062, td + 0.0006); ng.gain.exponentialRampToValueAtTime(0.0001, td + 0.0032);
      src.connect(hp); hp.connect(ng); ng.connect(m); src.start(td, 0.05); src.stop(td + 0.01);

      const o1 = oc.createOscillator(); o1.frequency.setValueAtTime(toOn ? 1920 : 1660, td);
      const rg1 = oc.createGain(); rg1.gain.setValueAtTime(0.0001, td); rg1.gain.linearRampToValueAtTime(toOn ? 0.024 : 0.018, td + 0.001); rg1.gain.exponentialRampToValueAtTime(0.0001, td + 0.028);
      o1.connect(rg1); rg1.connect(m); o1.start(td); o1.stop(td + 0.035);
    }

    const buf = await oc.startRendering();
    let pk = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    }
    return { peakLinear: pk, peakDbfs: pk > 0 ? 20 * Math.log10(pk) : -Infinity };
  }

  const api = {
    pose,
    setState,
    measureAudioPeak,
    get webgl() { return Boolean(gl); },
    get fps() { return fps; },
    state() {
      return {
        on: S.on,
        pressed: S.pressed,
        travel: S.travel,
        glow: S.glow,
        bloom: S.bloom,
        prewarm: S.prewarm,
        tiltX: S.tiltX,
        tiltY: S.tiltY,
        demo: S.demo,
        demoT: S.demoT,
        webgl: Boolean(gl),
        ariaChecked: btn.getAttribute('aria-checked'),
      };
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      offs.forEach(fn => fn());
      if (audioCtx) { audioCtx.close(); audioCtx = null; }
      host.innerHTML = '';
    },
  };
  return api;
}
