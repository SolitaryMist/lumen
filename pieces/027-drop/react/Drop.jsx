import { useEffect, useRef, useState } from 'react';

// Lumen 027 · Drop — React port
// Refractive water drop control over a machined vernier scale with WebGL2 Snell's law
// refraction (IOR 1.333), tight 2px inner-rim bright edge, warm-white 135° caustics,
// single-accent (#FFB547) active hairline, and spring physics (stiffness 260, damping 24, mass 1).

const LAND = {
  bw: 680, bh: 400, br: 28, edge: 32,
  stage: { x: 20, y: 118, w: 640, h: 196 },
  groove: { cx: 340, cy: 216, w: 540, h: 76, r: 38, pad: 46 },
  dropR: 32,
};

const PORT = {
  bw: 356, bh: 448, br: 24, edge: 24,
  stage: { x: 10, y: 146, w: 336, h: 196 },
  groove: { cx: 178, cy: 244, w: 296, h: 74, r: 37, pad: 34 },
  dropR: 30,
};

const SPRING = { stiffness: 260, damping: 24, mass: 1 };
const PHYSICS = { wn2: 54, zeta2: 0.28, wn3: 86, zeta3: 0.30 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

const VS_300 = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FS_300 = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uStage;
uniform vec4 uGroove;
uniform vec2 uDrop;
uniform float uDropR;
uniform float uStretch;
uniform float uWobble2;
uniform float uWobble3;
uniform float uPhase;
uniform float uPxPerU;
uniform float uReduced;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float sdPill(vec2 p, vec2 c, float halfW, float r) {
  vec2 q = p - c;
  float straight = max(halfW - r, 0.0);
  q.x = max(abs(q.x) - straight, 0.0);
  return length(q) - r;
}

float dropRho(vec2 p) {
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float spd = abs(s);
  float dir = s >= 0.0 ? 1.0 : -1.0;
  float lx = p.x * dir;
  float frontMix = smoothstep(-0.45 * uDropR, 0.45 * uDropR, lx);
  float sx = mix(1.0 + 0.22 * spd, 1.0 + 0.12 * spd, frontMix);
  float sy = 1.0 - 0.045 * spd;
  vec2 q = vec2(p.x / sx, p.y / sy);
  float ang = atan(q.y, q.x);
  float w2 = uWobble2 * (1.0 - uReduced);
  float w3 = uWobble3 * (1.0 - uReduced);
  float rMod = 1.0 + w2 * cos(2.0 * ang) + w3 * cos(3.0 * ang + uPhase);
  return length(q) / max(uDropR * rMod, 1.0);
}

float dropHeight(vec2 p) {
  float rho = dropRho(p);
  if (rho >= 1.0) return 0.0;
  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float spd = abs(s);
  float dir = s >= 0.0 ? 1.0 : -1.0;
  float frontLift = 1.0 + 0.09 * spd * smoothstep(-0.45 * uDropR, 0.65 * uDropR, p.x * dir);
  return 0.64 * uDropR * frontLift * pow(max(0.0, 1.0 - rho * rho), 0.54);
}

vec3 applyActiveGlow(vec3 col, vec2 pt, float grooveMask) {
  float dx = abs(pt.x - uDrop.x);
  float dy = abs(pt.y - uGroove.y);
  float band = 1.0 - smoothstep(16.0, 22.0, dy);
  float line = (1.0 - smoothstep(0.32, 0.95, dx)) * band * grooveMask;
  float halo = exp(-(dx * dx) / 7.5) * band * grooveMask * 0.14;
  vec3 amber = vec3(1.0, 0.7098, 0.2784);
  return mix(col, amber, line * 0.90) + amber * halo;
}

void main() {
  vec2 pt = vec2(vUv.x * uStage.x, (1.0 - vUv.y) * uStage.y);
  vec4 baseSample = texture(uTex, vUv);
  float gSd = sdPill(pt, uGroove.xy, uGroove.z, uGroove.w);
  float aaU = 1.0 / max(uPxPerU, 1.0);
  float grooveMask = 1.0 - smoothstep(-aaU, aaU, gSd);
  vec3 floorCol = applyActiveGlow(baseSample.rgb, pt, grooveMask);
  float outAlpha = baseSample.a;

  vec2 p = pt - uDrop;
  float rho = dropRho(p);

  vec2 pShad = p - vec2(2.8, 3.6);
  float shadMask = (1.0 - smoothstep(0.70, 1.24, dropRho(pShad * 0.96))) * grooveMask;
  floorCol *= 1.0 - 0.58 * shadMask;

  float s = clamp(uStretch, -1.0, 1.0) * (1.0 - uReduced);
  float w2 = uWobble2 * (1.0 - uReduced);
  float w3 = uWobble3 * (1.0 - uReduced);
  vec2 pc = p - vec2(0.72 * uDropR - s * 6.5 + w2 * 22.0, 0.40 * uDropR - w2 * 12.0 + w3 * 16.0);
  float cu = (pc.x + pc.y) * 0.70710678 / (1.0 + 0.22 * abs(s) + 0.8 * w2);
  float cv = (-pc.x + pc.y) * 0.70710678 / (1.0 - 0.08 * abs(s) - 0.5 * w2);
  float cCore = exp(-(cu * cu) / (2.0 * pow(0.38 * uDropR, 2.0)) - (cv * cv) / (2.0 * pow(0.54 * uDropR, 2.0)));
  float arcR = length(vec2(cu * 1.22 + 0.16 * uDropR, cv * 0.82));
  float cArc = exp(-pow((arcR - 0.39 * uDropR) / (0.092 * uDropR), 2.0)) * smoothstep(-0.28 * uDropR, 0.18 * uDropR, cu);
  float causticStrength = (cCore * 0.48 + cArc * 0.86) * grooveMask * (1.0 - smoothstep(-5.5, 0.5, gSd));
  vec3 causticWhite = vec3(1.0, 0.97, 0.92);
  vec3 causticCol = mix(vec3(1.0, 0.90, 0.78), causticWhite, clamp(cArc * 1.1 + cCore * 0.55, 0.0, 1.0));
  floorCol += causticCol * causticStrength * 0.64;

  float edgeAA = max(1.15 * aaU / uDropR, 0.011);
  float dropMask = 1.0 - smoothstep(1.0 - edgeAA, 1.0 + edgeAA, rho);
  if (dropMask > 0.001) {
    float eps = 0.36;
    vec2 grad = vec2(
      dropHeight(p + vec2(eps, 0.0)) - dropHeight(p - vec2(eps, 0.0)),
      dropHeight(p + vec2(0.0, eps)) - dropHeight(p - vec2(0.0, eps))
    ) / (2.0 * eps);
    float glLen = length(grad);
    if (glLen > 2.6) grad *= 2.6 / glLen;
    vec3 N = normalize(vec3(-grad.x, -grad.y, 1.0));
    vec3 I = vec3(0.0, 0.0, -1.0);
    vec3 V = vec3(0.0, 0.0, 1.0);
    float h = dropHeight(p);
    vec3 tR = refract(I, N, 1.0 / 1.326);
    vec3 tG = refract(I, N, 1.0 / 1.333);
    vec3 tB = refract(I, N, 1.0 / 1.341);
    float optH = h * 1.52;
    vec2 offG = (tG.xy / max(abs(tG.z), 0.18)) * optH;
    vec2 offR = (tR.xy / max(abs(tR.z), 0.18)) * optH;
    vec2 offB = (tB.xy / max(abs(tB.z), 0.18)) * optH;
    float maxDispU = 1.45 / max(uPxPerU, 1.0);
    vec2 dR = offR - offG; if (length(dR) > maxDispU) dR *= maxDispU / length(dR);
    vec2 dB = offB - offG; if (length(dB) > maxDispU) dB *= maxDispU / length(dB);
    float disp = smoothstep(0.56, 0.96, rho);
    vec2 uvR = clamp(vec2((pt.x + offG.x + dR.x * disp) / uStage.x, 1.0 - (pt.y + offG.y + dR.y * disp) / uStage.y), 0.001, 0.999);
    vec2 uvG = clamp(vec2((pt.x + offG.x) / uStage.x, 1.0 - (pt.y + offG.y) / uStage.y), 0.001, 0.999);
    vec2 uvB = clamp(vec2((pt.x + offG.x + dB.x * disp) / uStage.x, 1.0 - (pt.y + offG.y + dB.y * disp) / uStage.y), 0.001, 0.999);
    vec3 refr = vec3(texture(uTex, uvR).r, texture(uTex, uvG).g, texture(uTex, uvB).b);
    refr = applyActiveGlow(refr, pt + offG, 1.0 - smoothstep(-aaU, aaU, sdPill(pt + offG, uGroove.xy, uGroove.z, uGroove.w)));
    refr = refr * vec3(1.04, 1.06, 1.09) + vec3(0.012, 0.015, 0.020) * (1.0 - rho * 0.55);

    vec3 L = normalize(vec3(-0.56, -0.56, 0.61));
    vec2 pNorm = normalize(p + vec2(0.0001));
    float fresnel = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
    float darkRim = smoothstep(0.72, 0.94, rho) * (1.0 - smoothstep(0.95, 1.0, rho));
    refr *= 1.0 - 0.48 * darkRim;
    vec3 envCol = mix(vec3(0.05, 0.055, 0.068), vec3(0.78, 0.84, 0.92), smoothstep(-0.28, 0.85, dot(N.xy, normalize(vec2(-0.7, -0.7)))) * 0.70);
    vec3 dropCol = mix(refr, envCol, fresnel * 0.58);

    float rimWidthRho = clamp(2.1 / max(uDropR * uPxPerU, 12.0), 0.028, 0.075);
    float innerBright = exp(-pow((rho - (1.0 - rimWidthRho * 1.15)) / (rimWidthRho * 0.55), 2.0));
    float topLeftArc = pow(clamp(dot(pNorm, normalize(vec2(-0.70, -0.71))), 0.0, 1.0), 2.8);
    float botRightArc = pow(clamp(dot(pNorm, normalize(vec2(0.70, 0.71))), 0.0, 1.0), 2.6);
    vec3 rimTint = vec3(1.0, 0.99, 0.98) + vec3(0.09, 0.0, -0.07) * topLeftArc + vec3(-0.06, 0.01, 0.09) * botRightArc;
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float softbox = pow(clamp(dot(pNorm, normalize(vec2(-0.70, -0.71))), 0.0, 1.0), 3.4) * exp(-pow((rho - 0.64) / 0.10, 2.0)) * 0.76;
    dropCol += rimTint * innerBright * (0.28 + 0.62 * topLeftArc + 0.34 * botRightArc);
    dropCol += vec3(0.97, 0.99, 1.0) * (softbox + pow(NdotH, 300.0) * 0.88 + pow(NdotH, 36.0) * 0.10);
    floorCol = mix(floorCol, dropCol, dropMask);
    outAlpha = max(outAlpha, dropMask);
  }

  float dither = (ign(gl_FragCoord.xy) - 0.5) * (1.8 / 255.0);
  fragColor = vec4(clamp(floorCol + dither * outAlpha, 0.0, 1.0), outAlpha);
}
`;

export default function Drop({ initialValue = 63, onChange }) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const [pct, setPct] = useState(Math.round(initialValue));
  const [isPort, setIsPort] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!host || !canvas || !stage) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
    let prog = null, vao = null, vbo = null, tex = null;
    const uni = {};

    if (gl) {
      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        return sh;
      };
      const vs = compile(gl.VERTEX_SHADER, VS_300);
      const fs = compile(gl.FRAGMENT_SHADER, FS_300);
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);

      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      for (const n of ['uTex', 'uStage', 'uGroove', 'uDrop', 'uDropR', 'uStretch', 'uWobble2', 'uWobble3', 'uPhase', 'uPxPerU', 'uReduced']) {
        uni[n] = gl.getUniformLocation(prog, n);
      }
    }

    const scaleCanvas = document.createElement('canvas');
    const scaleCtx = scaleCanvas.getContext('2d');
    let M = LAND, k = 1, pxPerU = 1;
    let val = clamp(initialValue, 0, 100), targetVal = val, vel = 0, prevVel = 0;
    let stretch = 0, stretchVel = 0, w2 = 0, v2 = 0, w3 = 0, v3 = 0, phase = 0;
    let dragging = false, dragOffset = 0, lastShown = Math.round(val);
    let audioCtx = null;

    const pillPath = (c, x, y, w, h, r) => {
      c.beginPath();
      c.moveTo(x + r, y); c.lineTo(x + w - r, y);
      c.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
      c.lineTo(x + r, y + h);
      c.arc(x + r, y + r, r, Math.PI / 2, -Math.PI / 2);
      c.closePath();
    };

    const drawScale = () => {
      const cw = Math.max(2, Math.round(M.stage.w * pxPerU));
      const ch = Math.max(2, Math.round(M.stage.h * pxPerU));
      scaleCanvas.width = cw;
      scaleCanvas.height = ch;
      const c = scaleCtx;
      c.clearRect(0, 0, cw, ch);
      const gx = (M.groove.cx - M.stage.x - M.groove.w / 2) * pxPerU;
      const gy = (M.groove.cy - M.stage.y - M.groove.h / 2) * pxPerU;
      const gw = M.groove.w * pxPerU, gh = M.groove.h * pxPerU, gr = M.groove.r * pxPerU;
      c.save();
      pillPath(c, gx, gy, gw, gh, gr);
      c.clip();
      const grad = c.createLinearGradient(gx, gy, gx, gy + gh);
      grad.addColorStop(0, '#08090C'); grad.addColorStop(1, '#12151B');
      c.fillStyle = grad;
      c.fillRect(gx, gy, gw, gh);
      const x0 = (M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad) * pxPerU;
      const x1 = (M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad) * pxPerU;
      const cy = (M.groove.cy - M.stage.y) * pxPerU;
      for (let i = 0; i <= 100; i++) {
        const isMajor = i % 10 === 0, isMid = !isMajor && i % 5 === 0;
        c.lineWidth = Math.max(2, Math.round(pxPerU * (isMajor ? 1.25 : 0.9)));
        const x = Math.round(lerp(x0, x1, i / 100));
        c.strokeStyle = isMajor ? 'rgba(170,176,188,0.92)' : isMid ? 'rgba(136,142,152,0.60)' : 'rgba(112,118,128,0.36)';
        c.beginPath();
        c.moveTo(x, cy - (isMajor ? 17 : isMid ? 11.5 : 6.5) * pxPerU);
        c.lineTo(x, cy + (isMajor || isMid ? 9 : 6.5) * pxPerU);
        c.stroke();
      }
      c.restore();
      if (gl && tex) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scaleCanvas);
      }
    };

    const layout = () => {
      const W = host.clientWidth || window.innerWidth;
      const H = host.clientHeight || window.innerHeight;
      const port = H > W * 1.05 && W < 700;
      setIsPort(port);
      M = port ? PORT : LAND;
      k = port ? Math.min((W - 32) / M.bw, (H - 116) / M.bh, 1.15) : Math.min((W - 72) / M.bw, (H * 0.59) / M.bh, 1.75);
      pxPerU = k * Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(2, Math.round(M.stage.w * pxPerU));
      const ch = Math.max(2, Math.round(M.stage.h * pxPerU));
      canvas.width = cw;
      canvas.height = ch;
      if (gl) gl.viewport(0, 0, cw, ch);
      drawScale();
    };

    const clientXToVal = (clientX) => {
      const rect = stage.getBoundingClientRect();
      const x0 = (M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad) * k;
      const x1 = (M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad) * k;
      return clamp(((clientX - rect.left - x0) / Math.max(x1 - x0, 1)) * 100, 0, 100);
    };

    const onDown = (e) => {
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      dragging = true;
      const pv = clientXToVal(e.clientX);
      if (Math.abs(pv - val) < 9.5) dragOffset = val - pv;
      else { dragOffset = 0; targetVal = pv; v2 += (pv > val ? 1 : -1) * 1.6; }
    };
    const onMove = (e) => { if (dragging) targetVal = clamp(clientXToVal(e.clientX) + dragOffset, 0, 100); };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      targetVal = clamp(targetVal + clamp(vel * 0.032, -1.1, 1.1), 0, 100);
      v2 += clamp(vel / 48, -1.6, 1.6) * 1.6;
    };

    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', layout);

    layout();
    let rafId = 0, lastT = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - lastT) / 1000, 0.033);
      lastT = now;
      const prev = val;
      if (reduced) {
        val = targetVal; vel = 0; stretch = 0; w2 = v2 = w3 = v3 = 0;
      } else {
        const kSp = dragging ? 420 : SPRING.stiffness;
        const dSp = dragging ? 38 : SPRING.damping;
        vel += ((kSp * (targetVal - val) - dSp * vel) / SPRING.mass) * dt;
        val = clamp(val + vel * dt, 0, 100);
        const iv = (val - prev) / Math.max(dt, 0.001);
        const acc = (iv - prevVel) / Math.max(dt, 0.001);
        prevVel = iv;
        stretchVel += (SPRING.stiffness * (clamp(iv / 58, -1, 1) - stretch) - SPRING.damping * stretchVel) * dt;
        stretch = clamp(stretch + stretchVel * dt, -1, 1);
        v2 += (clamp(-acc / 2500, -1.1, 1.1) * 10.5 - PHYSICS.wn2 * PHYSICS.wn2 * w2 - 2 * PHYSICS.zeta2 * PHYSICS.wn2 * v2) * dt;
        w2 = clamp(w2 + v2 * dt, -0.08, 0.08);
        v3 += (clamp(-acc / 2500, -1.1, 1.1) * 7.5 - PHYSICS.wn3 * PHYSICS.wn3 * w3 - 2 * PHYSICS.zeta3 * PHYSICS.wn3 * v3 + 110 * w2) * dt;
        w3 = clamp(w3 + v3 * dt, -0.048, 0.048);
        phase += dt * 18;
      }
      const rounded = Math.round(val);
      if (rounded !== lastShown) {
        lastShown = rounded;
        setPct(rounded);
        if (onChange) onChange(rounded);
      }
      if (gl && prog) {
        const x0 = M.groove.cx - M.stage.x - M.groove.w / 2 + M.groove.pad;
        const x1 = M.groove.cx - M.stage.x + M.groove.w / 2 - M.groove.pad;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(uni.uTex, 0);
        gl.uniform2f(uni.uStage, M.stage.w, M.stage.h);
        gl.uniform4f(uni.uGroove, M.groove.cx - M.stage.x, M.groove.cy - M.stage.y, M.groove.w / 2, M.groove.r);
        gl.uniform2f(uni.uDrop, lerp(x0, x1, val / 100), M.groove.cy - M.stage.y);
        gl.uniform1f(uni.uDropR, M.dropR);
        gl.uniform1f(uni.uStretch, stretch);
        gl.uniform1f(uni.uWobble2, w2);
        gl.uniform1f(uni.uWobble3, w3);
        gl.uniform1f(uni.uPhase, phase);
        gl.uniform1f(uni.uPxPerU, pxPerU);
        gl.uniform1f(uni.uReduced, reduced ? 1 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', layout);
      if (gl) {
        if (tex) gl.deleteTexture(tex);
        if (vbo) gl.deleteBuffer(vbo);
        if (vao) gl.deleteVertexArray(vao);
        if (prog) gl.deleteProgram(prog);
      }
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [initialValue, onChange]);

  const pctLabel = pct < 10 ? `0${pct}` : String(pct);
  return (
    <div ref={hostRef} style={{ position: 'relative', width: '100%', height: '100%', background: '#0B0B0C', display: 'grid', placeItems: 'center', fontFamily: '"Inter Var", system-ui, sans-serif' }}>
      <div style={{ width: isPort ? 356 : 680, maxWidth: '92vw', background: '#12141A', border: '1px solid rgba(255,255,255,0.08)', borderRadius: isPort ? 24 : 28, padding: isPort ? '28px 24px' : '32px', boxSizing: 'border-box', color: '#E8E6E1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 20 }}>
          <span style={{ fontSize: 12, letterSpacing: '0.14em', color: '#8A8E96', fontWeight: 500 }}>AMBIENT MIX</span>
          <span style={{ fontSize: 34, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{pctLabel}<span style={{ color: '#8A8E96', fontWeight: 400 }}>%</span></span>
        </div>
        <div ref={stageRef} role="slider" tabIndex={0} aria-label="Ambient mix refractive drop control" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ position: 'relative', width: '100%', aspectRatio: isPort ? '336 / 196' : '640 / 196', touchAction: 'none', outline: 'none' }}>
          <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 18 }}>
          <span style={{ fontSize: 20, fontWeight: 500, letterSpacing: '-0.03em' }}>Drop</span>
          <span style={{ fontSize: 12, color: '#8A8E96' }}>N\u00BA 027</span>
        </div>
      </div>
    </div>
  );
}
