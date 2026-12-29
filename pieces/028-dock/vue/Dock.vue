<script setup>
// Lumen 028 · Dock — Vue 3 SFC port
// Liquid-glass bottom dock (nav capsule + detachable mini player) over a music library.
// WebGL glass pass: refraction, magnification, chromatic dispersion, frost and blended glass shapes.
// Springs: lens 220/24, shape 210/25, expand 190/24, scroll 170/26, press 420/30.
import { onMounted, onBeforeUnmount, ref } from 'vue';

const props = defineProps({
  demo: { type: Boolean, default: false },
  sound: { type: Boolean, default: true },
});

// Lumen 028 · Dock — shared engine for the component ports.
// Floating liquid-glass bottom navigation for a music app: the music viewport is painted
// into an offscreen 2D canvas and a WebGL pass renders the blended glass shapes, refracting,
// magnifying and dispersing the painted scene in real time.
function mountDock(host, opts = {}) {
  // =====================================================================
  // Lumen 028 · Dock — floating liquid-glass bottom navigation for a music app.
  // The whole music viewport is painted into an offscreen 2D canvas; a WebGL
  // pass renders the glass shapes (blended glass shapes) and refracts,
  // magnifies and disperses that painted scene in real time.
  // =====================================================================

  // ---------- constants ----------
  const SPRING_LENS = { k: 220, c: 24 };      // lens position (brief: stiffness 220, damping 24)
  const SPRING_SHAPE = { k: 210, c: 25 };     // capsule split / merge morph
  const SPRING_EXPAND = { k: 210, c: 25 };    // mini-player expand / collapse
  const SPRING_SCROLL = { k: 170, c: 26 };
  const SPRING_PRESS = { k: 420, c: 30 };

  const DOCK = {
    margin: 14,
    bottom: 22,
    h: 64,
    gap: 10,
    miniW: 150,
    lensInset: 5,
    cardH: 192,
    cardBottom: 22,
  };

  const GLASS = {
    refract: 13,
    rimBand: 13,
    magnify: 1.05,
    disperse: 0.45,
    frost: 9.0,        // collapsed glass interior blur; the 13px rim band stays at 0.7
    tint: 0.42,
    tintExpanded: 0.94,   // expanded Now Playing card: near-opaque obsidian, no text bleed-through
    goo: 6,            // separate capsules at rest
    gooActive: 22,     // blended capsules only while expanding or collapsing
  };

  const STRETCH = { max: 0.20, velRef: 1400 };
  const AUDIO = { peak: 0.085, freq: 2100, dur: 0.045 }; // peak ~ -21.4 dBFS
  const DEMO_LOOP = 7.5;
  const TABS = ['Listen', 'Library', 'Radio', 'Search'];

  const LIST_BOTTOM_PAD = 176; // dock (64) + bottom margin (22) + breathing room, so the last rows scroll clear of the dock

  const TRACKS = [
    { t: 'Amber Static', a: 'Halden Grey', d: '3:42', art: 0 },
    { t: 'Low Tide Radio', a: 'Mira Solenne', d: '4:08', art: 1 },
    { t: 'Paper Satellites', a: 'Orrin Vale', d: '2:57', art: 2 },
    { t: 'Nightshift Lines', a: 'Kite & Lumen', d: '5:11', art: 3 },
    { t: 'Slow Copper', a: 'Juno Ardent', d: '3:26', art: 4 },
    { t: 'Glasshouse', a: 'Thessaly', d: '4:33', art: 5 },
    { t: 'Northern Rooms', a: 'Halden Grey', d: '3:15', art: 2 },
    { t: 'Velvet Circuit', a: 'Mira Solenne', d: '3:58', art: 0 },
    { t: 'Faded Marquee', a: 'Orrin Vale', d: '4:20', art: 3 },
    { t: 'Quiet Engines', a: 'Kite & Lumen', d: '2:44', art: 1 },
  ];

  const ALBUMS = [
    { t: 'Afterglow Tapes', a: 'Halden Grey', art: 3 },
    { t: 'Soft Machines', a: 'Thessaly', art: 5 },
    { t: 'Copper Hour', a: 'Juno Ardent', art: 4 },
    { t: 'Longwave', a: 'Mira Solenne', art: 1 },
    { t: 'Room Tone', a: 'Orrin Vale', art: 2 },
  ];

  // Warm / neutral artwork palettes only (no green, no purple).
  const ART = [
    ['#3A2418', '#B8693A', '#F0C9A0', '#1A100B'],
    ['#1B2230', '#4C5E7A', '#D8C7AE', '#0C0F15'],
    ['#2B211C', '#8A6A52', '#E8DCCB', '#120E0C'],
    ['#33170F', '#A8432A', '#F2B27A', '#160A07'],
    ['#26221E', '#C9A36A', '#F4EBDD', '#0F0D0B'],
    ['#1E1A17', '#6B5647', '#D6B48C', '#0B0908'],
  ];

  const COL = {
    bg: '#0B0B0C',
    text: '#F2EFEA',
    sub: '#9A968F',
    faint: '#66625D',
    amber: '#FFB547',
    line: 'rgba(255,255,255,0.07)',
  };

  // ---------- helpers ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (a, b) => ((a % b) + b) % b;
  const FONT = '"Inter Var", ui-sans-serif, system-ui, sans-serif';

  class Spring {
    constructor(v, p) { this.x = v; this.v = 0; this.t = v; this.p = p; }
    step(dt) {
      let left = dt;
      while (left > 0) {
        const h = Math.min(left, 1 / 120);
        const a = -this.p.k * (this.x - this.t) - this.p.c * this.v;
        this.v += a * h;
        this.x += this.v * h;
        left -= h;
      }
    }
    snap(v) { this.x = v; this.t = v; this.v = 0; }
  }

  // ---------- setup ----------
  const ogQ = false, recQ = false, cardQ = false, demoQ = !!opts.demo;
  const still = ogQ || cardQ;
  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches;
  const onReduced = e => { reduced = e.matches; };
  reducedMQ.addEventListener?.('change', onReduced);

  const app = host;
  const stage = document.createElement('div');
  stage.className = 'stage-shell';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'application');
  stage.setAttribute('aria-label', 'Dock. Use Left and Right arrows to switch tabs, Enter to expand the player.');
  const canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  const overlay = document.createElement('canvas');
  overlay.style.pointerEvents = 'none';
  stage.appendChild(overlay);
  const octx = overlay.getContext('2d');
  app.appendChild(stage);

  const scene = document.createElement('canvas');
  const sctx = scene.getContext('2d');

  // ---------- state ----------
  let W = 390, H = 800, DPR = 1;
  let tab = 0;
  const scrollS = [0, 1, 2, 3].map(() => new Spring(0, SPRING_SCROLL));
  const contentH = [0, 0, 0, 0];
  const tabFade = [1, 0, 0, 0];
  const tabDX = [0, 0, 0, 0];
  // Page switch: the old page fades out linearly in 100ms; the new page waits 80ms, then fades in
  // over 180ms with cubic-bezier(0.22, 1, 0.36, 1) while sliding in 12px from the switch direction.
  let shownTab = 0, prevTab = 0, switchAt = -10, switchDir = 1, switchFrom = [1, 0, 0, 0];
  function bezX(u, x1, x2) { const v = 1 - u; return 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u; }
  function bezY(u, y1, y2) { const v = 1 - u; return 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u; }
  function cssEase(x, x1, y1, x2, y2) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let lo = 0, hi = 1, u = x;
    for (let i = 0; i < 24; i++) { u = (lo + hi) / 2; if (bezX(u, x1, x2) < x) lo = u; else hi = u; }
    return bezY(u, y1, y2);
  }
  function updatePages(dt) {
    if (tab !== shownTab) {
      switchDir = tab > shownTab ? 1 : -1;
      prevTab = shownTab; shownTab = tab; switchAt = time;
      switchFrom = tabFade.slice();
    }
    const el = time - switchAt;
    if (reduced) {
      const k = Math.min(1, dt / 0.16 + 0.0);
      const el = time - switchAt;
      for (let t = 0; t < 4; t++) {
        const goal = t === tab ? 1 : 0;
        if (el >= 0.16 || switchAt < 0) tabFade[t] = goal;
        else tabFade[t] = switchFrom[t] + (goal - switchFrom[t]) * clamp(el / 0.16, 0, 1);
        tabDX[t] = 0;
      }
      return;
    }
    for (let t = 0; t < 4; t++) { tabFade[t] = 0; tabDX[t] = 0; }
    if (el >= 0.26 || switchAt < 0) { tabFade[tab] = 1; return; }
    const out = switchFrom[prevTab] * (1 - clamp(el / 0.100, 0, 1));
    const e = cssEase(clamp((el - 0.080) / 0.180, 0, 1), 0.22, 1, 0.36, 1);
    const inn = switchFrom[tab] + (1 - switchFrom[tab]) * e;
    if (prevTab !== tab) tabFade[prevTab] = out;
    tabFade[tab] = inn;
    tabDX[tab] = (1 - e) * 12 * switchDir * (1 - switchFrom[tab]);
  }

  const lensX = new Spring(0, SPRING_LENS);
  const lensW = new Spring(1, SPRING_SHAPE);
  const expand = new Spring(0, SPRING_EXPAND);
  const press = new Spring(0, SPRING_PRESS);
  const miniPress = new Spring(0, SPRING_PRESS);

  let playing = true;
  let progress = 0.36;
  let trackIdx = 0;
  let trackPrev = 0, trackSwapAt = -10, trackDir = 1;
  function noteTrack(prev, dir) { trackPrev = prev; trackDir = dir; trackSwapAt = time; }
  let draggingLens = false;
  let userActive = false;
  let demoClock = 0;
  let demoTab = 0;
  let time = 0;

  const L = {};
  function layout() {
    const m = DOCK.margin;
    L.dockY = H - DOCK.bottom - DOCK.h / 2;
    L.miniW = Math.min(DOCK.miniW, W * 0.40);
    L.miniR = W - m - L.miniW / 2;
    L.navL = m;
    L.navR = W - m - L.miniW - DOCK.gap;
    L.navW = L.navR - L.navL;
    L.navC = (L.navL + L.navR) / 2;
    L.tabW = L.navW / 4;
    L.cardL = m;
    L.cardR = W - m;
    L.cardB = H - DOCK.cardBottom;
    L.cardT = L.cardB - DOCK.cardH;
  }
  const tabCX = i => L.navL + L.tabW * (i + 0.5);

  function resize() {
    W = Math.max(200, Math.round(stage.clientWidth));
    H = Math.max(320, Math.round(stage.clientHeight));
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [canvas, scene, overlay]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
    layout();
    if (!lensX.x) lensX.snap(tabCX(tab));
    glResize();
  }
  
  // ---------- WebGL ----------
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  let prog = null, tex = null, frostTex = null, uni = {}, glOK = false;
  const frostCanvas = document.createElement('canvas');
  const fctx = frostCanvas.getContext('2d');
  const smallCanvas = document.createElement('canvas');
  const smallCtx = smallCanvas.getContext('2d');
  function prepareFrost(ec) {
    const fw = Math.max(1, Math.round(W / 2)), fh = Math.max(1, Math.round(H / 2));
    if (frostCanvas.width !== fw) frostCanvas.width = fw;
    if (frostCanvas.height !== fh) frostCanvas.height = fh;
    const sigma = lerp(GLASS.frost, 14, ec) * 0.55;
    fctx.filter = 'none';
    fctx.fillStyle = COL.bg; fctx.fillRect(0, 0, fw, fh);
    fctx.imageSmoothingEnabled = true;
    if (typeof fctx.filter === 'string') {
      fctx.filter = 'blur(' + (sigma / 2).toFixed(2) + 'px)';
      fctx.drawImage(scene, 0, 0, fw, fh);
      fctx.filter = 'none';
    } else {
      const sw = Math.max(1, Math.round(W / sigma)), sh = Math.max(1, Math.round(H / sigma));
      smallCanvas.width = sw; smallCanvas.height = sh;
      smallCtx.drawImage(scene, 0, 0, sw, sh);
      fctx.drawImage(smallCanvas, 0, 0, fw, fh);
    }
  }

  const VS = [
    'attribute vec2 aPos;',
    'void main() { gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  const FS = [
    'precision highp float;',
    'uniform sampler2D uTex;',
    'uniform sampler2D uFrostTex;',
    'uniform vec2 uRes;',
    'uniform float uDpr;',
    'uniform vec4 uNav;',
    'uniform float uNavR;',
    'uniform float uNavA;',
    'uniform vec4 uMini;',
    'uniform float uMiniR;',
    'uniform vec4 uLens;',
    'uniform float uLensR;',
    'uniform float uLensA;',
    'uniform float uGoo;',
    'uniform vec4 uP;',
    'uniform float uFrost;',
    'uniform float uTint;',
    'uniform float uTintX;',
    'uniform float uPress;',
    'uniform float uExpand;',
    'float sdRR(vec2 p, vec2 c, vec2 b, float r) {',
    '  vec2 d = abs(p - c) - b + r;',
    '  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;',
    '}',
    'float smin(float a, float b, float k) {',
    '  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
    '  return mix(b, a, h) - k * h * (1.0 - h);',
    '}',
    'vec3 scene(vec2 p) {',
    '  vec2 uv = vec2(p.x / (uRes.x / uDpr), 1.0 - p.y / (uRes.y / uDpr));',
    '  return texture2D(uTex, clamp(uv, 0.0, 1.0)).rgb;',
    '}',
    'vec3 sceneFrost(vec2 p) {',
    '  vec2 uv = vec2(p.x / (uRes.x / uDpr), 1.0 - p.y / (uRes.y / uDpr));',
    '  return texture2D(uFrostTex, clamp(uv, 0.0, 1.0)).rgb;',
    '}',
    'vec3 sceneBlur(vec2 p, float r) {',
    '  vec3 c = scene(p) * 0.28;',
    '  c += scene(p + vec2(r, 0.0)) * 0.12;',
    '  c += scene(p - vec2(r, 0.0)) * 0.12;',
    '  c += scene(p + vec2(0.0, r)) * 0.12;',
    '  c += scene(p - vec2(0.0, r)) * 0.12;',
    '  float d = r * 0.7071;',
    '  c += scene(p + vec2(d, d)) * 0.06;',
    '  c += scene(p + vec2(-d, d)) * 0.06;',
    '  c += scene(p + vec2(d, -d)) * 0.06;',
    '  c += scene(p + vec2(-d, -d)) * 0.06;',
    '  return c;',
    '}',
    'float glassSDF(vec2 p) {',
    '  float nav = sdRR(p, uNav.xy, uNav.zw, uNavR);',
    '  float mini = sdRR(p, uMini.xy, uMini.zw, uMiniR);',
    '  return smin(nav, mini, uGoo);',
    '}',
    'float lensSDF(vec2 p) { return sdRR(p, uLens.xy, uLens.zw, uLensR); }',
    'void main() {',
    '  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;',
    '  vec3 base = scene(px);',
    '  float d = glassSDF(px);',
    '  float sh = smoothstep(26.0, 0.0, d + 6.0) * 0.42;',
    '  vec3 col = base * (1.0 - sh * step(0.0, d));',
    '  if (d < 1.5) {',
    '    float e = 0.75;',
    '    vec2 g = vec2(glassSDF(px + vec2(e, 0.0)) - glassSDF(px - vec2(e, 0.0)),',
    '                  glassSDF(px + vec2(0.0, e)) - glassSDF(px - vec2(0.0, e)));',
    '    vec2 n = g / max(length(g), 1e-4);',
    '    float inside = max(-d, 0.0);',
    '    float rim = 1.0 - smoothstep(0.0, uP.y, inside);',
    '    rim = rim * rim;',
    '    float dl = lensSDF(px);',
    '    float lensIn = (1.0 - smoothstep(-1.0, 1.5, dl)) * uLensA;',
    '    float lensRim = (1.0 - smoothstep(0.0, 9.0, abs(dl))) * uLensA;',
    '    vec2 gl2 = vec2(lensSDF(px + vec2(e, 0.0)) - lensSDF(px - vec2(e, 0.0)),',
    '                    lensSDF(px + vec2(0.0, e)) - lensSDF(px - vec2(0.0, e)));',
    '    vec2 nl = gl2 / max(length(gl2), 1e-4);',
    '    vec2 c = uMini.xy;',
    '    float inNav = 1.0 - smoothstep(-2.0, 2.0, sdRR(px, uNav.xy, uNav.zw, uNavR));',
    '    c = mix(uMini.xy, uNav.xy, inNav * uNavA);',
    '    float mag = mix(1.0, uP.z, 0.55 + 0.45 * lensIn);',
    '    vec2 sp = c + (px - c) / mag;',
    '    sp -= n * rim * uP.x;',
    '    sp += nl * lensRim * 6.0 * step(dl, 0.0);',
    '    float disp = uP.w * (rim + lensRim * 0.6);',
    '    float ex = clamp(uExpand, 0.0, 1.0);',
    '    float rimMask = 1.0 - smoothstep(uP.y - 5.0, uP.y, inside);',
    '    vec3 refr;',
    '    refr.r = sceneFrost(sp - n * disp).r;',
    '    refr.g = sceneFrost(sp).g;',
    '    refr.b = sceneFrost(sp + n * disp).b;',
    '    if (rimMask > 0.001) {',
    '      float rimBlur = mix(0.7, 14.0, ex);',
    '      vec3 cr;',
    '      cr.r = sceneBlur(sp - n * disp, rimBlur).r;',
    '      cr.g = sceneBlur(sp, rimBlur).g;',
    '      cr.b = sceneBlur(sp + n * disp, rimBlur).b;',
    '      refr = mix(refr, cr, rimMask);',
    '    }',
    '    float lum = dot(refr, vec3(0.299, 0.587, 0.114));',
    '    refr = mix(refr, vec3(lum), 0.08);',
    '    float tint = mix(uTint, uTintX, smoothstep(0.0, 0.45, ex));',
    '    refr = refr * (1.0 - tint) + mix(vec3(0.07, 0.067, 0.063), vec3(0.0627, 0.0627, 0.0745), ex);',
    '    refr += lensIn * 0.05;',
    '    refr += uPress * 0.02;',
    '    float aa = 1.0 / uDpr;',
    '    float edge = 1.0 - smoothstep(0.0, 1.3 * aa + 0.6, abs(d + 0.7));',
    '    float lightDir = clamp(dot(n, normalize(vec2(-0.55, -0.83))), -1.0, 1.0);',
    '    float spec = edge * (0.22 + 0.55 * smoothstep(-0.6, 1.0, lightDir));',
    '    float inner = (1.0 - smoothstep(0.6, 3.2, abs(d + 2.6))) * 0.10 * smoothstep(-0.2, 1.0, -lightDir);',
    '    float sheen = (1.0 - smoothstep(0.0, 22.0, inside)) * smoothstep(0.2, 1.0, -n.y) * 0.05;',
    '    refr += vec3(spec) + vec3(inner) + vec3(sheen);',
    '    float inGlass = d < -1.0 ? 1.0 : 0.0;',
    '    float lring = (1.0 - smoothstep(0.0, 1.2, abs(dl))) * uLensA * inGlass;',
    '    refr += vec3(lring * 0.20);',
    '    float ltop = lring * smoothstep(0.0, 1.0, -nl.y) * 0.18;',
    '    refr += vec3(ltop);',
    '    float mask = 1.0 - smoothstep(-0.8 * aa - 0.3, 0.8 * aa + 0.3, d);',
    '    col = mix(col, refr, mask);',
    '  }',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function initGL() {
    if (!gl) return;
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uTex', 'uFrostTex', 'uRes', 'uDpr', 'uNav', 'uNavR', 'uNavA', 'uMini', 'uMiniR', 'uLens', 'uLensR', 'uLensA', 'uGoo', 'uP', 'uFrost', 'uTint', 'uTintX', 'uPress', 'uExpand'])
      uni[n] = gl.getUniformLocation(prog, n);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    frostTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, frostTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    glOK = true;
  }
  function glResize() { if (gl) gl.viewport(0, 0, canvas.width, canvas.height); }

  // ---------- scene painting ----------
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgb(' + Math.round((n >> 16) * k) + ',' + Math.round(((n >> 8) & 255) * k) + ',' + Math.round((n & 255) * k) + ')';
  }
  // Narrow screens (<= 600px viewport) fill the display, which has its own status bar:
  // no fake status bar there, and the content moves up by 36px.
  const isNarrow = () => window.innerWidth <= 600;
  const topShift = () => (isNarrow() ? 36 : 0);

  function paintArt(ctx, x, y, s, idx, r) {
    const p = ART[idx % ART.length];
    ctx.save();
    rr(ctx, x, y, s, s, r ?? s * 0.08);
    ctx.clip();
    const g = ctx.createLinearGradient(x, y, x + s, y + s);
    g.addColorStop(0, p[0]); g.addColorStop(1, p[3]);
    ctx.fillStyle = g; ctx.fillRect(x, y, s, s);
    const k = idx % 6;
    if (k === 0) {
      const rg = ctx.createRadialGradient(x + s * 0.5, y + s * 0.62, 0, x + s * 0.5, y + s * 0.62, s * 0.42);
      rg.addColorStop(0, p[2]); rg.addColorStop(0.55, p[1]); rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = 'rgba(255,240,220,0.22)'; ctx.lineWidth = s * 0.012;
      for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.arc(x + s * 0.5, y + s * 0.62, s * 0.1 * i, 0, Math.PI * 2); ctx.stroke(); }
    } else if (k === 1) {
      ctx.fillStyle = p[1];
      ctx.beginPath(); ctx.arc(x + s * 0.66, y + s * 0.36, s * 0.26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p[2];
      for (let i = 0; i < 6; i++) ctx.fillRect(x, y + s * (0.62 + i * 0.055), s, s * 0.018);
    } else if (k === 2) {
      ctx.fillStyle = p[2];
      ctx.beginPath(); ctx.moveTo(x, y + s); ctx.lineTo(x + s * 0.5, y + s * 0.18); ctx.lineTo(x + s, y + s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p[1];
      ctx.beginPath(); ctx.moveTo(x + s * 0.2, y + s); ctx.lineTo(x + s * 0.72, y + s * 0.42); ctx.lineTo(x + s * 1.1, y + s); ctx.closePath(); ctx.fill();
    } else if (k === 3) {
      const rg = ctx.createRadialGradient(x + s * 0.35, y + s * 0.3, 0, x + s * 0.35, y + s * 0.3, s * 0.9);
      rg.addColorStop(0, p[2]); rg.addColorStop(0.4, p[1]); rg.addColorStop(1, p[3]);
      ctx.fillStyle = rg; ctx.fillRect(x, y, s, s);
      ctx.fillStyle = 'rgba(10,6,4,0.55)';
      ctx.beginPath(); ctx.arc(x + s * 0.7, y + s * 0.72, s * 0.3, 0, Math.PI * 2); ctx.fill();
    } else if (k === 4) {
      ctx.fillStyle = p[2]; ctx.fillRect(x, y, s, s);
      ctx.fillStyle = p[1];
      ctx.beginPath(); ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p[0];
      ctx.beginPath(); ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.07, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = p[0]; ctx.lineWidth = s * 0.02;
      ctx.beginPath(); ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.4, 0, Math.PI * 2); ctx.stroke();
    } else {
      const baseA = ctx.globalAlpha;
      ctx.globalAlpha = baseA * 0.85;
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 ? p[1] : p[2];
        ctx.fillRect(x + s * (i / 9), y + s * (0.15 + 0.07 * ((i * 3) % 5)), s / 9 - s * 0.012, s * 0.7);
      }
      ctx.globalAlpha = baseA;
    }
    const vg = ctx.createLinearGradient(x, y, x, y + s);
    vg.addColorStop(0, 'rgba(255,255,255,0.06)'); vg.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vg; ctx.fillRect(x, y, s, s);
    ctx.restore();
  }

  function fit(ctx, str, size, weight, maxW) {
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    if (ctx.measureText(str).width <= maxW) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }

  function cardLabel(ctx, str, x, y, size, minSize, weight, color, maxW) {
    let fs = size;
    ctx.font = weight + ' ' + fs + 'px ' + FONT;
    while (fs > minSize && ctx.measureText(str).width > maxW) {
      fs = Math.max(minSize, fs - 0.5);
      ctx.font = weight + ' ' + fs + 'px ' + FONT;
    }
    text(ctx, fit(ctx, str, fs, weight, Math.max(0, maxW)), x, y, fs, weight, color);
  }

  function text(ctx, str, x, y, size, weight, color, align = 'left') {
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function icon(ctx, name, cx, cy, s, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.scale(s / 24, s / 24);
    ctx.beginPath();
    if (name === 'Listen') {
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-3, -4.6); ctx.lineTo(4.6, 0); ctx.lineTo(-3, 4.6); ctx.closePath(); ctx.stroke();
    } else if (name === 'Library') {
      rr(ctx, -9.5, -8, 5.5, 16, 1.6); ctx.stroke();
      rr(ctx, -1.5, -8, 5.5, 16, 1.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6.5, -7.2); ctx.lineTo(9.6, 7.4); ctx.stroke();
    } else if (name === 'Radio') {
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
      for (const r of [5.6, 9.2]) {
        ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.22, Math.PI * 0.78); ctx.stroke();
      }
    } else if (name === 'Search') {
      ctx.arc(-1.5, -1.5, 6.6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3.4, 3.4); ctx.lineTo(9, 9); ctx.stroke();
    } else if (name === 'play') {
      ctx.moveTo(-6, -8.5); ctx.lineTo(8, 0); ctx.lineTo(-6, 8.5); ctx.closePath(); ctx.fill();
    } else if (name === 'pause') {
      rr(ctx, -7, -8.5, 4.6, 17, 1.5); ctx.fill();
      rr(ctx, 2.4, -8.5, 4.6, 17, 1.5); ctx.fill();
    } else if (name === 'next') {
      ctx.moveTo(-8, -7.5); ctx.lineTo(3, 0); ctx.lineTo(-8, 7.5); ctx.closePath(); ctx.fill();
      rr(ctx, 4.6, -7.5, 3, 15, 1.2); ctx.fill();
    } else if (name === 'prev') {
      ctx.moveTo(8, -7.5); ctx.lineTo(-3, 0); ctx.lineTo(8, 7.5); ctx.closePath(); ctx.fill();
      rr(ctx, -7.6, -7.5, 3, 15, 1.2); ctx.fill();
    }
    ctx.restore();
  }

  function header(ctx, title, sub) {
    text(ctx, sub, 22, 78, 13, 500, COL.sub);
    text(ctx, title, 22, 112, 32, 700, COL.text);
  }

  function sectionTitle(ctx, s, y) { text(ctx, s, 22, y, 19, 650, COL.text); }

  function trackRow(ctx, tr, y) {
    const s = 50;
    paintArt(ctx, 22, y, s, tr.art, 8);
    text(ctx, tr.t, 86, y + 21, 15.5, 560, COL.text);
    text(ctx, tr.a, 86, y + 40, 13, 450, COL.sub);
    text(ctx, tr.d, W - 22, y + 31, 12.5, 450, COL.faint, 'right');
    ctx.fillStyle = COL.line; ctx.fillRect(86, y + s + 9, W - 86 - 22, 1);
  }

  function paintTab(ctx, t, alpha, dx = 0) {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(dx, -scrollS[t].x - topShift());
    if (t === 0) {
      header(ctx, 'Listen Now', 'SATURDAY EVENING');
      const hw = W - 44, hh = 196;
      ctx.save(); rr(ctx, 22, 132, hw, hh, 20); ctx.clip();
      paintArt(ctx, 22, 132, hw, 3, 20);
      const hg = ctx.createLinearGradient(0, 132, 0, 132 + hh);
      hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(0,0,0,0.62)');
      ctx.fillStyle = hg; ctx.fillRect(22, 132, hw, hh);
      ctx.restore();
      text(ctx, 'FEATURED ALBUM', 40, 282, 11, 600, 'rgba(242,239,234,0.72)');
      text(ctx, 'Nightshift Lines', 40, 308, 24, 700, COL.text);
      sectionTitle(ctx, 'Made For You', 366);
      const aw = 132;
      for (let i = 0; i < ALBUMS.length; i++) {
        const x = 22 + i * (aw + 14);
        paintArt(ctx, x, 382, aw, ALBUMS[i].art, 14);
        text(ctx, ALBUMS[i].t, x, 536, 14, 560, COL.text);
        text(ctx, ALBUMS[i].a, x, 554, 12.5, 450, COL.sub);
      }
      sectionTitle(ctx, 'Recently Played', 594);
      for (let i = 0; i < TRACKS.length; i++) trackRow(ctx, TRACKS[i], 612 + i * 68);
      contentH[0] = 612 + TRACKS.length * 68 + LIST_BOTTOM_PAD;
    } else if (t === 1) {
      header(ctx, 'Library', 'YOUR COLLECTION');
      const chips = ['Playlists', 'Artists', 'Albums', 'Songs'];
      let cx = 22;
      ctx.font = '550 13.5px ' + FONT;
      chips.forEach((c, i) => {
        const w = ctx.measureText(c).width + 28;
        rr(ctx, cx, 132, w, 32, 16);
        ctx.fillStyle = i === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)'; ctx.fill();
        text(ctx, c, cx + w / 2, 152.5, 13.5, 550, i === 0 ? COL.text : COL.sub, 'center');
        cx += w + 8;
      });
      for (let i = 0; i < TRACKS.length + 4; i++) trackRow(ctx, TRACKS[i % TRACKS.length], 188 + i * 68);
      contentH[1] = 188 + (TRACKS.length + 4) * 68 + LIST_BOTTOM_PAD;
    } else if (t === 2) {
      header(ctx, 'Radio', 'LIVE STATIONS');
      const names = ['Late Signals', 'Warm Static', 'Copper FM', 'Low Orbit'];
      const who = ['HALDEN GREY', 'THESSALY', 'JUNO ARDENT', 'MIRA SOLENNE'];
      const withs = ['With Orrin Vale & more', 'With Kite & Lumen', 'With Halden Grey', 'With Thessaly'];
      for (let i = 0; i < 4; i++) {
        const y = 134 + i * 118;
        const w = W - 44;
        const art = (i + 1) % 6;
        rr(ctx, 22, y, w, 104, 18);
        const rg = ctx.createLinearGradient(22, y, 22 + w, y + 104);
        rg.addColorStop(0, shade(ART[art][1], 0.35)); rg.addColorStop(1, shade(ART[art][0], 0.35));
        ctx.fillStyle = rg; ctx.fill();
        paintArt(ctx, 22 + w - 14 - 72, y + 16, 72, art, 12);
        const avail = (22 + w - 14 - 72) - 10 - 40;
        cardLabel(ctx, who[i] + ' STATION', 40, y + 30, 11, 8, 600, 'rgba(242,239,234,0.7)', avail);
        cardLabel(ctx, names[i], 40, y + 60, 22, 12, 700, COL.text, avail);
        cardLabel(ctx, withs[i], 40, y + 84, 13, 9, 450, 'rgba(242,239,234,0.7)', avail);
      }
      sectionTitle(ctx, 'Stations For You', 134 + 4 * 118 + 22);
      for (let i = 0; i < 6; i++) trackRow(ctx, TRACKS[(i + 3) % TRACKS.length], 134 + 4 * 118 + 40 + i * 68);
      contentH[2] = 134 + 4 * 118 + 40 + 6 * 68 + LIST_BOTTOM_PAD;
    } else {
      header(ctx, 'Search', 'FIND ANYTHING');
      rr(ctx, 22, 130, W - 44, 44, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
      icon(ctx, 'Search', 46, 152, 18, COL.sub);
      text(ctx, 'Artists, songs, albums', 64, 157, 16, 450, COL.sub);
      sectionTitle(ctx, 'Browse', 214);
      const cats = [['Late Night', 0], ['Focus', 4], ['Warm Up', 3], ['Commute', 1], ['Acoustic', 2], ['Instrumental', 5], ['Live', 3], ['Chill', 0]];
      const cw = (W - 44 - 12) / 2;
      ctx.font = '650 11px ' + FONT;
      const stacked = cats.some(c => ctx.measureText(c[0]).width > cw - 12 - 48 - 8 - 14);
      cats.forEach((c, i) => {
        const x = 22 + (i % 2) * (cw + 12), y = 230 + Math.floor(i / 2) * 92;
        rr(ctx, x, y, cw, 80, 14);
        const cg = ctx.createLinearGradient(x, y, x + cw, y + 80);
        cg.addColorStop(0, shade(ART[c[1]][1], 0.35)); cg.addColorStop(1, shade(ART[c[1]][0], 0.35));
        ctx.fillStyle = cg; ctx.fill();
        if (stacked) {
          cardLabel(ctx, c[0], x + 12, y + 27, 16, 10, 650, COL.text, cw - 24);
          paintArt(ctx, x + cw - 10 - 40, y + 80 - 8 - 40, 40, c[1], 9);
        } else {
          ctx.font = '650 16px ' + FONT;
          const need = ctx.measureText(c[0]).width;
          const cover = clamp(Math.floor(cw - 12 - 8 - 14 - need), 48, 56);
          paintArt(ctx, x + cw - 12 - cover, y + (80 - cover) / 2, cover, c[1], 10);
          const avail = cw - 12 - cover - 8 - 14;
          cardLabel(ctx, c[0], x + 14, y + 45, 16, 11, 650, COL.text, avail);
        }
      });
      contentH[3] = 230 + 4 * 92 + LIST_BOTTOM_PAD;
    }
    ctx.restore();
  }
  
  function paintDockContents(ctx, G, part) {
    if (part === 'nav') return;
    const e = G.e;
    const ec = clamp(e, 0, 1);
    // Shared cover + title: one element travels and scales (40 -> 64) from the mini player
    // slot to the expanded card slot, instead of two copies cross-fading.
    const miniS = 40;
    const miniL = L.miniR - L.miniW / 2;
    const x0 = miniL + 12, y0 = L.dockY - miniS / 2;
    const x1 = L.cardL + 18, y1 = L.cardT + 28;
    const ax = lerp(x0, x1, ec), ay = lerp(y0, y1, ec), as = lerp(miniS, 64, ec);
    const tx0 = x0 + miniS + 8, ty0 = L.dockY - 2;
    const tx1 = L.cardL + 98, ty1 = L.cardT + 56;
    const tX = lerp(tx0, tx1, ec), tY = lerp(ty0, ty1, ec);
    const tSize = lerp(12, 17, ec), tWeight = Math.round(lerp(600, 650, ec));
    const aSize = lerp(10.5, 13.5, ec);
    const aDY = lerp(15, 22, ec);
    const drawTrack = (idx, dx, alpha) => {
      if (alpha <= 0.001) return;
      const tr = TRACKS[idx];
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(dx, 0);
      paintArt(ctx, ax, ay, as, tr.art, lerp(9, 12, ec));
      const maxW = ec < 0.5 ? (miniL + L.miniW - 8 - tx0) : (L.cardR - 64 - tx1);
      text(ctx, fit(ctx, tr.t, tSize, tWeight, Math.max(40, maxW)), tX, tY, tSize, tWeight, COL.text);
      text(ctx, fit(ctx, tr.a, aSize, 450, Math.max(40, maxW)), tX, tY + aDY, aSize, 450, COL.sub);
      ctx.restore();
    };
    // Track change handoff: cover and title slide 16px horizontally over 220ms.
    const hu = clamp((time - trackSwapAt) / 0.22, 0, 1);
    if (hu < 1 && trackPrev !== trackIdx) {
      const he = 1 - Math.pow(1 - hu, 3);
      drawTrack(trackPrev, -trackDir * 16 * he, 1 - he);
      drawTrack(trackIdx, trackDir * 16 * (1 - he), he);
    } else {
      drawTrack(trackIdx, 0, 1);
    }

    if (e > 0.001) {
      const L0 = L.cardL, T0 = L.cardT;
      const rest = clamp((ec - 0.85) / 0.15, 0, 1);
      ctx.save();
      ctx.globalAlpha = clamp((ec - 0.35) / 0.5, 0, 1);
      rr(ctx, G.mini.cx - 18, G.mini.cy - G.mini.hh + 10, 36, 4.5, 2.25); ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
      ctx.restore();
      if (rest > 0.001) {
        ctx.save();
        ctx.globalAlpha = rest;
        const glassL = G.mini.cx - G.mini.hw, glassR = G.mini.cx + G.mini.hw;
        const glassT = G.mini.cy - G.mini.hh;
        const glassC = G.mini.cx;
        const bx = glassR - 42;
        ctx.fillStyle = 'rgba(242,239,234,0.75)';
        for (let i = 0; i < 4; i++) {
          const hgt = playing && !reduced ? 5 + 9 * Math.abs(Math.sin(time * 5 + i * 1.3)) : 6;
          rr(ctx, bx + i * 5, glassT + 62 - hgt / 2, 3, hgt, 1.5); ctx.fill();
        }
        const px0 = glassL + 20, px1 = glassR - 20, py = ay + as + 24;
        rr(ctx, px0, py - 2, px1 - px0, 4, 2); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
        rr(ctx, px0, py - 2, Math.max(4, (px1 - px0) * progress), 4, 2); ctx.fillStyle = COL.amber; ctx.fill();
        const kx = px0 + (px1 - px0) * progress;
        ctx.beginPath(); ctx.arc(kx, py, 5.5, 0, Math.PI * 2); ctx.fillStyle = COL.text; ctx.fill();
        const total = 222;
        const cur = Math.floor(total * progress);
        const fmt = v => Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
        text(ctx, fmt(cur), px0, py + 18, 11, 500, COL.faint);
        text(ctx, '-' + fmt(total - cur), px1, py + 18, 11, 500, COL.faint, 'right');
        const cy = py + 40;
        icon(ctx, 'prev', glassC - 64, cy, 22, COL.text);
        ctx.beginPath(); ctx.arc(glassC, cy, 22, 0, Math.PI * 2); ctx.fillStyle = '#F2EFEA'; ctx.fill();
        icon(ctx, playing ? 'pause' : 'play', glassC + (playing ? 0 : 1.5), cy, 22, '#111113');
        icon(ctx, 'next', glassC + 64, cy, 22, COL.text);
        ctx.restore();
      }
    }
  }

  function geometry() {
    const e = clamp(expand.x, -0.08, 1.08);
    const ec = clamp(e, 0, 1);
    const smooth = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    // Nav contents are fully gone before ec = 0.2, in both directions.
    const navA = 1 - smooth(0, 0.18, ec);
    const goo = lerp(GLASS.goo, GLASS.gooActive, smooth(0, 0.2, ec) * (1 - smooth(0.75, 1, ec)));
    const miniL0 = L.miniR - L.miniW / 2, miniR0 = L.miniR + L.miniW / 2;
    const mL = lerp(miniL0, L.cardL, e), mR = lerp(miniR0, L.cardR, e);
    const mT = lerp(L.dockY - DOCK.h / 2, L.cardT, e), mB = lerp(L.dockY + DOCK.h / 2, L.cardB, e);
    const mRad = lerp(DOCK.h / 2, 30, ec);
    const ps = 1 - 0.04 * clamp(miniPress.x, 0, 1) * (1 - ec);
    const cx = (mL + mR) / 2, cy = (mT + mB) / 2;
    const hw = (mR - mL) / 2 * ps, hh = (mB - mT) / 2 * ps;
    // The nav capsule merges into the player between ec 0.15 and 0.6.
    const merge = smooth(0.15, 0.6, ec);
    const navX = lerp(L.navC, cx, merge);
    const navY = lerp(L.dockY, cy, merge);
    const navHW = lerp(L.navW / 2, hw * 0.9, merge);
    const navHH = lerp(DOCK.h / 2, hh * 0.9, merge);
    const navScale = navHH / (DOCK.h / 2);

    const vel = lensX.v;
    const sp = reduced ? 0 : clamp(vel / STRETCH.velRef, -1, 1);
    const stretch = STRETCH.max * Math.abs(sp) + 0.10 * clamp(press.x, 0, 1);
    const baseHW = L.tabW / 2 - DOCK.lensInset + 2;
    const lhw = baseHW * (1 + stretch) * lensW.x * navScale;
    const lhh = (DOCK.h / 2 - DOCK.lensInset) * (1 - stretch * 0.35) * (1 + 0.05 * clamp(press.x, 0, 1)) * navScale;
    const lcx = navX + (lensX.x - L.navC) * (navHW / (L.navW / 2)) + sp * 4;
    return {
      e, ec, navA, goo,
      nav: { cx: navX, cy: navY, hw: navHW, hh: navHH, r: Math.min(navHH, lerp(DOCK.h / 2, mRad, merge)) },
      navY,
      mini: { cx, cy, hw, hh, r: Math.min(mRad, hw, hh) },
      miniY: cy,
      lens: { cx: lcx, cy: navY, hw: lhw, hh: lhh, r: lhh },
      lensA: navA * clamp(lensW.x, 0, 1),
    };
  }

  // Draw each nav item as a whole: magnify the item under the lens around its own center,
  // and keep every icon and label inside the rounded capsule, without overlapping neighbors.
  function paintNav(ctx, G) {
    if (G.navA <= 0.01) return;
    const sc = G.nav.hh / (DOCK.h / 2);
    const tabW = L.tabW * sc;
    const pad = 5 * sc;
    const radius = Math.max(1, G.nav.hh - pad);
    const capL = G.nav.cx - G.nav.hw + G.nav.hh;
    const capR = G.nav.cx + G.nav.hw - G.nav.hh;
    const labelY = G.navY + 18 * sc;
    const dy = Math.abs(labelY - G.navY) + 3 * sc;
    const ext = Math.sqrt(Math.max(0, radius * radius - dy * dy));
    const safeL = capL - ext, safeR = capR + ext;
    const gap = 4 * sc;

    const items = TABS.map((name, i) => {
      const baseX = G.nav.cx + (tabCX(i) - L.navC) * sc;
      const dist = Math.abs(baseX - G.lens.cx) / Math.max(1, tabW);
      const u = clamp((dist - 0.2) / 0.6, 0, 1);
      const mag = 1 + 0.08 * (1 - u * u * (3 - 2 * u)) * clamp(G.lensA, 0, 1);
      return { name, baseX, mag, sel: i === tab, weight: i === tab ? 600 : 500 };
    });

    let fitScale = 1;
    for (let n = 0; n < 12; n++) {
      items.forEach(it => {
        it.size = 10.5 * sc * it.mag * fitScale;
        ctx.font = it.weight + ' ' + it.size + 'px ' + FONT;
        ctx.textAlign = 'center';
        const m = ctx.measureText(it.name);
        it.left = m.actualBoundingBoxLeft;
        it.right = m.actualBoundingBoxRight;
        it.cx = safeL + it.left <= safeR - it.right
          ? clamp(it.baseX, safeL + it.left, safeR - it.right)
          : (safeL + safeR + it.left - it.right) / 2;
      });
      const total = items.reduce((sum, it) => sum + it.left + it.right, 0) + gap * (items.length - 1);
      if (total <= safeR - safeL) break;
      fitScale *= 0.92;
    }
    // Keep a gap between neighboring labels while staying inside the capsule.
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1], b = items[i];
      b.cx = Math.max(b.cx, a.cx + a.right + gap + b.left);
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const limit = i === items.length - 1
        ? safeR - it.right
        : items[i + 1].cx - items[i + 1].left - gap - it.right;
      it.cx = Math.min(it.cx, limit);
    }

    ctx.save();
    rr(ctx, G.nav.cx - G.nav.hw, G.navY - G.nav.hh, G.nav.hw * 2, G.nav.hh * 2, G.nav.hh);
    ctx.clip();
    items.forEach(it => {
      ctx.save();
      ctx.globalAlpha = G.navA;
      const iconSize = Math.min(23 * sc, Math.max(12 * sc, tabW - 8 * sc)) * it.mag;
      icon(ctx, it.name, it.cx, G.navY - 9 * sc, iconSize, it.sel ? COL.text : 'rgba(242,239,234,0.72)');
      ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 5;
      text(ctx, it.name, it.cx, labelY, it.size, it.weight, it.sel ? COL.text : 'rgba(242,239,234,0.82)', 'center');
      ctx.restore();
    });
    ctx.restore();
  }

  function clipGlass(ctx, g) {
    const inset = 1;
    rr(ctx, g.cx - g.hw + inset, g.cy - g.hh + inset,
       Math.max(0, g.hw * 2 - inset * 2), Math.max(0, g.hh * 2 - inset * 2),
       Math.max(0, Math.min(g.r, g.hw, g.hh) - inset));
    ctx.clip();
  }

  function paintOverlay(G) {
    octx.setTransform(DPR, 0, 0, DPR, 0, 0);
    octx.clearRect(0, 0, W, H);
    octx.save();
    clipGlass(octx, G.nav);
    paintNav(octx, G);
    octx.restore();
    octx.save();
    clipGlass(octx, G.mini);
    paintDockContents(octx, G, 'player');
    octx.restore();
  }

  function paintScene(G) {
    const ctx = sctx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, W, H);
    const ag = ctx.createRadialGradient(W * 0.5, 40, 0, W * 0.5, 40, 360);
    ag.addColorStop(0, 'rgba(255,255,255,0.035)'); ag.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ag; ctx.fillRect(0, 0, W, H);
    for (let t = 0; t < 4; t++) if (t !== tab) paintTab(ctx, t, tabFade[t], tabDX[t]);
    paintTab(ctx, tab, tabFade[tab], tabDX[tab]);
    // Bottom fade: a long gradient from dockTop - 72 down to the bottom edge (0.35 at the dock top,
    // at most 0.6 at the bottom), so list content keeps passing underneath the glass and stays refractable.
    const dockTop = H - DOCK.bottom - DOCK.h;
    const fs0 = dockTop - 72;
    const bf = ctx.createLinearGradient(0, fs0, 0, H);
    bf.addColorStop(0, 'rgba(11,11,12,0)');
    bf.addColorStop(72 / (H - fs0), 'rgba(11,11,12,0.35)');
    bf.addColorStop(1, 'rgba(11,11,12,0.6)');
    ctx.fillStyle = bf; ctx.fillRect(0, fs0, W, H - fs0);
    // Fixed status bar with a 56px ground-to-transparent pad beneath it.
    if (!isNarrow()) {
      const sg = ctx.createLinearGradient(0, 0, 0, 56);
      sg.addColorStop(0, 'rgba(11,11,12,1)'); sg.addColorStop(42 / 56, 'rgba(11,11,12,1)'); sg.addColorStop(48 / 56, 'rgba(11,11,12,0.7)'); sg.addColorStop(1, 'rgba(11,11,12,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, 56);
      text(ctx, '9:41', 30, 34, 14, 600, 'rgba(242,239,234,0.88)');
      ctx.fillStyle = 'rgba(242,239,234,0.88)';
      for (let i = 0; i < 4; i++) ctx.fillRect(W - 78 + i * 4.5, 33 - i * 2.2, 3, 4 + i * 2.2);
      rr(ctx, W - 52, 24, 22, 11, 3); ctx.strokeStyle = 'rgba(242,239,234,0.5)'; ctx.lineWidth = 1; ctx.stroke();
      rr(ctx, W - 50, 26, 15, 7, 2); ctx.fill();
    }
  }

  function render(G) {
    paintScene(G);
    if (glOK) {
      gl.useProgram(prog);
      prepareFrost(G.ec);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, frostTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frostCanvas);
      gl.uniform1i(uni.uFrostTex, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
      gl.uniform1i(uni.uTex, 0);
      gl.uniform2f(uni.uRes, canvas.width, canvas.height);
      gl.uniform1f(uni.uDpr, DPR);
      gl.uniform4f(uni.uNav, G.nav.cx, G.nav.cy, G.nav.hw, G.nav.hh);
      gl.uniform1f(uni.uNavR, G.nav.r);
      gl.uniform1f(uni.uNavA, G.navA);
      gl.uniform4f(uni.uMini, G.mini.cx, G.mini.cy, G.mini.hw, G.mini.hh);
      gl.uniform1f(uni.uMiniR, G.mini.r);
      gl.uniform4f(uni.uLens, G.lens.cx, G.lens.cy, G.lens.hw, G.lens.hh);
      gl.uniform1f(uni.uLensR, G.lens.r);
      gl.uniform1f(uni.uLensA, G.lensA);
      gl.uniform1f(uni.uGoo, G.goo);
      gl.uniform4f(uni.uP, GLASS.refract, GLASS.rimBand, GLASS.magnify, GLASS.disperse);
      gl.uniform1f(uni.uFrost, GLASS.frost);
      gl.uniform1f(uni.uTint, GLASS.tint);
      gl.uniform1f(uni.uTintX, GLASS.tintExpanded);
      gl.uniform1f(uni.uPress, clamp(press.x, 0, 1));
      gl.uniform1f(uni.uExpand, G.ec);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      const c = canvas.getContext('2d');
      if (c) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(scene, 0, 0); }
    }
    paintOverlay(G);
  }

  // ---------- audio ----------
  let actx = null, soundOn = opts.sound !== false;
  const soundBtn = opts.soundEl || null;
  const onSound = () => {
    soundOn = !soundOn;
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
  };
  soundBtn?.addEventListener('click', onSound);
  function unlockAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume().catch(() => {});
  }
  function tick(strength = 1) {
    if (!soundOn || !actx || actx.state !== 'running') return;
    const t0 = actx.currentTime;
    const o = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter();
    o.type = 'sine'; o.frequency.setValueAtTime(AUDIO.freq, t0);
    o.frequency.exponentialRampToValueAtTime(AUDIO.freq * 0.6, t0 + AUDIO.dur);
    f.type = 'highpass'; f.frequency.value = 800;
    const peak = AUDIO.peak * strength;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + AUDIO.dur);
    o.connect(f); f.connect(g); g.connect(actx.destination);
    o.start(t0); o.stop(t0 + AUDIO.dur + 0.01);
  }

  // ---------- actions ----------
  function selectTab(i) {
    i = clamp(i, 0, 3);
    if (i !== tab) { tab = i; tick(1); }
    lensX.t = tabCX(i);
    if (reduced) lensX.snap(tabCX(i));
  }
  function setExpanded(v) {
    const nv = v ? 1 : 0;
    if (nv !== expand.t) tick(0.8);
    expand.t = nv;
    if (reduced) expand.snap(nv);
  }
  function switchTrack(dir) {
    const prev = trackIdx;
    trackIdx = mod(trackIdx + dir, TRACKS.length);
    noteTrack(prev, dir >= 0 ? 1 : -1);
    progress = 0;
    tick(0.6);
  }

  // ---------- demo timeline ----------
  const demoEvents = [
    { at: 0.0, fn: () => { demoTab = 0; expand.t = 0; } },
    { at: 0.9, fn: () => { demoTab = 1; } },
    { at: 1.8, fn: () => { demoTab = 2; } },
    { at: 2.7, fn: () => { demoTab = 3; } },
    { at: 3.7, fn: () => { demoTab = 1; } },
    { at: 4.6, fn: () => { expand.t = 1; } },
    { at: 5.9, fn: () => { const prev = trackIdx; trackIdx = mod(trackIdx + 1, TRACKS.length); noteTrack(prev, 1); progress = 0.1; } },
    { at: 6.7, fn: () => { expand.t = 0; } },
  ];
  function runDemo(dt) {
    const prev = demoClock;
    demoClock = mod(demoClock + dt, DEMO_LOOP);
    if (demoClock < prev) demoEvents[0].fn();
    for (const ev of demoEvents) if (ev.at > prev && ev.at <= demoClock) ev.fn();
    if (expand.t < 0.5) {
      tab = demoTab;
      lensX.t = tabCX(demoTab);
    }
    scrollS[tab].t = 40 + 40 * Math.sin(demoClock / DEMO_LOOP * Math.PI * 2);
  }


  // ---------- pointer input ----------
  let P = null;
  function localPt(ev) {
    const r = stage.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (W / r.width), y: (ev.clientY - r.top) * (H / r.height) };
  }
  function hitDock(p, G) {
    const inMini = p.x >= G.mini.cx - G.mini.hw - 6 && p.x <= G.mini.cx + G.mini.hw + 6 && p.y >= G.mini.cy - G.mini.hh - 8 && p.y <= G.mini.cy + G.mini.hh + 8;
    if (inMini) return 'mini';
    if (G.navA > 0.5 && p.x >= G.nav.cx - G.nav.hw - 4 && p.x <= G.nav.cx + G.nav.hw + 4 && p.y >= G.nav.cy - G.nav.hh - 8 && p.y <= G.nav.cy + G.nav.hh + 10) return 'nav';
    return null;
  }
  stage.addEventListener('pointerdown', ev => {
    if (ev.isTrusted) unlockAudio();
    userActive = true;
    stage.focus({ preventScroll: true });
    const p = localPt(ev);
    const G = geometry();
    const zone = hitDock(p, G);
    P = { id: ev.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, zone, moved: false, scroll0: scrollS[tab].x, lastY: p.y, lastT: performance.now(), vy: 0, e0: expand.x, pulled: false };
    try { stage.setPointerCapture(ev.pointerId); } catch {}
    if (zone === 'nav') press.t = 1;
    if (zone === 'mini') miniPress.t = 1;
    if (!zone) scrollS[tab].v = 0;
  });
  stage.addEventListener('pointermove', ev => {
    if (!P || ev.pointerId !== P.id) return;
    const p = localPt(ev);
    const dx = p.x - P.x0, dy = p.y - P.y0;
    if (Math.hypot(dx, dy) > 6) P.moved = true;
    const now = performance.now();
    const dtm = Math.max(1, now - P.lastT);
    P.vy = (p.y - P.lastY) / dtm * 1000;
    P.lastY = p.y; P.lastT = now;
    P.x = p.x; P.y = p.y;
    if (P.zone === 'nav') {
      if (P.moved) {
        draggingLens = true;
        const nx = clamp(p.x, tabCX(0), tabCX(3));
        lensX.t = nx;
        const near = clamp(Math.round((nx - L.navL) / L.tabW - 0.5), 0, 3);
        if (near !== tab) { tab = near; tick(0.7); }
      }
    } else if (P.zone === 'mini') {
      if (P.moved && Math.abs(dy) > Math.abs(dx) * 0.6) {
        const range = Math.max(40, (L.dockY - DOCK.h / 2) - L.cardT);
        const ne = P.e0 - dy / range;
        expand.t = clamp(ne, 0, 1);
        expand.x = expand.t; expand.v = 0;
        P.pulled = true;
      }
    } else {
      const maxS = Math.max(0, contentH[tab] - H);
      let ns = P.scroll0 - dy;
      if (ns < 0) ns *= 0.4;
      if (ns > maxS) ns = maxS + (ns - maxS) * 0.4;
      scrollS[tab].x = ns; scrollS[tab].t = ns;
    }
  });
  function endPointer(ev) {
    if (!P || (ev && ev.pointerId !== P.id)) return;
    const p = P; P = null;
    press.t = 0; miniPress.t = 0;
    if (p.zone === 'nav') {
      if (draggingLens) {
        draggingLens = false;
        const near = clamp(Math.round((lensX.t - L.navL) / L.tabW - 0.5), 0, 3);
        selectTab(near);
      } else {
        const i = clamp(Math.floor((p.x0 - L.navL) / L.tabW), 0, 3);
        selectTab(i);
      }
    } else if (p.zone === 'mini') {
      if (p.pulled) {
        let open = expand.x > 0.5;
        if (!reduced) {
          const range = Math.max(40, (L.dockY - DOCK.h / 2) - L.cardT);
          expand.v = clamp(-p.vy / range, -6, 6); // carry the release velocity, overshoot stays small
        }
        if (p.e0 < 0.5 && p.vy < -300) open = true;
        if (p.vy > 300) open = false;
        setExpanded(open);
      } else if (expand.x > 0.5) {
        const T0 = L.cardT, cy = T0 + 150;
        const x = p.x0, y = p.y0;
        if (Math.abs(y - cy) < 26 && Math.abs(x - W / 2) < 26) { playing = !playing; tick(0.6); }
        else if (Math.abs(y - cy) < 26 && Math.abs(x - (W / 2 + 64)) < 26) switchTrack(1);
        else if (Math.abs(y - cy) < 26 && Math.abs(x - (W / 2 - 64)) < 26) switchTrack(-1);
        else if (y < T0 + 26) setExpanded(false);
      } else {
        setExpanded(true);
      }
    } else {
      const maxS = Math.max(0, contentH[tab] - H);
      scrollS[tab].t = clamp(scrollS[tab].t - p.vy * 0.25, 0, maxS);
    }
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);
  stage.addEventListener('wheel', ev => {
    ev.preventDefault();
    userActive = true;
    const maxS = Math.max(0, contentH[tab] - H);
    scrollS[tab].t = clamp(scrollS[tab].t + ev.deltaY, 0, maxS);
  }, { passive: false });
  stage.addEventListener('keydown', ev => {
    if (ev.isTrusted) unlockAudio(); userActive = true;
    if (ev.key === 'ArrowRight') { if (expand.t > 0.5) switchTrack(1); else selectTab(tab + 1); ev.preventDefault(); }
    if (ev.key === 'ArrowLeft') { if (expand.t > 0.5) switchTrack(-1); else selectTab(tab - 1); ev.preventDefault(); }
    if (ev.key === 'Enter' || ev.key === ' ') { setExpanded(expand.t < 0.5); ev.preventDefault(); }
    if (ev.key === 'Escape') setExpanded(false);
  });

  // ---------- loop ----------
  let last = performance.now();
  let rafId = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;

    if (demoQ && !userActive && !reduced && !still) runDemo(dt);
    if (playing) progress = mod(progress + dt / 222, 1);

      for (const s of [lensX, lensW, expand, press, miniPress, ...scrollS]) s.step(dt);
    updatePages(dt);

    render(geometry());
    rafId = requestAnimationFrame(frame);
  }

  initGL();
  resize();
  lensX.snap(tabCX(0));
  const ro = new ResizeObserver(() => { resize(); lensX.t = tabCX(tab); }); ro.observe(stage);

  if (still) {
    tab = 1; for (let t = 0; t < 4; t++) tabFade[t] = t === 1 ? 1 : 0;
    lensX.snap(tabCX(1));
  }

  const api = {
    getState: () => ({ tab, lensX: lensX.x, lensT: lensX.t, expand: expand.x, expandT: expand.t, playing, trackIdx, progress, W, H, glOK, reduced, scroll: scrollS[tab].x, geo: geometry(), tabCX: [0, 1, 2, 3].map(tabCX) }),
    selectTab, setExpanded,
  };

  rafId = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    reducedMQ.removeEventListener?.('change', onReduced);
    soundBtn?.removeEventListener('click', onSound);
    if (actx) { actx.close().catch(() => {}); actx = null; }
    const lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    stage.remove();
  };
}

