// Lumen 027 · Drop — a refractive water drop that magnifies the scale beneath it.
// WebGL2 fragment shader with Snell's law refraction (IOR 1.333), tight 2px inner-rim
// bright meniscus, grazing chromatic dispersion (<= 1.5px), warm-white 135° caustic
// projection, static +-1 anti-banding dither, directional velocity stretch, and
// coupled capillary oscillations.

// ---------- constants (027 polish spec) ----------
export const LAND = {
  bw: 680, bh: 400, br: 28, edge: 32,
  stage: { x: 20, y: 118, w: 640, h: 196 },
  groove: { cx: 340, cy: 216, w: 540, h: 76, r: 38, pad: 46 },
  dropR: 32,
  headerY: 36,
};

export const PORT = {
  bw: 356, bh: 448, br: 24, edge: 24,
  stage: { x: 10, y: 146, w: 336, h: 196 },
  groove: { cx: 178, cy: 244, w: 296, h: 74, r: 37, pad: 34 },
  dropR: 30,
  headerY: 32,
};

export const COLOR = {
  page: '#0B0B0C',
  body: '#12141A',
  border: 'rgba(255, 255, 255, 0.08)',
  groove: '#0C0D11',
  text: '#E8E6E1',
  muted: '#8A8E96',
  tick: '#727782',
  amber: '#FFB547',
};

export const SPRING = {
  stiffness: 260,
  damping: 24,
  mass: 1,
};

export const PHYSICS = {
  wn2: 54,     // 2nd harmonic natural frequency (rad/s)
  zeta2: 0.28, // 2nd harmonic damping ratio
  wn3: 86,     // 3rd harmonic natural frequency (rad/s)
  zeta3: 0.30, // 3rd harmonic damping ratio
};

export const DPR_MAX = 2.0;
export const LOOP = 7.5;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };
const mod = (a, b) => ((a % b) + b) % b;
function xorshift(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return (x / 4294967296) * 2 - 1;
  };
}

// ---------- WebGL2 Shaders (GLSL ES 3.00) ----------
const VS_300 = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FS_300 = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uStage;      // stage size in body units (w, h)
uniform vec4 uGroove;     // (cx, cy, halfW, r) in stage body units
uniform vec2 uDrop;       // droplet center (x, y) in stage body units
uniform float uDropR;     // base droplet radius in body units
uniform float uStretch;   // signed normalized velocity in [-1, 1]
uniform float uWobble2;   // 2nd harmonic capillary amplitude
uniform float uWobble3;   // 3rd harmonic capillary amplitude
uniform float uPhase;     // capillary phase
uniform float uPxPerU;    // device px per body unit
uniform float uReduced;   // 1.0 if reduced motion

// Static interleaved gradient noise for +-1/255 anti-banding dither
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float sdPill(vec2 p, vec2 c, float halfW, float r) {
  vec2 q = p - c;
  float straight = max(halfW - r, 0.0);
  q.x = max(abs(q.x) - straight, 0.0);
  return length(q) - r;
}

// Plump directional stretch (head up to +12%, smooth rear elongation, zero waist pinch)
float dropRho(vec2 p) {
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float spd = abs(s);
  float dir = s >= 0.0 ? 1.0 : -1.0;
  float lx = p.x * dir; // >0 leading front, <0 trailing rear

  float frontMix = smoothstep(-0.45 * uDropR, 0.45 * uDropR, lx);
  float sx = mix(1.0 + 0.22 * spd, 1.0 + 0.12 * spd, frontMix);
  float sy = 1.0 - 0.045 * spd;

  vec2 q = vec2(p.x / sx, p.y / sy);
  float ang = atan(q.y, q.x);
  float w2 = uWobble2 * (1.0 - uReduced);
  float w3 = uWobble3 * (1.0 - uReduced);
  float rMod = 1.0 + w2 * cos(2.0 * ang) + w3 * cos(3.0 * ang + uPhase);
  return length(q) / max(uDropR * rMod, 1.0);
}

// Plump hydrophobic spherical-cap height field in body units
float dropHeight(vec2 p) {
  float rho = dropRho(p);
  if (rho >= 1.0) return 0.0;
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float spd = abs(s);
  float dir = s >= 0.0 ? 1.0 : -1.0;
  float frontLift = 1.0 + 0.09 * spd * smoothstep(-0.45 * uDropR, 0.65 * uDropR, p.x * dir);
  float h0 = 0.64 * uDropR * frontLift;
  return h0 * pow(max(0.0, 1.0 - rho * rho), 0.54);
}

// Single-accent (#FFB547) precision active tick/hairline glow directly beneath the droplet axis
vec3 applyActiveGlow(vec3 col, vec2 pt, float grooveMask) {
  float dx = abs(pt.x - uDrop.x);
  float dy = abs(pt.y - uGroove.y);
  float band = 1.0 - smoothstep(16.0, 22.0, dy);
  float line = (1.0 - smoothstep(0.32, 0.95, dx)) * band * grooveMask;
  float halo = exp(-(dx * dx) / 7.5) * band * grooveMask * 0.14;
  vec3 amber = vec3(1.0, 0.7098, 0.2784);
  col = mix(col, amber, line * 0.90);
  col += amber * halo;
  return col;
}

