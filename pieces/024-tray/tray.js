// Lumen 024 — Tray: Progressive Dynamic Bottom Sheet
// Interruptible rAF spring physics for height, corner radius, view cross-fade, and backdrop depth.

const SPRING_HEIGHT = { stiffness: 360, damping: 32, mass: 1 };
const SPRING_OPEN   = { stiffness: 310, damping: 30, mass: 1 };
const SPRING_DRAG   = { stiffness: 420, damping: 34, mass: 1 };
const SPRING_VIEW   = { stiffness: 320, damping: 30, mass: 1 };
const SPRING_GLOW   = { stiffness: 150, damping: 18, mass: 1 };

const STEP_RADIUS = [32, 34, 32, 30];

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
  if (Math.abs(s.velocity) < 0.0005 && Math.abs(s.value - s.target) < 0.0005) {
    s.value = s.target;
    s.velocity = 0;
    return false;
  }
  return true;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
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
      // Peak kept strictly <= -20 dBFS (~0.085 linear)
      master.gain.value = 0.075;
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
    g.gain.linearRampToValueAtTime(0.65, t + 0.004);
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
    g.gain.linearRampToValueAtTime(0.45, t + 0.008);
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
    const notes = [587.33, 880.0]; // D5, A5 warm fifth
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      const start = t + i * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.52 : 0.44, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
      osc.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  return {
    get enabled() { return enabled; },
    setEnabled(v) { enabled = Boolean(v); },
    playTap,
    playSheet,
    playConfirm
  };
}

