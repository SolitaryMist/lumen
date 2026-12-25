// Lumen 025 — Deck
// Stacked cards that expand in place and pull back mid motion.

const CONFIG = {
  // Real rAF spring parameters (stiffness, damping, mass)
  stackSpring:  { k: 300, d: 28, m: 1 },
  expandSpring: { k: 320, d: 32, m: 1 },
  depthSpring:  { k: 260, d: 26, m: 1 },
  flingDistance: 108,
  flingVelocity: 500,
  dismissDistance: 80,
  dismissThreshold: 0.72,
  dismissVelocity: 460,
  tapMaxMove: 9,
  tapMaxMs: 320,
  torqueFactor: 0.044,
  reducedFadeSec: 0.18,
  recDuration: 7.5,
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
    ambientCore: 'rgba(255, 181, 71, 0.18)',
    ambientMid: 'rgba(196, 109, 40, 0.06)',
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
    ambientCore: 'rgba(176, 190, 208, 0.18)',
    ambientMid: 'rgba(110, 124, 142, 0.06)',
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
    ambientCore: 'rgba(72, 126, 212, 0.18)',
    ambientMid: 'rgba(38, 72, 138, 0.06)',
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
    ambientCore: 'rgba(208, 108, 76, 0.18)',
    ambientMid: 'rgba(148, 68, 44, 0.06)',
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
    edition: 'EDITION 025',
    ambientCore: 'rgba(205, 194, 178, 0.18)',
    ambientMid: 'rgba(140, 130, 118, 0.06)',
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
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOutCubic = (t) => {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
const springEase = (t, omega = 13.5, zeta = 0.86) => {
  const u = clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const wd = omega * Math.sqrt(Math.max(0.01, 1 - zeta * zeta));
  const raw = (x) => 1 - Math.exp(-zeta * omega * x) * (Math.cos(wd * x) + (zeta * omega / wd) * Math.sin(wd * x));
  const v = raw(u) / raw(1);
  return v;
};
const formatTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

const DECK_STYLES = "\n    .deck-stage {\n      position: relative;\n      width: 100%;\n      height: 100%;\n      display: flex;\n      align-items: center;\n      justify-content: center;\n      touch-action: none;\n      overflow: hidden;\n      opacity: 0;\n      transition: opacity 0.16s linear;\n    }\n    .deck-stage.is-ready {\n      opacity: 1;\n    }\n    body.og .deck-stage {\n      transition: none;\n    }\n\n    .deck-ambient {\n      position: absolute;\n      inset: 0;\n      pointer-events: none;\n      z-index: 0;\n      background: radial-gradient(\n        circle at 50% 48%,\n        var(--ambient-core, rgba(255, 181, 71, 0.18)) 0%,\n        var(--ambient-mid, rgba(196, 109, 40, 0.06)) 60%,\n        rgba(10, 11, 13, 0) 100%\n      );\n      opacity: var(--ambient-o, 0.92);\n      transform: scale(var(--ambient-s, 1));\n      will-change: transform, opacity;\n    }\n\n    .deck-grain {\n      position: absolute;\n      inset: 0;\n      pointer-events: none;\n      z-index: 1;\n      opacity: 0.03;\n      background-repeat: repeat;\n      background-size: 128px 128px;\n      mix-blend-mode: overlay;\n    }\n\n    .deck-vignette {\n      position: absolute;\n      inset: 0;\n      pointer-events: none;\n      z-index: 1;\n      background: radial-gradient(circle at 50% 50%, rgba(10, 11, 13, 0) 28%, rgba(5, 6, 8, 0.72) 100%);\n      opacity: var(--dim-o, 0);\n      will-change: opacity;\n    }\n\n    /* Stack container */\n    .deck-stack {\n      position: relative;\n      width: var(--exp-w, 500px);\n      height: var(--exp-h, 640px);\n      z-index: 2;\n      pointer-events: none;\n    }\n\n    /* Individual card wrapper */\n    .deck-card {\n      position: absolute;\n      inset: 0;\n      transform-origin: 50% 50%;\n      will-change: transform, opacity, filter;\n      pointer-events: none;\n      contain: layout style;\n    }\n    .deck-card.is-front {\n      pointer-events: auto;\n    }\n\n    /* Morphing visual shell: crisp border + multi-layer elevation shadow + subtle static dither */\n    .card-shell {\n      position: absolute;\n      top: var(--ins-t, 97px);\n      right: var(--ins-x, 76px);\n      bottom: var(--ins-b, 97px);\n      left: var(--ins-x, 76px);\n      border-radius: var(--card-r, 24px);\n      background: linear-gradient(180deg, #181A1F 0%, #121418 100%);\n      border: 1px solid rgba(255, 255, 255, 0.10);\n      box-shadow:\n        0 1px 0 0 rgba(255, 255, 255, 0.09) inset,\n        0 -1px 0 0 rgba(255, 255, 255, 0.04) inset,\n        0 24px 64px -16px rgba(0, 0, 0, 0.78),\n        0 8px 24px -6px rgba(0, 0, 0, 0.56);\n      pointer-events: none;\n      overflow: hidden;\n    }\n    .card-shell::after {\n      content: \"\";\n      position: absolute;\n      inset: 0;\n      border-radius: inherit;\n      background-image: var(--dither-url, none);\n      background-repeat: repeat;\n      background-size: 128px 128px;\n      opacity: 0.025;\n      pointer-events: none;\n    }\n    .deck-card.is-front .card-shell {\n      border-color: rgba(255, 255, 255, 0.14);\n      box-shadow:\n        0 1px 0 0 rgba(255, 255, 255, 0.12) inset,\n        0 -1px 0 0 rgba(255, 255, 255, 0.05) inset,\n        0 34px 86px -18px rgba(0, 0, 0, 0.86),\n        0 12px 30px -8px rgba(0, 0, 0, 0.64),\n        0 0 0 1px rgba(0, 0, 0, 0.5);\n    }\n    .deck-card.is-layer-2 .card-shell {\n      background: linear-gradient(180deg, #1A1C25 0%, #181A22 100%);\n      border-color: rgba(255, 255, 255, 0.09);\n      box-shadow:\n        0 1px 0 0 rgba(255, 255, 255, 0.10) inset,\n        0 -1px 0 0 rgba(255, 255, 255, 0.09) inset,\n        0 20px 54px -16px rgba(0, 0, 0, 0.78),\n        0 6px 18px -6px rgba(0, 0, 0, 0.54);\n    }\n    .deck-card.is-layer-3 .card-shell {\n      background: linear-gradient(180deg, #15171E 0%, #13151B 100%);\n      border-color: rgba(255, 255, 255, 0.06);\n      box-shadow:\n        0 1px 0 0 rgba(255, 255, 255, 0.06) inset,\n        0 -1px 0 0 rgba(255, 255, 255, 0.06) inset,\n        0 16px 44px -16px rgba(0, 0, 0, 0.72);\n    }\n\n    /* Content clip layer: zero-distortion shared-element viewport */\n    .card-clip {\n      position: absolute;\n      inset: 0;\n      clip-path: inset(var(--ins-t, 97px) var(--ins-x, 76px) var(--ins-b, 97px) var(--ins-x, 76px) round var(--card-r, 24px));\n      overflow: hidden;\n    }\n\n    /* Pull-to-dismiss grabber pill */\n    .card-grabber {\n      position: absolute;\n      top: 12px;\n      left: 50%;\n      width: 38px;\n      height: 4px;\n      margin-left: -19px;\n      border-radius: 99px;\n      background: rgba(232, 230, 225, 0.24);\n      opacity: var(--exp-o, 0);\n      transform: translate3d(0, var(--grab-y, -6px), 0);\n      z-index: 6;\n      pointer-events: none;\n    }\n\n    /* Close button in expanded state */\n    .card-close {\n      position: absolute;\n      top: 16px;\n      right: 16px;\n      width: 32px;\n      height: 32px;\n      border-radius: 50%;\n      border: 1px solid rgba(255, 255, 255, 0.12);\n      background: rgba(14, 16, 20, 0.66);\n      backdrop-filter: blur(12px);\n      -webkit-backdrop-filter: blur(12px);\n      color: rgba(232, 230, 225, 0.84);\n      display: flex;\n      align-items: center;\n      justify-content: center;\n      padding: 0;\n      z-index: 8;\n      opacity: var(--exp-o, 0);\n      transform: scale(var(--close-s, 0.86));\n      pointer-events: none;\n      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;\n    }\n    .deck-card.is-expanded .card-close {\n      pointer-events: auto;\n    }\n    .card-close:hover, .card-close:focus-visible {\n      background: rgba(255, 255, 255, 0.14);\n      border-color: rgba(255, 255, 255, 0.24);\n      color: #FFFFFF;\n      outline: none;\n    }\n\n    /* Shared-element artwork container */\n    .card-art-wrap {\n      position: absolute;\n      top: 0;\n      left: 0;\n      width: var(--art-w, 320px);\n      height: var(--art-h, 276px);\n      border-radius: var(--art-r, 16px);\n      overflow: hidden;\n      transform-origin: 0 0;\n      transform: translate3d(var(--art-x, 90px), var(--art-y, 111px), 0) scale(var(--art-sx, 1), var(--art-sy, 1));\n      box-shadow: 0 10px 28px -10px rgba(0, 0, 0, 0.65);\n      z-index: 2;\n      will-change: transform;\n    }\n    .card-art-wrap::after {\n      content: \"\";\n      position: absolute;\n      inset: 0;\n      border-radius: inherit;\n      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);\n      pointer-events: none;\n    }\n    .card-art-canvas {\n      display: block;\n      width: 100%;\n      height: 100%;\n    }\n\n    /* Floating index badge on artwork */\n    .card-badge {\n      position: absolute;\n      top: 12px;\n      left: 12px;\n      padding: 4px 8px;\n      border-radius: 99px;\n      font-size: 10px;\n      font-weight: 500;\n      letter-spacing: 0.08em;\n      font-variant-numeric: tabular-nums;\n      color: rgba(242, 240, 235, 0.88);\n      background: rgba(10, 11, 13, 0.52);\n      backdrop-filter: blur(10px);\n      -webkit-backdrop-filter: blur(10px);\n      border: 1px solid rgba(255, 255, 255, 0.12);\n      opacity: var(--col-o, 1);\n      pointer-events: none;\n    }\n\n    /* Shared-element title & editorial metadata */\n    .card-meta {\n      position: absolute;\n      top: 0;\n      left: 0;\n      width: var(--meta-w, 316px);\n      transform-origin: 0 0;\n      transform: translate3d(var(--meta-x, 92px), var(--meta-y, 404px), 0);\n      z-index: 3;\n      pointer-events: none;\n      will-change: transform;\n    }\n    .card-eyebrow {\n      font-size: 10.5px;\n      font-weight: 500;\n      letter-spacing: 0.11em;\n      text-transform: uppercase;\n      color: rgba(232, 230, 225, 0.52);\n      margin-bottom: 6px;\n      white-space: nowrap;\n      overflow: hidden;\n      text-overflow: ellipsis;\n    }\n    .card-title {\n      font-size: 22px;\n      font-weight: 600;\n      letter-spacing: -0.025em;\n      line-height: 1.15;\n      color: #F4F2ED;\n      margin: 0 0 5px 0;\n      white-space: nowrap;\n      overflow: hidden;\n      text-overflow: ellipsis;\n    }\n    .card-artist {\n      font-size: 13.5px;\n      font-weight: 400;\n      letter-spacing: -0.005em;\n      color: rgba(232, 230, 225, 0.64);\n      margin: 0;\n      white-space: nowrap;\n      overflow: hidden;\n      text-overflow: ellipsis;\n    }\n\n    /* Collapsed footer micro-row */\n    .card-col-foot {\n      position: absolute;\n      top: 0;\n      left: 0;\n      width: var(--foot-w, 316px);\n      transform: translate3d(var(--foot-x, 92px), var(--foot-y, 500px), 0);\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      font-size: 11px;\n      letter-spacing: 0.02em;\n      color: rgba(232, 230, 225, 0.54);\n      opacity: var(--col-o, 1);\n      z-index: 3;\n      pointer-events: none;\n    }\n    .card-col-foot .dur {\n      font-variant-numeric: tabular-nums;\n      color: rgba(232, 230, 225, 0.68);\n    }\n\n    /* Single warm amber (#FFB547) accent: collapsed card bar -> expanded playback scrubber */\n    .card-amber-bridge {\n      position: absolute;\n      top: 0;\n      left: 0;\n      width: var(--bar-w, 316px);\n      height: 28px;\n      display: flex;\n      flex-direction: column;\n      justify-content: center;\n      transform: translate3d(var(--bar-x, 92px), var(--bar-y, 480px), 0);\n      z-index: 5;\n      pointer-events: none;\n      will-change: transform;\n    }\n    .deck-card.is-expanded .card-amber-bridge {\n      pointer-events: auto;\n    }\n    .amber-track {\n      position: relative;\n      width: 100%;\n      height: var(--bar-h, 2px);\n      border-radius: 99px;\n      background: rgba(255, 255, 255, 0.11);\n      overflow: visible;\n    }\n    .amber-fill {\n      position: absolute;\n      top: 0;\n      left: 0;\n      bottom: 0;\n      width: 100%;\n      border-radius: 99px;\n      background: #FFB547;\n      transform-origin: 0 50%;\n      transform: scaleX(var(--prog, 0.28));\n      box-shadow: 0 0 12px rgba(255, 181, 71, 0.45);\n    }\n    .amber-thumb {\n      position: absolute;\n      top: 50%;\n      left: calc(var(--prog, 0.28) * 100%);\n      width: 10px;\n      height: 10px;\n      margin: -5px 0 0 -5px;\n      border-radius: 50%;\n      background: #FFD185;\n      box-shadow: 0 0 10px rgba(255, 181, 71, 0.72);\n      opacity: var(--exp-o, 0);\n      transform: scale(var(--thumb-s, 0.6));\n      pointer-events: none;\n    }\n    .amber-times {\n      display: flex;\n      justify-content: space-between;\n      margin-top: 7px;\n      font-size: 11px;\n      font-variant-numeric: tabular-nums;\n      letter-spacing: 0.02em;\n      color: rgba(244, 242, 238, 0.56);\n      opacity: var(--exp-o, 0);\n    }\n\n    /* Expanded detail controls & tracklist */\n    .card-details {\n      position: absolute;\n      left: 24px;\n      right: 24px;\n      top: var(--det-y, 266px);\n      bottom: 18px;\n      display: flex;\n      flex-direction: column;\n      opacity: var(--det-o, 0);\n      transform: translate3d(0, var(--det-ty, 18px), 0);\n      z-index: 4;\n      pointer-events: none;\n      will-change: transform, opacity;\n    }\n    .deck-card.is-expanded .card-details {\n      pointer-events: auto;\n    }\n\n    .player-controls {\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      padding: 4px 0 14px 0;\n      border-bottom: 1px solid rgba(255, 255, 255, 0.07);\n    }\n    .player-meta-pill {\n      display: inline-flex;\n      align-items: center;\n      gap: 7px;\n      font-size: 11px;\n      letter-spacing: 0.05em;\n      text-transform: uppercase;\n      color: rgba(244, 242, 238, 0.55);\n    }\n    .live-dot {\n      width: 6px;\n      height: 6px;\n      border-radius: 50%;\n      background: rgba(244, 242, 238, 0.28);\n      transition: background 0.2s ease, box-shadow 0.2s ease;\n    }\n    .live-dot.is-playing {\n      background: rgba(244, 242, 238, 0.62);\n      box-shadow: 0 0 8px rgba(244, 242, 238, 0.25);\n    }\n\n    .transport {\n      display: flex;\n      align-items: center;\n      gap: 10px;\n    }\n    .ctrl-btn {\n      width: 34px;\n      height: 34px;\n      border-radius: 50%;\n      border: 1px solid rgba(255, 255, 255, 0.09);\n      background: rgba(255, 255, 255, 0.04);\n      color: rgba(244, 242, 238, 0.84);\n      display: flex;\n      align-items: center;\n      justify-content: center;\n      padding: 0;\n      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;\n    }\n    .ctrl-btn:hover, .ctrl-btn:focus-visible {\n      background: rgba(255, 255, 255, 0.11);\n      color: #FFFFFF;\n      border-color: rgba(255, 255, 255, 0.18);\n      outline: none;\n    }\n    .ctrl-btn:active {\n      transform: scale(0.94);\n    }\n    .ctrl-btn.primary {\n      width: 40px;\n      height: 40px;\n      background: #F4F2EE;\n      border-color: #F4F2EE;\n      color: #111216;\n      box-shadow: 0 6px 20px -4px rgba(0, 0, 0, 0.48);\n    }\n    .ctrl-btn.primary:hover, .ctrl-btn.primary:focus-visible {\n      background: #FFFFFF;\n      border-color: #FFFFFF;\n      color: #0A0B0D;\n    }\n\n    .track-list {\n      list-style: none;\n      margin: 12px 0 0 0;\n      padding: 0;\n      display: flex;\n      flex-direction: column;\n      gap: 4px;\n      flex: 1;\n      overflow: hidden;\n    }\n    .track-item {\n      display: grid;\n      grid-template-columns: 24px 1fr auto;\n      align-items: center;\n      gap: 10px;\n      min-height: 44px;\n      padding: 0 16px;\n      border-radius: 10px;\n      border: 1px solid transparent;\n      background: transparent;\n      color: rgba(244, 242, 238, 0.78);\n      font-size: 13px;\n      text-align: left;\n      width: 100%;\n      font-family: inherit;\n      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;\n    }\n    .track-item:hover, .track-item:focus-visible {\n      background: rgba(255, 255, 255, 0.045);\n      color: #F4F2EE;\n      outline: none;\n    }\n    .track-item.is-active {\n      background: rgba(255, 255, 255, 0.06);\n      border-color: rgba(255, 255, 255, 0.08);\n      color: #F7F5F0;\n    }\n    .track-num {\n      font-size: 11px;\n      font-variant-numeric: tabular-nums;\n      color: rgba(244, 242, 238, 0.38);\n      font-weight: 500;\n    }\n    .track-item.is-active .track-num {\n      color: rgba(244, 242, 238, 0.55);\n    }\n    .track-name {\n      white-space: nowrap;\n      overflow: hidden;\n      text-overflow: ellipsis;\n      font-weight: 450;\n    }\n    .track-dur {\n      font-size: 11.5px;\n      font-variant-numeric: tabular-nums;\n      color: rgba(244, 242, 238, 0.50);\n    }\n\n    .card-notes {\n      margin-top: auto;\n      padding-top: 10px;\n      border-top: 1px solid rgba(255, 255, 255, 0.07);\n      display: flex;\n      align-items: center;\n      justify-content: space-between;\n      font-size: 11px;\n      color: rgba(244, 242, 238, 0.58);\n      letter-spacing: 0.02em;\n    }\n    .card-notes .dismiss-cue {\n      color: rgba(244, 242, 238, 0.68);\n    }\n\n    /* Bottom stack indicator & subtle cue */\n    .deck-hud {\n      position: fixed;\n      left: 50%;\n      bottom: 28px;\n      transform: translate3d(-50%, var(--hud-y, 0px), 0);\n      opacity: var(--hud-o, 1);\n      z-index: 10;\n      display: flex;\n      flex-direction: column;\n      align-items: center;\n      gap: 10px;\n      pointer-events: none;\n      will-change: transform, opacity;\n    }\n    .deck-dots {\n      display: flex;\n      align-items: center;\n      gap: 7px;\n    }\n    .deck-dot {\n      width: 5px;\n      height: 5px;\n      border-radius: 99px;\n      background: rgba(232, 230, 225, 0.22);\n      transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.28s ease;\n    }\n    .deck-dot.is-active {\n      width: 22px;\n      background: #E8E4DC;\n      box-shadow: 0 0 10px rgba(232, 228, 220, 0.28);\n    }\n    .deck-hint {\n      font-size: 11px;\n      letter-spacing: 0.06em;\n      text-transform: uppercase;\n      color: rgba(232, 230, 225, 0.38);\n    }\n\n    @media (max-width: 480px) {\n      .card-title { font-size: 20px; }\n      .card-artist { font-size: 13px; }\n      .card-details { left: 16px; right: 16px; bottom: 16px; }\n      .track-item { min-height: 44px; padding: 0 14px; font-size: 12.5px; }\n      .deck-hud { bottom: 20px; }\n    }\n";
function ensureDeckStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('lumen-deck-styles') || document.querySelector('style')) {
    // Host page index.html already inlines the styles; inject only if missing .deck-stage rule
    if (document.getElementById('lumen-deck-styles')) return;
    const hasInline = Array.from(document.querySelectorAll('style')).some((s) => s.textContent && s.textContent.includes('.deck-stage'));
    if (hasInline) return;
  }
  const style = document.createElement('style');
  style.id = 'lumen-deck-styles';
  style.textContent = DECK_STYLES;
  document.head.appendChild(style);
}

