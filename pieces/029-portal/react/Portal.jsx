import { useEffect, useRef, useState } from 'react';

// Lumen 029 · Portal — React port
// A podcast episode sheet that funnels out of and back into its own dock icon along
// a 24x24 cubic-Bezier mesh with supersampled rendering, 1px funnel contour, opaque
// obsidian panel (#18181B), warm-white CTA (#F3F1EC), single amber check (#FFB547),
// drag-to-dismiss, mid-flight catch/reverse, and 140/22 + 380/26 spring physics.

const P = {
  spring: { stiffness: 140, damping: 22, mass: 1 },
  springReduced: { stiffness: 380, damping: 39, mass: 1 },
  recoil: { stiffness: 380, damping: 26 },
  grid: 24,
  lead: 0.55,
  dragRange: 0.9,
  flingVelocity: 0.9,
  commitPoint: 0.5,
  handoff: 0.995,
  fadeIn: [0.015, 0.14],
  sheetInset: 12,
  sheetBottomGap: 12,
  radius: 28,
};

const SHEETS = {
  queue: {
    kicker: 'Slow Hours · Ep. 12', title: 'Add to Queue', confirm: 'Add', done: 'Added',
    options: [
      ['Play Next', 'Starts after this episode'],
      ['Play Last', 'Added to end of Up Next'],
      ['Replace Queue', 'Clear 4 queued episodes'],
    ],
  },
  save: {
    kicker: 'Slow Hours · Ep. 12', title: 'Save Episode', confirm: 'Save', done: 'Saved',
    options: [
      ['Favorites', '14 episodes'],
      ['Commute', '6 episodes'],
      ['Weekend', '9 episodes'],
    ],
  },
  download: {
    kicker: 'Slow Hours · Ep. 12', title: 'Download', confirm: 'Download', done: 'Downloading',
    options: [
      ['Standard · 32 MB', '128 kbps · AAC'],
      ['High · 64 MB', '256 kbps · AAC'],
      ['Audio Only', 'Compact · 18 MB'],
    ],
  },
  share: {
    kicker: 'Slow Hours · Ep. 12', title: 'Share', confirm: 'Share', done: 'Link Ready',
    options: [
      ['Copy Link', 'Anyone with the link can listen'],
      ['Start at 18:24', 'Jump straight to this moment'],
      ['Send to a Friend', 'Private episode link'],
    ],
  },
};

const DOCK = [['queue', 'Queue'], ['save', 'Save'], ['download', 'Download'], ['share', 'Share']];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const bez = (a, b, t, c1, c2) => { const mt = 1 - t; return mt * mt * mt * a + 3 * mt * mt * t * c1 + 3 * mt * t * t * c2 + t * t * t * b; };
const rowT = (v, s) => clamp(s * (1 + P.lead) - (1 - v) * P.lead, 0, 1);

function DockIcon({ name }) {
  const props = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (name === 'queue') return (<svg {...props}><path d='M4 6.5h13M4 11.5h13M4 16.5h8'/><path d='M18 14v5M15.5 16.5h5'/></svg>);
  if (name === 'save') return (<svg {...props}><path d='M6.5 4.2h11a1.3 1.3 0 0 1 1.3 1.3V20l-6.8-4.2L5.2 20V5.5a1.3 1.3 0 0 1 1.3-1.3z'/></svg>);
  if (name === 'download') return (<svg {...props}><path d='M12 4.2v10.3'/><path d='m8.2 10.9 3.8 3.8 3.8-3.8'/><path d='M5 15.5v2.3A2.2 2.2 0 0 0 7.2 20h9.6a2.2 2.2 0 0 0 2.2-2.2v-2.3'/></svg>);
  return (<svg {...props}><circle cx='17.5' cy='6' r='2.6'/><circle cx='6.5' cy='12' r='2.6'/><circle cx='17.5' cy='18' r='2.6'/><path d='m8.8 10.7 6.4-3.4'/><path d='m8.8 13.3 6.4 3.4'/></svg>);
}

