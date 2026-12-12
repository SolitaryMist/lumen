// Lumen 016 · Silk — the silk strip for SwiftUI (.colorEffect, iOS 17+).
// Source only: not compiled, not run on a device.
//
// A line-for-line port of the WebGL fragment shader in silk.js. Coordinates are silk units (u): the strip is
// 600×104 in landscape (320×72 in portrait, with geometry scaled by g = 0.6). `ptPerU` is points per unit and
// `dpr` the display scale, so device pixels are position × dpr, as in the web canvas. The blue-noise ranks
// (64×64, 0…1) arrive as a float array built by SilkView with the same void-and-cluster code as the web build.

#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

constant float PI = 3.14159265;

// fold and material constants (synced with silk.js)
constant float FOLD_H0 = 2.0, FOLD_H1 = 7.0, FOLD_WA0 = 14.0, FOLD_WA1 = -4.0, FOLD_WB0 = 14.0, FOLD_WB1 = 16.0;
constant float FOLD_BOW = 6.0, FOLD_VALLEY = 0.25, FOLD_AOK = 0.45;
constant float FOOT_EXPO = 80.0, FOOT_GAIN = 1.8;
constant float ROLL_H = 2.5, ROLL_R = 3.5, ROLL_MASK = 2.0, ROLL_SHADOW = 0.45, ROLL_INNER = 5.5, ROLL_OUTER = 2.4, ROLL_DEPTH = 0.9;
constant float END_FROM = 24.0, END_LEN = 12.0;
constant float WAVE_AMP = 4.5, WAVE_L1 = 190.0, WAVE_L2X = 260.0, WAVE_L2Y = 110.0, WAVE_C1 = 0.55, WAVE_C2 = 0.45;
constant float FLOOR = 0.044;
constant float DRAPE_PERIOD = 200.0, DRAPE_BENDLEN = 100.0, DRAPE_SWAY = 10.0;
constant float DARK_BASE = 0.00004, DARK_GAIN = 0.5, DARK_W = 0.07, DARK_THREAD = 0.085, DARK_VAR = 0.04, DARK_FOLD = 0.47;
constant float3 LO = float3(0.1098, 0.1020, 0.0941);   // #1C1A18
constant float3 HI = float3(0.9490, 0.9333, 0.9020);   // #F2EEE6
constant float DITHER = 0.0078;                         // ±1 step of 8 bits

static float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
static float s5(float v) { v = clamp(v, 0.0, 1.0); return v * v * v * (v * (v * 6.0 - 15.0) + 10.0); }
static float ds5(float v) { if (v <= 0.0 || v >= 1.0) return 0.0; return 30.0 * v * v * (v - 1.0) * (v - 1.0); }
static float tone(float c) { return pow(1.0 - exp(-1.6 * c), 1.0 / 2.2); }
static float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
static float modf_(float a, float n) { return a - n * floor(a / n); }   // GLSL mod

struct FoldOut { float3 hd; float ao, kr, gd, ff, zf, rr; };

static void fold(float x, float y, float e, float a, float sg, float wt, float wnd, float2 size, float G, thread FoldOut &o) {
    float hh = size.y * 0.5, q = (y - hh) / hh;
    float H = (FOLD_H0 + FOLD_H1 * a) * G;
    float wa = (FOLD_WA0 + FOLD_WA1 * a) * G, wb = (FOLD_WB0 + FOLD_WB1 * a) * G;
    float b = FOLD_BOW * a * G;
    float s = (x - e) * sg + b * q * q;
    float w = s > 0.0 ? wa : wb;
    float g = exp(-(s / w) * (s / w));
    float m = 1.0 - 0.55 * q * q * q * q;
    float dv = (s - 1.8 * wa) / (0.9 * wa), vv = exp(-dv * dv);
    float tr = -FOLD_VALLEY * H * a * vv;
    float dds = H * m * g * (-2.0 * s / (w * w)) + tr * (-2.0 * dv / (0.9 * wa));
    float dmy = H * g * (-2.2 * q * q * q) / hh;
    // the resting curl, (1 − x²)² over ±R, gone once the fold moves
    float R = ROLL_R * G, xr = s / R, rw = 1.0 - a;
    float rh = 0.0;
    if (abs(xr) < 1.0) { float oo = 1.0 - xr * xr; rh = rw * ROLL_H * G * oo * oo; dds += rw * ROLL_H * G * (-4.0 * xr * oo) / R; }
    float rs = (s - R) / (0.6 * R);
    o.ao -= wt * rw * ROLL_SHADOW * sst(0.0, R, s) * exp(-rs * rs);
    float rq = s / (s < 0.0 ? ROLL_INNER * G : ROLL_OUTER * G); o.rr = max(o.rr, wt * rw * exp(-rq * rq));
    float dsx = sg, dsy = 2.0 * b * q / hh;
    o.hd += wt * float3(H * g * m + tr + rh, dds * dsx, dds * dsy + dmy);
    o.ao -= wt * FOLD_AOK * a * vv;
    o.kr = max(o.kr, wt * a * g);
    float r = s / wa;
    o.gd *= 1.0 - wt * a * sst(-1.5, 0.0, s) * (1.0 - sst(0.85, 1.2, r));
    o.gd *= 1.0 - wt * a * sst(-1.5, 0.0, s) * (1.0 - sst(2.4, 3.2, r)) * (1.0 - wnd);
    float rf = (r - 1.5) / 0.45;
    o.ff = max(o.ff, wt * a * sst(0.85, 1.2, r) * exp(-rf * rf));
    float zw = s / (2.5 * w);
    o.zf = max(o.zf, wt * a * exp(-zw * zw) * (s < 0.0 ? 0.7 : 1.0));
}

