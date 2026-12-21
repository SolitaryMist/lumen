// Lumen 023 · Frost — a hold-to-confirm button under a thin layer of frost.
// Idle: Voronoi crystal frost covers a deep charcoal glass button. Press and hold: one amber heat core at the press point
// spreads warmth, the frost retreats along the crystal boundaries, and after 1.40 s the button clears and unlocks.
// Release early: the heat goes out in 180 ms and the frost grows back from the outer edge in about 0.55 s.

// ---------- constants (023 design spec) ----------
export const LAND = {
  bw: 720, bh: 432, br: 28, edge: 28,
  panel: { x: 52, y: 76, w: 616, h: 260, r: 22 },
  btn: { cx: 360, cy: 206, w: 340, h: 96, r: 22 },
  halo: 12,
};
// portrait card for phones held upright and for the 4:5 card: taller body, larger hold target
export const PORT = {
  bw: 360, bh: 450, br: 24, edge: 24,
  panel: { x: 18, y: 84, w: 324, h: 262, r: 20 },
  btn: { cx: 180, cy: 215, w: 281, h: 118, r: 26 },
  halo: 12,
};
export const COLOR = {
  page: '#0B0B0C', body: '#16171A',
  panelTop: '#13161B', panelBot: '#0E1014',
  glass: '#1C1F26', text: '#E8E6E1', muted: '#8A8A8A', status: '#4B4E54',
  frost: [220, 230, 242], amber: [255, 181, 71],
};
export const HOLD = { confirm: 1.4, heatOut: 0.18, refrost: 0.55, unlockedHold: 1.8, reset: 1.4, sweep: 0.26 };
export const DPR_MAX = 1.75;
export const LOOP = 7.5;
// ?demo script: [time, action, x, y] in body units; x,y only for 'down'
export const DEMO = [
  [0.50, 'down', 360, 206],
  [1.35, 'up'],
  [2.40, 'down', 360, 206],
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (e0, e1, x) => { const c = clamp((x - e0) / (e1 - e0), 0, 1); return c * c * (3 - 2 * c); };
const mod = (a, b) => ((a % b) + b) % b;
const sndRnd = xorshift(0x0230);
function xorshift(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 * 2 - 1; }; }

