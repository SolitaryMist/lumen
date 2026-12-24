// Lumen 024 · Drop — a refractive water droplet that magnifies the scale beneath it.
// WebGL2 fragment shader with Snell's law refraction (IOR 1.333), grazing chromatic dispersion,
// real-time 135° caustic projection, asymmetric velocity teardrop deformation, and coupled
// 2nd/3rd harmonic capillary oscillations.

// ---------- constants (024 design spec) ----------
export const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  stage: { x: 24, y: 140, w: 672, h: 196 },
  groove: { cx: 360, cy: 232, w: 520, h: 72, r: 36, pad: 44 },
  dropR: 30,
  readoutY: 88,
};

export const PORT = {
  bw: 360, bh: 480, br: 24, edge: 24,
  stage: { x: 12, y: 168, w: 336, h: 196 },
  groove: { cx: 180, cy: 260, w: 280, h: 72, r: 36, pad: 34 },
  dropR: 28,
  readoutY: 112,
};

export const COLOR = {
  page: '#0B0B0C',
  body: '#16171A',
  groove: '#0D0E11',
  text: '#E8E6E1',
  muted: '#8A8A8A',
  tick: '#6A6E76',
  status: '#4B4E54',
  amber: '#FFB547',
};

export const PHYSICS = {
  wn2: 54,     // 2nd harmonic natural frequency (rad/s)
  zeta2: 0.28, // 2nd harmonic damping ratio (~420ms settle)
  wn3: 86,     // 3rd harmonic natural frequency (rad/s)
  zeta3: 0.30, // 3rd harmonic damping ratio
  maxStretch: 0.38, // aspect in [1.0, 1.38]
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

float sdPill(vec2 p, vec2 c, float halfW, float r) {
  vec2 q = p - c;
  float straight = max(halfW - r, 0.0);
  q.x = max(abs(q.x) - straight, 0.0);
  return length(q) - r;
}

// Compute normalized radial coordinate rho for the deformed capillary droplet
float dropRho(vec2 p) {
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float spd = abs(s);
  float dir = s >= 0.0 ? 1.0 : -1.0;
  float lx = p.x * dir; // >0 leading front, <0 trailing rear

  // Leading front rounds slightly; trailing rear elongates into a teardrop tail (aspect up to 1.38)
  float frontMix = smoothstep(-0.35 * uDropR, 0.35 * uDropR, lx);
  float sx = mix(1.0 + 0.38 * spd, 1.0 - 0.07 * spd, frontMix);
  float tailT = smoothstep(0.0, 1.25 * uDropR, -lx);
  float frontT = smoothstep(0.0, uDropR, lx);
  float sy = 1.0 - 0.14 * spd * tailT + 0.045 * spd * frontT;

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
  float frontLift = 1.0 + 0.11 * spd * smoothstep(-0.45 * uDropR, 0.65 * uDropR, p.x * dir);
  float h0 = 0.62 * uDropR * frontLift;
  return h0 * pow(max(0.0, 1.0 - rho * rho), 0.56);
}

// Precision amber hairline indicator on the groove floor directly at droplet center axis
vec3 applyHairline(vec3 col, vec2 pt, float grooveMask) {
  float dx = abs(pt.x - uDrop.x);
  float dy = abs(pt.y - uGroove.y);
  float band = 1.0 - smoothstep(17.0, 22.0, dy);
  float line = (1.0 - smoothstep(0.22, 0.68, dx)) * band * grooveMask;
  float halo = exp(-(dx * dx) / 4.2) * band * grooveMask * 0.09;
  vec3 amber = vec3(1.0, 0.7098, 0.2784);
  col = mix(col, amber, line * 0.85);
  col += amber * halo;
  return col;
}

void main() {
  // Stage coordinates in body units (y down)
  vec2 pt = vec2(vUv.x * uStage.x, (1.0 - vUv.y) * uStage.y);
  vec2 texUv = vec2(vUv.x, vUv.y);
  vec4 baseSample = texture(uTex, texUv);

  float gSd = sdPill(pt, uGroove.xy, uGroove.z, uGroove.w);
  float aaU = 1.0 / max(uPxPerU, 1.0);
  float grooveMask = 1.0 - smoothstep(-aaU, aaU, gSd);

  vec3 floorCol = baseSample.rgb;
  float outAlpha = baseSample.a;

  // Apply precision amber hairline on the floor
  floorCol = applyHairline(floorCol, pt, grooveMask);

  vec2 p = pt - uDrop;
  float rho = dropRho(p);

  // ---------- Contact shadow on obsidian groove floor ----------
  vec2 pShad = p - vec2(2.6, 3.2);
  float rhoShad = dropRho(pShad * 0.97);
  float shadMask = (1.0 - smoothstep(0.72, 1.24, rhoShad)) * grooveMask;
  floorCol *= 1.0 - 0.56 * shadMask;

  // ---------- Real-time 135° Caustic Light Patch on dark channel floor ----------
  // Key light enters from top-left (-0.56, -0.56, 0.61) and focuses below-right (+x, +y)
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float w2 = uWobble2 * (1.0 - uReduced);
  float w3 = uWobble3 * (1.0 - uReduced);

  vec2 cOff = vec2(
    0.72 * uDropR - s * 7.5 + w2 * 24.0,
    0.42 * uDropR - w2 * 14.0 + w3 * 18.0
  );
  vec2 pc = p - cOff;
  // Rotate into light-axis frame (u along +135° ray, v transverse)
  float cu = (pc.x + pc.y) * 0.70710678;
  float cv = (-pc.x + pc.y) * 0.70710678;
  // Stretch caustic smoothly with velocity and capillary wobble
  cu /= (1.0 + 0.26 * abs(s) + 0.9 * w2);
  cv /= (1.0 - 0.10 * abs(s) - 0.6 * w2);

  float cAng = atan(cv, cu);
  float cRipple = 1.0 + 1.8 * w2 * cos(2.0 * cAng) + 2.2 * w3 * sin(3.0 * cAng + uPhase);

  // Soft focused caustic glow + crisp curved crescent caustic arc on the dark obsidian floor
  float cCore = exp(-(cu * cu) / (2.0 * pow(0.36 * uDropR, 2.0)) - (cv * cv) / (2.0 * pow(0.52 * uDropR, 2.0)));
  float arcR = length(vec2(cu * 1.24 + 0.16 * uDropR, cv * 0.80));
  float arcBand = exp(-pow((arcR - 0.38 * uDropR) / (0.088 * uDropR), 2.0));
  float arcWindow = smoothstep(-0.28 * uDropR, 0.18 * uDropR, cu);
  float cArc = arcBand * arcWindow;

  float causticStrength = (cCore * 0.40 + cArc * 0.72) * clamp(cRipple, 0.65, 1.45) * grooveMask;
  float innerSoft = 1.0 - smoothstep(-5.0, 0.5, gSd);
  causticStrength *= innerSoft;

  vec3 causticWarm = vec3(1.0, 0.91, 0.76);
  vec3 causticAmber = vec3(1.0, 0.7098, 0.2784);
  vec3 causticCol = mix(causticAmber, causticWarm, clamp(cArc * 1.15 + cCore * 0.45, 0.0, 1.0));
  floorCol += causticCol * causticStrength * 0.66;

  // ---------- Refractive Water Droplet (Snell's Law, IOR 1.333) ----------
  float edgeAA = max(1.15 * aaU / uDropR, 0.012);
  float dropMask = 1.0 - smoothstep(1.0 - edgeAA, 1.0 + edgeAA, rho);

  if (dropMask > 0.001) {
    // Evaluate surface normal via central finite differences of deformed height field
    float eps = 0.38;
    float hx1 = dropHeight(p + vec2(eps, 0.0));
    float hx0 = dropHeight(p - vec2(eps, 0.0));
    float hy1 = dropHeight(p + vec2(0.0, eps));
    float hy0 = dropHeight(p - vec2(0.0, eps));
    vec2 grad = vec2(hx1 - hx0, hy1 - hy0) / (2.0 * eps);
    // Stabilize grazing gradient at the silhouette rim
    float gradLen = length(grad);
    float maxGrad = 2.6;
    if (gradLen > maxGrad) grad *= maxGrad / gradLen;

    vec3 N = normalize(vec3(-grad.x, -grad.y, 1.0));
    vec3 I = vec3(0.0, 0.0, -1.0); // overhead view ray pointing down into floor
    vec3 V = vec3(0.0, 0.0, 1.0);  // view vector toward viewer

    float h = dropHeight(p);
    // True Snell's law refraction for R / G / B (IOR 1.331 / 1.333 / 1.336)
    vec3 tR = refract(I, N, 1.0 / 1.331);
    vec3 tG = refract(I, N, 1.0 / 1.333);
    vec3 tB = refract(I, N, 1.0 / 1.336);

    // Calibrated optical depth for ~1.35x center magnification + authentic pincushion rim warp
    float optH = h * 1.48;
    vec2 offG = (tG.xy / max(abs(tG.z), 0.18)) * optH;
    vec2 offR = (tR.xy / max(abs(tR.z), 0.18)) * optH;
    vec2 offB = (tB.xy / max(abs(tB.z), 0.18)) * optH;

    // Subtle chromatic dispersion confined strictly to grazing meniscus rim
    float disp = smoothstep(0.58, 0.96, rho);
    vec2 ptR = pt + mix(offG, offR, disp);
    vec2 ptG = pt + offG;
    vec2 ptB = pt + mix(offG, offB, disp);

    vec2 uvR = clamp(vec2(ptR.x / uStage.x, 1.0 - ptR.y / uStage.y), 0.001, 0.999);
    vec2 uvG = clamp(vec2(ptG.x / uStage.x, 1.0 - ptG.y / uStage.y), 0.001, 0.999);
    vec2 uvB = clamp(vec2(ptB.x / uStage.x, 1.0 - ptB.y / uStage.y), 0.001, 0.999);

    vec3 refr;
    refr.r = texture(uTex, uvR).r;
    refr.g = texture(uTex, uvG).g;
    refr.b = texture(uTex, uvB).b;

    // Refracted precision amber hairline through the dome
    float gMaskG = 1.0 - smoothstep(-aaU, aaU, sdPill(ptG, uGroove.xy, uGroove.z, uGroove.w));
    refr = applyHairline(refr, ptG, gMaskG);

    // Subtle optical crystal clarity boost inside the water dome
    refr = refr * vec3(1.03, 1.05, 1.08) + vec3(0.010, 0.013, 0.017) * (1.0 - rho * 0.6);

    // Subtle internal warm caustic glow near the lower-right inner meniscus
    vec3 L = normalize(vec3(-0.56, -0.56, 0.61)); // 135° top-left key light
    vec2 pNorm = normalize(p + vec2(0.0001));
    float oppSide = clamp(dot(pNorm, normalize(vec2(0.72, 0.69))), 0.0, 1.0);
    float innerCaustic = pow(oppSide, 2.4) * smoothstep(0.45, 0.90, rho) * (1.0 - smoothstep(0.92, 1.0, rho));
    refr += mix(causticAmber, causticWarm, 0.65) * innerCaustic * 0.42;

    // Fresnel & dark meniscus rim separation
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.4);
    float darkRim = smoothstep(0.74, 0.96, rho) * (1.0 - smoothstep(0.96, 1.0, rho));
    refr *= 1.0 - 0.52 * darkRim;

    // Subtle dark-studio environment reflection via Fresnel
    vec3 envTop = vec3(0.72, 0.78, 0.86);
    vec3 envLow = vec3(0.04, 0.045, 0.055);
    float envSide = smoothstep(-0.3, 0.85, dot(N.xy, normalize(vec2(-0.7, -0.7))));
    vec3 envCol = mix(envLow, envTop, envSide * 0.65);
    vec3 dropCol = mix(refr, envCol, fresnel * 0.55);

    // Elegant curved top-left studio softbox crescent highlight (keeps interior crystal clear)
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float topLeftArc = pow(clamp(dot(pNorm, normalize(vec2(-0.70, -0.71))), 0.0, 1.0), 3.6);
    float crescentBand = exp(-pow((rho - 0.64) / 0.105, 2.0));
    float softbox = topLeftArc * crescentBand * 0.72;
    float specCore = pow(NdotH, 320.0) * 0.82;
    float specBroad = pow(NdotH, 36.0) * 0.09;

    // Razor-thin grazing rim glint on upper-left meniscus + tiny warm internal bounce lower-right
    float topLeftRim = pow(clamp(dot(pNorm, normalize(vec2(-0.72, -0.69))), 0.0, 1.0), 2.2);
    float rimGlint = topLeftRim * smoothstep(0.86, 0.95, rho) * (1.0 - smoothstep(0.965, 1.0, rho)) * 0.62;

    vec3 L2 = normalize(vec3(0.58, 0.58, 0.56));
    vec3 H2 = normalize(L2 + V);
    float secGlint = pow(max(dot(N, H2), 0.0), 180.0) * 0.36;

    dropCol += vec3(0.97, 0.988, 1.0) * (softbox + specCore + specBroad + rimGlint);
    dropCol += causticWarm * secGlint;

    floorCol = mix(floorCol, dropCol, dropMask);
    outAlpha = max(outAlpha, dropMask);
  }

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
      master.gain.value = 0.085; // ~ -21.4 dBFS ceiling into limiter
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
    const r = xorshift(0x024D);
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

  // Delicate low-volume resonant droplet wobble tone (320Hz -> 480Hz, sine + soft LP)
  function playWobble(intensity = 1.0) {
    if (!ensure()) return;
    const now = ctx.currentTime;
    const amp = clamp(intensity, 0.25, 1.0) * 0.36;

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
    if (master && ctx) master.gain.setTargetAtTime(enabled ? 0.085 : 0.0001, ctx.currentTime, 0.02);
  }

  function dispose() {
    if (ctx) { ctx.close().catch(() => {}); ctx = null; }
  }

  return { ensure, setGlide, playWobble, setEnabled, dispose, isEnabled: () => enabled };
}

