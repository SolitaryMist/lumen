// Lumen 026 — Tray: Progressive Dynamic Bottom Tray
// Interruptible rAF spring physics for height, corner radius, step transitions, and backdrop depth.

const SPRING_HEIGHT = { stiffness: 340, damping: 32, mass: 1 };
const SPRING_OPEN   = { stiffness: 310, damping: 30, mass: 1 };
const SPRING_DRAG   = { stiffness: 420, damping: 34, mass: 1 };
const SPRING_GLOW   = { stiffness: 150, damping: 18, mass: 1 };

const STEP_RADIUS = [28, 30, 28, 26];
const REC_DURATION = 7.5;

const ACTIONS = {
  export: {
    id: 'export',
    title: 'Export Audio Stems',
    shortTitle: 'Export Stems',
    subtitle: 'Lossless WAV or FLAC bundle',
    cta: 'Export Now',
    doneTitle: 'Master Exported',
    formats: ['WAV 24-bit', 'FLAC', 'ALAC'],
    rates: ['48 kHz', '96 kHz'],
    rateLabel: 'Sample Rate',
    toggleTitle: 'True-Peak Limiter',
    toggleSub: 'Ceiling at -1.0 dBTP',
    detail: (fmt, rate) => `nocturne-${fmt.toLowerCase().split(' ')[0]}-${rate.replace(' ', '')}.zip · 68.4 MB`
  },
  link: {
    id: 'link',
    title: 'Create Listening Link',
    shortTitle: 'Listening Link',
    subtitle: 'Private stream with expiry',
    cta: 'Create Link',
    doneTitle: 'Link Ready',
    formats: ['24 Hours', '7 Days', 'No Expiry'],
    rates: ['Lossless', '320 kbps'],
    rateLabel: 'Stream Quality',
    toggleTitle: 'Allow Stem Download',
    toggleSub: 'Recipients can save files',
    detail: (fmt, rate) => `studio.link/nct-04 · ${fmt} · ${rate}`
  },
  pass: {
    id: 'pass',
    title: 'Issue Studio Pass',
    shortTitle: 'Studio Pass',
    subtitle: 'Signed lossless transfer key',
    cta: 'Issue Pass',
    doneTitle: 'Studio Pass Issued',
    formats: ['Single Use', 'Team Key', 'Archive'],
    rates: ['Standard', 'Verified'],
    rateLabel: 'Trust Level',
    toggleTitle: 'Require Passkey',
    toggleSub: 'Biometric check on claim',
    detail: (fmt, rate) => `key #884-A2 · ${fmt} · ${rate}`
  }
};

const WAVE_HEIGHTS = [
  18, 28, 44, 62, 52, 74, 88, 66, 48, 72, 95, 82, 58, 42, 64, 86,
  92, 76, 54, 68, 84, 70, 46, 56, 78, 90, 62, 44, 36, 58, 74, 60,
  40, 32, 48, 38, 24, 20
];

function createSpring(value) {
  return { value, target: value, velocity: 0 };
}

function stepSpring(s, cfg, dt) {
  const force = -cfg.stiffness * (s.value - s.target);
  const damp = -cfg.damping * s.velocity;
  const accel = (force + damp) / cfg.mass;
  s.velocity += accel * dt;
  s.value += s.velocity * dt;
  if (Math.abs(s.velocity) < 0.0004 && Math.abs(s.value - s.target) < 0.0004) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  return true;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Fast cubic-bezier(0.22, 1, 0.36, 1) approximation for crisp step entrances
function easeOutQuintic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3.6);
}

function easeOutQuad(t) {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}

function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 12;
      comp.ratio.value = 12;
      comp.attack.value = 0.003;
      comp.release.value = 0.08;

      master = ctx.createGain();
      // Peak kept strictly below -20 dBFS
      master.gain.value = 0.072;
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTap(pitch = 420) {
    const c = ensure();
    if (!c || !master) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.44, t + 0.036);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.62, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.048);
  }

  function playSheet(opening) {
    const c = ensure();
    if (!c || !master) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 115 : 165, t);
    osc.frequency.exponentialRampToValueAtTime(opening ? 185 : 92, t + 0.065);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  function playConfirm() {
    const c = ensure();
    if (!c || !master) return;
    const t = c.currentTime;
    const notes = [587.33, 880.0];
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      const start = t + i * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.50 : 0.42, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
      osc.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  function destroy() {
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
      master = null;
    }
  }

  return {
    get enabled() { return enabled; },
    setEnabled(v) { enabled = Boolean(v); },
    playTap,
    playSheet,
    playConfirm,
    destroy
  };
}

