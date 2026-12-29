import { useEffect, useRef } from 'react';

// Lumen 030 · Wave — React port
// Waveform seek bar: 88 bars lift and fan around the playhead, pointer or drag position
// (per-bar springs, stiffness 260, damping 24). A hover arch away from the playhead lifts in
// cool light gray; only the crest around the playhead warms to the single #FFB547 amber accent.
// Press and hold for 320 ms, or drag down 26 px, to enter precision seek: 3.4x visual zoom,
// 0.25x drag speed, floating chapter capsule. Releasing springs back to the overview.
// Cleans up rAF, listeners, ResizeObserver and audio on unmount; respects prefers-reduced-motion.

const CSS = `.wv-root, .wv-root *, .wv-root *::before, .wv-root *::after { box-sizing: border-box; }

    

    :root {
      --bg: #0B0B0C;
      --card: #121214;
      --card-edge: rgba(255, 255, 255, 0.07);
      --ivory: #EDE7DC;
      --text: #ECE8E1;
      --text-2: #9A968E;
      --text-3: #5E5C58;
      --graphite: #3A3B3F;
      --amber: #FFB547;
      --hairline: rgba(255, 255, 255, 0.06);
    }

    

    .wv-root { position: relative;
      height: 100%;
      margin: 0;
      background: var(--bg);
      color: var(--text);
      overflow: hidden;
      font-family: "Inter Var", ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      -webkit-tap-highlight-color: transparent;
      overscroll-behavior: none;
      user-select: none;
      -webkit-user-select: none;
    }

    /* 3% film grain over the obsidian ground */
    .grain {
      position: absolute;
      inset: 0;
      z-index: 40;
      pointer-events: none;
      opacity: 0.03;
      background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>");
      background-size: 180px 180px;
      mix-blend-mode: screen;
    }

    .site-bar {
      position: absolute;
      top: 0; left: 0; right: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 20px 24px 0;
      pointer-events: none;
    }
    .piece-mark { display: flex; align-items: baseline; gap: 10px; font-size: 13px; line-height: 1; letter-spacing: -0.01em; }
    .piece-mark .no { color: var(--text-3); font-variant-numeric: tabular-nums; font-weight: 500; }
    .piece-mark .name { color: #C9C6C0; font-weight: 500; }
    .links { display: flex; align-items: center; gap: 16px; font-size: 13px; line-height: 1; pointer-events: auto; }
    .links a, .links .sound { color: #8A8782; text-decoration: none; transition: color 0.15s ease; }
    .links a:hover, .links a:focus-visible, .links .sound:hover, .links .sound:focus-visible { color: var(--text); }
    .links a:focus-visible, .links .sound:focus-visible, .play:focus-visible, .wave:focus-visible {
      outline: 2px solid rgba(236, 232, 225, 0.55);
      outline-offset: 4px;
      border-radius: 6px;
    }
    .links .sound { font: inherit; background: none; border: 0; padding: 0; }
    .links .sound b { font-weight: 500; color: var(--text); }

    .wv-root.og .site-bar, .wv-root.og .stage-hint { display: none; }

    /* Recording loop: chrome hidden, card scaled up to fill the 1920x1080 frame */
    .wv-root.rec .site-bar, .wv-root.rec .stage-hint { display: none; }
    /* Laid out at the output size (no transform scaling), so the canvas renders at native pixels */
    .wv-root.rec .card { width: 1160px; padding: 62px 62px 58px; border-radius: 57px; }
    .wv-root.rec .cover { width: 114px; height: 114px; border-radius: 28px; }
    .wv-root.rec .head { gap: 32px; }
    .wv-root.rec .title { font-size: 38.5px; }
    .wv-root.rec .artist { font-size: 27px; margin-top: 8px; }
    .wv-root.rec .chapter-pill { height: 57px; font-size: 24px; padding: 0 22px; gap: 14px; }
    .wv-root.rec .chapter-pill .dot { width: 10px; height: 10px; }
    .wv-root.rec .wave { height: 304px; }
    .wv-root.rec .wave-wrap { margin-top: 130px; }
    .wv-root.rec .times { font-size: 24px; margin-top: 20px; }
    .wv-root.rec .capsule { min-width: 268px; padding: 16px 24px 18px; border-radius: 28px; gap: 12px; }
    .wv-root.rec .capsule .ch, .wv-root.rec .capsule .ts { font-size: 24px; }
    .wv-root.rec .capsule .bar { height: 4px; }
    .wv-root.rec .play { width: 114px; height: 114px; }
    .wv-root.rec .play svg { width: 45px; height: 45px; }
    .wv-root.rec .skip svg { width: 41px; height: 41px; }
    .wv-root.rec .controls { margin-top: 36px; gap: 53px; }

    #app {
      position: relative;
      height: 100%;
      width: 100%;
      display: grid;
      place-items: center;
      background: radial-gradient(120% 90% at 50% 42%, #121214 0%, #0B0B0C 62%, #09090A 100%);
    }

    .card {
      position: relative;
      width: min(560px, calc(100vw - 40px));
      padding: 28px 30px 26px;
      border-radius: 28px;
      background: linear-gradient(180deg, #161618 0%, #111113 100%);
      border: 1px solid var(--card-edge);
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.04) inset, 0 30px 80px -30px rgba(0, 0, 0, 0.8), 0 8px 24px -12px rgba(0, 0, 0, 0.6);
    }

    .head { display: flex; align-items: center; gap: 16px; }
    .cover {
      position: relative;
      flex: none;
      width: 56px; height: 56px;
      border-radius: 14px;
      overflow: hidden;
      background: #1B1B1E;
      border: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: 0 6px 16px -8px rgba(0, 0, 0, 0.8);
    }
    .cover svg { display: block; width: 100%; height: 100%; }
    .meta { min-width: 0; flex: 1; }
    .title { margin: 0; font-size: 19px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .artist { margin: 4px 0 0; font-size: 13.5px; color: var(--text-2); letter-spacing: -0.005em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chapter-pill {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 28px;
      padding: 0 11px 0 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.045);
      border: 1px solid rgba(255, 255, 255, 0.07);
      font-size: 12px;
      font-weight: 500;
      color: #CFCBC3;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.005em;
      white-space: nowrap;
    }
    .chapter-pill { transition: opacity 0.2s ease; }
    .card.cap-on .chapter-pill { opacity: 0.4; }
    .chapter-pill .dot { width: 5px; height: 5px; border-radius: 50%; background: #8C8880; }

    .wave-wrap { position: relative; margin-top: 64px; }
    .wave {
      position: relative;
      display: block;
      width: 100%;
      height: 150px;
      touch-action: none;
      border-radius: 12px;
    }
    .wave canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }

    .capsule {
      position: absolute;
      left: 0; top: 0;
      z-index: 3;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 132px;
      padding: 8px 12px 9px;
      border-radius: 14px;
      background: rgba(24, 24, 27, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: 0 14px 30px -12px rgba(0, 0, 0, 0.85), 0 1px 0 rgba(255, 255, 255, 0.05) inset;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      opacity: 0;
      will-change: transform, opacity;
    }
    .capsule .row { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; }
    .capsule .ch { font-size: 12px; font-weight: 550; color: var(--text); letter-spacing: -0.005em; white-space: nowrap; }
    .capsule .ts { font-size: 12px; font-weight: 500; color: var(--text-2); font-variant-numeric: tabular-nums; }
    .capsule .bar { position: relative; height: 2px; border-radius: 2px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
    .capsule .bar i { position: absolute; inset: 0 auto 0 0; width: 0%; background: #CFCBC3; border-radius: 2px; }
    .capsule .fine { font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-3); font-weight: 550; }

    .times {
      display: flex;
      justify-content: space-between;
      margin-top: 10px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-2);
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
    }
    .times .mode { color: var(--text-3); transition: opacity 0.25s ease; opacity: 0; }
    .card.fine .times .mode { opacity: 1; }

    .controls { display: flex; align-items: center; justify-content: center; gap: 26px; margin-top: 18px; }
    .skip {
      width: 36px; height: 36px;
      display: grid; place-items: center;
      border: 0; background: none; padding: 0;
      color: #A9A59D;
      border-radius: 50%;
      transition: color 0.15s ease;
    }
    .skip:hover { color: var(--text); }
    .skip svg { width: 20px; height: 20px; }
    .play {
      width: 56px; height: 56px;
      border-radius: 50%;
      border: 0;
      display: grid; place-items: center;
      background: var(--ivory);
      color: #111113;
      box-shadow: 0 8px 20px -10px rgba(0, 0, 0, 0.8);
      transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .play:active { transform: scale(0.95); }
    .play svg { width: 22px; height: 22px; }
    .play .ico-pause { display: none; }
    .play[aria-pressed="true"] .ico-play { display: none; }
    .play[aria-pressed="true"] .ico-pause { display: block; }

    .stage-hint {
      position: absolute;
      bottom: 16px;
      left: 50%;
      transform: translateX(-50%);
      font-size: 12px;
      color: var(--text-3);
      letter-spacing: -0.005em;
      pointer-events: none;
      white-space: nowrap;
    }

    .sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    @media (max-width: 760px) {
      .site-bar { padding: 16px 18px 0; }
      .stage-hint { display: none; }
      .card { width: calc(100vw - 28px); padding: 22px 20px 22px; border-radius: 26px; }
      .cover { width: 50px; height: 50px; border-radius: 13px; }
      .title { font-size: 17px; }
      .artist { font-size: 13px; }
      .chapter-pill { height: 26px; padding: 0 9px; font-size: 11.5px; }
      .wave { height: 140px; }
      .wave-wrap { margin-top: 60px; }
      /* narrow screens: card sits slightly above centre, centre at 48% of the height */
      .wv-root #app { align-items: start; padding-top: max(0px, calc(48vh - var(--card-half, 220px))); }
    }

    /* Card poster 960x1200 and OG 1200x630 framing */
    .wv-root.poster .card { width: 820px; padding: 48px 52px 46px; border-radius: 44px; }
    .wv-root.poster .cover { width: 84px; height: 84px; border-radius: 20px; }
    .wv-root.poster .head { gap: 24px; }
    .wv-root.poster .title { font-size: 30px; }
    .wv-root.poster .artist { font-size: 20px; margin-top: 6px; }
    .wv-root.poster .chapter-pill { height: 42px; font-size: 18px; padding: 0 18px; }
    .wv-root.poster .wave { height: 250px; }
    .wv-root.poster .wave-wrap { margin-top: 120px; }
    .wv-root.poster .times { font-size: 18px; margin-top: 16px; }
    .wv-root.poster .play { width: 84px; height: 84px; }
    .wv-root.poster .play svg { width: 32px; height: 32px; }
    .wv-root.poster .skip svg { width: 30px; height: 30px; }
    .wv-root.poster .controls { margin-top: 30px; gap: 40px; }

    .wv-root.ogframe .card { width: 760px; }
    .wv-root.ogframe .wave { height: 170px; }

    @media (prefers-reduced-motion: reduce) {
      .play, .skip { transition: none; }
    }
  `;