static float crest(float e, float a, float sg, float y, float2 size, float G) {
    float hh = size.y * 0.5, q = (y - hh) / hh;
    if (e <= 0.01) return -8.0;
    if (e >= size.x - 0.01) return size.x + 8.0;
    return e - sg * FOLD_BOW * a * G * q * q;
}
static float faceMask(float x, float y, float eL, float eR, float4 amt, float2 size, float G) {
    float k = ROLL_MASK * G;
    return sst(-k, k, x - crest(eL, amt.x, amt.z, y, size, G)) * sst(-k, k, crest(eR, amt.y, amt.w, y, size, G) - x);
}

// one drape fold on the bright face: a bell-shaped core inside a glow that is short on one side and long on the other
static void drape(float s, float sb, float Y, float c, float cotL, float sinL, float bend, float wc2, float kc, float wf, float wl, float kg,
                  float Pd, float G, thread float &pg, thread float &pc) {
    float d = (modf_(s - bend * sb - Y * cotL - c * G + 0.5 * Pd, Pd) - 0.5 * Pd) * sinL / G;
    float wg = d < 0.0 ? wf : wl;
    pg += kg * exp(-d * d / (2.0 * wg * wg));
    pc += kc * exp(-d * d / wc2);
}

// size: silk size in u. edge: eL, eR, old eL, old eR. amt: aL, aR, σL, σR. look: mix, lx, kf, rad.
// px: ptPerU, dpr, pitch (device px), g. phi: ripple phases. bn: 4096 blue-noise ranks.
[[ stitchable ]] half4 silk(float2 position, half4 color, float2 size, float4 edge, float4 amt, float4 look, float4 pxk, float2 phi,
                            device const float *bn, int bnCount) {
    float ptPerU = pxk.x, dpr = pxk.y, pitch = pxk.z, G = pxk.w;
    float mixK = look.x, lx = look.y, kf = look.z, rad = look.w;
    float2 px = position * dpr;
    float uScale = ptPerU * dpr;
    float x = position.x / ptPerU, y = position.y / ptPerU;
    // corner clip (coverage only)
    float2 cq = abs(float2(x, y) - size * 0.5) - (size * 0.5 - rad);
    float sd = length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0) - rad;
    float cov = clamp(0.5 - sd * uScale, 0.0, 1.0);
    if (cov <= 0.0) return half4(0.0);
    // edge envelope
    float ey0 = 28.0 * G, ex0 = 48.0 * G;
    float ay = s5(y / ey0) * s5((size.y - y) / ey0), ax = s5(x / ex0) * s5((size.x - x) / ex0);
    float aydy = (ds5(y / ey0) * s5((size.y - y) / ey0) - s5(y / ey0) * ds5((size.y - y) / ey0)) / ey0;
    float axdx = (ds5(x / ex0) * s5((size.x - x) / ex0) - s5(x / ex0) * ds5((size.x - x) / ex0)) / ex0;
    float em = ax * ay;
    // base ripple
    float A = WAVE_AMP * G, k1 = 2.0 * PI / (WAVE_L1 * G), k2 = 2.0 * PI / (WAVE_L2X * G), k3 = 2.0 * PI / (WAVE_L2Y * G);
    float a1 = k1 * x + phi.x, a2 = k2 * x + k3 * y + phi.y;
    FoldOut o;
    o.hd = float3(A * (WAVE_C1 * sin(a1) + WAVE_C2 * sin(a2)), A * (WAVE_C1 * k1 * cos(a1) + WAVE_C2 * k2 * cos(a2)), A * WAVE_C2 * k3 * cos(a2));
    o.ao = 1.0; o.kr = 0.0; o.gd = 1.0; o.ff = 0.0; o.zf = 0.0; o.rr = 0.0;
    float e0 = END_FROM * G, el = END_LEN * G;
    float wnd = sst(e0, e0 + el, y) * sst(e0, e0 + el, size.y - y);
    fold(x, y, edge.x, amt.x, amt.z, mixK, wnd, size, G, o);
    fold(x, y, edge.y, amt.y, amt.w, mixK, wnd, size, G, o);
    float fA = faceMask(x, y, edge.x, edge.y, amt, size, G);
    if (mixK < 0.999) {
        fold(x, y, edge.z, amt.x, amt.z, 1.0 - mixK, wnd, size, G, o);
        fold(x, y, edge.w, amt.y, amt.w, 1.0 - mixK, wnd, size, G, o);
        fA = mix(faceMask(x, y, edge.z, edge.w, amt, size, G), fA, mixK);
    }
    float3 hd = o.hd;
    float hx = axdx * ay * hd.x + em * hd.y;
    float hy = ax * aydy * hd.x + em * hd.z;          // y runs down the strip; the normal uses y up
    float3 n = normalize(float3(-hx, hy, 1.0));
    float K = 1.0 + kf * o.kr;
    float3 V = normalize(float3(0.0, -0.12, 0.993));
    float3 L1 = normalize(float3(0.58 + lx, 0.55, 0.75)), L2 = normalize(float3(-0.58 + lx, 0.55, 0.75));
    float3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);
    float v = 0.0, shade = 1.0 - ROLL_DEPTH * o.rr;
    if (fA > 0.001) {
        // bright face: soft light only. Two drape folds lean across it; one bends in an S of about 8 u, the other is
        // nearly straight and dimmer.
        float Y = size.y - y, Hs = size.y;
        float ub = clamp((Y - 0.5 * Hs) / (DRAPE_BENDLEN * G), -0.5, 0.5), cb = cos(PI * ub);
        float sb = G * sin(2.0 * PI * ub) * cb * cb;
        float Pd = DRAPE_PERIOD * G;
        float s = x + DRAPE_SWAY * G * sin(phi.x) + 12.0 * lx * G;
        float pg = 0.0, pc = 0.0;
        drape(s, sb, Y, 0.0, 0.9490, 0.7254, 8.0, 13.0050, 0.18, 6.0, 19.5, 0.5, Pd, G, pg, pc);
        drape(s, sb, Y, 95.0, 0.9195, 0.7361, 3.0, 13.0050, 0.11, 6.5, 18.0, 0.16, Pd, G, pg, pc);
        // the glow goes through the tone curve; the core is added after it, so its cross-section stays a plain bell
        float vb = tone((FLOOR + K * pg) * o.ao * shade) + K * pc * o.ao * shade;
        v += fA * clamp(vb, 0.0, 1.0);
    }
    if (fA < 0.999) {
        // dark face: a broad, slowly varying sheen from the vertical tangent, gently modulated by the threads;
        // a moving fold adds its line
        float3 ns = normalize(float3(-hx, em * hd.z, 1.0));
        float3 Tv = normalize(float3(0.0, 1.0, 0.0) - ns.y * ns);
        float d1 = dot(Tv, H1), d2 = dot(Tv, H2);
        float lv = 0.5 * (exp(-d1 * d1 / (DARK_W * DARK_W)) + exp(-d2 * d2 / (DARK_W * DARK_W)));
        float cd = DARK_BASE + DARK_GAIN * lv;
        if (o.zf > 0.001) {
            float3 T = normalize(float3(1.0, 0.0, 0.0) - n.x * n), T1 = normalize(T - 0.05 * n);
            float e1 = mix(80.0, FOOT_EXPO / 2.0, o.ff), kk = K * (1.0 + FOOT_GAIN * o.ff);
            for (int i = 0; i < 2; i++) {
                float3 L = i == 0 ? L1 : L2; float3 H = i == 0 ? H1 : H2;
                float dd = dot(T1, H);
                cd += 0.5 * DARK_FOLD * o.zf * kk * o.gd * pow(max(1.0 - dd * dd, 0.0), e1) * sst(-0.1, 0.25, dot(n, L));
            }
        }
        float pxx = px.x / pitch, tv = 1.0 + DARK_VAR * (2.0 * hash1(floor(pxx) + 517.0) - 1.0) + DARK_THREAD * cos(2.0 * PI * pxx);
        v += (1.0 - fA) * tone(cd * o.ao * shade) * tv;
    }
    float3 col = mix(LO, HI, v);
    // rows counted from the bottom, as gl_FragCoord in the web build
    int bx = int(modf_(floor(px.x), 64.0)), by = int(modf_(floor(size.y * uScale - px.y), 64.0));
    col += DITHER * (bn[min(by * 64 + bx, bnCount - 1)] - 0.5);   // static blue noise, the same every frame
    return half4(half3(col * cov), half(cov));
}
