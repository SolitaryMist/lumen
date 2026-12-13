// Lumen 017 · Sunlight — the plaster wall for SwiftUI (.colorEffect, iOS 17+).
// Source only: not compiled, not run on a device.
//
// A port of the WebGL fragment shader in sunlight.js. Scene units are landscape wall units: the wall is 600×176
// with x right, y up from the bottom of the track and z towards the viewer. Portrait draws the same scene at
// sc = 320/600, so ptPerU (points per scene unit) already carries sc. Device pixels are position × dpr, as in the
// web canvas. The blue-noise ranks (64×64, 0…1) and the motes arrive as float arrays built by SunlightView.
// Every pixel is projected along the sun direction onto the tilted skylight plane z = ZB + K·y; the shaft is
// integrated along the view ray in 32 fixed steps with a static per-pixel offset.

#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// scene constants (synced with sunlight.js)
constant float ZB = 150.0, KT = 0.5;
// the opening reaches past the capsule's right-end arc (x1 360 → 384, y0 95 → 71, y1 288 → 314); the bars keep their places
constant float WX0 = 40.0, WX1 = 384.0, WY0 = 71.0, WY1 = 314.0, BAR = 10.0, C1 = 146.66667, C2 = 253.33333, YC = 206.94;
constant float RIM = 0.03;   // inner rim along the track edge, 1 u wide: col = mix(col, 1, rim)
constant float PEN_A = 0.045, PEN_T0 = 215.0, PEN_MIN = 1.5, PEN_MAX = 14.0;
constant float SKY_TX = -0.55, SKY_TY = 0.36, SKY_A = 0.20;
constant float DIAL_H = 14.0, DIAL_EDGE = 7.0, DIAL_SHADOW = 1.4, AO_K = 0.55, AO_LEN = 9.0;
constant float TOP_K = 0.45, TOP_LEN = 6.0;
constant float L_SUN = 1.55, L_SKY = 0.10, L_AMB = 0.010, EXPO = 1.6, MOTT = 0.06, DIAL_ALB = 1.10;
constant float S_STEPS = 32.0, S_DEPTH = 160.0, S_FALL = 45.0, S_SIGMA = 0.0055, S_DIAL = 0.15, S_GAPA = 1.5;
constant float DUST_GAIN = 0.9, G_H1 = 0.55, G_H2 = 0.35, G_CELL2 = 2.25;   // 4.5 / 2.0
constant float3 CSUN = float3(1.0, 0.90, 0.76), CSKY = float3(0.66, 0.76, 0.95), CAMB = float3(0.85, 0.82, 0.78);
constant float3 ALB = float3(0.74, 0.71, 0.665);

static float sst(float a, float b, float x) { float c = clamp((x - a) / (b - a), 0.0, 1.0); return c * c * (3.0 - 2.0 * c); }
static float sbox(float v, float lo, float hi, float w) { return sst(lo - w * 0.5, lo + w * 0.5, v) * (1.0 - sst(hi - w * 0.5, hi + w * 0.5, v)); }