function paintSheetTexture(tex, sheetKey, selectedIdx, rect, resolution, padding, sheet) {
  const { w, h } = rect;
  const rs = resolution, pad = padding;
  tex.width = Math.round((w + pad * 2) * rs);
  tex.height = Math.round((h + pad * 2) * rs);
  const g = tex.getContext('2d');
  if (!g) return;
  g.setTransform(rs, 0, 0, rs, pad * rs, pad * rs);
  g.clearRect(-pad, -pad, w + pad * 2, h + pad * 2);
  const d = SHEETS[sheetKey], sel = selectedIdx;

  // React and Vue may commit new sheet content after the engine renders.
  // Measure the actual layout, using a temporary copy only while the DOM is stale.
  const parts = root => {
    const [grabber, head, opts, confirm] = root.children;
    return {
      grabber, confirm,
      kicker: head.children[0].children[0],
      title: head.children[0].children[1],
      close: head.children[1],
      rows: [...opts.children].map(row => ({
        row, name: row.children[0].children[0], sub: row.children[0].children[1], mark: row.children[1]
      }))
    };
  };
  let sourceSheet = sheet, p = parts(sourceSheet);
  const expected = [
    [p.kicker, d.kicker], [p.title, d.title],
    ...p.rows.flatMap((r, i) => [[r.name, d.options[i][0]], [r.sub, d.options[i][1]]]),
    [p.confirm, d.confirm],
    ...p.rows.map((r, i) => [r.mark, i === sel ? '✓' : ''])
  ];
  const stale = expected.some(([el, value]) => el.textContent.trim() !== value);
  if (stale) {
    sourceSheet = sheet.cloneNode(true);
    sourceSheet.removeAttribute('role');
    sourceSheet.setAttribute('aria-hidden', 'true');
    sourceSheet.style.visibility = 'hidden';
    sourceSheet.style.pointerEvents = 'none';
    sheet.parentElement.insertBefore(sourceSheet, sheet.nextSibling);
    p = parts(sourceSheet);
    const copied = [
      [p.kicker, p.title], ...p.rows.map(r => [r.name, r.sub]), [p.confirm]
    ].flat();
    const marks = p.rows.map(r => r.mark);
    [...copied, ...marks].forEach((el, i) => { el.textContent = expected[i][1]; });
  }
  try {
    const origin = sourceSheet.getBoundingClientRect();
    const scale = origin.width / w || 1;
    const local = q => ({ x: (q.left - origin.left) / scale, y: (q.top - origin.top) / scale, w: q.width / scale, h: q.height / scale });
    const box = el => local(el.getBoundingClientRect());
    const path = (el, inset = 0) => {
      const q = box(el), v = getComputedStyle(el).borderTopLeftRadius;
      const n = parseFloat(v) || 0;
      const r = Math.min(v.endsWith('%') ? Math.min(q.w, q.h) * n / 100 : n, q.w / 2, q.h / 2);
      g.beginPath();
      g.roundRect(q.x + inset, q.y + inset, q.w - inset * 2, q.h - inset * 2, Math.max(0, r - inset));
    };
    const fillBox = (el, color) => {
      path(el); g.fillStyle = color || getComputedStyle(el).backgroundColor; g.fill();
    };
    const strokeBox = el => {
      const cs = getComputedStyle(el), bw = parseFloat(cs.borderTopWidth) || 0;
      if (!bw) return;
      path(el, bw / 2); g.strokeStyle = cs.borderTopColor; g.lineWidth = bw; g.stroke();
    };
    const text = el => {
      const node = [...el.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
      if (!node) return;
      const cs = getComputedStyle(el);
      const value = node.textContent, raw = value.trim(), start = value.indexOf(raw);
      const content = cs.textTransform === 'uppercase' ? raw.toUpperCase() : raw;
      g.save();
      g.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      try { g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; } catch (e) {}
      g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = cs.color;
      const range = document.createRange();
      range.setStart(node, start); range.setEnd(node, start + raw.length);
      const q = local(range.getBoundingClientRect());
      g.fillText(content, q.x, q.y + g.measureText(content).fontBoundingBoxAscent);
      g.restore();
    };
    fillBox(sourceSheet); strokeBox(sourceSheet);
    fillBox(p.grabber);
    text(p.kicker); text(p.title);
    fillBox(p.close); text(p.close);
    p.rows.forEach((r, i) => {
      fillBox(r.row);
      if (i === sel) fillBox(r.mark, '#FFB547');
      else {
        const q = box(r.mark), bw = 1.5;
        g.beginPath();
        g.ellipse(q.x + q.w / 2, q.y + q.h / 2, (q.w - bw) / 2, (q.h - bw) / 2, 0, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = bw; g.stroke();
      }
      text(r.name); text(r.sub); text(r.mark);
    });
    fillBox(p.confirm); text(p.confirm);
  } finally {
    if (stale) sourceSheet.remove();
  }
}

// Deterministic 7.5-second recording timeline, including one pre-roll cycle.
function sampleRecording(t) {
  const REC_LOOP = 7.5;
  const S = {
    p: 0, v: 0, target: 0, mode: 'closed', dragging: false, pendingKey: null,
    key: 'save', sourceKey: 'save', manual: true,
    selected: { queue: 0, save: 0, download: 0, share: 0 },
    recoil: {
      queue: { s: 1, v: 0, glow: 0 }, save: { s: 1, v: 0, glow: 0 },
      download: { s: 1, v: 0, glow: 0 }, share: { s: 1, v: 0, glow: 0 },
    },
  };
  const pulse = (key, amount) => { const r = S.recoil[key]; r.v -= amount; r.glow = Math.min(1, r.glow + 0.85); };
  const stepSpring = (dt) => {
    const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      S.v += ((-P.spring.stiffness * (S.p - S.target) - P.spring.damping * S.v) / P.spring.mass) * h;
      S.p += S.v * h;
    }
  };
  const stepRecoil = (dt) => {
    for (const k in S.recoil) {
      const r = S.recoil[k], h = dt / 2;
      for (let i = 0; i < 2; i++) {
        r.v += (-P.recoil.stiffness * (r.s - 1) - P.recoil.damping * r.v) * h;
        r.s += r.v * h;
      }
      r.glow *= Math.exp(-dt * 5.5);
    }
  };
    const timeSec = Math.max(0, Number(t) || 0);
    // Pre-roll one full 7.5s cycle so t=0 and t=7.5 are bit-identical steady-state frames.
    const totalSim = REC_LOOP + timeSec;
    const dt = 1 / 240;
    const steps = Math.round(totalSim / dt);

    S.p = 0; S.v = 0; S.target = 0;
    S.mode = 'closed';
    S.dragging = false;
    S.pendingKey = null;
    S.key = 'save';
    S.sourceKey = 'save';
    S.manual = true;


    let prevCycle = -1;
    let prevU = -1;
    let pPrev = 0;
    let recCatchPending = false;
    const crossed = (uPrev, uCur, mark) => (uPrev < mark && uCur >= mark);

    for (let i = 1; i <= steps; i++) {
      const simT = i * dt;
      const cycle = Math.floor(simT / REC_LOOP);
      const u = simT - cycle * REC_LOOP;
      const uPrev = cycle === prevCycle ? prevU : -1e-6;
      prevCycle = cycle;
      prevU = u;

      // 0.80s: select 2nd option (Commute) on Save sheet
      if (crossed(uPrev, u, 0.80)) {
        S.selected.save = 1;
      }

      // 1.30s..1.85s: drag down to p = 0.55 then release to spring back open
      if (u >= 1.30 && u < 1.85) {
        S.mode = 'drag';
        S.dragging = true;
        S.p = lerp(1, 0.55, ease((u - 1.30) / 0.55));
        S.v = 0;
      } else {
        if (crossed(uPrev, u, 1.85)) {
          S.dragging = false;
          S.target = 1; S.mode = 'opening';
        }
        // 3.00s: close Save; catch mid-flight at p ≈ 0.40 and pull back open
        if (crossed(uPrev, u, 3.00)) {
          S.target = 0; S.mode = 'closing';
          recCatchPending = true;
        }
        if (recCatchPending && S.p <= 0.40) {
          recCatchPending = false;
          S.target = 1; S.mode = 'opening';
        }
        // 4.60s: close Save completely into icon
        if (crossed(uPrev, u, 4.60)) {
          S.target = 0; S.mode = 'closing';
        }
        // 5.60s: open Share from Share icon
        if (crossed(uPrev, u, 5.60)) {
          S.key = 'share'; S.sourceKey = 'share';
          S.selected.share = 0;
          S.target = 1; S.mode = 'opening';
          pulse('share', 2.4);
        }
        // 6.40s: close Share completely into icon
        if (crossed(uPrev, u, 6.40)) {
          S.target = 0; S.mode = 'closing';
        }
        // 7.38s: start opening Save so t=7.50s (== Frame 0) lands right at p ≈ 0.45 mid-funnel
        if (crossed(uPrev, u, 7.38)) {
          S.key = 'save'; S.sourceKey = 'save';
          S.selected.save = 0;
          S.target = 1; S.mode = 'opening';
          pulse('save', 2.4);
        }
        stepSpring(dt);
        if (Math.abs(S.p - S.target) < 0.0015 && Math.abs(S.v) < 0.02) {
          S.p = S.target; S.v = 0;
          if (S.mode === 'opening') S.mode = 'open';
          else if (S.mode === 'closing') {
            S.mode = 'closed';
            pulse(S.sourceKey, 3.2);
          }
        }
      }
      stepRecoil(dt);
      if (pPrev < 0.06 && S.p >= 0.06 && S.target === 1) pulse(S.sourceKey, 1.2);
      pPrev = S.p;
    }


  return S;
}

export default function Portal({ initialKey = 'save', initialProgress = 0, recTime = null, poster = false }) {
  const stageRef = useRef(null), screenRef = useRef(null), scrimRef = useRef(null);
  const sheetRef = useRef(null), meshRef = useRef(null), dockRef = useRef(null), waveRef = useRef(null);
  const dockBtnRefs = useRef({});
  const [activeKey, setActiveKey] = useState(initialKey);
  const [selectedMap, setSelectedMap] = useState({ queue: 0, save: 0, download: 0, share: 0 });
  const [confirmed, setConfirmed] = useState(false);
  const engineRef = useRef(null);
  const recTimeRef = useRef(recTime);
  recTimeRef.current = recTime;
  const posterRef = useRef(poster);
  posterRef.current = poster;

  useEffect(() => {
    const stage = stageRef.current, screen = screenRef.current, scrim = scrimRef.current;
    const sheet = sheetRef.current, mesh = meshRef.current, dock = dockRef.current, wave = waveRef.current;
    if (!stage || !mesh || !sheet || !dock) return;
    const mctx = mesh.getContext('2d');
    const hi = document.createElement('canvas');
    const hctx = hi.getContext('2d');
    const tex = document.createElement('canvas');
    const PAD = 4, N = P.grid;
    const VX = new Float32Array((N + 1) * (N + 1));
    const VY = new Float32Array((N + 1) * (N + 1));
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = mq.matches;
    let confirmTimer = 0;
    const S = {
      p: clamp(initialProgress, 0, 1), v: 0, target: clamp(initialProgress, 0, 1),
      mode: initialProgress >= 1 ? 'open' : initialProgress > 0 ? 'opening' : 'closed',
      key: initialKey, sourceKey: initialKey, pendingKey: null,
      selected: { queue: 0, save: 0, download: 0, share: 0 },
      dragging: false, dragStartY: 0, dragStartP: 0, dragLastY: 0, dragLastT: 0, dragVel: 0,
      raf: 0, last: 0, W: 376, H: 740, rs: 3, out: 1,
      rect: { x: 12, y: 274, w: 352, h: 362 }, icon: { x: 132, y: 660, w: 52, h: 52 },
      recoil: { queue: { s: 1, v: 0, glow: 0 }, save: { s: 1, v: 0, glow: 0 }, download: { s: 1, v: 0, glow: 0 }, share: { s: 1, v: 0, glow: 0 } },
      texDirty: true, destroyed: false, manual: initialProgress > 0 && initialProgress < 1,
    };
    function drawWave() {
      if (!wave) return;
      const w = wave.clientWidth || 300, h = wave.clientHeight || 56;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      wave.width = Math.round(w * dpr); wave.height = Math.round(h * dpr);
      const g = wave.getContext('2d'); if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const bars = 68, gap = w / bars, playhead = Math.floor(bars * 0.383);
      for (let i = 0; i < bars; i++) {
        const amp = 0.22 + 0.72 * Math.abs(Math.sin(i * 0.41 + 0.6) * Math.cos(i * 0.17 + 0.2));
        const bh = Math.max(4, amp * (h - 10));
        g.fillStyle = i <= playhead ? 'rgba(243,241,236,0.68)' : 'rgba(255,255,255,0.16)';
        g.fillRect(i * gap + 0.5, (h - bh) / 2, Math.max(1.5, gap - 2.2), bh);
      }
      g.fillStyle = 'rgba(243,241,236,0.88)'; g.fillRect(playhead * gap, 3, 1.2, h - 6);
    }
    function measureSheet() {
      const w = Math.min(S.W - P.sheetInset * 2, 420);
      sheet.style.width = w + 'px';
      const h = sheet.offsetHeight || 362;
      const x = (S.W - w) / 2, y = dock.offsetTop - P.sheetBottomGap - h;
      S.rect = { x, y, w, h };
      sheet.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    }
    function measureIcon() {
      const btn = dockBtnRefs.current[S.sourceKey] || dockBtnRefs.current.save;
      if (!btn) return;
      const sr = stage.getBoundingClientRect(), br = btn.getBoundingClientRect();
      const sc = sr.width / stage.clientWidth || 1;
      S.icon = { x: (br.left - sr.left) / sc, y: (br.top - sr.top) / sc, w: br.width / sc, h: br.height / sc };
    }
    function layout() {
      S.W = stage.clientWidth || 376; S.H = stage.clientHeight || 740;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      S.out = Math.min(6, Math.max(1, dpr)); S.rs = Math.min(6, Math.max(3, S.out * 3));
      mesh.width = Math.round(S.W * S.out); mesh.height = Math.round(S.H * S.out);
      hi.width = Math.round(S.W * S.rs); hi.height = Math.round(S.H * S.rs);
      measureSheet(); measureIcon(); drawWave(); S.texDirty = true; render();
    }
    function buildMesh(p) {
      const s = 1 - clamp(p, 0, 1), R = S.rect, I = S.icon;
      const ix0 = I.x + I.w * 0.12, ix1 = I.x + I.w * 0.88, iyTop = I.y + I.h * 0.22, iyBot = I.y + I.h * 0.78;
      let k = 0;
      for (let j = 0; j <= N; j++) {
        const v = j / N, e = ease(rowT(v, s));
        const y = lerp(R.y + v * R.h, lerp(iyTop, iyBot, v), e);
        const left = bez(R.x, ix0, e, lerp(R.x, ix0, 0.15), lerp(R.x, ix0, 0.92));
        const right = bez(R.x + R.w, ix1, e, lerp(R.x + R.w, ix1, 0.15), lerp(R.x + R.w, ix1, 0.92));
        for (let i = 0; i <= N; i++) { VX[k] = lerp(left, right, i / N); VY[k] = y; k++; }
      }
    }
    function drawTri(ax, ay, bx, by, cx, cy, sx0, sy0, sx1, sy1, sx2, sy2) {
      const gx = (ax + bx + cx) / 3, gy = (ay + by + cy) / 3;
      const grow = (x, y) => { const dx = x - gx, dy = y - gy, l = Math.hypot(dx, dy) || 1; return [x + dx / l * 1.1, y + dy / l * 1.1]; };
      const A = grow(ax, ay), B = grow(bx, by), C = grow(cx, cy);
      const den = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
      if (Math.abs(den) < 1e-6) return;
      const a = (ax * (sy1 - sy2) + bx * (sy2 - sy0) + cx * (sy0 - sy1)) / den;
      const b = (ay * (sy1 - sy2) + by * (sy2 - sy0) + cy * (sy0 - sy1)) / den;
      const c = (ax * (sx2 - sx1) + bx * (sx0 - sx2) + cx * (sx1 - sx0)) / den;
      const d = (ay * (sx2 - sx1) + by * (sx0 - sx2) + cy * (sx1 - sx0)) / den;
      const e = (ax * (sx1 * sy2 - sx2 * sy1) + bx * (sx2 * sy0 - sx0 * sy2) + cx * (sx0 * sy1 - sx1 * sy0)) / den;
      const f = (ay * (sx1 * sy2 - sx2 * sy1) + by * (sx2 * sy0 - sx0 * sy2) + cy * (sx0 * sy1 - sx1 * sy0)) / den;
      hctx.save(); hctx.beginPath(); hctx.moveTo(A[0], A[1]); hctx.lineTo(B[0], B[1]); hctx.lineTo(C[0], C[1]); hctx.closePath(); hctx.clip();
      hctx.transform(a, b, c, d, e, f); hctx.drawImage(tex, 0, 0); hctx.restore();
    }
    function drawMesh(p, alpha) {
      hctx.setTransform(S.rs, 0, 0, S.rs, 0, 0); hctx.clearRect(0, 0, S.W, S.H);
      if (alpha <= 0.001) return;
      if (S.texDirty) { paintSheetTexture(tex, S.key, S.selected[S.key], S.rect, S.rs, PAD, sheet); S.texDirty = false; }
      buildMesh(p);
      hctx.globalAlpha = alpha; hctx.imageSmoothingEnabled = true; hctx.imageSmoothingQuality = 'high';
      const kx = tex.width / (S.rect.w + PAD * 2), ky = tex.height / (S.rect.h + PAD * 2);
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const k00 = j * (N + 1) + i, k10 = k00 + 1, k01 = k00 + N + 1, k11 = k01 + 1;
          const u0 = (i / N * S.rect.w + PAD) * kx, u1 = ((i + 1) / N * S.rect.w + PAD) * kx;
          const v0 = (j / N * S.rect.h + PAD) * ky, v1 = ((j + 1) / N * S.rect.h + PAD) * ky;
          drawTri(VX[k00], VY[k00], VX[k10], VY[k10], VX[k11], VY[k11], u0, v0, u1, v0, u1, v1);
          drawTri(VX[k00], VY[k00], VX[k11], VY[k11], VX[k01], VY[k01], u0, v0, u1, v1, u0, v1);
        }
      }
      hctx.globalAlpha = 1;
      mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, mesh.width, mesh.height);
      mctx.imageSmoothingEnabled = true; mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(hi, 0, 0, hi.width, hi.height, 0, 0, mesh.width, mesh.height);
    }
    function pulse(key, amount) { const r = S.recoil[key]; if (!r) return; r.v -= amount; r.glow = Math.min(1, r.glow + 0.85); }
    function render() {
      const pc = clamp(S.p, 0, 1);
      const live = (S.mode === 'open' && S.p >= P.handoff && !S.dragging) || (reduced && S.mode === 'open');
      if (scrim) { scrim.style.opacity = String(0.58 * ease(pc / 0.9)); scrim.style.pointerEvents = S.mode !== 'closed' ? 'auto' : 'none'; }
      const depth = reduced ? 0 : ease(pc);
      if (screen) { screen.style.transform = 'scale(' + (1 - 0.035 * depth) + ')'; screen.style.filter = depth > 0.001 ? 'brightness(' + (1 - 0.22 * depth) + ')' : ''; }
      if (live) { sheet.style.opacity = '1'; sheet.style.pointerEvents = 'auto'; mesh.style.opacity = '0'; mesh.style.pointerEvents = 'none'; }
      else {
        sheet.style.opacity = '0'; sheet.style.pointerEvents = 'none';
        const fade = ease((pc - P.fadeIn[0]) / (P.fadeIn[1] - P.fadeIn[0]));
        const visible = pc > 0.001;
        mesh.style.pointerEvents = visible && pc > 0.05 ? 'auto' : 'none';
        if (visible) {
          if (reduced) { drawMesh(1, 1); mesh.style.transform = 'translate3d(0,' + ((1 - pc) * 12) + 'px,0)'; mesh.style.opacity = String(ease(pc)); }
          else { mesh.style.transform = ''; mesh.style.opacity = '1'; drawMesh(S.p, fade); }
        } else { mesh.style.opacity = '0'; mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, mesh.width, mesh.height); }
      }
      for (const [k] of DOCK) {
        const btn = dockBtnRefs.current[k]; if (!btn) continue; const r = S.recoil[k];
        const ico = btn.querySelector('[data-ico]'), ring = btn.querySelector('[data-ring]');
        if (ico) ico.style.transform = reduced ? '' : 'scale(' + r.s + ')';
        if (ring) ring.style.opacity = String(r.glow * 0.9);
      }
    }
    function wake() { if (!S.raf && !S.destroyed) { S.last = performance.now(); S.raf = requestAnimationFrame(tick); } }
    function stepSpring(dt) {
      const sp = reduced ? P.springReduced : P.spring, steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
      for (let i = 0; i < steps; i++) { const a = (-sp.stiffness * (S.p - S.target) - sp.damping * S.v) / sp.mass; S.v += a * h; S.p += S.v * h; }
    }
    function tick(now) {
      S.raf = 0; if (S.destroyed) return;
      const dt = Math.min(0.034, Math.max(0.001, (now - S.last) / 1000)); S.last = now; let busy = false;
      if (!S.manual && S.mode !== 'drag') {
        stepSpring(dt);
        if (Math.abs(S.p - S.target) < 0.0015 && Math.abs(S.v) < 0.02) {
          S.p = S.target; S.v = 0;
          if (S.mode === 'opening') S.mode = 'open';
          else if (S.mode === 'closing') {
            pulse(S.sourceKey, 3.2);
            if (S.pendingKey) {
              const nk = S.pendingKey; S.pendingKey = null; S.key = nk; S.sourceKey = nk; setActiveKey(nk);
              S.texDirty = true; measureIcon(); S.target = 1; S.mode = 'opening'; pulse(nk, 2.4); busy = true;
            } else S.mode = 'closed';
          }
        } else busy = true;
      }
      for (const k in S.recoil) {
        const r = S.recoil[k], h = dt / 2;
        for (let i = 0; i < 2; i++) { const a = -P.recoil.stiffness * (r.s - 1) - P.recoil.damping * r.v; r.v += a * h; r.s += r.v * h; }
        r.glow *= Math.exp(-dt * 5.5);
        if (Math.abs(r.s - 1) > 0.001 || Math.abs(r.v) > 0.01 || r.glow > 0.01) busy = true;
      }
      render(); if (busy || S.dragging) S.raf = requestAnimationFrame(tick);
    }
    function open(key) {
      S.manual = false;
      if (S.mode !== 'closed' && key && key !== S.sourceKey) { S.pendingKey = key; S.target = 0; S.mode = 'closing'; wake(); return; }
      if (key && S.mode === 'closed') { S.key = key; S.sourceKey = key; setActiveKey(key); S.texDirty = true; measureIcon(); }
      if (S.mode === 'open') return;
      S.target = 1; S.mode = 'opening'; pulse(S.sourceKey, 2.4); wake();
    }
    function close() { S.manual = false; if (S.mode === 'closed') return; S.pendingKey = null; S.target = 0; S.mode = 'closing'; wake(); }
    function reverse() { S.manual = false; if (S.target >= 0.5 && S.mode !== 'closing') { S.target = 0; S.mode = 'closing'; } else { S.target = 1; S.mode = 'opening'; S.pendingKey = null; } wake(); }
    function onDown(e) {
      if (e.target.closest('button')) return;
      S.manual = false; S.dragging = true; S.mode = 'drag'; S.dragStartY = e.clientY; S.dragStartP = S.p; S.dragLastY = e.clientY; S.dragLastT = performance.now(); S.dragVel = 0;
      e.currentTarget.setPointerCapture?.(e.pointerId); wake();
    }
    function onMove(e) {
      if (!S.dragging) return;
      const now = performance.now(), dt = Math.max(0.004, (now - S.dragLastT) / 1000), range = Math.max(120, S.rect.h * P.dragRange);
      const dp = -(e.clientY - S.dragLastY) / range;
      S.dragVel = S.dragVel * 0.65 + (dp / dt) * 0.35; S.dragLastY = e.clientY; S.dragLastT = now;
      S.p = clamp(S.dragStartP - (e.clientY - S.dragStartY) / range, 0, 1.04); render();
    }
    function onUp() {
      if (!S.dragging) return; S.dragging = false;
      const commitClose = S.dragVel < -P.flingVelocity || (Math.abs(S.dragVel) < P.flingVelocity && S.p < P.commitPoint);
      S.v = S.dragVel; S.target = commitClose ? 0 : 1; S.mode = commitClose ? 'closing' : 'opening'; wake();
    }
    function onMeshDown(e) { if (S.mode === 'closing' || S.mode === 'opening') { reverse(); return; } onDown(e); }
    const onReduceChange = (e) => { reduced = e.matches; render(); };
    mq.addEventListener?.('change', onReduceChange);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : null;
    ro?.observe(stage); window.addEventListener('resize', layout);
    sheet.addEventListener('pointerdown', onDown); sheet.addEventListener('pointermove', onMove); sheet.addEventListener('pointerup', onUp); sheet.addEventListener('pointercancel', onUp);
    mesh.addEventListener('pointerdown', onMeshDown); mesh.addEventListener('pointermove', onMove); mesh.addEventListener('pointerup', onUp); mesh.addEventListener('pointercancel', onUp);

    const frameCache = { last: '' };
    function applyRecording(t) {
      const frame = sampleRecording(t);
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      const signature = frame.key + ':' + JSON.stringify(frame.selected);
      const changed = frameCache.last !== signature;
      frameCache.last = signature;
      for (const k of ['p','v','target','mode','dragging','pendingKey','key','sourceKey','manual']) S[k] = frame[k];
      Object.assign(S.recoil, frame.recoil);
      Object.assign(S.selected, frame.selected);
      if (changed) {
        setActiveKey(frame.key); setSelectedMap({ ...frame.selected }); setConfirmed(false);
        S.texDirty = true;
        measureIcon();
      }
      render();
    }


    function applyFraming() {
      if (!posterRef.current) return;
      const R = S.rect, I = S.icon;
      measureIcon();
      const topE = ease(clamp((1 - 0.62) * (1 + P.lead) - P.lead, 0, 1));
      const top = R.y + (S.icon.y + S.icon.h * 0.22 - R.y) * topE;
      const bottom = dock.offsetTop + dock.offsetHeight;
      const wrap = stage.parentElement;
      const W = window.innerWidth, H = window.innerHeight;
      const scale = Math.min(1.44, (H - 64) / (bottom - top), (W - 64) / 376);
      wrap.style.display = 'block';
      wrap.style.position = 'fixed';
      wrap.style.inset = '0';
      wrap.style.overflow = 'hidden';
      stage.style.position = 'fixed';
      stage.style.left = '50%';
      stage.style.bottom = (H - (H + (bottom - top) * scale) / 2 - (740 - bottom) * scale) + 'px';
      stage.style.transformOrigin = 'center bottom';
      stage.style.transform = 'translateX(-50%) scale(' + scale + ')';
    }
    applyFraming();