// ---------- ?demo Seamless 7.5s Trajectory ----------
// 0.0-1.8s: 38 -> 74 | 1.8-2.6s: settle at 74 | 2.6-4.8s: 74 -> 20 | 4.8-5.3s: brief settle | 5.3-7.5s: 20 -> 38
function demoTarget(t) {
  const s = mod(t, LOOP);
  if (s < 1.8) {
    const u = s / 1.8;
    // brisk glide right
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    return lerp(38.0, 74.0, e);
  }
  if (s < 2.6) return 74.0;
  if (s < 4.8) {
    const u = (s - 2.6) / 2.2;
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    return lerp(74.0, 20.0, e);
  }
  if (s < 5.35) return 20.0;
  const u = (s - 5.35) / (LOOP - 5.35);
  const e = sstep(0, 1, u);
  return lerp(20.0, 38.0, e);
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
        document.fonts.load('500 36px "Inter Var"'),
        document.fonts.load('500 13px "Inter Var"'),
      ]).catch(() => {});
    }
  } catch (e) {}

  const css = document.createElement('style');
  css.textContent =
    '.dr{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.dr.dr-in{opacity:1}' +
    '.dr-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.62),0 24px 48px -18px rgba(0,0,0,.72),0 2px 6px rgba(0,0,0,.42)}' +
    '.dr-stage{position:absolute;touch-action:none;outline:none}' +
    '.dr-stage:focus-visible .dr-focus{opacity:1}' +
    '.dr-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}' +
    '.dr-focus{position:absolute;border-radius:999px;box-shadow:0 0 0 2px rgba(232,230,225,.55);opacity:0;pointer-events:none;transition:opacity 120ms ease}' +
    '.dr-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1;font-variant-numeric:tabular-nums}' +
    '.dr-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
    '.dr-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.dr-no{font-size:13px;color:' + COLOR.muted + '}' +
    '.dr-readout{left:50%;transform:translateX(-50%);font-weight:500;letter-spacing:-0.035em;color:' + COLOR.text + '}' +
    '.dr-pip{position:absolute;width:2px;height:6px;margin-left:-1px;border-radius:1px;background:' + COLOR.amber + ';opacity:.92;pointer-events:none}' +
    '.dr-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.status + ';transition:background 180ms ease,box-shadow 180ms ease}' +
    '.dr-status.on{background:' + COLOR.amber + ';box-shadow:0 0 8px rgba(255,181,71,.45)}' +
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
  stage.setAttribute('aria-label', 'Drop refractive scale');
  stage.setAttribute('aria-valuemin', '0');
  stage.setAttribute('aria-valuemax', '100');
  stage.setAttribute('aria-valuenow', '38.0');

  const canvas = document.createElement('canvas');
  canvas.className = 'dr-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  stage.appendChild(canvas);

  const focusRing = mk('dr-focus', stage);
  const pip = mk('dr-pip', stage);

  const brand = mk('dr-t dr-brand', body, 'LUMEN');
  const status = mk('dr-status', body);
  const readout = mk('dr-t dr-readout', body, '38.0');
  const nameEl = mk('dr-t dr-name', body, 'Drop');
  const noEl = mk('dr-t dr-no', body, 'N\u00BA 024');
  const hint = mk('dr-hint', root, 'Drag the droplet along the scale');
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
  const grain = grainURL(128, 0.03, 0x24);
  if (opts.page) {
    document.documentElement.style.background = COLOR.page + ' url(' + grain + ')';
    document.body.style.background = 'transparent';
  }
  body.style.backgroundImage =
    'linear-gradient(135deg, rgba(255,255,255,0.052) 0%, transparent 42%),' +
    'linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.028) 34%, transparent 48%),' +
    'radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.26), transparent 60%),' +
    'url(' + grain + ')';

  // ---------- Audio ----------
  const audio = createAudio();
  if (still) audio.setEnabled(false);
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
  let prog = null, vao = null, tex = null, uni = {};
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
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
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

  // Offscreen 2D canvas for the machined groove + precision etched vernier scale
  const scaleCanvas = document.createElement('canvas');
  const scaleCtx = scaleCanvas.getContext('2d');

  // ---------- Layout state ----------
  let M = LAND;
  let k = 1;       // CSS px per body unit
  let dpr = 1;
  let pxPerU = 1;  // device px per body unit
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

    // Subtle outer machined chamfer around the recessed pill groove
    c.save();
    pillPath(c, gx - pxPerU, gy - pxPerU, gw + 2 * pxPerU, gh + 2 * pxPerU, gr + pxPerU);
    const bevel = c.createLinearGradient(gx, gy, gx + gw * 0.3, gy + gh);
    bevel.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    bevel.addColorStop(0.55, 'rgba(255, 255, 255, 0.03)');
    bevel.addColorStop(1, 'rgba(255, 255, 255, 0.11)');
    c.strokeStyle = bevel;
    c.lineWidth = Math.max(1, 1.15 * pxPerU);
    c.stroke();
    c.restore();

    // Recessed obsidian pill channel fill
    c.save();
    pillPath(c, gx, gy, gw, gh, gr);
    c.clip();

    const floorGrad = c.createLinearGradient(gx, gy, gx, gy + gh);
    floorGrad.addColorStop(0, '#090A0D');
    floorGrad.addColorStop(0.28, COLOR.groove);
    floorGrad.addColorStop(0.82, '#0F1115');
    floorGrad.addColorStop(1, '#121419');
    c.fillStyle = floorGrad;
    c.fillRect(gx, gy, gw, gh);

    // Subtle recessed top-left cast shadow inside groove
    const topShad = c.createLinearGradient(gx, gy, gx, gy + 16 * pxPerU);
    topShad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    topShad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = topShad;
    c.fillRect(gx, gy, gw, 16 * pxPerU);

    // Precision Etched Vernier Scale (101 ticks: 0..100)
    const x0 = (M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad) * pxPerU;
    const x1 = (M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad) * pxPerU;
    const cy = (M.groove.cy - M.stage.y) * pxPerU;

    // Fine horizontal baseline hairline
    const baseY = Math.round(cy + 8 * pxPerU) + 0.5;
    c.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0, baseY);
    c.lineTo(x1, baseY);
    c.stroke();

    // Ticks aligned to device pixels
    const tickW = Math.max(1, Math.round(pxPerU * 0.72));
    c.lineWidth = tickW;
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const x = Math.round(lerp(x0, x1, t)) + (tickW % 2 === 1 ? 0.5 : 0);
      const isMajor = i % 10 === 0;
      const isMid = !isMajor && i % 5 === 0;

      const yTop = isMajor ? cy - 16 * pxPerU : isMid ? cy - 11 * pxPerU : cy - 6.5 * pxPerU;
      const yBot = isMajor ? cy + 8 * pxPerU : isMid ? cy + 8 * pxPerU : cy + 6.5 * pxPerU;

      if (isMajor) c.strokeStyle = 'rgba(154, 160, 170, 0.88)';
      else if (isMid) c.strokeStyle = 'rgba(126, 131, 140, 0.56)';
      else c.strokeStyle = 'rgba(106, 110, 118, 0.34)';

      c.beginPath();
      c.moveTo(x, yTop);
      c.lineTo(x, yBot);
      c.stroke();
    }

    // Tabular decade numerals (00, 10, ..., 100)
    const fontPx = Math.round((isPort ? 7.6 : 9.4) * pxPerU);
    c.font = '500 ' + fontPx + 'px "Inter Var", ui-sans-serif, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = COLOR.tick;
    const numY = cy + 20 * pxPerU;
    for (let i = 0; i <= 100; i += 10) {
      if (isPort && i % 20 !== 0) continue; // keep portrait numerals crisp and uncrowded
      const x = lerp(x0, x1, i / 100);
      const label = i < 10 ? '0' + i : String(i);
      c.fillText(label, x, numY);
    }

    // Machined 1u inner rim highlight along the lower edge
    pillPath(c, gx + 0.5 * pxPerU, gy + 0.5 * pxPerU, gw - pxPerU, gh - pxPerU, gr - 0.5 * pxPerU);
    const rimGrad = c.createLinearGradient(gx, gy, gx, gy + gh);
    rimGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    rimGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
    rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
    c.strokeStyle = rimGrad;
    c.lineWidth = Math.max(1, pxPerU);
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

    const padX = opts.card ? 0 : (isPort ? 16 : 36);
    const padY = opts.card ? 0 : (isPort ? 44 : 52);
    k = Math.min((W - padX * 2) / M.bw, (H - padY * 2) / M.bh, isPort ? 1.15 : 1.18);
    if (opts.card) k = Math.min(W / M.bw, H / M.bh);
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

    pip.style.top = (gyCss - 10 * k) + 'px';
    pip.style.height = Math.max(4, Math.round(6 * k)) + 'px';

    brand.style.left = (M.edge * k) + 'px';
    brand.style.top = (24 * k) + 'px';
    brand.style.fontSize = Math.max(11, Math.round(13 * k)) + 'px';

    status.style.left = ((M.bw - M.edge - 4) * k) + 'px';
    status.style.top = (30 * k) + 'px';

    readout.style.top = (M.readoutY * k) + 'px';
    readout.style.fontSize = Math.max(28, Math.round(36 * k)) + 'px';

    nameEl.style.left = (M.edge * k) + 'px';
    nameEl.style.bottom = (24 * k) + 'px';
    nameEl.style.fontSize = Math.max(18, Math.round((isPort ? 20 : 22) * k)) + 'px';

    noEl.style.right = (M.edge * k) + 'px';
    noEl.style.bottom = (27 * k) + 'px';
    noEl.style.fontSize = Math.max(11, Math.round(13 * k)) + 'px';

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
  let val = 38.0;           // current rendered value in [0, 100]
  let targetVal = 38.0;     // desired value
  let vel = 0;              // value units / sec
  let prevVel = 0;
  let stretch = 0;          // smoothed signed velocity [-1, 1]
  let stretchVel = 0;
  let w2 = 0, v2 = 0;       // 2nd harmonic capillary oscillator
  let w3 = 0, v3 = 0;       // 3rd harmonic capillary oscillator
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

  // Subtle magnetic micro-detents at every 10th major mark (0, 10, ..., 100)
  function applyMagneticDetent(raw, speedNorm) {
    const nearest = Math.round(raw / 10) * 10;
    const d = raw - nearest;
    const fastFade = 1 - sstep(0.18, 0.75, speedNorm);
    const pull = -0.30 * d * Math.exp(-(d * d) / (2 * 0.85 * 0.85)) * fastFade;
    return clamp(raw + pull, 0, 100);
  }

  function exciteCapillary(impulse) {
    if (reduced) return;
    const imp = clamp(impulse, -2.6, 2.6);
    v2 += imp * 1.9;
    v3 -= imp * 1.35;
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
      // Responsive tracking: 1:1 while dragging, smooth arrival when released/keyboard/demo
      const follow = dragging ? 42 : (isDemo ? 32 : 24);
      const alpha = 1 - Math.exp(-follow * hDt);
      val = lerp(val, targetVal, alpha);
      if (Math.abs(val - targetVal) < 0.002 && !dragging) val = targetVal;

      vel = (val - prevVal) / Math.max(hDt, 0.001);
      const acc = (vel - prevVel) / Math.max(hDt, 0.001);
      prevVel = vel;

      // Normalize velocity to [-1, 1] for teardrop stretch (full stretch around ~65 units/s)
      const desiredStretch = clamp(vel / 62, -1, 1);
      const sk = 260, sd = 26;
      const sAcc = sk * (desiredStretch - stretch) - sd * stretchVel;
      stretchVel += sAcc * hDt;
      stretch = clamp(stretch + stretchVel * hDt, -1.0, 1.0);

      // Acceleration excites coupled capillary harmonics
      const accKick = clamp(-acc / 2400, -1.2, 1.2);
      v2 += accKick * 12.0 * hDt;
      v3 += accKick * 8.5 * hDt;

      // 2nd harmonic damped oscillator (wn = 54, zeta = 0.28 -> ~420ms settle)
      const k2 = PHYSICS.wn2 * PHYSICS.wn2;
      const c2 = 2 * PHYSICS.zeta2 * PHYSICS.wn2;
      const a2 = -k2 * w2 - c2 * v2;
      v2 += a2 * hDt;
      w2 = clamp(w2 + v2 * hDt, -0.095, 0.095);

      // 3rd harmonic damped oscillator (wn = 86, zeta = 0.30)
      const k3 = PHYSICS.wn3 * PHYSICS.wn3;
      const c3 = 2 * PHYSICS.zeta3 * PHYSICS.wn3;
      const a3 = -k3 * w3 - c3 * v3 + 120 * w2;
      v3 += a3 * hDt;
      w3 = clamp(w3 + v3 * hDt, -0.055, 0.055);

      phase += hDt * 18.0;
    }

    // Major decade crossing feedback
    const curDecade = Math.round(val / 10);
    if (curDecade !== lastDecade) {
      const crossedVal = (curDecade > lastDecade ? curDecade : lastDecade) * 10;
      if (Math.abs(val - crossedVal) < 3.5) {
        exciteCapillary(vel >= 0 ? 0.55 : -0.55);
        if (!isDemo && !still) audio.playWobble(0.45);
      }
      lastDecade = curDecade;
    }

    if (!isDemo && !still) {
      audio.setGlide(dragging ? clamp(Math.abs(vel) / 65, 0, 1) : 0);
    }
  }

  // Pre-roll one full 7.5s cycle for ?demo so frame 0 has exact seamless residual capillary shimmer
  if (demoQ && !reduced) {
    const steps = Math.round(LOOP * 120);
    for (let i = 0; i < steps; i++) stepPhysics(1 / 120, true);
    demoClock = 0;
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

    // Caustic bright patch below-right
    const cg = c.createRadialGradient(cx + 0.55 * r, cy + 0.45 * r, r * 0.06, cx + 0.55 * r, cy + 0.45 * r, r * 0.9);
    cg.addColorStop(0, 'rgba(255, 224, 178, 0.36)');
    cg.addColorStop(0.5, 'rgba(255, 181, 71, 0.14)');
    cg.addColorStop(1, 'rgba(255, 181, 71, 0)');
    c.fillStyle = cg;
    c.beginPath();
    c.arc(cx + 0.55 * r, cy + 0.45 * r, r * 0.9, 0, Math.PI * 2);
    c.fill();

    // Precision amber hairline
    c.strokeStyle = COLOR.amber;
    c.lineWidth = Math.max(1, pxPerU);
    c.beginPath();
    c.moveTo(cx, cy - 22 * pxPerU);
    c.lineTo(cx, cy + 22 * pxPerU);
    c.stroke();

    // Magnified lens interior
    c.save();
    c.beginPath();
    c.ellipse(cx, cy, r * (1 + Math.abs(stretch) * 0.2), r * (1 - Math.abs(stretch) * 0.06), 0, 0, Math.PI * 2);
    c.clip();
    const mag = 1.35;
    c.translate(cx, cy);
    c.scale(mag, mag);
    c.translate(-cx, -cy);
    c.drawImage(scaleCanvas, 0, 0);
    c.restore();

    // Specular highlight & Fresnel rim
    c.save();
    c.beginPath();
    c.ellipse(cx, cy, r * (1 + Math.abs(stretch) * 0.2), r * (1 - Math.abs(stretch) * 0.06), 0, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    c.lineWidth = Math.max(1, 1.2 * pxPerU);
    c.stroke();

    const spec = c.createRadialGradient(cx - 0.34 * r, cy - 0.34 * r, r * 0.02, cx - 0.34 * r, cy - 0.34 * r, r * 0.42);
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    spec.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = spec;
    c.fill();
    c.restore();
  }

  function render() {
    const dropX = valToStageX(val);
    const dropY = M.groove.cy - M.stage.y;

    const rStr = val.toFixed(1);
    if (rStr !== lastReadoutStr) {
      lastReadoutStr = rStr;
      readout.textContent = rStr;
      stage.setAttribute('aria-valuenow', rStr);
    }
    pip.style.left = (dropX * k) + 'px';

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
    status.classList.add('on');

    const pointerVal = clientXToVal(e.clientX);
    if (Math.abs(pointerVal - val) < 9.5) {
      dragOffsetVal = val - pointerVal;
    } else {
      dragOffsetVal = 0;
      targetVal = applyMagneticDetent(pointerVal, 0.5);
      exciteCapillary(pointerVal > val ? 1.1 : -1.1);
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
    status.classList.remove('on');
    audio.setGlide(0);

    // Subtle settle onto decade mark if very close and slow
    const nearest = Math.round(targetVal / 10) * 10;
    if (Math.abs(targetVal - nearest) <= 0.65 && Math.abs(vel) < 18) {
      targetVal = nearest;
    }
    const releaseStrength = clamp(Math.abs(vel) / 38 + 0.45, 0.45, 1.8);
    exciteCapillary((vel >= 0 ? 1 : -1) * releaseStrength);
    if (!still) audio.playWobble(clamp(releaseStrength / 1.4, 0.35, 1.0));
  }

  on(stage, 'pointerup', endDrag);
  on(stage, 'pointercancel', endDrag);

  on(stage, 'keydown', (e) => {
    let delta = 0;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else if (e.key === 'PageUp') delta = 10;
    else if (e.key === 'PageDown') delta = -10;
    else if (e.key === 'Home') delta = -100;
    else if (e.key === 'End') delta = 100;
    else return;

    e.preventDefault();
    audio.ensure();
    hideHint();
    const next = clamp(Math.round((targetVal + delta) * 10) / 10, 0, 100);
    if (next !== targetVal) {
      targetVal = next;
      exciteCapillary(delta > 0 ? 1.15 : -1.15);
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
  if (!still) rafId = requestAnimationFrame(tick);

  // Expose debug/QA hooks
  return {
    renderer,
    getState: () => ({ val, targetVal, vel, stretch, w2, w3, demoClock, renderer }),
    setDemoTime: (t) => {
      userActive = false;
      dragging = false;
      demoClock = 0;
      val = 38.0; targetVal = 38.0; vel = 0; prevVel = 0; stretch = 0; stretchVel = 0; w2 = 0; v2 = 0; w3 = 0; v3 = 0; phase = 0;
      const total = LOOP + mod(t, LOOP);
      const steps = Math.round(total * 120);
      for (let i = 0; i < steps; i++) stepPhysics(1 / 120, true);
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
      audio.dispose();
    },
  };
}