const hostRef = ref(null);
let dispose = null;
let styleEl = null;
onMounted(() => {
  styleEl = document.createElement('style');
  styleEl.textContent = "\n.dock-host { position: relative; width: 100%; height: 100%; min-height: 640px; display: grid; place-items: center; background: radial-gradient(640px 460px at 50% 48%, rgba(255, 181, 71, 0.03) 0%, rgba(255, 181, 71, 0.008) 45%, transparent 72%), #0A0A0B; font-family: \"Inter Var\", ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif; -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none; }\n.dock-host .stage-shell { position: relative; width: 390px; max-width: 100%; height: min(800px, 86vh); border-radius: 46px; background: #0B0B0C; overflow: hidden; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.085), 0 40px 100px rgba(0, 0, 0, 0.78), 0 12px 32px rgba(0, 0, 0, 0.55); isolation: isolate; touch-action: none; outline: none; }\n.dock-host .stage-shell:focus-visible { box-shadow: 0 0 0 2px rgba(242, 239, 234, 0.5), 0 40px 100px rgba(0, 0, 0, 0.78); }\n.dock-host .stage-shell canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }\n@media (max-width: 600px) { .dock-host .stage-shell { width: 100%; height: 100%; border-radius: 0; box-shadow: none; } }\n";
  document.head.appendChild(styleEl);
  dispose = mountDock(hostRef.value, { demo: props.demo, sound: props.sound });
});
onBeforeUnmount(() => {
  if (dispose) dispose();
  dispose = null;
  if (styleEl) styleEl.remove();
  styleEl = null;
});
</script>

<template>
  <div ref="hostRef" class="dock-host"></div>
</template>