let cachedDitherUrl = '';
function getStaticDitherUrl() {
  if (cachedDitherUrl) return cachedDitherUrl;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  let seed = 0x51a7c3d9;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  cachedDitherUrl = `url(${c.toDataURL('image/png')})`;
  return cachedDitherUrl;
}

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
  ensureDeckStyles();
  const reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const audio = new DeckAudio();
  const ditherUrl = getStaticDitherUrl();
  const isRec = Boolean(opts.rec);

  let onSoundClick = null;
  if (opts.soundEl) {
    const syncSoundBtn = () => {
      opts.soundEl.setAttribute('aria-pressed', String(audio.enabled));
      opts.soundEl.innerHTML = `Sound <b>${audio.enabled ? 'On' : 'Off'}</b>`;
    };
    syncSoundBtn();
    onSoundClick = () => {
      audio.enabled = !audio.enabled;
      syncSoundBtn();
      if (audio.enabled) audio.playTick();
    };
    opts.soundEl.addEventListener('click', onSoundClick);
  }

  // Build stage DOM
  const stage = document.createElement('div');
  stage.className = 'deck-stage';
  stage.style.setProperty('--dither-url', ditherUrl);

  const ambient = document.createElement('div');
  ambient.className = 'deck-ambient';
  const grain = document.createElement('div');
  grain.className = 'deck-grain';
  grain.style.backgroundImage = ditherUrl;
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

  stage.append(ambient, grain, vignette, stackEl, hud);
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
    const vw = root.clientWidth || window.innerWidth;
    const vh = root.clientHeight || window.innerHeight;
    const mobile = vw <= 480;

    const expW = mobile ? Math.min(vw - 24, 400) : Math.min(512, vw - 48);
    const expH = mobile ? Math.min(vh - 104, 586) : Math.min(572, vh - 120);

    const colW = mobile ? Math.min(312, expW - 22) : Math.min(348, expW - 100);
    const colH = mobile ? Math.min(410, expH - 130) : Math.min(448, expH - 130);

    const insX = (expW - colW) * 0.5;
    const insT = (expH - colH) * 0.5 - (mobile ? 22 : 24);
    const insB = expH - colH - insT;

    const padCol = mobile ? 14 : 16;
    const padExp = mobile ? 16 : 24;

    // Collapsed artwork rect
    const artColW = colW - padCol * 2;
    const artColH = Math.round(colH * 0.60);
    const artColX = insX + padCol;
    const artColY = insT + padCol;

    // Expanded artwork rect (compact square editorial header on left)
    const artExpSize = mobile ? 96 : 118;
    const artExpX = padExp;
    const artExpY = mobile ? 30 : 34;

    // Meta text block
    const metaColX = insX + padCol + 2;
    const metaColY = artColY + artColH + 16;
    const metaColW = colW - padCol * 2 - 4;

    const metaExpX = artExpX + artExpSize + (mobile ? 14 : 20);
    const metaExpY = artExpY + (mobile ? 14 : 22);
    const metaExpW = expW - metaExpX - padExp - 36;

    // Single warm amber progress bridge
    const barColX = metaColX;
    const barColY = insT + colH - 46;
    const barColW = metaColW;

    const barExpX = padExp;
    const barExpY = artExpY + artExpSize + (mobile ? 18 : 20);
    const barExpW = expW - padExp * 2;

    // Collapsed footer
    const footColX = metaColX;
    const footColY = insT + colH - 25;
    const footColW = metaColW;

    // Details section top
    const detTop = barExpY + 44;

    // Distance from stack center to collapsed card bottom edge (for exact +14px / +26px back-card protrusion)
    const colBottomFromCenter = (insT + colH) - expH * 0.5;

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
      colBottomFromCenter,
    };

    stackEl.style.setProperty('--exp-w', `${expW}px`);
    stackEl.style.setProperty('--exp-h', `${expH}px`);
  }

  computeGeometry();

  // State per card
  const order = CARDS.map((_, i) => i);
  const cardStates = CARDS.map((c, idx) => ({
    idx,
    data: c,
    activeTrack: 0,
    progress: c.initialProgress,
    playing: false,
    x: { x: 0, v: 0 },
    y: { x: 0, v: 0 },
    rot: { x: 0, v: 0 },
    depth: { x: idx, v: 0 },
    expand: { x: 0, v: 0 },
    flinging: false,
    flingDir: 0,
    flingTimer: 0,
    overrideOpacity: null,
    overrideZ: null,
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
        <div class="amber-thumb"></div>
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
  let expandTarget = 0;
  let drag = null;
  let demoActive = Boolean(opts.demo && !reducedMotion && !isRec);
  let demoTime = 0;
  let recTime = 0;
  let recManual = false;

  function stopDemo() {
    demoActive = false;
  }

  function updateAmbientAndDots(frontCard = cardStates[order[0]]) {
    ambient.style.setProperty('--ambient-core', frontCard.data.ambientCore);
    ambient.style.setProperty('--ambient-mid', frontCard.data.ambientMid);
    dotEls.forEach((d, i) => {
      d.classList.toggle('is-active', i === frontCard.idx);
    });
  }

  function setExpanded(open, initialVel = 0) {
    const front = cardStates[order[0]];
    expandTarget = open ? 1 : 0;
    if (initialVel && !reducedMotion) front.expand.v = initialVel;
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
    if (reducedMotion) {
      order.shift();
      order.push(frontIdx);
      expandTarget = 0;
      front.x.x = 0; front.y.x = 0; front.rot.x = 0;
      front.depth.x = order.length - 1;
      audio.playFling(dir);
      updateAmbientAndDots();
      return;
    }
    front.flinging = true;
    front.flingDir = dir;
    front.flingTimer = 0;
    front.x.v = vx || dir * 920;
    front.y.v = vy || -140;
    front.rot.v = dir * 32;

    order.shift();
    order.push(frontIdx);
    expandTarget = 0;

    audio.playFling(dir);
    updateAmbientAndDots();
  }

  // Pointer interaction on stack
  const onPointerDown = (e) => {
    if (isRec) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const front = cardStates[order[0]];
    const isCardTarget = e.target.closest('.deck-card.is-front');
    if (!isCardTarget) {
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
  };

  const onPointerMove = (e) => {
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
      front.rot.x = reducedMotion ? 0 : clamp(dx * CONFIG.torqueFactor * drag.torqueSign, -16, 16);
      front.x.v = 0;
      front.y.v = 0;
      front.rot.v = 0;
    } else {
      if (dy >= 0) {
        const nextExp = clamp(drag.startExpand - dy / 340, 0, 1);
        front.expand.x = nextExp;
        front.expand.v = 0;
        front.y.x = dy * 0.22;
        front.x.x = dx * 0.14;
      } else {
        const pull = -Math.pow(-dy, 0.72) * 1.1;
        front.expand.x = clamp(drag.startExpand, 0, 1);
        front.y.x = pull;
        front.x.x = dx * 0.08;
      }
    }
  };

  function finishDrag(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    try { stage.releasePointerCapture(e.pointerId); } catch {}

    const front = cardStates[order[0]];
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const elapsed = performance.now() - drag.startTime;

    if (drag.mode === 'stack') {
      if (drag.moved < CONFIG.tapMaxMove && elapsed < CONFIG.tapMaxMs) {
        front.x.v = 0;
        front.y.v = 0;
        setExpanded(true);
      } else if (Math.abs(dx) > CONFIG.flingDistance || Math.abs(drag.vx) > CONFIG.flingVelocity) {
        const dir = (Math.abs(drag.vx) > 120 ? Math.sign(drag.vx) : Math.sign(dx)) || 1;
        cycleFrontCard(dir, clamp(drag.vx * 1.1, -1800, 1800), clamp(drag.vy * 0.6, -600, 600));
      } else {
        front.x.v = clamp(drag.vx * 0.45, -700, 700);
        front.y.v = clamp(drag.vy * 0.35, -500, 500);
      }
    } else {
      if (drag.moved < CONFIG.tapMaxMove && elapsed < CONFIG.tapMaxMs) {
        expandTarget = 1;
      } else if (dy > CONFIG.dismissDistance || front.expand.x < CONFIG.dismissThreshold || drag.vy > CONFIG.dismissVelocity) {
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

  const onKeyDown = (e) => {
    if (isRec) return;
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
  };

  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', finishDrag);
  stage.addEventListener('pointercancel', finishDrag);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', computeGeometry);

  // --- Choreographed ?demo loop ---
  let demoStage = 0;
  function updateDemo(dt) {
    if (!demoActive) return;
    demoTime += dt;
    const front = cardStates[order[0]];
    const cycle = demoTime % 8.4;

    if (cycle < 1.1) {
      demoStage = 0;
    } else if (cycle < 2.05) {
      const t = (cycle - 1.1) / 0.95;
      const ease = easeOutCubic(t);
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
      const t = (cycle - 5.1) / 0.95;
      const ease = easeInOutCubic(t);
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
      const ease = easeOutCubic(t);
      front.x.x = -ease * 130;
      front.y.x = -ease * 16;
      front.rot.x = -ease * 5.8;
    } else if (cycle >= 7.85 && demoStage === 4) {
      cycleFrontCard(-1, -1040, -110);
      demoStage = 5;
    }
  }

  // --- Deterministic 7.50s ?rec closed loop ---
  // Frame 0 (t=0.00) === Frame 225 (t=7.50): exact rest stack with Card 0 (Amber Meridian) on top.
  function applyDeterministicRec(tRaw) {
    const T = CONFIG.recDuration;
    const t = ((tRaw % T) + T) % T;

    // Reset all cards to clean defaults before computing deterministic pose
    for (let i = 0; i < cardStates.length; i++) {
      const st = cardStates[i];
      st.x.x = 0; st.x.v = 0;
      st.y.x = 0; st.y.v = 0;
      st.rot.x = 0; st.rot.v = 0;
      st.expand.x = 0; st.expand.v = 0;
      st.flinging = false;
      st.playing = false;
      st.activeTrack = 0;
      st.progress = st.data.initialProgress;
      st.overrideOpacity = null;
      st.overrideZ = null;
    }

    if (t < 0.85) {
      // Phase 1: Card 0 drags smoothly right, cards 1 & 2 rise toward front
      order.splice(0, order.length, 0, 1, 2, 3, 4);
      const u = easeInOutCubic(t / 0.85);
      cardStates[0].x.x = u * 152;
      cardStates[0].y.x = -u * 20;
      cardStates[0].rot.x = u * 6.8;
      cardStates[0].depth.x = 0;
      cardStates[1].depth.x = lerp(1, 0.12, u);
      cardStates[2].depth.x = lerp(2, 1.12, u);
      cardStates[3].depth.x = lerp(3, 2.12, u);
      cardStates[4].depth.x = 4;
      updateAmbientAndDots(cardStates[0]);
    } else if (t < 1.25) {
      // Phase 2: Card 0 flings off right & fades, Card 1 springs to front
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      const u = (t - 0.85) / 0.40;
      const s = springEase(u, 13.5, 0.84);
      cardStates[0].x.x = lerp(152, 430, easeOutCubic(u));
      cardStates[0].y.x = -20 + u * 54 * u;
      cardStates[0].rot.x = lerp(6.8, 19, u);
      cardStates[0].depth.x = 0;
      cardStates[0].overrideOpacity = clamp(1 - u / 0.72, 0, 1);
      cardStates[0].overrideZ = 15;
      cardStates[1].depth.x = lerp(0.12, 0, s);
      cardStates[2].depth.x = lerp(1.12, 1, s);
      cardStates[3].depth.x = lerp(2.12, 2, s);
      cardStates[4].depth.x = 3;
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 1.55) {
      // Phase 3: Crisp beat with Card 1 on top
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 2.35) {
      // Phase 4: Card 1 expands in-place (shared-element spring)
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      const u = (t - 1.55) / 0.80;
      cardStates[1].expand.x = clamp(springEase(u, 14, 0.88), 0, 1);
      cardStates[1].playing = true;
      cardStates[1].progress = lerp(0.22, 0.28, u);
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 3.15) {
      // Phase 5: Expanded detail hold (0.80s)
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      const u = (t - 2.35) / 0.80;
      cardStates[1].expand.x = 1;
      cardStates[1].playing = true;
      cardStates[1].progress = lerp(0.28, 0.35, u);
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 4.00) {
      // Phase 6: Pull-to-dismiss interactive scrub halfway
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      const u = easeInOutCubic((t - 3.15) / 0.85);
      cardStates[1].expand.x = lerp(1, 0.46, u);
      cardStates[1].y.x = u * 44;
      cardStates[1].x.x = u * 6;
      cardStates[1].playing = true;
      cardStates[1].progress = lerp(0.35, 0.38, u);
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 4.80) {
      // Phase 7: Release & interruptible spring-back into stack
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      const u = (t - 4.00) / 0.80;
      const s = springEase(u, 14, 0.86);
      cardStates[1].expand.x = clamp(lerp(0.46, 0, s), 0, 1);
      cardStates[1].y.x = lerp(44, 0, s);
      cardStates[1].x.x = lerp(6, 0, s);
      cardStates[1].playing = false;
      cardStates[1].progress = 0.38;
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 5.15) {
      // Phase 8: Brief beat in stack with Card 1 on top
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      cardStates[1].progress = 0.38;
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 5.85) {
      // Phase 9: Card 1 drags left to hand back to Card 0
      order.splice(0, order.length, 1, 2, 3, 4, 0);
      const u = easeInOutCubic((t - 5.15) / 0.70);
      cardStates[1].x.x = -u * 144;
      cardStates[1].y.x = -u * 16;
      cardStates[1].rot.x = -u * 6.4;
      cardStates[1].depth.x = 0;
      cardStates[2].depth.x = lerp(1, 0.85, u);
      cardStates[3].depth.x = 2;
      cardStates[4].depth.x = 3;
      cardStates[0].depth.x = 4;
      cardStates[1].progress = 0.38;
      updateAmbientAndDots(cardStates[1]);
    } else if (t < 6.95) {
      // Phase 10: Card 0 glides cleanly back onto front while Card 1 settles into slot 1
      order.splice(0, order.length, 0, 1, 2, 3, 4);
      const u = (t - 5.85) / 1.10;
      const s = springEase(u, 13.5, 0.86);
      // Card 0 enters from right-top; opacity reaches 1 within first 160ms
      const fadeIn = clamp((t - 5.85) / 0.16, 0, 1);
      cardStates[0].x.x = lerp(240, 0, s);
      cardStates[0].y.x = lerp(-24, 0, s);
      cardStates[0].rot.x = lerp(7.5, 0, s);
      cardStates[0].depth.x = 0;
      cardStates[0].overrideOpacity = fadeIn;
      // Card 1 sweeps back into slot 1 cleanly
      cardStates[1].x.x = lerp(-144, 0, s);
      cardStates[1].y.x = lerp(-16, 0, s);
      cardStates[1].rot.x = lerp(-6.4, 0, s);
      cardStates[1].depth.x = lerp(0.15, 1, s);
      cardStates[1].progress = lerp(0.38, 0.22, u);
      cardStates[2].depth.x = lerp(0.85, 2, s);
      cardStates[3].depth.x = lerp(2, 3, s);
      cardStates[4].depth.x = lerp(3, 4, s);
      updateAmbientAndDots(cardStates[0]);
    } else {
      // Phase 11 (6.95..7.50): Exact mathematical rest state === Frame 0 (t=0)
      order.splice(0, order.length, 0, 1, 2, 3, 4);
      for (let i = 0; i < 5; i++) cardStates[order[i]].depth.x = i;
      updateAmbientAndDots(cardStates[0]);
    }

    for (let i = 0; i < cardStates.length; i++) syncPlayerUI(cardStates[i]);
  }

  function renderCards() {
    const frontSt = cardStates[order[0]];
    const frontExp = clamp(frontSt.expand.x, 0, 1);

    for (let slot = 0; slot < order.length; slot++) {
      const st = cardStates[order[slot]];
      const isFront = slot === 0;
      const el = st.el;

      const d = st.depth.x;
      const e = clamp(st.expand.x, 0, 1);

      // Exact bottom-edge protrusion for stacked back cards:
      // d=1 -> scale 0.94, bottom edge +14px below front card, opacity 0.86
      // d=2 -> scale 0.88, bottom edge +26px below front card, opacity 0.62
      const rec = isFront ? 0 : frontExp;
      const baseScale = Math.max(0.76, 1 - d * 0.06);
      const stackScale = Math.max(0.74, baseScale - rec * 0.055);
      const protrude = d <= 1 ? d * 14 : 14 + (d - 1) * 12;
      const stackY = geo.colBottomFromCenter * (1 - baseScale) + protrude + rec * 22;

      let opacity = 1;
      let blur = 0;
      let bright = 1;

      if (st.overrideOpacity !== null) {
        opacity = st.overrideOpacity;
      } else if (st.flinging) {
        opacity = clamp(1 - st.flingTimer / 0.21, 0, 1);
      } else if (!isFront) {
        let restOp;
        if (d <= 1) restOp = lerp(1, 0.86, d);
        else if (d <= 2) restOp = lerp(0.86, 0.62, d - 1);
        else restOp = clamp(0.62 - (d - 2) * 0.45, 0, 0.62);
        opacity = restOp * (1 - rec * 0.88);
        // Keep back cards crisp at rest so luminous edges read clearly; blur only when front expands
        blur = rec > 0.01 ? Math.min(4.5, rec * 3.6 + d * 0.4) : 0;
        bright = rec > 0.01 ? Math.max(0.65, 1 - rec * 0.25) : 1;
      }

      const tx = st.x.x;
      const ty = st.y.x + stackY;
      const rot = reducedMotion ? 0 : st.rot.x;
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${stackScale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = blur > 0.05 || bright < 0.995
        ? `blur(${blur.toFixed(2)}px) brightness(${bright.toFixed(3)})`
        : 'none';
      el.style.zIndex = st.overrideZ !== null ? String(st.overrideZ) : (st.flinging ? '15' : String(10 - slot));
      el.classList.toggle('is-front', isFront);
      el.classList.toggle('is-layer-2', slot === 1);
      el.classList.toggle('is-layer-3', slot === 2);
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

      // Artwork shared-element transform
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

      // Single warm amber progress bridge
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
      el.style.setProperty('--thumb-s', lerp(0.55, 1, expO).toFixed(3));
    }

    // Stage ambient & HUD sync
    ambient.style.setProperty('--ambient-s', lerp(1, 1.18, frontExp).toFixed(3));
    ambient.style.setProperty('--ambient-o', lerp(0.90, 1, frontExp).toFixed(3));
    vignette.style.setProperty('--dim-o', frontExp.toFixed(3));
    hud.style.setProperty('--hud-o', clamp(1 - frontExp * 2.2, 0, 1).toFixed(3));
    hud.style.setProperty('--hud-y', `${(frontExp * 12).toFixed(2)}px`);
  }

  // --- Main rAF Physics & Render Loop ---
  updateAmbientAndDots();
  let lastNow = performance.now();
  let rafId = 0;

  function tick(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    if (isRec) {
      if (!recManual) {
        recTime = (recTime + dt) % CONFIG.recDuration;
        applyDeterministicRec(recTime);
        renderCards();
      }
      rafId = requestAnimationFrame(tick);
      return;
    }

    updateDemo(dt);

    const frontSt = cardStates[order[0]];
    const frontDragProg = (drag && drag.mode === 'stack') || (demoActive && (demoStage === 1 || demoStage === 4))
      ? clamp(Math.hypot(frontSt.x.x, frontSt.y.x * 0.6) / CONFIG.flingDistance, 0, 1)
      : 0;

    if (frontSt.playing) {
      const tr = frontSt.data.tracks[frontSt.activeTrack];
      frontSt.progress += dt / tr.sec;
      if (frontSt.progress >= 1) {
        frontSt.activeTrack = (frontSt.activeTrack + 1) % frontSt.data.tracks.length;
        frontSt.progress = 0;
      }
      syncPlayerUI(frontSt);
    }

    for (let slot = 0; slot < order.length; slot++) {
      const st = cardStates[order[slot]];
      const isFront = slot === 0;
      st.overrideOpacity = null;
      st.overrideZ = null;

      let targetDepth = slot;
      if (!isFront && slot <= 3) {
        targetDepth = Math.max(0, slot - frontDragProg);
      }

      if (st.flinging) {
        st.flingTimer += dt;
        if (st.flingTimer < 0.22) {
          st.x.x += st.x.v * dt;
          st.y.x += st.y.v * dt;
          st.y.v += 920 * dt;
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
        if (reducedMotion) {
          const step = dt / CONFIG.reducedFadeSec;
          st.depth.x = Math.abs(targetDepth - st.depth.x) <= step ? targetDepth : st.depth.x + Math.sign(targetDepth - st.depth.x) * step;
        } else {
          stepSpring(st.depth, targetDepth, CONFIG.depthSpring, dt);
        }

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

        const targetExp = isFront ? expandTarget : 0;
        const holdingDismiss = isFront && ((drag && drag.mode === 'dismiss') || (demoActive && demoStage === 3 && (demoTime % 8.4) >= 5.1));
        if (!holdingDismiss) {
          if (reducedMotion) {
            const step = dt / CONFIG.reducedFadeSec;
            st.expand.x = Math.abs(targetExp - st.expand.x) <= step ? targetExp : st.expand.x + Math.sign(targetExp - st.expand.x) * step;
          } else {
            stepSpring(st.expand, targetExp, CONFIG.expandSpring, dt);
          }
        }
      }
    }

    renderCards();
    rafId = requestAnimationFrame(tick);
  }

  // Initial render before fonts resolve, then reveal stage cleanly
  if (isRec) applyDeterministicRec(0);
  renderCards();
  rafId = requestAnimationFrame(tick);

  const ready = (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve())
    .catch(() => {})
    .then(() => {
      stage.classList.add('is-ready');
    });

  return {
    ready,
    destroy() {
      cancelAnimationFrame(rafId);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', finishDrag);
      stage.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', computeGeometry);
      if (opts.soundEl && onSoundClick) opts.soundEl.removeEventListener('click', onSoundClick);
      if (audio.ctx) {
        try { audio.ctx.close(); } catch {}
      }
      stage.remove();
    },
    setRecTime(t) {
      recManual = true;
      recTime = t;
      applyDeterministicRec(t);
      renderCards();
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
      front.rot.x = reducedMotion ? 0 : clamp(dx * CONFIG.torqueFactor, -16, 16);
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