void main() {
  vec2 pt = vec2(vUv.x * uStage.x, (1.0 - vUv.y) * uStage.y);
  vec2 texUv = vec2(vUv.x, vUv.y);
  vec4 baseSample = texture(uTex, texUv);

  float gSd = sdPill(pt, uGroove.xy, uGroove.z, uGroove.w);
  float aaU = 1.0 / max(uPxPerU, 1.0);
  float grooveMask = 1.0 - smoothstep(-aaU, aaU, gSd);

  vec3 floorCol = baseSample.rgb;
  float outAlpha = baseSample.a;

  // Active single-accent hairline on the groove floor
  floorCol = applyActiveGlow(floorCol, pt, grooveMask);

  vec2 p = pt - uDrop;
  float rho = dropRho(p);

  // ---------- Contact shadow on dark groove floor ----------
  vec2 pShad = p - vec2(2.8, 3.6);
  float rhoShad = dropRho(pShad * 0.96);
  float shadMask = (1.0 - smoothstep(0.70, 1.24, rhoShad)) * grooveMask;
  floorCol *= 1.0 - 0.58 * shadMask;

  // ---------- Warm-White 135° Caustic Light Patch on dark channel floor ----------
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float w2 = uWobble2 * (1.0 - uReduced);
  float w3 = uWobble3 * (1.0 - uReduced);

  vec2 cOff = vec2(
    0.72 * uDropR - s * 6.5 + w2 * 22.0,
    0.40 * uDropR - w2 * 12.0 + w3 * 16.0
  );
  vec2 pc = p - cOff;
  float cu = (pc.x + pc.y) * 0.70710678;
  float cv = (-pc.x + pc.y) * 0.70710678;
  cu /= (1.0 + 0.22 * abs(s) + 0.8 * w2);
  cv /= (1.0 - 0.08 * abs(s) - 0.5 * w2);

  float cAng = atan(cv, cu);
  float cRipple = 1.0 + 1.6 * w2 * cos(2.0 * cAng) + 1.9 * w3 * sin(3.0 * cAng + uPhase);

  float cCore = exp(-(cu * cu) / (2.0 * pow(0.38 * uDropR, 2.0)) - (cv * cv) / (2.0 * pow(0.54 * uDropR, 2.0)));
  float arcR = length(vec2(cu * 1.22 + 0.16 * uDropR, cv * 0.82));
  float arcBand = exp(-pow((arcR - 0.39 * uDropR) / (0.092 * uDropR), 2.0));
  float arcWindow = smoothstep(-0.28 * uDropR, 0.18 * uDropR, cu);
  float cArc = arcBand * arcWindow;

  float causticStrength = (cCore * 0.48 + cArc * 0.86) * clamp(cRipple, 0.68, 1.42) * grooveMask;
  float innerSoft = 1.0 - smoothstep(-5.5, 0.5, gSd);
  causticStrength *= innerSoft;

  // Soft warm-white caustic spot (keeps #FFB547 strictly to the single active tick focus)
  vec3 causticIvory = vec3(1.0, 0.90, 0.78);
  vec3 causticWhite = vec3(1.0, 0.97, 0.92);
  vec3 causticCol = mix(causticIvory, causticWhite, clamp(cArc * 1.1 + cCore * 0.55, 0.0, 1.0));
  floorCol += causticCol * causticStrength * 0.64;

  // ---------- Refractive Liquid-Glass Droplet (Snell's Law, IOR 1.333) ----------
  float edgeAA = max(1.15 * aaU / uDropR, 0.011);
  float dropMask = 1.0 - smoothstep(1.0 - edgeAA, 1.0 + edgeAA, rho);

  if (dropMask > 0.001) {
    float eps = 0.36;
    float hx1 = dropHeight(p + vec2(eps, 0.0));
    float hx0 = dropHeight(p - vec2(eps, 0.0));
    float hy1 = dropHeight(p + vec2(0.0, eps));
    float hy0 = dropHeight(p - vec2(0.0, eps));
    vec2 grad = vec2(hx1 - hx0, hy1 - hy0) / (2.0 * eps);
    float gradLen = length(grad);
    float maxGrad = 2.6;
    if (gradLen > maxGrad) grad *= maxGrad / gradLen;

    vec3 N = normalize(vec3(-grad.x, -grad.y, 1.0));
    vec3 I = vec3(0.0, 0.0, -1.0);
    vec3 V = vec3(0.0, 0.0, 1.0);

    float h = dropHeight(p);
    vec3 tR = refract(I, N, 1.0 / 1.326);
    vec3 tG = refract(I, N, 1.0 / 1.333);
    vec3 tB = refract(I, N, 1.0 / 1.341);

    float optH = h * 1.52;
    vec2 offG = (tG.xy / max(abs(tG.z), 0.18)) * optH;
    vec2 offR = (tR.xy / max(abs(tR.z), 0.18)) * optH;
    vec2 offB = (tB.xy / max(abs(tB.z), 0.18)) * optH;

    // Subtle red/blue edge dispersion strictly <= 1.5 device px
    float maxDispU = 1.45 / max(uPxPerU, 1.0);
    vec2 dR = offR - offG;
    float lenR = length(dR);
    if (lenR > maxDispU) dR *= maxDispU / lenR;
    vec2 dB = offB - offG;
    float lenB = length(dB);
    if (lenB > maxDispU) dB *= maxDispU / lenB;

    float disp = smoothstep(0.56, 0.96, rho);
    vec2 ptR = pt + offG + dR * disp;
    vec2 ptG = pt + offG;
    vec2 ptB = pt + offG + dB * disp;

    vec2 uvR = clamp(vec2(ptR.x / uStage.x, 1.0 - ptR.y / uStage.y), 0.001, 0.999);
    vec2 uvG = clamp(vec2(ptG.x / uStage.x, 1.0 - ptG.y / uStage.y), 0.001, 0.999);
    vec2 uvB = clamp(vec2(ptB.x / uStage.x, 1.0 - ptB.y / uStage.y), 0.001, 0.999);

    vec3 refr;
    refr.r = texture(uTex, uvR).r;
    refr.g = texture(uTex, uvG).g;
    refr.b = texture(uTex, uvB).b;

    // Refracted single-accent hairline through the dome
    float gMaskG = 1.0 - smoothstep(-aaU, aaU, sdPill(ptG, uGroove.xy, uGroove.z, uGroove.w));
    refr = applyActiveGlow(refr, ptG, gMaskG);

    // Crystal clarity boost inside the water dome
    refr = refr * vec3(1.04, 1.06, 1.09) + vec3(0.012, 0.015, 0.020) * (1.0 - rho * 0.55);

    // Internal warm-white bounce near lower-right inner meniscus
    vec3 L = normalize(vec3(-0.56, -0.56, 0.61));
    vec2 pNorm = normalize(p + vec2(0.0001));
    float oppSide = clamp(dot(pNorm, normalize(vec2(0.72, 0.69))), 0.0, 1.0);
    float innerCaustic = pow(oppSide, 2.2) * smoothstep(0.46, 0.91, rho) * (1.0 - smoothstep(0.93, 1.0, rho));
    refr += causticWhite * innerCaustic * 0.44;

    // Fresnel & crisp meniscus separation
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - NdotV, 4.0);
    float darkRim = smoothstep(0.72, 0.94, rho) * (1.0 - smoothstep(0.95, 1.0, rho));
    refr *= 1.0 - 0.48 * darkRim;

    // Studio environment reflection via Fresnel
    vec3 envTop = vec3(0.78, 0.84, 0.92);
    vec3 envLow = vec3(0.05, 0.055, 0.068);
    float envSide = smoothstep(-0.28, 0.85, dot(N.xy, normalize(vec2(-0.7, -0.7))));
    vec3 envCol = mix(envLow, envTop, envSide * 0.70);
    vec3 dropCol = mix(refr, envCol, fresnel * 0.58);

    // Tight 2px inner-rim refractive bright edge (clear even in small thumbnails)
    float rimWidthRho = clamp(2.1 / max(uDropR * uPxPerU, 12.0), 0.028, 0.075);
    float innerBright = exp(-pow((rho - (1.0 - rimWidthRho * 1.15)) / (rimWidthRho * 0.55), 2.0));
    float topLeftArc = pow(clamp(dot(pNorm, normalize(vec2(-0.70, -0.71))), 0.0, 1.0), 2.8);
    float botRightArc = pow(clamp(dot(pNorm, normalize(vec2(0.70, 0.71))), 0.0, 1.0), 2.6);

    // Delicate red/blue chromatic shimmer on grazing rim (<= 1.5px feel)
    vec3 rimTint = vec3(1.0, 0.99, 0.98) + vec3(0.09, 0.0, -0.07) * topLeftArc + vec3(-0.06, 0.01, 0.09) * botRightArc;
    float tightRim = innerBright * (0.28 + 0.62 * topLeftArc + 0.34 * botRightArc);

    // Studio softbox crescent + sharp specular core
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float crescentBand = exp(-pow((rho - 0.64) / 0.10, 2.0));
    float softbox = pow(clamp(dot(pNorm, normalize(vec2(-0.70, -0.71))), 0.0, 1.0), 3.4) * crescentBand * 0.76;
    float specCore = pow(NdotH, 300.0) * 0.88;
    float specBroad = pow(NdotH, 36.0) * 0.10;

    vec3 L2 = normalize(vec3(0.58, 0.58, 0.56));
    vec3 H2 = normalize(L2 + V);
    float secGlint = pow(max(dot(N, H2), 0.0), 170.0) * 0.40;

    dropCol += rimTint * tightRim;
    dropCol += vec3(0.97, 0.99, 1.0) * (softbox + specCore + specBroad);
    dropCol += causticWhite * secGlint;

    floorCol = mix(floorCol, dropCol, dropMask);
    outAlpha = max(outAlpha, dropMask);
  }

  // Static +-1/255 anti-banding dither over dark groove and caustic edges
  float dither = (ign(gl_FragCoord.xy) - 0.5) * (1.8 / 255.0);
  floorCol = clamp(floorCol + dither * outAlpha, 0.0, 1.0);

  fragColor = vec4(floorCol, outAlpha);
}
`;

// ---------- Procedural Web Audio (peak <= -20 dBFS) ----------
function createAudio() {
  let ctx = null, master = null, comp = null;
  let glideGain = null, glideFilter = null, glideStarted = false;
  let enabled = true;

  function ensure() {
    if (!enabled) return false;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 6;
      comp.ratio.value = 16;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;

      master = ctx.createGain();
      master.gain.value = 0.082; // ~ -21.7 dBFS ceiling into limiter
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function ensureGlide() {
    if (glideStarted || !ensure()) return;
    glideStarted = true;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const r = xorshift(0x027D);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = r();
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.02) * 0.45;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    glideFilter = ctx.createBiquadFilter();
    glideFilter.type = 'bandpass';
    glideFilter.frequency.value = 300;
    glideFilter.Q.value = 3.2;

    glideGain = ctx.createGain();
    glideGain.gain.value = 0.0001;

    src.connect(glideFilter);
    glideFilter.connect(glideGain);
    glideGain.connect(master);
    src.start();
  }

  function setGlide(normSpeed) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    if (normSpeed > 0.02) ensureGlide();
    if (!glideGain || !glideFilter) return;
    const now = ctx.currentTime;
    const spd = clamp(normSpeed, 0, 1);
    const targetGain = spd > 0.015 ? spd * 0.34 : 0.0001;
    const targetFreq = 250 + spd * 380;
    glideGain.gain.setTargetAtTime(targetGain, now, 0.03);
    glideFilter.frequency.setTargetAtTime(targetFreq, now, 0.035);
  }

  function playWobble(intensity = 1.0) {
    if (!ensure()) return;
    const now = ctx.currentTime;
    const amp = clamp(intensity, 0.25, 1.0) * 0.35;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(435, now + 0.19);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, now);
    lp.Q.value = 1.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(lp);
    lp.connect(env);
    env.connect(master);

    osc.start(now);
    osc.stop(now + 0.24);
  }

  function setEnabled(v) {
    enabled = !!v;
    if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.082 : 0.0001, ctx.currentTime, 0.02);
  }

  function dispose() {
    if (ctx) { ctx.close().catch(() => {}); ctx = null; }
  }

  return { ensure, setGlide, playWobble, setEnabled, dispose, isEnabled: () => enabled };
}

// ---------- ?rec / ?demo Seamless 7.50s Trajectory ----------
// Continuous C^2 wrap across t = 0.00s / 7.50s:
//   5.75s -> 7.50s -> 0.95s (2.70s): brisk glide right 22 -> 80 (frame 0 is in motion at ~63% with peak highlight)
//   0.95s -> 1.55s (0.60s):          settle pause at 80 (capillary residual converges to 0)
//   1.55s -> 5.20s (3.65s):          slow drag left 80 -> 22 (continuous refraction & caustic tracking)
//   5.20s -> 5.75s (0.55s):          settle pause at 22 (capillary residual converges to 0)
function demoTarget(t) {
  const s = mod(t, LOOP);
  if (s >= 0.95 && s < 1.55) return 80.0;
  if (s >= 1.55 && s < 5.20) {
    const u = (s - 1.55) / 3.65;
    const e = u * u * u * (u * (u * 6 - 15) + 10); // smootherstep
    return lerp(80.0, 22.0, e);
  }
  if (s >= 5.20 && s < 5.75) return 22.0;
  // Brisk rightward glide wrapping seamlessly across 7.50 -> 0.00
  const elapsed = s >= 5.75 ? (s - 5.75) : (s + (LOOP - 5.75));
  const u = clamp(elapsed / 2.70, 0, 1);
  const e = u * u * u * (u * (u * 6 - 15) + 10);
  return lerp(22.0, 80.0, e);
}

// ---------- mount ----------
export function mountDrop(host, opts = {}) {
  const still = !!(opts.og || opts.card);
  const recQ = !!opts.rec;
  const demoQ = !!opts.demo || recQ;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const soundBtn = opts.soundEl;
  const offs = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs.push(() => el.removeEventListener(ev, fn, o)); };

  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try {
    if (document.fonts && document.fonts.load) {
      fontReady = Promise.all([
        document.fonts.load('500 38px "Inter Var"'),
        document.fonts.load('500 13px "Inter Var"'),
      ]).catch(() => {});
    }
  } catch (e) {}

  const css = document.createElement('style');
  css.textContent =
    '.dr{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.dr.dr-in{opacity:1}' +
    '.dr-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';border:1px solid ' + COLOR.border + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.08),inset 0 -1px 0 rgba(0,0,0,.62),0 28px 56px -18px rgba(0,0,0,.78),0 2px 8px rgba(0,0,0,.44)}' +
    '.dr-stage{position:absolute;touch-action:none;outline:none}' +
    '.dr-stage:focus-visible .dr-focus{opacity:1}' +
    '.dr-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}' +
    '.dr-focus{position:absolute;border-radius:999px;box-shadow:0 0 0 2px rgba(232,230,225,.55);opacity:0;pointer-events:none;transition:opacity 120ms ease}' +
    '.dr-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1;font-variant-numeric:tabular-nums}' +
    '.dr-scene{font-weight:500;letter-spacing:.14em;color:' + COLOR.muted + ';text-transform:uppercase}' +
    '.dr-readout{font-weight:500;letter-spacing:-0.035em;color:' + COLOR.text + '}' +
    '.dr-readout span{color:' + COLOR.muted + ';font-weight:400;margin-left:2px}' +
    '.dr-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.dr-no{color:' + COLOR.muted + ';letter-spacing:.04em}' +
    '.dr-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
    'body.og .dr-hint{display:none}';
  host.appendChild(css);

  const root = document.createElement('div');
  root.className = 'dr';
  const mk = (cls, parent, txt, tag) => {
    const e = document.createElement(tag || 'div');
    e.className = cls;
    if (txt) e.textContent = txt;
    (parent || root).appendChild(e);
    return e;
  };

  const body = mk('dr-body');
  const stage = mk('dr-stage', body);
  stage.setAttribute('role', 'slider');
  stage.setAttribute('tabindex', '0');
  stage.setAttribute('aria-label', 'Ambient mix refractive drop control');
  stage.setAttribute('aria-valuemin', '0');
  stage.setAttribute('aria-valuemax', '100');
  stage.setAttribute('aria-valuenow', '63');

  const canvas = document.createElement('canvas');
  canvas.className = 'dr-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  stage.appendChild(canvas);

  const focusRing = mk('dr-focus', stage);

  const sceneEl = mk('dr-t dr-scene', body, 'AMBIENT MIX');
  const readout = mk('dr-t dr-readout', body);
  const readoutNum = document.createTextNode('63');
  const readoutPct = document.createElement('span');
  readoutPct.textContent = '%';
  readout.appendChild(readoutNum);
  readout.appendChild(readoutPct);

  const nameEl = mk('dr-t dr-name', body, 'Drop');
  const noEl = mk('dr-t dr-no', body, 'N\u00BA 027');
  const hint = mk('dr-hint', root, 'Drag the drop along the scale');
  host.appendChild(root);

  function grainURL(size, alpha, seed) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const im = x.createImageData(size, size);
    const r = xorshift(seed);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = r() > 0 ? 255 : 0;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = Math.round(255 * alpha * Math.abs(r()));
    }
    x.putImageData(im, 0, 0);
    return c.toDataURL();
  }
  const grain = grainURL(128, 0.03, 0x27);
  if (opts.page) {
    document.documentElement.style.background = COLOR.page + ' url(' + grain + ')';
    document.body.style.background = 'transparent';
  }
  body.style.backgroundImage =
    'linear-gradient(135deg, rgba(255,255,255,0.055) 0%, transparent 44%),' +
    'linear-gradient(115deg, transparent 22%, rgba(255,255,255,0.025) 36%, transparent 50%),' +
    'radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.30), transparent 62%),' +
    'url(' + grain + ')';

  // ---------- Audio ----------
  const audio = createAudio();
  if (still || recQ) audio.setEnabled(false);
  if (soundBtn) {
    on(soundBtn, 'click', () => {
      const next = !audio.isEnabled();
      audio.setEnabled(next);
      soundBtn.setAttribute('aria-pressed', String(next));
      soundBtn.innerHTML = 'Sound <b>' + (next ? 'On' : 'Off') + '</b>';
      if (next) audio.ensure();
    });
  }

  // ---------- WebGL2 setup (with graceful 2D fallback) ----------
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  let prog = null, vao = null, vbo = null, tex = null, uni = {};
  let ctx2d = null;
  const renderer = gl ? 'webgl2' : '2d-fallback';

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile error: ' + log);
    }
    return sh;
  }

  if (gl) {
    const vs = compile(gl.VERTEX_SHADER, VS_300);
    const fs = compile(gl.FRAGMENT_SHADER, FS_300);
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const names = ['uTex', 'uStage', 'uGroove', 'uDrop', 'uDropR', 'uStretch', 'uWobble2', 'uWobble3', 'uPhase', 'uPxPerU', 'uReduced'];
    for (const n of names) uni[n] = gl.getUniformLocation(prog, n);
  } else {
    ctx2d = canvas.getContext('2d');
  }

  const scaleCanvas = document.createElement('canvas');
  const scaleCtx = scaleCanvas.getContext('2d');

  // ---------- Layout state ----------
  let M = LAND;
  let k = 1;
  let dpr = 1;
  let pxPerU = 1;
  let isPort = false;

  function pillPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + r, r, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
  }

  function renderScaleTexture() {
    const sw = M.stage.w, sh = M.stage.h;
    const cw = Math.max(2, Math.round(sw * pxPerU));
    const ch = Math.max(2, Math.round(sh * pxPerU));
    if (scaleCanvas.width !== cw || scaleCanvas.height !== ch) {
      scaleCanvas.width = cw;
      scaleCanvas.height = ch;
    }
    const c = scaleCtx;
    c.clearRect(0, 0, cw, ch);

    const gx = (M.groove.cx - M.stage.x - M.groove.w / 2) * pxPerU;
    const gy = (M.groove.cy - M.stage.y - M.groove.h / 2) * pxPerU;
    const gw = M.groove.w * pxPerU;
    const gh = M.groove.h * pxPerU;
    const gr = M.groove.r * pxPerU;

    // Subtle outer machined chamfer
    c.save();
    pillPath(c, gx - pxPerU, gy - pxPerU, gw + 2 * pxPerU, gh + 2 * pxPerU, gr + pxPerU);
    const bevel = c.createLinearGradient(gx, gy, gx + gw * 0.3, gy + gh);
    bevel.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
    bevel.addColorStop(0.55, 'rgba(255, 255, 255, 0.035)');
    bevel.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
    c.strokeStyle = bevel;
    c.lineWidth = Math.max(2, Math.round(1.2 * pxPerU));
    c.stroke();
    c.restore();

    // Recessed obsidian pill channel fill
    c.save();
    pillPath(c, gx, gy, gw, gh, gr);
    c.clip();

    const floorGrad = c.createLinearGradient(gx, gy, gx, gy + gh);
    floorGrad.addColorStop(0, '#08090C');
    floorGrad.addColorStop(0.28, COLOR.groove);
    floorGrad.addColorStop(0.82, '#0F1116');
    floorGrad.addColorStop(1, '#12151B');
    c.fillStyle = floorGrad;
    c.fillRect(gx, gy, gw, gh);

    const topShad = c.createLinearGradient(gx, gy, gx, gy + 16 * pxPerU);
    topShad.addColorStop(0, 'rgba(0, 0, 0, 0.64)');
    topShad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = topShad;
    c.fillRect(gx, gy, gw, 16 * pxPerU);

    // Precision etched vernier scale (101 ticks: 0..100, tick width >= 2px)
    const x0 = (M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad) * pxPerU;
    const x1 = (M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad) * pxPerU;
    const cy = (M.groove.cy - M.stage.y) * pxPerU;

    const baseY = Math.round(cy + 9 * pxPerU);
    c.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    c.lineWidth = Math.max(2, Math.round(pxPerU * 0.75));
    c.beginPath();
    c.moveTo(x0, baseY);
    c.lineTo(x1, baseY);
    c.stroke();

    const majorW = Math.max(2, Math.round(pxPerU * 1.25));
    const minorW = Math.max(2, Math.round(pxPerU * 0.90));
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const isMajor = i % 10 === 0;
      const isMid = !isMajor && i % 5 === 0;
      const w = isMajor ? majorW : minorW;
      c.lineWidth = w;
      const x = Math.round(lerp(x0, x1, t)) + (w % 2 === 1 ? 0.5 : 0);

      const yTop = isMajor ? cy - 17 * pxPerU : isMid ? cy - 11.5 * pxPerU : cy - 6.5 * pxPerU;
      const yBot = isMajor ? cy + 9 * pxPerU : isMid ? cy + 9 * pxPerU : cy + 6.5 * pxPerU;

      if (isMajor) c.strokeStyle = 'rgba(170, 176, 188, 0.92)';
      else if (isMid) c.strokeStyle = 'rgba(136, 142, 152, 0.60)';
      else c.strokeStyle = 'rgba(112, 118, 128, 0.36)';

      c.beginPath();
      c.moveTo(x, yTop);
      c.lineTo(x, yBot);
      c.stroke();
    }

    // Tabular decade numerals (00, 10, ..., 100)
    const fontPx = Math.round((isPort ? 8.2 : 9.8) * pxPerU);
    c.font = '500 ' + fontPx + 'px "Inter Var", ui-sans-serif, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = COLOR.tick;
    const numY = cy + 21 * pxPerU;
    for (let i = 0; i <= 100; i += 10) {
      if (isPort && (i % 20 !== 0)) continue;
      const x = lerp(x0, x1, i / 100);
      const label = i < 10 ? '0' + i : String(i);
      c.fillText(label, x, numY);
    }

    // Machined inner rim highlight along lower edge
    pillPath(c, gx + 0.5 * pxPerU, gy + 0.5 * pxPerU, gw - pxPerU, gh - pxPerU, gr - 0.5 * pxPerU);
    const rimGrad = c.createLinearGradient(gx, gy, gx, gy + gh);
    rimGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    rimGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.025)');
    rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.13)');
    c.strokeStyle = rimGrad;
    c.lineWidth = Math.max(2, Math.round(pxPerU));
    c.stroke();
    c.restore();

    if (gl && tex) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scaleCanvas);
    }
  }

  function layout() {
    const W = host.clientWidth || window.innerWidth;
    const H = host.clientHeight || window.innerHeight;
    isPort = opts.card ? true : (H > W * 1.05 && W < 700);
    M = isPort ? PORT : LAND;

    if (opts.card) {
      k = Math.min((W * 0.88) / M.bw, (H * 0.78) / M.bh);
    } else if (isPort) {
      const padX = 16, padY = 58;
      k = Math.min((W - padX * 2) / M.bw, (H - padY * 2) / M.bh, 1.15);
    } else {
      // Landscape +18% scale-up so card occupies >= 55% of viewport height
      const padX = 36, padY = 48;
      const targetH = H * (opts.rec || opts.og ? 0.62 : 0.59);
      k = Math.min((W - padX * 2) / M.bw, Math.min(H - padY * 2, targetH) / M.bh, 1.78);
    }
    dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
    pxPerU = k * dpr;

    const bw = M.bw * k, bh = M.bh * k;
    const bx = (W - bw) / 2, by = (H - bh) / 2;
    body.style.left = bx + 'px';
    body.style.top = by + 'px';
    body.style.width = bw + 'px';
    body.style.height = bh + 'px';
    body.style.borderRadius = (M.br * k) + 'px';

    stage.style.left = (M.stage.x * k) + 'px';
    stage.style.top = (M.stage.y * k) + 'px';
    stage.style.width = (M.stage.w * k) + 'px';
    stage.style.height = (M.stage.h * k) + 'px';

    const gxCss = (M.groove.cx - M.stage.x - M.groove.w / 2) * k;
    const gyCss = (M.groove.cy - M.stage.y - M.groove.h / 2) * k;
    focusRing.style.left = (gxCss - 4) + 'px';
    focusRing.style.top = (gyCss - 4) + 'px';
    focusRing.style.width = (M.groove.w * k + 8) + 'px';
    focusRing.style.height = (M.groove.h * k + 8) + 'px';

    // Top row: minimal scene label (left) + live percentage readout (right)
    sceneEl.style.left = (M.edge * k) + 'px';
    sceneEl.style.top = ((M.headerY + 12) * k) + 'px';
    sceneEl.style.fontSize = Math.max(11, Math.round(12 * k)) + 'px';

    readout.style.right = (M.edge * k) + 'px';
    readout.style.top = (M.headerY * k) + 'px';
    readout.style.fontSize = Math.max(26, Math.round((isPort ? 32 : 36) * k)) + 'px';

    nameEl.style.left = (M.edge * k) + 'px';
    nameEl.style.bottom = (26 * k) + 'px';
    nameEl.style.fontSize = Math.max(17, Math.round((isPort ? 19 : 21) * k)) + 'px';

    noEl.style.right = (M.edge * k) + 'px';
    noEl.style.bottom = (29 * k) + 'px';
    noEl.style.fontSize = Math.max(11, Math.round(12.5 * k)) + 'px';

    hint.style.top = (by + bh + Math.max(18, 22 * k)) + 'px';

    const cw = Math.max(2, Math.round(M.stage.w * pxPerU));
    const ch = Math.max(2, Math.round(M.stage.h * pxPerU));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    if (gl) gl.viewport(0, 0, cw, ch);

    renderScaleTexture();
  }

  // ---------- Physics & Interaction State ----------
  let val = 63.0;
  let targetVal = 63.0;
  let vel = 0;
  let prevVel = 0;
  let stretch = 0;
  let stretchVel = 0;
  let w2 = 0, v2 = 0;
  let w3 = 0, v3 = 0;
  let phase = 0;
  let dragging = false;
  let dragOffsetVal = 0;
  let lastDecade = Math.round(val / 10);
  let userActive = false;
  let demoClock = 0;
  let lastReadoutStr = '';

  function valToStageX(v) {
    const x0 = M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad;
    const x1 = M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad;
    return lerp(x0, x1, clamp(v, 0, 100) / 100);
  }

  function clientXToVal(clientX) {
    const rect = stage.getBoundingClientRect();
    const x0 = (M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad) * k;
    const x1 = (M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad) * k;
    const localX = clientX - rect.left;
    return clamp(((localX - x0) / Math.max(x1 - x0, 1)) * 100, 0, 100);
  }

  function applyMagneticDetent(raw, speedNorm) {
    const nearest = Math.round(raw / 10) * 10;
    const d = raw - nearest;
    const fastFade = 1 - sstep(0.18, 0.75, speedNorm);
    const pull = -0.30 * d * Math.exp(-(d * d) / (2 * 0.85 * 0.85)) * fastFade;
    return clamp(raw + pull, 0, 100);
  }

  function exciteCapillary(impulse) {
    if (reduced) return;
    const imp = clamp(impulse, -2.4, 2.4);
    v2 += imp * 1.75;
    v3 -= imp * 1.25;
  }

  function stepPhysics(dt, isDemo) {
    const hDt = Math.min(dt, 0.033);
    if (isDemo) {
      demoClock = mod(demoClock + hDt, LOOP);
      targetVal = demoTarget(demoClock);
    }

    const prevVal = val;
    if (reduced) {
      val = targetVal;
      vel = 0;
      stretch = 0;
      w2 = v2 = w3 = v3 = 0;
    } else {
      // Spring follow & release: stiffness 260, damping 24, mass 1 (overshoot <= 6px)
      const kSp = dragging ? 420 : SPRING.stiffness;
      const dSp = dragging ? 38 : SPRING.damping;
      const accSp = (kSp * (targetVal - val) - dSp * vel) / SPRING.mass;
      vel += accSp * hDt;
      val = clamp(val + vel * hDt, 0, 100);
      if (Math.abs(val - targetVal) < 0.002 && Math.abs(vel) < 0.01 && !dragging) {
        val = targetVal;
        vel = 0;
      }

      const instVel = (val - prevVal) / Math.max(hDt, 0.001);
      const acc = (instVel - prevVel) / Math.max(hDt, 0.001);
      prevVel = instVel;

      // Velocity stretch (smooth spring, no waist pinch)
      const desiredStretch = clamp(instVel / 58, -1, 1);
      const sAcc = SPRING.stiffness * (desiredStretch - stretch) - SPRING.damping * stretchVel;
      stretchVel += sAcc * hDt;
      stretch = clamp(stretch + stretchVel * hDt, -1.0, 1.0);

      // Acceleration excites coupled capillary harmonics
      const accKick = clamp(-acc / 2500, -1.1, 1.1);
      v2 += accKick * 10.5 * hDt;
      v3 += accKick * 7.5 * hDt;

      const k2 = PHYSICS.wn2 * PHYSICS.wn2;
      const c2 = 2 * PHYSICS.zeta2 * PHYSICS.wn2;
      v2 += (-k2 * w2 - c2 * v2) * hDt;
      w2 = clamp(w2 + v2 * hDt, -0.08, 0.08);

      const k3 = PHYSICS.wn3 * PHYSICS.wn3;
      const c3 = 2 * PHYSICS.zeta3 * PHYSICS.wn3;
      v3 += (-k3 * w3 - c3 * v3 + 110 * w2) * hDt;
      w3 = clamp(w3 + v3 * hDt, -0.048, 0.048);

      phase += hDt * 18.0;
    }

    const curDecade = Math.round(val / 10);
    if (curDecade !== lastDecade) {
      const crossedVal = (curDecade > lastDecade ? curDecade : lastDecade) * 10;
      if (Math.abs(val - crossedVal) < 3.5) {
        exciteCapillary(vel >= 0 ? 0.50 : -0.50);
        if (!isDemo && !still) audio.playWobble(0.45);
      }
      lastDecade = curDecade;
    }

    if (!isDemo && !still) {
      audio.setGlide(dragging ? clamp(Math.abs(vel) / 65, 0, 1) : 0);
    }
  }

  // Pre-roll 2 full 7.50s cycles for ?demo / ?rec so t=0 and t=7.50 are pixel-identical
  function resetAndRollDemo(t) {
    userActive = false;
    dragging = false;
    demoClock = 0;
    val = demoTarget(0);
    targetVal = val;
    vel = 0; prevVel = 0; stretch = 0; stretchVel = 0;
    w2 = 0; v2 = 0; w3 = 0; v3 = 0; phase = 0;
    lastDecade = Math.round(val / 10);
    const total = LOOP * 2 + mod(t, LOOP);
    const steps = Math.round(total * 120);
    for (let i = 0; i < steps; i++) stepPhysics(1 / 120, true);
  }

  if (demoQ && !reduced) {
    resetAndRollDemo(0);
  } else if (still) {
    // Still poster (?og / ?card): frame 0 focal visual
    resetAndRollDemo(0);
  }

  // ---------- Rendering ----------
  function draw2DFallback(dropX, dropY) {
    const c = ctx2d;
    if (!c) return;
    const cw = canvas.width, ch = canvas.height;
    c.clearRect(0, 0, cw, ch);
    c.drawImage(scaleCanvas, 0, 0);

    const cx = dropX * pxPerU;
    const cy = dropY * pxPerU;
    const r = M.dropR * pxPerU;

    const cg = c.createRadialGradient(cx + 0.55 * r, cy + 0.42 * r, r * 0.06, cx + 0.55 * r, cy + 0.42 * r, r * 0.92);
    cg.addColorStop(0, 'rgba(255, 245, 230, 0.40)');
    cg.addColorStop(0.5, 'rgba(255, 230, 198, 0.14)');
    cg.addColorStop(1, 'rgba(255, 230, 198, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(cx + 0.55 * r, cy + 0.42 * r, r * 0.92, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = COLOR.amber;
    c.lineWidth = Math.max(2, Math.round(pxPerU));
    c.beginPath();
    c.moveTo(cx, cy - 20 * pxPerU);
    c.lineTo(cx, cy + 20 * pxPerU);
    c.stroke();

    c.save();
    c.beginPath();
    c.ellipse(cx, cy, r * (1 + Math.abs(stretch) * 0.12), r * (1 - Math.abs(stretch) * 0.04), 0, 0, Math.PI * 2);
    c.clip();
    c.translate(cx, cy);
    c.scale(1.36, 1.36);
    c.translate(-cx, -cy);
    c.drawImage(scaleCanvas, 0, 0);
    c.restore();

    c.save();
    c.beginPath();
    c.ellipse(cx, cy, r * (1 + Math.abs(stretch) * 0.12), r * (1 - Math.abs(stretch) * 0.04), 0, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    c.lineWidth = Math.max(2, Math.round(1.6 * pxPerU));
    c.stroke();
    c.restore();
  }

  function formatPct(v) {
    const n = clamp(Math.round(v), 0, 100);
    return n < 10 ? '0' + n : String(n);
  }

  function render() {
    const dropX = valToStageX(val);
    const dropY = M.groove.cy - M.stage.y;

    const rStr = formatPct(val);
    if (rStr !== lastReadoutStr) {
      lastReadoutStr = rStr;
      readoutNum.nodeValue = rStr;
      stage.setAttribute('aria-valuenow', rStr);
    }

    if (gl && prog) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uni.uTex, 0);
      gl.uniform2f(uni.uStage, M.stage.w, M.stage.h);
      gl.uniform4f(uni.uGroove, M.groove.cx - M.stage.x, M.groove.cy - M.stage.y, M.groove.w / 2, M.groove.r);
      gl.uniform2f(uni.uDrop, dropX, dropY);
      gl.uniform1f(uni.uDropR, M.dropR);
      gl.uniform1f(uni.uStretch, stretch);
      gl.uniform1f(uni.uWobble2, w2);
      gl.uniform1f(uni.uWobble3, w3);
      gl.uniform1f(uni.uPhase, phase);
      gl.uniform1f(uni.uPxPerU, pxPerU);
      gl.uniform1f(uni.uReduced, reduced ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    } else {
      draw2DFallback(dropX, dropY);
    }
  }

  // ---------- Pointer & Keyboard Events ----------
  function hideHint() {
    if (!userActive) {
      userActive = true;
      hint.style.opacity = '0';
    }
  }

  on(stage, 'pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    stage.focus({ preventScroll: true });
    audio.ensure();
    hideHint();
    dragging = true;

    const pointerVal = clientXToVal(e.clientX);
    if (Math.abs(pointerVal - val) < 9.5) {
      dragOffsetVal = val - pointerVal;
    } else {
      dragOffsetVal = 0;
      targetVal = applyMagneticDetent(pointerVal, 0.5);
      exciteCapillary(pointerVal > val ? 1.05 : -1.05);
    }
  });

  on(stage, 'pointermove', (e) => {
    if (!dragging) return;
    const raw = clamp(clientXToVal(e.clientX) + dragOffsetVal, 0, 100);
    const speedNorm = clamp(Math.abs(vel) / 60, 0, 1);
    targetVal = applyMagneticDetent(raw, speedNorm);
  });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    // Carry gentle release velocity (overshoot capped <= 6px -> ~1.1 value units)
    const releaseNudge = clamp(vel * 0.032, -1.1, 1.1);
    targetVal = clamp(targetVal + releaseNudge, 0, 100);
    exciteCapillary(clamp(vel / 48, -1.6, 1.6));
    if (!still) audio.playWobble(clamp(Math.abs(vel) / 55, 0.35, 1.0));
  }

  on(stage, 'pointerup', endDrag);
  on(stage, 'pointercancel', endDrag);

  on(stage, 'keydown', (e) => {
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = e.shiftKey ? 10 : 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = e.shiftKey ? -10 : -1;
    else if (e.key === 'PageUp') delta = 10;
    else if (e.key === 'PageDown') delta = -10;
    else if (e.key === 'Home') delta = -100;
    else if (e.key === 'End') delta = 100;
    else return;

    e.preventDefault();
    audio.ensure();
    hideHint();
    const next = clamp(Math.round(targetVal + delta), 0, 100);
    if (next !== targetVal) {
      targetVal = next;
      exciteCapillary(delta > 0 ? 1.1 : -1.1);
      if (!still) audio.playWobble(0.7);
    }
  });

  on(window, 'resize', () => { layout(); render(); });

  // ---------- Loop ----------
  let rafId = 0;
  let lastT = performance.now();

  function tick(now) {
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const isDemo = demoQ && !userActive && !dragging;
    stepPhysics(dt, isDemo);
    render();
    if (!still) rafId = requestAnimationFrame(tick);
  }

  layout();
  render();
  fontReady.then(() => {
    renderScaleTexture();
    render();
    root.classList.add('dr-in');
  });
  // In ?rec mode, also run rAF unless driven deterministically by setDemoTime
  if (!still) rafId = requestAnimationFrame(tick);

  return {
    renderer,
    getState: () => ({ val, targetVal, vel, stretch, w2, w3, demoClock, renderer }),
    setDemoTime: (t) => {
      cancelAnimationFrame(rafId);
      rafId = 0;
      resetAndRollDemo(t);
      render();
    },
    setValue: (v, stretchOverride) => {
      userActive = true;
      val = targetVal = clamp(v, 0, 100);
      if (typeof stretchOverride === 'number') stretch = clamp(stretchOverride, -1, 1);
      render();
    },
    destroy: () => {
      cancelAnimationFrame(rafId);
      for (const fn of offs) fn();
      if (gl) {
        if (tex) gl.deleteTexture(tex);
        if (vbo) gl.deleteBuffer(vbo);
        if (vao) gl.deleteVertexArray(vao);
        if (prog) gl.deleteProgram(prog);
      }
      audio.dispose();
    },
  };
}