// the window seen from (x, y, z) along (tx, ty, 1); skyA > 0 gives the skylight's very soft edge
static float winMask(float3 X, float2 tv, float skyA) {
    float lam = (ZB + KT * X.y - X.z) / (1.0 - KT * tv.y);
    if (lam <= 0.0) return 0.0;
    float Qx = X.x + lam * tv.x, Qy = X.y + lam * tv.y, t = lam * sqrt(1.0 + dot(tv, tv));
    float w = skyA > 0.0 ? max(skyA * t, 0.8) : clamp(PEN_A * (t - PEN_T0), PEN_MIN, PEN_MAX);
    float m = sbox(Qx, WX0, WX1, w) * sbox(Qy, WY0, WY1, w);
    m *= 1.0 - sbox(Qx, C1 - BAR * 0.5, C1 + BAR * 0.5, w);
    m *= 1.0 - sbox(Qx, C2 - BAR * 0.5, C2 + BAR * 0.5, w);
    return m * (1.0 - sbox(Qy, YC - BAR * 0.5, YC + BAR * 0.5, w));
}
// for the shaft: x = the opening without its bars, y = with them
static float2 winMask2(float3 X, float2 tv) {
    float lam = (ZB + KT * X.y - X.z) / (1.0 - KT * tv.y);
    if (lam <= 0.0) return float2(0.0);
    float Qx = X.x + lam * tv.x, Qy = X.y + lam * tv.y, t = lam * sqrt(1.0 + dot(tv, tv));
    float w = clamp(PEN_A * (t - PEN_T0), PEN_MIN, PEN_MAX);
    float o = sbox(Qx, WX0, WX1, w) * sbox(Qy, WY0, WY1, w);
    float b = (1.0 - sbox(Qx, C1 - BAR * 0.5, C1 + BAR * 0.5, w)) * (1.0 - sbox(Qx, C2 - BAR * 0.5, C2 + BAR * 0.5, w))
            * (1.0 - sbox(Qy, YC - BAR * 0.5, YC + BAR * 0.5, w));
    return float2(o, o * b);
}
// integer hash, the same bits as the web shader
static float hsh(int2 p, uint seed) {
    uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + seed * 1013904223u;
    h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
    return float(h & 0xffffu) / 65535.0;
}
// value noise with Hermite interpolation: value and its x / y slope
static float3 vnoise(float2 x, float cell, uint seed) {
    float2 q = x / cell, i = floor(q), fr = q - i, u = fr * fr * (3.0 - 2.0 * fr), du = 6.0 * fr * (1.0 - fr);
    int2 I = int2(i);
    float a = hsh(I, seed), b = hsh(I + int2(1, 0), seed), c = hsh(I + int2(0, 1), seed), d = hsh(I + int2(1, 1), seed);
    float v = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return float3(v, du.x * ((b - a) + (a - b - c + d) * u.y) / cell, du.y * ((c - a) + (a - b - c + d) * u.x) / cell);
}

// one sun sample: wall, dial, shaft and motes, tone-mapped
static float3 shade(float X, float Y, float2 tv, float dialX, float g, float kw, float kv, float dialR, float dialCy,
                    float3 alb, float3 n, float msky, float off, float dust, float pxS) {
    float3 s = normalize(float3(tv, 1.0));
    float2 pd = float2(X - dialX, Y - dialCy); float r0 = length(pd);
    float inside = sst(dialR + 0.75 / pxS, dialR - 0.75 / pxS, r0); // 0.75 device px, as on the web
    float e = clamp((r0 - (dialR - DIAL_EDGE)) / DIAL_EDGE, 0.0, 0.999);
    float hz = DIAL_H - DIAL_EDGE * (1.0 - sqrt(1.0 - e * e)), slope = e / sqrt(1.0 - e * e);
    float3 nt = normalize(float3(pd / max(r0, 1e-4) * slope, 1.0));
    float M = winMask(float3(X, Y, 0.0), tv, 0.0);
    float2 dd = tv * DIAL_H; float u = clamp(-dot(pd, dd) / (dot(dd, dd) + 1e-9), 0.0, 1.0);
    float tsh = sst(dialR - DIAL_SHADOW, dialR + DIAL_SHADOW, length(pd + u * dd));
    float ao = r0 > dialR ? 1.0 - AO_K * exp(-(r0 - dialR) / AO_LEN) : 1.0;
    float3 Ew = L_SUN * g * kw * M * tsh * max(0.0, dot(n, s)) * CSUN + L_SKY * (0.18 + 0.82 * msky) * ao * CSKY + L_AMB * ao * CAMB;
    float Mt = winMask(float3(X, Y, hz), tv, 0.0), mskyT = winMask(float3(X, Y, hz), float2(SKY_TX, SKY_TY), SKY_A);
    float up = 0.55 + 0.45 * nt.z + 0.25 * nt.y;
    float3 Et = L_SUN * g * kw * Mt * max(0.0, dot(nt, s)) * CSUN + L_SKY * (0.25 + 0.75 * mskyT) * up * CSKY + L_AMB * up * CAMB;
    float3 c = mix(alb * Ew, ALB * DIAL_ALB * Et, inside);
    float vs = 0.0;
    if (g > 0.0) for (int i = 0; i < 32; i++) {
        float z = (float(i) + off) * (S_DEPTH / S_STEPS); float2 mm = winMask2(float3(X, Y, z), tv);
        vs += (mm.x - (mm.x - mm.y) * S_GAPA) * exp(-z / S_FALL);
    }
    vs = max(vs, 0.0);
    c += g * S_SIGMA * kv * vs * (S_DEPTH / S_STEPS) * (1.0 - (1.0 - S_DIAL) * inside) * L_SUN * CSUN;
    c += dust * DUST_GAIN * CSUN;
    return pow(1.0 - exp(-EXPO * c), float3(1.0 / 2.2));
}