function setPosterContent() { setActiveKey('save'); }
    const recordingStyle = document.createElement('style');
    stage.setAttribute('data-portal-stage', '');
    const syncRecording = () => {
      const t = recTimeRef.current;
      const isRecording = t != null;
      if (isRecording || posterRef.current) {
        stage.setAttribute('data-portal-recording', '');
        recordingStyle.textContent = '[data-portal-recording], [data-portal-recording] *, [data-portal-recording] *::before, [data-portal-recording] *::after { transition: none !important; animation: none !important; }';
        if (!recordingStyle.isConnected) stage.appendChild(recordingStyle);
      } else {
        stage.removeAttribute('data-portal-recording');
        recordingStyle.remove();
      }
      if (isRecording) applyRecording(t);
      else if (posterRef.current) {
        S.key = 'save'; S.sourceKey = 'save'; S.manual = true;
        S.p = 0.62; S.target = 0.62; S.mode = 'opening'; S.texDirty = true;
        setPosterContent();
        measureIcon(); render();
      }
      applyFraming();
    };
    engineRef.current = {
      open, close, reverse, syncRecording,
      selectOption: (k, idx) => { S.selected[k] = idx; S.texDirty = true; setSelectedMap((prev) => ({ ...prev, [k]: idx })); },
      confirmAction: () => { setConfirmed(true); clearTimeout(confirmTimer); confirmTimer = setTimeout(() => { setConfirmed(false); close(); }, 500); },
    };
    layout();
    syncRecording();
    return () => {
      recordingStyle.remove();
      S.destroyed = true; cancelAnimationFrame(S.raf); clearTimeout(confirmTimer); ro?.disconnect();
      mq.removeEventListener?.('change', onReduceChange); window.removeEventListener('resize', layout);
      sheet.removeEventListener('pointerdown', onDown); sheet.removeEventListener('pointermove', onMove); sheet.removeEventListener('pointerup', onUp); sheet.removeEventListener('pointercancel', onUp);
      mesh.removeEventListener('pointerdown', onMeshDown); mesh.removeEventListener('pointermove', onMove); mesh.removeEventListener('pointerup', onUp); mesh.removeEventListener('pointercancel', onUp);
      engineRef.current = null;
    };
  }, [initialKey, initialProgress]);

  useEffect(() => { engineRef.current?.syncRecording(); }, [recTime, poster]);

  const currentSheet = SHEETS[activeKey] || SHEETS.save;
  const selIdx = selectedMap[activeKey] ?? 0;

  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', background: '#0A0A0B', color: '#F3F1EC', fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif', userSelect: 'none' }}>
      <div ref={stageRef} style={{ position: 'relative', width: 376, height: 740, borderRadius: 44, background: '#070708', overflow: 'hidden', boxShadow: '0 0 0 1px rgba(255,255,255,0.085), 0 40px 100px rgba(0,0,0,0.78)', touchAction: 'none' }}>
        <div ref={screenRef} style={{ position: 'absolute', inset: 0, padding: '52px 20px 108px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#62615D', fontWeight: 600 }}>Podcast · Episode 12</div>
              <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.028em' }}>Slow Hours</div>
            </div>
            <div style={{ fontSize: 11.5, color: '#9A9893', padding: '5px 10px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>48 min</div>
          </div>
          <div style={{ padding: 16, borderRadius: 20, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <div><div style={{ fontSize: 14, fontWeight: 500 }}>The Long Way Home</div><div style={{ fontSize: 11.5, color: '#62615D' }}>Hosted by Mara Lin</div></div>
              <div style={{ fontSize: 12, color: '#9A9893', fontVariantNumeric: 'tabular-nums' }}>18:24 / 48:00</div>
            </div>
            <canvas ref={waveRef} style={{ width: '100%', height: 56, display: 'block' }} aria-hidden='true' />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#62615D', fontVariantNumeric: 'tabular-nums' }}><span>1.0×</span><span>Sleep 30m</span><span>Chapters 6</span></div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#62615D', fontWeight: 600 }}><span>Up Next</span><span>4 episodes</span></div>
            {[['The Quiet Room', 'Episode 13 · 41 min', 'Next'], ['Paper Cities', 'Episode 14 · 52 min', '52m'], ['Night Shift', 'Episode 15 · 37 min', '37m'], ['Open Water', 'Episode 16 · 45 min', '45m']].map(([n, s, t]) => (
              <div key={n} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 2px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                <div><div style={{ fontSize: 14, fontWeight: 500 }}>{n}</div><div style={{ fontSize: 12, color: '#62615D' }}>{s}</div></div>
                <div style={{ fontSize: 11.5, color: '#9A9893' }}>{t}</div>
              </div>
            ))}
          </div>
        </div>
        <div ref={scrimRef} onClick={() => engineRef.current?.close()} style={{ position: 'absolute', inset: 0, background: '#000', opacity: 0, pointerEvents: 'none' }} />
        <div ref={sheetRef} role='dialog' aria-modal='true' style={{ boxSizing: 'border-box', position: 'absolute', top: 0, left: 0, borderRadius: 28, background: '#18181B', border: '1px solid rgba(255,255,255,0.09)', padding: '10px 16px 16px', opacity: 0, pointerEvents: 'none', boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}>
          <div style={{ width: 36, height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.18)', margin: '0 auto 14px' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, padding: '0 4px' }}>
            <div><div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#62615D', fontWeight: 600 }}>{currentSheet.kicker}</div><div style={{ fontSize: 19, fontWeight: 600, marginTop: 2 }}>{currentSheet.title}</div></div>
            <button type='button' aria-label='Close sheet' onClick={() => engineRef.current?.close()} style={{ width: 28, height: 28, borderRadius: 999, border: 0, background: 'rgba(255,255,255,0.07)', color: '#B9B7B1', fontSize: 14, lineHeight: '28px', padding: 0 }}>×</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {currentSheet.options.map((o, idx) => (
              <button key={o[0]} type='button' onClick={() => engineRef.current?.selectOption(activeKey, idx)} style={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: 56, padding: '0 14px', borderRadius: 16, border: 0, background: 'rgba(255,255,255,0.035)', color: '#F3F1EC', textAlign: 'left' }}>
                <div><div style={{ fontSize: 14.5, fontWeight: 500 }}>{o[0]}</div><div style={{ fontSize: 12, color: '#62615D' }}>{o[1]}</div></div>
                <span style={{ boxSizing: 'border-box', width: 19, height: 19, borderRadius: 999, border: idx === selIdx ? '0' : '1.5px solid rgba(255,255,255,0.2)', background: idx === selIdx ? '#FFB547' : 'transparent', color: '#1A1206', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700 }}>{idx === selIdx ? '✓' : ''}</span>
              </button>
            ))}
          </div>
          <button type='button' onClick={() => engineRef.current?.confirmAction()} style={{ boxSizing: 'border-box', width: '100%', height: 50, borderRadius: 16, border: 0, background: '#F3F1EC', color: '#111113', fontSize: 15, fontWeight: 600 }}>{confirmed ? currentSheet.done : currentSheet.confirm}</button>
        </div>
        <canvas ref={meshRef} aria-hidden='true' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, pointerEvents: 'none' }} />
        <nav ref={dockRef} aria-label='Workspace dock' style={{ position: 'absolute', left: '50%', bottom: 22, transform: 'translateX(-50%)', display: 'flex', gap: 6, padding: 7, borderRadius: 26, background: 'rgba(24,24,27,0.9)', border: '1px solid rgba(255,255,255,0.09)', backdropFilter: 'blur(18px)' }}>
          {DOCK.map(([k, label]) => (
            <button key={k} ref={(el) => { dockBtnRefs.current[k] = el; }} type='button' aria-label={label} onClick={() => engineRef.current?.open(k)} style={{ position: 'relative', width: 52, height: 52, borderRadius: 19, border: 0, background: k === activeKey ? 'rgba(255,255,255,0.09)' : 'transparent', color: '#F3F1EC', display: 'grid', placeItems: 'center', padding: 0 }}>
              <span data-ring='' style={{ position: 'absolute', inset: 4, borderRadius: 15, border: '1px solid rgba(255,255,255,0.28)', opacity: 0, pointerEvents: 'none' }} />
              <span data-ico='' style={{ display: 'grid', placeItems: 'center' }}><DockIcon name={k} /></span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