export function mountTray(root, opts = {}) {
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const audio = createAudio();

  if (opts.soundEl) {
    const syncSoundBtn = () => {
      opts.soundEl.setAttribute('aria-pressed', String(audio.enabled));
      opts.soundEl.innerHTML = `Sound <b>${audio.enabled ? 'On' : 'Off'}</b>`;
    };
    opts.soundEl.addEventListener('click', () => {
      audio.setEnabled(!audio.enabled);
      syncSoundBtn();
      if (audio.enabled) audio.playTap(480);
    });
    syncSoundBtn();
  }

  // State
  let currentStep = 0; // 0: select, 1: configure, 2: confirm, 3: done
  let isOpen = true;
  let actionKey = 'export';
  let formatIdx = 0;
  let rateIdx = 0;
  let toggleOn = true;
  let demoRunning = Boolean(opts.demo);
  let demoTimer = 0;

  // Build DOM
  root.innerHTML = `
    <div class="stage-shell" role="region" aria-label="Dynamic Tray Prototype">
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
  const trayViewportEl = root.querySelector('.tray-viewport');
  const openBtn = root.querySelector('[data-open-tray]');
  const viewEls = [0, 1, 2, 3].map(i => root.querySelector(`.step-view[data-step="${i}"]`));

  // Render step templates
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
          <span class="summary-v ${toggleOn ? 'amber' : ''}">${toggleOn ? 'Enabled' : 'Off'}</span>
        </div>
      </div>

      <div class="btn-row">
        <button class="btn-secondary" type="button" data-back>Edit</button>
        <button class="btn-primary btn-amber" type="button" data-confirm>${act.cta}</button>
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

  // Cached natural content heights (only measured on content/resize, never inside rAF)
  const DRAG_BAR_H = 22;
  const stepHeights = [268, 384, 286, 224];

  function measureHeights() {
    for (let i = 0; i < 4; i++) {
      const h = viewEls[i].scrollHeight;
      if (h > 40) stepHeights[i] = h + DRAG_BAR_H;
    }
  }
  measureHeights();

  // Spring state for each view (presence 0..1, direction +1/-1)
  const viewStates = [0, 1, 2, 3].map(i => ({
    p: createSpring(i === 0 ? 1 : 0),
    dir: 1
  }));

  const heightSpring = createSpring(stepHeights[0]);
  const radiusSpring = createSpring(STEP_RADIUS[0]);
  const openSpring   = createSpring(1); // 1 = open, 0 = dismissed
  const dragSpring   = createSpring(0); // px offset (positive = downward)
  const glowSpring   = createSpring(0); // 0..1 for step 4 amber pulse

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
    if (!rafId) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(tick);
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

    for (let i = 0; i < 4; i++) {
      if (i === nextStep) {
        viewStates[i].dir = dir;
        viewStates[i].p.target = 1;
        viewEls[i].classList.add('interactive');
        viewEls[i].setAttribute('aria-hidden', 'false');
      } else {
        if (i === prevStep) viewStates[i].dir = dir;
        viewStates[i].p.target = 0;
        viewEls[i].classList.remove('interactive');
        viewEls[i].setAttribute('aria-hidden', 'true');
      }
    }

    if (nextStep === 3) {
      glowSpring.value = 0;
      glowSpring.velocity = 1.6;
      glowSpring.target = 1;
      const wrap = viewEls[3].querySelector('.done-wrap');
      if (wrap) {
        requestAnimationFrame(() => wrap.classList.add('drawn'));
      }
      if (!silent) audio.playConfirm();
    } else {
      glowSpring.target = 0;
      if (!silent && prevStep !== nextStep) {
        audio.playTap(dir > 0 ? 440 : 340);
      }
    }

    if (reducedMotion) {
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
    if (reducedMotion) snapSprings();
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
    if (reducedMotion) snapSprings();
    wake();
  }

  function snapSprings() {
    heightSpring.value = heightSpring.target; heightSpring.velocity = 0;
    radiusSpring.value = radiusSpring.target; radiusSpring.velocity = 0;
    openSpring.value = openSpring.target; openSpring.velocity = 0;
    dragSpring.value = dragSpring.target; dragSpring.velocity = 0;
    glowSpring.value = glowSpring.target; glowSpring.velocity = 0;
    for (let i = 0; i < 4; i++) {
      viewStates[i].p.value = viewStates[i].p.target;
      viewStates[i].p.velocity = 0;
    }
    applyVisuals();
  }

  function applyVisuals() {
    const h = Math.max(120, heightSpring.value);
    const r = Math.max(18, radiusSpring.value);
    const openVal = clamp(openSpring.value, 0, 1.08);
    const dragPx = dragSpring.value;

    // Tray vertical translation: closed pushes tray below viewport bottom
    const closedOffset = h + 32;
    const baseY = (1 - openVal) * closedOffset;
    const totalY = baseY + dragPx;

    trayShellEl.style.height = `${h.toFixed(2)}px`;
    trayShellEl.style.borderRadius = `${r.toFixed(2)}px`;
    trayWrapEl.style.transform = `translate3d(0, ${totalY.toFixed(2)}px, 0)`;
    trayWrapEl.style.pointerEvents = openVal > 0.08 ? 'auto' : 'none';
    trayWrapEl.style.opacity = clamp(openVal * 1.4, 0, 1).toFixed(3);

    // Depth-coupled backdrop presence (0 = dismissed, 1 = open, modulated by drag & tray height)
    const dragFraction = dragPx > 0 ? clamp(1 - dragPx / (h * 1.05), 0, 1) : 1;
    const heightBoost = clamp((h - 220) / 220, 0, 1) * 0.009;
    const presence = clamp(openVal, 0, 1) * dragFraction;

    const appScale = 1 - presence * (0.062 + heightBoost);
    const appY = presence * 10;
    const appRadius = presence * 26;

    appScreenEl.style.transform = `translate3d(0, ${appY.toFixed(2)}px, 0) scale(${appScale.toFixed(4)})`;
    appScreenEl.style.borderRadius = `${appRadius.toFixed(2)}px`;
    appScreenEl.style.setProperty('--depth-rim', presence.toFixed(3));
    scrimEl.style.opacity = (presence * 0.56).toFixed(3);

    // Per-step view cross-fade, micro-scale, directional Y, soft micro-blur
    for (let i = 0; i < 4; i++) {
      const st = viewStates[i];
      const p = clamp(st.p.value, 0, 1);
      const el = viewEls[i];
      if (p < 0.004) {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = 'visible';
      const isEntering = st.p.target > 0.5;
      const inv = 1 - p;
      const yShift = isEntering ? inv * 12 * st.dir : -inv * 10 * st.dir;
      const scale = 0.968 + 0.032 * p;
      const blur = reducedMotion ? 0 : inv * 4.2;
      el.style.opacity = p.toFixed(3);
      el.style.transform = `translate3d(0, ${yShift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      el.style.filter = blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
    }

    // Step 4 radial amber pulse
    const glowEl = viewEls[3].querySelector('.done-glow');
    if (glowEl) {
      const g = clamp(glowSpring.value, 0, 1.15);
      const gScale = 0.72 + g * 0.34;
      const gOp = clamp(g, 0, 1);
      glowEl.style.opacity = gOp.toFixed(3);
      glowEl.style.transform = `translate3d(-50%, 0, 0) scale(${gScale.toFixed(3)})`;
    }
  }

  function tick(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    let active = false;
    active = stepSpring(heightSpring, SPRING_HEIGHT, dt) || active;
    active = stepSpring(radiusSpring, SPRING_HEIGHT, dt) || active;
    active = stepSpring(openSpring, SPRING_OPEN, dt) || active;
    active = stepSpring(glowSpring, SPRING_GLOW, dt) || active;

    if (dragging && dragLocked) {
      // Smoothly follow pointer with high stiffness
      dragSpring.target = dragTargetOffset;
      active = stepSpring(dragSpring, SPRING_DRAG, dt) || active;
      active = true;
    } else {
      active = stepSpring(dragSpring, SPRING_OPEN, dt) || active;
    }

    for (let i = 0; i < 4; i++) {
      active = stepSpring(viewStates[i].p, SPRING_VIEW, dt) || active;
    }

    applyVisuals();

    if (active) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  // Click delegation inside tray
  trayWrapEl.addEventListener('click', (e) => {
    if (dragLocked) return;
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
  });

  scrimEl.addEventListener('click', () => {
    stopDemo();
    if (isOpen) dismissTray();
  });

  openBtn.addEventListener('click', () => {
    stopDemo();
    openTray({ step: currentStep === 3 ? 0 : currentStep });
  });

  // Interruptible Pull-to-Dismiss & Rubber-Band Drag
  trayWrapEl.addEventListener('pointerdown', (e) => {
    if (!isOpen || e.button > 0) return;
    stopDemo();
    dragging = true;
    dragLocked = false;
    pointerId = e.pointerId;
    startY = lastY = e.clientY;
    startX = e.clientX;
    lastT = performance.now();
    dragVy = 0;
    dragTargetOffset = 0;
    // Allow immediate capture if grabbed on handle bar
    if (e.target.closest('[data-drag-handle]')) {
      dragLocked = true;
      trayWrapEl.classList.add('dragging');
      try { trayWrapEl.setPointerCapture(pointerId); } catch {}
      wake();
    }
  });

  trayWrapEl.addEventListener('pointermove', (e) => {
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
      // Rubber-band upward tension
      dragTargetOffset = -Math.pow(-dy, 0.72) * 1.35;
    }
    wake();
  });

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== pointerId)) return;
    const wasLocked = dragLocked;
    dragging = false;
    trayWrapEl.classList.remove('dragging');
    try { trayWrapEl.releasePointerCapture(pointerId); } catch {}

    if (wasLocked) {
      const h = Math.max(180, heightSpring.value);
      const shouldDismiss = dragTargetOffset > h * 0.30 || (dragVy > 580 && dragTargetOffset > 26);
      if (shouldDismiss) {
        // Carry drag offset into openSpring so there is zero seam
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
      // Prevent synthetic click right after drag
      setTimeout(() => { dragLocked = false; }, 40);
    } else {
      dragLocked = false;
    }
  }

  trayWrapEl.addEventListener('pointerup', endDrag);
  trayWrapEl.addEventListener('pointercancel', endDrag);

  // Keyboard support
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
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
  });

  window.addEventListener('resize', () => {
    measureHeights();
    heightSpring.target = stepHeights[currentStep];
    wake();
  });

  // Initial mount
  viewEls[0].classList.add('interactive');
  viewEls[0].setAttribute('aria-hidden', 'false');
  for (let i = 1; i < 4; i++) viewEls[i].setAttribute('aria-hidden', 'true');
  applyVisuals();

  // Smooth ?demo auto-loop cycling all 4 steps + pull-to-dismiss + reopen
  function runDemoSequence() {
    if (!demoRunning) return;
    const timeline = [
      [850,  () => {
        const row = viewEls[0].querySelector('[data-pick="export"]');
        if (row) row.classList.add('demo-hl', 'demo-press');
      }],
      [1080, () => {
        const row = viewEls[0].querySelector('[data-pick="export"]');
        if (row) row.classList.remove('demo-hl', 'demo-press');
        actionKey = 'export'; formatIdx = 0; rateIdx = 0; toggleOn = true;
        goToStep(1, { silent: true });
      }],
      [2150, () => { formatIdx = 1; renderStep1(); }],
      [2700, () => { toggleOn = false; renderStep1(); }],
      [3300, () => { goToStep(2, { silent: true }); }],
      [4450, () => {
        const btn = viewEls[2].querySelector('[data-confirm]');
        if (btn) btn.classList.add('demo-press');
      }],
      [4680, () => { goToStep(3, { silent: true }); }],
      [6150, () => {
        // Smooth interactive pull-down scrub then dismiss
        dragSpring.target = 90;
        wake();
      }],
      [6550, () => {
        dragSpring.target = 0;
        dismissTray({ velocity: 520, silent: true });
      }],
      [7650, () => {
        actionKey = 'export'; formatIdx = 0; rateIdx = 0; toggleOn = true;
        openTray({ step: 0, silent: true });
      }],
      [8350, () => { runDemoSequence(); }]
    ];

    let idx = 0;
    const start = performance.now();
    function scheduleNext() {
      if (!demoRunning || idx >= timeline.length) return;
      const [at, fn] = timeline[idx++];
      const wait = Math.max(0, at - (performance.now() - start));
      demoTimer = setTimeout(() => {
        if (!demoRunning) return;
        fn();
        scheduleNext();
      }, wait);
    }
    scheduleNext();
  }

  if (demoRunning) {
    runDemoSequence();
  }

  // Expose API for QA & inspection
  return {
    goToStep,
    openTray,
    dismissTray,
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
}