export function mountTray(root, opts = {}) {
  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const audio = createAudio();
  const isRec = Boolean(opts.rec);
  const isCard = Boolean(opts.card);
  const isOg = Boolean(opts.og);
  const isFramed = isRec || isCard || isOg;

  let soundHandler = null;
  if (opts.soundEl) {
    const syncSoundBtn = () => {
      opts.soundEl.setAttribute('aria-pressed', String(audio.enabled));
      opts.soundEl.innerHTML = `Sound <b>${audio.enabled ? 'On' : 'Off'}</b>`;
    };
    soundHandler = () => {
      audio.setEnabled(!audio.enabled);
      syncSoundBtn();
      if (audio.enabled) audio.playTap(480);
    };
    opts.soundEl.addEventListener('click', soundHandler);
    syncSoundBtn();
  }

  // State
  let currentStep = 0; // 0: select, 1: configure, 2: confirm, 3: done
  let isOpen = true;
  let actionKey = 'export';
  let formatIdx = 0;
  let rateIdx = 0;
  let toggleOn = true;
  let demoRunning = Boolean(opts.demo) && !isRec && !isCard && !isOg;
  let demoTimer = 0;
  let recAutoRaf = 0;
  let recStartTime = 0;
  let destroyed = false;

  // Build DOM
  root.innerHTML = `
    <div class="stage-shell tray-active" role="region" aria-label="Dynamic Tray">
      <div class="app-screen">
        <div class="status-bar" aria-hidden="true">
          <span>9:41</span>
          <div class="status-icons">
            <svg width="15" height="10" viewBox="0 0 15 10" fill="none">
              <rect x="0.5" y="6" width="2.2" height="3.5" rx="0.8" fill="currentColor" opacity="0.45"/>
              <rect x="4" y="4.2" width="2.2" height="5.3" rx="0.8" fill="currentColor" opacity="0.7"/>
              <rect x="7.5" y="2.2" width="2.2" height="7.3" rx="0.8" fill="currentColor" opacity="0.9"/>
              <rect x="11" y="0.5" width="2.2" height="9" rx="0.8" fill="currentColor"/>
            </svg>
            <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
              <rect x="0.6" y="0.6" width="16.3" height="8.8" rx="2.4" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.1"/>
              <rect x="2.2" y="2.2" width="11.5" height="5.6" rx="1.2" fill="currentColor"/>
              <rect x="18" y="3.2" width="1.5" height="3.6" rx="0.75" fill="currentColor" opacity="0.55"/>
            </svg>
          </div>
        </div>

        <div class="app-header">
          <div class="app-header-left">
            <span class="app-kicker">Studio · Master 04</span>
            <span class="app-title">Nocturne in D</span>
          </div>
          <span class="format-badge">48 kHz · 24b</span>
        </div>

        <div class="master-card">
          <div class="master-top">
            <div class="cover-art" aria-hidden="true"></div>
            <div class="master-meta">
              <div class="track-name">Nocturne in D (Final)</div>
              <div class="track-sub">3 Stems · -14.0 LUFS</div>
            </div>
            <div class="track-dur">03:42</div>
          </div>
          <div class="waveform" aria-hidden="true">
            ${WAVE_HEIGHTS.map((h, i) => {
              const cls = i === 18 ? 'wave-bar head' : i < 18 ? 'wave-bar played' : 'wave-bar';
              return `<span class="${cls}" style="height:${Math.round(h * 0.34)}px"></span>`;
            }).join('')}
          </div>
        </div>

        <div class="section-label">Active Stems</div>
        <div class="stem-list">
          <div class="stem-row">
            <div class="stem-left"><span class="stem-dot warm"></span><span class="stem-name">Rhodes Mk I</span></div>
            <span class="stem-db">-2.4 dB</span>
          </div>
          <div class="stem-row">
            <div class="stem-left"><span class="stem-dot"></span><span class="stem-name">Analog Sub Bass</span></div>
            <span class="stem-db">-4.1 dB</span>
          </div>
          <div class="stem-row">
            <div class="stem-left"><span class="stem-dot"></span><span class="stem-name">Tape Room Ambience</span></div>
            <span class="stem-db">-6.8 dB</span>
          </div>
        </div>

        <div class="app-dock">
          <button class="dock-trigger" type="button" data-open-tray>
            <span class="dock-dot" aria-hidden="true"></span>
            <span>Share or Export</span>
          </button>
        </div>
      </div>

      <div class="scrim active" data-scrim></div>

      <div class="tray-wrap" role="dialog" aria-modal="true" aria-label="Share Master Tray">
        <div class="tray-shell">
          <div class="drag-bar-zone" data-drag-handle aria-hidden="true">
            <div class="drag-pill"></div>
          </div>
          <div class="tray-viewport">
            <div class="step-view" data-step="0"></div>
            <div class="step-view" data-step="1"></div>
            <div class="step-view" data-step="2"></div>
            <div class="step-view" data-step="3"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  const shellEl = root.querySelector('.stage-shell');
  const appScreenEl = root.querySelector('.app-screen');
  const scrimEl = root.querySelector('.scrim');
  const trayWrapEl = root.querySelector('.tray-wrap');
  const trayShellEl = root.querySelector('.tray-shell');
  const openBtn = root.querySelector('[data-open-tray]');
  const viewEls = [0, 1, 2, 3].map(i => root.querySelector(`.step-view[data-step="${i}"]`));

  function updateStageScale() {
    if (!isFramed) {
      shellEl.style.removeProperty('--stage-scale');
      return;
    }
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 1080;
    const targetH = vh * 0.86;
    const targetW = vw * 0.90;
    const scale = Math.min(targetH / 740, targetW / 376);
    shellEl.style.setProperty('--stage-scale', scale.toFixed(4));
  }
  updateStageScale();

  function iconSvg(kind) {
    if (kind === 'export') {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg>`;
    }
    if (kind === 'link') {
      return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l2.5-2.5a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.54-.54l-2.5 2.5a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>`;
    }
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m10.85 12.15 8.15-8.15"/><path d="m17 6 3 3"/><path d="m14.5 8.5 2.5 2.5"/></svg>`;
  }

  const closeIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
  const backIcon = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`;
  const chevIcon = `<svg class="action-chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`;

  function renderStep0() {
    viewEls[0].innerHTML = `
      <div class="step-head">
        <div class="step-head-left">
          <span class="step-title">Share Master</span>
        </div>
        <button class="icon-btn" type="button" data-dismiss aria-label="Close tray">${closeIcon}</button>
      </div>
      <div class="action-list">
        ${Object.values(ACTIONS).map((act, idx) => `
          <button class="action-row" type="button" data-pick="${act.id}" data-primary="${idx === 0}">
            <span class="action-icon" aria-hidden="true">${iconSvg(act.id)}</span>
            <span class="action-copy">
              <div class="action-title">${act.title}</div>
              <div class="action-sub">${act.subtitle}</div>
            </span>
            ${chevIcon}
          </button>
        `).join('')}
      </div>
    `;
  }

  function renderStep1() {
    const act = ACTIONS[actionKey];
    viewEls[1].innerHTML = `
      <div class="step-head">
        <div class="step-head-left">
          <button class="icon-btn" type="button" data-back aria-label="Back">${backIcon}</button>
          <span class="step-title">${act.shortTitle}</span>
        </div>
        <span class="step-pill">2 / 3</span>
        <button class="icon-btn" type="button" data-dismiss aria-label="Close tray">${closeIcon}</button>
      </div>

      <div class="cfg-group">
        <div class="cfg-label"><span>Format</span></div>
        <div class="seg-track" role="radiogroup" aria-label="Format">
          ${act.formats.map((label, i) => `
            <button class="seg-btn ${i === formatIdx ? 'active' : ''}" type="button" data-fmt="${i}" aria-pressed="${i === formatIdx}">${label}</button>
          `).join('')}
        </div>
      </div>

      <div class="cfg-group">
        <div class="cfg-label"><span>${act.rateLabel}</span></div>
        <div class="seg-track cols-2" role="radiogroup" aria-label="${act.rateLabel}">
          ${act.rates.map((label, i) => `
            <button class="seg-btn ${i === rateIdx ? 'active' : ''}" type="button" data-rate="${i}" aria-pressed="${i === rateIdx}">${label}</button>
          `).join('')}
        </div>
      </div>

      <button class="toggle-row" type="button" data-toggle aria-pressed="${toggleOn}">
        <div>
          <div class="toggle-title">${act.toggleTitle}</div>
          <div class="toggle-sub">${act.toggleSub}</div>
        </div>
        <span class="switch-track ${toggleOn ? 'on' : ''}" aria-hidden="true">
          <div class="switch-thumb"></div>
        </span>
      </button>

      <button class="btn-primary" type="button" data-next>Continue</button>
    `;
  }

  function renderStep2() {
    const act = ACTIONS[actionKey];
    const fmt = act.formats[formatIdx] || act.formats[0];
    const rate = act.rates[rateIdx] || act.rates[0];
    viewEls[2].innerHTML = `
      <div class="step-head">
        <div class="step-head-left">
          <button class="icon-btn" type="button" data-back aria-label="Back">${backIcon}</button>
          <span class="step-title">Confirm Transfer</span>
        </div>
        <span class="step-pill">3 / 3</span>
        <button class="icon-btn" type="button" data-dismiss aria-label="Close tray">${closeIcon}</button>
      </div>

      <div class="summary-card">
        <div class="summary-row">
          <span class="summary-k">Action</span>
          <span class="summary-v">${act.shortTitle}</span>
        </div>
        <div class="summary-row">
          <span class="summary-k">Output</span>
          <span class="summary-v">${fmt} · ${rate}</span>
        </div>
        <div class="summary-row">
          <span class="summary-k">${act.toggleTitle}</span>
          <span class="summary-v">
            <span class="status-dot ${toggleOn ? 'amber' : ''}" aria-hidden="true"></span>
            <span>${toggleOn ? 'Enabled' : 'Off'}</span>
          </span>
        </div>
      </div>

      <div class="btn-row">
        <button class="btn-secondary" type="button" data-back>Edit</button>
        <button class="btn-primary" type="button" data-confirm>${act.cta}</button>
      </div>
    `;
  }

  function renderStep3() {
    const act = ACTIONS[actionKey];
    const fmt = act.formats[formatIdx] || act.formats[0];
    const rate = act.rates[rateIdx] || act.rates[0];
    viewEls[3].innerHTML = `
      <div class="done-wrap">
        <div class="done-glow" aria-hidden="true"></div>
        <div class="done-badge" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path class="done-check" d="M5 12.5 9.8 17.2 19 8"/>
          </svg>
        </div>
        <div class="done-title">${act.doneTitle}</div>
        <div class="done-detail">${act.detail(fmt, rate)}</div>
        <div class="done-actions">
          <button class="btn-secondary" type="button" data-restart>Start Over</button>
          <button class="btn-primary" type="button" data-dismiss>Done</button>
        </div>
      </div>
    `;
  }

  function renderAllSteps() {
    renderStep0();
    renderStep1();
    renderStep2();
    renderStep3();
  }
  renderAllSteps();

  // Cached natural content heights (measured only on content/resize, never inside rAF)
  const DRAG_BAR_H = 22;
  const stepHeights = [264, 376, 278, 218];

  function measureHeights() {
    for (let i = 0; i < 4; i++) {
      const h = viewEls[i].scrollHeight;
      if (h > 40) stepHeights[i] = h + DRAG_BAR_H;
    }
  }
  measureHeights();

  // Deterministic step transition state:
  // Old view exits in 160ms (scale -> 0.97 + fade out)
  // New view enters after 40ms delay over 220ms cubic-bezier(0.22, 1, 0.36, 1) from +-12px
  const viewStates = [0, 1, 2, 3].map(i => ({
    active: i === 0,
    elapsed: i === 0 ? 1 : 1,
    dir: 1
  }));

  const heightSpring = createSpring(stepHeights[0]);
  const radiusSpring = createSpring(STEP_RADIUS[0]);
  const openSpring   = createSpring(1);
  const dragSpring   = createSpring(0);
  const glowSpring   = createSpring(0);
  let doneElapsed = 0;
  let manualRecMode = false;

  // Pointer drag state
  let dragging = false;
  let pointerId = null;
  let startY = 0;
  let startX = 0;
  let lastY = 0;
  let lastT = 0;
  let dragVy = 0;
  let dragLocked = false;
  let dragTargetOffset = 0;

  let rafId = 0;
  let lastFrameTime = 0;

  function stopDemo() {
    if (demoRunning) {
      demoRunning = false;
      clearTimeout(demoTimer);
    }
  }

  function wake() {
    if (destroyed || manualRecMode) return;
    if (!rafId) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function setActiveStepState(nextStep, prevStep, dir) {
    for (let i = 0; i < 4; i++) {
      if (i === nextStep) {
        viewStates[i].active = true;
        viewStates[i].elapsed = 0;
        viewStates[i].dir = dir;
        viewEls[i].classList.add('interactive');
        viewEls[i].setAttribute('aria-hidden', 'false');
      } else {
        if (viewStates[i].active || i === prevStep) {
          viewStates[i].active = false;
          viewStates[i].elapsed = 0;
          viewStates[i].dir = dir;
        }
        viewEls[i].classList.remove('interactive');
        viewEls[i].setAttribute('aria-hidden', 'true');
      }
    }
  }

  function goToStep(nextStep, { silent = false } = {}) {
    if (nextStep < 0 || nextStep > 3) return;
    const prevStep = currentStep;
    const dir = nextStep >= prevStep ? 1 : -1;
    currentStep = nextStep;

    if (nextStep === 1) renderStep1();
    if (nextStep === 2) renderStep2();
    if (nextStep === 3) renderStep3();
    measureHeights();

    heightSpring.target = stepHeights[nextStep];
    radiusSpring.target = STEP_RADIUS[nextStep];
    setActiveStepState(nextStep, prevStep, dir);

    if (nextStep === 3) {
      doneElapsed = 0;
      glowSpring.value = 0;
      glowSpring.velocity = 1.5;
      glowSpring.target = 1;
      const wrap = viewEls[3].querySelector('.done-wrap');
      if (wrap && !manualRecMode) {
        requestAnimationFrame(() => wrap.classList.add('drawn'));
      }
      if (!silent) audio.playConfirm();
    } else {
      glowSpring.target = 0;
      if (!silent && prevStep !== nextStep) {
        audio.playTap(dir > 0 ? 440 : 340);
      }
    }

    if (reducedMotion && !manualRecMode) {
      snapSprings();
    }
    wake();
  }

  function openTray({ step = null, silent = false } = {}) {
    if (step !== null && step !== currentStep) {
      goToStep(step, { silent: true });
    }
    isOpen = true;
    openSpring.target = 1;
    dragSpring.target = 0;
    scrimEl.classList.add('active');
    if (!silent) audio.playSheet(true);
    if (reducedMotion && !manualRecMode) snapSprings();
    wake();
  }

  function dismissTray({ velocity = 0, silent = false } = {}) {
    isOpen = false;
    openSpring.target = 0;
    if (velocity > 0) {
      const h = Math.max(200, heightSpring.value);
      openSpring.velocity = Math.min(-1.2, -velocity / h);
    }
    dragSpring.target = 0;
    scrimEl.classList.remove('active');
    if (!silent) audio.playSheet(false);
    if (reducedMotion && !manualRecMode) snapSprings();
    wake();
  }

  function snapSprings() {
    heightSpring.value = heightSpring.target; heightSpring.velocity = 0;
    radiusSpring.value = radiusSpring.target; radiusSpring.velocity = 0;
    openSpring.value = openSpring.target; openSpring.velocity = 0;
    dragSpring.value = dragSpring.target; dragSpring.velocity = 0;
    glowSpring.value = glowSpring.target; glowSpring.velocity = 0;
    for (let i = 0; i < 4; i++) {
      viewStates[i].elapsed = 1;
    }
    doneElapsed = 1;
    applyVisuals();
  }

  function applyVisuals() {
    const h = Math.max(120, heightSpring.value);
    const r = Math.max(18, radiusSpring.value);
    const openVal = clamp(openSpring.value, 0, 1.08);
    const dragPx = dragSpring.value;

    const closedOffset = h + 32;
    const baseY = (1 - openVal) * closedOffset;
    const totalY = baseY + dragPx;

    trayShellEl.style.height = `${h.toFixed(2)}px`;
    trayShellEl.style.borderRadius = `${r.toFixed(2)}px`;
    trayWrapEl.style.transform = `translate3d(0, ${totalY.toFixed(2)}px, 0)`;
    trayWrapEl.style.pointerEvents = openVal > 0.08 ? 'auto' : 'none';
    trayWrapEl.style.opacity = clamp(openVal * 1.4, 0, 1).toFixed(3);

    // Depth-coupled backdrop presence (0 = dismissed, 1 = open, modulated by drag)
    const dragFraction = dragPx > 0 ? clamp(1 - dragPx / (h * 1.05), 0, 1) : 1;
    const presence = clamp(openVal, 0, 1) * dragFraction;

    if (presence > 0.12) {
      shellEl.classList.add('tray-active');
    } else {
      shellEl.classList.remove('tray-active');
    }

    if (reducedMotion) {
      appScreenEl.style.transform = 'none';
      appScreenEl.style.borderRadius = '0px';
      appScreenEl.style.filter = `brightness(${(1 - presence * 0.24).toFixed(3)})`;
    } else {
      const appScale = 1 - presence * 0.07; // 1.0 -> 0.93
      const appY = -presence * 8;           // 0 -> -8px
      const appRadius = presence * 24;      // 0 -> 24px
      const bright = 1 - presence * 0.32;   // 1.0 -> 0.68
      const sat = 1 - presence * 0.85;      // 1.0 -> 0.15
      appScreenEl.style.transform = `translate3d(0, ${appY.toFixed(2)}px, 0) scale(${appScale.toFixed(4)})`;
      appScreenEl.style.borderRadius = `${appRadius.toFixed(2)}px`;
      appScreenEl.style.filter = `brightness(${bright.toFixed(3)}) saturate(${sat.toFixed(3)})`;
    }
    appScreenEl.style.setProperty('--depth-rim', presence.toFixed(3));
    scrimEl.style.opacity = (presence * 0.44).toFixed(3);

    // Per-step view transition:
    // Outgoing: 160ms scale 1 -> 0.97 + fade out
    // Incoming: 40ms delay, 220ms cubic-bezier(0.22, 1, 0.36, 1) from +-12px
    for (let i = 0; i < 4; i++) {
      const st = viewStates[i];
      const el = viewEls[i];
      if (st.active) {
        const tRaw = reducedMotion ? clamp(st.elapsed / 0.16, 0, 1) : clamp((st.elapsed - 0.04) / 0.22, 0, 1);
        const p = reducedMotion ? tRaw : easeOutQuintic(tRaw);
        if (p < 0.004) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          continue;
        }
        el.style.visibility = 'visible';
        const yShift = reducedMotion ? 0 : (1 - p) * 12 * st.dir;
        const scale = reducedMotion ? 1 : 0.985 + 0.015 * p;
        el.style.opacity = p.toFixed(3);
        el.style.transform = `translate3d(0, ${yShift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      } else {
        const tOut = clamp(st.elapsed / 0.16, 0, 1);
        const p = 1 - easeOutQuad(tOut);
        if (p < 0.004) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          continue;
        }
        el.style.visibility = 'visible';
        const scale = reducedMotion ? 1 : 0.97 + 0.03 * p;
        el.style.opacity = p.toFixed(3);
        el.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)})`;
      }
    }

    // Step 3 radial amber glow & deterministic checkmark progress
    const glowEl = viewEls[3].querySelector('.done-glow');
    if (glowEl) {
      const g = clamp(glowSpring.value, 0, 1.15);
      const gScale = 0.72 + g * 0.34;
      const gOp = clamp(g, 0, 1);
      glowEl.style.opacity = gOp.toFixed(3);
      glowEl.style.transform = `translate3d(-50%, 0, 0) scale(${gScale.toFixed(3)})`;
    }
    if (manualRecMode) {
      const checkEl = viewEls[3].querySelector('.done-check');
      if (checkEl) {
        const cp = easeOutQuintic(clamp((doneElapsed - 0.10) / 0.44, 0, 1));
        checkEl.style.transition = 'none';
        checkEl.style.strokeDashoffset = (32 * (1 - cp)).toFixed(2);
      }
    }
  }

  function stepSimulation(dt) {
    let active = false;
    active = stepSpring(heightSpring, SPRING_HEIGHT, dt) || active;
    active = stepSpring(radiusSpring, SPRING_HEIGHT, dt) || active;
    active = stepSpring(openSpring, SPRING_OPEN, dt) || active;
    active = stepSpring(glowSpring, SPRING_GLOW, dt) || active;

    if (dragging && dragLocked) {
      dragSpring.target = dragTargetOffset;
      active = stepSpring(dragSpring, SPRING_DRAG, dt) || active;
      active = true;
    } else {
      active = stepSpring(dragSpring, SPRING_OPEN, dt) || active;
    }

    for (let i = 0; i < 4; i++) {
      if (viewStates[i].elapsed < 0.32) {
        viewStates[i].elapsed += dt;
        active = true;
      }
    }
    if (currentStep === 3 && doneElapsed < 0.65) {
      doneElapsed += dt;
      active = true;
    }
    return active;
  }

  function tick(now) {
    if (destroyed || manualRecMode) {
      rafId = 0;
      return;
    }
    const dt = Math.min(0.033, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const active = stepSimulation(dt);
    applyVisuals();

    if (active) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  // Deterministic 7.50s seamless loop choreography for ?rec (and ?card frame 0)
  // Pure JS spring simulation over 2 cycles at fixed dt = 1/120 so frame 0 (t=7.50) and frame 225 (t=15.00)
  // match pixel-for-pixel, with zero DOM layout thrashing inside the loop.
  let lastRecKey = '';

  function setRecTime(tSec) {
    manualRecMode = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (recAutoRaf) {
      cancelAnimationFrame(recAutoRaf);
      recAutoRaf = 0;
    }
    stopDemo();

    const tMod = ((tSec % REC_DURATION) + REC_DURATION) % REC_DURATION;
    const totalSimTime = REC_DURATION + tMod;

    // Pure JS simulation state
    let sStep = 0;
    let sFmt = 0;
    let sRate = 0;
    let sToggle = true;
    let sOpen = true;

    heightSpring.value = heightSpring.target = stepHeights[0]; heightSpring.velocity = 0;
    radiusSpring.value = radiusSpring.target = STEP_RADIUS[0]; radiusSpring.velocity = 0;
    openSpring.value = openSpring.target = 1; openSpring.velocity = 0;
    dragSpring.value = dragSpring.target = 0; dragSpring.velocity = 0;
    glowSpring.value = glowSpring.target = 0; glowSpring.velocity = 0;
    doneElapsed = 0;
    dragging = false;
    dragLocked = false;
    dragTargetOffset = 0;

    for (let i = 0; i < 4; i++) {
      viewStates[i].active = i === 0;
      viewStates[i].elapsed = 1;
      viewStates[i].dir = 1;
    }

    const simGoTo = (next) => {
      const prev = sStep;
      const dir = next >= prev ? 1 : -1;
      sStep = next;
      heightSpring.target = stepHeights[next];
      radiusSpring.target = STEP_RADIUS[next];
      for (let i = 0; i < 4; i++) {
        if (i === next) {
          viewStates[i].active = true;
          viewStates[i].elapsed = 0;
          viewStates[i].dir = dir;
        } else if (viewStates[i].active || i === prev) {
          viewStates[i].active = false;
          viewStates[i].elapsed = 0;
          viewStates[i].dir = dir;
        }
      }
      if (next === 3) {
        doneElapsed = 0;
        glowSpring.value = 0;
        glowSpring.velocity = 1.5;
        glowSpring.target = 1;
      } else {
        glowSpring.target = 0;
      }
    };

    const events = [
      { at: 0.52, fn: () => { sFmt = 1; } },
      { at: 1.10, fn: () => { sRate = 1; } },
      { at: 1.68, fn: () => { sToggle = false; } },
      { at: 2.18, fn: () => { sToggle = true; } },
      { at: 2.66, fn: () => { simGoTo(2); } },
      { at: 3.30, fn: () => { simGoTo(3); } },
      { at: 4.42, fn: () => {
        const h = Math.max(180, heightSpring.value);
        const progress = clamp(1 - dragSpring.value / (h + 32), 0, 1);
        openSpring.value = progress;
        openSpring.target = 0;
        openSpring.velocity = Math.min(-1.2, -520 / Math.max(200, h));
        dragSpring.value = 0;
        dragSpring.velocity = 0;
        dragSpring.target = 0;
        sOpen = false;
      } },
      { at: 5.12, fn: () => {
        sFmt = 0; sRate = 0; sToggle = true;
        simGoTo(0);
        sOpen = true;
        openSpring.target = 1;
        dragSpring.target = 0;
      } },
      { at: 5.80, fn: () => { simGoTo(1); } }
    ];

    const dt = 1 / 120;
    const steps = Math.round(totalSimTime / dt);
    let prevT = 0;

    for (let s = 1; s <= steps; s++) {
      const curT = s * dt;
      const prevCycle = Math.floor(prevT / REC_DURATION);
      const curCycle = Math.floor(curT / REC_DURATION);
      const prevMod = prevT - prevCycle * REC_DURATION;
      const curMod = curT - curCycle * REC_DURATION;

      for (let e = 0; e < events.length; e++) {
        const ev = events[e];
        const crossed = (curCycle === prevCycle)
          ? (ev.at > prevMod && ev.at <= curMod)
          : (ev.at > prevMod || ev.at <= curMod);
        if (crossed) ev.fn();
      }

      if (curMod >= 3.86 && curMod < 4.42) {
        dragging = true;
        dragLocked = true;
        const dp = (curMod - 3.86) / (4.42 - 3.86);
        dragTargetOffset = 132 * easeOutQuad(dp);
      } else {
        dragging = false;
        dragLocked = false;
        dragTargetOffset = 0;
      }

      stepSimulation(dt);
      prevT = curT;
    }

    // Sync DOM only when discrete step/control values changed
    actionKey = 'export';
    currentStep = sStep;
    isOpen = sOpen;
    formatIdx = sFmt;
    rateIdx = sRate;
    toggleOn = sToggle;

    const recKey = `${sStep}:${sFmt}:${sRate}:${sToggle}:${sOpen}`;
    if (recKey !== lastRecKey) {
      lastRecKey = recKey;
      renderStep1();
      renderStep2();
      renderStep3();
      scrimEl.classList.toggle('active', sOpen);
      for (let i = 0; i < 4; i++) {
        viewEls[i].classList.toggle('interactive', i === sStep);
        viewEls[i].setAttribute('aria-hidden', i === sStep ? 'false' : 'true');
      }
    }

    const row0 = viewEls[0].querySelector('[data-pick="export"]');
    if (row0) {
      row0.classList.toggle('demo-hl', tMod >= 5.42 && tMod < 5.80);
      row0.classList.toggle('demo-press', tMod >= 5.62 && tMod < 5.80);
    }
    const btnNext = viewEls[1].querySelector('[data-next]');
    if (btnNext) {
      btnNext.classList.toggle('demo-press', tMod >= 2.50 && tMod < 2.66);
    }
    const btnConfirm = viewEls[2].querySelector('[data-confirm]');
    if (btnConfirm) {
      btnConfirm.classList.toggle('demo-press', tMod >= 3.14 && tMod < 3.30);
    }
    openBtn.classList.toggle('demo-press', tMod >= 4.96 && tMod < 5.12);
    trayWrapEl.classList.toggle('dragging', tMod >= 3.86 && tMod < 4.42);

    applyVisuals();
  }

  // Click delegation inside tray
  const onTrayClick = (e) => {
    if (dragLocked || manualRecMode) return;
    const btn = e.target.closest('button');
    if (!btn) return;
    stopDemo();

    if (btn.hasAttribute('data-dismiss')) {
      dismissTray();
      return;
    }
    if (btn.hasAttribute('data-pick')) {
      actionKey = btn.getAttribute('data-pick');
      formatIdx = 0;
      rateIdx = 0;
      goToStep(1);
      return;
    }
    if (btn.hasAttribute('data-back')) {
      goToStep(Math.max(0, currentStep - 1));
      return;
    }
    if (btn.hasAttribute('data-fmt')) {
      formatIdx = Number(btn.getAttribute('data-fmt')) || 0;
      renderStep1();
      audio.playTap(520);
      return;
    }
    if (btn.hasAttribute('data-rate')) {
      rateIdx = Number(btn.getAttribute('data-rate')) || 0;
      renderStep1();
      audio.playTap(560);
      return;
    }
    if (btn.hasAttribute('data-toggle')) {
      toggleOn = !toggleOn;
      renderStep1();
      audio.playTap(toggleOn ? 600 : 380);
      return;
    }
    if (btn.hasAttribute('data-next')) {
      goToStep(2);
      return;
    }
    if (btn.hasAttribute('data-confirm')) {
      goToStep(3);
      return;
    }
    if (btn.hasAttribute('data-restart')) {
      goToStep(0);
      return;
    }
  };
  trayWrapEl.addEventListener('click', onTrayClick);

  const onScrimClick = () => {
    if (manualRecMode) return;
    stopDemo();
    if (isOpen) dismissTray();
  };
  scrimEl.addEventListener('click', onScrimClick);

  const onOpenClick = () => {
    if (manualRecMode) return;
    stopDemo();
    openTray({ step: currentStep === 3 ? 0 : currentStep });
  };
  openBtn.addEventListener('click', onOpenClick);

  // Interruptible Pull-to-Dismiss & Rubber-Band Drag
  const onPointerDown = (e) => {
    if (!isOpen || e.button > 0 || manualRecMode) return;
    stopDemo();
    dragging = true;
    dragLocked = false;
    pointerId = e.pointerId;
    startY = lastY = e.clientY;
    startX = e.clientX;
    lastT = performance.now();
    dragVy = 0;
    dragTargetOffset = 0;
    if (e.target.closest('[data-drag-handle]')) {
      dragLocked = true;
      trayWrapEl.classList.add('dragging');
      try { trayWrapEl.setPointerCapture(pointerId); } catch {}
      wake();
    }
  };

  const onPointerMove = (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const dy = e.clientY - startY;
    const dx = e.clientX - startX;

    if (!dragLocked) {
      if (Math.abs(dy) > 7 && Math.abs(dy) > Math.abs(dx)) {
        dragLocked = true;
        trayWrapEl.classList.add('dragging');
        try { trayWrapEl.setPointerCapture(pointerId); } catch {}
      } else {
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(0.004, (now - lastT) / 1000);
    dragVy = dragVy * 0.45 + ((e.clientY - lastY) / dt) * 0.55;
    lastY = e.clientY;
    lastT = now;

    if (dy >= 0) {
      dragTargetOffset = dy;
    } else {
      dragTargetOffset = -Math.pow(-dy, 0.72) * 1.35;
    }
    wake();
  };

  const onPointerUp = (e) => {
    if (!dragging || (e && e.pointerId !== pointerId)) return;
    const wasLocked = dragLocked;
    dragging = false;
    trayWrapEl.classList.remove('dragging');
    try { trayWrapEl.releasePointerCapture(pointerId); } catch {}

    if (wasLocked) {
      const h = Math.max(180, heightSpring.value);
      const shouldDismiss = dragTargetOffset > h * 0.30 || (dragVy > 580 && dragTargetOffset > 26);
      if (shouldDismiss) {
        const progress = clamp(1 - dragSpring.value / (h + 32), 0, 1);
        openSpring.value = progress;
        dragSpring.value = 0;
        dragSpring.velocity = 0;
        dismissTray({ velocity: Math.max(dragVy, 500) });
      } else {
        dragSpring.target = 0;
        dragSpring.velocity = clamp(dragVy * 0.5, -1200, 1200);
        wake();
      }
      setTimeout(() => { dragLocked = false; }, 40);
    } else {
      dragLocked = false;
    }
  };

  trayWrapEl.addEventListener('pointerdown', onPointerDown);
  trayWrapEl.addEventListener('pointermove', onPointerMove);
  trayWrapEl.addEventListener('pointerup', onPointerUp);
  trayWrapEl.addEventListener('pointercancel', onPointerUp);

  // Keyboard support
  const onKeyDown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || manualRecMode) return;
    if (e.key === 'Escape') {
      stopDemo();
      if (isOpen) dismissTray();
    } else if (e.key === 'ArrowRight') {
      stopDemo();
      if (!isOpen) openTray();
      else if (currentStep < 3) goToStep(currentStep + 1);
    } else if (e.key === 'ArrowLeft') {
      stopDemo();
      if (isOpen && currentStep > 0) goToStep(currentStep - 1);
    } else if (e.key === ' ' && !isOpen) {
      e.preventDefault();
      stopDemo();
      openTray({ step: 0 });
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onResize = () => {
    updateStageScale();
    measureHeights();
    if (!manualRecMode) {
      heightSpring.target = stepHeights[currentStep];
      wake();
    }
  };
  window.addEventListener('resize', onResize);

  // Initial mount
  viewEls[0].classList.add('interactive');
  viewEls[0].setAttribute('aria-hidden', 'false');
  for (let i = 1; i < 4; i++) viewEls[i].setAttribute('aria-hidden', 'true');
  applyVisuals();

  // Mode setup
  if (isCard) {
    // Frame 0 centred for 4:5 card poster
    setRecTime(0);
  } else if (isOg) {
    // Crisp settled Step 1 hero for 1200x630 OG card
    actionKey = 'export'; formatIdx = 0; rateIdx = 0; toggleOn = true;
    goToStep(1, { silent: true });
    snapSprings();
  } else if (isRec) {
    // Auto-play the deterministic 7.50s loop smoothly until setRecTime() is called externally
    recStartTime = performance.now();
    const runRecLoop = (now) => {
      if (destroyed) return;
      const elapsed = ((now - recStartTime) / 1000) % REC_DURATION;
      setRecTime(elapsed);
      recAutoRaf = requestAnimationFrame(runRecLoop);
    };
    setRecTime(0);
    recAutoRaf = requestAnimationFrame(runRecLoop);
  }

  // Smooth ?demo auto-loop cycling all 4 steps + pull-to-dismiss + reopen
  function runDemoSequence() {
    if (!demoRunning || destroyed) return;
    const timeline = [
      [520, () => { formatIdx = 1; renderStep1(); }],
      [1100, () => { rateIdx = 1; renderStep1(); }],
      [1680, () => { toggleOn = false; renderStep1(); }],
      [2180, () => { toggleOn = true; renderStep1(); }],
      [2660, () => { goToStep(2, { silent: true }); }],
      [3140, () => {
        const btn = viewEls[2].querySelector('[data-confirm]');
        if (btn) btn.classList.add('demo-press');
      }],
      [3300, () => { goToStep(3, { silent: true }); }],
      [3860, () => {
        dragSpring.target = 110;
        wake();
      }],
      [4420, () => {
        dragSpring.target = 0;
        dismissTray({ velocity: 520, silent: true });
      }],
      [5120, () => {
        actionKey = 'export'; formatIdx = 0; rateIdx = 0; toggleOn = true;
        openTray({ step: 0, silent: true });
      }],
      [5420, () => {
        const row = viewEls[0].querySelector('[data-pick="export"]');
        if (row) row.classList.add('demo-hl', 'demo-press');
      }],
      [5800, () => {
        const row = viewEls[0].querySelector('[data-pick="export"]');
        if (row) row.classList.remove('demo-hl', 'demo-press');
        goToStep(1, { silent: true });
      }],
      [7500, () => { runDemoSequence(); }]
    ];

    let idx = 0;
    const start = performance.now();
    function scheduleNext() {
      if (!demoRunning || destroyed || idx >= timeline.length) return;
      const [at, fn] = timeline[idx++];
      const wait = Math.max(0, at - (performance.now() - start));
      demoTimer = setTimeout(() => {
        if (!demoRunning || destroyed) return;
        fn();
        scheduleNext();
      }, wait);
    }
    scheduleNext();
  }

  if (demoRunning) {
    actionKey = 'export'; formatIdx = 0; rateIdx = 0; toggleOn = true;
    goToStep(1, { silent: true });
    snapSprings();
    runDemoSequence();
  }

  function destroy() {
    destroyed = true;
    stopDemo();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (recAutoRaf) { cancelAnimationFrame(recAutoRaf); recAutoRaf = 0; }
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    trayWrapEl.removeEventListener('click', onTrayClick);
    trayWrapEl.removeEventListener('pointerdown', onPointerDown);
    trayWrapEl.removeEventListener('pointermove', onPointerMove);
    trayWrapEl.removeEventListener('pointerup', onPointerUp);
    trayWrapEl.removeEventListener('pointercancel', onPointerUp);
    scrimEl.removeEventListener('click', onScrimClick);
    openBtn.removeEventListener('click', onOpenClick);
    if (opts.soundEl && soundHandler) {
      opts.soundEl.removeEventListener('click', soundHandler);
    }
    audio.destroy();
    root.innerHTML = '';
  }

  const handle = {
    goToStep,
    openTray,
    dismissTray,
    setRecTime,
    destroy,
    ready: Promise.resolve(),
    getState: () => ({
      currentStep,
      isOpen,
      height: Math.round(heightSpring.value),
      radius: Math.round(radiusSpring.value),
      actionKey,
      formatIdx,
      rateIdx,
      toggleOn
    })
  };
  return handle;
}
