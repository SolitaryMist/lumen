// Lumen 014 · Tempo — drum window shader for SwiftUI (.colorEffect, iOS 17+).
// Source only: not compiled, not run on a device.
//
// Same math as the WebGL fragment shader in tempo.js: per-pixel cylinder light
// 0.22 + 0.95·max(0, n·l), end falloff past 45°, cylinder falloff 0.30 + 0.70·cos⁴φ,
// highlight band at −6° (0.30) and a bounce at +38° (0.06), brushed metal, etched digit edge,
// 9 blur samples joined by 3 in-between taps, amber edge light on the last drum.

#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

constant float R = 127.32;
constant float P = 80.0;
constant float WIN_W = 328.0, WIN_H = 208.0, DRUM_W = 96.0, GAP = 8.0, PAD = 12.0;

static float hash1(float n) { return fract(sin(n) * 43758.5453); }
static float noise1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
static float gauss(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }

// pos: 27 floats (9 samples × [hundreds, tens, ones]); weights: 9 floats
// cfg: (sampleCount, interp 0/1, lamp level, unused); fade: per-drum digit fade
[[ stitchable ]] half4 tempoDrums(float2 position, half4 color, float2 size,
                                  texture2d<half> fillTex, texture2d<half> edgeTex,
                                  device const float *pos, int posCount,
                                  device const float *weights, int weightCount,
                                  float4 cfg, float3 fade3) {
    constexpr sampler smp(filter::linear, address::clamp_to_edge);
    float2 q = position / size * float2(WIN_W, WIN_H);
    float lx = q.x - PAD;
    float di = floor(lx / (DRUM_W + GAP));
    float cx = lx - di * (DRUM_W + GAP);
    if (lx < 0.0 || di > 2.0 || cx >= DRUM_W) return half4(10.0 / 255.0, 10.0 / 255.0, 11.0 / 255.0, 1.0);
    int d3 = int(di);
    float y = q.y - WIN_H * 0.5;
    float phi = asin(clamp(y / R, -1.0, 1.0));
    float s = R * phi;
    float3 n = float3(0.0, sin(phi), cos(phi));
    float S = 0.22 + 0.95 * max(0.0, dot(n, normalize(float3(-0.18, -0.52, 0.84))));
    float aphi = abs(phi * 57.29578);
    S *= 1.0 - 0.5 * clamp((aphi - 45.0) / 12.0, 0.0, 1.0);
    float c = cos(phi);
    S *= 0.30 + 0.70 * c * c * c * c;
    float fade = d3 == 0 ? fade3.x : (d3 == 1 ? fade3.y : fade3.z);

    const float3 BASE = float3(43.0, 43.0, 48.0) / 255.0;
    const float3 INK = float3(232.0, 230.0, 225.0) / 255.0;
    const float3 AMB = float3(255.0, 181.0, 71.0) / 255.0;

    int N = int(cfg.x);
    bool interp = cfg.y > 0.5;
    int taps = interp ? (N - 1) * 4 + 1 : N;
    float3 acc = float3(0.0);
    float wsum = 0.0;
    for (int t = 0; t < taps; t++) {
        int k = interp ? t / 4 : t;
        float f = interp ? float(t - k * 4) / 4.0 : 0.0;
        float p0 = pos[k * 3 + d3];
        float p1 = (k + 1 < N) ? pos[(k + 1) * 3 + d3] : p0;
        float p = interp ? mix(p0, p1, f) : p0;
        float w = interp ? 1.0 : weights[k];
        float wf = s / P + p + 0.5;
        float dg = fmod(fmod(floor(wf), 10.0) + 10.0, 10.0);
        float v = (dg + fract(wf)) / 10.0;
        float2 uv = float2(cx / DRUM_W, v);
        float fill = float(fillTex.sample(smp, uv).a);
        float edge = float(edgeTex.sample(smp, uv).a);
        if (d3 == 0 && dg < 0.5) { fill = 0.0; edge = 0.0; }   // blank zero on the hundreds drum
        fill *= 1.0 - fade; edge *= 1.0 - fade;
        float sv = s + p * P;
        float brush = noise1(sv * 2.1 + floor(cx * 0.07) * 17.31) * 0.6 + noise1(sv * 5.3 + 3.7) * 0.4;
        float3 col = BASE * S * (1.0 + (brush - 0.5) * 2.0 * 0.04);
        col = mix(col, float3(0.0), 0.35 * edge * (1.0 - fill));
        col = mix(col, INK * S * 0.92, fill);
        acc += col * w; wsum += w;
    }
    float3 col = acc / max(wsum, 1e-5);
    float deg = phi * 57.29578;
    float hl = 0.30 * gauss(deg, -6.0, 8.0) + 0.06 * gauss(deg, 38.0, 8.0);
    col = col * (1.0 - hl) + hl;
    float bev = 0.45 * (clamp(1.0 - cx / 2.0, 0.0, 1.0) + clamp(1.0 - (DRUM_W - cx) / 2.0, 0.0, 1.0));
    col *= 1.0 - bev;
    if (d3 == 2) col += AMB * 0.10 * cfg.z * clamp(1.0 - (DRUM_W - cx) / 24.0, 0.0, 1.0);
    return half4(half3(col), 1.0h);
}
