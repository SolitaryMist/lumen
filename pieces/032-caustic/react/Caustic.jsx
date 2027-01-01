import { useEffect, useRef } from 'react';

// Lumen 032 · Caustic — React port
// Blank glass wallet cards whose refracted caustics focus into digits on the table.
// Pure WebGL2 Jacobian mesh-deformation caustic solver with 24px feathered footprint mask,
// subtle tilt chromatic dispersion (zero green tint), single #FFB547 Default card dot,
// iOS DeviceOrientationEvent permission on first tap, and full unmount cleanup.

const CSS = "\n    :root {\n      --bg: #0B0B0C;\n      --table: #141210;\n      --text: #ECE8E1;\n      --text-2: #9A968E;\n      --text-3: #63605B;\n      --amber: #FFB547;\n      --hairline: rgba(255, 255, 255, 0.07);\n    }\n\n    .cs-root, .cs-root *, .cs-root *::before, .cs-root *::after { box-sizing: border-box; }\n\n    .cs-root {\n      height: 100%;\n      margin: 0;\n      background: var(--bg);\n      color: var(--text);\n      overflow: hidden;\n      font-family: \"Inter Var\", ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;\n      -webkit-font-smoothing: antialiased;\n      -moz-osx-font-smoothing: grayscale;\n      -webkit-tap-highlight-color: transparent;\n      overscroll-behavior: none;\n      user-select: none;\n      -webkit-user-select: none;\n    }\n\n    /* 3% film grain over obsidian ground */\n    .grain {\n      position: absolute;\n      inset: 0;\n      z-index: 40;\n      pointer-events: none;\n      opacity: 0.03;\n      background-image: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\");\n      background-size: 180px 180px;\n      mix-blend-mode: screen;\n    }\n\n    .site-bar {\n      position: absolute;\n      top: 0; left: 0; right: 0;\n      z-index: 30;\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      padding: 20px 24px 0;\n      pointer-events: none;\n    }\n    .piece-mark {\n      display: flex;\n      align-items: baseline;\n      gap: 10px;\n      font-size: 13px;\n      line-height: 1;\n      letter-spacing: -0.01em;\n    }\n    .piece-mark .no { color: var(--text-3); font-variant-numeric: tabular-nums; font-weight: 500; }\n    .piece-mark .name { color: #C9C6C0; font-weight: 500; }\n    .links {\n      display: flex;\n      align-items: center;\n      gap: 16px;\n      font-size: 13px;\n      line-height: 1;\n      pointer-events: auto;\n    }\n    .links a {\n      color: #8A8782;\n      text-decoration: none;\n      transition: color 0.15s ease;\n    }\n    .links a:hover, .links a:focus-visible { color: var(--text); }\n    .links a:focus-visible {\n      outline: 2px solid rgba(236, 232, 225, 0.55);\n      outline-offset: 4px;\n      border-radius: 6px;\n    }\n\n    #app {\n      position: relative;\n      width: 100%;\n      height: 100%;\n      display: grid;\n      place-items: center;\n      background: radial-gradient(95% 80% at 50% 42%, #131211 0%, #0B0B0C 66%, #080809 100%);\n    }\n\n    /* 390x844 phone frame on desktop, full-bleed on narrow screens */\n    .phone {\n      position: relative;\n      width: 390px;\n      height: 844px;\n      max-height: calc(100vh - 56px);\n      aspect-ratio: 390 / 844;\n      border-radius: 44px;\n      overflow: hidden;\n      background: var(--table);\n      border: 1px solid rgba(255, 255, 255, 0.08);\n      box-shadow:\n        0 34px 90px rgba(0, 0, 0, 0.72),\n        0 1px 0 rgba(255, 255, 255, 0.06) inset;\n      touch-action: none;\n      outline: none;\n    }\n    .phone:focus-visible {\n      box-shadow:\n        0 34px 90px rgba(0, 0, 0, 0.72),\n        0 0 0 2px rgba(236, 232, 225, 0.45);\n    }\n\n    @media (max-width: 440px), (max-height: 700px) {\n      .site-bar { display: none; }\n      .phone {\n        width: 100vw;\n        height: 100dvh;\n        max-height: 100dvh;\n        aspect-ratio: auto;\n        border-radius: 0;\n        border: 0;\n        box-shadow: none;\n      }\n    }\n\n    .cs-root.rec .site-bar,\n    .cs-root.poster .site-bar,\n    .cs-root.ogframe .site-bar { display: none; }\n\n    .cs-root.rec .phone,\n    .cs-root.poster .phone,\n    .cs-root.ogframe .phone {\n      width: 100vw;\n      height: 100vh;\n      max-height: 100vh;\n      aspect-ratio: auto;\n      border-radius: 0;\n      border: 0;\n      box-shadow: none;\n    }\n\n    .cs-root.ogframe .wallet-top,\n    .cs-root.ogframe .wallet-bottom,\n    .cs-root.ogframe .default-badge { display: none; }\n\n    .cs-root.poster .hint { display: none; }\n    .cs-root.rec .hint { opacity: 0.72; }\n    .cs-root.rec .default-badge { bottom: clamp(54px, 11.5vh, 132px); }\n    .cs-root.rec .wallet-bottom { bottom: clamp(14px, 3.6vh, 42px); gap: clamp(6px, 1.6vh, 18px); }\n    @media (min-width: 900px) and (min-height: 800px) {\n      .cs-root.rec .wallet-top { padding: 44px 56px 0; }\n      .cs-root.rec .wallet-title { font-size: 24px; }\n      .cs-root.rec .wallet-count { font-size: 22px; }\n      .cs-root.rec .default-badge { padding: 11px 24px 11px 18px; gap: 13px; font-size: 21px; }\n      .cs-root.rec .default-badge .dot-wrap { width: 22px; height: 22px; }\n      .cs-root.rec .default-badge .dot { width: 10px; height: 10px; }\n      .cs-root.rec .dots { gap: 18px; }\n      .cs-root.rec .dots button { width: 10px; height: 10px; }\n      .cs-root.rec .hint { font-size: 20px; }\n    }\n    @media (max-height: 440px) {\n      .cs-root.rec .wallet-top { padding: 12px 16px 0; }\n      .cs-root.rec .default-badge { bottom: 38px; padding: 3px 9px 3px 7px; font-size: 10px; gap: 6px; }\n      .cs-root.rec .wallet-bottom { bottom: 8px; gap: 5px; }\n      .cs-root.rec .hint { font-size: 9.5px; }\n    }\n\n    canvas.stage {\n      position: absolute;\n      inset: 0;\n      width: 100%;\n      height: 100%;\n      display: block;\n    }\n\n    /* Minimal wallet chrome */\n    .wallet-top {\n      position: absolute;\n      top: 0; left: 0; right: 0;\n      z-index: 10;\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      padding: max(22px, env(safe-area-inset-top)) 24px 0;\n      pointer-events: none;\n    }\n    .wallet-title {\n      font-size: 13px;\n      font-weight: 500;\n      letter-spacing: 0.08em;\n      text-transform: uppercase;\n      color: rgba(236, 232, 225, 0.62);\n    }\n    .wallet-count {\n      font-size: 12px;\n      font-weight: 500;\n      font-variant-numeric: tabular-nums;\n      letter-spacing: 0.04em;\n      color: rgba(236, 232, 225, 0.44);\n    }\n\n    /* Single amber element on the entire screen: active card's Default payment dot */\n    .default-badge {\n      position: absolute;\n      left: 50%;\n      bottom: 84px;\n      transform: translateX(-50%);\n      z-index: 12;\n      display: inline-flex;\n      align-items: center;\n      gap: 8px;\n      padding: 6px 13px 6px 10px;\n      border-radius: 999px;\n      background: rgba(20, 18, 16, 0.62);\n      border: 1px solid rgba(255, 255, 255, 0.08);\n      backdrop-filter: blur(10px);\n      -webkit-backdrop-filter: blur(10px);\n      color: rgba(236, 232, 225, 0.78);\n      font-size: 12px;\n      font-weight: 500;\n      letter-spacing: 0.02em;\n      pointer-events: auto;\n      appearance: none;\n      transition: opacity 0.25s ease, border-color 0.25s ease;\n    }\n    .default-badge .dot-wrap {\n      position: relative;\n      width: 14px;\n      height: 14px;\n      display: grid;\n      place-items: center;\n    }\n    .default-badge .dot-glow {\n      position: absolute;\n      inset: -6px;\n      border-radius: 50%;\n      z-index: 0;\n      background: radial-gradient(circle, rgba(255, 181, 71, 0.22) 0%, rgba(255, 181, 71, 0.08) 60%, rgba(255, 181, 71, 0) 100%);\n      transition: opacity 0.25s ease;\n    }\n    .default-badge .dot {\n      position: relative;\n      z-index: 1;\n      width: 6px;\n      height: 6px;\n      border-radius: 50%;\n      background: var(--amber);\n      transition: transform 0.25s ease;\n    }\n    .default-badge.is-other .dot-glow { opacity: 0; }\n    .default-badge.is-other .dot { background: rgba(236, 232, 225, 0.25); transform: scale(0.85); }\n    .default-badge.is-other { color: rgba(236, 232, 225, 0.45); }\n\n    /* Bottom pagination & hint */\n    .wallet-bottom {\n      position: absolute;\n      left: 0; right: 0;\n      bottom: max(22px, env(safe-area-inset-bottom));\n      z-index: 12;\n      display: flex;\n      flex-direction: column;\n      align-items: center;\n      gap: 12px;\n      pointer-events: none;\n    }\n    .dots {\n      display: flex;\n      align-items: center;\n      gap: 10px;\n      pointer-events: auto;\n    }\n    .dots button {\n      width: 24px;\n      height: 24px;\n      padding: 0;\n      border: 0;\n      background: transparent;\n      display: grid;\n      place-items: center;\n    }\n    .dots button span {\n      width: 5px;\n      height: 5px;\n      border-radius: 50%;\n      background: rgba(236, 232, 225, 0.24);\n      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.24s ease;\n    }\n    .dots button[aria-current=\"true\"] span {\n      background: rgba(236, 232, 225, 0.88);\n      transform: scale(1.45);\n    }\n    .dots button:focus-visible {\n      outline: 2px solid rgba(236, 232, 225, 0.5);\n      border-radius: 50%;\n    }\n    .hint {\n      font-size: 11.5px;\n      letter-spacing: 0.03em;\n      color: rgba(236, 232, 225, 0.38);\n      transition: opacity 0.4s ease;\n    }\n\n    .fallback {\n      position: absolute;\n      inset: 0;\n      display: none;\n      place-items: center;\n      padding: 32px;\n      text-align: center;\n      color: var(--text-2);\n      font-size: 14px;\n    }\n    .fallback.show { display: grid; }\n  ";