function mountWave(root, options = {}) {
    const offs = [];
    const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); offs.push(() => el.removeEventListener(type, fn, opts)); };

    

    // ───────────── Parameters ─────────────
    const P = {
      bars: 88,
      duration: 252,                 // 4:12
      chapters: [
        { at: 0.00, name: '01 Prelude' },
        { at: 0.19, name: '02 Drift' },
        { at: 0.41, name: '03 Crest' },
        { at: 0.63, name: '04 Echo' },
        { at: 0.84, name: '05 Coda' },
      ],
      spring: { stiffness: 260, damping: 24, mass: 1 },
      archSigma: 0.062,              // Gaussian width, fraction of visible window
      archLift: 0.34,                // extra height at the crest
      archRise: 7,                   // px the crest floats upward
      lean: 0.16,                    // radians max fan
      fineZoom: 3.4,                 // bar spacing multiplier in fine mode
      fineSpeed: 0.25,
      holdMs: 320,
      holdSlop: 6,                   // px movement allowed during hold
      downTrigger: 26,               // px downward drag to enter fine mode
      breathe: 0.035,
      colors: {
        played: [222, 215, 202],     // warm ivory
        unplayed: [62, 63, 68],      // muted graphite
        crest: [255, 181, 71],       // #FFB547 — the single amber accent
        hoverPlayed: [214, 218, 224],   // cool silver-ivory for the hover arch away from the playhead
        hoverUnplayed: [150, 154, 162], // cool light gray for unplayed bars in the hover arch
        divider: [255, 255, 255, 0.10],
      },
      audio: { tickPeak: 0.07, tonePeak: 0.035 },   // ≤ -20 dBFS (0.1)
      demoLoop: 12,
    };

    const q = new URLSearchParams();
    if (options.rec) q.set('rec', '');
    if (options.demo) q.set('demo', '');
    const og = q.has('og'), card = q.has('card'), rec = q.has('rec'), demo = q.has('demo');
    if (og) root.classList.add('og', 'ogframe');
    if (card) root.classList.add('og', 'poster');
    if (rec) root.classList.add('og', 'rec');
    let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cardEl = root.querySelector('.card');
    const waveEl = root.querySelector('.wave');
    const canvas = waveEl.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const capsule = root.querySelector('.capsule');
    const capCh = capsule.querySelector('.ch');
    const capTs = capsule.querySelector('.ts');
    const capBar = capsule.querySelector('.bar i');
    const elapsedEl = root.querySelector('.elapsed');
    const remainingEl = root.querySelector('.remaining');
    const chapterNameEl = root.querySelector('.chapter-name');
    const playBtn = root.querySelector('.play');
    const soundBtn = root.querySelector('.links .sound');

    // ───────────── Waveform envelope ─────────────
    const N = P.bars;
    const base = new Float32Array(N);
    {
      let seed = 28028;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const chapLevel = [0.42, 0.62, 0.95, 0.7, 0.38];
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N;
        let c = 0; for (let k = 0; k < P.chapters.length; k++) if (u >= P.chapters[k].at) c = k;
        const next = P.chapters[c + 1] ? P.chapters[c + 1].at : 1;
        const local = (u - P.chapters[c].at) / (next - P.chapters[c].at);
        const lvlNext = chapLevel[Math.min(c + 1, 4)];
        const lvl = chapLevel[c] + (lvlNext - chapLevel[c]) * Math.pow(local, 2.2) * 0.6;
        const phrase = 0.78 + 0.22 * Math.sin(u * Math.PI * 11 + c) * Math.sin(u * Math.PI * 3.3);
        const beat = 0.86 + 0.14 * Math.abs(Math.sin(i * 1.7));
        const noise = 0.82 + 0.3 * rnd();
        const fadeIn = Math.min(1, 0.35 + u * 4);
        const fadeOut = Math.min(1, 0.3 + (1 - u) * 5);
        base[i] = Math.max(0.08, Math.min(1, lvl * phrase * beat * noise * fadeIn * fadeOut));
      }
    }
    const lift = new Float32Array(N);     // spring position 0..1 (arch amount)
    const liftV = new Float32Array(N);
    const fan = new Float32Array(N);      // spring position for lean
    const fanV = new Float32Array(N);

    // ───────────── State ─────────────
    const S = {
      t: 0.27 * P.duration,          // playback position (s)
      playing: false,
      hover: false,
      hoverU: 0,
      down: false,
      dragging: false,
      fine: false,
      fineTarget: 0,                 // 0 or 1
      zoom: 1,
      zoomV: 0,
      viewC: 0.5,
      viewCV: 0,
      capShow: 0,
      capAge: 0,
      capV: 0,
      anchorX: 0, anchorY: 0, anchorT: 0, downAt: 0, moved: false,
      lastX: 0,
      fineAnchorX: 0, fineAnchorT: 0,
      detent: 0, detentV: 0,
      lastChapter: -1,
      sound: true,
      unlocked: false,
      demoT: 0,
      demoActive: demo,
      time: 0,
      W: 0, H: 0, dpr: 1,
    };

    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const chapterAt = (u) => { let c = 0; for (let k = 0; k < P.chapters.length; k++) if (u >= P.chapters[k].at - 1e-6) c = k; return c; };
    const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };
    const fmtFine = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return String(m).padStart(2, '0') + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };

    // ───────────── Layout mapping ─────────────
    const PAD = 6;
    function trackW() { return S.W - PAD * 2; }
    // u (0..1 track) → x in canvas px
    function uToX(u) {
      const span = 1 / S.zoom;
      return PAD + ((u - S.viewC) / span + 0.5) * trackW();
    }
    function xToU(x) {
      const span = 1 / S.zoom;
      return S.viewC + ((x - PAD) / trackW() - 0.5) * span;
    }

    function resize() {
      const r = waveEl.getBoundingClientRect();
      S.dpr = Math.min(window.devicePixelRatio || 1, 3);
      S.W = r.width; S.H = r.height;
      canvas.width = Math.round(r.width * S.dpr);
      canvas.height = Math.round(r.height * S.dpr);
    }
    const ro = new ResizeObserver(resize); ro.observe(waveEl);
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    on(mq, 'change', (e) => { reduce = e.matches; });
    resize();

    // ───────────── Audio ─────────────
    let actx = null, master = null;
    function unlockAudio() {
      if (S.unlocked) return;
      S.unlocked = true;
      try {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain();
        master.gain.value = 1;
        master.connect(actx.destination);
        if (actx.state === 'suspended') actx.resume();
      } catch (e) { actx = null; }
    }
    function tick(strength = 1) {
      if (!actx || !S.sound) return;
      const t0 = actx.currentTime;
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(1850, t0);
      o.frequency.exponentialRampToValueAtTime(1200, t0 + 0.04);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(P.audio.tickPeak * strength, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 0.07);
    }
    let tone = null;
    function setTone(on) {
      if (!actx) return;
      if (on && !tone) {
        const o = actx.createOscillator();
        const o2 = actx.createOscillator();
        const g = actx.createGain();
        const f = actx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = 600;
        o.type = 'sine'; o.frequency.value = 110;
        o2.type = 'sine'; o2.frequency.value = 165.2;
        g.gain.value = 0.0001;
        o.connect(f); o2.connect(f); f.connect(g); g.connect(master);
        o.start(); o2.start();
        tone = { o, o2, g };
      }
      if (tone) {
        const target = on && S.sound ? P.audio.tonePeak : 0.0001;
        tone.g.gain.setTargetAtTime(target, actx.currentTime, 0.25);
      }
    }

    // ───────────── Modes ─────────────
    function enterFine() {
      if (S.fine) return;
      S.fine = true;
      S.fineTarget = 1;
      S.fineAnchorX = S.lastX;
      S.fineAnchorT = S.t;
      cardEl.classList.add('fine');
      tick(0.6);
    }
    function exitFine() {
      if (!S.fine) return;
      S.fine = false;
      S.fineTarget = 0;
      cardEl.classList.remove('fine');
    }
    function setPlaying(on) {
      S.playing = on;
      playBtn.setAttribute('aria-pressed', String(on));
      playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
      if (on && S.t >= P.duration - 0.01) S.t = 0;
      setTone(on);
    }

    function seekToChapter(dir) {
      const u = S.t / P.duration;
      const c = chapterAt(u);
      let target;
      if (dir > 0) target = P.chapters[Math.min(c + 1, P.chapters.length - 1)].at;
      else {
        const start = P.chapters[c].at;
        target = (u - start > 0.03 || c === 0) ? start : P.chapters[c - 1].at;
      }
      S.t = target * P.duration;
    }

    // ───────────── Pointer ─────────────
    const localX = (e) => e.clientX - waveEl.getBoundingClientRect().left;

    on(waveEl, 'pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      S.hover = true; S.hoverU = clamp(xToU(localX(e)), 0, 1);
    });
    on(waveEl, 'pointerleave', () => { if (!S.down) S.hover = false; });

    on(waveEl, 'pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      unlockAudio();
      stopDemo();
      waveEl.setPointerCapture(e.pointerId);
      const x = localX(e);
      S.down = true; S.dragging = false; S.moved = false;
      S.anchorX = x; S.lastX = x; S.anchorY = e.clientY; S.downAt = performance.now();
      S.anchorT = S.t;
      // Jump to pressed position (overview mapping)
      S.t = clamp(xToU(x), 0, 1) * P.duration;
      S.hover = true; S.hoverU = S.t / P.duration;
      e.preventDefault();
    });

    on(waveEl, 'pointermove', (e) => {
      const x = localX(e);
      if (!S.down) {
        if (e.pointerType !== 'touch') { S.hover = true; S.hoverU = clamp(xToU(x), 0, 1); stopDemo(); }
        return;
      }
      const dx = x - S.anchorX;
      const dy = e.clientY - S.anchorY;
      if (Math.hypot(dx, dy) > P.holdSlop) S.moved = true;
      if (!S.fine && dy > P.downTrigger && dy > Math.abs(dx) * 0.8) enterFine();

      if (S.fine) {
        // Effective precision speed is fineSpeed (0.25×) of the overview drag speed.
        // The 3.4× visual zoom must not be stacked on top, or it drops to ~0.07×.
        const du = ((x - S.fineAnchorX) / trackW()) * P.fineSpeed;
        S.t = clamp(S.fineAnchorT + du * P.duration, 0, P.duration);
      } else if (S.moved) {
        S.dragging = true;
        S.t = clamp(xToU(x), 0, 1) * P.duration;
      }
      S.lastX = x;
      S.hoverU = S.t / P.duration;
    });

    function release(e) {
      if (!S.down) return;
      S.down = false;
      exitFine();
      if (e && e.pointerType === 'touch') S.hover = false;
      S.dragging = false;
    }
    on(waveEl, 'pointerup', release);
    on(waveEl, 'pointercancel', release);

    on(waveEl, 'keydown', (e) => {
      stopDemo();
      if (e.key === 'ArrowRight') { S.t = clamp(S.t + (e.shiftKey ? 0.5 : 5), 0, P.duration); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { S.t = clamp(S.t - (e.shiftKey ? 0.5 : 5), 0, P.duration); e.preventDefault(); }
      if (e.key === 'Home') { S.t = 0; e.preventDefault(); }
      if (e.key === 'End') { S.t = P.duration; e.preventDefault(); }
    });

    on(playBtn, 'click', () => { unlockAudio(); stopDemo(); setPlaying(!S.playing); });
    on(root.querySelector('.prev'), 'click', () => { unlockAudio(); stopDemo(); seekToChapter(-1); });
    on(root.querySelector('.next'), 'click', () => { unlockAudio(); stopDemo(); seekToChapter(1); });
    on(window, 'keydown', (e) => {
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); stopDemo(); setPlaying(!S.playing); }
    });
    on(soundBtn, 'click', () => {
      S.sound = !S.sound;
      soundBtn.setAttribute('aria-pressed', String(S.sound));
      soundBtn.innerHTML = 'Sound <b>' + (S.sound ? 'On' : 'Off') + '</b>';
      setTone(S.playing);
    });

    // ───────────── Demo auto-preview ─────────────
    // Timeline (12 s loop): play → hover sweep → drag to seek → press-and-hold precision seek across a chapter → release → pause
    const demoPointer = { on: false, u: 0 };
    function stopDemo() { if (S.demoActive && !demo) return; if (!demo) S.demoActive = false; if (S.demoActive) { S.demoActive = false; demoPointer.on = false; } }
    let demoPrevPhase = '';
    function runDemo(dt) {
      if (!S.demoActive) return;
      S.demoT = (S.demoT + dt) % P.demoLoop;
      demoFrame(S.demoT);
    }
    // Continuous 12 s loop: play → hover sweep → drag from the current position to 0.46 →
    // precision seek back to 0.385 → drag back → play, ending where the loop began (u = 0.22).
    let demoDragFrom = 0.23, demoBackFrom = 0.385;
    const demoEase = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    function demoFrame(t) {
      const phase = t < 2.6 ? 'play' : t < 4.6 ? 'hover' : t < 6.2 ? 'drag' : t < 9.4 ? 'fine' : t < 10.4 ? 'back' : t < 11.4 ? 'play2' : 'rest';
      if (phase !== demoPrevPhase) {
        if (phase === 'play') { if (demoPrevPhase === '') S.t = 0.22 * P.duration; setPlaying(true); }
        if (phase === 'hover') { setPlaying(false); demoPointer.on = true; }
        if (phase === 'drag') { S.down = true; demoDragFrom = S.t / P.duration; }
        if (phase === 'fine') { enterFine(); }
        if (phase === 'back') { exitFine(); demoBackFrom = S.t / P.duration; S.down = true; }
        if (phase === 'play2') { S.down = false; demoPointer.on = false; S.hover = false; setPlaying(true); }
        if (phase === 'rest') { setPlaying(false); }
        demoPrevPhase = phase;
      }
      if (phase === 'hover') {
        const k = (t - 2.6) / 2.0;
        demoPointer.u = 0.30 + 0.36 * (0.5 - 0.5 * Math.cos(k * Math.PI * 2));
        S.hover = true; S.hoverU = demoPointer.u;
      }
      if (phase === 'drag') {
        const k = (t - 4.6) / 1.6;
        const u = demoDragFrom + (0.46 - demoDragFrom) * demoEase(k);
        S.t = u * P.duration; S.hoverU = u; S.hover = true;
      }
      if (phase === 'fine') {
        const k = (t - 6.2) / 3.2;
        const u = 0.46 - 0.075 * k;          // crosses the 02 Drift / 03 Crest boundary at 0.41
        S.t = u * P.duration; S.hoverU = u;
      }
      if (phase === 'back') {
        const k = (t - 9.4) / 1.0;
        // land so that the closing second of playback returns to u = 0.22
        const target = 0.22 - 1.0 / P.duration;
        const u = demoBackFrom + (target - demoBackFrom) * demoEase(k);
        S.t = u * P.duration; S.hoverU = u; S.hover = true;
      }
    }

    // ───────────── Springs ─────────────
    function springStep(x, v, target, dt, k = P.spring.stiffness, d = P.spring.damping) {
      const a = (-k * (x - target) - d * v) / P.spring.mass;
      v += a * dt;
      x += v * dt;
      return [x, v];
    }

    // ───────────── Frame ─────────────
    let rafId = 0;
    let last = performance.now();
    let manual = false;
    function frame(now) {
      const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!manual) step(dt);
      draw();
      rafId = requestAnimationFrame(frame);
    }

    function step(dt) {
      S.time += dt;
      runDemo(dt);

      // hold detection
      if (!rec && S.down && !S.fine && !S.moved && performance.now() - S.downAt >= P.holdMs) enterFine();

      if (S.playing && !S.down) {
        S.t += dt;
        if (S.t >= P.duration) { S.t = P.duration; setPlaying(false); }
      }

      // zoom + view centre springs
      const zT = 1 + (P.fineZoom - 1) * S.fineTarget;
      if (reduce) { S.zoom = zT; } else { [S.zoom, S.zoomV] = springStep(S.zoom, S.zoomV, zT, dt, 220, 26); }
      const u = S.t / P.duration;
      const half = 0.5 / S.zoom;
      const cT = S.fineTarget ? clamp(u, half, 1 - half) : 0.5;
      if (reduce) { S.viewC = cT; } else { [S.viewC, S.viewCV] = springStep(S.viewC, S.viewCV, cT, dt, 200, 26); }

      [S.capShow, S.capV] = springStep(S.capShow, S.capV, S.fineTarget, dt, 280, 26);
      S.capAge = S.fineTarget ? S.capAge + dt : 0;
      [S.detent, S.detentV] = springStep(S.detent, S.detentV, 0, dt, 300, 18);

      // chapter crossing
      const c = chapterAt(u);
      if (S.lastChapter !== -1 && c !== S.lastChapter) {
        if (S.fine) { S.detentV += (c > S.lastChapter ? -1 : 1) * 9; tick(1); }
        else if (S.down || S.playing) tick(0.45);
      }
      S.lastChapter = c;

      // focus for magnetic arch: pointer when hovering (and not pressing), otherwise playhead
      let focusU = u;
      let focusAmt = 1;
      if (S.hover && !S.down) { focusU = S.hoverU; focusAmt = 1; }
      if (S.fine) { focusU = u; focusAmt = 1; }

      const sigma = P.archSigma * (S.fine ? 1.25 : 1);
      const span = 1 / S.zoom;
      for (let i = 0; i < N; i++) {
        const bu = (i + 0.5) / N;
        const d = (bu - focusU) / span;          // distance in window units
        const g = Math.exp(-(d * d) / (2 * sigma * sigma));
        // In ?rec the breathing rate is tuned so a whole number of cycles fits the 7.5 s loop.
        const breathe = S.playing && !reduce ? 1 + P.breathe * Math.sin(S.time * (rec ? REC_BREATHE : 3.1) + i * 0.55)  : 1;
        const target = g * focusAmt;
        const fanT = clamp(d / sigma, -2, 2) * 0.5 * g * focusAmt;
        if (reduce) { lift[i] = target; fan[i] = 0; }
        else {
          [lift[i], liftV[i]] = springStep(lift[i], liftV[i], target, dt);
          [fan[i], fanV[i]] = springStep(fan[i], fanV[i], fanT, dt);
        }
        breathMul[i] = breathe;
      }
    }
    const breathMul = new Float32Array(N).fill(1);

    function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
    function rgba(c, a = 1) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')'; }

    function roundRect(x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function draw() {
      const { W, H, dpr } = S;
      if (!W || !H) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const u = S.t / P.duration;
      const midY = H * 0.54;
      const maxH = H * 0.78;
      const slot = (trackW() / N) * S.zoom;
      const bw = clamp(slot * 0.42, 1.5, 7);
      let px = uToX(u) + S.detent * 1.2;
      // Snap the 2px playhead so its edges land on even device pixels.
      px = (Math.round((px * dpr - 1) / 2) * 2 + 1) / dpr;

      // baseline hairline
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(PAD, Math.round(midY + maxH * 0.5) + 10.5, trackW(), 1);

      // chapter dividers
      for (let k = 1; k < P.chapters.length; k++) {
        const x = uToX(P.chapters[k].at);
        if (x < -10 || x > W + 10) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        for (let y = midY - maxH * 0.56; y < midY + maxH * 0.56; y += 6) ctx.fillRect(Math.round(x) - 0.5, y, 1, 2.5);
      }

      // hover ghost line
      if (S.hover && !S.down && !S.fine) {
        const hx = uToX(S.hoverU);
        ctx.fillStyle = 'rgba(237,231,220,0.16)';
        ctx.fillRect(Math.round(hx) - 0.5, midY - maxH * 0.58, 1, maxH * 1.16);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();

      for (let i = 0; i < N; i++) {
        const bu = (i + 0.5) / N;
        const x = uToX(bu);
        if (x < -20 || x > W + 20) continue;
        const L = clamp(lift[i], 0, 1.3);
        const played = bu <= u;
        let col = played ? P.colors.played : P.colors.unplayed;
        // brighten toward the crest; amber only on the crest bars around the playhead (single focal accent).
        // A hover arch away from the playhead lifts in cool silver-ivory instead, never amber.
        const crest = Math.pow(clamp(L, 0, 1), 2.2);
        const dPlay = (bu - u) / (1 / S.zoom);
        const sigP = P.archSigma * (S.fine ? 1.25 : 1);
        const playW = Math.exp(-(dPlay * dPlay) / (2 * sigP * sigP));
        col = mix(col, played ? [240, 235, 226] : [120, 118, 114], clamp(L, 0, 1) * 0.55 * playW);
        col = mix(col, played ? P.colors.hoverPlayed : P.colors.hoverUnplayed, clamp(L, 0, 1) * 0.8 * (1 - playW));
        col = mix(col, P.colors.crest, crest * 0.92 * playW);

        const h = base[i] * maxH * breathMul[i] * (1 + P.archLift * L);
        const rise = P.archRise * L * (H / 150);
        const ang = reduce ? 0 : fan[i] * P.lean * 2;

        ctx.save();
        ctx.translate(x, midY - rise);
        ctx.rotate(ang);
        ctx.fillStyle = rgba(col, played ? 1 : 0.95);
        roundRect(-bw / 2, -h / 2, bw, h, bw / 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Precision zoom: fade the waveform out over 28px at each edge instead of a hard cut.
      if (S.zoom > 1.001) {
        const fadeK = clamp((S.zoom - 1) / 0.4, 0, 1);
        const fw = 28;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const gl = ctx.createLinearGradient(0, 0, fw, 0);
        gl.addColorStop(0, 'rgba(0,0,0,' + fadeK + ')');
        gl.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gl;
        ctx.fillRect(0, 0, fw, H);
        const gr = ctx.createLinearGradient(W - fw, 0, W, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(1, 'rgba(0,0,0,' + fadeK + ')');
        ctx.fillStyle = gr;
        ctx.fillRect(W - fw, 0, fw, H);
        ctx.restore();
      }

      // playhead
      const top = midY - maxH * 0.62, bot = midY + maxH * 0.62;
      ctx.save();
      // Soft glow behind the line: 12px wide, 0.18 at the centre.
      const gcy = (top + bot) / 2;
      const glow = ctx.createRadialGradient(px, gcy, 0, px, gcy, 6);
      glow.addColorStop(0, 'rgba(255,181,71,0.18)');
      glow.addColorStop(1, 'rgba(255,181,71,0)');
      ctx.save();
      ctx.translate(px, gcy);
      ctx.scale(1, (bot - top) / 12);
      ctx.translate(-px, -gcy);
      ctx.fillStyle = glow;
      ctx.fillRect(px - 6, gcy - 6, 12, 12);
      ctx.restore();
      ctx.fillStyle = '#FFB547';
      roundRect(px - 1, top, 2, bot - top, 1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, top - 3, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // capsule
      const show = clamp(S.capShow, 0, 1.2);
      // Opacity reaches 1 within the first 120 ms after entering precision seek.
      const capOp = S.fineTarget ? Math.min(1, S.capAge / 0.12) : clamp(show, 0, 1);
      capsule.style.opacity = String(capOp);
      cardEl.classList.toggle('cap-on', capOp > 0.02);
      const cw = capsule.offsetWidth, ch = capsule.offsetHeight;
      const cx = clamp(px, cw / 2 + 2, W - cw / 2 - 2);
      const cy = -ch - 6 + (1 - show) * 14;
      capsule.style.transform = 'translate(' + (cx - cw / 2).toFixed(2) + 'px,' + cy.toFixed(2) + 'px)';

      // labels
      const c = chapterAt(u);
      const cName = P.chapters[c].name;
      if (chapterNameEl.textContent !== cName) chapterNameEl.textContent = cName;
      elapsedEl.textContent = fmt(S.t);
      remainingEl.textContent = '-' + fmt(P.duration - S.t);
      if (S.fine || show > 0.01) {
        capCh.textContent = cName;
        capTs.textContent = fmtFine(S.t);
        const s0 = P.chapters[c].at, s1 = P.chapters[c + 1] ? P.chapters[c + 1].at : 1;
        capBar.style.width = (clamp((u - s0) / (s1 - s0), 0, 1) * 100).toFixed(1) + '%';
      }
      waveEl.setAttribute('aria-valuenow', String(Math.round(u * 100)));
      waveEl.setAttribute('aria-valuetext', fmt(S.t) + ', ' + cName);
    }


    // ───────────── Recording loop (?rec) ─────────────
    // Independent 7.5 s timeline: play with the hover arch moving → drag to seek →
    // precision seek back across the 03 Crest / 02 Drift boundary → drag back → play.
    // Every position is continuous, and the end state equals the start state.
    const REC_LOOP = 7.5;
    const REC_STEP = 1 / 240;
    const REC_BREATHE = 4 * 2 * Math.PI / REC_LOOP;   // ≈ 3.35 rad/s, 4 cycles per loop
    const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    const REC_U0 = 0.30;
    const REC = { a: 1.4, b: 2.6, c: 5.0, d: 5.6, e: 6.8 };
    let recPrevPhase = '';
    function recPhaseAt(t) {
      return t < REC.a ? 'play' : t < REC.b ? 'drag' : t < REC.c ? 'fine' : t < REC.d ? 'hold' : t < REC.e ? 'back' : 'play2';
    }
    function recHoverU(t) {
      // periodic sweep of the pointer, offset from the playhead so the light-gray hover arch reads separately
      const sweep = 0.50 + 0.07 * Math.sin(2 * Math.PI * t / REC_LOOP + 0.6);
      // Ease the hover arch onto the playhead before the drag starts at 1.40 s,
      // and ease it away again after playback resumes at 6.80 s.
      if (t >= 1.0 && t < REC.a) {
        const playU = REC_U0 + t / P.duration;
        return sweep + (playU - sweep) * ease((t - 1.0) / (REC.a - 1.0));
      }
      if (t >= REC.e && t < 7.3) {
        const playU = REC_U0 + (t - REC_LOOP) / P.duration;
        return playU + (sweep - playU) * ease((t - REC.e) / (7.3 - REC.e));
      }
      return sweep;
    }
    function recFrame(t) {
      const phase = recPhaseAt(t);
      const uA = REC_U0 + REC.a / P.duration;                 // playhead after the opening play
      const uB = 0.46;                                        // end of the drag seek
      const uC = 0.38;                                        // end of precision seek (crossed 0.41)
      const uE = REC_U0 - (REC_LOOP - REC.e) / P.duration;     // so the closing play lands on REC_U0
      if (phase !== recPrevPhase) {
        if (phase === 'play') { setPlaying(true); S.hover = true; }
        if (phase === 'drag') { setPlaying(false); S.down = true; S.hover = true; }
        if (phase === 'fine') { enterFine(); }
        if (phase === 'hold') { S.down = false; exitFine(); S.hover = false; }
        if (phase === 'back') { S.down = true; S.hover = true; }
        if (phase === 'play2') { S.down = false; S.hover = true; setPlaying(true); }
        recPrevPhase = phase;
      }
      if (phase === 'play' || phase === 'play2') {
        S.hover = true; S.hoverU = recHoverU(t);
      } else if (phase === 'drag') {
        const u = uA + (uB - uA) * ease((t - REC.a) / (REC.b - REC.a));
        S.t = u * P.duration; S.hoverU = u;
      } else if (phase === 'fine') {
        const u = uB + (uC - uB) * ease((t - REC.b) / (REC.c - REC.b));
        S.t = u * P.duration; S.hoverU = u;
      } else if (phase === 'back') {
        const u = uC + (uE - uC) * ease((t - REC.d) / (REC.e - REC.d));
        S.t = u * P.duration; S.hoverU = u;
      }
    }
    function recReset() {
      S.t = REC_U0 * P.duration;
      S.playing = false; S.hover = false; S.hoverU = 0;
      S.down = false; S.dragging = false; S.fine = false; S.fineTarget = 0;
      S.zoom = 1; S.zoomV = 0; S.viewC = 0.5; S.viewCV = 0;
      S.capShow = 0; S.capV = 0; S.capAge = 0; S.detent = 0; S.detentV = 0;
      S.lastChapter = -1; S.time = 0; S.demoActive = false;
      cardEl.classList.remove('fine');
      lift.fill(0); liftV.fill(0); fan.fill(0); fanV.fill(0); breathMul.fill(1);
      recPrevPhase = '';
    }
    // Simulate from a clean state through two full loops (springs settled) plus t.
    function setRecTime(t) {
      manual = true;
      t = clamp(+t || 0, 0, REC_LOOP);
      recReset();
      const steps = Math.round((2 * REC_LOOP + t) / REC_STEP);
      for (let k = 0; k < steps; k++) {
        const ct = (k * REC_STEP) % REC_LOOP;
        recFrame(ct);
        step(REC_STEP);
      }
      recFrame(t >= REC_LOOP ? 0 : t);
      draw();
    }

    // Static framing for posters: show the arch at a pleasant moment
    if (og) {
      S.t = 0.47 * P.duration;
      S.hover = true; S.hoverU = 0.47;
      S.demoActive = false;
    }
    if (card) {
      S.demoActive = false;
      setRecTime(0);
    }
    if (demo) { S.demoActive = true; demoPrevPhase = ''; }
    {
      const fitCard = () => {
        root.style.setProperty('--card-half', (cardEl.offsetHeight / 2).toFixed(1) + 'px');
      };
      fitCard();
      on(window, 'resize', fitCard);
    }

    rafId = requestAnimationFrame(frame);

    window.__wave = {
      getState: () => ({ t: S.t, u: S.t / P.duration, playing: S.playing, fine: S.fine, zoom: S.zoom, down: S.down, chapter: chapterAt(S.t / P.duration), maxLift: Math.max(...lift), capOpacity: +capsule.style.opacity || 0, demo: S.demoActive }),
      setDemoTime: (t) => { if (rec) { setRecTime(t); return; } manual = true; S.demoActive = true; demoPrevPhase = ''; S.demoT = 0; S.t = 0.22 * P.duration; S.down = false; S.dragging = false; S.hover = false; S.playing = false; exitFine(); cardEl.classList.remove('fine'); for (let k = 0; k < Math.round(t * 60); k++) { step(1 / 60); } draw(); },
    };
    window.__wave.setRecTime = window.__wave.setDemoTime;
    if (rec) setRecTime(0);
  
    const api = window.__wave;
    return {
      api,
      destroy() {
        cancelAnimationFrame(rafId);
        ro.disconnect();
        for (const off of offs) off();
        offs.length = 0;
        if (tone) { try { tone.o.stop(); tone.o2.stop(); } catch (e) {} tone = null; }
        if (actx) { actx.close().catch(() => {}); actx = null; }
        if (window.__wave === api) delete window.__wave;
      },
    };
  }

let styleCount = 0;
let styleEl = null;

export default function Wave({ demo = false, className = '', style }) {
  const rootRef = useRef(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.setAttribute('data-wave-style', '');
      styleEl.textContent = CSS;
      document.head.appendChild(styleEl);
    }
    styleCount++;
    const inst = mountWave(root, { demo });
    return () => {
      inst.destroy();
      styleCount--;
      if (styleCount === 0 && styleEl) { styleEl.remove(); styleEl = null; }
    };
  }, [demo]);

  return (
    <div ref={rootRef} className={'wv-root' + (className ? ' ' + className : '')} style={{ width: '100%', height: '100%', minHeight: 480, ...style }}>
      <header className="site-bar">
        <div className="piece-mark" aria-hidden="true">
          <span className="no">030</span>
          <span className="name">Wave</span>
        </div>
        <nav className="links" aria-label="Links">
          <button className="sound" type="button" aria-pressed="true">Sound <b>On</b></button>
          <a href="https://github.com/SolitaryMist/lumen" target="_blank" rel="noopener">GitHub</a>
          <a href="https://x.com/aldininin" target="_blank" rel="noopener">@aldininin</a>
        </nav>
      </header>
      
      <h1 className="sr">Wave</h1>
      <p className="sr">A waveform seek bar whose bars lift around the pointer.</p>
      
      <main id="app">
        <section className="card" aria-label="Player">
          <div className="head">
            <div className="cover" aria-hidden="true">
              <svg viewBox="0 0 56 56">
                <defs>
                  <linearGradient id="cv" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#26262A" />
                    <stop offset="1" stopColor="#151517" />
                  </linearGradient>
                </defs>
                <rect width="56" height="56" fill="url(#cv)" />
                <circle cx="28" cy="28" r="17" fill="none" stroke="#3A3A3F" strokeWidth="1" />
                <circle cx="28" cy="28" r="11.5" fill="none" stroke="#323236" strokeWidth="1" />
                <circle cx="28" cy="28" r="6" fill="#E4DED3" />
                <circle cx="28" cy="28" r="1.6" fill="#151517" />
                <path d="M8 46 C18 40, 24 48, 34 42 S48 38, 50 40" fill="none" stroke="#4A4A50" strokeWidth="1" />
              </svg>
            </div>
            <div className="meta">
              <p className="title">Low Tide Letters</p>
              <p className="artist">Maren Sol · Night Tapes</p>
            </div>
            <div className="chapter-pill" aria-live="off"><span className="dot"></span><span className="chapter-name">01 Prelude</span></div>
          </div>
      
          <div className="wave-wrap">
            <div className="capsule" aria-hidden="true">
              <div className="row"><span className="ch">01 Prelude</span><span className="ts">00:00.0</span></div>
              <div className="bar"><i></i></div>
            </div>
            <div className="wave" tabIndex="0" role="slider" aria-label="Playback position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <canvas />
            </div>
          </div>
      
          <div className="times">
            <span className="elapsed">0:00</span>
            <span className="mode">0.25×</span>
            <span className="remaining">-4:12</span>
          </div>
      
          <div className="controls">
            <button className="skip prev" type="button" aria-label="Previous chapter">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM19 5.8v12.4a.6.6 0 0 1-.93.5L9.6 12.5a.6.6 0 0 1 0-1l8.47-6.2a.6.6 0 0 1 .93.5z" /></svg>
            </button>
            <button className="play" type="button" aria-label="Play" aria-pressed="false">
              <svg className="ico-play" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.6v12.8a.8.8 0 0 0 1.23.67l10-6.4a.8.8 0 0 0 0-1.34l-10-6.4A.8.8 0 0 0 8 5.6z" /></svg>
              <svg className="ico-pause" viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" /></svg>
            </button>
            <button className="skip next" type="button" aria-label="Next chapter">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM5 5.8v12.4a.6.6 0 0 0 .93.5l8.47-6.2a.6.6 0 0 0 0-1L5.93 5.3A.6.6 0 0 0 5 5.8z" /></svg>
            </button>
          </div>
        </section>
      </main>
      
      <div className="stage-hint" aria-hidden="true">Hover or drag to seek · Press and hold for precision seek · Space to play</div>
      <div className="grain" aria-hidden="true"></div>
    </div>
  );
}
