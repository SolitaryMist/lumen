import { useEffect, useRef } from 'react';

// Lumen 031 · Shadow — React port
// Five perforated metal sculptures on a dark satin table; dragging rotates a desk lamp along a rail.
// Only at each artist's exact lamp angle do the chaotic wall shadows resolve into a side-profile
// silhouette and artist name (real WebGL2 2D depth shadow map with PCSS soft penumbra).
// Lamp spring: stiffness 260, damping 26; camera follow spring: stiffness 180, damping 24;
// 80 ms soft-to-sharp focus ramp before alignment; 120 ms detent; single #FFB547 amber Play dot.
// Cleans up rAF, listeners, ResizeObserver and audio on unmount; respects prefers-reduced-motion.

const CSS = ":root {\n      --bg: #0B0B0C;\n      --surface: #121110;\n      --wall: #1A1816;\n      --text: #ECE8E1;\n      --text-2: #9A968E;\n      --text-3: #5E5C58;\n      --amber: #FFB547;\n      --warm: #FFE9C7;\n      --hairline: rgba(255, 255, 255, 0.08);\n    }\n\n    .sh-root, .sh-root *, .sh-root *::before, .sh-root *::after { box-sizing: border-box; }\n\n    .sh-root { position: relative; width: 100%;\n      height: 100%;\n      margin: 0;\n      background: var(--bg);\n      color: var(--text);\n      overflow: hidden;\n      font-family: \"Geist\", ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;\n      -webkit-font-smoothing: antialiased;\n      -moz-osx-font-smoothing: grayscale;\n      -webkit-tap-highlight-color: transparent;\n      overscroll-behavior: none;\n      user-select: none;\n      -webkit-user-select: none;\n    }\n\n    button { font: inherit; color: inherit; background: none; border: 0; padding: 0; }\n\n    /* 3% film grain over obsidian ground */\n    .grain {\n      position: fixed;\n      inset: 0;\n      z-index: 40;\n      pointer-events: none;\n      opacity: 0.03;\n      background-image: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\");\n      background-size: 180px 180px;\n      mix-blend-mode: screen;\n    }\n\n    \n    .links a:focus-visible, .dot-btn:focus-visible, .play-btn:focus-visible {\n      outline: 2px solid rgba(236, 232, 225, 0.55);\n      outline-offset: 4px;\n      border-radius: 999px;\n    }\n\n    .sh-app {\n      position: relative;\n      height: 100%;\n      width: 100%;\n      display: grid;\n      place-items: center;\n      background:\n        radial-gradient(620px 520px at 50% 48%, rgba(255, 233, 199, 0.032) 0%, transparent 70%),\n        var(--bg);\n    }\n\n    .phone-frame {\n      position: relative;\n      width: min(390px, calc(100vw - 32px));\n      height: min(844px, calc(100dvh - 64px));\n      border-radius: 42px;\n      overflow: hidden;\n      background: var(--wall);\n      border: 1px solid var(--hairline);\n      box-shadow:\n        0 32px 90px rgba(0, 0, 0, 0.72),\n        inset 0 1px 0 rgba(255, 255, 255, 0.05);\n      touch-action: none;\n    }\n\n    @media (max-width: 480px) {\n      .site-bar { display: none; }\n      .phone-frame {\n        width: 100vw;\n        height: 100dvh;\n        border-radius: 0;\n        border: 0;\n        box-shadow: none;\n      }\n    }\n\n    .sh-root.rec .site-bar,\n    .sh-root.card .site-bar,\n    .sh-root.og .site-bar,\n    .sh-root.rec .hint,\n    .sh-root.card .hint,\n    .sh-root.og .hint { display: none; }\n\n    .sh-root.rec .phone-frame,\n    .sh-root.card .phone-frame,\n    .sh-root.og .phone-frame {\n      width: 100vw;\n      height: 100dvh;\n      border-radius: 0;\n      border: 0;\n      box-shadow: none;\n    }\n\n    .sh-root.og .app-head,\n    .sh-root.og .bottom-ui { display: none; }\n    @media (min-width: 900px) {\n      .sh-root.rec .app-head { padding: 34px 44px 0; }\n      .sh-root.rec .app-label, .sh-root.rec .app-count { font-size: 16px; }\n      .sh-root.rec .bottom-ui { padding-bottom: 36px; gap: 14px; }\n      .sh-root.rec .info-line { font-size: 18px; }\n      .sh-root.rec .dot-pip { width: 8px; height: 8px; }\n      .sh-root.rec .dot-btn.is-active .dot-pip { width: 24px; }\n    }\n\n    .sh-gl {\n      position: absolute;\n      inset: 0;\n      width: 100%;\n      height: 100%;\n      display: block;\n    }\n\n    /* Top app chrome inside phone */\n    .app-head {\n      position: absolute;\n      top: 0; left: 0; right: 0;\n      z-index: 10;\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      padding: max(20px, env(safe-area-inset-top)) 24px 0;\n      pointer-events: none;\n    }\n    .app-label {\n      font-size: 12px;\n      font-weight: 500;\n      letter-spacing: 0.08em;\n      text-transform: uppercase;\n      color: rgba(236, 232, 225, 0.56);\n    }\n    .app-count {\n      font-size: 12px;\n      font-weight: 500;\n      font-variant-numeric: tabular-nums;\n      letter-spacing: 0.04em;\n      color: rgba(236, 232, 225, 0.42);\n    }\n\n    .info-line {\n      display: flex;\n      align-items: center;\n      justify-content: center;\n      gap: 8px;\n      pointer-events: auto;\n      white-space: nowrap;\n      font-size: 13px;\n      font-weight: 500;\n      letter-spacing: 0.01em;\n      color: rgba(236, 232, 225, 0.82);\n    }\n    .info-sep { color: rgba(236, 232, 225, 0.42); }\n    .track-count {\n      font-size: 12px;\n      font-weight: 500;\n      letter-spacing: 0.01em;\n      color: rgba(236, 232, 225, 0.78);\n      text-shadow: 0 1px 8px rgba(0, 0, 0, 0.55);\n      font-variant-numeric: tabular-nums;\n    }\n    .meta-sep {\n      width: 2px;\n      height: 2px;\n      border-radius: 50%;\n      background: rgba(26, 24, 22, 0.45);\n    }\n    .play-btn {\n      display: inline-flex;\n      align-items: center;\n      gap: 6px;\n      padding: 5px 10px 5px 8px;\n      border-radius: 999px;\n      background: rgba(18, 17, 16, 0.78);\n      border: 1px solid rgba(255, 233, 199, 0.14);\n      backdrop-filter: blur(8px);\n      -webkit-backdrop-filter: blur(8px);\n      font-size: 11px;\n      font-weight: 500;\n      letter-spacing: 0.02em;\n      color: var(--text);\n      transition: transform 0.16s ease, background 0.16s ease;\n    }\n    .play-btn:active { transform: scale(0.95); }\n    /* The single amber element in the entire piece */\n    .amber-dot {\n      width: 7px;\n      height: 7px;\n      border-radius: 50%;\n      background: var(--amber);\n      box-shadow: 0 0 10px rgba(255, 181, 71, 0.55);\n      transition: transform 0.25s ease, box-shadow 0.25s ease;\n    }\n    .play-btn.is-playing .amber-dot {\n      animation: pulse-dot 1.4s ease-in-out infinite;\n    }\n    @keyframes pulse-dot {\n      0%, 100% { transform: scale(1); box-shadow: 0 0 10px rgba(255, 181, 71, 0.55); }\n      50% { transform: scale(1.26); box-shadow: 0 0 16px rgba(255, 181, 71, 0.85); }\n    }\n\n    /* Bottom controls over table foreground */\n    .bottom-ui {\n      position: absolute;\n      left: 0; right: 0;\n      bottom: 0;\n      z-index: 12;\n      display: flex;\n      flex-direction: column;\n      align-items: center;\n      gap: 10px;\n      padding: 0 24px max(24px, env(safe-area-inset-bottom));\n      pointer-events: none;\n    }\n    .artist-name {\n      font-size: 13px;\n      font-weight: 500;\n      letter-spacing: 0.01em;\n      color: rgba(236, 232, 225, 0.86);\n      transition: opacity 0.2s ease;\n    }\n    .dots {\n      display: flex;\n      align-items: center;\n      gap: 8px;\n      pointer-events: auto;\n    }\n    .dot-btn {\n      width: 24px;\n      height: 24px;\n      display: grid;\n      place-items: center;\n    }\n    .dot-pip {\n      width: 6px;\n      height: 6px;\n      border-radius: 999px;\n      background: rgba(236, 232, 225, 0.22);\n      transition: width 0.26s cubic-bezier(0.22, 1, 0.36, 1), background 0.22s ease;\n    }\n    .dot-btn.is-active .dot-pip {\n      width: 18px;\n      background: rgba(236, 232, 225, 0.86);\n    }\n    .hint {\n      font-size: 11px;\n      letter-spacing: 0.02em;\n      color: rgba(154, 150, 142, 0.62);\n    }\n\n    .sr-only {\n      position: absolute;\n      width: 1px; height: 1px;\n      margin: -1px; padding: 0; border: 0;\n      overflow: hidden;\n      clip: rect(0 0 0 0);\n      white-space: nowrap;\n    }\n\n    /* Full-bleed landscape: place all controls on the clear table below the rail. */\n    @media (orientation: landscape) {\n      .sh-root.rec .bottom-ui, .sh-root.card .bottom-ui, .sh-root.og .bottom-ui {\n        --ui: 0.989583vw;\n        display: grid;\n        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);\n        align-items: center;\n        gap: 0;\n        padding: 0 24px max(calc(var(--ui) * 0.7), env(safe-area-inset-bottom));\n      }\n      .sh-root.rec .info-line, .sh-root.card .info-line, .sh-root.og .info-line {\n        grid-column: 2;\n        grid-row: 1;\n        font-size: var(--ui);\n        line-height: 1.2;\n        gap: calc(var(--ui) * 0.55);\n      }\n      .sh-root.rec .artist-name, .sh-root.card .artist-name, .sh-root.og .artist-name {\n        font-size: var(--ui);\n      }\n      .sh-root.rec .track-count, .sh-root.card .track-count, .sh-root.og .track-count {\n        font-size: var(--ui);\n      }\n      .sh-root.rec .info-sep, .sh-root.card .info-sep, .sh-root.og .info-sep {\n        font-size: var(--ui);\n      }\n      .sh-root.rec .play-btn, .sh-root.card .play-btn, .sh-root.og .play-btn {\n        font-size: var(--ui);\n        line-height: 1.2;\n        padding: 0.22em 0.52em 0.22em 0.42em;\n        gap: 0.35em;\n      }\n      .sh-root.rec .amber-dot, .sh-root.card .amber-dot, .sh-root.og .amber-dot {\n        width: 0.48em;\n        height: 0.48em;\n        flex: none;\n      }\n      .sh-root.rec .dots, .sh-root.card .dots, .sh-root.og .dots {\n        grid-column: 3;\n        grid-row: 1;\n        justify-self: start;\n        margin-left: calc(var(--ui) * 2.2);\n        gap: calc(var(--ui) * 0.16);\n      }\n      .sh-root.rec .dot-btn, .sh-root.card .dot-btn, .sh-root.og .dot-btn {\n        width: calc(var(--ui) * 1.3);\n        height: calc(var(--ui) * 1.5);\n      }\n      .sh-root.rec .dot-pip, .sh-root.card .dot-pip, .sh-root.og .dot-pip {\n        width: calc(var(--ui) * 0.5);\n        height: calc(var(--ui) * 0.5);\n      }\n      .sh-root.rec .dot-btn.is-active .dot-pip, .sh-root.card .dot-btn.is-active .dot-pip, .sh-root.og .dot-btn.is-active .dot-pip {\n        width: calc(var(--ui) * 1.45);\n      }\n      .sh-root.rec .hint, .sh-root.card .hint, .sh-root.og .hint {\n        grid-column: 1;\n        grid-row: 1;\n        justify-self: end;\n        margin-right: calc(var(--ui) * 2.2);\n        font-size: calc(var(--ui) * 0.8);\n      }\n    }\n    @media (min-width: 1280px) and (orientation: landscape) {\n      .sh-root.rec .bottom-ui, .sh-root.card .bottom-ui, .sh-root.og .bottom-ui {\n        --ui: min(clamp(15px, 0.989583vw, 38px), 3.4dvh);\n      }\n    }\n\n    @media (orientation: landscape) {\n      .sh-root.og.og .bottom-ui { display: none; }\n    }\n\n    @media (prefers-reduced-motion: reduce) {\n      .artist-name, .dot-pip, .play-btn { transition: none; }\n      .play-btn.is-playing .amber-dot { animation: none; }\n    }";

