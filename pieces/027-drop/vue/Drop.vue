<script setup>
// Lumen 027 · Drop — Vue 3 SFC port
// WebGL2 refractive water drop control with Snell's law refraction (IOR 1.333),
// warm-white 135° caustics, single-accent (#FFB547) hairline, and spring physics.
import { onMounted, onUnmounted, ref, computed } from 'vue';

const props = defineProps({ initialValue: { type: Number, default: 63 } });
const emit = defineEmits(['change']);

const hostRef = ref(null);
const stageRef = ref(null);
const canvasRef = ref(null);
const pct = ref(Math.round(props.initialValue));
const pctLabel = computed(() => (pct.value < 10 ? `0${pct.value}` : String(pct.value)));

const SPRING = { stiffness: 260, damping: 24, mass: 1 };
const PHYSICS = { wn2: 54, zeta2: 0.28, wn3: 86, zeta3: 0.30 };
const LAND = { bw: 680, bh: 400, stage: { x: 20, y: 118, w: 640, h: 196 }, groove: { cx: 340, cy: 216, w: 540, h: 76, r: 38, pad: 46 }, dropR: 32 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

const VS_300 = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS_300 = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D uTex; uniform vec2 uStage; uniform vec4 uGroove; uniform vec2 uDrop;
uniform float uDropR, uStretch, uWobble2, uWobble3, uPhase, uPxPerU, uReduced;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))));}
float sdPill(vec2 p,vec2 c,float hw,float r){vec2 q=p-c;q.x=max(abs(q.x)-max(hw-r,0.0),0.0);return length(q)-r;}
float dropRho(vec2 p){
  float s=clamp(uStretch,-1.0,1.0)*(1.0-uReduced),spd=abs(s),dir=s>=0.0?1.0:-1.0;
  float sx=mix(1.0+0.22*spd,1.0+0.12*spd,smoothstep(-0.45*uDropR,0.45*uDropR,p.x*dir));
  vec2 q=vec2(p.x/sx,p.y/(1.0-0.045*spd));
  float a=atan(q.y,q.x);
  return length(q)/max(uDropR*(1.0+uWobble2*(1.0-uReduced)*cos(2.0*a)+uWobble3*(1.0-uReduced)*cos(3.0*a+uPhase)),1.0);
}
float dropHeight(vec2 p){
  float r=dropRho(p); if(r>=1.0)return 0.0;
  return 0.64*uDropR*pow(max(0.0,1.0-r*r),0.54);
}
vec3 glow(vec3 c,vec2 pt,float gm){
  float dx=abs(pt.x-uDrop.x),dy=abs(pt.y-uGroove.y);
  float b=1.0-smoothstep(16.0,22.0,dy);
  vec3 amb=vec3(1.0,0.7098,0.2784);
  return mix(c,amb,(1.0-smoothstep(0.32,0.95,dx))*b*gm*0.9)+amb*exp(-(dx*dx)/7.5)*b*gm*0.14;
}
void main(){
  vec2 pt=vec2(vUv.x*uStage.x,(1.0-vUv.y)*uStage.y);
  vec4 bs=texture(uTex,vUv);
  float aa=1.0/max(uPxPerU,1.0),gSd=sdPill(pt,uGroove.xy,uGroove.z,uGroove.w);
  float gm=1.0-smoothstep(-aa,aa,gSd);
  vec3 col=glow(bs.rgb,pt,gm); float oa=bs.a;
  vec2 p=pt-uDrop; float rho=dropRho(p);
  col*=1.0-0.58*(1.0-smoothstep(0.7,1.24,dropRho((p-vec2(2.8,3.6))*0.96)))*gm;
  vec2 pc=p-vec2(0.72*uDropR,0.40*uDropR);
  float cu=(pc.x+pc.y)*0.70710678,cv=(-pc.x+pc.y)*0.70710678;
  float cc=exp(-(cu*cu)/(2.0*pow(0.38*uDropR,2.0))-(cv*cv)/(2.0*pow(0.54*uDropR,2.0)));
  col+=vec3(1.0,0.96,0.90)*cc*0.42*gm;
  float dm=1.0-smoothstep(1.0-max(1.15*aa/uDropR,0.011),1.0+max(1.15*aa/uDropR,0.011),rho);
  if(dm>0.001){
    float e=0.36;
    vec2 g=vec2(dropHeight(p+vec2(e,0.0))-dropHeight(p-vec2(e,0.0)),dropHeight(p+vec2(0.0,e))-dropHeight(p-vec2(0.0,e)))/(2.0*e);
    if(length(g)>2.6)g*=2.6/length(g);
    vec3 N=normalize(vec3(-g,1.0)),I=vec3(0,0,-1),V=vec3(0,0,1);
    vec3 tG=refract(I,N,1.0/1.333);
    vec2 off=(tG.xy/max(abs(tG.z),0.18))*dropHeight(p)*1.52;
    vec2 uv=clamp(vec2((pt.x+off.x)/uStage.x,1.0-(pt.y+off.y)/uStage.y),0.001,0.999);
    vec3 refr=glow(texture(uTex,uv).rgb,pt+off,gm)*vec3(1.04,1.06,1.09);
    float rim=exp(-pow((rho-0.95)/0.03,2.0));
    vec3 H=normalize(normalize(vec3(-0.56,-0.56,0.61))+V);
    vec3 dc=refr+vec3(0.97,0.99,1.0)*(rim*0.55+pow(max(dot(N,H),0.0),300.0)*0.85);
    col=mix(col,dc,dm); oa=max(oa,dm);
  }
  fragColor=vec4(clamp(col+(ign(gl_FragCoord.xy)-0.5)*(1.8/255.0)*oa,0.0,1.0),oa);
}`;

let cleanup = null;

onMounted(() => {
  const stage = stageRef.value, canvas = canvasRef.value;
  if (!stage || !canvas) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
  let prog = null, vao = null, vbo = null, tex = null;
  const uni = {};

  if (gl) {
    const compile = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
    const vs = compile(gl.VERTEX_SHADER, VS_300), fs = compile(gl.FRAGMENT_SHADER, FS_300);
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const n of ['uTex','uStage','uGroove','uDrop','uDropR','uStretch','uWobble2','uWobble3','uPhase','uPxPerU','uReduced']) uni[n] = gl.getUniformLocation(prog, n);
  }

  const sc = document.createElement('canvas'), sctx = sc.getContext('2d');
  let pxPerU = 2, val = clamp(props.initialValue, 0, 100), target = val, vel = 0, prevVel = 0;
  let stretch = 0, sVel = 0, w2 = 0, v2 = 0, w3 = 0, v3 = 0, phase = 0, dragging = false;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    pxPerU = (stage.clientWidth / LAND.stage.w) * dpr;
    canvas.width = sc.width = Math.max(2, Math.round(LAND.stage.w * pxPerU));
    canvas.height = sc.height = Math.max(2, Math.round(LAND.stage.h * pxPerU));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    sctx.clearRect(0, 0, sc.width, sc.height);
    const gx = (LAND.groove.cx - LAND.stage.x - LAND.groove.w / 2) * pxPerU;
    const gy = (LAND.groove.cy - LAND.stage.y - LAND.groove.h / 2) * pxPerU;
    const gw = LAND.groove.w * pxPerU, gh = LAND.groove.h * pxPerU, gr = LAND.groove.r * pxPerU;
    sctx.fillStyle = '#0C0D11';
    sctx.beginPath(); sctx.roundRect(gx, gy, gw, gh, gr); sctx.fill();
    const x0 = gx + LAND.groove.pad * pxPerU, x1 = gx + gw - LAND.groove.pad * pxPerU, cy = gy + gh / 2;
    for (let i = 0; i <= 100; i++) {
      const maj = i % 10 === 0;
      sctx.lineWidth = Math.max(2, Math.round(pxPerU * (maj ? 1.25 : 0.9)));
      sctx.strokeStyle = maj ? 'rgba(170,176,188,0.92)' : 'rgba(112,118,128,0.38)';
      const x = Math.round(lerp(x0, x1, i / 100));
      sctx.beginPath(); sctx.moveTo(x, cy - (maj ? 17 : 7) * pxPerU); sctx.lineTo(x, cy + (maj ? 9 : 6) * pxPerU); sctx.stroke();
    }
    if (gl && tex) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc); }
  };

  const toVal = (cx) => {
    const r = stage.getBoundingClientRect(), k = r.width / LAND.stage.w;
    const x0 = (LAND.groove.cx - LAND.stage.x - LAND.groove.w / 2 + LAND.groove.pad) * k;
    const x1 = (LAND.groove.cx - LAND.stage.x + LAND.groove.w / 2 - LAND.groove.pad) * k;
    return clamp(((cx - r.left - x0) / Math.max(x1 - x0, 1)) * 100, 0, 100);
  };

  const onDown = (e) => { e.preventDefault(); stage.setPointerCapture(e.pointerId); dragging = true; target = toVal(e.clientX); };
  const onMove = (e) => { if (dragging) target = toVal(e.clientX); };
  const onUp = () => { if (!dragging) return; dragging = false; target = clamp(target + clamp(vel * 0.032, -1.1, 1.1), 0, 100); };

  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  window.addEventListener('resize', resize);
  resize();

  let rafId = 0, lastT = performance.now();
  const tick = (now) => {
    const dt = Math.min((now - lastT) / 1000, 0.033);
    lastT = now;
    const prev = val;
    if (reduced) { val = target; vel = stretch = w2 = w3 = 0; }
    else {
      vel += (((dragging ? 420 : SPRING.stiffness) * (target - val) - (dragging ? 38 : SPRING.damping) * vel) / SPRING.mass) * dt;
      val = clamp(val + vel * dt, 0, 100);
      const iv = (val - prev) / Math.max(dt, 0.001);
      const acc = (iv - prevVel) / Math.max(dt, 0.001); prevVel = iv;
      sVel += (SPRING.stiffness * (clamp(iv / 58, -1, 1) - stretch) - SPRING.damping * sVel) * dt;
      stretch = clamp(stretch + sVel * dt, -1, 1);
      v2 += (clamp(-acc / 2500, -1.1, 1.1) * 10.5 - PHYSICS.wn2 * PHYSICS.wn2 * w2 - 2 * PHYSICS.zeta2 * PHYSICS.wn2 * v2) * dt;
      w2 = clamp(w2 + v2 * dt, -0.08, 0.08);
      phase += dt * 18;
    }
    const rPct = Math.round(val);
    if (rPct !== pct.value) { pct.value = rPct; emit('change', rPct); }
    if (gl && prog) {
      const x0 = LAND.groove.cx - LAND.stage.x - LAND.groove.w / 2 + LAND.groove.pad;
      const x1 = LAND.groove.cx - LAND.stage.x + LAND.groove.w / 2 - LAND.groove.pad;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog); gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uni.uTex, 0); gl.uniform2f(uni.uStage, LAND.stage.w, LAND.stage.h);
      gl.uniform4f(uni.uGroove, LAND.groove.cx - LAND.stage.x, LAND.groove.cy - LAND.stage.y, LAND.groove.w / 2, LAND.groove.r);
      gl.uniform2f(uni.uDrop, lerp(x0, x1, val / 100), LAND.groove.cy - LAND.stage.y);
      gl.uniform1f(uni.uDropR, LAND.dropR); gl.uniform1f(uni.uStretch, stretch);
      gl.uniform1f(uni.uWobble2, w2); gl.uniform1f(uni.uWobble3, w3);
      gl.uniform1f(uni.uPhase, phase); gl.uniform1f(uni.uPxPerU, pxPerU);
      gl.uniform1f(uni.uReduced, reduced ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  cleanup = () => {
    cancelAnimationFrame(rafId);
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onUp);
    window.removeEventListener('resize', resize);
    if (gl) {
      if (tex) gl.deleteTexture(tex);
      if (vbo) gl.deleteBuffer(vbo);
      if (vao) gl.deleteVertexArray(vao);
      if (prog) gl.deleteProgram(prog);
    }
  };
});

onUnmounted(() => { if (cleanup) cleanup(); });
</script>

<template>
  <div ref="hostRef" class="drop-host">
    <div class="drop-card">
      <div class="drop-head">
        <span class="drop-scene">AMBIENT MIX</span>
        <span class="drop-readout">{{ pctLabel }}<span>%</span></span>
      </div>
      <div ref="stageRef" class="drop-stage" role="slider" tabindex="0" aria-label="Ambient mix refractive drop control" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100">
        <canvas ref="canvasRef" class="drop-canvas" />
      </div>
      <div class="drop-foot">
        <span class="drop-name">Drop</span>
        <span class="drop-no">Nº 027</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.drop-host { position: relative; width: 100%; height: 100%; background: #0B0B0C; display: grid; place-items: center; font-family: "Inter Var", system-ui, sans-serif; color: #E8E6E1; }
.drop-card { width: min(680px, 92vw); background: #12141A; border: 1px solid rgba(255,255,255,0.08); border-radius: 28px; padding: 32px; box-sizing: border-box; }
.drop-head, .drop-foot { display: flex; justify-content: space-between; align-items: baseline; }
.drop-scene { font-size: 12px; letter-spacing: 0.14em; color: #8A8E96; font-weight: 500; }
.drop-readout { font-size: 34px; font-weight: 500; font-variant-numeric: tabular-nums; }
.drop-readout span { color: #8A8E96; font-weight: 400; margin-left: 2px; }
.drop-stage { position: relative; width: 100%; aspect-ratio: 640 / 196; margin: 18px 0; touch-action: none; outline: none; }
.drop-canvas { width: 100%; height: 100%; display: block; pointer-events: none; }
.drop-name { font-size: 20px; font-weight: 500; letter-spacing: -0.03em; }
.drop-no { font-size: 12px; color: #8A8E96; }
</style>