// ---------- shaders ----------
const VS = 'attribute vec2 a;varying vec2 v;void main(){v=a*0.5+0.5;gl_Position=vec4(a,0.0,1.0);}';
const FS = [
'precision highp float;',
'float sstep(float a,float b,float x){float c=clamp((x-a)/(b-a),0.0,1.0);return c*c*(3.0-2.0*c);}',
'varying vec2 v;',
'uniform sampler2D uTex;',
'uniform vec2 uSize;',   // canvas size in device px
'uniform float uK;',     // device px per body unit
'uniform float uHalo;',  // halo in device px
'uniform vec2 uBtn;',    // button size in device px
'uniform float uRad;',
'uniform vec2 uSrc;',    // heat source, device px, canvas space (y down)
'uniform float uHeat;',  // heat front, 0..~1.5
'uniform float uRef;',   // refrost progress 0..1 (1 = fully frosted)
'uniform float uMode;',  // 0 melting/idle, 1 refrosting from outer edge, 2 resetting from corners, 3 clear
'uniform float uAmber;', // heat core strength
'uniform float uIdle;',  // idle micro dot
'uniform float uSweep;', // confirm sweep -1..2
'uniform float uSeed;',
'uniform float uRimK;',
'uniform float uRed;',
'vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}',
'float h1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*24634.6345);}',
'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);float a=h1(i),b=h1(i+vec2(1.0,0.0)),c=h1(i+vec2(0.0,1.0)),d=h1(i+vec2(1.0,1.0));return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}',
'float fbm(vec2 p){return 0.62*noise(p)+0.38*noise(p*1.9+3.1);}',
// returns (F1, F2-F1, cell id)
'vec3 voro(vec2 p){vec2 n=floor(p),f=fract(p);float f1=8.0,f2=8.0,id=0.0;for(int j=-1;j<=1;j++){for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=h2(n+g);vec2 r=g+o-f;float d=dot(r,r);if(d<f1){f2=f1;f1=d;id=h1(n+g+5.3);}else if(d<f2){f2=d;}}}return vec3(sqrt(f1),sqrt(f2)-sqrt(f1),id);}',
'float rbox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;}',
'void main(){',
'  vec2 px=vec2(v.x,1.0-v.y)*uSize;',            // y down
'  vec2 bu=uBtn*0.5;',
'  vec2 c=px-uHalo-bu;',                          // centred on button, device px
'  vec2 q=c/uK;',                                 // body units
'  float sd=rbox(c,bu,uRad);',                    // <0 inside button
'  float inside=1.0-sstep(-0.75,0.75,sd);',
'  // frost height field: large cells (~24u) set melt order, fine crystals (~6u) set the matte grain',
'  vec3 big=voro(q/24.0+uSeed);',
'  vec3 fine=voro(q/10.0+uSeed*1.7+11.0);',
'  float edgeBig=sstep(0.0,0.16,big.y);',
'  float edgeFine=sstep(0.0,0.22,fine.y);',
'  float hC=clamp(0.18+0.46*edgeBig+0.2*(big.x)+0.16*edgeFine*fine.x+0.12*(fbm(q/9.0)-0.5),0.0,1.0);',
'  // distance from the heat source, normalised so the farthest button corner is 1',
'  vec2 s=uSrc-uHalo-bu;',
'  float far=0.0;for(int j=0;j<2;j++){for(int i=0;i<2;i++){vec2 k=vec2(i==0?-bu.x:bu.x,j==0?-bu.y:bu.y);far=max(far,length(k-s));}}',
'  float dist=length(c-s)/max(far,1.0);',
'  float melt=sstep(hC-0.14,hC+0.04,uHeat-dist*1.02);',
'  float redMelt=sstep(0.0,1.0,(uHeat/1.36)*1.25-0.12-0.18*hC);',
'  if(uRed>0.5){melt=redMelt;}',
'  if(uMode>0.5&&uMode<1.5){',
'    float m2=sstep(hC-0.14,hC+0.04,uHeat-dist*1.02);',            // melted mask at the moment of release
'    float front=(1.0-uRef)*1.2-0.12;',                              // frost front travels from the outer edge inward
'    float again=sstep(front-0.07,front+0.12,(1.0-dist)+0.16*(hC-0.5)+0.06*(fine.x-0.5));', // 1 = not yet reached by the front
'    float veil=sstep(0.0,0.55,uRef)*(0.62+0.2*hC);',                                       // thin new frost over the open area
'    melt=m2*again*(1.0-veil);',
'    if(uRed>0.5){melt=sstep(hC-0.14,hC+0.04,uHeat-dist*1.02)*(1.0-sstep(0.0,1.0,uRef));}',
'  }',
'  if(uMode>1.5&&uMode<2.5){',
'    // reset: frost creeps in from the four corners toward the centre',
'    vec2 cn=abs(c)/bu;float fromCorner=length(vec2(1.0)-cn)/1.4142;',  // 0 at corner, 1 at centre
'    float g=uRef*1.35;',
'    float fr=sstep(hC*0.3-0.16,hC*0.3+0.2,g-fromCorner);',
'    float rveil=sstep(0.0,0.28,uRef)*(1.0-sstep(0.62,1.0,uRef))*(0.5+0.22*hC);',
'    melt=(1.0-fr)*(1.0-rveil);',
'    if(uRed>0.5){melt=1.0-sstep(0.0,1.0,uRef);}',
'  }',
'  if(uMode>2.5){melt=1.0;}',
'  float frost=1.0-melt;',
'  // halo outside the button: only faint frost bloom',
'  float rimOut=(1.0-inside)*sstep(2.0*uK,0.4*uK,sd)*(0.35+0.65*(1.0-edgeFine))*(0.5+0.5*fine.x);',
'  // frost colour and matte',
'  float grain=fbm(q/4.5);',
'  float alpha=mix(0.38,0.58,clamp(0.45*grain+0.35*(1.0-edgeBig)+0.3*fine.x,0.0,1.0));',
'  float border=(1.0-edgeBig)*0.7+(1.0-edgeFine)*0.25;',
'  alpha=clamp(alpha+border*0.08,0.0,0.66);',
'  alpha*=frost;',
'  vec3 frostCol=vec3(0.8471,0.8941,0.9490);',
'  frostCol*=0.88+0.12*grain+0.06*(1.0-edgeFine)+0.08*border;',
'  // 5-tap refraction of the button beneath',
'  vec2 nrm=vec2(fbm(q/5.0+1.3)-0.5,fbm(q/5.0+8.1)-0.5);',
'  vec2 o=(2.2*uK)*nrm*2.0*frost;',
'  vec2 uv=vec2(px.x,uSize.y-px.y)/uSize;',
'  vec2 t=vec2(1.0)/uSize;',
'  vec3 base=texture2D(uTex,uv).rgb*0.36;',
'  base+=texture2D(uTex,uv+vec2(o.x,o.y)*t).rgb*0.16;',
'  base+=texture2D(uTex,uv-vec2(o.x,o.y)*t).rgb*0.16;',
'  base+=texture2D(uTex,uv+vec2(o.y,-o.x)*t).rgb*0.16;',
'  base+=texture2D(uTex,uv-vec2(o.y,-o.x)*t).rgb*0.16;',
'  vec3 clear=texture2D(uTex,uv).rgb;',
'  vec3 under=mix(clear,base,frost);',
'  // melting front: narrow band where melt in [0.15,0.85], with faint chromatic offset',
'  float band=sstep(0.15,0.4,melt)*(1.0-sstep(0.6,0.85,melt));',
'  band*=sstep(0.001,0.02,uHeat);',
'  if(uMode>0.5&&uMode<1.5){band=sstep(0.2,0.5,melt)*(1.0-sstep(0.55,0.9,melt))*0.45;}',
'  if(uMode>1.5&&uMode<2.5){band=sstep(0.12,0.45,frost)*(1.0-sstep(0.55,0.92,frost))*0.14;}',
'  band*=uRimK;',,
'  float ch=1.2*uK;',
'  vec2 dir=normalize(c-s+vec2(0.001));',
'  float mR=texture2D(uTex,uv).r;',
'  vec3 rim=vec3(0.93,0.96,1.0)*band*(0.55+0.35*(1.0-edgeBig));',
'  rim.r+=band*0.08*(texture2D(uTex,uv+dir*ch*t).r-mR)*4.0;',
'  rim.b-=band*0.05*(texture2D(uTex,uv-dir*ch*t).b-mR)*4.0;',
'  vec3 amber=vec3(1.0,0.7098,0.2784);',
'  float dSrc=length(c-s);',
'  rim+=amber*band*0.22*exp(-dSrc/(70.0*uK));',
'  // composite frost',
'  float a=alpha*inside+rimOut*frost*0.7;',
'  vec3 col=mix(under,frostCol,clamp(a,0.0,0.92));',
'  col+=rim*inside;',
'  // amber heat core (alpha <= 0.38) and idle micro dot',
'  float core=exp(-dSrc*dSrc/(2.0*pow(26.0*uK,2.0)));',
'  float coreIn=exp(-dSrc*dSrc/(2.0*pow(7.0*uK,2.0)));',
'  col+=amber*(0.30*core*uAmber+0.04*coreIn*uAmber)*inside;',
'  float idleHint=exp(-dot(c-vec2(0.0,26.0*uK),c-vec2(0.0,26.0*uK))/(2.0*pow(60.0*uK,2.0)));',
'  col+=amber*0.035*idleHint*uIdle*inside;',
'  // confirm sweep along the inner edge',
'  if(uSweep>-0.5){',
'    float sx=(c.x/bu.x)*0.5+0.5;',
'    float sw=exp(-pow((sx-uSweep)/0.16,2.0));',
'    float rimIn=sstep(-7.0*uK,-1.5*uK,sd)*inside;',
'    col+=amber*sw*rimIn*0.7;',
'    col+=amber*sw*inside*0.06;',
'  }',
'  gl_FragColor=vec4(col,1.0);',
'}'].join('\n');