function mountShadow(root, options = {}) {
  const offs = [];
  const on = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    offs.push(() => el.removeEventListener(type, fn, opts));
  };
  let rafId = 0;
  let audioCtxRef = null;

    // =========================================================================
    // 1. DESIGN & PHYSICS CONSTANTS
    // =========================================================================
    const ARTISTS = [
      { id: "halden",  lines: ["HALDEN", "GREY"],    name: "Halden Grey",  tracks: 14, portrait: 0, chord: [220, 277.18, 329.63] },
      { id: "mira",    lines: ["MIRA", "SOLENNE"],   name: "Mira Solenne", tracks: 9,  portrait: 1, chord: [246.94, 293.66, 369.99] },
      { id: "juno",    lines: ["JUNO", "ARDENT"],    name: "Juno Ardent",  tracks: 12, portrait: 2, chord: [196, 246.94, 293.66] },
      { id: "orrin",   lines: ["ORRIN", "VALE"],     name: "Orrin Vale",   tracks: 7,  portrait: 3, chord: [174.61, 220, 261.63] },
      { id: "kite",    lines: ["KITE &", "LUMEN"],   name: "Kite & Lumen", tracks: 11, portrait: 4, chord: [261.63, 329.63, 392] }
    ];

    const isNarrow = Math.min(window.innerWidth || 390, window.innerHeight || 844) <= 500;
    const CFG = {
      wallZ: -3.0,
      tableY: -1.08,
      targetY: 0.96,
      lampY: -0.78,
      lampZ: -0.35,
      railSpan: 0.66,
      stepAngleDeg: 16.5,
      springK: 260,
      springC: 26,
      camSpringK: 180,
      camSpringC: 24,
      camPosFollow: 0.62,
      camTargetFollow: 0.35,
      focusMs: 80,
      detentMs: 120,
      shadowMapSize: isNarrow ? 1536 : 2048,
      maxDpr: 2,
      plateGauge: 0.0075
    };

    const STEP_RAD = CFG.stepAngleDeg * Math.PI / 180;
    const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function lampPosForPos(pos) {
      // Straight rail parallel to the wall, set back toward the wall so the
      // whole travel stays inside a 390px frame.
      return [
        (pos - 2) * CFG.railSpan,
        CFG.lampY,
        CFG.lampZ
      ];
    }

    // =========================================================================
    // 2. LINEAR ALGEBRA HELPERS
    // =========================================================================
    const v3sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const v3cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
    const v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const v3norm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };

    function mat4Perspective(fovRad, aspect, near, far) {
      const f = 1 / Math.tan(fovRad / 2);
      const nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    }

    function mat4LookAt(eye, center, up) {
      const z = v3norm(v3sub(eye, center));
      const x = v3norm(v3cross(up, z));
      const y = v3cross(z, x);
      return new Float32Array([
        x[0], y[0], z[0], 0,
        x[1], y[1], z[1], 0,
        x[2], y[2], z[2], 0,
        -v3dot(x, eye), -v3dot(y, eye), -v3dot(z, eye), 1
      ]);
    }

    function mat4Mul(a, b) {
      const out = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          out[c * 4 + r] =
            a[0 * 4 + r] * b[c * 4 + 0] +
            a[1 * 4 + r] * b[c * 4 + 1] +
            a[2 * 4 + r] * b[c * 4 + 2] +
            a[3 * 4 + r] * b[c * 4 + 3];
        }
      }
      return out;
    }

    // =========================================================================
    // 3. 2D VECTOR LETTERFORMS & PORTRAIT SILHOUETTES (HIGH LEGIBILITY)
    // =========================================================================
    function pushRect(tris, x0, y0, x1, y1) {
      tris.push([x0, y0, x1, y0, x1, y1], [x0, y0, x1, y1, x0, y1]);
    }

    function pushQuad(tris, ax, ay, bx, by, cx, cy, dx, dy) {
      tris.push([ax, ay, bx, by, cx, cy], [ax, ay, cx, cy, dx, dy]);
    }

    function pushStroke(tris, x0, y0, x1, y1, w) {
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * (w * 0.5);
      const ny = (dx / len) * (w * 0.5);
      pushQuad(tris,
        x0 - nx, y0 - ny,
        x0 + nx, y0 + ny,
        x1 + nx, y1 + ny,
        x1 - nx, y1 - ny
      );
    }

    function pushArc(tris, cx, cy, rxIn, ryIn, rxOut, ryOut, a0, a1, segs) {
      for (let i = 0; i < segs; i++) {
        const t0 = a0 + (a1 - a0) * (i / segs);
        const t1 = a0 + (a1 - a0) * ((i + 1) / segs);
        const c0 = Math.cos(t0), s0 = Math.sin(t0);
        const c1 = Math.cos(t1), s1 = Math.sin(t1);
        pushQuad(tris,
          cx + c0 * rxIn,  cy + s0 * ryIn,
          cx + c0 * rxOut, cy + s0 * ryOut,
          cx + c1 * rxOut, cy + s1 * ryOut,
          cx + c1 * rxIn,  cy + s1 * ryIn
        );
      }
    }

    function pushEllipse(tris, cx, cy, rx, ry, segs) {
      for (let i = 0; i < segs; i++) {
        const t0 = (i / segs) * Math.PI * 2;
        const t1 = ((i + 1) / segs) * Math.PI * 2;
        tris.push([
          cx, cy,
          cx + Math.cos(t0) * rx, cy + Math.sin(t0) * ry,
          cx + Math.cos(t1) * rx, cy + Math.sin(t1) * ry
        ]);
      }
    }

    function pushPoly(tris, cx, cy, pts) {
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % pts.length];
        tris.push([cx, cy, p0[0], p0[1], p1[0], p1[1]]);
      }
    }

    const GLYPH_WIDTH = {
      A: 0.78, D: 0.74, E: 0.64, G: 0.78, H: 0.74, I: 0.24,
      J: 0.56, K: 0.72, L: 0.60, M: 0.88, N: 0.76, O: 0.80,
      R: 0.72, S: 0.68, T: 0.72, U: 0.74, V: 0.78, Y: 0.76,
      "&": 0.76, " ": 0.34
    };

    function buildGlyphTris(ch) {
      const tris = [];
      const w = GLYPH_WIDTH[ch] || 0.7;
      const s = 0.165;
      const hs = s * 0.5;
      switch (ch) {
        case "H":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, w - s, 0, w, 1);
          pushRect(tris, s * 0.5, 0.44, w - s * 0.5, 0.44 + s * 0.88);
          break;
        case "A":
          pushQuad(tris, 0, 0, s * 1.05, 0, w * 0.5 + s * 0.42, 1, w * 0.5 - s * 0.52, 1);
          pushQuad(tris, w - s * 1.05, 0, w, 0, w * 0.5 + s * 0.52, 1, w * 0.5 - s * 0.42, 1);
          pushRect(tris, w * 0.18, 0.28, w * 0.82, 0.28 + s * 0.85);
          break;
        case "L":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, 0, 0, w, s * 0.92);
          break;
        case "D":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, 0, 1 - s * 0.9, w * 0.42, 1);
          pushRect(tris, 0, 0, w * 0.42, s * 0.9);
          pushArc(tris, w * 0.38, 0.5, w * 0.62 - s, 0.5 - s * 0.9, w * 0.62, 0.5, -Math.PI * 0.5, Math.PI * 0.5, 16);
          break;
        case "E":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, 0, 1 - s * 0.9, w, 1);
          pushRect(tris, 0, 0.45, w * 0.86, 0.45 + s * 0.85);
          pushRect(tris, 0, 0, w, s * 0.9);
          break;
        case "N":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, w - s, 0, w, 1);
          pushQuad(tris, 0, 1, s * 1.08, 1, w, 0, w - s * 1.08, 0);
          break;
        case "G":
          pushArc(tris, w * 0.5, 0.5, w * 0.5 - s, 0.5 - s * 0.92, w * 0.5, 0.5, 0.52, Math.PI * 2 - 0.14, 22);
          pushRect(tris, w * 0.52, 0.42, w, 0.42 + s * 0.88);
          pushRect(tris, w - s, 0.08, w, 0.42 + s * 0.88);
          break;
        case "R":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, 0, 1 - s * 0.9, w * 0.46, 1);
          pushRect(tris, 0, 0.46, w * 0.46, 0.46 + s * 0.88);
          pushArc(tris, w * 0.44, 0.73, w * 0.50 - s, 0.27 - s * 0.88, w * 0.50, 0.27, -Math.PI * 0.5, Math.PI * 0.5, 14);
          pushQuad(tris, w * 0.42, 0.52, w * 0.42 + s * 1.12, 0.52, w, 0, w - s * 1.12, 0);
          break;
        case "Y":
          pushQuad(tris, 0, 1, s * 1.1, 1, w * 0.5 + hs, 0.46, w * 0.5 - hs, 0.46);
          pushQuad(tris, w - s * 1.1, 1, w, 1, w * 0.5 + hs, 0.46, w * 0.5 - hs, 0.46);
          pushRect(tris, w * 0.5 - hs, 0, w * 0.5 + hs, 0.50);
          break;
        case "M":
          pushRect(tris, 0, 0, s, 1);
          pushRect(tris, w - s, 0, w, 1);
          pushQuad(tris, 0, 1, s * 1.05, 1, w * 0.5 + hs * 0.8, 0.26, w * 0.5 - hs * 0.8, 0.26);
          pushQuad(tris, w - s * 1.05, 1, w, 1, w * 0.5 + hs * 0.8, 0.26, w * 0.5 - hs * 0.8, 0.26);
          break;
        case "I":
          pushRect(tris, (w - s) * 0.5, 0, (w + s) * 0.5, 1);
          break;
        case "S":
          pushArc(tris, w * 0.5, 0.72, w * 0.46 - s * 0.92, 0.28 - s * 0.82, w * 0.46, 0.28, 0.28, Math.PI * 1.5, 14);
          pushArc(tris, w * 0.5, 0.28, w * 0.48 - s * 0.92, 0.28 - s * 0.82, w * 0.48, 0.28, -Math.PI * 0.88, Math.PI * 0.5, 14);
          break;
        case "O":
          pushArc(tris, w * 0.5, 0.5, w * 0.5 - s, 0.5 - s * 0.92, w * 0.5, 0.5, 0, Math.PI * 2, 24);
          break;
        case "J":
          pushRect(tris, w - s, 0.30, w, 1);
          pushArc(tris, w * 0.5, 0.30, w * 0.5 - s, 0.30 - s * 0.9, w * 0.5, 0.30, Math.PI, Math.PI * 2, 14);
          break;
        case "U":
          pushRect(tris, 0, 0.34, s, 1);
          pushRect(tris, w - s, 0.34, w, 1);
          pushArc(tris, w * 0.5, 0.34, w * 0.5 - s, 0.34 - s * 0.92, w * 0.5, 0.34, Math.PI, Math.PI * 2, 16);
          break;
        case "T":
          pushRect(tris, 0, 1 - s * 0.92, w, 1);
          pushRect(tris, w * 0.5 - hs, 0, w * 0.5 + hs, 1);
          break;
        case "V":
          pushQuad(tris, 0, 1, s * 1.08, 1, w * 0.5 + s * 0.48, 0, w * 0.5 - s * 0.48, 0);
          pushQuad(tris, w - s * 1.08, 1, w, 1, w * 0.5 + s * 0.48, 0, w * 0.5 - s * 0.48, 0);
          break;
        case "K":
          pushRect(tris, 0, 0, s, 1);
          pushQuad(tris, s * 0.65, 0.44, s * 0.65, 0.62, w, 1, w - s * 1.15, 1);
          pushQuad(tris, w * 0.32, 0.52, w * 0.32 + s * 1.08, 0.52, w, 0, w - s * 1.12, 0);
          break;
        case "&":
          pushArc(tris, w * 0.40, 0.74, 0.10, 0.10, 0.23, 0.24, 0, Math.PI * 2, 16);
          pushArc(tris, w * 0.38, 0.29, 0.14, 0.14, 0.29, 0.29, 0.55, Math.PI * 2 - 0.35, 18);
          pushStroke(tris, w * 0.26, 0.60, w * 0.90, 0.05, s * 0.88);
          pushStroke(tris, w * 0.58, 0.08, w * 0.92, 0.44, s * 0.78);
          break;
      }
      return { tris, width: w };
    }

    // Side-profile silhouettes, one distinct outline per artist.
    // Points are in wall space, facing right, then split into depth bands.
    function profilePolygon(variant) {
      const profiles = [
        // Halden Grey: short crop, straight nose, square jaw
        [
          [-0.04, 0.34], [0.08, 0.38], [0.18, 0.34], [0.22, 0.26], [0.22, 0.20],
          [0.24, 0.16], [0.36, 0.08], [0.27, 0.04], [0.25, 0.01], [0.30, -0.02],
          [0.24, -0.05], [0.28, -0.09], [0.20, -0.13], [0.22, -0.18], [0.14, -0.22],
          [0.12, -0.28], [0.06, -0.32], [0.08, -0.40], [0.20, -0.50], [-0.22, -0.50],
          [-0.20, -0.38], [-0.14, -0.30], [-0.20, -0.16], [-0.24, 0.02], [-0.22, 0.18], [-0.14, 0.30]
        ],
        // Mira Solenne: long hair falling behind the neck
        [
          [0.02, 0.36], [0.12, 0.38], [0.20, 0.32], [0.22, 0.24], [0.22, 0.18],
          [0.24, 0.14], [0.34, 0.07], [0.26, 0.03], [0.24, 0.00], [0.28, -0.03],
          [0.22, -0.06], [0.25, -0.10], [0.18, -0.14], [0.16, -0.20], [0.10, -0.26],
          [0.06, -0.32], [0.04, -0.40], [0.10, -0.50], [-0.18, -0.50],
          [-0.30, -0.42], [-0.38, -0.22], [-0.36, -0.02], [-0.32, 0.16], [-0.22, 0.30], [-0.10, 0.36]
        ],
        // Juno Ardent: hair gathered in a bun at the back
        [
          [-0.18, 0.26], [-0.30, 0.30], [-0.36, 0.40], [-0.28, 0.48], [-0.16, 0.46], [-0.10, 0.38],
          [0.02, 0.40], [0.14, 0.36], [0.20, 0.28], [0.21, 0.20], [0.23, 0.15],
          [0.34, 0.08], [0.26, 0.04], [0.24, 0.01], [0.28, -0.02], [0.22, -0.05],
          [0.25, -0.09], [0.17, -0.13], [0.16, -0.19], [0.10, -0.25], [0.06, -0.32],
          [0.08, -0.40], [0.18, -0.50], [-0.20, -0.50], [-0.18, -0.38], [-0.12, -0.30],
          [-0.18, -0.14], [-0.22, 0.04], [-0.22, 0.16]
        ],
        // Orrin Vale: heavier brow, full beard
        [
          [-0.10, 0.30], [-0.02, 0.36], [0.10, 0.36], [0.18, 0.30], [0.20, 0.22],
          [0.22, 0.16], [0.24, 0.12], [0.38, 0.05], [0.28, 0.01], [0.26, -0.03],
          [0.30, -0.07], [0.24, -0.10], [0.30, -0.16], [0.28, -0.26], [0.18, -0.34],
          [0.10, -0.38], [0.08, -0.44], [0.16, -0.52], [-0.24, -0.52], [-0.22, -0.40],
          [-0.16, -0.32], [-0.24, -0.16], [-0.26, 0.02], [-0.22, 0.18], [-0.16, 0.26]
        ],
        // Kite: sharper nose, swept-back hair
        [
          [-0.06, 0.32], [0.06, 0.38], [0.16, 0.34], [0.20, 0.24], [0.20, 0.16],
          [0.22, 0.12], [0.40, 0.03], [0.24, -0.01], [0.22, -0.04], [0.26, -0.07],
          [0.18, -0.10], [0.20, -0.15], [0.12, -0.19], [0.08, -0.26], [0.04, -0.32],
          [0.06, -0.40], [0.14, -0.50], [-0.18, -0.50], [-0.16, -0.36], [-0.22, -0.18],
          [-0.28, -0.02], [-0.24, 0.16], [-0.16, 0.28]
        ],
        // Lumen: ponytail, facing the other way when mirrored
        [
          [0.00, 0.36], [0.12, 0.38], [0.20, 0.32], [0.22, 0.22], [0.22, 0.16],
          [0.25, 0.12], [0.36, 0.05], [0.27, 0.01], [0.25, -0.02], [0.29, -0.05],
          [0.22, -0.08], [0.24, -0.12], [0.16, -0.16], [0.14, -0.22], [0.08, -0.28],
          [0.06, -0.36], [0.12, -0.46], [0.20, -0.52], [-0.16, -0.52],
          [-0.18, -0.40], [-0.22, -0.28], [-0.34, -0.22], [-0.40, -0.08], [-0.32, -0.02],
          [-0.24, -0.10], [-0.20, 0.02], [-0.18, 0.18], [-0.10, 0.32]
        ]
      ];
      return profiles[variant] || profiles[0];
    }

    function pointInPoly(x, y, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        const hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi);
        if (hit) inside = !inside;
      }
      return inside;
    }

    function clipHalf(poly, axis, bound, keepGreater) {
      const out = [];
      const inside = (p) => keepGreater ? p[axis] >= bound : p[axis] <= bound;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const ain = inside(a), bin = inside(b);
        if (ain) out.push(a);
        if (ain !== bin) {
          const da = b[axis] - a[axis];
          const t = Math.abs(da) < 1e-9 ? 0 : (bound - a[axis]) / da;
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      return out;
    }

    function fanPoly(poly) {
      const tris = [];
      if (poly.length < 3) return tris;
      const pts = poly.map(p => [p[0], p[1]]);
      let area = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      if (area < 0) pts.reverse();
      const idx = pts.map((_, i) => i);
      const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const inTri = (p, a, b, c) => {
        const c1 = cross(a, b, p), c2 = cross(b, c, p), c3 = cross(c, a, p);
        return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
      };
      let guard = 0;
      while (idx.length > 3 && guard++ < 400) {
        let clipped = false;
        for (let i = 0; i < idx.length; i++) {
          const ia = idx[(i + idx.length - 1) % idx.length];
          const ib = idx[i];
          const ic = idx[(i + 1) % idx.length];
          const a = pts[ia], b = pts[ib], c = pts[ic];
          if (cross(a, b, c) <= 1e-10) continue;
          let ear = true;
          for (const j of idx) {
            if (j === ia || j === ib || j === ic) continue;
            if (inTri(pts[j], a, b, c)) { ear = false; break; }
          }
          if (!ear) continue;
          tris.push([a[0], a[1], b[0], b[1], c[0], c[1]]);
          idx.splice(i, 1);
          clipped = true;
          break;
        }
        if (!clipped) break;
      }
      if (idx.length === 3) {
        const a = pts[idx[0]], b = pts[idx[1]], c = pts[idx[2]];
        tris.push([a[0], a[1], b[0], b[1], c[0], c[1]]);
      }
      return tris;
    }

    function transformPoly(poly, ox, oy, sx, sy, flip) {
      return poly.map(([x, y]) => [ox + (flip ? -x : x) * sx, oy + y * sy]);
    }

    function buildPortraitPieces(variant, cx, cy, R) {
      const scale = R * 2.35;
      const pieces = [];
      if (variant === 4) {
        const left = transformPoly(profilePolygon(4), cx - R * 0.48, cy - R * 0.02, scale * 0.86, scale * 0.86, false);
        const right = transformPoly(profilePolygon(5), cx + R * 0.50, cy - R * 0.04, scale * 0.86, scale * 0.86, true);
        pieces.push(fanPoly(left), fanPoly(right));
        return pieces;
      }
      const poly = transformPoly(profilePolygon(variant), cx, cy - R * 0.02, scale, scale, false);
      // Split the profile into three vertical bands so the sculpture is a stack of shards,
      // while the aligned shadow still joins into one side profile.
      const xs = poly.map(p => p[0]);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const a = minX + (maxX - minX) * 0.36;
      const b = minX + (maxX - minX) * 0.68;
      const bands = [
        clipHalf(poly, 0, a, false),
        clipHalf(clipHalf(poly, 0, a, true), 0, b, false),
        clipHalf(poly, 0, b, true)
      ];
      for (const band of bands) pieces.push(fanPoly(band));
      return pieces;
    }

    // =========================================================================
    // 4. ANAMORPHIC 3D SCULPTURE MESH BUILDER (EXACT RAY PROJECTION)
    // =========================================================================
    function createMeshBuf() {
      return { pos: [], norm: [], mat: [] };
    }

    function pushTri3(buf, a, b, c, matId) {
      const n = v3norm(v3cross(v3sub(b, a), v3sub(c, a)));
      buf.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      buf.norm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
      buf.mat.push(matId, matId, matId);
    }

    function pushQuad3(buf, a, b, c, d, matId) {
      pushTri3(buf, a, b, c, matId);
      pushTri3(buf, a, c, d, matId);
    }

    function pushCylinder(buf, p0, p1, r0, r1, segs, matId, capEnds) {
      const axis = v3sub(p1, p0);
      const dir = v3norm(axis);
      const ref = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = v3norm(v3cross(ref, dir));
      const v = v3cross(dir, u);
      const ring = (center, r, ang) => {
        const c = Math.cos(ang) * r, s = Math.sin(ang) * r;
        return [
          center[0] + u[0] * c + v[0] * s,
          center[1] + u[1] * c + v[1] * s,
          center[2] + u[2] * c + v[2] * s
        ];
      };
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const b0 = ring(p0, r0, a0);
        const b1 = ring(p0, r0, a1);
        const t0 = ring(p1, r1, a0);
        const t1 = ring(p1, r1, a1);
        pushQuad3(buf, b0, b1, t1, t0, matId);
        if (capEnds) {
          pushTri3(buf, p0, b1, b0, matId);
          pushTri3(buf, p1, t0, t1, matId);
        }
      }
    }

    function projectRay(L, wx, wy, t) {
      return [
        L[0] + t * (wx - L[0]),
        L[1] + t * (wy - L[1]),
        L[2] + t * (CFG.wallZ - L[2])
      ];
    }

    function extrudeAnamorphicPlate(buf, tris2D, L, tDepth, matId) {
      const t0 = tDepth;
      const t1 = tDepth + CFG.plateGauge;
      let minY = Infinity, sumX = 0, sumZ = 0, count = 0;

      for (const tri of tris2D) {
        const a0 = projectRay(L, tri[0], tri[1], t0);
        const b0 = projectRay(L, tri[2], tri[3], t0);
        const c0 = projectRay(L, tri[4], tri[5], t0);

        const a1 = projectRay(L, tri[0], tri[1], t1);
        const b1 = projectRay(L, tri[2], tri[3], t1);
        const c1 = projectRay(L, tri[4], tri[5], t1);

        pushTri3(buf, a0, b0, c0, matId);
        pushTri3(buf, a1, c1, b1, matId);

        pushQuad3(buf, a0, a1, b1, b0, matId);
        pushQuad3(buf, b0, b1, c1, c0, matId);
        pushQuad3(buf, c0, c1, a1, a0, matId);

        for (const p of [a0, b0, c0]) {
          if (p[1] < minY) minY = p[1];
          sumX += p[0];
          sumZ += p[2];
          count++;
        }
      }
      return count ? [sumX / count, minY, sumZ / count] : null;
    }

    function subdivTri(tri, n) {
      const ax = tri[0], ay = tri[1], bx = tri[2], by = tri[3], cx = tri[4], cy = tri[5];
      const out = [];
      const P = (i, j) => {
        const u = i / n, v = j / n;
        return [ax + (bx - ax) * u + (cx - ax) * v, ay + (by - ay) * u + (cy - ay) * v];
      };
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n - i; j++) {
          const p00 = P(i, j), p10 = P(i + 1, j), p01 = P(i, j + 1);
          out.push([p00[0], p00[1], p10[0], p10[1], p01[0], p01[1]]);
          if (j < n - i - 1) {
            const p11 = P(i + 1, j + 1);
            out.push([p10[0], p10[1], p11[0], p11[1], p01[0], p01[1]]);
          }
        }
      }
      return out;
    }

    // Bend a plate by sliding vertices along their own lamp rays.
    // From the design lamp the silhouette is unchanged; from the camera the
    // plate reads as a folded metal shard rather than a letter stroke.
    function extrudeDecorRibbon(buf, tris2D, L, tDepth, seed) {
      const gauge = 0.012;
      let minY = Infinity, sumX = 0, sumZ = 0, count = 0;
      function depthAt(wx, wy) {
        const bend = 0.012 * Math.sin(wy * 3.4 + seed) + 0.008 * Math.sin(wx * 2.2 + seed * 0.7);
        return Math.max(0.08, Math.min(0.135, tDepth + bend * 0.3));
      }
      for (const src of tris2D) {
        const pieces = subdivTri(src, 4);
        for (const tri of pieces) {
          const tA = depthAt(tri[0], tri[1]);
          const tB = depthAt(tri[2], tri[3]);
          const tC = depthAt(tri[4], tri[5]);
          const a0 = projectRay(L, tri[0], tri[1], tA);
          const b0 = projectRay(L, tri[2], tri[3], tB);
          const c0 = projectRay(L, tri[4], tri[5], tC);
          const a1 = projectRay(L, tri[0], tri[1], tA + gauge);
          const b1 = projectRay(L, tri[2], tri[3], tB + gauge);
          const c1 = projectRay(L, tri[4], tri[5], tC + gauge);
          pushTri3(buf, a0, b0, c0, 1.0);
          pushTri3(buf, a1, c1, b1, 1.0);
          pushQuad3(buf, a0, a1, b1, b0, 1.0);
          pushQuad3(buf, b0, b1, c1, c0, 1.0);
          pushQuad3(buf, c0, c1, a1, a0, 1.0);
          for (const p of [a0, b0, c0]) {
            if (p[1] < minY) minY = p[1];
            sumX += p[0];
            sumZ += p[2];
            count++;
          }
        }
      }
      return count ? [sumX / count, minY, sumZ / count] : null;
    }

    function extrudeBentPlate(buf, tris2D, L, tDepth, matId, seed) {
      const gauge = CFG.plateGauge;
      const ang = (seed * 2.399963) % (Math.PI * 2);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const freq = 9.0 + (seed % 5) * 2.4;
      const amp = 0.018 + (seed % 4) * 0.004;
      const fold = 0.045 + (seed % 3) * 0.012;
      const phase = seed * 1.37;
      function depthAt(wx, wy) {
        const u = wx * ca + wy * sa;
        const v = -wx * sa + wy * ca;
        let t = tDepth
          + fold * u
          + amp * Math.sin(u * freq + phase)
          + amp * 0.7 * Math.sin(v * freq * 0.73 + phase * 1.9)
          + 0.012 * Math.sin((u + v) * freq * 1.6 + seed);
        return Math.max(0.15, Math.min(0.27, t));
      }
      let minY = Infinity, sumX = 0, sumZ = 0, count = 0;
      for (const src of tris2D) {
        const pieces = subdivTri(src, 5);
        for (const tri of pieces) {
          const tA = depthAt(tri[0], tri[1]);
          const tB = depthAt(tri[2], tri[3]);
          const tC = depthAt(tri[4], tri[5]);
          const a0 = projectRay(L, tri[0], tri[1], tA);
          const b0 = projectRay(L, tri[2], tri[3], tB);
          const c0 = projectRay(L, tri[4], tri[5], tC);
          const a1 = projectRay(L, tri[0], tri[1], tA + gauge);
          const b1 = projectRay(L, tri[2], tri[3], tB + gauge);
          const c1 = projectRay(L, tri[4], tri[5], tC + gauge);
          pushTri3(buf, a0, b0, c0, matId);
          pushTri3(buf, a1, c1, b1, matId);
          pushQuad3(buf, a0, a1, b1, b0, matId);
          pushQuad3(buf, b0, b1, c1, c0, matId);
          pushQuad3(buf, c0, c1, a1, a0, matId);
          for (const p of [a0, b0, c0]) {
            if (p[1] < minY) minY = p[1];
            sumX += p[0];
            sumZ += p[2];
            count++;
          }
        }
      }
      return count ? [sumX / count, minY, sumZ / count] : null;
    }

    function buildAllSculptures() {
      const casters = createMeshBuf();
      const stems = createMeshBuf();
      // 8 distinct depth layers so individual strokes shatter into abstract metal shards
      const depthLayers = [0.188, 0.246, 0.204, 0.252, 0.196, 0.236, 0.214, 0.228];

      ARTISTS.forEach((artist, idx) => {
        const L = lampPosForPos(idx);
        const baseCenter = projectRay(L, 0, CFG.targetY, 0.22);
        const plinthTopY = CFG.tableY + 0.055;

        pushCylinder(
          stems,
          [baseCenter[0], CFG.tableY, baseCenter[2]],
          [baseCenter[0], plinthTopY, baseCenter[2]],
          0.25, 0.225, 28, 1.0, true
        );
        pushCylinder(
          stems,
          [baseCenter[0], plinthTopY - 0.007, baseCenter[2]],
          [baseCenter[0], plinthTopY + 0.002, baseCenter[2]],
          0.228, 0.226, 28, 2.0, false
        );

        const anchors = [];

        // Split portrait medallion into 3 widely separated depth planes
        const portraitPieces = buildPortraitPieces(artist.portrait, 0, 1.38, 0.34);
        const portraitDepths = [0.192, 0.248, 0.220];
        portraitPieces.forEach((tris, pi) => {
          const anchor = extrudeBentPlate(casters, tris, L, portraitDepths[(pi + idx) % 3], 1.0, idx * 7 + pi * 3 + 1);
          if (anchor) anchors.push(anchor);
        });

        // Split every letter's individual strokes across the 8 depth layers!
        // This makes the 3D sculpture read as an abstract geometric metal construction
        // rather than literal letters on sticks, while remaining 100% razor-legible at alignment.
        const lineY = [0.64, 0.27];
        const capH = 0.27;
        const tracking = 0.11;
        let strokeIdx = idx * 5;

        artist.lines.forEach((line, li) => {
          const chars = [...line];
          let totalW = 0;
          chars.forEach((ch, ci) => {
            totalW += (GLYPH_WIDTH[ch] || 0.7) * capH;
            if (ci < chars.length - 1) totalW += tracking * capH;
          });
          const scaleX = totalW > 2.04 ? 2.04 / totalW : 1.0;
          let penX = -totalW * scaleX * 0.5;
          const baseY = lineY[li];

          chars.forEach((ch) => {
            const g = buildGlyphTris(ch);
            if (g.tris.length > 0) {
              // Group into 2-triangle quads (straight strokes) or small arc chunks so each stroke gets its own depth
              const chunkSize = g.tris.length > 10 ? 8 : 2;
              for (let ti = 0; ti < g.tris.length; ti += chunkSize) {
                const chunk = g.tris.slice(ti, ti + chunkSize).map(t => [
                  penX + t[0] * capH * scaleX, baseY + t[1] * capH,
                  penX + t[2] * capH * scaleX, baseY + t[3] * capH,
                  penX + t[4] * capH * scaleX, baseY + t[5] * capH
                ]);
                const d = depthLayers[strokeIdx % depthLayers.length];
                strokeIdx++;
                const anchor = extrudeBentPlate(casters, chunk, L, d, 1.0, strokeIdx * 3 + idx + 2);
                if (anchor) anchors.push(anchor);
              }
            }
            penX += ((GLYPH_WIDTH[ch] || 0.7) + tracking) * capH * scaleX;
          });
        });

        // Wide bent ribbons, built along this sculpture's design-lamp rays.
        // Their aligned shadows sit outside the light pool; between snaps they
        // sweep across the pool. They cast, unlike the earlier support strips.
        const ribbonDepth = 0.110;
        const ribbonSpecs = [
          [-2.36, -0.05, 1.55, 0.055, 0.06]
        ];
        ribbonSpecs.forEach((spec, ri) => {
          const [cx, y0, len, wid, lean] = spec;
          const segs = 7;
          const tris = [];
          const ptsL = [], ptsR = [];
          for (let k = 0; k <= segs; k++) {
            const u = k / segs;
            const y = y0 + len * u;
            const x = cx + lean * Math.sin(u * Math.PI) + 0.06 * Math.sin(u * Math.PI * 2 + ri);
            const hw = wid * 0.5 * (0.86 + 0.14 * Math.sin(u * Math.PI));
            ptsL.push([x - hw, y]);
            ptsR.push([x + hw, y]);
          }
          for (let k = 0; k < segs; k++) {
            const a = ptsL[k], b = ptsR[k], c = ptsR[k + 1], d = ptsL[k + 1];
            tris.push([a[0], a[1], b[0], b[1], c[0], c[1]]);
            tris.push([a[0], a[1], c[0], c[1], d[0], d[1]]);
          }
          const anchor = extrudeDecorRibbon(casters, tris, L, ribbonDepth, idx * 11 + ri);
          if (anchor) anchors.push(anchor);
        });


        // Edge fillers: aligned shadows sit far outside the pool, and only
        // slide onto the far side of the pool at the drag limits.
        if (idx === 0 || idx === 4) {
          const fx = idx === 0 ? -3.09 : 3.09;
          const fy0 = -0.35, flen = 2.35, fwid = 2.90;
          const segs = 6;
          const tris = [];
          const ptsL = [], ptsR = [];
          for (let k = 0; k <= segs; k++) {
            const u = k / segs;
            const y = fy0 + flen * u;
            const x = fx + 0.05 * Math.sin(u * Math.PI);
            const hw = fwid * 0.5 * (0.9 + 0.1 * Math.sin(u * Math.PI));
            ptsL.push([x - hw, y]);
            ptsR.push([x + hw, y]);
          }
          for (let k = 0; k < segs; k++) {
            const a = ptsL[k], b = ptsR[k], c = ptsR[k + 1], d = ptsL[k + 1];
            tris.push([a[0], a[1], b[0], b[1], c[0], c[1]]);
            tris.push([a[0], a[1], c[0], c[1], d[0], d[1]]);
          }
          const anchor = extrudeDecorRibbon(casters, tris, L, 0.080, idx * 17 + 3);
          if (anchor) anchors.push(anchor);
        }

        // Bent metal ribbons that do not cast: broad folded sheets so the
        // sculpture reads as bent plate and wire, without adding letter shapes.
        for (let ri = 0; ri < 0; ri++) {
          const src = anchors[(ri * 3 + idx) % Math.max(1, anchors.length)];
          if (!src) continue;
          const side = (ri % 2 === 0) ? -1 : 1;
          const bend = 0.045 + (ri % 3) * 0.018;
          const width = 0.055 + (ri % 2) * 0.022;
          const top = [src[0] + side * 0.01, src[1] + 0.01, src[2]];
          const mid = [
            baseCenter[0] + side * (0.10 + ri * 0.012) + bend,
            (plinthTopY + src[1]) * 0.55,
            baseCenter[2] + side * 0.03
          ];
          const foot = [
            baseCenter[0] + side * (0.06 + ri * 0.01),
            plinthTopY,
            baseCenter[2] + (ri - 2) * 0.012
          ];
          const pts = [foot, mid, top];
          for (let k = 0; k < pts.length - 1; k++) {
            const a = pts[k], b = pts[k + 1];
            const dx = b[0] - a[0], dz = b[2] - a[2];
            const len = Math.hypot(dx, dz) || 1;
            const nx = -dz / len * width, nz = dx / len * width;
            const twist = side * 0.012;
            pushQuad3(
              stems,
              [a[0] - nx, a[1], a[2] - nz],
              [a[0] + nx, a[1], a[2] + nz],
              [b[0] + nx + twist, b[1], b[2] + nz],
              [b[0] - nx + twist, b[1], b[2] - nz],
              1.0
            );
          }
        }

        // Selective delicate brass/steel wire supports down to plinth
        const step = Math.max(1, Math.floor(anchors.length / 10));
        for (let ai = 0; ai < anchors.length; ai += step) {
          const a = anchors[ai];
          const footX = baseCenter[0] + (a[0] - baseCenter[0]) * 0.58;
          const footZ = baseCenter[2] + (a[2] - baseCenter[2]) * 0.58;
          pushCylinder(stems, [footX, plinthTopY, footZ], [a[0], a[1] + 0.012, a[2]], 0.0032, 0.0028, 6, 2.0, false);
        }
      });

      return { casters, stems };
    }

    function buildRoomAndRail() {
      const room = createMeshBuf();
      const rail = createMeshBuf();

      pushQuad3(room,
        [-9, CFG.tableY, CFG.wallZ],
        [ 9, CFG.tableY, CFG.wallZ],
        [ 9, 5.8, CFG.wallZ],
        [-9, 5.8, CFG.wallZ],
        3.0
      );
      pushQuad3(room,
        [-9, CFG.tableY, 3.6],
        [ 9, CFG.tableY, 3.6],
        [ 9, CFG.tableY, CFG.wallZ],
        [-9, CFG.tableY, CFG.wallZ],
        4.0
      );

      const segs = 48;
      const minPos = -0.38, maxPos = 4.38;
      for (let i = 0; i < segs; i++) {
        const p0 = lampPosForPos(minPos + (maxPos - minPos) * (i / segs));
        const p1 = lampPosForPos(minPos + (maxPos - minPos) * ((i + 1) / segs));
        p0[1] = CFG.tableY + 0.018;
        p1[1] = CFG.tableY + 0.018;
        pushCylinder(rail, p0, p1, 0.011, 0.011, 8, 2.0, false);
      }
      for (let i = 0; i < 5; i++) {
        const p = lampPosForPos(i);
        pushCylinder(rail,
          [p[0], CFG.tableY, p[2]],
          [p[0], CFG.tableY + 0.032, p[2]],
          0.022, 0.018, 12, 2.0, true
        );
      }

      return { room, rail };
    }

    function buildLampMesh(lampPos, targetPos) {
      const buf = createMeshBuf();
      const dir = v3norm(v3sub(targetPos, lampPos));
      const back = [
        lampPos[0] - dir[0] * 0.24,
        lampPos[1] - dir[1] * 0.24,
        lampPos[2] - dir[2] * 0.24
      ];
      const mouth = [
        lampPos[0] + dir[0] * 0.05,
        lampPos[1] + dir[1] * 0.05,
        lampPos[2] + dir[2] * 0.05
      ];
      const bulbPos = [
        lampPos[0] - dir[0] * 0.04,
        lampPos[1] - dir[1] * 0.04,
        lampPos[2] - dir[2] * 0.04
      ];

      pushCylinder(buf,
        [lampPos[0], CFG.tableY, lampPos[2]],
        [lampPos[0], CFG.tableY + 0.075, lampPos[2]],
        0.075, 0.062, 18, 1.0, true
      );
      pushCylinder(buf,
        [lampPos[0], CFG.tableY + 0.065, lampPos[2]],
        back,
        0.016, 0.013, 10, 2.0, false
      );
      pushCylinder(buf, back, mouth, 0.048, 0.135, 22, 1.0, false);
      pushCylinder(buf,
        [back[0] - dir[0] * 0.015, back[1] - dir[1] * 0.015, back[2] - dir[2] * 0.015],
        back,
        0.036, 0.048, 18, 2.0, true
      );
      pushCylinder(buf,
        [bulbPos[0] - dir[0] * 0.025, bulbPos[1] - dir[1] * 0.025, bulbPos[2] - dir[2] * 0.025],
        [bulbPos[0] + dir[0] * 0.025, bulbPos[1] + dir[1] * 0.025, bulbPos[2] + dir[2] * 0.025],
        0.032, 0.044, 14, 5.0, true
      );

      return buf;
    }

    // =========================================================================
    // 5. WEBGL2 ENGINE WITH REAL 2048x2048 PCSS SOFT SHADOWS
    // =========================================================================
    const canvas = root.querySelector(".sh-gl");
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) {
      document.getElementById("hint").textContent = "WebGL2 is required for this study.";
      return;
    }

    function compileShader(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh) || "Shader compile error");
      }
      return sh;
    }

    function createProgram(vsSrc, fsSrc) {
      const p = gl.createProgram();
      gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p) || "Program link error");
      }
      return p;
    }

    const shadowVS = [
      "#version 300 es",
      "precision highp float;",
      "layout(location = 0) in vec3 aPos;",
      "uniform mat4 uLightVP;",
      "void main() {",
      "  gl_Position = uLightVP * vec4(aPos, 1.0);",
      "}"
    ].join("\n");

    const shadowFS = [
      "#version 300 es",
      "precision highp float;",
      "void main() {}"
    ].join("\n");

    const mainVS = [
      "#version 300 es",
      "precision highp float;",
      "layout(location = 0) in vec3 aPos;",
      "layout(location = 1) in vec3 aNorm;",
      "layout(location = 2) in float aMat;",
      "uniform mat4 uVP;",
      "uniform mat4 uLightVP;",
      "out vec3 vWorldPos;",
      "out vec3 vNorm;",
      "out vec4 vLightSpace;",
      "out float vMat;",
      "void main() {",
      "  vWorldPos = aPos;",
      "  vNorm = aNorm;",
      "  vMat = aMat;",
      "  vLightSpace = uLightVP * vec4(aPos, 1.0);",
      "  gl_Position = uVP * vec4(aPos, 1.0);",
      "}"
    ].join("\n");

    // Keep the resolved portrait and lettering clean as the lamp reaches a snap.
    function alignedShadowGLSL() {
      const out = [
        "    float artistIndex = clamp(floor(uLampPos.x / " + (CFG.railSpan).toFixed(4) + " + 2.5), 0.0, 4.0);",
        "    vec3 headBounds = vec3(0.0);",
        "    vec2 lineBounds = vec2(0.0);"
      ];
      const f = (n) => {
        const v = Number(n).toFixed(4);
        return v;
      };
      ARTISTS.forEach((artist, idx) => {
        const pts = buildPortraitPieces(artist.portrait, 0, 1.38, 0.34);
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const piece of pts) {
          for (const tri of piece) {
            for (let k = 0; k < tri.length; k += 2) {
              minX = Math.min(minX, tri[k]); maxX = Math.max(maxX, tri[k]);
              minY = Math.min(minY, tri[k + 1]); maxY = Math.max(maxY, tri[k + 1]);
            }
          }
        }
        const halves = artist.lines.map((line) => {
          let w = 0;
          [...line].forEach((ch, ci) => {
            w += (GLYPH_WIDTH[ch] || 0.7) * 0.27;
            if (ci < line.length - 1) w += 0.11 * 0.27;
          });
          return Math.min(w, 2.04) * 0.5;
        });
        out.push("    if (artistIndex == " + idx + ".0) {");
        out.push("      headBounds = vec3(" + f(Math.max(Math.abs(minX), Math.abs(maxX))) + ", " + f(minY) + ", " + f(maxY) + ");");
        out.push("      lineBounds = vec2(" + f(halves[0]) + ", " + f(halves[1]) + ");");
        out.push("    }");
      });
      return out.concat([
        "    float ax = abs(vWorldPos.x);",
        "    float wy = vWorldPos.y;",
        "    float bandHead = (1.0 - smoothstep(headBounds.x + 0.018, headBounds.x + 0.065, ax))",
        "      * smoothstep(headBounds.y - 0.045, headBounds.y - 0.015, wy)",
        "      * (1.0 - smoothstep(headBounds.z + 0.015, headBounds.z + 0.045, wy));",
        "    float band1 = (1.0 - smoothstep(lineBounds.x + 0.018, lineBounds.x + 0.065, ax))",
        "      * smoothstep(0.595, 0.625, wy) * (1.0 - smoothstep(0.925, 0.955, wy));",
        "    float band2 = (1.0 - smoothstep(lineBounds.y + 0.018, lineBounds.y + 0.065, ax))",
        "      * smoothstep(0.225, 0.255, wy) * (1.0 - smoothstep(0.555, 0.585, wy));",
        "    float alignedKeep = max(bandHead, max(band1, band2));",
        "    shadow = mix(shadow, max(shadow, 1.0 - alignedKeep), smoothstep(0.55, 0.95, uAlignment));"
      ]);
    }

    const mainFS = [
      "#version 300 es",
      "precision highp float;",
      "in vec3 vWorldPos;",
      "in vec3 vNorm;",
      "in vec4 vLightSpace;",
      "in float vMat;",
      "uniform sampler2D uShadowMap;",
      "uniform vec3 uLampPos;",
      "uniform vec3 uLampDir;",
      "uniform vec3 uCamPos;",
      "uniform float uAlignment;",
      "out vec4 fragColor;",
      "const vec2 POISSON[16] = vec2[16](",
      "  vec2(-0.94201624, -0.39906216), vec2( 0.94558609, -0.76890725),",
      "  vec2(-0.09418410, -0.92938870), vec2( 0.34495938,  0.29387760),",
      "  vec2(-0.91588581,  0.45771432), vec2(-0.81544232, -0.87912464),",
      "  vec2(-0.38277543,  0.27676845), vec2( 0.97484398,  0.75648379),",
      "  vec2( 0.44323325, -0.97511554), vec2( 0.53742981, -0.47373420),",
      "  vec2(-0.26496911, -0.41893023), vec2( 0.79197514,  0.19090188),",
      "  vec2(-0.24188840,  0.99706507), vec2(-0.81409955,  0.91437590),",
      "  vec2( 0.19984126,  0.78641367), vec2( 0.14383161, -0.14100790)",
      ");",
      "float hash21(vec2 p) {",
      "  p = fract(p * vec2(123.34, 456.21));",
      "  p += dot(p, p + 45.32);",
      "  return fract(p.x * p.y);",
      "}",
      "float valueNoise(vec2 p) {",
      "  vec2 i = floor(p);",
      "  vec2 f = fract(p);",
      "  f = f * f * (3.0 - 2.0 * f);",
      "  float a = hash21(i);",
      "  float b = hash21(i + vec2(1.0, 0.0));",
      "  float c = hash21(i + vec2(0.0, 1.0));",
      "  float d = hash21(i + vec2(1.0, 1.0));",
      "  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);",
      "}",
      "float fbm(vec2 p) {",
      "  float v = 0.0;",
      "  float a = 0.5;",
      "  for (int i = 0; i < 3; i++) {",
      "    v += a * valueNoise(p);",
      "    p *= 2.13;",
      "    a *= 0.5;",
      "  }",
      "  return v;",
      "}",
      "float pcssShadow(vec4 lightSpace, float alignFactor) {",
      "  vec3 proj = lightSpace.xyz / lightSpace.w;",
      "  proj = proj * 0.5 + 0.5;",
      "  if (proj.z > 0.999 || proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99) {",
      "    return 1.0;",
      "  }",
      "  float currentDepth = proj.z - 0.00055;",
      "  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;",
      "  float cr = cos(rot), sr = sin(rot);",
      "  mat2 rotM = mat2(cr, -sr, sr, cr);",
      "  float focus = smoothstep(0.0, 1.0, alignFactor);",
      "  float searchRadius = mix(0.0082, 0.0036, focus);",
      "  float blockerSum = 0.0;",
      "  float blockerCount = 0.0;",
      "  for (int i = 0; i < 8; i++) {",
      "    vec2 off = (rotM * POISSON[i * 2]) * searchRadius;",
      "    float d = texture(uShadowMap, proj.xy + off).r;",
      "    if (d < currentDepth) {",
      "      blockerSum += d;",
      "      blockerCount += 1.0;",
      "    }",
      "  }",
      "  if (blockerCount < 0.5) return 1.0;",
      "  float avgBlocker = blockerSum / blockerCount;",
      "  float ratio = clamp((currentDepth - avgBlocker) / max(avgBlocker, 0.05), 0.0, 1.0);",
      "  float minR = mix(0.0028, 0.00125, focus);",
      "  float maxR = mix(0.0084, 0.00320, focus);",
      "  float filterRadius = mix(minR, maxR, smoothstep(0.02, 0.35, ratio));",
      "  float lit = 0.0;",
      "  for (int i = 0; i < 12; i++) {",
      "    vec2 off = (rotM * POISSON[i]) * filterRadius;",
      "    float d = texture(uShadowMap, proj.xy + off).r;",
      "    lit += step(currentDepth, d);",
      "  }",
      "  return lit / 12.0;",
      "}",
      "void main() {",
      "  vec3 N = normalize(vNorm);",
      "  vec3 V = normalize(uCamPos - vWorldPos);",
      "  vec3 toLight = uLampPos - vWorldPos;",
      "  float dist = length(toLight);",
      "  vec3 L = toLight / max(dist, 0.001);",
      "  vec3 warmLight = vec3(1.0, 0.914, 0.780);",
      "  float cosAng = dot(-L, normalize(uLampDir));",
      "  float spot = smoothstep(cos(0.36), cos(0.20), cosAng);",
      "  float atten = 1.0 / (1.0 + 0.025 * dist * dist);",
      "  if (vMat > 4.5) {",
      "    fragColor = vec4(warmLight * 1.15, 1.0);",
      "    return;",
      "  }",
      "  if (vMat > 2.5 && vMat < 3.5) {",
      "    // True linear equivalent of #1A1816 rough plaster",
      "    vec3 plasterBase = vec3(0.011, 0.0095, 0.0085);",
      "    float stucco = fbm(vWorldPos.xy * 8.5);",
      "    float fine = valueNoise(vWorldPos.xy * 48.0);",
      "    plasterBase *= 0.85 + 0.28 * stucco + 0.08 * fine;",
      "    vec2 rel = vWorldPos.xy - vec2(0.0, 0.96);",
      "    float ovalD = length(vec2(rel.x / 1.42, rel.y / 1.10));",
      "    float softOval = 1.0 - smoothstep(0.62, 1.08, ovalD);",
      "    float pool = spot * softOval;",
      "    float shadow = pcssShadow(vLightSpace, uAlignment);",
      "    shadow = mix(1.0, shadow, smoothstep(0.02, 0.28, softOval));",
      ...alignedShadowGLSL(),
      "    float ndl = max(dot(N, L), 0.0);",
      "    // Luminous warm plaster pool vs deep velvety shadow",
      "    vec3 litWall = plasterBase + warmLight * (0.88 * pool * ndl * atten * (0.93 + 0.14 * stucco));",
      "    vec3 shadowedWall = plasterBase * (1.0 + 2.2 * pool);",
      "    vec3 col = mix(shadowedWall, litWall, mix(0.04, 1.0, shadow));",
      "    float crease = smoothstep(" + CFG.tableY.toFixed(2) + ", " + (CFG.tableY + 0.28).toFixed(2) + ", vWorldPos.y);",
      "    col *= mix(0.42, 1.0, crease);",
      "    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));",
      "    fragColor = vec4(col, 1.0);",
      "    return;",
      "  }",
      "  if (vMat > 3.5 && vMat < 4.5) {",
      "    // True linear equivalent of #121110 dark satin table with faint warm reflection",
      "    vec3 tableBase = vec3(0.0055, 0.0050, 0.0046);",
      "    float grain = valueNoise(vWorldPos.xz * 28.0);",
      "    tableBase *= 0.90 + 0.16 * grain;",
      "    vec3 H = normalize(L + V);",
      "    float spec = pow(max(dot(N, H), 0.0), 54.0);",
      "    float lampGlow = 1.0 / (1.0 + 1.15 * dist * dist);",
      "    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.4);",
      "    vec3 col = tableBase + warmLight * (0.042 * lampGlow) + warmLight * (0.18 * spec * lampGlow) + vec3(0.012, 0.011, 0.010) * fres;",
      "    float wallEdge = smoothstep(-3.0, -2.45, vWorldPos.z);",
      "    col *= mix(0.45, 1.0, wallEdge);",
      "    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));",
      "    fragColor = vec4(col, 1.0);",
      "    return;",
      "  }",
      "  bool isBrass = (vMat > 1.5 && vMat < 2.5);",
      "  vec3 baseCol = isBrass ? vec3(0.085, 0.068, 0.048) : vec3(0.018, 0.017, 0.016);",
      "  vec3 Nf = gl_FrontFacing ? N : -N;",
      "  float ndl = max(dot(Nf, L), 0.0);",
      "  vec3 H = normalize(L + V);",
      "  float spec = pow(max(dot(Nf, H), 0.0), isBrass ? 56.0 : 32.0);",
      "  float rim = pow(1.0 - max(dot(Nf, V), 0.0), 2.4);",
      "  float prox = 1.0 / (1.0 + 0.42 * dist * dist);",
      "  vec3 col = baseCol * (0.55 + 1.1 * ndl * prox) + warmLight * (spec * (isBrass ? 0.58 : 0.36) * prox) + warmLight * (rim * (0.18 + 0.28 * spot) * prox);",
      "  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));",
      "  fragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    const beamVS = [
      "#version 300 es",
      "precision highp float;",
      "layout(location = 0) in vec3 aPos;",
      "layout(location = 1) in vec3 aNorm;",
      "layout(location = 2) in float aFade;",
      "uniform mat4 uVP;",
      "out vec3 vWorldPos;",
      "out vec3 vNorm;",
      "out float vFade;",
      "void main() {",
      "  vWorldPos = aPos;",
      "  vNorm = aNorm;",
      "  vFade = aFade;",
      "  gl_Position = uVP * vec4(aPos, 1.0);",
      "}"
    ].join("\n");

    const beamFS = [
      "#version 300 es",
      "precision highp float;",
      "in vec3 vWorldPos;",
      "in vec3 vNorm;",
      "in float vFade;",
      "uniform vec3 uCamPos;",
      "out vec4 fragColor;",
      "void main() {",
      "  vec3 V = normalize(uCamPos - vWorldPos);",
      "  float edge = pow(abs(dot(normalize(vNorm), V)), 1.6);",
      "  float alpha = edge * vFade * 0.055;",
      "  fragColor = vec4(1.0, 0.914, 0.780, alpha);",
      "}"
    ].join("\n");

    const shadowProg = createProgram(shadowVS, shadowFS);
    const mainProg = createProgram(mainVS, mainFS);
    const beamProg = createProgram(beamVS, beamFS);

    function uploadMesh(buf, usage) {
      const u = usage || gl.STATIC_DRAW;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.pos), u);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.norm), u);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      const matBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, matBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.mat), u);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);

      gl.bindVertexArray(null);
      return { vao, posBuf, normBuf, matBuf, count: buf.pos.length / 3 };
    }

    function updateDynamicMesh(mesh, buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.pos), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.norm), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.matBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf.mat), gl.DYNAMIC_DRAW);
      mesh.count = buf.pos.length / 3;
    }

    function buildBeamMesh(lampPos, targetPos) {
      const buf = createMeshBuf();
      const dir = v3norm(v3sub(targetPos, lampPos));
      const ref = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = v3norm(v3cross(ref, dir));
      const v = v3cross(dir, u);
      const start = [lampPos[0] + dir[0] * 0.06, lampPos[1] + dir[1] * 0.06, lampPos[2] + dir[2] * 0.06];
      const end = [lampPos[0] + dir[0] * 3.1, lampPos[1] + dir[1] * 3.1, lampPos[2] + dir[2] * 3.1];
      const segs = 24;
      const r0 = 0.125, r1 = 1.02;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const pt = (c, r, a) => [
          c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
          c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
          c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r
        ];
        const p0 = pt(start, r0, a0), p1 = pt(start, r0, a1);
        const q0 = pt(end, r1, a0),   q1 = pt(end, r1, a1);
        const n0 = v3norm(v3cross(v3sub(p1, p0), v3sub(q0, p0)));
        buf.pos.push(...p0, ...p1, ...q1, ...p0, ...q1, ...q0);
        buf.norm.push(...n0, ...n0, ...n0, ...n0, ...n0, ...n0);
        buf.mat.push(1.0, 1.0, 0.0, 1.0, 0.0, 0.0);
      }
      return buf;
    }

    const { casters, stems } = buildAllSculptures();
    const { room, rail } = buildRoomAndRail();

    const casterMesh = uploadMesh(casters);
    const stemMesh = uploadMesh(stems);
    const roomMesh = uploadMesh(room);
    const railMesh = uploadMesh(rail);

    const targetWall = [0.0, CFG.targetY, CFG.wallZ];
    const lampMesh = uploadMesh(buildLampMesh(lampPosForPos(0), targetWall), gl.DYNAMIC_DRAW);
    const beamMesh = uploadMesh(buildBeamMesh(lampPosForPos(0), targetWall), gl.DYNAMIC_DRAW);

    const shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24,
      CFG.shadowMapSize, CFG.shadowMapSize, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const uShadowLightVP = gl.getUniformLocation(shadowProg, "uLightVP");
    const uMainVP = gl.getUniformLocation(mainProg, "uVP");
    const uMainLightVP = gl.getUniformLocation(mainProg, "uLightVP");
    const uMainShadowMap = gl.getUniformLocation(mainProg, "uShadowMap");
    const uMainLampPos = gl.getUniformLocation(mainProg, "uLampPos");
    const uMainLampDir = gl.getUniformLocation(mainProg, "uLampDir");
    const uMainCamPos = gl.getUniformLocation(mainProg, "uCamPos");
    const uMainAlign = gl.getUniformLocation(mainProg, "uAlignment");
    const uBeamVP = gl.getUniformLocation(beamProg, "uVP");
    const uBeamCamPos = gl.getUniformLocation(beamProg, "uCamPos");

    // =========================================================================
    // 6. UI, INTERACTION, 120ms DETENT & 260/26 SPRING SNAP
    // =========================================================================
    const stageEl = root.querySelector(".phone-frame");
    const counterEl = root.querySelector(".app-count");
    const trackCountEl = root.querySelector(".track-count");
    const artistCaptionEl = root.querySelector(".artist-caption");
    const dotsEl = root.querySelector(".dots");
    const playBtn = root.querySelector(".play-btn");
    const playLabel = root.querySelector(".play-label");
    const liveRegion = root.querySelector(".sr-only");

    const dotButtons = ARTISTS.map((a, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dot-btn" + (i === 0 ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-label", a.name);
      btn.setAttribute("aria-selected", i === 0 ? "true" : "false");
      btn.innerHTML = '<span class="dot-pip" aria-hidden="true"></span>';
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        snapTo(i);
      });
      dotsEl.appendChild(btn);
      return btn;
    });

    const params = new URLSearchParams(window.location.search);
    const paramPos = params.has("pos") ? parseFloat(params.get("pos")) : null;
    const paramIdx = params.has("idx") ? parseInt(params.get("idx"), 10) : null;

    let lampPosVal = 0;
    let lampVel = 0;
    let targetIdx = 0;
    let dragging = false;
    let dragStartX = 0;
    let dragStartPos = 0;
    let lastPtrX = 0;
    let lastPtrT = 0;
    let dragVel = 0;
    let detentLockUntil = 0;
    let detentIndex = -1;
    let lastActiveIdx = -1;
    let playingIdx = -1;
    let audioCtx = null;
    let lockedParamPos = false;

    const isRec = Boolean(options.demo) || params.has("rec");
    const isCard = params.has("card");
    const isOg = params.has("og");
    if (isRec) root.classList.add("rec");
    if (isCard) root.classList.add("card");
    if (isOg) root.classList.add("og");

    if (paramPos !== null && !Number.isNaN(paramPos)) {
      lampPosVal = Math.max(-0.4, Math.min(4.4, paramPos));
      targetIdx = Math.max(0, Math.min(4, Math.round(lampPosVal)));
      lockedParamPos = true;
    } else if (paramIdx !== null && !Number.isNaN(paramIdx)) {
      targetIdx = Math.max(0, Math.min(4, paramIdx));
      lampPosVal = targetIdx;
    } else if (isRec || isCard || isOg) {
      targetIdx = isOg ? 2 : 0;
      lampPosVal = targetIdx;
      lampVel = 0;
    } else if (!REDUCED) {
      lampPosVal = -0.16;
      lampVel = 0.85;
      targetIdx = 0;
    }

    function snapTo(idx) {
      targetIdx = Math.max(0, Math.min(ARTISTS.length - 1, idx));
      lockedParamPos = false;
      if (REDUCED) {
        lampPosVal = targetIdx;
        lampVel = 0;
      }
    }

    function playWarmChord(freqs) {
      try {
        if (!audioCtx) audioCtx = audioCtxRef = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === "suspended") audioCtx.resume();
        const now = audioCtx.currentTime;
        const master = audioCtx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.exponentialRampToValueAtTime(0.06, now + 0.08);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
        master.connect(audioCtx.destination);
        freqs.forEach((f, idx) => {
          const osc = audioCtx.createOscillator();
          osc.type = idx === 0 ? "triangle" : "sine";
          osc.frequency.setValueAtTime(f, now);
          osc.connect(master);
          osc.start(now);
          osc.stop(now + 1.55);
        });
      } catch {}
    }

    on(playBtn, "click", (e) => {
      e.stopPropagation();
      const nearest = Math.max(0, Math.min(4, Math.round(lampPosVal)));
      if (playingIdx === nearest) {
        playingIdx = -1;
        playBtn.classList.remove("is-playing");
        playLabel.textContent = "Play";
      } else {
        playingIdx = nearest;
        playBtn.classList.add("is-playing");
        playLabel.textContent = "Playing";
        playWarmChord(ARTISTS[nearest].chord);
      }
    });

    on(stageEl, "pointerdown", (e) => {
      if (e.target.closest("button") || e.target.closest("a")) return;
      dragging = true;
      lockedParamPos = false;
      stageEl.setPointerCapture(e.pointerId);
      dragStartX = e.clientX;
      dragStartPos = lampPosVal;
      lastPtrX = e.clientX;
      lastPtrT = performance.now();
      dragVel = 0;
      lampVel = 0;
    });

    on(stageEl, "pointermove", (e) => {
      if (!dragging) return;
      const now = performance.now();
      const rect = stageEl.getBoundingClientRect();
      const pxPerStep = Math.max(130, rect.width * 0.42);
      const rawPos = dragStartPos - (e.clientX - dragStartX) / pxPerStep;

      let nextPos = rawPos;
      if (nextPos < 0) nextPos = nextPos * 0.32;
      if (nextPos > 4) nextPos = 4 + (nextPos - 4) * 0.32;

      const dt = Math.max(0.008, (now - lastPtrT) / 1000);
      const instVel = -(e.clientX - lastPtrX) / pxPerStep / dt;
      dragVel = dragVel * 0.65 + instVel * 0.35;
      lastPtrX = e.clientX;
      lastPtrT = now;

      const nearest = Math.max(0, Math.min(4, Math.round(nextPos)));
      const distToSnap = Math.abs(nextPos - nearest);
      if (distToSnap < 0.065 && Math.abs(dragVel) < 2.2) {
        if (detentIndex !== nearest) {
          detentIndex = nearest;
          detentLockUntil = now + CFG.detentMs;
        }
        if (now < detentLockUntil) {
          nextPos = nearest + (nextPos - nearest) * 0.25;
        }
      } else if (distToSnap > 0.12) {
        detentIndex = -1;
      }

      lampPosVal = nextPos;
    });

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      const projected = lampPosVal + dragVel * 0.11;
      targetIdx = Math.max(0, Math.min(ARTISTS.length - 1, Math.round(projected)));
      lampVel = Math.max(-9, Math.min(9, dragVel));
      if (REDUCED) {
        lampPosVal = targetIdx;
        lampVel = 0;
      }
    }

    on(stageEl, "pointerup", endDrag);
    on(stageEl, "pointercancel", endDrag);

    on(window, "keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        snapTo(targetIdx + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        snapTo(targetIdx - 1);
      } else if (e.key >= "1" && e.key <= "5") {
        snapTo(parseInt(e.key, 10) - 1);
      }
    });

    // =========================================================================
    // 7. RESPONSIVE CANVAS & RENDER LOOP
    // =========================================================================
    let viewW = 390, viewH = 844;
    function resize() {
      const rect = stageEl.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, CFG.maxDpr);
      viewW = Math.max(1, Math.round(rect.width * dpr));
      viewH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== viewW || canvas.height !== viewH) {
        canvas.width = viewW;
        canvas.height = viewH;
      }
    }
    on(window, "resize", resize); const ro = new ResizeObserver(resize); ro.observe(stageEl); offs.push(() => ro.disconnect());
    resize();

    function smoothstep(edge0, edge1, x) {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    }

    function quintic(u) {
      const t = Math.max(0, Math.min(1, u));
      return t * t * t * (t * (t * 6 - 15) + 10);
    }

    // Camera horizontal spring (stiffness 180, damping 24) tracking lamp X
    let camSpringX = lampPosForPos(lampPosVal)[0];
    let camSpringV = 0;
    // Focus sharpness (0 = soft penumbra, 1 = crisp resolved shadow) ramps over 80ms before alignment
    let focusVal = (lockedParamPos || paramIdx !== null || isRec || isCard || isOg || REDUCED)
      ? smoothstep(0.22, 0.0, Math.abs(lampPosVal - Math.max(0, Math.min(4, Math.round(lampPosVal)))))
      : 0.0;
    let lastShadowPos = NaN;

    // Seamless 7.5s recording loop (?rec)
    // Frame 0 (t = 0): Halden Grey resolved and sharp (never mid-fade or mid-switch).
    const REC_LOOP = 7.5;
    let manualRec = false;
    let recClockStart = performance.now();

    function evalRecPosOnly(tRaw) {
      const t = ((tRaw % REC_LOOP) + REC_LOOP) % REC_LOOP;
      if (t < 0.90) return 0;
      if (t < 2.15) return quintic((t - 0.90) / 1.25);
      if (t < 2.95) return 1;
      if (t < 4.20) return 1 + quintic((t - 2.95) / 1.25);
      if (t < 5.05) return 2;
      if (t < 6.85) return 2 * (1 - quintic((t - 5.05) / 1.80));
      return 0;
    }

    function evalRecState(tRaw) {
      const t = ((tRaw % REC_LOOP) + REC_LOOP) % REC_LOOP;
      const pos = evalRecPosOnly(t);
      const nearest = Math.max(0, Math.min(4, Math.round(pos)));
      const err = Math.abs(pos - nearest);
      let focus = smoothstep(0.20, 0.0, err);
      const arrivals = [2.15, 4.20, 6.85];
      for (const arr of arrivals) {
        if (t >= arr - 0.08 && t <= arr) {
          focus = Math.min(focus, smoothstep(arr - 0.08, arr, t));
        }
      }
      const lagPos = (t < 0.90 || t >= 6.95) ? pos : evalRecPosOnly(t - 0.045);
      const camX = lampPosForPos(lagPos)[0];
      return { pos, focus, camX };
    }

    function syncUI(nearestIdx, alignment) {
      if (nearestIdx !== lastActiveIdx) {
        lastActiveIdx = nearestIdx;
        const a = ARTISTS[nearestIdx];
        counterEl.textContent = "0" + (nearestIdx + 1) + " / 05";
        trackCountEl.textContent = a.tracks + " tracks";
        artistCaptionEl.textContent = a.name;
        liveRegion.textContent = a.name + ", " + a.tracks + " tracks";
        dotButtons.forEach((b, i) => {
          b.classList.toggle("is-active", i === nearestIdx);
          b.setAttribute("aria-selected", i === nearestIdx ? "true" : "false");
        });
        if (playingIdx !== nearestIdx) {
          playBtn.classList.remove("is-playing");
          playLabel.textContent = "Play";
        } else {
          playBtn.classList.add("is-playing");
          playLabel.textContent = "Playing";
        }
      }
      artistCaptionEl.style.opacity = String(0.55 + 0.45 * alignment);
    }

    function drawScene(alignment) {
      const lp = lampPosForPos(lampPosVal);
      const lDir = v3norm(v3sub(targetWall, lp));

      updateDynamicMesh(lampMesh, buildLampMesh(lp, targetWall));
      updateDynamicMesh(beamMesh, buildBeamMesh(lp, targetWall));

      const lightProj = mat4Perspective(78 * Math.PI / 180, 1.0, 0.12, 9.5);
      const lightView = mat4LookAt(lp, targetWall, [0, 1, 0]);
      const lightVP = mat4Mul(lightProj, lightView);

      const aspect = viewW / viewH;
      const narrowBlend = smoothstep(0.95, 0.52, aspect);
      const posFollow = 0.35 + (CFG.camPosFollow - 0.35) * narrowBlend;
      const targetFollow = CFG.camTargetFollow;
      const wideBlend = smoothstep(1.05, 1.45, aspect);
      const camZ = 4.85 - 0.55 * wideBlend;
      const camPos = [camSpringX * posFollow, 0.42 - 0.27 * wideBlend, camZ];
      const camTarget = [camSpringX * targetFollow, 0.12 + 0.23 * wideBlend, -2.5];
      const fovDeg = 48 - 9.5 * wideBlend;
      const camProj = mat4Perspective(fovDeg * Math.PI / 180, aspect, 0.15, 25.0);
      const camView = mat4LookAt(camPos, camTarget, [0, 1, 0]);
      const camVP = mat4Mul(camProj, camView);

      if (Number.isNaN(lastShadowPos) || Math.abs(lampPosVal - lastShadowPos) > 1e-5) {
        lastShadowPos = lampPosVal;
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
        gl.viewport(0, 0, CFG.shadowMapSize, CFG.shadowMapSize);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(shadowProg);
        gl.uniformMatrix4fv(uShadowLightVP, false, lightVP);
        gl.bindVertexArray(casterMesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, casterMesh.count);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      gl.viewport(0, 0, viewW, viewH);
      gl.clearColor(0.043, 0.043, 0.047, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(mainProg);
      gl.uniformMatrix4fv(uMainVP, false, camVP);
      gl.uniformMatrix4fv(uMainLightVP, false, lightVP);
      gl.uniform3fv(uMainLampPos, lp);
      gl.uniform3fv(uMainLampDir, lDir);
      gl.uniform3fv(uMainCamPos, camPos);
      gl.uniform1f(uMainAlign, alignment);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.uniform1i(uMainShadowMap, 0);

      for (const m of [roomMesh, railMesh, casterMesh, stemMesh, lampMesh]) {
        gl.bindVertexArray(m.vao);
        gl.drawArrays(gl.TRIANGLES, 0, m.count);
      }

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(beamProg);
      gl.uniformMatrix4fv(uBeamVP, false, camVP);
      gl.uniform3fv(uBeamCamPos, camPos);
      gl.bindVertexArray(beamMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, beamMesh.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function setDemoTime(t) {
      manualRec = true;
      const st = evalRecState(t);
      lampPosVal = st.pos;
      lampVel = 0;
      targetIdx = Math.max(0, Math.min(4, Math.round(st.pos)));
      camSpringX = st.camX;
      camSpringV = 0;
      focusVal = st.focus;
      syncUI(targetIdx, focusVal);
      drawScene(focusVal);
    }
    

    let lastTime = performance.now();

    function render(now) {
      const dt = Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (manualRec) {
        rafId = requestAnimationFrame(render);
        return;
      }

      if (isRec) {
        const t = (now - recClockStart) / 1000;
        const st = evalRecState(t);
        lampPosVal = st.pos;
        targetIdx = Math.max(0, Math.min(4, Math.round(st.pos)));
        camSpringX = st.camX;
        focusVal = st.focus;
        syncUI(targetIdx, focusVal);
        drawScene(focusVal);
        rafId = requestAnimationFrame(render);
        return;
      }

      if (!dragging && !lockedParamPos && !REDUCED) {
        const force = -CFG.springK * (lampPosVal - targetIdx) - CFG.springC * lampVel;
        lampVel += force * dt;
        lampPosVal += lampVel * dt;
        if (Math.abs(lampPosVal - targetIdx) < 0.0005 && Math.abs(lampVel) < 0.001) {
          lampPosVal = targetIdx;
          lampVel = 0;
        }
      }

      const targetCamX = lampPosForPos(lampPosVal)[0];
      if (REDUCED || lockedParamPos) {
        camSpringX = targetCamX;
        camSpringV = 0;
      } else {
        const cf = -CFG.camSpringK * (camSpringX - targetCamX) - CFG.camSpringC * camSpringV;
        camSpringV += cf * dt;
        camSpringX += camSpringV * dt;
        if (Math.abs(camSpringX - targetCamX) < 0.0003 && Math.abs(camSpringV) < 0.0005) {
          camSpringX = targetCamX;
          camSpringV = 0;
        }
      }

      const nearestIdx = Math.max(0, Math.min(4, Math.round(lampPosVal)));
      const err = Math.abs(lampPosVal - nearestIdx);
      const rawAlign = smoothstep(0.22, 0.0, err);
      if (REDUCED || lockedParamPos) {
        focusVal = rawAlign;
      } else {
        const maxStep = dt / (CFG.focusMs / 1000);
        if (rawAlign > focusVal) {
          focusVal = Math.min(rawAlign, focusVal + maxStep);
        } else {
          focusVal = Math.max(rawAlign, focusVal - maxStep * 1.4);
        }
      }

      syncUI(nearestIdx, focusVal);
      drawScene(focusVal);

      rafId = requestAnimationFrame(render);
    }

    rafId = requestAnimationFrame(render);
  
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    offs.forEach((fn) => fn());
    try { if (audioCtxRef) audioCtxRef.close(); } catch {}
  };
}

export default function Shadow({ demo = false, className = '', style }) {
  const rootRef = useRef(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    return mountShadow(el, { demo });
  }, [demo]);

  return (
    <div ref={rootRef} className={`sh-root ${className}`.trim()} style={style}>
      <style>{CSS}</style>
      <div className="grain" aria-hidden="true" />
      <main className="sh-app">
        <section className="phone-frame" aria-label="Shadow artist carousel">
          <canvas className="sh-gl" aria-hidden="true" />
          <div className="app-head">
            <span className="app-label">Artists</span>
            <span className="app-count">01 / 05</span>
          </div>
          <div className="bottom-ui">
            <div className="info-line">
              <span className="artist-name artist-caption">Halden Grey</span>
              <span className="info-sep" aria-hidden="true">·</span>
              <span className="track-count">14 tracks</span>
              <span className="info-sep" aria-hidden="true">·</span>
              <button className="play-btn" type="button" aria-label="Play artist tracks">
                <span className="amber-dot" aria-hidden="true" />
                <span className="play-label">Play</span>
              </button>
            </div>
            <div className="dots" role="tablist" aria-label="Select artist" />
            <div className="hint">Drag to rotate the lamp · aim to read the name</div>
          </div>
          <div className="sr-only" aria-live="polite" />
        </section>
      </main>
    </div>
  );
}