// size: the wall in points. ptPerU: points per scene unit. rimPx: device px per body unit (the rim's width). sunA / sunB: tx, ty, dial x (scene u), gate.
// liftA / liftB: wall lift, shaft lift. mixB: weight of sample B (the reduced-motion crossfade), else 0.
// dial: R, cy, pill radius (scene u). grain: grain cell in scene u. motes: x, y (device px from the top-left), σ, b.
[[ stitchable ]] half4 sunlight(float2 position, half4 color, float2 size, float ptPerU, float dpr, float rimPx,
                                float4 sunA, float4 sunB, float4 lift, float mixB, float3 dial, float grain,
                                device const float *bn, int bnCount, device const float *motes, int moteCount) {
    float pxS = ptPerU * dpr; // device px per scene unit
    float X = position.x / ptPerU, Y = (size.y - position.y) / ptPerU;
    float2 wallU = size / ptPerU;
    float pillR = dial.z;
    float2 q = abs(float2(X, Y) - wallU * 0.5) - (wallU * 0.5 - pillR);
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - pillR;
    float cov = clamp(0.5 - sd * ptPerU * dpr, 0.0, 1.0);
    if (cov <= 0.0) return half4(0.0);
    int2 ip = int2(floor(position * dpr));
    int2 a = ip & 63, b2 = (ip + int2(29, 47)) & 63;
    float bnv = bnCount >= 4096 ? bn[a.y * 64 + a.x] : 0.5, off = bnCount >= 4096 ? bn[b2.y * 64 + b2.x] : 0.5;
    float2 W = float2(X, Y);
    float mott = (vnoise(W, 96.0, 3u).x - 0.5) * 1.2 * 0.6 + (vnoise(W, 38.0, 5u).x - 0.5) * 1.2 * 0.4;
    float3 g1 = vnoise(W, grain, 11u), g2 = vnoise(W, grain * G_CELL2, 13u);
    float2 gr = G_H1 * g1.yz + G_H2 * g2.yz;
    float3 n = normalize(float3(-gr, 1.0));
    float3 alb = ALB * (1.0 + MOTT * mott);
    float msky = winMask(float3(X, Y, 0.0), float2(SKY_TX, SKY_TY), SKY_A);
    float2 ft = position * dpr;
    float dust = 0.0;
    for (int i = 0; i + 3 < moteCount; i += 4) {
        float2 d = ft - float2(motes[i], motes[i + 1]); float r2 = dot(d, d), s2 = motes[i + 2] * motes[i + 2];
        if (r2 < 25.0 * s2) dust += motes[i + 3] * exp(-r2 / (2.0 * s2));
    }
    float3 col = shade(X, Y, sunA.xy, sunA.z, sunA.w, lift.x, lift.y, dial.x, dial.y, alb, n, msky, off, dust, pxS);
    if (mixB > 0.0) {
        float3 cb = shade(X, Y, sunB.xy, sunB.z, sunB.w, lift.z, lift.w, dial.x, dial.y, alb, n, msky, off, dust, pxS);
        col = mix(col, cb, mixB);
    }
    col *= 1.0 - TOP_K * exp(-(wallU.y - Y) / TOP_LEN);
    // a 1 u inner rim along the capsule edge: a lift of about 6 levels over a dark wall that fades out on bright light
    float depth = -sd * ptPerU * dpr, rim = clamp(depth * 2.0, 0.0, 1.0) * (1.0 - clamp(depth - (max(rimPx, 1.0) - 0.5), 0.0, 1.0));
    col = mix(col, float3(1.0), rim * RIM);
    col += (2.0 / 255.0) * (bnv - 0.5);
    return half4(half3(col * cov), half(cov));
}