function mountCaustic(root, options = {}) {
  const offs = [];
  const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); offs.push(() => el.removeEventListener(type, fn, opts)); };
  const mapsBase = (options.mapsBase || '/032-caustic/maps').replace(/\/$/, '');
  let rafId = 0;
  let disposed = false;

    // ========================
    // Centralized parameters
    // ========================
    const PARAMS = {
      cards: [
        { id: 'card0', digits: '4821', tier: 'OBSIDIAN', map: mapsBase + '/card0.png' },
        { id: 'card1', digits: '7390', tier: 'ATELIER',  map: mapsBase + '/card1.png' },
        { id: 'card2', digits: '2046', tier: 'SOLSTICE', map: mapsBase + '/card2.png' },
        { id: 'card3', digits: '9154', tier: 'MERIDIAN', map: mapsBase + '/card3.png' },
        { id: 'card4', digits: '6408', tier: 'NOCTURNE', map: mapsBase + '/card4.png' },
      ],
      // Must match gen_caustics.py unified MAX_DISP = 57.0 over 384x240
      dispScaleU: 57.0 / 384.0,
      dispScaleV: 57.0 / 240.0,
      // Caustic mesh & FBO resolution
      meshCols: 300,
      meshRows: 188,
      fboWidth: 1024,
      fboHeight: 640,
      // Springs
      posStiffness: 220,
      posDamping: 25,
      tiltStiffness: 160,
      tiltDamping: 20,
      // Intro convergence duration (seconds)
      introDuration: 1.15,
      // DPR cap for mobile performance
      maxDpr: 2,
    };

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const query = new URLSearchParams(options.query || '');
    const isRec = query.has('rec');
    const isCard = query.has('card');
    const isOg = query.has('og');
    if (isRec) root.classList.add('rec');
    if (isCard) root.classList.add('poster');
    if (isOg) root.classList.add('ogframe');

    const phone = root.querySelector('.phone');
    const canvas = root.querySelector('canvas.stage');
    const counterEl = root.querySelector('.wallet-count');
    const dotsEl = root.querySelector('.dots');
    const defaultBadge = root.querySelector('.default-badge');
    const defaultLabel = root.querySelector('.default-label');
    const fallbackEl = root.querySelector('.fallback');

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      fallbackEl.classList.add('show');
      return;
    }

    // Build pagination dots
    const dotButtons = PARAMS.cards.map((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-label', c.tier + ' ending ' + c.digits);
      btn.setAttribute('aria-current', idx === 0 ? 'true' : 'false');
      const sp = document.createElement('span');
      btn.appendChild(sp);
      on(btn, 'click', () => goTo(idx));
      dotsEl.appendChild(btn);
      return btn;
    });

    // ========================
    // WebGL2 shader helpers
    // ========================
    function compileShader(type, src) {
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

    function createProgram(vsSrc, fsSrc) {
      const prog = gl.createProgram();
      const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
      const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        throw new Error('Program link error: ' + log);
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return prog;
    }

    // ========================
    // Pass 1: Evan Wallace Mesh-Deformation Caustic Solver (Instanced RGB Dispersion)
    // ========================
    const causticVS = `#version 300 es
    precision highp float;

    layout(location = 0) in vec2 aUv;

    uniform sampler2D uMapA;
    uniform sampler2D uMapB;
    uniform float uBlend;      // 0..1 between card A and card B
    uniform float uRipple;     // 0..1 water-ripple dissolution strength
    uniform float uTime;
    uniform vec2 uDispScale;   // (MAX_DISP/W, MAX_DISP/H)
    uniform vec2 uTilt;        // (-1..1, -1..1) light/card tilt
    uniform float uFocusLift;  // 0..1 card lift out of focal plane

    out vec2 vOldPos;
    out vec2 vNewPos;
    out vec2 vUv;
    flat out int vChan;

    vec2 decodeRG16Texel(sampler2D tex, ivec2 ij) {
      ivec2 sz = textureSize(tex, 0);
      ij = clamp(ij, ivec2(0), sz - 1);
      vec4 c = texelFetch(tex, ij, 0);
      float x = (c.r * 255.0 * 256.0 + c.b * 255.0) / 65535.0;
      float y = (c.g * 255.0 * 256.0 + c.a * 255.0) / 65535.0;
      return (vec2(x, y) - 0.5) * 2.0 * uDispScale;
    }

    vec2 decodeRG16(sampler2D tex, vec2 uv) {
      vec2 sz = vec2(textureSize(tex, 0));
      vec2 p = uv * sz - 0.5;
      ivec2 i0 = ivec2(floor(p));
      vec2 f = fract(p);
      vec2 a = decodeRG16Texel(tex, i0);
      vec2 b = decodeRG16Texel(tex, i0 + ivec2(1, 0));
      vec2 c = decodeRG16Texel(tex, i0 + ivec2(0, 1));
      vec2 d = decodeRG16Texel(tex, i0 + ivec2(1, 1));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    // Smooth organic flowing water-ripple gradient for transitions & intro
    vec2 waterRippleGrad(vec2 uv, float t) {
      vec2 p = uv * vec2(10.5, 6.8);
      float a = sin(p.x * 1.15 + t * 2.1 + sin(p.y * 1.4 - t * 1.3));
      float b = cos(p.y * 1.35 - t * 1.7 + cos(p.x * 1.1 + t * 1.5));
      float c = sin((p.x + p.y) * 1.6 - t * 2.6);
      float d = cos((p.x - p.y) * 1.8 + t * 2.2);
      vec2 g = vec2(
        0.52 * a + 0.34 * c - 0.28 * d,
        0.52 * b + 0.34 * c + 0.28 * d
      );
      // Taper gently near edges so light stays nicely bounded
      vec2 e = smoothstep(0.0, 0.08, uv) * smoothstep(1.0, 0.92, uv);
      return g * vec2(0.068, 0.095) * (e.x * e.y);
    }

    void main() {
      vChan = gl_InstanceID;
      vUv = aUv;
      vOldPos = aUv;

      vec2 dA = decodeRG16(uMapA, aUv);
      vec2 dB = decodeRG16(uMapB, aUv);
      vec2 targetDisp = mix(dA, dB, uBlend);

      // Blend with flowing water-ripple normal field during switch / intro
      vec2 rip = waterRippleGrad(aUv, uTime);
      vec2 disp = mix(targetDisp, rip, uRipple) + rip * 0.012 * uRipple;
      float chanScale = 1.0;

      // Focal-plane breathing: when card lifts out of the beam, distance D grows -> rays over-focus/bloom
      float focalMult = 1.0 + uFocusLift * 0.38;

      // Tilt shifts the refracted beam and adds slight nonlinear lens shear
      vec2 tiltShift = vec2(0.0);
      vec2 tiltShear = vec2(0.0);

      vec2 landed = aUv + disp * (chanScale * focalMult) + tiltShift + tiltShear;
      vNewPos = landed;

      // Map [0, 1] table region with small padding into clip space [-1, 1]
      // Note: image Y=0 is top in PNG, so flip Y for standard GL coordinates
      vec2 clip = (landed - 0.5) * vec2(1.84, -1.84);
      gl_Position = vec4(clip, 0.0, 1.0);
    }
    `;

    const causticFS = `#version 300 es
    precision highp float;

    in vec2 vOldPos;
    in vec2 vNewPos;
    in vec2 vUv;
    flat in int vChan;

    out vec4 fragColor;

    void main() {
      // Exact Jacobian area ratio: oldArea / newArea (Evan Wallace caustics)
      vec2 dOx = dFdx(vOldPos);
      vec2 dOy = dFdy(vOldPos);
      vec2 dNx = dFdx(vNewPos);
      vec2 dNy = dFdy(vNewPos);

      float oldArea = abs(dOx.x * dOy.y - dOx.y * dOy.x);
      float newArea = abs(dNx.x * dNy.y - dNx.y * dNy.x);

      float intensity = clamp(oldArea / max(newArea, 1e-7), 0.0, 10.0);

      // Softly feather outer border of glass slab
      vec2 edge = smoothstep(0.0, 0.025, vUv) * smoothstep(1.0, 0.975, vUv);
      intensity *= edge.x * edge.y;

      // Scale into RGBA8 range
      float v = intensity / 6.2;
      fragColor = vec4(v, v, v, 1.0);
    }
    `;

    // ========================
    // Pass 2: Full-Screen Scene Composite (Tabletop + Projected Caustics + Overhead Beam + 3D Glass Cards)
    // ========================
    const sceneVS = `#version 300 es
    precision highp float;
    const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    out vec2 vScreenUv;
    void main() {
      vec2 p = POS[gl_VertexID];
      vScreenUv = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.0, 1.0);
    }
    `;

    const sceneFS = `#version 300 es
    precision highp float;

    in vec2 vScreenUv;
    out vec4 fragColor;

    uniform sampler2D uCausticTex;
    uniform sampler2D uMapA;
    uniform sampler2D uMapB;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uPos;        // continuous carousel position 0..4
    uniform float uBlend;      // fractional blend for active pair
    uniform float uRipple;     // 0..1 water-ripple state
    uniform vec2 uTilt;        // -1..1 tilt
    uniform float uLift;       // 0..1 card lift during switch
    uniform float uBeamDim;    // subtle beam modulation during drag
    uniform float uReduced;    // 1.0 if prefers-reduced-motion
    uniform float uDpr;        // device pixel ratio (capped at 2)
    uniform float uRecLoop;    // >0 when in ?rec periodic loop (7.5s)
    uniform float uCardX[5];   // horizontal offset of each slab from the beam centre
    uniform float uParallax;   // table-pattern shift relative to the glass, scene units
    uniform vec2 uDotLayout;   // x: boundary before digits, y: rightmost original dot center

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    // Signed distance for rounded rectangle
    float sdRoundedBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
    }

    vec2 decodeGradTexel(sampler2D tex, ivec2 ij) {
      ivec2 sz = textureSize(tex, 0);
      ij = clamp(ij, ivec2(0), sz - 1);
      vec4 c = texelFetch(tex, ij, 0);
      float x = (c.r * 255.0 * 256.0 + c.b * 255.0) / 65535.0;
      float y = (c.g * 255.0 * 256.0 + c.a * 255.0) / 65535.0;
      return (vec2(x, y) - 0.5) * 2.0;
    }

    vec2 decodeGrad(sampler2D tex, vec2 uv) {
      vec2 sz = vec2(textureSize(tex, 0));
      vec2 p = clamp(uv, 0.0, 1.0) * sz - 0.5;
      ivec2 i0 = ivec2(floor(p));
      vec2 f = fract(p);
      return mix(
        mix(decodeGradTexel(tex, i0), decodeGradTexel(tex, i0 + ivec2(1, 0)), f.x),
        mix(decodeGradTexel(tex, i0 + ivec2(0, 1)), decodeGradTexel(tex, i0 + ivec2(1, 1)), f.x),
        f.y
      );
    }

    mat2 rotation(float a) {
      float c = cos(a), s = sin(a);
      return mat2(c, s, -s, c);
    }

    // Glass slab hovering low above its own projected footprint.
    const vec2 CARD_HALF = vec2(0.210, 0.158);
    const vec2 PROJ_HALF = vec2(0.207, 0.143);
    const float SLAB_DEPTH = 0.028;

    float viewFit(float aspect) {
      return aspect <= 0.72
        ? min(1.0, aspect / 0.486)
        : mix(1.16, 1.48, smoothstep(0.75, 1.65, aspect));
    }

    float baseAngle() {
      return -0.032 - uTilt.x * 0.020;
    }

    vec2 cardLocal(vec2 p, vec2 center, float angle, float scale) {
      vec2 q = rotation(-angle) * (p - center) / scale;
      float persp = 1.0 + q.y * (0.40 + uTilt.y * 0.12) + q.x * (0.03 + uTilt.x * 0.09);
      q *= persp;
      q.y /= 1.0 - uTilt.y * 0.045;
      return q;
    }

    vec2 beamCardCenter() {
      return vec2(0.005, 0.016 + uLift * 0.012);
    }

    vec2 projectionCenter() {
      return beamCardCenter() + vec2(0.0, -0.015)
           + vec2(uTilt.x * 0.004, uTilt.y * 0.0025);
    }

    float activeSlabFootprint(vec2 p) {
      vec2 cc = beamCardCenter();
      float angle = baseAngle();
      float dMin = 1e5;
      for (int k = 0; k < 5; k++) {
        float ox = uCardX[k];
        if (abs(ox) > 1.6) continue;
        float liftY = sin(clamp(abs(ox) / 0.55, 0.0, 1.0) * 3.14159265) * 0.010;
        vec2 center = cc + vec2(ox, liftY);
        float dk = sdRoundedBox(cardLocal(p, center, angle, 1.0), CARD_HALF, 0.026);
        dMin = min(dMin, dk);
      }
      return dMin;
    }

    float causticAt(vec2 f) {
      if (f.x <= 0.0 || f.x >= 1.0 || f.y <= 0.0 || f.y >= 1.0) return 0.0;
      return texture(uCausticTex, f).g * 6.2;
    }

    float focusedTone(float irr) {
      // Suppress residual light between strokes; retain sharp concentrated light.
      float sharp = smoothstep(0.85, 1.85, irr);
      float body = 1.0 - exp(-max(irr - 0.65, 0.0) * 0.40);
      return sharp * body;
    }

    float rippleTone(float irr) {
      float v = max(irr - 0.56, 0.0);
      return pow(1.0 - exp(-v * 0.68), 0.94);
    }

    float toneCaustic(float irr) {
      return mix(focusedTone(irr), rippleTone(irr), smoothstep(0.05, 0.85, uRipple));
    }

    float digitTone(float irr) {
      float focused = focusedTone(irr);
      float cover = smoothstep(0.85, 1.85, irr);
      // Clean, even fill with brighter contour and filament light.
      float filament = smoothstep(3.35, 5.65, irr);
      float digit = cover * mix(0.613, 1.028, filament);
      return mix(digit, rippleTone(irr), smoothstep(0.05, 0.85, uRipple));
    }

    float dotCoverage = 0.0;

    vec2 dotAnchorFromProjection(vec2 imageUv) {
      vec2 t = (vec2(imageUv.x, 1.0 - imageUv.y) - 0.5) * 2.0 * PROJ_HALF;
      t.x -= uTilt.y * t.y * 0.035;
      t.y *= 1.0 - uTilt.y * 0.045;
      vec2 cc = beamCardCenter();
      vec2 pc = projectionCenter();
      vec2 pt = pc;
      for (int i = 0; i < 6; i++) {
        float tp = 1.0 + (pt.y - cc.y) * (0.40 + uTilt.y * 0.10)
                       + (pt.x - cc.x) * (0.03 + uTilt.x * 0.07);
        pt = pc + rotation(baseAngle()) * (t / tp) * (1.0 + uLift * 0.025);
      }
      return pt + uTilt * uParallax;
    }

    float computeDotCoverage(vec2 screenP) {
      // 10 px diameter and 6 px clear spacing at the 1920x1080 reference scale.
      float unit = 1.0 / (1080.0 * 1.48);
      vec2 target = dotAnchorFromProjection(vec2(uDotLayout.y, 0.621875));
      vec2 cc = beamCardCenter();
      float nearest = 10.0;
      vec2 center = cc;
      for (int k = 0; k < 5; k++) {
        float ox = uCardX[k];
        if (abs(ox) < nearest) {
          nearest = abs(ox);
          float liftY = sin(clamp(abs(ox) / 0.55, 0.0, 1.0) * 3.14159265) * 0.010;
          center = cc + vec2(ox, liftY);
        }
      }

      vec2 anchor = target;
      for (int i = 0; i < 5; i++) {
        vec2 lens = cardLocal(anchor, center, baseAngle(), 1.0) / CARD_HALF;
        vec2 bend = vec2(sin(lens.y * 2.4 + 0.35) * 0.0015,
                         sin(lens.x * 2.8 - 0.25) * 0.0018);
        vec2 refr = (anchor - center) * -0.042 + bend
                  + vec2(0.0008, -0.0018) + uTilt * vec2(0.0025, 0.0025);
        anchor = target - refr;
      }
      if (distance(screenP, anchor) > 90.0 * unit) return 0.0;

      vec2 direction = rotation(baseAngle()) * vec2(1.0, 0.0);
      float fit = viewFit(uResolution.x / uResolution.y);
      float pixel = 1.0 / max(uResolution.y * fit, 1.0);
      float coverage = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 c = anchor - direction * float(i) * 16.0 * unit;
        float dist = distance(screenP, c);
        coverage = max(coverage, clamp((5.0 * unit - dist) / pixel + 0.5, 0.0, 1.0));
      }
      return coverage;
    }

    vec3 focusedComposite(vec2 f) {
      if (f.x <= 0.0 || f.x >= 1.0 || f.y <= 0.0 || f.y >= 1.0) return vec3(0.0);
      float irr = texture(uCausticTex, f).g * 6.2;
      vec2 uv = (f - 0.5) / 0.92 + 0.5;
      uv.y = 1.0 - uv.y;
      float digits = smoothstep(uDotLayout.x - 0.003, uDotLayout.x + 0.003, uv.x)
                   * smoothstep(0.43, 0.46, uv.y)
                   * (1.0 - smoothstep(0.79, 0.82, uv.y));
      float oldDots = (1.0 - smoothstep(uDotLayout.x - 0.003, uDotLayout.x + 0.003, uv.x))
                    * smoothstep(0.52, 0.55, uv.y)
                    * (1.0 - smoothstep(0.695, 0.725, uv.y));
      float rippleWeight = smoothstep(0.05, 0.85, uRipple);
      float original = toneCaustic(irr);
      float value = mix(original, digitTone(irr), digits);
      value = mix(value, value * rippleWeight, oldDots);
      value = mix(value, max(value, 0.86 * dotCoverage), (1.0 - rippleWeight));
      return vec3(value);
    }

    vec3 tableSurface(vec2 p) {
      vec3 warmWhite = vec3(0.96, 0.905, 0.815);
      vec3 tableBase = vec3(0.078, 0.071, 0.063);
      float n = noise2(p * vec2(150.0, 230.0));
      float broad = noise2(p * vec2(18.0, 28.0));

      // Flat stone table. The only surface texture is the 3% film grain overlay.
      float textureValue = 0.0;
      vec3 col = tableBase;

      vec2 pc = projectionCenter();

      vec2 cc = beamCardCenter();
      // Parallax: the table pattern shifts relative to the glass when tilted.
      vec2 pTable = p - uTilt * uParallax;
      vec2 q = rotation(-baseAngle()) * (pTable - pc) / (1.0 + uLift * 0.025);
      // The projected pattern lies on the table, with the same perspective as its surface.
      float tablePersp = 1.0 + (pTable.y - cc.y) * (0.40 + uTilt.y * 0.10)
                             + (pTable.x - cc.x) * (0.03 + uTilt.x * 0.07);
      q.y /= 1.0 - uTilt.y * 0.045;
      q *= tablePersp;
      q.x += uTilt.y * q.y * 0.035;
      vec2 projUv = q / PROJ_HALF * 0.5 + 0.5;
      vec2 fboUv = (projUv - 0.5) * 0.92 + 0.5;

      float light = focusedComposite(fboUv).x;
      vec3 lightCol = vec3(light);

      vec3 causticRgb = lightCol * warmWhite;
      float tiltAmount = clamp(length(uTilt), 0.0, 1.0);
      if (tiltAmount > 0.001) {
        // Half-strength color separation, only at light contours while tilted (zero green cast).
        vec2 dir = normalize(uTilt + vec2(0.0001));
        vec2 off = dir * vec2(0.0024, 0.0030) * tiltAmount;
        float lr = focusedComposite(fboUv - off).x;
        float lb = focusedComposite(fboUv + off).x;
        float disp = clamp((lr - lb) * 0.65, -0.5, 0.5);
        float baseL = light * 0.60 + 0.5 * (lr + lb) * 0.40;
        causticRgb = baseL * warmWhite + disp * vec3(0.36, 0.03, -0.38) * baseL;
      }

      // Mask the caustic and transition ripple strictly to the glass slab's projected footprint
      // with a 24 CSS px feathered edge so nothing ever spills onto the open table.
      float aspect = uResolution.x / uResolution.y;
      float fit = viewFit(aspect);
      float feather = (24.0 * uDpr) / max(uResolution.y * fit, 1.0);
      float dSlab = activeSlabFootprint(p);
      float focusedMask = 1.0 - smoothstep(-0.004, 0.001, dSlab);
      float rippleMask = 1.0 - smoothstep(-feather, 0.0, dSlab);
      float mask = mix(focusedMask, rippleMask, smoothstep(0.0, 0.12, uRipple));

      // Caustics only within the beam's lit area.
      vec2 source = vec2(-0.025 - uTilt.x * 0.025, 0.47);
      float bt = clamp((source.y - p.y) / max(source.y - cc.y, 0.001), 0.0, 1.0);
      float beamCenter = mix(source.x, cc.x, bt);
      float halfW = mix(0.035, CARD_HALF.x * 1.08, bt);
      float beamLit = 1.0 - smoothstep(0.72, 1.02, abs(p.x - beamCenter) / max(halfW, 0.001));
      float underGlass = 1.0 - smoothstep(-0.01, 0.05, activeSlabFootprint(p));
      beamLit = max(beamLit * smoothstep(cc.y - 0.22, cc.y + 0.02, p.y), underGlass);

      col += causticRgb * 0.92 * uBeamDim * mask * beamLit;
      return col;
    }

    float slabDistance(vec2 p, vec2 center, float angle, float scale, float amount) {
      return sdRoundedBox(cardLocal(p - vec2(0.0015, -SLAB_DEPTH) * amount * scale,
                                   center, angle, scale), CARD_HALF, 0.026) * scale;
    }

    vec3 glassCard(vec3 beneath, vec2 p, vec2 center, float angle, float scale, float inBeam) {
      vec3 warmWhite = vec3(0.96, 0.925, 0.86);
      vec2 q = cardLocal(p, center, angle, scale);
      float d = sdRoundedBox(q, CARD_HALF, 0.026) * scale;

      float bottomD = slabDistance(p, center, angle, scale, 1.0);
      float sideD = min(d, bottomD);
      for (int j = 1; j < 4; j++) {
        sideD = min(sideD, slabDistance(p, center, angle, scale, float(j) / 4.0));
      }
      float aa = 0.85 / uResolution.y;
      float top = 1.0 - smoothstep(-aa, aa, d);
      float whole = 1.0 - smoothstep(-aa, aa, sideD);
      if (whole <= 0.0) return beneath;

      vec2 uv = vec2(q.x / (2.0 * CARD_HALF.x) + 0.5,
                     0.5 - q.y / (2.0 * CARD_HALF.y));

      vec2 b = abs(q) - CARD_HALF + 0.026;
      vec2 outward;
      if (b.x > 0.0 && b.y > 0.0) outward = normalize(b) * sign(q);
      else if (b.x > b.y) outward = vec2(sign(q.x), 0.0);
      else outward = vec2(0.0, sign(q.y));
      vec2 worldOut = rotation(angle) * outward;

      float lighting = 0.42 + 0.58 * inBeam;
      vec3 face = vec3(0.0);
      if (top > 0.001) {
        float bevel = exp(min(d, 0.0) / 0.0090);
        // The table and its caustic are viewed through a clear lens-like slab.
        vec2 lens = q / CARD_HALF;
        vec2 bend = vec2(
          sin(lens.y * 2.4 + 0.35) * 0.0015,
          sin(lens.x * 2.8 - 0.25) * 0.0018
        );
        vec2 refr = (p - center) * -0.042
                  + bend
                  + vec2(0.0008, -0.0018)
                  + uTilt * vec2(0.0025, 0.0025)
                  - worldOut * bevel * 0.0055;
        face = tableSurface(p + refr);

        // Absorption through the glass darkens the transmitted light toward the bevel.
        float absorption = exp(min(d, 0.0) / 0.018);
        face *= 0.995 - 0.16 * absorption;

        // Narrow reflected strips on otherwise clear glass.
        float stripeCoord = uv.x * 0.72 + (1.0 - uv.y) * 0.48 - 0.30 - uTilt.x * 0.10 + uTilt.y * 0.06;
        float stripe = 1.0 - smoothstep(0.018, 0.023, abs(stripeCoord));
        float stripe2 = 1.0 - smoothstep(0.004, 0.008, abs(stripeCoord - 0.047));
        face += warmWhite * (stripe * 0.016 + stripe2 * 0.012) * (0.45 + 0.55 * inBeam);

        float upper = 0.5 + 0.5 * outward.y;
        float outerLine = exp(-abs(d) / (aa * 1.35));
        float innerLine = exp(-abs(d + 0.0080) / (aa * 1.05));
        face += warmWhite * (outerLine * (0.10 + 0.20 * upper)
                           + innerLine * (0.025 + 0.035 * (1.0 - upper))) * lighting;

        float backLine = exp(-abs(bottomD) / (aa * 1.1));
        face += warmWhite * backLine * 0.07 * lighting;

        float tiltAmount = clamp(length(uTilt), 0.0, 1.0);
        face += vec3(0.050, 0.008, -0.010) * outerLine * tiltAmount * 0.45;
        face += vec3(-0.010, 0.006, 0.055) * innerLine * tiltAmount * 0.45;
        face.g = min(face.g, max(face.r, face.b));
      }

      vec3 side = vec3(0.0);
      if (top < 0.999) {
        // Transparent polished side wall.
        side = tableSurface(p + vec2(-0.002, 0.006) - worldOut * 0.006);
        side = side * 0.48 + warmWhite * 0.025 * lighting;
        float bottomLine = exp(-abs(bottomD) / (aa * 1.25));
        side += warmWhite * bottomLine * 0.25 * lighting;
        float facet = exp(-pow((uv.x - 0.13 - uTilt.x * 0.05) / 0.035, 2.0))
                    + exp(-pow((uv.x - 0.88 - uTilt.x * 0.05) / 0.025, 2.0));
        side += warmWhite * facet * 0.22 * lighting;
        side.g = min(side.g, max(side.r, side.b));
      }

      return mix(beneath, mix(side, face, top), whole);
    }

    void main() {
      vec2 uv = vScreenUv;
      float aspect = uResolution.x / uResolution.y;
      float fit = viewFit(aspect);
      vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5) / fit;
      vec3 warmWhite = vec3(0.96, 0.905, 0.815);
      dotCoverage = computeDotCoverage(p);
      vec3 col = tableSurface(p);

      vec2 cc = beamCardCenter();
      vec2 pc = projectionCenter();
      float angle = baseAngle();

      // Overhead beam widens from the source to the full width of the card.
      vec2 source = vec2(-0.025 - uTilt.x * 0.025, 0.47);
      float t = clamp((source.y - p.y) / (source.y - cc.y), 0.0, 1.0);
      float beamCenter = mix(source.x, cc.x, t);
      float halfW = mix(0.035, CARD_HALF.x, t);
      float bx = abs(p.x - beamCenter) / halfW;
      float cone = 1.0 - smoothstep(0.78, 1.04, bx);
      cone *= smoothstep(0.0, 0.10, t);
      cone *= smoothstep(cc.y - 0.015, cc.y + 0.075, p.y);

      float rays = 0.72 + 0.28 * noise2(vec2((p.x-beamCenter)/max(halfW,0.01)*7.0 + 4.0, 1.7));
      float dust = 0.0;
      if (uReduced < 0.5) {
        float ang = uRecLoop > 0.5 ? (uTime / uRecLoop) * 6.2831853 : uTime * 0.45;
        vec2 drift = uRecLoop > 0.5
          ? vec2(sin(ang) * 0.24, cos(ang) * 0.24)
          : vec2(uTime * 0.12, -uTime * 0.22);
        vec2 dp = p * vec2(18.0, 14.0) + drift;
        dust = pow(max(noise2(dp) * noise2(dp * 2.3 - drift * 0.75), 0.0), 3.2) * 0.22;
      }
      col += warmWhite * cone * (0.085 * rays + dust) * uBeamDim;
      vec2 sd = (p-source)*vec2(1.0,2.5);
      col += warmWhite * exp(-dot(sd,sd)*180.0) * 0.12;

      // Soft shadow on the table separates the hovering slab from the light beneath it.
      float shadowD = sdRoundedBox(
        cardLocal(p - vec2(0.004, -0.010), cc, angle, 1.0),
        CARD_HALF + vec2(0.0, 0.013), 0.026);
      float shadow = 1.0 - smoothstep(-0.004, 0.018, shadowD);
      col *= 1.0 - 0.30 * shadow;

      // Slabs use choreographed offsets so the beam always keeps glass under it.
      for (int pass = 0; pass < 2; pass++) {
        for (int k = 0; k < 5; k++) {
          float ox = uCardX[k];
          if (abs(ox) > 1.6) continue;
          bool near = abs(ox) < 0.28;
          if ((pass == 0 && near) || (pass == 1 && !near)) continue;
          float inBeam = exp(-ox * ox * 8.0);
          float liftY = sin(clamp(abs(ox) / 0.55, 0.0, 1.0) * 3.14159265) * 0.010;
          vec2 center = cc + vec2(ox, liftY);
          col = glassCard(col, p, center, angle, 1.0, inBeam);
        }
      }

            float vig=1.0-smoothstep(0.45,0.92,length(uv-0.5)*1.15);
      col*=mix(0.80,1.0,vig);
      col=min(col,vec3(245.0/255.0));
      fragColor=vec4(col,1.0);
    }
    `;

    const causticProg = createProgram(causticVS, causticFS);
    const sceneProg = createProgram(sceneVS, sceneFS);

    // ========================
    // Build Caustic Grid Mesh
    // ========================
    const cols = PARAMS.meshCols;
    const rows = PARAMS.meshRows;
    const verts = new Float32Array(cols * rows * 2);
    let vi = 0;
    for (let y = 0; y < rows; y++) {
      const v = y / (rows - 1);
      for (let x = 0; x < cols; x++) {
        const u = x / (cols - 1);
        verts[vi++] = u;
        verts[vi++] = v;
      }
    }
    const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
    let ii = 0;
    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < cols - 1; x++) {
        const a = y * cols + x;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices[ii++] = a; indices[ii++] = b; indices[ii++] = c;
        indices[ii++] = b; indices[ii++] = d; indices[ii++] = c;
      }
    }

    const meshVao = gl.createVertexArray();
    gl.bindVertexArray(meshVao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    const emptyVao = gl.createVertexArray();

    // ========================
    // Caustic FBO (RGBA8 additive)
    // ========================
    const causticTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, causticTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PARAMS.fboWidth, PARAMS.fboHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const causticFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, causticFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, causticTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ========================
    // Load 5 Precomputed Inverse-Caustic Normal Maps
    // ========================
    const cardTextures = new Array(PARAMS.cards.length);
    let texturesReady = 0;

    function createNeutralTex() {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      const px = new Uint8Array([128, 128, 0, 0]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    PARAMS.cards.forEach((card, i) => {
      const tex = createNeutralTex();
      cardTextures[i] = tex;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
        // Use NEAREST for 16-bit packed RG16 decoding (prevents hi/lo byte wrap interpolation artifacts)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        texturesReady++;
        fboDirty = true;
      };
      img.src = card.map;
    });

    // Uniform locations
    const cLoc = {
      uMapA: gl.getUniformLocation(causticProg, 'uMapA'),
      uMapB: gl.getUniformLocation(causticProg, 'uMapB'),
      uBlend: gl.getUniformLocation(causticProg, 'uBlend'),
      uRipple: gl.getUniformLocation(causticProg, 'uRipple'),
      uTime: gl.getUniformLocation(causticProg, 'uTime'),
      uDispScale: gl.getUniformLocation(causticProg, 'uDispScale'),
      uTilt: gl.getUniformLocation(causticProg, 'uTilt'),
      uFocusLift: gl.getUniformLocation(causticProg, 'uFocusLift'),
    };
    const sLoc = {
      uCausticTex: gl.getUniformLocation(sceneProg, 'uCausticTex'),
      uMapA: gl.getUniformLocation(sceneProg, 'uMapA'),
      uMapB: gl.getUniformLocation(sceneProg, 'uMapB'),
      uResolution: gl.getUniformLocation(sceneProg, 'uResolution'),
      uTime: gl.getUniformLocation(sceneProg, 'uTime'),
      uPos: gl.getUniformLocation(sceneProg, 'uPos'),
      uBlend: gl.getUniformLocation(sceneProg, 'uBlend'),
      uRipple: gl.getUniformLocation(sceneProg, 'uRipple'),
      uTilt: gl.getUniformLocation(sceneProg, 'uTilt'),
      uLift: gl.getUniformLocation(sceneProg, 'uLift'),
      uBeamDim: gl.getUniformLocation(sceneProg, 'uBeamDim'),
      uReduced: gl.getUniformLocation(sceneProg, 'uReduced'),
      uDpr: gl.getUniformLocation(sceneProg, 'uDpr'),
      uRecLoop: gl.getUniformLocation(sceneProg, 'uRecLoop'),
      uCardX: gl.getUniformLocation(sceneProg, 'uCardX[0]'),
      uParallax: gl.getUniformLocation(sceneProg, 'uParallax'),
      uDotLayout: gl.getUniformLocation(sceneProg, 'uDotLayout'),
    };

    // ========================
    // Interaction & Spring State
    // ========================
    const state = {
      pos: 0,
      vel: 0,
      target: 0,
      activeIdx: 0,
      defaultIdx: 0,
      tiltX: 0,
      tiltY: 0,
      tiltVX: 0,
      tiltVY: 0,
      targetTiltX: 0,
      targetTiltY: 0,
      dragging: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastTime: 0,
      startPos: 0,
      dragVelX: 0,
      introProgress: reducedMotion ? 1.0 : 0.0,
      manualIntro: null,
      simTime: 0,
    };

    function updateChrome(idx) {
      state.activeIdx = idx;
      counterEl.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(PARAMS.cards.length).padStart(2, '0');
      dotButtons.forEach((btn, i) => btn.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      const isDef = idx === state.defaultIdx;
      defaultBadge.classList.toggle('is-other', !isDef);
      defaultLabel.textContent = isDef ? 'Default card' : 'Set as default';
    }

    on(defaultBadge, 'click', () => {
      state.defaultIdx = state.activeIdx;
      updateChrome(state.activeIdx);
    });

    function goTo(idx) {
      const clamped = Math.max(0, Math.min(PARAMS.cards.length - 1, idx));
      const from = Math.max(0, Math.min(PARAMS.cards.length - 1, Math.round(state.pos)));
      state.target = clamped;
      if (reducedMotion) {
        state.pos = clamped;
        state.vel = 0;
        switchAnim.active = false;
      } else if (clamped !== from) {
        beginTimedSwitch(from, clamped);
        state.pos = from;
        state.vel = 0;
      }
      updateChrome(clamped);
    }

    // Pointer interaction: horizontal drag switches cards, vertical drag tilts the light/card
    on(phone, 'pointerdown', (e) => {
      if (e.target.closest('button')) return;
      state.dragging = true;
      state.pointerId = e.pointerId;
      state.startX = e.clientX;
      state.startY = e.clientY;
      state.lastX = e.clientX;
      state.lastTime = performance.now();
      state.startPos = state.pos;
      state.dragVelX = 0;
      state.vel = 0;
      phone.setPointerCapture(e.pointerId);
    });

    on(phone, 'pointermove', (e) => {
      const rect = phone.getBoundingClientRect();
      if (!state.dragging) {
        // Subtle desktop hover tilt (light follows pointer gently)
        if (e.pointerType === 'mouse' && !reducedMotion) {
          const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2.0;
          const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2.0;
          state.targetTiltX = Math.max(-1, Math.min(1, nx * 0.42));
          state.targetTiltY = Math.max(-1, Math.min(1, -ny * 0.42));
        }
        return;
      }
      if (e.pointerId !== state.pointerId) return;

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const now = performance.now();
      const dt = Math.max(4, now - state.lastTime) / 1000;
      const stepDx = e.clientX - state.lastX;
      state.dragVelX = state.dragVelX * 0.65 + (stepDx / dt) * 0.35;
      state.lastX = e.clientX;
      state.lastTime = now;

      // 1:1 horizontal drag with soft rubber-band past endpoints
      const cardSpanPx = Math.max(190, rect.width * 0.56);
      let nextPos = state.startPos - dx / cardSpanPx;
      const maxIdx = PARAMS.cards.length - 1;
      if (nextPos < 0) nextPos *= 0.32;
      if (nextPos > maxIdx) nextPos = maxIdx + (nextPos - maxIdx) * 0.32;
      state.pos = nextPos;
      state.target = Math.max(0, Math.min(maxIdx, Math.round(nextPos)));
      updateChrome(state.target);

      // Vertical drag tilts the glass card & light angle to prove real optical refraction
      const tiltY = Math.max(-1, Math.min(1, -dy / (rect.height * 0.28)));
      const tiltX = Math.max(-1, Math.min(1, (dx / cardSpanPx) * 0.55));
      state.targetTiltX = tiltX;
      state.targetTiltY = tiltY;
    });

    function endDrag(e) {
      if (!state.dragging || e.pointerId !== state.pointerId) return;
      state.dragging = false;
      try { phone.releasePointerCapture(e.pointerId); } catch {}

      const rect = phone.getBoundingClientRect();
      const cardSpanPx = Math.max(190, rect.width * 0.56);
      const vCards = -state.dragVelX / cardSpanPx;
      // Momentum projection
      const projected = state.pos + vCards * 0.14;
      const maxIdx = PARAMS.cards.length - 1;
      const snap = Math.max(0, Math.min(maxIdx, Math.round(projected)));
      state.target = snap;
      state.vel = 0;
      const fromIdx = Math.max(0, Math.min(PARAMS.cards.length - 1, Math.round(state.startPos)));
      if (!reducedMotion && snap !== fromIdx) {
        beginTimedSwitch(fromIdx, snap);
        const dragged = Math.min(0.98, Math.abs(state.pos - fromIdx));
        switchAnim.clock = dragged * SWITCH_DUR;
      } else if (!reducedMotion) {
        switchAnim.active = false;
        state.pos = snap;
      }
      state.targetTiltX = 0;
      state.targetTiltY = 0;
      if (reducedMotion) {
        state.pos = snap;
        state.vel = 0;
      }
      updateChrome(snap);
    }

    on(phone, 'pointerup', endDrag);
    on(phone, 'pointercancel', endDrag);
    on(phone, 'pointerleave', () => {
      if (!state.dragging) {
        state.targetTiltX = 0;
        state.targetTiltY = 0;
      }
    });

    // Keyboard navigation
    on(phone, 'keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(state.target + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(state.target - 1);
      }
    });

    // Mobile device orientation tilt (iOS permission requested on first tap)
    let orientationAttached = false;
    let orientationRequested = false;
    function onDeviceOrientation(e) {
      if (state.dragging || reducedMotion) return;
      if (e.gamma == null || e.beta == null) return;
      const gx = Math.max(-1, Math.min(1, e.gamma / 28));
      const gy = Math.max(-1, Math.min(1, (e.beta - 42) / 28));
      state.targetTiltX = gx * 0.65;
      state.targetTiltY = -gy * 0.65;
    }
    function attachOrientation() {
      if (orientationAttached) return;
      orientationAttached = true;
      on(window, 'deviceorientation', onDeviceOrientation);
    }
    function requestOrientationOnTap() {
      if (orientationRequested) return;
      orientationRequested = true;
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission()
          .then((res) => { if (res === 'granted') attachOrientation(); })
          .catch(() => {});
      } else {
        attachOrientation();
      }
    }
    if (typeof DeviceOrientationEvent === 'undefined' || typeof DeviceOrientationEvent.requestPermission !== 'function') {
      attachOrientation();
    }
    on(phone, 'pointerdown', requestOrientationOnTap, { passive: true });

    // Resize canvas cleanly (DPR capped at 2)
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, PARAMS.maxDpr);
      const rect = phone.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }
    on(window, 'resize', resize); const ro = new ResizeObserver(resize); ro.observe(phone); offs.push(() => ro.disconnect());
    resize();

    // ========================
    // Render Loop
    // ========================
    const REC_LOOP = 7.5;
    let recManual = false;
    let recClock = 0;
    let fboDirty = true;
    let lastFboKey = '';

    function smoother01(x) {
      const k = Math.max(0, Math.min(1, x));
      return k * k * k * (k * (k * 6 - 15) + 10);
    }

    // Seamless 7.5s recording timeline: frame 0 is freshly focused Card 0 (•••• 4821 OBSIDIAN),
    // gentle tilt, switch to Card 1 (7390 ATELIER) through masked ripple, opposite tilt,
    // switch back to Card 0, settling to exact frame-0 state at t = 7.5.
    const SWITCH_DUR = 1.15;
    let recSwitch = null;
    const switchAnim = { active: false, from: 0, to: 0, clock: 0, mode: 'idle' };
    function applyRecTimeline(tRaw) {
      const t = ((tRaw % REC_LOOP) + REC_LOOP) % REC_LOOP;
      let pos = 0;
      let tx = 0;
      let ty = 0;

      recSwitch = null;
      const sw0 = 2.15;
      const sw1 = 4.85;
      if (t < 0.55) {
        pos = 0;
      } else if (t < sw0) {
        const u = (t - 0.55) / (sw0 - 0.55);
        const env = Math.sin(u * Math.PI);
        tx = Math.sin(u * Math.PI * 2.0) * 0.58 * env;
        ty = Math.sin(u * Math.PI) * 0.44;
      } else if (t < sw0 + SWITCH_DUR) {
        const p = (t - sw0) / SWITCH_DUR;
        pos = p;
        recSwitch = { progress: p, from: 0, to: 1 };
      } else if (t < sw1) {
        pos = 1;
        const u = (t - (sw0 + SWITCH_DUR)) / Math.max(0.001, sw1 - (sw0 + SWITCH_DUR));
        const env = Math.sin(Math.max(0, Math.min(1, u)) * Math.PI);
        tx = -Math.sin(u * Math.PI * 2.0) * 0.52 * env;
        ty = Math.sin(u * Math.PI) * 0.36;
      } else if (t < sw1 + SWITCH_DUR) {
        const p = (t - sw1) / SWITCH_DUR;
        pos = 1 - p;
        recSwitch = { progress: p, from: 1, to: 0 };
      } else {
        pos = 0;
      }

      state.pos = pos;
      state.target = Math.round(pos);
      state.vel = 0;
      state.tiltX = tx;
      state.targetTiltX = tx;
      state.tiltVX = 0;
      state.tiltY = ty;
      state.targetTiltY = ty;
      state.tiltVY = 0;
      state.manualIntro = 1.0;
      state.introProgress = 1.0;
      state.simTime = t;
      updateChrome(state.target);
    }

    if (isRec || isCard || isOg) {
      applyRecTimeline(0);
    }

    let prevNow = performance.now();


    function smooth01js(x) {
      const k = Math.max(0, Math.min(1, x));
      return k * k * (3 - 2 * k);
    }
    function springSlide(t) {
      if (t <= 0) return 0;
      const w = Math.sqrt(260);
      const z = 26 / (2 * w);
      const wd = w * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
    }
    function viewFitJs(aspect) {
      if (aspect <= 0.72) return Math.min(1, aspect / 0.486);
      const u = Math.max(0, Math.min(1, (aspect - 0.75) / (1.65 - 0.75)));
      const sm = u * u * (3 - 2 * u);
      return 1.16 + (1.48 - 1.16) * sm;
    }
    function restSpacingJs() {
      const aspect = canvas.width / Math.max(1, canvas.height);
      const fit = viewFitJs(aspect);
      return Math.max(0.54, 0.5 * aspect / fit + 0.210 + 0.08);
    }

    function switchLayout(progress, from, to) {
      const dir = to >= from ? 1 : -1;
      const D = restSpacingJs();
      const half = 0.210;
      const C = 2 * half + 0.012;
      const time = Math.max(0, Math.min(1, progress)) * SWITCH_DUR;
      let outX = 0;
      let inX = dir * D;
      let ripple = 0;
      let blend = 0;
      if (time <= 0.25) {
        ripple = smooth01js(time / 0.25);
        blend = 0;
      } else if (time <= 0.65) {
        ripple = 1;
        blend = 0;
        const spr = springSlide(time - 0.25);
        inX = dir * D * (1 - spr);
        if (Math.abs(inX) > half) outX = 0;
        else outX = inX - dir * C;
      } else {
        const u = smooth01js((time - 0.65) / 0.50);
        ripple = 1 - u;
        blend = u;
        inX = 0;
        const sprEnd = springSlide(0.40);
        const inEnd = dir * D * (1 - sprEnd);
        const outEnd = Math.abs(inEnd) > half ? 0 : inEnd - dir * C;
        outX = outEnd + (-dir * D - outEnd) * u;
      }
      const xs = new Float32Array(5);
      for (let k = 0; k < 5; k++) xs[k] = 3.0;
      xs[from] = outX;
      if (to !== from) xs[to] = inX;
      return { xs, ripple, blend, from, to };
    }

    function settledLayout() {
      const idx = Math.max(0, Math.min(PARAMS.cards.length - 1, Math.round(state.pos)));
      const xs = new Float32Array(5);
      const D = restSpacingJs();
      for (let k = 0; k < 5; k++) xs[k] = (k - idx) * D;
      return { xs, ripple: 0, blend: 0, from: idx, to: idx };
    }

    function currentSwitchVisual() {
      if (recSwitch) return switchLayout(recSwitch.progress, recSwitch.from, recSwitch.to);
      if (switchAnim.active) return switchLayout(Math.min(1, switchAnim.clock / SWITCH_DUR), switchAnim.from, switchAnim.to);
      if (state.dragging || Math.abs(state.pos - Math.round(state.pos)) > 0.001) {
        const dir = state.pos >= Math.floor(state.pos) ? 1 : -1;
        let from = Math.floor(state.pos + 1e-6);
        from = Math.max(0, Math.min(PARAMS.cards.length - 1, from));
        let to = Math.max(0, Math.min(PARAMS.cards.length - 1, from + 1));
        const progress = Math.max(0, Math.min(1, state.pos - from));
        if (progress < 0.001 || to === from) return settledLayout();
        return switchLayout(progress, from, to);
      }
      return settledLayout();
    }

    function beginTimedSwitch(from, to) {
      if (from === to) { switchAnim.active = false; return; }
      switchAnim.active = true;
      switchAnim.from = from;
      switchAnim.to = to;
      switchAnim.clock = 0;
    }

    function drawScene() {

      // Compute active card pair & optical transition ripple
      const maxIdx = PARAMS.cards.length - 1;
      const clampedPos = Math.max(0, Math.min(maxIdx, state.pos));
      const idxA = Math.floor(clampedPos);
      const idxB = Math.min(maxIdx, idxA + 1);
      const frac = clampedPos - idxA;

      const visual = currentSwitchVisual();
      const blend = visual.blend;
      const switchRipple = visual.ripple;
      const introEase = 1.0 - Math.pow(1.0 - state.introProgress, 3.0);
      const introRipple = 1.0 - introEase;
      const ripple = Math.max(switchRipple, introRipple);
      const lift = switchRipple * 0.55 + introRipple * 0.45;
      const beamDim = 1.0 - switchRipple * 0.06;

      // ---- Pass 1: Render Real-Time Refracted Caustics into FBO (cached when settled) ----
      const fboKey = ripple > 0.0005
        ? 'dyn'
        : idxA + ':' + idxB + ':' + blend.toFixed(4) + ':' + lift.toFixed(4);
      if (fboDirty || fboKey === 'dyn' || fboKey !== lastFboKey) {
        fboDirty = false;
        lastFboKey = fboKey;
        gl.bindFramebuffer(gl.FRAMEBUFFER, causticFbo);
        gl.viewport(0, 0, PARAMS.fboWidth, PARAMS.fboHeight);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);

        gl.useProgram(causticProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cardTextures[visual.from]);
        gl.uniform1i(cLoc.uMapA, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, cardTextures[visual.to]);
        gl.uniform1i(cLoc.uMapB, 1);

        gl.uniform1f(cLoc.uBlend, blend);
        gl.uniform1f(cLoc.uRipple, ripple);
        gl.uniform1f(cLoc.uTime, state.simTime);
        gl.uniform2f(cLoc.uDispScale, PARAMS.dispScaleU, PARAMS.dispScaleV);
        gl.uniform2f(cLoc.uTilt, state.tiltX, state.tiltY);
        gl.uniform1f(cLoc.uFocusLift, lift);

        gl.bindVertexArray(meshVao);
        gl.drawElementsInstanced(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0, 1);
      }

      // ---- Pass 2: Composite Full Scene ----
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);

      gl.useProgram(sceneProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, causticTex);
      gl.uniform1i(sLoc.uCausticTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, cardTextures[visual.from]);
      gl.uniform1i(sLoc.uMapA, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, cardTextures[visual.to]);
      gl.uniform1i(sLoc.uMapB, 2);

      gl.uniform2f(sLoc.uResolution, canvas.width, canvas.height);
      gl.uniform1f(sLoc.uTime, state.simTime);
      gl.uniform1f(sLoc.uPos, state.pos);
      gl.uniform1f(sLoc.uBlend, blend);
      gl.uniform1f(sLoc.uRipple, ripple);
      gl.uniform2f(sLoc.uTilt, state.tiltX, state.tiltY);
      gl.uniform1f(sLoc.uLift, lift);
      gl.uniform1f(sLoc.uBeamDim, beamDim);
      gl.uniform1f(sLoc.uReduced, reducedMotion ? 1.0 : 0.0);
      gl.uniform1f(sLoc.uDpr, Math.min(window.devicePixelRatio || 1, PARAMS.maxDpr));
      gl.uniform1f(sLoc.uRecLoop, isRec ? REC_LOOP : 0.0);
      gl.uniform1fv(sLoc.uCardX, visual.xs);
      {
        const layouts = [
          [0.24963, 0.21447],
          [0.24163, 0.20647],
          [0.23598, 0.20082],
          [0.25209, 0.21693],
          [0.23522, 0.20006]
        ];
        const la = layouts[visual.from];
        const lb = layouts[visual.to];
        gl.uniform2f(sLoc.uDotLayout,
          la[0] + (lb[0] - la[0]) * blend,
          la[1] + (lb[1] - la[1]) * blend);
      }
      {
        const dpr = Math.min(window.devicePixelRatio || 1, PARAMS.maxDpr);
        const aspect = canvas.width / Math.max(1, canvas.height);
        const fit = viewFitJs(aspect);
        const tenPx = 22.0 * dpr / Math.max(canvas.height * fit, 1.0);
        gl.uniform1f(sLoc.uParallax, tenPx);
      }

      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function renderFrame(now) {
      const dt = Math.min(0.033, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;

      if (isRec) {
        if (!recManual) {
          recClock = (recClock + dt) % REC_LOOP;
          applyRecTimeline(recClock);
        }
        drawScene();
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      if (!reducedMotion) state.simTime += dt;

      // First-second intro: chaotic water caustics converge into crisp •••• 4821
      if (state.manualIntro !== null) {
        state.introProgress = state.manualIntro;
      } else if (texturesReady >= 1 && state.introProgress < 1.0) {
        state.introProgress = Math.min(1.0, state.introProgress + dt / PARAMS.introDuration);
      }

      // Timed switch: 0-250 ms scatter, 250-650 ms slide, 650-1150 ms focus.
      if (switchAnim.active && !state.dragging) {
        switchAnim.clock += dt;
        const p = Math.min(1, switchAnim.clock / SWITCH_DUR);
        state.pos = switchAnim.from + (switchAnim.to - switchAnim.from) * p;
        if (switchAnim.clock >= SWITCH_DUR) {
          switchAnim.active = false;
          state.pos = switchAnim.to;
          state.vel = 0;
        }
      } else if (!state.dragging) {
        const force = (state.target - state.pos) * PARAMS.posStiffness;
        const damp = -state.vel * PARAMS.posDamping;
        state.vel += (force + damp) * dt;
        state.pos += state.vel * dt;
        if (Math.abs(state.target - state.pos) < 0.0004 && Math.abs(state.vel) < 0.001) {
          state.pos = state.target;
          state.vel = 0;
        }
      }

      // Tilt spring
      {
        const fx = (state.targetTiltX - state.tiltX) * PARAMS.tiltStiffness - state.tiltVX * PARAMS.tiltDamping;
        const fy = (state.targetTiltY - state.tiltY) * PARAMS.tiltStiffness - state.tiltVY * PARAMS.tiltDamping;
        state.tiltVX += fx * dt;
        state.tiltVY += fy * dt;
        state.tiltX += state.tiltVX * dt;
        state.tiltY += state.tiltVY * dt;
      }

      drawScene();
      rafId = requestAnimationFrame(renderFrame);
    }

    updateChrome(0);
    rafId = requestAnimationFrame(renderFrame);

    // Deterministic QA handle
    const api = {
      getState: () => ({
        pos: state.pos,
        target: state.target,
        activeIdx: state.activeIdx,
        defaultIdx: state.defaultIdx,
        tiltX: state.tiltX,
        tiltY: state.tiltY,
        introProgress: state.introProgress,
        texturesReady,
      }),
      setPos: (p) => {
        state.pos = p;
        state.target = Math.max(0, Math.min(PARAMS.cards.length - 1, Math.round(p)));
        state.vel = 0;
        switchAnim.active = false;
        recSwitch = null;
        state.manualIntro = 1.0;
        state.introProgress = 1.0;
        updateChrome(state.target);
      },
      setTilt: (tx, ty) => {
        state.tiltX = tx; state.targetTiltX = tx; state.tiltVX = 0;
        state.tiltY = ty; state.targetTiltY = ty; state.tiltVY = 0;
      },
      setIntro: (v) => {
        state.manualIntro = v;
        state.introProgress = v;
      },
      goTo,
      setRecTime: (t) => {
        recManual = true;
        recClock = Math.max(0, Number(t) || 0);
        applyRecTimeline(recClock);
        fboDirty = true;
        drawScene();
      },
      setDemoTime: (t) => {
        recManual = true;
        recClock = Math.max(0, Number(t) || 0);
        applyRecTimeline(recClock);
        fboDirty = true;
        drawScene();
      },
    };
    if (options.exposeGlobals) { window.setRecTime = api.setRecTime; window.setDemoTime = api.setDemoTime; window.__caustic = api; }
  
  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    offs.forEach((fn) => fn());
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}

export default function Caustic({ mapsBase = '/032-caustic/maps', rec = false } = {}) {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const cleanup = mountCaustic(root, { mapsBase, query: rec ? '?rec' : '', exposeGlobals: true });
    return () => { if (cleanup) cleanup(); };
  }, [mapsBase, rec]);

  return (
    <div ref={rootRef} className="cs-root">
      <style>{CSS}</style>
      <div className="grain" aria-hidden="true" />
      <header className="site-bar">
        <div className="piece-mark">
          <span className="no">032</span>
          <span className="name">Caustic</span>
        </div>
        <nav className="links" aria-label="Piece navigation">
          <a href="/">Index</a>
        </nav>
      </header>
      <main id="app">
        <section
          className="phone"
          tabIndex={0}
          role="region"
          aria-label="Glass wallet cards — drag to switch, tilt to focus"
        >
          <canvas className="stage" />
          <div className="wallet-top">
            <span className="wallet-title">Wallet</span>
            <span className="wallet-count">01 / 05</span>
          </div>
          <button className="default-badge" type="button" aria-label="Set active card as default payment method">
            <span className="dot-wrap" aria-hidden="true">
              <span className="dot-glow" />
              <span className="dot" />
            </span>
            <span className="default-label">Default card</span>
          </button>
          <div className="wallet-bottom">
            <div className="dots" role="tablist" aria-label="Cards">
              <button type="button" aria-label="Card 1: 4821 Obsidian" aria-current="true" />
              <button type="button" aria-label="Card 2: 7390 Atelier" />
              <button type="button" aria-label="Card 3: 2046 Solstice" />
              <button type="button" aria-label="Card 4: 9154 Meridian" />
              <button type="button" aria-label="Card 5: 6408 Nocturne" />
            </div>
            <div className="hint">Drag to switch · tilt to focus</div>
          </div>
        </section>
      </main>
    </div>
  );
}
