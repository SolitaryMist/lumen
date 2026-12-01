// Lumen 013 — Resonance
// Sand on a square metal plate gathers on the nodal lines of a standing wave.
// GPU particles (WebGL2 ping-pong textures). Units: plate coords x,y in [-1, 1];
// velocities in coordinate units per second unless noted; time in seconds.

const P = {
  bg: '#0B0B0C',
  plate: '#17171A',
  plateHi: '#262629', // top-left +6% of 255 over #17171A
  plateLo: '#121215', // bottom-right -2% of 255
  sand: [0xE8, 0xE6, 0xE1],
  sandA: 0.85,
  shadow: [0, 0, 0],
  shadowA: 0.35,
  label: '#8A8780',
  labelSize: 13,
  labelTracking: 0.08,
  insetR: 0.05,
  radius: 6,
  dprCap: 2,
  sideMax: 560,
  sideVh: 0.72,
  sideVw: 0.86,
  grainA: 0.03,

  countDesk: 60000,
  countMobile: 30000,
  sizeMin: 2.0,
  sizeMax: 3.2,
  shadowPx: 1.2,        // contact shadow, slightly past 1px so a thicker ridge still has depth

  force: 0.35,          // vel = -force * grad(u^2)
  walk: 0.9,            // random-walk amplitude, plate-widths / s
  walkFloor: 0.10,      // walk never fully dies near a node (band, not a hairline)
  uBand: 0.085,         // |u| inside which the restoring force fades (ridge width)
  hopperFrac: 0.05,     // share of grains that keep hopping in the antinodes
  hopperForce: 0.18,    // hoppers feel only this fraction of the nodal pull
  hopperWalk: 0.28,     // extra walk (plate-widths/s) for hoppers
  // During a blend, walk is eased so grains stay on the sliding ridge. Force comes
  // from the amplitude-normalized mixed field (constant gradient strength).
  blendWalk: 0.4,
  blendForce: 1,
  glow: 0.10,           // soft #E8E6E1 glow from a ~6px downsampled density
  glowPx: 6,
  plateWidth: 2,        // coordinate span of the plate
  dt: 1 / 120,          // physics substep
  frameDt: 1 / 60,      // one display frame
  substeps: 2,
  // nodePull removed: it collapsed every grain onto a hairline. The band is uBand + walkFloor.
  nodePull: 0,

  modes: [
    [1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [1, 5]
  ],
  // Alternate plus/minus forms along the sequence. Index 0 is minus so (2,3)
  // (index 2) stays the minus form, and (1,4) (index 3) is the plus form.
  signs: [-1, 1, -1, 1, -1, 1, -1, 1],
  startMode: 2,         // (2, 3) minus
  recModeB: 3,          // (1, 4) plus — 8s rec loop partner
  freqRef: 220,         // 220 * sqrt(n^2+m^2) / sqrt(5)

  springK: 120,
  springD: 20,
  idleSnap: 0.12,       // seconds without motion before snapping to the nearest mode
  idleAuto: 3.0,        // seconds before auto play resumes
  hold: 2.8,           // live idle and 8s rec loop
  blend: 1.2,          // live auto switch; first 0.4s slide, last 0.8s fill
  enter: 1.2,
  knockDur: 0.3,
  knockPeak: 2.2,
  knockLift: 0.5,     // extra walk (plate-widths/s) added while knocking, so settled grains can open
  labelGap: 14,         // labels sit outside the plate, this many CSS pixels away
  soundGain: 0.08,
  soundRamp: 0.04,
  fadeDur: 0.3,         // reduced-motion crossfade
  prerun: 4.0,          // ?rec pre-simulation
  recLoop: 8.0,
  recFade: 0.4,
  recSeed: 13,

  maxCatch: 3           // max display frames to catch up in live play
};

const TAU = Math.PI * 2;
const FREQ_DEN = Math.sqrt(5);

function freqOf(n, m) {
  return P.freqRef * Math.sqrt(n * n + m * m) / FREQ_DEN;
}

// Mean of uA*uB over the plate x,y in [-1,1]. Modes are integer (n,m).
function meanPair(n0, m0, s0, n1, m1, s1) {
  const I = (a, b) => (a === b ? (a === 0 ? 2 : 1) : 0);
  return 0.25 * (
    I(n0, n1) * I(m0, m1)
    + s1 * I(n0, m1) * I(m0, n1)
    + s0 * I(m0, n1) * I(n0, m1)
    + s0 * s1 * I(m0, m1) * I(n0, n1)
  );
}

function mixRms(n0, m0, s0, n1, m1, s1, t) {
  const a2 = meanPair(n0, m0, s0, n0, m0, s0);
  const b2 = meanPair(n1, m1, s1, n1, m1, s1);
  const ab = meanPair(n0, m0, s0, n1, m1, s1);
  const u = 1 - t;
  const mix2 = Math.max(0, u * u * a2 + t * t * b2 + 2 * t * u * ab);
  const rmsMix = Math.sqrt(mix2);
  const rmsA = Math.sqrt(Math.max(a2, 1e-8));
  // Designer divisor is max(rms(mix), 0.35*rms(uA)). Multiply by rms(uA) so
  // a settled mode keeps the accepted force and ridge width (scale=1 at t=0).
  const scale = rmsA / Math.max(rmsMix, 0.35 * rmsA);
  return { rmsMix, rmsA, scale };
}

// s in [0,1] over the 1.2s switch. Ease-out quad: at 0.4s (s=1/3) t=5/9,
// old ridges have slid; the last 0.8s eases into the new figure so it can fill.
function switchWeight(s) {
  if (s <= 0) return 0;
  if (s >= 1) return 1;
  return 1 - (1 - s) * (1 - s);
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function brushedUrl() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  const r = mulberry32(0xA11);
  for (let y = 0; y < s; y++) {
    let v = 0;
    for (let x = 0; x < s; x++) {
      v = v * 0.85 + (r() - 0.5) * 0.15;
      const n = 128 + v * 255;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

const VS_QUAD = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS_UPDATE = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uPos;
uniform vec2 uTexel;
uniform vec4 uAB;          // n0, m0, n1, m1
uniform float uBlend;
uniform float uDt;
uniform float uKnock;
uniform float uForce;
uniform float uWalk;
uniform float uWalkFloor;
uniform float uBand;
uniform float uHopperFrac;
uniform float uHopperForce;
uniform float uHopperWalk;
uniform float uKnockLift;
uniform vec2 uSign;        // ±1 for each of the two modes
uniform float uFlow;       // 1 during a blend: walk x0.4
uniform float uNorm;       // 1 / max(rms(mix), 0.35*rms(uA)) * rms(uA)
uniform float uPlateW;
uniform float uSeed;
uniform float uStep;
uniform float uCount;
uniform vec2 uTexSize;

const float PI = 3.141592653589793;

uint pcg(uint v){
  v = v * 747796405u + 2891336453u;
  v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (v >> 22u) ^ v;
}

float field(vec2 p, float n, float m, float s){
  return cos(n*PI*p.x)*cos(m*PI*p.y) + s * cos(m*PI*p.x)*cos(n*PI*p.y);
}

vec2 gradU(vec2 p, float n, float m, float s){
  float cxn = cos(n*PI*p.x), sxn = sin(n*PI*p.x);
  float cym = cos(m*PI*p.y), sym = sin(m*PI*p.y);
  float cxm = cos(m*PI*p.x), sxm = sin(m*PI*p.x);
  float cyn = cos(n*PI*p.y), syn = sin(n*PI*p.y);
  return vec2(-n*PI*sxn*cym - s*m*PI*sxm*cyn, -m*PI*cxn*sym - s*n*PI*cxm*syn);
}

void main(){
  float id = floor(gl_FragCoord.x) + floor(gl_FragCoord.y) * uTexSize.x;
  vec4 s = texture(uPos, vUv);
  if (id >= uCount){ o = s; return; }
  vec2 p = s.xy;

  float n0 = uAB.x, m0 = uAB.y, n1 = uAB.z, m1 = uAB.w;
  float s0 = uSign.x, s1 = uSign.y;
  float u0 = field(p, n0, m0, s0);
  float u1 = field(p, n1, m1, s1);
  vec2 g0 = gradU(p, n0, m0, s0);
  vec2 g1 = gradU(p, n1, m1, s1);
  // Mix the scalar field, then normalize so gradient strength stays constant.
  // Forces are derived from the normalized u: vel = -force * grad(u^2).
  float uMix = mix(u0, u1, uBlend);
  vec2 gMix = mix(g0, g1, uBlend);
  float u = uMix * uNorm;
  vec2 g = gMix * uNorm;
  float pull = smoothstep(0.0, uBand, abs(u));
  float hopper = step(1.0 - uHopperFrac, s.w);
  float pullK = mix(1.0, uHopperForce, hopper);
  float walkK = mix(1.0, 0.4, uFlow);
  vec2 vel = -uForce * (2.0 * u * g) * pull * pullK;

  uint rng = pcg(uint(id + 1.0) ^ pcg(uint(uSeed) ^ pcg(uint(uStep + 1.0))));
  float ang = (float(rng) / 4294967295.0) * 6.28318530718;
  float Uabs = abs(u);
  float amp = (uWalk * Uabs + uWalkFloor) * walkK * uKnock * uPlateW;
  amp += hopper * uHopperWalk * walkK * uPlateW;
  // Knock keeps its original scatter (not scaled by walkK).
  amp += max(uKnock - 1.0, 0.0) * uKnockLift * uPlateW;
  vel += amp * vec2(cos(ang), sin(ang));

  p += vel * uDt;

  // Particles that leave the plate are reborn at a fresh interior point.
  if (abs(p.x) > 1.0 || abs(p.y) > 1.0){
    uint rx = pcg(rng + 17u);
    uint ry = pcg(rx);
    p = vec2(float(rx), float(ry)) / 4294967295.0 * 2.0 - 1.0;
  }

  o = vec4(p, s.zw);
}`;

const VS_POINT = `#version 300 es
precision highp float;
precision highp sampler2D;
in float aIndex;
uniform sampler2D uPos;
uniform vec2 uTexSize;
uniform vec2 uRes;
uniform float uShadow;
uniform float uDpr;
uniform float uSizeMin;
uniform float uSizeMax;
uniform float uShadowPx;
out float vSize;
out float vShade;
out float vLit;
void main(){
  float w = uTexSize.x;
  vec2 uv = (vec2(mod(aIndex, w), floor(aIndex / w)) + 0.5) / uTexSize;
  vec4 s = texture(uPos, uv);
  vec2 p = s.xy;
  vSize = mix(uSizeMin, uSizeMax, s.z);
  vShade = s.z;
  vLit = 1.0 - uShadow;
  vec2 off = uShadow * uShadowPx * vec2(2.0 / uRes.x, -2.0 / uRes.y);
  gl_Position = vec4(p + off, 0.0, 1.0);
  gl_PointSize = max(vSize * uDpr, 1.0);
}`;

const FS_POINT = `#version 300 es
precision highp float;
in float vSize;
in float vShade;
in float vLit;
uniform vec4 uColor;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  float edge = min(1.0, 1.4 / max(vSize, 1.0));
  float a = uColor.a * (1.0 - smoothstep(1.0 - edge, 1.0, r));
  // Tiny sphere lighting from a fixed top-left key. Spec keeps the sand colour, no amber.
  float z = sqrt(max(0.0, 1.0 - r2));
  vec3 N = normalize(vec3(c.x, -c.y, z));
  vec3 L = normalize(vec3(-0.46, 0.62, 0.64));
  float diff = 0.78 + 0.22 * max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 28.0) * 0.20;
  float vary = 0.75 + 0.25 * vShade;
  float lit = mix(1.0, (diff + spec) * vary, vLit);
  vec3 col = uColor.rgb * lit;
  o = vec4(col * a, a);
}`;

const FS_BLIT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex;
uniform vec4 uMul;   // rgb + alpha scale (copy: 1,1,1,1)
uniform float uGlow; // 0 = copy, >0 = density glow of #E8E6E1
uniform vec3 uGlowRgb;
void main(){
  vec4 c = texture(uTex, vUv);
  if (uGlow > 0.0){
    float d = c.a;
    o = vec4(uGlowRgb * (uGlow * d), uGlow * d);
  } else {
    o = c * uMul;
  }
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const loc = (n) => gl.getUniformLocation(p, n);
  const attr = (n) => gl.getAttribLocation(p, n);
  return { p, loc, attr };
}

function makeQuad(gl, prog) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  return { buf, loc: prog.attr('aPos') };
}

let styleRefs = 0, styleEl = null, grainUrl = null;
function addStyle() {
  if (styleRefs++ > 0) return;
  if (!grainUrl) grainUrl = brushedUrl();
  styleEl = document.createElement('style');
  styleEl.textContent = `
.rs-stage{position:relative;width:100%;height:100%;overflow:hidden;background:${P.bg};visibility:hidden;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.rs-stage.on{visibility:visible}
.rs-plate{position:absolute;left:50%;top:50%;overflow:hidden;border-radius:${P.radius}px;background:
  linear-gradient(to bottom right, ${P.plateHi} 0%, ${P.plate} 50%, ${P.plateLo} 100%)}
.rs-plate canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.rs-grain{position:absolute;inset:0;background-image:url(${grainUrl});background-size:256px 256px;opacity:${P.grainA};pointer-events:none;mix-blend-mode:overlay}
.rs-label{position:absolute;z-index:3;font-family:"JetBrains Mono",ui-monospace,monospace;font-size:${P.labelSize}px;line-height:1;letter-spacing:${P.labelTracking}em;color:${P.label};white-space:nowrap;pointer-events:none;text-shadow:0 0 8px ${P.bg},0 0 3px ${P.bg}}
.rs-sound{position:absolute;z-index:3;font-family:"JetBrains Mono",ui-monospace,monospace;font-size:${P.labelSize}px;line-height:1;letter-spacing:${P.labelTracking}em;color:${P.label};background:none;border:0;padding:4px;margin:0;appearance:none;-webkit-appearance:none;text-shadow:0 0 8px ${P.bg}}
.rs-sound:focus-visible{outline:1px solid #8A8A8A;outline-offset:4px}
.rs-sound[aria-checked="true"]{color:#E8E6E1}
.rs-fallback{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:${P.label};font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px;letter-spacing:0.06em;text-align:center;padding:24px}
body.og .rs-sound{display:none}
`;
  document.head.appendChild(styleEl);
}
function removeStyle() {
  if (--styleRefs > 0) return;
  styleEl && styleEl.remove();
  styleEl = null;
}

function createGl(canvas, rec) {
  const attrs = {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    preserveDrawingBuffer: rec,
    powerPreference: 'high-performance',
    depth: false,
    stencil: false
  };
  const gl = canvas.getContext('webgl2', attrs);
  if (!gl) return null;
  const ext = gl.getExtension('EXT_color_buffer_float');
  const half = gl.getExtension('EXT_color_buffer_half_float');
  const tryFmt = (internal, type) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, gl.RGBA, type, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(t);
    return ok;
  };
  let fmt = null;
  if (ext && tryFmt(gl.RGBA32F, gl.FLOAT)) fmt = { internal: gl.RGBA32F, type: gl.FLOAT, name: 'RGBA32F' };
  else if ((ext || half) && tryFmt(gl.RGBA16F, gl.HALF_FLOAT)) fmt = { internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: 'RGBA16F' };
  if (!fmt) return null;
  return { gl, fmt };
}

function makeTarget(gl, fmt, w, h, data) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, w, h, 0, gl.RGBA, gl.FLOAT, data);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

export function mountResonance(root, opts = {}) {
  const rec = !!opts.rec;
  const og = !!opts.og;
  const seed = opts.seed != null ? (opts.seed | 0) : rec || og ? P.recSeed : (Math.random() * 1e9) | 0;
  addStyle();

  const el = (cls, parent, tag = 'div') => {
    const d = document.createElement(tag);
    d.className = cls;
    parent.appendChild(d);
    return d;
  };

  const stage = el('rs-stage', root);
  const plate = el('rs-plate', stage);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Sand settling into the shape of a sound');
  canvas.setAttribute('role', 'img');
  el('rs-grain', plate);
  plate.appendChild(canvas);

  const lumen = el('rs-label', stage); lumen.textContent = 'LUMEN';
  const title = el('rs-label', stage); title.textContent = 'Resonance';
  const hz = el('rs-label', stage); hz.textContent = '0 Hz';
  const soundBtn = el('rs-sound', stage, 'button');
  soundBtn.type = 'button';
  soundBtn.textContent = 'Sound';
  soundBtn.setAttribute('role', 'switch');
  soundBtn.setAttribute('aria-checked', 'false');
  soundBtn.setAttribute('aria-label', 'Sound');

  const reducedQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineQ = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarseQ = window.matchMedia('(pointer: coarse)');
  let reduced = !rec && !og && reducedQ.matches;

  const mobile = coarseQ.matches || (!fineQ.matches && window.innerWidth < 760);
  let count = mobile ? P.countMobile : P.countDesk;

  const gls = createGl(canvas, rec || og);
  let ok = !!gls;
  let backend = ok ? 'webgl2' : 'canvas2d';
  let fmtName = ok ? gls.fmt.name : 'cpu';
  let gl = ok ? gls.gl : null;
  let fmt = ok ? gls.fmt : null;

  let progUp, progPt, progBlit, quad, idxBuf, readT, writeT, texW, texH;
  let sceneT = null, glowT = null;
  let aIndexLoc = -1;
  const cpu = { pos: null, size: null, seed: null };

  function allocData(rand) {
    texW = Math.ceil(Math.sqrt(count));
    texH = texW;
    const data = new Float32Array(texW * texH * 4);
    for (let i = 0; i < texW * texH; i++) {
      const on = i < count;
      data[i * 4] = on ? rand() * 2 - 1 : 2;
      data[i * 4 + 1] = on ? rand() * 2 - 1 : 2;
      data[i * 4 + 2] = rand();
      data[i * 4 + 3] = rand();
    }
    return data;
  }

  function initGpu(data) {
    readT = makeTarget(gl, fmt, texW, texH, data);
    writeT = makeTarget(gl, fmt, texW, texH, null);
    const ids = new Float32Array(count);
    for (let i = 0; i < count; i++) ids[i] = i;
    idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW);
  }

  function initCpu(data) {
    cpu.pos = new Float32Array(count * 2);
    cpu.size = new Float32Array(count);
    cpu.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      cpu.pos[i * 2] = data[i * 4];
      cpu.pos[i * 2 + 1] = data[i * 4 + 1];
      cpu.size[i] = data[i * 4 + 2];
      cpu.seed[i] = data[i * 4 + 3];
    }
  }

  if (ok) {
    try {
      progUp = program(gl, VS_QUAD, FS_UPDATE);
      progPt = program(gl, VS_POINT, FS_POINT);
      progBlit = program(gl, VS_QUAD, FS_BLIT);
      quad = makeQuad(gl, progUp);
      aIndexLoc = progPt.attr('aIndex');
    } catch (err) {
      ok = false;
      backend = 'canvas2d';
      fmtName = 'cpu';
      gl = null;
    }
  }

  const rand0 = mulberry32(seed);
  const data0 = allocData(rand0);
  if (ok) initGpu(data0); else initCpu(data0);
  const ctx2d = ok ? null : canvas.getContext('2d', { alpha: true });

  // simulation state
  const modes = P.modes;
  let index = P.startMode;       // continuous sequence index
  let indexV = 0;
  let modeA = P.startMode;
  let modeB = P.startMode;
  let blend = 0;
  let autoDir = 1;
  let autoPhase = 0;             // time in current hold/blend segment
  let autoBlending = false;
  let entered = rec || og || reduced;
  let enterT = 0;
  let simT = 0;
  let frame = 0;
  let stepCount = 0;
  let knockT = -1e9;
  let hasPointer = false;
  let pointerU = 0.5;
  let lastMoveT = -1e9;
  let lastInputT = -1e9;
  let snapping = false;
  let snapTarget = P.startMode;
  let soundOn = false;
  let recFade = 0;
  let firstShot = null;
  let fadeFrom = null;
  let fadeT = 0;
  let fading = false;
  let running = false;
  let raf = 0;
  let lastNow = null;
  const times = [];
  let dpr = 1;
  let sideCss = 0;
  let audio = null;

  function lerpMode() {
    const a = modes[modeA], b = modes[modeB];
    const t = blend;
    const w = t;
    const flow = (modeA !== modeB && t > 0 && t < 1) ? 1 : 0;
    const rms = mixRms(a[0], a[1], P.signs[modeA], b[0], b[1], P.signs[modeB], w);
    return {
      n0: a[0], m0: a[1], s0: P.signs[modeA],
      n1: b[0], m1: b[1], s1: P.signs[modeB],
      t, w, flow, scale: rms.scale, rmsMix: rms.rmsMix, rmsA: rms.rmsA
    };
  }

  function freqNow() {
    const a = modes[modeA], b = modes[modeB];
    const w = blend;
    return freqOf(a[0], a[1]) * (1 - w) + freqOf(b[0], b[1]) * w;
  }

  function setMixFromIndex(i) {
    const n = modes.length;
    const x = ((i % (n * 2 - 2)) + (n * 2 - 2)) % (n * 2 - 2);
    // bounce path 0..n-1..1 as a continuous line of length 2n-2
    // but for live auto/pointer we stay in 0..n-1 and bounce at ends.
    const clamped = Math.max(0, Math.min(n - 1, i));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(n - 1, i0 + 1);
    modeA = i0;
    modeB = i1;
    blend = clamped - i0;
  }

  function knockAmp(t) {
    const u = (t - knockT) / P.knockDur;
    if (u < 0 || u >= 1) return 1;
    // Peaks at 2.2 mid-pulse, back to 1 at 300ms.
    return 1 + (P.knockPeak - 1) * 4 * u * (1 - u);
  }

  function fieldCpu(p, n, m, sg) {
    return Math.cos(n * Math.PI * p[0]) * Math.cos(m * Math.PI * p[1])
      + sg * Math.cos(m * Math.PI * p[0]) * Math.cos(n * Math.PI * p[1]);
  }
  function gradCpu(p, n, m, sg) {
    const cxn = Math.cos(n * Math.PI * p[0]), sxn = Math.sin(n * Math.PI * p[0]);
    const cym = Math.cos(m * Math.PI * p[1]), sym = Math.sin(m * Math.PI * p[1]);
    const cxm = Math.cos(m * Math.PI * p[0]), sxm = Math.sin(m * Math.PI * p[0]);
    const cyn = Math.cos(n * Math.PI * p[1]), syn = Math.sin(n * Math.PI * p[1]);
    return [
      -n * Math.PI * sxn * cym - sg * m * Math.PI * sxm * cyn,
      -m * Math.PI * cxn * sym - sg * n * Math.PI * cxm * syn
    ];
  }

  function pcg(v) {
    v = Math.imul(v, 747796405) + 2891336453;
    const s = (v >>> 28) + 4;
    v = Math.imul((v >>> s) ^ v, 277803737);
    return ((v >>> 22) ^ v) >>> 0;
  }

  function substep() {
    const kn = knockAmp(simT);
    const mix = lerpMode();
    if (ok) {
      gl.useProgram(progUp.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, writeT.fb);
      gl.viewport(0, 0, texW, texH);
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readT.tex);
      gl.uniform1i(progUp.loc('uPos'), 0);
      gl.uniform2f(progUp.loc('uTexel'), 1 / texW, 1 / texH);
      gl.uniform4f(progUp.loc('uAB'), mix.n0, mix.m0, mix.n1, mix.m1);
      gl.uniform2f(progUp.loc('uSign'), mix.s0, mix.s1);
      gl.uniform1f(progUp.loc('uBlend'), mix.w);
      gl.uniform1f(progUp.loc('uFlow'), mix.flow);
      gl.uniform1f(progUp.loc('uNorm'), mix.scale);
      gl.uniform1f(progUp.loc('uDt'), P.dt);
      gl.uniform1f(progUp.loc('uKnock'), kn);
      gl.uniform1f(progUp.loc('uForce'), P.force);
      gl.uniform1f(progUp.loc('uWalk'), P.walk);
      gl.uniform1f(progUp.loc('uWalkFloor'), P.walkFloor);
      gl.uniform1f(progUp.loc('uBand'), P.uBand);
      gl.uniform1f(progUp.loc('uHopperFrac'), P.hopperFrac);
      gl.uniform1f(progUp.loc('uHopperForce'), P.hopperForce);
      gl.uniform1f(progUp.loc('uHopperWalk'), P.hopperWalk);
      gl.uniform1f(progUp.loc('uKnockLift'), P.knockLift);
      gl.uniform1f(progUp.loc('uPlateW'), P.plateWidth);
      gl.uniform1f(progUp.loc('uSeed'), seed);
      gl.uniform1f(progUp.loc('uStep'), stepCount);
      gl.uniform1f(progUp.loc('uCount'), count);
      gl.uniform2f(progUp.loc('uTexSize'), texW, texH);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad.buf);
      gl.enableVertexAttribArray(quad.loc);
      gl.vertexAttribPointer(quad.loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const tmp = readT; readT = writeT; writeT = tmp;
    } else {
      const { n0, m0, s0, n1, m1, s1, w, flow, scale } = mix;
      const walkK = flow ? P.blendWalk : 1;
      for (let i = 0; i < count; i++) {
        const p = [cpu.pos[i * 2], cpu.pos[i * 2 + 1]];
        const u0 = fieldCpu(p, n0, m0, s0), u1 = fieldCpu(p, n1, m1, s1);
        const g0 = gradCpu(p, n0, m0, s0), g1 = gradCpu(p, n1, m1, s1);
        const u = (u0 * (1 - w) + u1 * w) * scale;
        const gx = (g0[0] * (1 - w) + g1[0] * w) * scale;
        const gy = (g0[1] * (1 - w) + g1[1] * w) * scale;
        const hopper = cpu.seed[i] >= 1 - P.hopperFrac ? 1 : 0;
        const pullK = hopper ? P.hopperForce : 1;
        const sm = (uu) => {
          const x = Math.abs(uu) / P.uBand;
          if (x <= 0) return 0;
          if (x >= 1) return 1;
          return x * x * (3 - 2 * x);
        };
        const fs = -P.force * 2 * u * pullK * sm(u);
        let vx = fs * gx;
        let vy = fs * gy;
        let rng = pcg((i + 1) ^ pcg(seed ^ pcg(stepCount + 1)));
        const ang = rng / 4294967295 * TAU;
        const Uabs = Math.abs(u);
        let amp = (P.walk * Uabs + P.walkFloor) * walkK * kn * P.plateWidth;
        amp += hopper * P.hopperWalk * walkK * P.plateWidth;
        amp += Math.max(kn - 1, 0) * P.knockLift * P.plateWidth;
        vx += amp * Math.cos(ang);
        vy += amp * Math.sin(ang);
        p[0] += vx * P.dt;
        p[1] += vy * P.dt;
        if (Math.abs(p[0]) > 1 || Math.abs(p[1]) > 1) {
          rng = pcg(rng + 17);
          const ry = pcg(rng);
          p[0] = rng / 4294967295 * 2 - 1;
          p[1] = ry / 4294967295 * 2 - 1;
        }
        cpu.pos[i * 2] = p[0];
        cpu.pos[i * 2 + 1] = p[1];
      }
    }
    stepCount++;
    simT += P.dt;
  }

  function stepFrame() {
    advanceControl(P.frameDt);
    for (let i = 0; i < P.substeps; i++) substep();
    frame++;
  }

  function advanceControl(dt) {
    // In ?rec / ?og the mix is driven directly (setMix / setIndex / move). No spring lag.
    if (rec || og) return;
    if (reduced) {
      // Discrete snaps only; physics is frozen except during a fade settle.
      return;
    }
    if (hasPointer || snapping) {
      const n = modes.length;
      const raw = pointerU * (n - 1);
      if (hasPointer && simT - lastMoveT >= P.idleSnap) {
        snapping = true;
        snapTarget = Math.round(raw);
        hasPointer = false;
      }
      const target = hasPointer ? raw : snapTarget;
      const acc = -P.springK * (index - target) - P.springD * indexV;
      indexV += acc * dt;
      index += indexV * dt;
      if (!hasPointer && Math.abs(index - snapTarget) < 0.001 && Math.abs(indexV) < 0.001) {
        index = snapTarget;
        indexV = 0;
        snapping = false;
      }
      setMixFromIndex(index);
      return;
    }
    if (rec || og) return;
    if (simT - lastInputT < P.idleAuto && lastInputT > 0) {
      setMixFromIndex(index);
      return;
    }
    // auto play
    if (!entered) {
      enterT += dt;
      modeA = modeB = P.startMode;
      blend = 0;
      index = P.startMode;
      if (enterT >= P.enter) entered = true, autoPhase = 0, autoBlending = false;
      return;
    }
    autoPhase += dt;
    if (!autoBlending) {
      if (autoPhase >= P.hold) {
        autoBlending = true;
        autoPhase = 0;
        const cur = Math.round(index);
        let next = cur + autoDir;
        if (next < 0 || next > modes.length - 1) {
          autoDir *= -1;
          next = cur + autoDir;
        }
        snapTarget = next;
        index = cur;
      } else {
        setMixFromIndex(Math.round(index));
      }
    }
    if (autoBlending) {
      const t = switchWeight(Math.min(1, autoPhase / P.blend));
      index = Math.round(index) + (snapTarget - Math.round(index)) * t;
      setMixFromIndex(index);
      if (t >= 1) {
        index = snapTarget;
        autoBlending = false;
        autoPhase = 0;
        setMixFromIndex(index);
      }
    }
  }

  function drawPoints(shadow) {
    const sand = P.sand.map((v) => v / 255);
    const col = shadow ? [0, 0, 0, P.shadowA] : [sand[0], sand[1], sand[2], P.sandA];
    gl.useProgram(progPt.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, readT.tex);
    gl.uniform1i(progPt.loc('uPos'), 0);
    gl.uniform2f(progPt.loc('uTexSize'), texW, texH);
    gl.uniform2f(progPt.loc('uRes'), canvas.width, canvas.height);
    gl.uniform1f(progPt.loc('uShadow'), shadow ? 1 : 0);
    gl.uniform1f(progPt.loc('uShadowPx'), P.shadowPx);
    gl.uniform1f(progPt.loc('uDpr'), 1); // gl_PointSize is already in device pixels; sizes are in device px
    gl.uniform1f(progPt.loc('uSizeMin'), P.sizeMin);
    gl.uniform1f(progPt.loc('uSizeMax'), P.sizeMax);
    gl.uniform4f(progPt.loc('uColor'), col[0], col[1], col[2], col[3]);
    gl.bindBuffer(gl.ARRAY_BUFFER, idxBuf);
    gl.enableVertexAttribArray(aIndexLoc);
    gl.vertexAttribPointer(aIndexLoc, 1, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  function releaseTarget(t) {
    if (!t || !gl) return;
    gl.deleteFramebuffer(t.fb);
    gl.deleteTexture(t.tex);
  }

  function makeColorTarget(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h };
  }

  function ensureCompose(w, h) {
    const gw = Math.max(1, Math.round(w / P.glowPx));
    const gh = Math.max(1, Math.round(h / P.glowPx));
    if (sceneT && sceneT.w === w && sceneT.h === h && glowT && glowT.w === gw && glowT.h === gh) return;
    releaseTarget(sceneT); releaseTarget(glowT);
    sceneT = makeColorTarget(w, h);
    glowT = makeColorTarget(gw, gh);
  }

  function blit(srcTex, dstFb, dw, dh, glowAmt) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFb);
    gl.viewport(0, 0, dw, dh);
    gl.useProgram(progBlit.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(progBlit.loc('uTex'), 0);
    gl.uniform4f(progBlit.loc('uMul'), 1, 1, 1, 1);
    gl.uniform1f(progBlit.loc('uGlow'), glowAmt);
    const rgb = P.sand.map((v) => v / 255);
    gl.uniform3f(progBlit.loc('uGlowRgb'), rgb[0], rgb[1], rgb[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad.buf);
    const loc = progBlit.attr('aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function renderGpu() {
    const w = canvas.width, h = canvas.height;
    ensureCompose(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneT.fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);
    drawPoints(true);
    drawPoints(false);
    gl.disable(gl.BLEND);
    blit(sceneT.tex, glowT.fb, glowT.w, glowT.h, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    blit(glowT.tex, null, w, h, P.glow);
    blit(sceneT.tex, null, w, h, 0);
  }

  function renderCpu() {
    const w = canvas.width, h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.setTransform(w / 2, 0, 0, -h / 2, w / 2, h / 2);
    const toX = (x) => x;
    const toY = (y) => y;
    // shadows
    ctx2d.fillStyle = `rgba(0,0,0,${P.shadowA})`;
    const dx = 2 / w, dy = 2 / h;
    for (let i = 0; i < count; i++) {
      const r = (P.sizeMin + cpu.size[i] * (P.sizeMax - P.sizeMin)) / w * 2;
      ctx2d.beginPath();
      ctx2d.arc(toX(cpu.pos[i * 2]) + dx, toY(cpu.pos[i * 2 + 1]) - dy, r, 0, TAU);
      ctx2d.fill();
    }
    ctx2d.fillStyle = `rgba(${P.sand[0]},${P.sand[1]},${P.sand[2]},${P.sandA})`;
    for (let i = 0; i < count; i++) {
      const r = (P.sizeMin + cpu.size[i] * (P.sizeMax - P.sizeMin)) / w * 2;
      ctx2d.beginPath();
      ctx2d.arc(toX(cpu.pos[i * 2]), toY(cpu.pos[i * 2 + 1]), r, 0, TAU);
      ctx2d.fill();
    }
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  }

  const overlay = document.createElement('canvas');
  overlay.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;display:none';
  plate.appendChild(overlay);
  const octx = overlay.getContext('2d');

  function render() {
    if (ok) renderGpu(); else renderCpu();
    const f = freqNow();
    hz.textContent = `${Math.round(f)} Hz`;
    updateSound(f);
    if (recFade > 0 && firstShot) {
      if (overlay.width !== canvas.width || overlay.height !== canvas.height) {
        overlay.width = canvas.width; overlay.height = canvas.height;
      }
      overlay.style.display = 'block';
      octx.clearRect(0, 0, overlay.width, overlay.height);
      octx.globalAlpha = recFade;
      octx.drawImage(firstShot, 0, 0);
    } else if (fading && fadeFrom) {
      const a = 1 - Math.min(1, fadeT / P.fadeDur);
      if (a > 0) {
        if (overlay.width !== canvas.width || overlay.height !== canvas.height) {
          overlay.width = canvas.width; overlay.height = canvas.height;
        }
        overlay.style.display = 'block';
        octx.clearRect(0, 0, overlay.width, overlay.height);
        octx.globalAlpha = a;
        octx.drawImage(fadeFrom, 0, 0);
      } else {
        overlay.style.display = 'none';
        fading = false;
      }
    } else {
      overlay.style.display = 'none';
    }
  }

  function captureSheet() {
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    c.getContext('2d').drawImage(canvas, 0, 0);
    return c;
  }

  function captureFirst() {
    firstShot = captureSheet();
    return firstShot;
  }

  function ensureAudio() {
    if (audio) return audio;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freqNow();
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    audio = { ctx, osc, gain };
    return audio;
  }

  function updateSound(f) {
    if (!audio) return;
    const ctx = audio.ctx;
    const t = ctx.currentTime;
    const dest = soundOn && !rec && !og ? P.soundGain : 0;
    audio.gain.gain.cancelScheduledValues(t);
    audio.gain.gain.linearRampToValueAtTime(dest, t + P.soundRamp);
    audio.osc.frequency.cancelScheduledValues(t);
    audio.osc.frequency.linearRampToValueAtTime(f, t + P.soundRamp);
  }

  function setSound(on) {
    soundOn = !!on;
    soundBtn.setAttribute('aria-checked', soundOn ? 'true' : 'false');
    if (soundOn) {
      const a = ensureAudio();
      if (a && a.ctx.state === 'suspended') a.ctx.resume();
    }
    updateSound(freqNow());
  }

  soundBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  soundBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (rec || og) return;
    setSound(!soundOn);
  });

  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const cap = rec || og ? Infinity : P.sideMax;
    const side = Math.min(cap, P.sideVh * vh, P.sideVw * vw);
    dpr = Math.min(window.devicePixelRatio || 1, P.dprCap);
    sideCss = Math.max(1, Math.round(side));
    const px = Math.max(1, Math.round(sideCss * dpr));
    plate.style.width = `${sideCss}px`;
    plate.style.height = `${sideCss}px`;
    plate.style.transform = `translate(-50%, -50%)`;
    const r0 = plate.getBoundingClientRect();
    const snap = (v) => Math.round(v * dpr) / dpr - v;
    plate.style.transform = `translate(calc(-50% + ${snap(r0.left)}px), calc(-50% + ${snap(r0.top)}px))`;
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px; canvas.height = px;
      if (ok) ensureCompose(px, px);
    }
    const r = plate.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const gap = P.labelGap;
    const lx = r.left - sr.left;
    const ly = r.top - sr.top;
    lumen.style.left = `${lx}px`;
    lumen.style.top = `${ly - gap - P.labelSize}px`;
    title.style.left = `${lx}px`;
    title.style.top = `${ly + r.height + gap}px`;
    hz.style.left = '0px'; hz.style.top = `${ly + r.height + gap}px`;
    soundBtn.style.left = '0px'; soundBtn.style.top = `${ly - gap - P.labelSize}px`;
    const hzW = hz.offsetWidth || 48;
    const sndW = soundBtn.offsetWidth || 44;
    hz.style.left = `${lx + r.width - hzW}px`;
    soundBtn.style.left = `${lx + r.width - sndW}px`;
  }

  function local(e) {
    const r = plate.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width;
    const v = (e.clientY - r.top) / r.height;
    return { u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
  }

  function applyPointer(u, v, moving) {
    pointerU = Math.max(0, Math.min(1, u));
    lastMoveT = simT;
    lastInputT = simT;
    hasPointer = true;
    snapping = false;
    if (reduced && !rec) {
      const next = Math.round(pointerU * (modes.length - 1));
      if (next !== Math.round(index)) reducedSwitch(next);
      hasPointer = false;
    }
  }

  function reducedSwitch(next) {
    fadeFrom = captureSheet();
    fading = true;
    fadeT = 0;
    index = next;
    indexV = 0;
    setMixFromIndex(index);
    // Settle instantly with a burst of substeps at the new mode.
    const burst = Math.round(2.4 / P.dt);
    for (let i = 0; i < burst; i++) substep();
  }

  function pressAt(u, v) {
    applyPointer(u, v, false);
    knockT = simT;
    lastInputT = simT;
  }

  const onMove = (e) => {
    if (rec || og) return;
    const l = local(e);
    if (!l.inside && !hasPointer) return;
    applyPointer(l.u, l.v, true);
  };
  const onDown = (e) => {
    if (rec || og) return;
    const l = local(e);
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    pressAt(l.u, l.v);
  };
  const onUp = () => { if (rec || og) return; lastMoveT = simT - P.idleSnap; };

  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);

  function prerun(seconds, modeIndex) {
    const m = modeIndex == null ? P.startMode : modeIndex;
    const n = Math.round(seconds / P.dt);
    modeA = modeB = m;
    blend = 0;
    index = m;
    for (let i = 0; i < n; i++) substep();
  }

  function start() {
    if (running || rec || og || reduced) return;
    running = true;
    lastNow = null;
    const loop = (now) => {
      if (!running) return;
      let dt = lastNow == null ? P.frameDt : (now - lastNow) / 1000;
      lastNow = now;
      dt = Math.min(dt, P.frameDt * P.maxCatch);
      let acc = (loop._acc || 0) + dt;
      let steps = 0;
      const t0 = performance.now();
      while (acc >= P.frameDt && steps < P.maxCatch) {
        if (fading) fadeT += P.frameDt;
        stepFrame();
        acc -= P.frameDt;
        steps++;
      }
      loop._acc = acc;
      render();
      times.push(performance.now() - t0);
      if (times.length > 180) times.shift();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf), raf = 0;
  }

  layout();
  if (rec || og) prerun(P.prerun, P.recModeB);
  else if (reduced) prerun(P.prerun);
  else {
    // Live entrance: brief settle so the first paint is not an empty plate,
    // then the remaining gather happens over P.enter seconds.
    prerun(0);
  }
  render();
  if (rec || og) captureFirst();

  const fontsReady = (opts.fonts || document.fonts.load(`400 ${P.labelSize}px "JetBrains Mono"`, 'LUMEN Resonance 412 Hz'))
    .catch(() => {}).then(() => {
      layout();
      render();
      if ((rec || og) && !firstShot) captureFirst();
      stage.classList.add('on');
      if (!rec && !og) start();
    });

  window.addEventListener('resize', () => { layout(); if (!running) render(); });
  let dprQ;
  function watchDpr() {
    dprQ = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprQ.addEventListener('change', onDpr);
  }
  const onDpr = () => { layout(); if (!running) render(); watchDpr(); };
  watchDpr();

  const onReduced = () => {
    if (rec || og) return;
    reduced = reducedQ.matches;
    if (reduced) {
      stop();
      setMixFromIndex(P.startMode);
      prerun(P.prerun);
      render();
    } else start();
  };
  reducedQ.addEventListener('change', onReduced);

  if (!ok && !ctx2d) {
    const msg = el('rs-fallback', plate);
    msg.textContent = 'This piece needs WebGL2 or a 2D canvas.';
    stage.classList.add('on');
  }

  const api = {
    fontsReady,
    ready: fontsReady,
    get ok() { return ok; },
    get backend() { return backend; },
    get format() { return fmtName; },
    state() {
      const s = times.slice().sort((a, b) => a - b);
      return {
        frame, simT, index, modeA, modeB, blend, count, seed, reduced, rec, og,
        backend, format: fmtName, tex: [texW, texH], canvas: [canvas.width, canvas.height],
        sideCss, dpr, freq: freqNow(), knock: knockAmp(simT), nodePull: P.nodePull,
        frameMs: s.length ? { avg: s.reduce((a, b) => a + b, 0) / s.length, p50: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], n: s.length } : null
      };
    },
    step(n = 1) {
      for (let i = 0; i < n; i++) {
        if (fading) fadeT += P.frameDt;
        stepFrame();
      }
      render();
      return frame;
    },
    move(u, v) {
      if (rec || og) {
        pointerU = Math.max(0, Math.min(1, u));
        index = pointerU * (modes.length - 1);
        indexV = 0;
        hasPointer = false;
        snapping = false;
        setMixFromIndex(index);
        return;
      }
      applyPointer(u, v, true);
    },
    press(u, v) { pressAt(u, v); },
    release() { lastMoveT = simT - P.idleSnap; },
    setIndex(i) { index = i; indexV = 0; hasPointer = false; snapping = false; setMixFromIndex(i); },
    setMix(a, b, t) {
      modeA = a; modeB = b; blend = t;
      index = a + (b - a) * t;
      indexV = 0;
      hasPointer = false; snapping = false;
    },
    // 8s rec loop opens on filled (1,4) plus: hold 1.2, 1.2s ease-out switch to
    // (2,3) minus, hold 2.8, 1.2s switch back, hold (1,4) 1.6; last 0.4s fades
    // to frame 0. Live idle is unchanged (startMode, hold 2.8 / blend 1.2).
    setLoopTime(t) {
      const T = ((t % P.recLoop) + P.recLoop) % P.recLoop;
      const a = P.recModeB, b = P.startMode; // (1,4) plus, (2,3) minus
      const openHold = 1.2, switchDur = 1.2, midHold = 2.8;
      hasPointer = false; snapping = false;
      recFade = 0;
      if (T < openHold) {
        modeA = a; modeB = a; blend = 0;
      } else if (T < openHold + switchDur) {
        modeA = a; modeB = b;
        blend = switchWeight((T - openHold) / switchDur);
      } else if (T < openHold + switchDur + midHold) {
        modeA = b; modeB = b; blend = 0;
      } else if (T < openHold + switchDur + midHold + switchDur) {
        modeA = b; modeB = a;
        blend = switchWeight((T - (openHold + switchDur + midHold)) / switchDur);
      } else {
        modeA = a; modeB = a; blend = 0;
        recFade = T >= P.recLoop - P.recFade ? (T - (P.recLoop - P.recFade)) / P.recFade : 0;
      }
      index = modeA + (modeB - modeA) * blend;
    },
    ridgeMetric(bins = 96) {
      const nBins = Math.max(8, bins | 0);
      const hist = new Uint32Array(nBins * nBins);
      const cellOf = new Int32Array(count);
      let used = 0;
      const take = (x, y, i) => {
        if (Math.abs(x) > 1 || Math.abs(y) > 1) { cellOf[i] = -1; return; }
        const ix = Math.min(nBins - 1, Math.max(0, Math.floor((x + 1) * 0.5 * nBins)));
        const iy = Math.min(nBins - 1, Math.max(0, Math.floor((y + 1) * 0.5 * nBins)));
        const c = iy * nBins + ix;
        hist[c]++;
        cellOf[i] = c;
        used++;
      };
      if (ok) {
        const pix = new Float32Array(texW * texH * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, readT.fb);
        gl.readPixels(0, 0, texW, texH, gl.RGBA, gl.FLOAT, pix);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        for (let i = 0; i < count; i++) take(pix[i * 4], pix[i * 4 + 1], i);
      } else {
        for (let i = 0; i < count; i++) take(cpu.pos[i * 2], cpu.pos[i * 2 + 1], i);
      }
      const uniform = used / (nBins * nBins);
      const thresh = 4 * uniform;
      let on = 0;
      for (let i = 0; i < count; i++) {
        const c = cellOf[i];
        if (c >= 0 && hist[c] > thresh) on++;
      }
      let cellsOver = 0;
      for (let i = 0; i < hist.length; i++) if (hist[i] > thresh) cellsOver++;
      return {
        bins: nBins, count: used, uniform, thresh,
        onRidge: on, frac: used ? on / used : 0, cellsOver
      };
    },
    captureFirst,
    setRecFade(a) { recFade = a; },
    setNodePull(v) { P.nodePull = v; },
    setSound,
    bench(n = 120) {
      const out = [];
      const px = new Uint8Array(4);
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        stepFrame();
        render();
        if (ok) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        out.push(performance.now() - t0);
      }
      out.sort((a, b) => a - b);
      return { avg: out.reduce((a, b) => a + b, 0) / n, p50: out[n >> 1], p95: out[Math.floor(n * 0.95)], max: out[n - 1], backend, format: fmtName };
    },
    reset() {
      const rand = mulberry32(seed);
      const data = allocData(rand);
      stepCount = 0; simT = 0; frame = 0;
      knockT = -1e9; hasPointer = false; snapping = false;
      index = (rec || og) ? P.recModeB : P.startMode;
      indexV = 0; recFade = 0;
      setMixFromIndex(index);
      if (ok) {
        gl.bindTexture(gl.TEXTURE_2D, readT.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, texW, texH, 0, gl.RGBA, gl.FLOAT, data);
      } else initCpu(data);
      if (rec || og) prerun(P.prerun, P.recModeB);
      else if (reduced) prerun(P.prerun);
      render();
      if (rec || og) captureFirst();
    },
    destroy() {
      stop();
      window.removeEventListener('resize', layout);
      reducedQ.removeEventListener('change', onReduced);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      if (audio) { try { audio.osc.stop(); audio.ctx.close(); } catch (_) {} }
      stage.remove();
      removeStyle();
    }
  };

  return api;
}