// ---------- mount ----------
export function mountFrost(host, opts = {}) {
  const still = !!(opts.og || opts.card), recQ = !!opts.rec, demoQ = !!opts.demo || recQ;
  const reduced = !still && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const soundBtn = opts.soundEl;
  const offs = []; const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); offs[offs.length] = () => el.removeEventListener(ev, fn, o); };
  host.innerHTML = '';
  let fontReady = Promise.resolve();
  try { if (document.fonts && document.fonts.load) fontReady = document.fonts.load('500 15px "Inter Var"').catch(() => {}); } catch (e) {}

  const css = document.createElement('style');
  css.textContent =
    '.fr{position:absolute;inset:0;font-family:"Inter Var",ui-sans-serif,system-ui,sans-serif;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity 160ms linear}' +
    '.fr.fr-in{opacity:1}' +
    '.fr-body{position:absolute;box-sizing:border-box;background-color:' + COLOR.body + ';' +
      'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(0,0,0,.6),0 24px 48px -18px rgba(0,0,0,.7),0 2px 6px rgba(0,0,0,.4)}' +
    '.fr-panel{position:absolute;overflow:hidden;background:linear-gradient(180deg,' + COLOR.panelTop + ' 0%,' + COLOR.panelBot + ' 100%)}' +
    '.fr-panel::after{content:"";position:absolute;inset:0;background:radial-gradient(60% 70% at 50% 50%,rgba(170,195,225,.045),transparent 70%);pointer-events:none}' +
    '.fr-btn{position:absolute;margin:0;padding:0;border:0;background:transparent;outline:none;border-radius:inherit}' +
    '.fr-frost{position:absolute;pointer-events:none;display:block}' +
    '.fr-t{position:absolute;white-space:nowrap;line-height:1;pointer-events:none;font-feature-settings:"tnum" 1}' +
    '.fr-brand{font-size:13px;font-weight:600;letter-spacing:.12em;color:' + COLOR.muted + '}' +
    '.fr-name{font-weight:500;letter-spacing:-0.03em;color:' + COLOR.text + '}' +
    '.fr-no{font-size:13px;color:' + COLOR.muted + '}' +
    '.fr-status{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:' + COLOR.status + '}' +
    '.fr-ring{position:absolute;box-shadow:0 0 0 2px rgba(232,230,225,.6);opacity:0;pointer-events:none}' +
    '.fr-btn:focus-visible + .fr-frost + .fr-ring{opacity:1}' +
    '.fr-hint{position:absolute;left:50%;transform:translateX(-50%);font-size:13px;line-height:1;color:' + COLOR.muted + ';white-space:nowrap;transition:opacity 300ms ease;pointer-events:none}' +
    'body.og .fr-hint{display:none}';
  host.appendChild(css);
  const root = document.createElement('div'); root.className = 'fr';
  const mk = (cls, parent, txt, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; if (txt) e.textContent = txt; (parent || root).appendChild(e); return e; };
  const body = mk('fr-body');
  const panel = mk('fr-panel', body);
  const btn = mk('fr-btn', panel, '', 'button');
  btn.type = 'button'; btn.setAttribute('aria-label', 'Hold to unlock');
  const canvas = document.createElement('canvas'); canvas.className = 'fr-frost'; canvas.setAttribute('aria-hidden', 'true'); panel.appendChild(canvas);
  const ring = mk('fr-ring', panel);
  const lab = document.createElement('canvas'); lab.className = 'fr-frost fr-label'; lab.setAttribute('aria-hidden', 'true'); panel.appendChild(lab);
  const brand = mk('fr-t fr-brand', body, 'LUMEN'), name = mk('fr-t fr-name', body, 'Frost'), no = mk('fr-t fr-no', body, 'N\u00BA 023');
  const status = mk('fr-status', body);
  const live = mk('sr', root, ''); live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
  const hint = mk('fr-hint', root, 'Press and hold to melt the frost');
  host.appendChild(root);

  function grainURL(size, alpha, seed) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), r = xorshift(seed);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() > 0 ? 255 : 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.round(255 * alpha * Math.abs(r())); }
    x.putImageData(im, 0, 0); return c.toDataURL();
  }
  const grain = grainURL(128, 0.03, 0x21);
  if (opts.page) { document.documentElement.style.background = COLOR.page + ' url(' + grain + ')'; document.body.style.background = 'transparent'; }
  body.style.backgroundImage = 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, transparent 42%), linear-gradient(115deg, transparent 20%, rgba(255,255,255,0.03) 34%, transparent 48%), radial-gradient(120% 120% at 100% 100%, rgba(0,0,0,.25), transparent 60%), url(' + grain + ')';

  // ---------- layout ----------
  let u = 1, dpr = 1, top = 0, left = 0;
  const BASE = 0.864;
  let Ly = LAND, B = LAND.btn, H = LAND.halo, P = LAND.panel;
  function layout() {
    const vw = host.clientWidth || innerWidth, vh = host.clientHeight || innerHeight;
    const portrait = (vw < 600 && vh > vw) || !!opts.card;
    Ly = portrait ? PORT : LAND; B = Ly.btn; H = Ly.halo; P = Ly.panel;
    u = portrait ? Math.min((vh * 0.82) / Ly.bh, (vw - 24) / Ly.bw) : Math.min((vh * 0.8) / Ly.bh, (vw * 0.92) / Ly.bw);
    dpr = Math.min(DPR_MAX, devicePixelRatio || 1);
    const bw = Ly.bw * u, bh = Ly.bh * u; left = (vw - bw) / 2; top = (vh - bh) / 2;
    Object.assign(body.style, { left: left + 'px', top: top + 'px', width: bw + 'px', height: bh + 'px', borderRadius: Ly.br * u + 'px', backgroundSize: 'auto, auto, auto, 128px 128px' });
    Object.assign(panel.style, { left: P.x * u + 'px', top: P.y * u + 'px', width: P.w * u + 'px', height: P.h * u + 'px', borderRadius: P.r * u + 'px' });
    const bx = (B.cx - B.w / 2 - P.x) * u, by = (B.cy - B.h / 2 - P.y) * u;
    Object.assign(btn.style, { left: bx + 'px', top: by + 'px', width: B.w * u + 'px', height: B.h * u + 'px', borderRadius: B.r * u + 'px' });
    Object.assign(canvas.style, { left: bx - H * u + 'px', top: by - H * u + 'px', width: (B.w + 2 * H) * u + 'px', height: (B.h + 2 * H) * u + 'px' });
    Object.assign(lab.style, { left: bx - H * u + 'px', top: by - H * u + 'px', width: (B.w + 2 * H) * u + 'px', height: (B.h + 2 * H) * u + 'px' });
    lab.width = canvas.width; lab.height = canvas.height;
    Object.assign(ring.style, { left: bx - 4 + 'px', top: by - 4 + 'px', width: B.w * u + 8 + 'px', height: B.h * u + 8 + 'px', borderRadius: (B.r * u + 4) + 'px' });
    canvas.width = Math.round((B.w + 2 * H) * u * dpr); canvas.height = Math.round((B.h + 2 * H) * u * dpr);
    const e = Ly.edge;
    brand.style.left = e * u + 'px'; brand.style.top = e * u + 'px';
    const nfs = clamp(32 * u, 22, 32);
    name.style.fontSize = nfs + 'px'; name.style.left = e * u + 'px'; name.style.top = (Ly.bh - e) * u - BASE * nfs + 'px';
    no.style.right = e * u + 'px'; no.style.left = 'auto'; no.style.top = ((Ly.bh - e) * u - BASE * 13) + 'px';
    const nw = name.getBoundingClientRect().width;
    status.style.left = (e * u + nw + 14 * u) + 'px'; status.style.top = ((Ly.bh - e - 11) * u) + 'px';
    hint.style.top = (top + bh + 24) + 'px';
    paintButton();
    paintLabel();
    if (gl) uploadTex();
    render();
  }

  // ---------- button texture (2D) ----------
  const tex = document.createElement('canvas');
  let labelState = 'hold';
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function lock(g, x, y, s, open, color) {
    // s = icon box; filled shapes only
    g.save(); g.translate(x, y); g.scale(s / 18, s / 18);
    g.fillStyle = color;
    // shackle
    g.beginPath();
    if (!open) { g.arc(9, 7.2, 4.2, Math.PI, 0); g.lineTo(13.2, 9); g.lineTo(11.4, 9); g.lineTo(11.4, 7.2); g.arc(9, 7.2, 2.4, 0, Math.PI, true); g.lineTo(6.6, 9); g.lineTo(4.8, 9); }
    else { g.arc(11.2, 6.4, 4.2, Math.PI, 0); g.lineTo(15.4, 9.2); g.lineTo(13.6, 9.2); g.lineTo(13.6, 6.4); g.arc(11.2, 6.4, 2.4, 0, Math.PI, true); g.lineTo(8.8, 7.4); g.lineTo(7.0, 7.4); }
    g.closePath(); g.fill();
    rr(g, 3.2, 8.4, 11.6, 8.2, 2); g.fill();
    g.fillStyle = COLOR.glass; g.beginPath(); g.arc(9, 12.2, 1.25, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function paintButton() {
    const k = u * dpr;
    tex.width = canvas.width; tex.height = canvas.height;
    const g = tex.getContext('2d');
    // panel gradient behind the halo
    const panelTopPx = (P.y) , cyTop = B.cy - B.h / 2 - H; // body units at canvas top
    const grd = g.createLinearGradient(0, (P.y - cyTop) * k, 0, (P.y + P.h - cyTop) * k);
    grd.addColorStop(0, COLOR.panelTop); grd.addColorStop(1, COLOR.panelBot);
    g.fillStyle = grd; g.fillRect(0, 0, tex.width, tex.height);
    const bx = H * k, by = H * k, bw = B.w * k, bh = B.h * k;
    // drop shade
    g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14 * k; g.shadowOffsetY = 6 * k;
    rr(g, bx, by, bw, bh, B.r * k); g.fillStyle = COLOR.glass; g.fill(); g.restore();
    // glass face: faint top light, brushed lines
    g.save(); rr(g, bx, by, bw, bh, B.r * k); g.clip();
    const fg = g.createLinearGradient(0, by, 0, by + bh); fg.addColorStop(0, '#22262E'); fg.addColorStop(0.5, COLOR.glass); fg.addColorStop(1, '#181A20');
    g.fillStyle = fg; g.fillRect(bx, by, bw, bh);
    g.fillStyle = 'rgba(255,255,255,.018)';
    for (let y = by; y < by + bh; y += 2 * k) g.fillRect(bx, y, bw, 0.6 * k);
    g.restore();
    // inner edge highlight
    g.fillStyle = 'rgba(255,255,255,.09)'; rr(g, bx, by, bw, bh, B.r * k); rr(g, bx + k, by + k, bw - 2 * k, bh - 2 * k, B.r * k - k); g.fill('evenodd');
    // icon + label
    const unlocked = labelState === 'unlocked';
    const label = unlocked ? 'UNLOCKED' : 'HOLD TO UNLOCK';
    const fs = 15 * u * dpr / Math.max(u, 0.0001) * u; // 15u? spec says 15px at u=1 -> scale with u
    g.font = '500 ' + (15 * u * dpr) + 'px "Inter Var", ui-sans-serif, system-ui, sans-serif';
    try { g.letterSpacing = (15 * u * dpr * 0.08) + 'px'; } catch (e) {}
    const tw = g.measureText(label).width;
    const icon = 18 * k, gap = 12 * k;
    const total = icon + gap + tw;
    const x0 = bx + (bw - total) / 2, yc = by + bh / 2;
  }

  function paintLabel() {
    const k = u * dpr;
    if (lab.width !== canvas.width || lab.height !== canvas.height) { lab.width = canvas.width; lab.height = canvas.height; }
    const g = lab.getContext('2d'); g.clearRect(0, 0, lab.width, lab.height);
    const bx = H * k, by = H * k, bw = B.w * k, bh = B.h * k;
    const unlocked = labelState === 'unlocked';
    const label = unlocked ? 'UNLOCKED' : 'HOLD TO UNLOCK';
    g.font = '500 ' + (15 * u * dpr) + 'px "Inter Var", ui-sans-serif, system-ui, sans-serif';
    try { g.letterSpacing = (15 * u * dpr * 0.08) + 'px'; } catch (e) {}
    const tw = g.measureText(label).width;
    const icon = 18 * k, gap = 12 * k;
    const total = icon + gap + tw;
    const x0 = bx + (bw - total) / 2, yc = by + bh / 2;
    g.save(); rr(g, bx, by, bw, bh, B.r * k); g.clip();
    if (!unlocked) {
      g.save(); g.filter = 'blur(' + (3.2 * k) + 'px)'; g.globalAlpha = 0.95;
      for (let i = 0; i < 4; i++) {
        lock(g, x0, yc - icon / 2, icon, unlocked, '#0B0D10');
        g.fillStyle = '#0B0D10'; g.textBaseline = 'middle'; g.fillText(label, x0 + icon + gap, yc + 0.5 * k);
      }
      g.restore();
    }
    lock(g, x0, yc - icon / 2, icon, unlocked, unlocked ? '#E8E6E1' : '#E3E6EA');
    g.fillStyle = COLOR.text; g.textBaseline = 'middle'; g.fillText(label, x0 + icon + gap, yc + 0.5 * k);
    g.restore();
  }

  // ---------- GL ----------
  let gl = null, prog = null, uni = {}, texGL = null, fallback = null;
  function initGL() {
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true }) || canvas.getContext('experimental-webgl');
    } catch (e) { gl = null; }
    if (!gl) return false;
    try {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const n of ['uTex', 'uSize', 'uK', 'uHalo', 'uBtn', 'uRad', 'uSrc', 'uHeat', 'uRef', 'uMode', 'uAmber', 'uIdle', 'uSweep', 'uSeed', 'uRimK', 'uRed']) uni[n] = gl.getUniformLocation(prog, n);
      texGL = gl.createTexture();
      return true;
    } catch (e) { console.warn('frost: shader unavailable, using 2D fallback', e.message); gl = null; return false; }
  }
  function uploadTex() {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, texGL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // ---------- state ----------
  const S = {
    t: 0, phase: 'idle', holdT: 0, held: false, src: [B.cx, B.cy],
    heat: 0, heatAtRelease: 0, amber: 0, releaseT: 0, unlockedT: 0, resetT: 0,
    refFrom: 0, demo: demoQ, demoT: 0, nextDemo: 0, crackleAt: 0, lastMelt: 0,
  };
  function setLabel(s) { if (labelState !== s) { labelState = s; paintButton(); uploadTex(); paintLabel(); } }
  function announce(s) { live.textContent = s; }

  function heatFront(p) { return 1.36 * Math.pow(clamp(p, 0, 1), 0.8); }

  function press(x, y, kind) {
    if (S.phase === 'unlocked' || S.phase === 'reset') { if (S.phase === 'unlocked') startReset(); return; }
    if (S.held) return;
    S.held = true; S.src = [x, y];
    if (S.phase === 'refrost') { S.holdT = 0; } else if (S.phase !== 'holding') S.holdT = 0;
    S.phase = 'holding';
    hum(true); announce('Melting');
  }
  function release() {
    if (!S.held) return;
    S.held = false;
    if (S.phase === 'holding') { S.phase = 'refrost'; S.releaseT = 0; S.heatAtRelease = S.heat; hum(false); refrostSound(); announce('Released early, frost returning'); }
  }
  function unlock() {
    S.phase = 'unlocked'; S.held = false; S.unlockedT = 0; hum(false); chime(); setLabel('unlocked'); announce('Unlocked');
  }
  function startReset() { if (S.phase !== 'unlocked') return; S.phase = 'reset'; S.resetT = 0; refrostSound(); setLabel('hold'); announce('Frost returning'); }

  function advance(dt) {
    S.t += dt;
    if (S.phase === 'holding') {
      S.holdT += dt; S.heat = heatFront(S.holdT / HOLD.confirm);
      S.amber += (1 - S.amber) * Math.min(1, dt / 0.08);
      if (S.holdT >= HOLD.confirm) unlock();
      else if (!S.demo || soundDemo) crackleTick(dt);
    } else if (S.phase === 'refrost') {
      S.releaseT += dt;
      S.amber *= Math.exp(-dt / (HOLD.heatOut / 3));
      S.heat = S.heatAtRelease;
      if (S.releaseT >= HOLD.refrost) { S.phase = 'idle'; S.heat = 0; S.amber = 0; }
    } else if (S.phase === 'unlocked') {
      S.unlockedT += dt; S.amber *= Math.exp(-dt / 0.12);
      if (S.unlockedT >= HOLD.unlockedHold && !S.demo) startReset();
    } else if (S.phase === 'reset') {
      S.resetT += dt;
      if (S.resetT >= HOLD.reset) { S.phase = 'idle'; S.heat = 0; }
    }
  }

  // demo timeline
  let soundDemo = false, demoIdx = 0, demoCycle = -1;
  function resetAll() { S.phase = 'idle'; S.held = false; S.heat = 0; S.amber = 0; S.holdT = 0; S.releaseT = 0; S.unlockedT = 0; S.resetT = 0; setLabel('hold'); }
  // fixed-step demo clock: the loop time only advances in 1/240 s steps, so every cycle is identical
  const STEP = 1 / 240;
  let demoAcc = 0;
  function demoAdvance(dt) {
    demoAcc += dt;
    while (demoAcc >= STEP) { demoAcc -= STEP; demoStep(STEP); }
  }
  function demoStep(dt) {
    const prev = S.demoT; S.demoT = mod(S.demoT + dt, LOOP);
    if (S.demoT < prev || S.demoT < 1e-9) { demoIdx = 0; resetAll(); S.demoT = S.demoT < 1e-9 ? 0 : S.demoT; }
    while (demoIdx < DEMO.length && DEMO[demoIdx][0] <= S.demoT) {
      const ev = DEMO[demoIdx];
      if (ev[1] === 'down') { if (S.phase === 'refrost' || S.phase === 'idle') press(B.cx, B.cy, 'demo'); }
      else release();
      demoIdx++;
    }
    if (prev < 5.60 && S.demoT >= 5.60 && S.phase === 'unlocked') startReset();
    advance(dt);
  }

  // ---------- render ----------
  function uniforms() {
    let mode = 0, ref = 0, heat = S.heat, idle = 0, sweep = -1;
    if (S.phase === 'idle') { idle = 1; heat = 0; }
    else if (S.phase === 'refrost') { mode = 1; ref = clamp(S.releaseT / HOLD.refrost, 0, 1); ref = ref * ref * (3 - 2 * ref); }
    else if (S.phase === 'unlocked') { mode = 3; const s = S.unlockedT / HOLD.sweep; if (s < 1 && !reduced) sweep = -0.3 + 1.6 * s; }
    else if (S.phase === 'reset') { mode = 2; ref = clamp(S.resetT / HOLD.reset, 0, 1); }
    else if (S.phase === 'holding' && S.holdT < 0.001) idle = 0;
    return { mode, ref, heat, idle, sweep };
  }
  function render() {
    const U2 = uniforms();
    if (gl) {
      const k = canvas.width / (B.w + 2 * H);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.uniform1i(uni.uTex, 0);
      gl.uniform2f(uni.uSize, canvas.width, canvas.height);
      gl.uniform1f(uni.uK, k);
      gl.uniform1f(uni.uHalo, H * k);
      gl.uniform2f(uni.uBtn, B.w * k, B.h * k);
      gl.uniform1f(uni.uRad, B.r * k);
      const sx = (S.src[0] - (B.cx - B.w / 2 - H)) * k, sy = (S.src[1] - (B.cy - B.h / 2 - H)) * k;
      gl.uniform2f(uni.uSrc, sx, sy);
      gl.uniform1f(uni.uHeat, U2.heat); gl.uniform1f(uni.uRef, U2.ref); gl.uniform1f(uni.uMode, U2.mode);
      gl.uniform1f(uni.uAmber, S.amber); gl.uniform1f(uni.uIdle, U2.idle * (1 - S.amber)); gl.uniform1f(uni.uSweep, U2.sweep);
      gl.uniform1f(uni.uSeed, 2.1);
      gl.uniform1f(uni.uRimK, reduced ? 0.35 : 1);
      gl.uniform1f(uni.uRed, reduced ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else renderFallback(U2);
  }
  // 2D fallback: pre-baked frost with Voronoi crystal borders; melting clears cells whose centre is reached by the heat front
  let fbTex = null, fbCells = null, fbKey = '';
  function bakeFallback(k) {
    const W = canvas.width, Hh = canvas.height, key = W + 'x' + Hh;
    if (fbKey === key) return;
    fbKey = key;
    const cell = 22 * k;                       // crystal size in device px (>= 3 px periods on screen)
    const cols = Math.ceil(W / cell) + 2, rows = Math.ceil(Hh / cell) + 2;
    const rnd = xorshift(0x023);
    const pts = [];
    for (let j = -1; j < rows; j++) for (let i = -1; i < cols; i++) pts[pts.length] = [(i + 0.5 + 0.36 * rnd()) * cell, (j + 0.5 + 0.36 * rnd()) * cell, 0.5 + 0.5 * Math.abs(rnd())];
    const id = new Int32Array(W * Hh), hgt = new Float32Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      let bd = 1e9, bi = 0;
      for (let n = 0; n < pts.length; n++) { const dx = pts[n][0] - x, dy = pts[n][1] - y; const d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = n; } }
      id[y * W + x] = bi; hgt[y * W + x] = pts[bi][2];
    }
    fbCells = pts;
    fbTex = document.createElement('canvas'); fbTex.width = W; fbTex.height = Hh;
    const f = fbTex.getContext('2d'), img = f.createImageData(W, Hh), d = img.data;
    const grain = xorshift(0x23);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const o = y * W + x, me = id[o];
      const edge = (x + 1 < W && id[o + 1] !== me) || (y + 1 < Hh && id[o + W] !== me);
      const n = Math.abs(grain());
      d[o * 4] = 220; d[o * 4 + 1] = 230; d[o * 4 + 2] = 242;
      d[o * 4 + 3] = edge ? 225 : Math.round(255 * (0.46 + 0.16 * hgt[o] + 0.08 * n));
    }
    f.putImageData(img, 0, 0);
    f.globalCompositeOperation = 'destination-in';
    rr(f, H * k, H * k, B.w * k, B.h * k, B.r * k); f.fill();
    // per-cell threshold: cells near the source melt first, crystal borders first
    fbCells = pts.map(q => ({ x: q[0], y: q[1], h: q[2] }));
  }
  function renderFallback(U2) {
    const g = canvas.getContext('2d'); if (!g) return;
    const k = canvas.width / (B.w + 2 * H);
    bakeFallback(k);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(tex, 0, 0);
    if (!fallback) fallback = document.createElement('canvas');
    fallback.width = canvas.width; fallback.height = canvas.height;
    const f = fallback.getContext('2d');
    f.drawImage(fbTex, 0, 0);
    const sx = (S.src[0] - (B.cx - B.w / 2 - H)) * k, sy = (S.src[1] - (B.cy - B.h / 2 - H)) * k;
    let far = 1;
    for (const cx of [H * k, H * k + B.w * k]) for (const cy of [H * k, H * k + B.h * k]) far = Math.max(far, Math.hypot(cx - sx, cy - sy));
    const R = U2.heat / 1.36 * far;
    f.globalCompositeOperation = 'destination-out';
    if (U2.mode === 3) { f.fillStyle = 'rgba(0,0,0,1)'; f.fillRect(0, 0, fallback.width, fallback.height); }
    else if (U2.mode === 0 && U2.heat > 0) {
      const grd = f.createRadialGradient(sx, sy, 0, sx, sy, Math.max(1, R));
      grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.82, 'rgba(0,0,0,1)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = grd; f.beginPath(); f.arc(sx, sy, Math.max(1, R), 0, Math.PI * 2); f.fill();
    } else if (U2.mode === 1) {
      // melted area from release, veiled by returning frost, closed from the outer edge inward
      const Rr = S.heatAtRelease / 1.36 * far;
      f.globalCompositeOperation = 'source-over';
      const keep = document.createElement('canvas'); keep.width = fallback.width; keep.height = fallback.height;
      const kk = keep.getContext('2d'); kk.drawImage(fbTex, 0, 0);
      kk.globalCompositeOperation = 'destination-out';
      kk.fillStyle = 'rgba(0,0,0,1)'; kk.beginPath(); kk.arc(sx, sy, Math.max(1, Rr * 0.9), 0, Math.PI * 2); kk.fill();
      const veil = 0.62 * sstep(0, 0.55, U2.ref);
      f.clearRect(0, 0, fallback.width, fallback.height); f.drawImage(fbTex, 0, 0);
      f.save(); f.beginPath(); f.arc(sx, sy, Math.max(1, Rr * 0.9), 0, Math.PI * 2); f.clip();
      f.globalCompositeOperation = 'destination-out'; f.fillStyle = 'rgba(0,0,0,' + (1 - veil) * (1 - U2.ref) + ')'; f.fillRect(0, 0, fallback.width, fallback.height);
      f.restore();
      // front from outside: restore frost outside a shrinking radius
      const outer = Math.max(B.w, B.h) * k * (1.1 - 1.1 * U2.ref);
      f.globalCompositeOperation = 'source-over';
      f.save(); f.beginPath(); f.rect(0, 0, fallback.width, fallback.height); f.arc(B.w * k / 2 + H * k, B.h * k / 2 + H * k, Math.max(0.01, outer), 0, Math.PI * 2, true); f.clip('evenodd');
      f.drawImage(fbTex, 0, 0); f.restore();
    } else if (U2.mode === 2) {
      f.globalCompositeOperation = 'destination-out'; f.fillStyle = 'rgba(0,0,0,' + (1 - U2.ref) + ')'; f.fillRect(0, 0, fallback.width, fallback.height);
    }
    g.drawImage(fallback, 0, 0);
    if (S.amber > 0.01) { const grd = g.createRadialGradient(sx, sy, 0, sx, sy, 26 * k); grd.addColorStop(0, 'rgba(255,181,71,' + 0.34 * S.amber + ')'); grd.addColorStop(1, 'rgba(255,181,71,0)'); g.fillStyle = grd; g.fillRect(0, 0, canvas.width, canvas.height); }
  }

  // ---------- sound ----------
  let ctx = null, master = null, soundOn = true, humOsc = null, humGain = null, noiseBuf = null;
  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain(); master.gain.value = 0;
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -26.5; lim.knee.value = 2; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.1;
      // brickwall ceiling at -23 dBFS (sample-wise soft knee from -24.5 dBFS), catches any transient the compressor lets through
      const wall = ctx.createWaveShaper(); const N = 8192, curve = new Float32Array(N);
      const knee = Math.pow(10, -24.5 / 20), ceil = Math.pow(10, -23 / 20);
      for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); const y = a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)); curve[i] = Math.sign(x) * y; }
      wall.curve = curve; wall.oversample = '4x';
      master.connect(lim); lim.connect(wall); wall.connect(ctx.destination);
      // every new context starts silent and fades in over 80 ms, so device start-up transients never reach the output
      if (soundOn) master.gain.setTargetAtTime(0.85, ctx.currentTime + 0.01, 0.025);
      const n = Math.round(ctx.sampleRate * 1.0); noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate); const d = noiseBuf.getChannelData(0), r = xorshift(21);
      for (let i = 0; i < n; i++) d[i] = r();
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  const audible = () => ctx && ctx.state === 'running' && soundOn && !still;
  function crackle() {
    if (!audible()) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4500 + Math.abs(sndRnd()) * 4000; bp.Q.value = 3.5;
    const gn = ctx.createGain(); const peak = 0.0095 * (0.6 + Math.abs(sndRnd()) * 0.4);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(peak, t + 0.0015); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
    src.connect(bp); bp.connect(gn); gn.connect(master); src.start(t, Math.abs(sndRnd()) * 0.8); src.stop(t + 0.03);
  }
  let crackleNext = 0;
  function crackleTick(dt) { crackleNext -= dt; if (crackleNext <= 0) { crackle(); crackleNext = 0.09 + Math.abs(sndRnd()) * 0.07; } }
  function hum(start) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (start) {
      if (!audible()) return;
      if (humOsc) { try { humOsc.stop(); } catch (e) {} }
      humOsc = ctx.createOscillator(); humOsc.type = 'sine'; humOsc.frequency.setValueAtTime(140, t); humOsc.frequency.linearRampToValueAtTime(220, t + HOLD.confirm);
      humGain = ctx.createGain(); humGain.gain.value = 0; humGain.gain.setValueAtTime(0.0001, t); humGain.gain.linearRampToValueAtTime(0.012, t + 0.25);
      humOsc.connect(humGain); humGain.connect(master); humOsc.start(t);
    } else if (humOsc) { humGain.gain.cancelScheduledValues(t); humGain.gain.setTargetAtTime(0.0001, t, 0.05); try { humOsc.stop(t + 0.3); } catch (e) {} humOsc = null; }
  }
  function chime() {
    hum(false);
    if (!audible()) return;
    const t = ctx.currentTime + 0.005;
    for (const [f, a, d] of [[587.3, 0.0052, 0.65], [880, 0.0037, 0.6], [881.5, 0.0021, 0.6]]) {
      const o = ctx.createOscillator(); o.frequency.value = f; const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(a, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(master); o.start(t); o.stop(t + d + 0.05);
    }
  }
  function refrostSound() {
    if (!audible()) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(6000, t); bp.frequency.exponentialRampToValueAtTime(3000, t + 0.22);
    const gn = ctx.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(0.010, t + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    src.connect(bp); bp.connect(gn); gn.connect(master); src.start(t); src.stop(t + 0.25);
  }
  function setSound(v) {
    soundOn = v; if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', String(soundOn)); soundBtn.innerHTML = 'Sound <b>' + (soundOn ? 'On' : 'Off') + '</b>';
    if (master) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(soundOn ? 0.85 : 0, t, 0.02); }
    if (!soundOn) hum(false);
  }

  // ---------- input ----------
  let hinted = false, ptr = null, keyHeld = false;
  function firstGesture() { if (S.demo && !soundDemo) { soundDemo = true; } if (!hinted) { hinted = true; hint.style.opacity = '0'; } }
  const srcOf = e => { const r = body.getBoundingClientRect(); return [clamp((e.clientX - r.left) / u, B.cx - B.w / 2 + 8, B.cx + B.w / 2 - 8), clamp((e.clientY - r.top) / u, B.cy - B.h / 2 + 6, B.cy + B.h / 2 - 6)]; };
  function takeOver() { if (S.demo) { S.demo = false; } }
  if (!still) {
    if (soundBtn) on(soundBtn, 'click', () => { ensureAudio(); setSound(!soundOn); });
    on(btn, 'pointerdown', e => {
      if (e.button !== 0) return; e.preventDefault();
      ensureAudio(); firstGesture(); takeOver();
      const [x, y] = srcOf(e); ptr = e.pointerId;
      if (S.phase === 'unlocked') { startReset(); ptr = null; return; }
      press(x, y, 'pointer');
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      btn.focus({ preventScroll: true });
    });
    const up = e => { if (ptr !== e.pointerId) return; ptr = null; release(); };
    on(btn, 'pointerup', up); on(btn, 'pointercancel', up); on(btn, 'lostpointercapture', up);
    on(btn, 'keydown', e => {
      if (e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault();
      if (e.repeat || keyHeld) return; keyHeld = true;
      ensureAudio(); firstGesture(); takeOver();
      if (S.phase === 'unlocked') { startReset(); return; }
      press(B.cx, B.cy, 'key');
    });
    on(btn, 'keyup', e => { if (e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); keyHeld = false; release(); });
    on(btn, 'blur', () => { keyHeld = false; release(); });
    on(btn, 'contextmenu', e => e.preventDefault());
    on(window, 'resize', () => layout());
  }

  // ---------- loop ----------
  let raf = 0, lastNow = 0, frames = 0, fpsT = 0, fps = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000); lastNow = now;
    if (S.demo) demoAdvance(dt); else advance(dt);
    render();
    frames++; if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
    raf = requestAnimationFrame(frame);
  }

  const start = () => {
    initGL();
    layout();
    if (gl) uploadTex();
    root.classList.add('fr-in');
    render();
    if (!still) { lastNow = fpsT = performance.now(); raf = requestAnimationFrame(frame); }
    window.__frostReady = true;
  };
  let alive = true, readyRes; const ready = new Promise(r => { readyRes = r; });
  fontReady.then(() => { if (!alive) return; start(); readyRes(api); });

  function pose(t) {
    const tt = mod(t, LOOP);
    demoIdx = 0; resetAll(); S.demoT = 0; demoAcc = 0; S.demo = true;
    const n = Math.round(tt / STEP);
    for (let i = 0; i < n; i++) demoStep(STEP);
    S.demoT = tt < 1e-9 || Math.abs(tt - LOOP) < 1e-9 ? 0 : S.demoT;
    render();
    return { t: S.demoT, phase: S.phase };
  }


  // ---------- offline soundtrack of one 7.5 s demo loop (for ?rec capture) ----------
  async function renderLoopAudio(sampleRate = 48000) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OAC(2, Math.round(LOOP * sampleRate), sampleRate);
    const master = oc.createGain(); master.gain.value = 1;
    const lim = oc.createDynamicsCompressor(); lim.threshold.value = -26.5; lim.knee.value = 2; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.1;
    const wall = oc.createWaveShaper(); const N = 8192, curve = new Float32Array(N);
    const knee = Math.pow(10, -24.5 / 20), ceil = Math.pow(10, -23 / 20);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); const y = a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)); curve[i] = Math.sign(x) * y; }
    wall.curve = curve; wall.oversample = '4x';
    master.connect(lim); lim.connect(wall); wall.connect(oc.destination);
    const fade = oc.createGain(); fade.gain.value = 0.85; master.connect = master.connect; // master receives voices
    // master gain 0.85 as in the live chain
    const pre = oc.createGain(); pre.gain.value = 0.85; pre.connect(master);
    const n = Math.round(sampleRate * 1.0); const nb = oc.createBuffer(1, n, sampleRate); const d = nb.getChannelData(0), rr = xorshift(21);
    for (let i = 0; i < n; i++) d[i] = rr();
    const rnd = xorshift(0x0230);
    const crackle = t => {
      const src = oc.createBufferSource(); src.buffer = nb;
      const bp = oc.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4500 + Math.abs(rnd()) * 4000; bp.Q.value = 3.5;
      const gn = oc.createGain(); const peak = 0.0095 * (0.6 + Math.abs(rnd()) * 0.4);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(peak, t + 0.0015); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      src.connect(bp); bp.connect(gn); gn.connect(pre); src.start(t, Math.abs(rnd()) * 0.8); src.stop(t + 0.03);
    };
    const hums = [];
    const humStart = t => {
      const o = oc.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(220, t + HOLD.confirm);
      const gn = oc.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(0.012, t + 0.25);
      o.connect(gn); gn.connect(pre); o.start(t); hums[hums.length] = { o, gn };
    };
    const humStop = t => { const h = hums.length ? hums.splice(hums.length - 1, 1)[0] : null; if (!h) return; h.gn.gain.setTargetAtTime(0.0001, t, 0.05); h.o.stop(t + 0.3); };
    const hiss = t => {
      const src = oc.createBufferSource(); src.buffer = nb;
      const bp = oc.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(6000, t); bp.frequency.exponentialRampToValueAtTime(3000, t + 0.22);
      const gn = oc.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(0.010, t + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      src.connect(bp); bp.connect(gn); gn.connect(pre); src.start(t); src.stop(t + 0.25);
    };
    const chime = t0 => {
      humStop(t0);
      const t = t0 + 0.005;
      for (const [f, a, dd] of [[587.3, 0.0052, 0.65], [880, 0.0037, 0.6], [881.5, 0.0021, 0.6]]) {
        const o = oc.createOscillator(); o.frequency.value = f; const gn = oc.createGain();
        gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(a, t + 0.006); gn.gain.exponentialRampToValueAtTime(0.0001, t + dd);
        o.connect(gn); gn.connect(pre); o.start(t); o.stop(t + dd + 0.05);
      }
    };
    // simulate the demo at the fixed 1/240 s step to place crackles exactly as the live loop would
    const sv = { phase: 'idle', holdT: 0, demoT: 0, idx: 0 };
    let next = 0;
    const steps = Math.round(LOOP / STEP);
    for (let i = 1; i <= steps; i++) {
      const prev = sv.demoT; sv.demoT = mod(sv.demoT + STEP, LOOP);
      const now = i * STEP;
      if (sv.demoT < prev) { sv.idx = 0; sv.phase = 'idle'; }
      while (sv.idx < DEMO.length && DEMO[sv.idx][0] <= sv.demoT) {
        const ev = DEMO[sv.idx];
        if (ev[1] === 'down') { if (sv.phase === 'refrost' || sv.phase === 'idle') { sv.phase = 'holding'; if (sv.phase === 'holding' && sv.holdT === 0) {} sv.holdT = 0; humStart(now); next = 0; } }
        else if (sv.phase === 'holding') { sv.phase = 'refrost'; humStop(now); hiss(now); }
        sv.idx++;
      }
      if (prev < 5.60 && sv.demoT >= 5.60 && sv.phase === 'unlocked') { sv.phase = 'reset'; hiss(now); }
      if (sv.phase === 'holding') {
        sv.holdT += STEP;
        if (sv.holdT >= HOLD.confirm) { sv.phase = 'unlocked'; chime(now); }
        else { next -= STEP; if (next <= 0) { crackle(now); next = 0.09 + Math.abs(rnd()) * 0.07; } }
      } else if (sv.phase === 'refrost') { sv.rel = (sv.rel || 0) + STEP; if (sv.rel >= HOLD.refrost) { sv.phase = 'idle'; sv.rel = 0; } }
      else if (sv.phase === 'reset') { sv.rst = (sv.rst || 0) + STEP; if (sv.rst >= HOLD.reset) { sv.phase = 'idle'; sv.rst = 0; } }
    }
    const buf = await oc.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
    const out = new Float32Array(L.length * 2);
    for (let i = 0; i < L.length; i++) { out[2 * i] = L[i]; out[2 * i + 1] = R[i]; }
    let bin = ''; const bytes = new Uint8Array(out.buffer); for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { sampleRate, frames: L.length, peak: pk, pcm: btoa(bin) };
  }

  const api = {
    ready: null,
    pose,
    renderLoopAudio,
    step(n) { return pose(n / 30); },
    get fps() { return fps; },
    get webgl() { return !!gl; },
    state() { return { phase: S.phase, holdT: S.holdT, heat: S.heat, demoT: S.demoT, label: labelState, amber: S.amber }; },
    destroy() { alive = false; cancelAnimationFrame(raf); offs.forEach(f => f()); if (ctx) ctx.close(); ctx = null; host.innerHTML = ''; },
  };
  api.ready = ready;
  return api;
}
