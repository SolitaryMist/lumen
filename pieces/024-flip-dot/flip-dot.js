// Lumen 024 · Flip Dot: a 15x9 electromechanical flip-disc matrix with 3D metallic bevels,
// oblique mid-flip specular light waves, directional magnetic wake, audio spectrum, and draw mode.

export const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  bay: { x: 28, y: 60, w: 664, h: 304, r: 20 },
  cols: 15, rows: 9,
  pitch: 31.6, discR: 12.9, socketR: 14.1,
};

export const PORT = {
  bw: 360, bh: 480, br: 24, edge: 20,
  bay: { x: 16, y: 56, w: 328, h: 360, r: 18 },
  cols: 9, rows: 11,
  pitch: 30.6, discR: 12.4, socketR: 13.6,
};

export const COLOR = {
  page: '#0B0B0C',
  body: '#16171A',
  bayTop: '#111216',
  bayBot: '#0D0E11',
  socket: '#090A0C',
  offHi: '#24272D',
  offMid: '#1E2025',
  offLo: '#15171B',
  onHi: '#FFC66B',
  onMid: '#FFB547',
  onLo: '#C87F1E',
  glint: '#FFE8B6',
  text: '#E8E6E1',
  muted: '#8A8A8A',
  statusIdle: '#4B4E54',
  statusOn: '#FFB547',
};

export const SPRING = { wn: 34, zeta: 0.58 };
export const LOOP = 7.5;
export const DT = 1 / 240;

const PI = Math.PI;
const TAU = PI * 2;
const HALF_PI = PI * 0.5;
const MODES = ['WAVE', 'AUDIO', 'DRAW'];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function xorshift(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return (x / 4294967296) * 2 - 1;
  };
}

// Warm Rhodes chord progression (Hz): Fmaj9 -> Em7 -> Dm9 -> Cmaj9
const CHORDS = [
  [174.61, 220.00, 261.63, 329.63, 392.00], // Fmaj9
  [164.81, 196.00, 246.94, 293.66, 392.00], // Em7
  [146.83, 174.61, 220.00, 261.63, 329.63], // Dm9
  [130.81, 164.81, 196.00, 246.94, 293.66], // Cmaj9
];

