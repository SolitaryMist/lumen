// Lumen 015 · Chrome — liquid shader for SwiftUI (.colorEffect, iOS 17+).
// Source only: not compiled, not run on a device.
//
// A line-for-line port of the WebGL fragment shader in chrome.js. Coordinates are the landscape groove
// units of the web build (groove 640×160 starting at x 40, spine at y 214); `scale` is points per unit.
// The width profile arrives as 1281 floats (one every 0.5 u from x 40 to 680) and is read with the same
// linear filter the web texture uses. The studio is procedural: luminances 0–255 that lumE() turns back
// into radiance, reflected per pixel with a constant F0 and the same exposure curve.

#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

constant float3 F0 = float3(0.86, 0.87, 0.90);
constant float EXPO = 1.1;

// smoothstep that also accepts edge0 > edge1 (the web shader relies on that form)
static float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

static float widthAt(device const float *w, int n, float x) {
    float i = clamp((x - 40.0) * 2.0, 0.0, float(n - 1));
    int i0 = int(floor(i));
    int i1 = min(i0 + 1, n - 1);
    return mix(w[i0], w[i1], i - float(i0));
}

// squared normalised distance from the liquid spine: 1 on the outline
static float rho2(float2 P, float r, float grow, float x0, float x1) {
    float rc = min(r, 0.5 * (x1 - x0));
    float d = max(0.0, x0 + rc - P.x) + max(0.0, P.x - (x1 - rc));
    float rr = r * grow, rcc = rc * grow;
    return (d * d) / (rcc * rcc) + (P.y * P.y) / (rr * rr);
}

static float lumE(float L) { return -log(1.0 - pow(clamp(L / 255.0, 0.0, 0.995), 2.2)) / (EXPO * 0.87); }

static float envE(float3 R, float px, float K, float ry, float bead) {
    // the horizon sags toward the sides (a round studio floor), so on caps and on the bead it bends into a smooth arc
    float y = R.y + 0.350 + 0.32 * R.x * R.x;
    // sky, in luminance
    float below = 165.0 + 60.0 * exp(-max(y, 0.0) / 0.12);
    float above = mix(150.0, 200.0, sst(0.60, 1.00, R.y));
    float Ls = mix(below, above, sst(0.605, 0.755, R.y));
    float bd = sst(0.095, 0.055, abs(R.y - 0.68));
    Ls = mix(Ls, 45.0, bd);
    float sx = 1.0 - sst(0.55, 0.80, abs(R.x));
    Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(R.y - 0.35)));
    Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(R.y - 0.80)));
    // floor: from the horizon line down and round to the lower outline
    float ph = atan2(R.y, R.z), p0 = -0.3576, p1 = -2.2143;
    float sf = sst(0.0, 0.9, clamp((p0 - ph) / (p0 - p1), 0.0, 1.0));
    float Lg = mix(40.0, 100.0, sf);
    Lg = mix(Lg, 16.0, 1.0 - sst(0.0, 0.050, -y));
    // the horizon is sharp facing the viewer and softens toward grazing angles
    float he = 0.012 + 0.22 * sst(0.35, -0.2, R.z);
    float L = mix(Lg, Ls, sst(-he, he, y));
    L = mix(L, 235.0, (1.0 - 1.0 * bead) * sst(0.55, 0.95, abs(R.x)));
    float E = lumE(L);
    // key strip, with faint softbox grid divisions fixed along the groove (slight parallax with the reflection)
    float ex = mix(4.0, 3.0, bead), hx = mix(0.75, 0.80, bead);
    float m = pow(abs(R.x / hx), ex) + pow(abs((R.y - ry) / 0.055), ex);
    float kx = px + 40.0 * R.x, gd = 0.0;
    gd += exp(-pow((kx - 200.0) / 4.0, 2.0));
    gd += exp(-pow((kx - 340.0) / 4.0, 2.0));
    gd += exp(-pow((kx - 480.0) / 4.0, 2.0));
    // the key hangs in front: rays that wrap far behind the bead do not see it again
    float kf = sst(-0.5, -0.32, R.z);
    return E + K * kf * (1.0 - 0.35 * min(gd, 1.0)) * sst(0.0, 1.0, clamp((1.0 - m) / 0.45, 0.0, 1.0));
}

// size: view size in points; scale: points per groove unit; pxPerPt: display scale
// w/count: width profile; shape: (x0, x1, key gain, key strip y); bead: 0 liquid … 1 bead
[[ stitchable ]] half4 chromeLiquid(float2 position, half4 color, float2 size, float scale, float pxPerPt,
                                    device const float *w, int count, float4 shape, float bead) {
    float x0 = shape.x, x1 = shape.y, K = shape.z, ry = shape.w;
    float2 c = position / scale;
    float2 P = float2(40.0 + c.x, 214.0 - (134.0 + c.y));
    float r = max(0.5 * widthAt(w, count, P.x), 0.5);
    // contact shadow: the same outline, 8 u lower, softened over 12 u
    float sg = 1.0 - 0.1 * bead;
    float qs = rho2(P + float2(0.0, 8.0), r, sg, x0, x1);
    float sh = 0.65 * (1.0 - sst(-12.0, 12.0, (sqrt(qs) - 1.0) * r * sg));
    float q = rho2(P, r, 1.0, x0, x1);
    float out_ = (sqrt(q) - 1.0) * r;
    float ao = 0.50 * (1.0 - sst(0.0, 10.0, out_));
    float under = max(sh, ao);
    float cov = clamp((1.0 - sqrt(q)) * r * scale * pxPerPt + 0.5, 0.0, 1.0);
    if (cov <= 0.0) { return half4(0.0, 0.0, 0.0, half(under)); }
    float h = 0.5;
    float rl = max(0.5 * widthAt(w, count, P.x - h), 0.5), rr = max(0.5 * widthAt(w, count, P.x + h), 0.5);
    float ql = rho2(P - float2(h, 0.0), rl, 1.0, x0, x1), qr = rho2(P + float2(h, 0.0), rr, 1.0, x0, x1);
    // rounded tube: the cross-section is a half circle of the local half-width, so normals sweep the whole sky
    float s = sqrt(max(1.0 - q, 2e-4));
    float zx = (rr - rl) / (2.0 * h) * s - r * ((qr - ql) / (2.0 * h)) / (2.0 * s);
    float zy = -r * (2.0 * P.y / (r * r)) / (2.0 * s);
    float3 n = normalize(float3(-zx, -zy, 1.0));
    float inside = (1.0 - sqrt(q)) * r;
    // the normal's tilt from the view eases to a limit near the outline; on the bead (a sphere) the limit opens up
    float th = acos(clamp(n.z, 0.0, 1.0));
    float thk = mix(0.6981, 1.2217, bead), thm = mix(0.9425, 1.5359, bead);
    float th2 = th < thk ? th : thk + (thm - thk) * (1.0 - 2.0 / (exp(2.0 * (th - thk) / (thm - thk)) + 1.0));
    n = float3(n.xy * (sin(th2) / max(sin(th), 1e-4)), cos(th2));
    float3 V = normalize(float3(0.0, -0.18, 1.0));
    float nv = dot(n, V);
    float3 R = 2.0 * nv * n - V;
    float E = envE(R, P.x, K, ry, bead);
    float3 col = pow(1.0 - exp(-EXPO * E * F0), float3(1.0 / 2.2));
    // rim: a short inward gradient, brightest at the outline, lifting the reflection by at most 16 levels
    col = min(col + 0.0627 * (1.0 - sst(0.0, 3.0, inside)), 1.0);
    return half4(half3(col * cov), half(cov + under * (1.0 - cov)));
}