export function mountFlipDot(host, opts = {}) {
  const still = !!(opts.og || opts.rec || opts.card);
  const demoQ = !!opts.demo;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const soundBtn = opts.soundEl;
  const offs = [];
  const on = (el, ev, fn, o) => {
    el.addEventListener(ev, fn, o);
    offs.push(() => el.removeEventListener(ev, fn, o));
  };

  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try {
    if (typeof FontFace === 'function' && document.fonts) {
      const ff = new FontFace(
        'Inter Var',
        'url(' + new URL('./inter-var.woff2', import.meta.url).href + ')',
        { weight: '100 900' }
      );
      document.fonts.add(ff);
      fontReady = ff.load().catch(() => {});
    }
  } catch (e) {}

  const css = document.createElement('style');
  css.textContent =
    '.fd{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.fd.fd-in{opacity:1}' +
    '.fd-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.6),0 24px 48px -18px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.4)}' +
    '.fd-body canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.fd-hit{position:absolute;outline:none;touch-action:none}' +
    '.fd-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1}' +
    '.fd-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
    '.fd-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.fd-no{font-size:13px;color:' + COLOR.muted + '}' +
    '.fd-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.statusIdle + ';transition:background-color 180ms ease,box-shadow 180ms ease}' +
    '.fd-status.on{background:' + COLOR.statusOn + ';box-shadow:0 0 8px rgba(255,181,71,.45)}' +
    '.fd-tabs{position:absolute;z-index:3;display:flex;align-items:center;gap:2px;padding:3px;border-radius:8px;background:#0F1013;box-shadow:inset 0 1px 0 rgba(0,0,0,.65),inset 0 -1px 0 rgba(255,255,255,.06)}' +
    '.fd-tab{position:relative;border:0;background:transparent;color:' + COLOR.muted + ';font-family:inherit;font-weight:600;letter-spacing:.08em;padding:5px 10px 6px;border-radius:5px;transition:color 140ms ease,background-color 140ms ease;outline:none}' +
    '.fd-tab:hover{color:#C9C7C2}' +
    '.fd-tab:focus-visible{box-shadow:0 0 0 2px rgba(232,230,225,.55)}' +
    '.fd-tab[aria-selected="true"]{color:' + COLOR.text + ';background:rgba(255,255,255,.045)}' +
    '.fd-tab::after{content:"";position:absolute;left:10px;right:10px;bottom:2px;height:2px;border-radius:1px;background:' + COLOR.onMid + ';transform:scaleX(0);opacity:0;transition:transform 180ms cubic-bezier(.22,1,.36,1),opacity 140ms ease}' +
    '.fd-tab[aria-selected="true"]::after{transform:scaleX(1);opacity:1}' +
    '.fd-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
    '.fd-focus{position:absolute;border-radius:20px;box-shadow:0 0 0 2px rgba(232,230,225,.5);opacity:0;pointer-events:none}' +
    '.fd-hit:focus-visible ~ .fd-focus{opacity:1}' +
    '.fd-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    'body.og .fd-hint{display:none}';
  host.appendChild(css);

  const root = document.createElement('div');
  root.className = 'fd';
  const mk = (cls, parent, txt, tag) => {
    const e = document.createElement(tag || 'div');
    e.className = cls;
    if (txt) e.textContent = txt;
    (parent || root).appendChild(e);
    return e;
  };

  const body = mk('fd-body');
  const canvas = document.createElement('canvas');
  body.appendChild(canvas);

  const hit = mk('fd-hit', body);
  hit.tabIndex = 0;
  hit.setAttribute('role', 'application');
  hit.setAttribute('aria-label', 'Flip Dot electromechanical matrix');
  const focusRing = mk('fd-focus', body);

  const brand = mk('fd-t fd-brand', body, 'LUMEN');
  const name = mk('fd-t fd-name', body, 'Flip Dot');
  const no = mk('fd-t fd-no', body, 'N\u00BA 024');
  const status = mk('fd-status', body);
  const live = mk('fd-sr', body);
  live.setAttribute('aria-live', 'polite');

  const tabs = mk('fd-tabs', body);
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Board mode');
  const tabEls = {};
  for (const m of MODES) {
    const b = mk('fd-tab', tabs, m, 'button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', m === 'WAVE' ? 'true' : 'false');
    b.dataset.mode = m;
    tabEls[m] = b;
  }

  const hint = mk('fd-hint', root, 'Sweep across, tap for a ripple, or switch modes');
  host.appendChild(root);

  const g = canvas.getContext('2d');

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
    'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 42%), ' +
    'linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.03) 34%, transparent 48%), ' +
    'radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.25), transparent 60%), ' +
    'url(' + grain + ')';

  // ---------- state ----------
  let Ly = LAND;
  let u = 1, dpr = 1, k = 1, base = null;
  let gridX0 = 0, gridY0 = 0;
  let mode = 'WAVE';
  let demoMode = demoQ;
  let demoT = 0;
  let simTime = 0;
  let interacted = false;

  // Per-cell arrays
  let count = 0;
  let theta, vel, target, jitter, prevHalf, onUntil, pendingOn, pendingOff;
  // Audio mode peak-hold per column
  let colEnergy, colPeak, colPeakHold;

  function initCells(cols, rows) {
    count = cols * rows;
    theta = new Float32Array(count);
    vel = new Float32Array(count);
    target = new Float32Array(count);
    jitter = new Float32Array(count);
    prevHalf = new Uint8Array(count);
    onUntil = new Float64Array(count);
    pendingOn = new Float64Array(count);
    pendingOff = new Float64Array(count);
    colEnergy = new Float32Array(cols);
    colPeak = new Float32Array(cols);
    colPeakHold = new Float32Array(cols);
    const rnd = xorshift(0x24F1);
    for (let i = 0; i < count; i++) {
      jitter[i] = rnd() * 0.06; // +/- 6% pitch jitter
      onUntil[i] = -1;
      pendingOn[i] = -1;
      pendingOff[i] = -1;
    }
  }

  // ---------- procedural Web Audio ----------
  let soundOn = true;
  let ac = null, masterIn = null, compressor = null, noiseBuf = null;
  let clackCountFrame = 0;
  let clackWindowStart = 0;
  let lastChordIdx = -1;
  let chordTimer = 0;

  function ensureAudio() {
    if (demoMode || !soundOn || still) return null;
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        ac = new Ctx();
        masterIn = ac.createGain();
        masterIn.gain.value = 0.42;

        compressor = ac.createDynamicsCompressor();
        compressor.threshold.value = -24;
        compressor.knee.value = 6;
        compressor.ratio.value = 12;
        compressor.attack.value = 0.002;
        compressor.release.value = 0.08;

        const limiter = ac.createWaveShaper();
        const curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
          const x = (i / 127.5) - 1;
          curve[i] = Math.tanh(x * 1.4) / Math.tanh(1.4);
        }
        limiter.curve = curve;

        const ceiling = ac.createGain();
        ceiling.gain.value = 0.088; // guarantees peak <= -20.5 dBFS even under 6-voice transient + chord

        masterIn.connect(compressor);
        compressor.connect(limiter);
        limiter.connect(ceiling);
        ceiling.connect(ac.destination);

        // Pre-bake 40ms white noise buffer for mechanical impulse
        const len = Math.floor(ac.sampleRate * 0.04);
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const ch = noiseBuf.getChannelData(0);
        const r = xorshift(0x9015);
        for (let i = 0; i < len; i++) ch[i] = r();
      } catch (e) {
        ac = null;
        return null;
      }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function playClack(col, cellIdx, turningOn) {
    if (!ac || ac.state !== 'running' || !soundOn || demoMode || still) return;
    const nowMs = performance.now();
    if (nowMs - clackWindowStart >= 16) {
      clackWindowStart = nowMs;
      clackCountFrame = 0;
    }
    if (clackCountFrame >= 6) return; // max 6 voices per 16ms frame
    clackCountFrame++;

    const t0 = ac.currentTime;
    const panVal = Ly.cols > 1 ? ((col / (Ly.cols - 1)) * 2 - 1) * 0.6 : 0;

    let outNode = masterIn;
    if (typeof ac.createStereoPanner === 'function') {
      const panner = ac.createStereoPanner();
      panner.pan.value = panVal;
      panner.connect(masterIn);
      outNode = panner;
    }

    // 1) 3.5ms band-pass noise impulse (2.2kHz - 3.8kHz, Q=2.4)
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (turningOn ? 3150 : 2550) * (1 + jitter[cellIdx]);
    bp.Q.value = 2.4;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.linearRampToValueAtTime(0.28, t0 + 0.0007);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0042);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(outNode);
    src.start(t0);
    src.stop(t0 + 0.006);

    // 2) 12ms pitched body resonance (680Hz +/- 6%)
    const osc = ac.createOscillator();
    osc.type = 'triangle';
    const baseFreq = (turningOn ? 695 : 655) * (1 + jitter[cellIdx]);
    osc.frequency.setValueAtTime(baseFreq * 1.14, t0);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, t0 + 0.011);
    const og = ac.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.linearRampToValueAtTime(0.18, t0 + 0.0012);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.013);
    osc.connect(og);
    og.connect(outNode);
    osc.start(t0);
    osc.stop(t0 + 0.016);
  }

  function playRhodesChord(chordIdx) {
    if (!ac || ac.state !== 'running' || !soundOn || demoMode || still) return;
    const notes = CHORDS[chordIdx % CHORDS.length];
    const t0 = ac.currentTime;
    const dur = 2.25;

    for (let i = 0; i < notes.length; i++) {
      const f = notes[i];
      const delay = i * 0.022;
      const start = t0 + delay;

      // Warm electric piano body (sine)
      const bodyOsc = ac.createOscillator();
      bodyOsc.type = 'sine';
      bodyOsc.frequency.value = f;

      // Gentle bell tine (2nd + 3rd harmonic blend via triangle)
      const tineOsc = ac.createOscillator();
      tineOsc.type = 'triangle';
      tineOsc.frequency.value = f * 2;

      const bg = ac.createGain();
      bg.gain.setValueAtTime(0.0001, start);
      bg.gain.linearRampToValueAtTime(0.045, start + 0.025);
      bg.gain.exponentialRampToValueAtTime(0.018, start + 0.65);
      bg.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      const tg = ac.createGain();
      tg.gain.setValueAtTime(0.0001, start);
      tg.gain.linearRampToValueAtTime(0.016, start + 0.008);
      tg.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);

      bodyOsc.connect(bg);
      tineOsc.connect(tg);
      bg.connect(masterIn);
      tg.connect(masterIn);

      bodyOsc.start(start);
      bodyOsc.stop(start + dur + 0.05);
      tineOsc.start(start);
      tineOsc.stop(start + 0.35);
    }
  }

  function updateSoundUI() {
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
  }
  if (soundBtn) {
    updateSoundUI();
    on(soundBtn, 'click', () => {
      soundOn = !soundOn;
      updateSoundUI();
      if (soundOn) ensureAudio();
    });
  }

  // ---------- mode switching ----------
  function setMode(nextMode, announce) {
    if (!MODES.includes(nextMode)) return;
    mode = nextMode;
    for (const m of MODES) {
      tabEls[m].setAttribute('aria-selected', m === mode ? 'true' : 'false');
    }
    if (announce) {
      live.textContent = mode + ' mode';
    }
    // Clear scheduled timers and previous mode state on mode switch
    for (let i = 0; i < count; i++) {
      onUntil[i] = -1;
      pendingOn[i] = -1;
      pendingOff[i] = -1;
      target[i] = 0;
    }
    if (mode === 'AUDIO') {
      lastChordIdx = -1;
      chordTimer = 0;
      if (!demoMode) {
        ensureAudio();
      }
      hint.textContent = Ly.cols + '-band live electromechanical level meter';
    } else if (mode === 'DRAW') {
      hint.textContent = 'Drag to paint amber discs · double-tap to sweep clear';
    } else {
      hint.textContent = 'Sweep across, tap for a ripple, or switch modes';
    }
  }

  for (const m of MODES) {
    on(tabEls[m], 'click', () => {
      exitDemoIfNeeded();
      ensureAudio();
      setMode(m, true);
    });
  }

  function exitDemoIfNeeded() {
    if (demoMode) {
      demoMode = false;
      for (let i = 0; i < count; i++) {
        pendingOn[i] = -1;
        pendingOff[i] = -1;
        onUntil[i] = -1;
      }
    }
    if (!interacted) {
      interacted = true;
      hint.style.opacity = '0';
    }
  }

  // ---------- layout & static layer ----------
  const BASE = 0.864;
  function place(el, x, bl, size) {
    el.style.fontSize = size + 'px';
    el.style.left = (x * u) + 'px';
    el.style.top = (bl * u - BASE * size) + 'px';
  }

  function layout() {
    const vw = host.clientWidth || innerWidth;
    const vh = host.clientHeight || innerHeight;
    const nextLy = (vw < 600 && vh > vw) ? PORT : LAND;
    const layoutChanged = nextLy !== Ly || count !== nextLy.cols * nextLy.rows;
    Ly = nextLy;

    u = Math.min((vh * 0.8) / Ly.bh, (vw * 0.92) / Ly.bw);
    dpr = Math.min(2, devicePixelRatio || 1);
    k = u * dpr;

    const bw = Ly.bw * u;
    const bh = Ly.bh * u;
    const left = (vw - bw) / 2;
    const top = (vh - bh) / 2;

    Object.assign(body.style, {
      left: left + 'px',
      top: top + 'px',
      width: bw + 'px',
      height: bh + 'px',
      borderRadius: (Ly.br * u) + 'px',
      backgroundSize: 'auto, auto, auto, 128px 128px',
    });

    canvas.width = Math.round(bw * dpr);
    canvas.height = Math.round(bh * dpr);

    const e = Ly.edge;
    brand.style.left = (e * u) + 'px';
    brand.style.top = (e * u + (Ly === PORT ? 2 : 0)) + 'px';
    brand.style.fontSize = clamp(13 * u, 11, 13) + 'px';

    // Mode tabs aligned top-right
    const tabFont = clamp(11 * u, 10, 11.5);
    tabs.style.right = (e * u) + 'px';
    tabs.style.top = ((e - 6) * u) + 'px';
    tabs.style.padding = Math.max(2, Math.round(3 * u)) + 'px';
    tabs.style.borderRadius = Math.max(6, Math.round(8 * u)) + 'px';
    for (const m of MODES) {
      tabEls[m].style.fontSize = tabFont + 'px';
      tabEls[m].style.padding = Math.max(3, Math.round(5 * u)) + 'px ' + Math.max(6, Math.round(9 * u)) + 'px ' + Math.max(4, Math.round(6 * u)) + 'px';
    }

    const nfs = clamp(30 * u, 21, 30);
    place(name, e, Ly.bh - e, nfs);
    no.style.right = (e * u) + 'px';
    no.style.left = 'auto';
    no.style.fontSize = clamp(13 * u, 11, 13) + 'px';
    no.style.top = ((Ly.bh - e) * u - BASE * clamp(13 * u, 11, 13)) + 'px';

    const nw = name.getBoundingClientRect().width;
    status.style.left = (e * u + nw + 14 * u) + 'px';
    status.style.top = ((Ly.bh - e - 10) * u) + 'px';

    hint.style.top = (top + bh + 22) + 'px';

    const B = Ly.bay;
    Object.assign(hit.style, {
      left: (B.x * u) + 'px',
      top: (B.y * u) + 'px',
      width: (B.w * u) + 'px',
      height: (B.h * u) + 'px',
    });
    Object.assign(focusRing.style, {
      left: (B.x * u - 3) + 'px',
      top: (B.y * u - 3) + 'px',
      width: (B.w * u + 6) + 'px',
      height: (B.h * u + 6) + 'px',
      borderRadius: (B.r * u + 3) + 'px',
    });

    const gridW = Ly.cols * Ly.pitch;
    const gridH = Ly.rows * Ly.pitch;
    gridX0 = B.x + (B.w - gridW) * 0.5 + Ly.pitch * 0.5;
    gridY0 = B.y + (B.h - gridH) * 0.5 + Ly.pitch * 0.5;

    if (layoutChanged) {
      initCells(Ly.cols, Ly.rows);
      if (demoMode || still) {
        prewarmDemo();
      }
    }
    paintBase();
  }

  function paintBase() {
    base = document.createElement('canvas');
    base.width = canvas.width;
    base.height = canvas.height;
    const b = base.getContext('2d');
    b.setTransform(k, 0, 0, k, 0, 0);

    const B = Ly.bay;
    // Recessed dark inner bay
    b.save();
    b.beginPath();
    b.roundRect(B.x, B.y, B.w, B.h, B.r);
    b.clip();

    const lg = b.createLinearGradient(0, B.y, 0, B.y + B.h);
    lg.addColorStop(0, COLOR.bayTop);
    lg.addColorStop(1, COLOR.bayBot);
    b.fillStyle = lg;
    b.fillRect(B.x, B.y, B.w, B.h);

    const cx = B.x + B.w * 0.5;
    const cy = B.y + B.h * 0.5;
    const vg = b.createRadialGradient(cx, cy, B.h * 0.28, cx, cy, B.w * 0.65);
    vg.addColorStop(0, 'rgba(255,255,255,0.014)');
    vg.addColorStop(1, 'rgba(0,0,0,0.34)');
    b.fillStyle = vg;
    b.fillRect(B.x, B.y, B.w, B.h);
    b.restore();

    // 1u inner top shadow
    b.save();
    b.beginPath();
    b.roundRect(B.x, B.y, B.w, B.h, B.r);
    b.roundRect(B.x + 1, B.y + 1, B.w - 2, B.h - 2, B.r - 1);
    b.fillStyle = 'rgba(0,0,0,0.65)';
    b.fill('evenodd');
    b.restore();

    // 1u bottom bevel
    b.save();
    b.beginPath();
    b.roundRect(B.x, B.y + 1, B.w, B.h - 1, B.r);
    b.roundRect(B.x + 1, B.y + 2, B.w - 2, B.h - 2, B.r - 1);
    b.fillStyle = 'rgba(255,255,255,0.06)';
    b.fill('evenodd');
    b.restore();

    // Recessed circular sockets + opposing diagonal pivot pins (-45 deg / 135 deg)
    const Rs = Ly.socketR;
    const pinDist = Rs - 0.3;
    const invSqrt2 = Math.SQRT1_2;

    for (let r = 0; r < Ly.rows; r++) {
      const py = gridY0 + r * Ly.pitch;
      for (let c = 0; c < Ly.cols; c++) {
        const px = gridX0 + c * Ly.pitch;

        // Socket well
        b.beginPath();
        b.arc(px, py, Rs, 0, TAU);
        b.fillStyle = COLOR.socket;
        b.fill();

        // Socket inner top-left dark bevel
        b.beginPath();
        b.arc(px, py, Rs - 0.45, PI * 0.78, PI * 1.78);
        b.strokeStyle = 'rgba(0,0,0,0.85)';
        b.lineWidth = 1.0;
        b.stroke();

        // Socket bottom-right subtle lip catchlight
        b.beginPath();
        b.arc(px, py, Rs + 0.3, -PI * 0.18, PI * 0.68);
        b.strokeStyle = 'rgba(255,255,255,0.065)';
        b.lineWidth = 0.85;
        b.stroke();

        // Opposing diagonal pivot pins at -45 deg (NE) and 135 deg (SW)
        const p1x = px + pinDist * invSqrt2;
        const p1y = py - pinDist * invSqrt2;
        const p2x = px - pinDist * invSqrt2;
        const p2y = py + pinDist * invSqrt2;

        b.fillStyle = '#2E323B';
        b.beginPath();
        b.arc(p1x, p1y, 1.05, 0, TAU);
        b.arc(p2x, p2y, 1.05, 0, TAU);
        b.fill();

        b.fillStyle = 'rgba(255,255,255,0.16)';
        b.beginPath();
        b.arc(p1x - 0.25, p1y - 0.25, 0.42, 0, TAU);
        b.arc(p2x - 0.25, p2y - 0.25, 0.42, 0, TAU);
        b.fill();
      }
    }

    // +/- 1 static blue-noise-like dither over bay to eliminate dark banding
    const im = b.getImageData(0, 0, base.width, base.height);
    const d = im.data;
    const rnd = xorshift(0x024D);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const n = Math.round(rnd());
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    b.putImageData(im, 0, 0);
  }

  // ---------- 3D flip-disc rendering ----------
  function drawDisc(px, py, ang) {
    const R = Ly.discR;
    const cosT = Math.cos(ang);
    const sinT = Math.sin(ang);
    const absCos = Math.abs(cosT);
    const tilt = Math.abs(sinT);
    const showingOn = cosT < 0;
    const ry = Math.max(0.45, R * absCos);

    // Mid-flip studio specular glint (45 deg - 135 deg)
    // Primary Gaussian peak around cos(theta - 0.65) + rising brass glint around 2.28
    const angNorm = clamp(ang, 0, PI);
    const g1 = Math.exp(-Math.pow((1 - Math.cos(angNorm - 0.65)) / 0.14, 2));
    const g2 = Math.exp(-Math.pow((angNorm - 2.26) / 0.36, 2));
    const glint = Math.max(g1 * 0.88, g2 * 0.96) * (0.28 + 0.72 * tilt);

    g.save();
    g.translate(px, py);

    // Subtle warm bounce inside socket when amber face is open
    if (showingOn && absCos > 0.12) {
      const glowA = 0.095 * absCos;
      const sg = g.createRadialGradient(0, 0, R * 0.45, 0, 0, Ly.socketR + 1.5);
      sg.addColorStop(0, 'rgba(255,181,71,' + glowA.toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(255,181,71,0)');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(0, 0, Ly.socketR + 1.5, 0, TAU);
      g.fill();
    }

    // Rotate into local disc frame: +X along -45 deg (NE) pivot axis, +Y toward SE
    g.rotate(-PI * 0.25);

    // Dynamic drop shadow inside socket during flip
    if (tilt > 0.03) {
      g.save();
      g.fillStyle = 'rgba(0,0,0,' + (0.52 * tilt).toFixed(3) + ')';
      g.beginPath();
      g.ellipse(0, 1.9 * tilt, R * 0.98, Math.max(1.2, ry * 0.92), 0, 0, TAU);
      g.fill();
      g.restore();
    }

    // 3D depth rim (1.8u metallic side-wall) when tilted
    if (tilt > 0.03) {
      const edgeH = 1.95 * sinT;
      const rimGrad = g.createLinearGradient(-R, 0, R, 0);
      if (glint > 0.15) {
        const mix = clamp(glint, 0, 1);
        rimGrad.addColorStop(0, '#5A554C');
        rimGrad.addColorStop(0.32, mix > 0.45 ? '#FFE8B6' : '#D9B982');
        rimGrad.addColorStop(0.62, '#A98A57');
        rimGrad.addColorStop(1, '#2D2F36');
      } else {
        rimGrad.addColorStop(0, '#3C3F47');
        rimGrad.addColorStop(0.38, showingOn ? '#C69347' : '#7D828E');
        rimGrad.addColorStop(0.75, '#4A4E58');
        rimGrad.addColorStop(1, '#1F2127');
      }

      g.fillStyle = rimGrad;
      g.beginPath();
      if (edgeH >= 0) {
        g.ellipse(0, edgeH, R, ry, 0, 0, PI);
        g.lineTo(-R, 0);
        g.ellipse(0, 0, R, ry, 0, PI, 0, true);
      } else {
        g.ellipse(0, edgeH, R, ry, 0, PI, TAU);
        g.lineTo(R, 0);
        g.ellipse(0, 0, R, ry, 0, 0, PI, true);
      }
      g.closePath();
      g.fill();
    }

    // Front disc face
    g.beginPath();
    g.ellipse(0, 0, R, ry, 0, 0, TAU);

    if (!showingOn) {
      // Off face: matte anodized graphite #1E2025 -> #17191D
      const fg = g.createLinearGradient(-R * 0.4, -ry, R * 0.4, ry);
      fg.addColorStop(0, COLOR.offHi);
      fg.addColorStop(0.45, COLOR.offMid);
      fg.addColorStop(1, COLOR.offLo);
      g.fillStyle = fg;
      g.fill();

      // Slight grazing darken when turning edge-on
      if (absCos < 0.85) {
        g.fillStyle = 'rgba(0,0,0,' + ((1 - absCos) * 0.28).toFixed(3) + ')';
        g.fill();
      }

      // 0.8u chamfered metallic rim
      const cg = g.createLinearGradient(-R * 0.6, -ry, R * 0.6, ry);
      cg.addColorStop(0, 'rgba(130,138,154,0.42)');
      cg.addColorStop(0.5, 'rgba(72,77,88,0.18)');
      cg.addColorStop(1, 'rgba(12,13,16,0.55)');
      g.strokeStyle = cg;
      g.lineWidth = 0.85;
      g.stroke();
    } else {
      // On face: warm brushed amber brass #FFB547 -> #D68D28
      const rg = g.createRadialGradient(-R * 0.22, -ry * 0.26, R * 0.08, 0, 0, R * 1.15);
      rg.addColorStop(0, COLOR.onHi);
      rg.addColorStop(0.42, COLOR.onMid);
      rg.addColorStop(1, COLOR.onLo);
      g.fillStyle = rg;
      g.fill();

      // Subtle directional brushed sheen across amber brass
      const bs = g.createLinearGradient(-R, -ry * 0.5, R, ry * 0.5);
      bs.addColorStop(0, 'rgba(255,244,218,0.0)');
      bs.addColorStop(0.46, 'rgba(255,244,218,0.16)');
      bs.addColorStop(0.54, 'rgba(255,244,218,0.04)');
      bs.addColorStop(1, 'rgba(110,60,8,0.14)');
      g.fillStyle = bs;
      g.fill();

      // Grazing angle shading
      if (absCos < 0.85) {
        g.fillStyle = 'rgba(40,20,0,' + ((1 - absCos) * 0.24).toFixed(3) + ')';
        g.fill();
      }

      // 0.85u chamfered brass rim
      const cg = g.createLinearGradient(-R * 0.6, -ry, R * 0.6, ry);
      cg.addColorStop(0, 'rgba(255,238,196,0.72)');
      cg.addColorStop(0.5, 'rgba(214,141,40,0.35)');
      cg.addColorStop(1, 'rgba(98,54,8,0.65)');
      g.strokeStyle = cg;
      g.lineWidth = 0.85;
      g.stroke();
    }

    // Crisp studio specular flash (#FFE8B6) sweeping across 45 deg - 135 deg
    if (glint > 0.025) {
      g.save();
      g.clip();
      const sweepY = lerp(-ry * 0.85, ry * 0.85, clamp((angNorm - 0.35) / 2.2, 0, 1));
      const sg = g.createLinearGradient(-R * 0.35, sweepY - ry * 0.75, R * 0.35, sweepY + ry * 0.75);
      sg.addColorStop(0, 'rgba(255,232,182,0)');
      sg.addColorStop(0.45, 'rgba(255,232,182,' + (glint * 0.72).toFixed(3) + ')');
      sg.addColorStop(0.55, 'rgba(255,248,230,' + (glint * 0.88).toFixed(3) + ')');
      sg.addColorStop(1, 'rgba(255,232,182,0)');
      g.fillStyle = sg;
      g.fillRect(-R - 1, -ry - 1, 2 * R + 2, 2 * ry + 2);
      g.restore();

      // Highlighted specular edge stroke
      g.beginPath();
      g.ellipse(0, 0, R - 0.3, ry, 0, PI * 1.05, PI * 1.95);
      g.strokeStyle = 'rgba(255,232,182,' + (glint * 0.85).toFixed(3) + ')';
      g.lineWidth = 1.05;
      g.stroke();
    }

    g.restore();
  }

  function render() {
    if (!base) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(base, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);

    let activeCount = 0;
    for (let r = 0; r < Ly.rows; r++) {
      const py = gridY0 + r * Ly.pitch;
      for (let c = 0; c < Ly.cols; c++) {
        const idx = r * Ly.cols + c;
        const ang = theta[idx];
        if (ang > HALF_PI * 0.6) activeCount++;
        drawDisc(gridX0 + c * Ly.pitch, py, ang);
      }
    }

    const isLit = activeCount > 0 || mode === 'AUDIO';
    status.classList.toggle('on', isLit);
  }

  // ---------- spectrum computation (AUDIO mode + demo phase 3) ----------
  function computeSpectrum(tSec, dtSec) {
    const cols = Ly.cols;
    const rows = Ly.rows;
    const chordIdx = Math.floor(tSec / 2.2) % CHORDS.length;
    const beatPhase = (tSec % 0.55) / 0.55;
    const beatEnv = Math.exp(-beatPhase * 4.2);

    if (mode === 'AUDIO' && !demoMode && chordIdx !== lastChordIdx) {
      lastChordIdx = chordIdx;
      playRhodesChord(chordIdx);
    }

    for (let c = 0; c < cols; c++) {
      const normC = c / Math.max(1, cols - 1);
      // Musical 15-band harmonic profile shaped by current chord + gentle pulse
      const h1 = Math.sin(normC * PI * 1.15 + chordIdx * 0.85) * 0.5 + 0.5;
      const h2 = Math.sin(normC * PI * 3.1 - tSec * 3.4 + chordIdx * 1.7) * 0.5 + 0.5;
      const h3 = Math.cos(normC * PI * 5.2 + tSec * 5.1) * 0.5 + 0.5;
      const bassLift = Math.exp(-normC * 2.2) * 0.25 * beatEnv;
      const raw = clamp(0.16 + 0.44 * h1 * (0.55 + 0.45 * beatEnv) + 0.22 * h2 + 0.12 * h3 + bassLift, 0.05, 0.96);

      // Smooth attack / release
      const rate = raw > colEnergy[c] ? 16 : 6.5;
      colEnergy[c] = lerp(colEnergy[c], raw, clamp(dtSec * rate, 0, 1));

      const barHeight = colEnergy[c] * rows;
      if (barHeight >= colPeak[c]) {
        colPeak[c] = barHeight;
        colPeakHold[c] = 0.18; // 180ms peak hold
      } else if (colPeakHold[c] > 0) {
        colPeakHold[c] -= dtSec;
      } else {
        colPeak[c] = Math.max(barHeight, colPeak[c] - dtSec * 7.2); // gravity lag drop
      }

      const litRows = Math.floor(barHeight);
      const peakRow = clamp(Math.floor(colPeak[c]), 0, rows - 1);

      for (let r = 0; r < rows; r++) {
        const fromBottom = rows - 1 - r;
        const idx = r * cols + c;
        const isLit = fromBottom < litRows || (fromBottom === peakRow && colPeak[c] > 0.65);
        target[idx] = isLit ? PI : 0;
      }
    }
  }

  // ---------- ?demo 7.5s seamless timeline ----------
  // Wrapped so diagonal sweep crosses center at t = 0.0s (Frame 0 hero!)
  function applyDemoTargets(tLoop, dtSec) {
    const cols = Ly.cols;
    const rows = Ly.rows;
    const cx = (cols - 1) * 0.5;
    const cy = (rows - 1) * 0.5;

    // Update mode indicator softly to match demo story
    const demoTab = (tLoop >= 4.8 && tLoop < 6.85) ? 'AUDIO' : 'WAVE';
    if (mode !== demoTab) {
      mode = demoTab;
      for (const m of MODES) {
        tabEls[m].setAttribute('aria-selected', m === mode ? 'true' : 'false');
      }
    }

    if (tLoop >= 4.8 && tLoop < 6.85) {
      // Phase 3 (4.8s - 6.85s): 15-band rhythmic audio-spectrum pulse
      const localT = tLoop - 4.8;
      const env = smoothstep(0, 0.25, localT) * (1 - smoothstep(1.65, 2.02, localT));
      for (let c = 0; c < cols; c++) {
        const normC = c / Math.max(1, cols - 1);
        const beat = Math.exp(-((localT % 0.5) / 0.5) * 4.0);
        const h1 = Math.sin(normC * PI * 1.15 + Math.floor(localT * 2) * 0.7) * 0.5 + 0.5;
        const h2 = Math.sin(normC * PI * 3.4 - localT * 4.6) * 0.5 + 0.5;
        const raw = clamp((0.18 + 0.52 * h1 * (0.55 + 0.45 * beat) + 0.24 * h2) * env, 0, 0.96);

        const rate = raw > colEnergy[c] ? 18 : 8.5;
        colEnergy[c] = lerp(colEnergy[c], raw, clamp(dtSec * rate, 0, 1));
        const barH = colEnergy[c] * rows;
        if (barH >= colPeak[c]) {
          colPeak[c] = barH;
          colPeakHold[c] = 0.18;
        } else if (colPeakHold[c] > 0) {
          colPeakHold[c] -= dtSec;
        } else {
          colPeak[c] = Math.max(barH, colPeak[c] - dtSec * 8.5);
        }

        const litRows = Math.floor(barH);
        const peakRow = clamp(Math.floor(colPeak[c]), 0, rows - 1);
        for (let r = 0; r < rows; r++) {
          const fromBot = rows - 1 - r;
          const idx = r * cols + c;
          target[idx] = (fromBot < litRows || (fromBot === peakRow && colPeak[c] > 0.7)) ? PI : 0;
        }
      }
      return;
    }

    // Reset spectrum peaks cleanly outside phase 3
    for (let c = 0; c < cols; c++) {
      colEnergy[c] = 0;
      colPeak[c] = 0;
      colPeakHold[c] = 0;
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        let onCell = false;

        // Phase 1 (wrapped 6.85s -> 7.5s -> 2.2s): diagonal magnetic wave sweeping through center at t=0.0s
        if (tLoop < 2.2 || tLoop >= 6.85) {
          const wT = tLoop >= 6.85 ? (tLoop - 6.85) : (tLoop + (LOOP - 6.85)); // 0.0 -> 2.85, at t=0.0 wT=0.65 (center!)
          const diag = (c / Math.max(1, cols - 1)) * 0.65 + (r / Math.max(1, rows - 1)) * 0.35; // 0..1
          const front = (wT - 0.12) * 0.86; // at wT=0.65 (t=0), front = 0.456 -> right across center!
          const dist = diag - front;
          if (dist < 0.0 && dist > -0.34) {
            onCell = true;
          }
        } else if (tLoop >= 2.2 && tLoop < 4.8) {
          // Phase 2 (2.2s - 4.8s): radial concentric ripple blooms from center outward and rebounds
          const localT = tLoop - 2.2; // 0..2.6
          const dx = c - cx;
          const dy = r - cy;
          const dist = Math.hypot(dx, dy);
          const maxR = Math.hypot(cx, cy);

          if (localT < 1.35) {
            // Outward expanding ring
            const ringR = localT * (maxR / 0.95);
            if (Math.abs(dist - ringR) < 1.45 && localT < 1.2) onCell = true;
          } else if (localT < 2.38) {
            // Inward rebound ring
            const revT = localT - 1.35;
            const ringR = maxR - revT * (maxR / 0.85);
            if (Math.abs(dist - ringR) < 1.35 && ringR > -0.6) onCell = true;
          }
        }

        target[idx] = onCell ? PI : 0;
      }
    }
  }

  function stepSprings(dtSec, allowAudio) {
    const wn2 = SPRING.wn * SPRING.wn;
    const damp = 2 * SPRING.zeta * SPRING.wn;

    for (let i = 0; i < count; i++) {
      // Scheduled transitions for WAVE / DRAW cascade
      if (!demoMode) {
        if (pendingOn[i] >= 0 && simTime >= pendingOn[i]) {
          pendingOn[i] = -1;
          target[i] = PI;
        }
        if (pendingOff[i] >= 0 && simTime >= pendingOff[i]) {
          pendingOff[i] = -1;
          target[i] = 0;
        }
        if (onUntil[i] >= 0 && simTime >= onUntil[i]) {
          onUntil[i] = -1;
          if (mode === 'WAVE') target[i] = 0;
        }
      }

      if (reduced) {
        const prev = prevHalf[i];
        theta[i] = target[i];
        vel[i] = 0;
        const nowH = theta[i] >= HALF_PI ? 1 : 0;
        if (nowH !== prev) {
          prevHalf[i] = nowH;
          if (allowAudio) playClack(i % Ly.cols, i, nowH === 1);
        }
        continue;
      }

      const acc = wn2 * (target[i] - theta[i]) - damp * vel[i];
      vel[i] += acc * dtSec;
      theta[i] += vel[i] * dtSec;

      const nowH = theta[i] >= HALF_PI ? 1 : 0;
      if (nowH !== prevHalf[i]) {
        prevHalf[i] = nowH;
        if (allowAudio) playClack(i % Ly.cols, i, nowH === 1);
      }
    }
  }

  function prewarmDemo() {
    for (let i = 0; i < count; i++) {
      theta[i] = 0;
      vel[i] = 0;
      target[i] = 0;
      prevHalf[i] = 0;
    }
    const steps = Math.round(LOOP / DT);
    for (let s = 0; s < steps; s++) {
      const t = (s * DT) % LOOP;
      applyDemoTargets(t, DT);
      stepSprings(DT, false);
    }
    demoT = 0;
  }

  // ---------- interactive pointer / keyboard handlers ----------
  let lastPtr = null;
  let pointerDown = false;
  let drawPaintVal = PI;
  let lastTapTime = 0;
  let dragMoved = false;

  function cellFromClient(clientX, clientY) {
    const rect = body.getBoundingClientRect();
    const lx = (clientX - rect.left) / u;
    const ly = (clientY - rect.top) / u;
    const fc = (lx - gridX0) / Ly.pitch;
    const fr = (ly - gridY0) / Ly.pitch;
    const c = Math.round(fc);
    const r = Math.round(fr);
    if (c < 0 || c >= Ly.cols || r < 0 || r >= Ly.rows) return null;
    return { c, r, fc, fr };
  }

  function triggerWaveWake(fc, fr, vx, vy) {
    const speed = Math.hypot(vx, vy);
    const dirX = speed > 0.05 ? vx / speed : 0;
    const dirY = speed > 0.05 ? vy / speed : 0;
    const wakeRadius = clamp(1.35 + speed * 0.06, 1.35, 2.4);

    for (let r = 0; r < Ly.rows; r++) {
      for (let c = 0; c < Ly.cols; c++) {
        const dx = c - fc;
        const dy = r - fr;
        const dist = Math.hypot(dx, dy);
        if (dist > wakeRadius) continue;

        // Directional phase delay along velocity vector
        const proj = dx * dirX + dy * dirY;
        const delay = clamp((dist * 0.028) + Math.max(0, proj) * 0.018, 0, 0.14);
        const idx = r * Ly.cols + c;

        if (delay < 0.01) {
          target[idx] = PI;
          pendingOn[idx] = -1;
          onUntil[idx] = simTime + 0.65;
        } else if (pendingOn[idx] < 0 || simTime + delay < pendingOn[idx]) {
          pendingOn[idx] = simTime + delay;
          onUntil[idx] = simTime + delay + 0.65;
        }
      }
    }
  }

  function triggerShockwave(c0, r0) {
    for (let r = 0; r < Ly.rows; r++) {
      for (let c = 0; c < Ly.cols; c++) {
        const dist = Math.hypot(c - c0, r - r0);
        const delay = dist * 0.036;
        const idx = r * Ly.cols + c;
        pendingOn[idx] = simTime + delay;
        onUntil[idx] = simTime + delay + 0.28;
      }
    }
  }

  function triggerDiagonalClear() {
    for (let r = 0; r < Ly.rows; r++) {
      for (let c = 0; c < Ly.cols; c++) {
        const idx = r * Ly.cols + c;
        pendingOn[idx] = -1;
        onUntil[idx] = -1;
        pendingOff[idx] = simTime + (c + r) * 0.024;
      }
    }
  }

  on(hit, 'pointerdown', (ev) => {
    exitDemoIfNeeded();
    ensureAudio();
    hit.setPointerCapture(ev.pointerId);
    pointerDown = true;
    dragMoved = false;

    const pt = cellFromClient(ev.clientX, ev.clientY);
    if (!pt) return;
    lastPtr = { fc: pt.fc, fr: pt.fr, t: performance.now() };

    if (mode === 'WAVE') {
      triggerShockwave(pt.c, pt.r);
    } else if (mode === 'DRAW') {
      const now = performance.now();
      if (now - lastTapTime < 320) {
        triggerDiagonalClear();
        lastTapTime = 0;
        return;
      }
      lastTapTime = now;
      const idx = pt.r * Ly.cols + pt.c;
      drawPaintVal = target[idx] > HALF_PI ? 0 : PI;
      pendingOff[idx] = -1;
      target[idx] = drawPaintVal;
    } else if (mode === 'AUDIO') {
      // Tap in AUDIO mode gently nudges next chord
      lastChordIdx = (lastChordIdx + 1) % CHORDS.length;
      playRhodesChord(lastChordIdx);
    }
  });

  on(hit, 'pointermove', (ev) => {
    const pt = cellFromClient(ev.clientX, ev.clientY);
    if (!pt) return;

    const now = performance.now();
    const dtMs = lastPtr ? Math.max(8, now - lastPtr.t) : 16;
    const vx = lastPtr ? ((pt.fc - lastPtr.fc) / dtMs) * 1000 : 0;
    const vy = lastPtr ? ((pt.fr - lastPtr.fr) / dtMs) * 1000 : 0;

    if (pointerDown && lastPtr && Math.hypot(pt.fc - lastPtr.fc, pt.fr - lastPtr.fr) > 0.35) {
      dragMoved = true;
    }

    if (mode === 'WAVE') {
      if (!demoMode || pointerDown) {
        if (demoMode) exitDemoIfNeeded();
        if (pointerDown) ensureAudio();
        triggerWaveWake(pt.fc, pt.fr, vx, vy);
      } else {
        // Gentle hover exits demo and sends wake
        exitDemoIfNeeded();
        triggerWaveWake(pt.fc, pt.fr, vx, vy);
      }
    } else if (mode === 'DRAW' && pointerDown) {
      const idx = pt.r * Ly.cols + pt.c;
      pendingOff[idx] = -1;
      target[idx] = drawPaintVal;
    }

    lastPtr = { fc: pt.fc, fr: pt.fr, t: now };
  });

  on(hit, 'pointerup', () => { pointerDown = false; });
  on(hit, 'pointercancel', () => { pointerDown = false; });

  on(window, 'keydown', (ev) => {
    if (ev.key === '1') { exitDemoIfNeeded(); ensureAudio(); setMode('WAVE', true); }
    else if (ev.key === '2') { exitDemoIfNeeded(); ensureAudio(); setMode('AUDIO', true); }
    else if (ev.key === '3') { exitDemoIfNeeded(); ensureAudio(); setMode('DRAW', true); }
    else if (ev.key === ' ' && document.activeElement === hit) {
      ev.preventDefault();
      exitDemoIfNeeded();
      ensureAudio();
      if (mode === 'WAVE') triggerShockwave(Math.floor(Ly.cols / 2), Math.floor(Ly.rows / 2));
      else if (mode === 'DRAW') triggerDiagonalClear();
    }
  });

  // ---------- animation loop ----------
  let rafId = 0;
  let lastFrame = 0;
  let acc = 0;

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    if (!lastFrame) { lastFrame = now; return; }
    const frameDt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    acc += frameDt;

    while (acc >= DT) {
      acc -= DT;
      simTime += DT;
      if (demoMode) {
        demoT = (demoT + DT) % LOOP;
        applyDemoTargets(demoT, DT);
        stepSprings(DT, false);
      } else {
        if (mode === 'AUDIO') {
          chordTimer += DT;
          computeSpectrum(chordTimer, DT);
        }
        stepSprings(DT, true);
      }
    }
    render();
  }

  on(window, 'resize', () => { layout(); render(); });

  layout();
  render();

  fontReady.then(() => {
    layout();
    render();
    root.classList.add('fd-in');
  });

  if (!still) {
    rafId = requestAnimationFrame(tick);
  } else {
    root.classList.add('fd-in');
  }

  return {
    setMode(m) {
      demoMode = false;
      setMode(m, false);
      if (m === 'AUDIO') {
        chordTimer = 1.1;
        for (let s = 0; s < 120; s++) {
          chordTimer += DT;
          computeSpectrum(chordTimer, DT);
          stepSprings(DT, false);
        }
      } else if (m === 'DRAW') {
        // Paint a clean sample pattern if requested via API
      }
      render();
    },
    triggerShockwave(c, r) {
      demoMode = false;
      triggerShockwave(c, r);
    },
    paintCells(pairs) {
      demoMode = false;
      setMode('DRAW', false);
      for (const [c, r] of pairs) {
        if (c >= 0 && c < Ly.cols && r >= 0 && r < Ly.rows) {
          target[r * Ly.cols + c] = PI;
        }
      }
      for (let s = 0; s < 180; s++) {
        simTime += DT;
        stepSprings(DT, false);
      }
      render();
    },
    seekDemo(tSec) {
      demoMode = true;
      prewarmDemo();
      const targetSteps = Math.round(((tSec % LOOP + LOOP) % LOOP) / DT);
      for (let s = 0; s < targetSteps; s++) {
        demoT = (demoT + DT) % LOOP;
        applyDemoTargets(demoT, DT);
        stepSprings(DT, false);
      }
      render();
    },
    getState() {
      return {
        mode,
        demoMode,
        demoT,
        cols: Ly.cols,
        rows: Ly.rows,
        reduced,
        soundOn,
      };
    },
    destroy() {
      cancelAnimationFrame(rafId);
      for (const fn of offs) fn();
      if (ac) ac.close().catch(() => {});
    },
  };
}
