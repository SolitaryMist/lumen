// Lumen 017 · Sunlight — Jetpack Compose. A switch that lets the sun in.
// Source only: not compiled, not run on a device.
//
// The wall is drawn by an AGSL RuntimeShader on Android 13+ (a port of the WebGL fragment shader in sunlight.js:
// window light projected per pixel onto a tilted skylight plane, distance-based penumbra, the shaft integrated along
// the view ray with the mullion gaps, plaster mottle and grain, the dial's gnomon shadow, motes inside the beam, a
// static blue-noise dither). AGSL keeps loops short, so the shaft takes 24 steps with σ scaled by 32/24, and the
// plaster noise uses a float hash instead of the web build's integer hash (same look, different grain pattern).
// Below Android 13 the six panes are projected on the CPU and drawn as parallelograms with a BlurMaskFilter, plus
// the dial's capsule shadow; no shaft, motes or grain. Motion (fixed 240 Hz step), the sun path, the drift, the
// guide and the sound follow sunlight.js number for number.

package lumen.sunlight

import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.focusable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

// MARK: parameters (synced with sunlight.js)

object SunP {
    class Layout(val bw: Double, val bh: Double, val br: Double, val edge: Double, val tx: Double, val ty: Double, val tw: Double, val th: Double,
                 val tr: Double, val R: Double, val cy: Double, val cx0: Double, val cx1: Double, val sc: Double, val motes: Int)
    val land = Layout(720.0, 432.0, 28.0, 28.0, 60.0, 120.0, 600.0, 176.0, 88.0, 64.0, 88.0, 88.0, 512.0, 1.0, 64)
    val port = Layout(360.0, 440.0, 24.0, 24.0, 20.0, 160.0, 320.0, 96.0, 48.0, 34.0, 48.0, 48.0, 272.0, 320.0 / 600.0, 40)
    const val ZB = 150.0; const val K = 0.5
    // the opening reaches past the capsule's right-end arc (x1 360 → 384, y0 95 → 71, y1 288 → 314); the bars keep their places
    const val WX0 = 40.0; const val WX1 = 384.0; const val WY0 = 71.0; const val WY1 = 314.0; const val BAR = 10.0
    const val BAR1 = 146.66667; const val BAR2 = 253.33333; const val YC = 206.94
    const val RIM = 0.03   // inner rim along the track edge, 1 u wide: col = mix(col, 1, rim)
    // sun: h = 1 − (1 − p)², τx = 1.8 − 2.8h, τy = 0.42 + 0.03·sin(πp)
    const val TX0 = 1.8; const val TX1 = -1.0; const val TY = 0.42; const val TY_ARC = 0.03; const val GATE = 0.08
    // the westward drift after switching on: 6 u at y = 88 (0.7° of azimuth)
    const val DRIFT_SHIFT = 6.0; const val DRIFT_START = 0.6; const val DRIFT_IN = 0.6; const val DRIFT_OUT = 0.6; const val DRIFT_HOLD = 4.0
    const val K_WALL = 0.05; const val K_VOL = 0.6; const val K_DUST = 0.6
    val EASE = Bezier(0.45, 0.0, 0.25, 1.0); val BACK = Bezier(0.45, 0.0, 0.55, 1.0)
    const val D = 1.1; const val OVER = 5.0; const val BACK_S = 0.22; const val K_REF = 1000.0; const val OFF_K = 0.4
    const val TAP_U = 4.0; const val SPRING_K = 420.0; const val SPRING_C = 40.0; const val V_MAX = 1500.0; const val V_TOGGLE = 400.0
    const val OVERPULL = 6.0; const val DRAG_TAU = 0.05
    const val CX0 = 88.0; const val CX1 = 512.0; const val TRAVEL = 424.0
    const val DT = 1.0 / 240; const val MAX_STEPS = 48
    const val ENTRY_AT = 0.24; const val REDUCED_FADE = 0.2
    // the guide without a mouse (the ?rec rhythm): on, rest, guided drag to p = 0.5 and back, rest, off, rest
    const val HOLD_A = 0.6; const val GUIDE = 2.7; const val GUIDE_TO = 0.5; const val HOLD_B = 0.78; const val HOLD_OFF = 0.78
    // sound
    const val SR = 48000
    const val AIR_FC = 700.0; const val AIR_FC_SPAN = 900.0; const val AIR_Q = 0.7; const val AIR_GAIN = 0.022; const val AIR_OFF = 0.6; const val AIR_PAN = 0.6
    const val ST_NOISE_HZ = 2200.0; const val ST_NOISE_Q = 1.2; const val ST_NOISE_TAU = 0.005; const val ST_NOISE_PEAK = 0.05
    const val ST_FROM = 180.0; const val ST_TO = 140.0; const val ST_TAU = 0.035; const val ST_PEAK = 0.045; const val ST_ATTACK = 0.002
    const val ST_END = 0.12; const val ST_OFF_PITCH = 0.84; const val ST_GAP = 0.12; const val ST_TRIM = 0.62
    const val LIMIT = 1.2; const val OFF_RAMP = 0.02
    val page = Color(0xFF0B0B0C); val body = Color(0xFF151517); val ink = Color(0xFFE8E6E1); val muted = Color(0xFF8A8A8A)
    val dotOff = doubleArrayOf(58.0, 58.0, 60.0); val dotOn = doubleArrayOf(255.0, 181.0, 71.0)   // #3A3A3C → #FFB547
}

private fun clampD(v: Double, a: Double, b: Double) = min(b, max(a, v))
private fun sstep(e0: Double, e1: Double, x: Double): Double { val c = clampD((x - e0) / (e1 - e0), 0.0, 1.0); return c * c * (3 - 2 * c) }

/** cubic-bezier timing, solved by bisection like sunlight.js */
class Bezier(private val x1: Double, private val y1: Double, private val x2: Double, private val y2: Double) {
    operator fun invoke(x: Double): Double {
        if (x <= 0) return 0.0
        if (x >= 1) return 1.0
        var lo = 0.0; var hi = 1.0; var t = x
        repeat(48) {
            t = (lo + hi) / 2
            val bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t
            if (bx < x) lo = t else hi = t
        }
        t = (lo + hi) / 2
        return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
    }
}

object Sun {
    fun pOf(cx: Double) = (cx - SunP.CX0) / SunP.TRAVEL
    fun tau(p: Double): Pair<Double, Double> {
        val q = clampD(p, -0.05, 1.05); val h = 1 - (1 - q) * (1 - q)
        return Pair(SunP.TX0 + (SunP.TX1 - SunP.TX0) * h, SunP.TY + SunP.TY_ARC * sin(PI * clampD(p, 0.0, 1.0)))
    }
    fun gate(p: Double) = sstep(0.0, SunP.GATE, p)
    val driftTx = -SunP.DRIFT_SHIFT * (1 - SunP.K * SunP.TY) / (SunP.ZB + SunP.K * 88)
    fun kOf(v: Double) = clampD(abs(v) / SunP.K_REF, 0.0, 1.0) * (if (v < 0) SunP.OFF_K else 1.0)
    private fun overpull(e: Double) = SunP.OVERPULL * tanh(e / SunP.OVERPULL)
    fun shown(x: Double) = if (x > SunP.CX1) SunP.CX1 + overpull(x - SunP.CX1) else if (x < SunP.CX0) SunP.CX0 - overpull(SunP.CX0 - x) else x
    fun bladeX(p: Double): Double { val (tx, ty) = tau(p); return SunP.WX1 - (SunP.ZB + SunP.K * 88) / (1 - SunP.K * ty) * tx }
    fun pan(p: Double) = clampD(SunP.AIR_PAN * (bladeX(p) - 300) / 300, -1.0, 1.0)
    // the loop's first frame (p = 0.6 mid-move, k 0.854) caps the direct term, the shaft and the motes
    const val K0 = 0.854
    private val peakRef: Double by lazy { val (tx, ty) = tau(0.6); (1 + SunP.K_WALL * K0) / sqrt(tx * tx + ty * ty + 1) }
    fun wallLift(tx: Double, ty: Double, k: Double): Double { val d = (1 + SunP.K_WALL * k) / sqrt(tx * tx + ty * ty + 1); return (1 + SunP.K_WALL * k) * min(1.0, peakRef / d) * (1 - 0.01 * sstep(1.0005, 1.02, d / peakRef)) }   // frames with a more frontal sun are held 1% under the first frame's level
    fun driftProfile(u: Double, a: Double, L: Double, b: Double): Double {
        if (u <= 0) return 0.0
        val tot = a / 2 + L + b / 2
        if (u < a) { val c = u / a; return a * (c * c * c - c * c * c * c / 2) / tot }
        if (u < a + L) return (a / 2 + u - a) / tot
        if (u < a + L + b) { val c = (u - a - L) / b; return (a / 2 + L + b * (c - c * c * c + c * c * c * c / 2)) / tot }
        return 1.0
    }
    /** the window mask from (x, y, z) along (tx, ty, 1), for the motes on the CPU */
    fun winMask(x: Double, y: Double, z: Double, tx: Double, ty: Double): Double {
        val lam = (SunP.ZB + SunP.K * y - z) / (1 - SunP.K * ty)
        if (lam <= 0) return 0.0
        val qx = x + lam * tx; val qy = y + lam * ty; val t = lam * sqrt(1 + tx * tx + ty * ty)
        val w = clampD(0.045 * (t - 215), 1.5, 14.0)
        fun box(v: Double, lo: Double, hi: Double) = sstep(lo - w / 2, lo + w / 2, v) * (1 - sstep(hi - w / 2, hi + w / 2, v))
        var m = box(qx, SunP.WX0, SunP.WX1) * box(qy, SunP.WY0, SunP.WY1)
        for (c in doubleArrayOf(SunP.BAR1, SunP.BAR2)) m *= 1 - box(qx, c - SunP.BAR / 2, c + SunP.BAR / 2)
        val yc = SunP.YC
        return m * (1 - box(qy, yc - SunP.BAR / 2, yc + SunP.BAR / 2))
    }
}

/** one dial move: x(τ) = x0 + (to + σ·5 − x0)·E(τ) + v0·D·τ(1−τ)², then 220 ms back */
class Move(val t0: Double, val x0: Double, val v0: Double, val on: Boolean) {
    val target = if (on) SunP.CX1 else SunP.CX0
    private val sg = if (on) 1.0 else -1.0
    fun pos(t: Double): Double {
        val r = t - t0; val top = target + sg * SunP.OVER
        if (r <= 0) return x0
        if (r < SunP.D) { val s = r / SunP.D; return x0 + (top - x0) * SunP.EASE(s) + v0 * SunP.D * s * (1 - s) * (1 - s) }
        if (r < SunP.D + SunP.BACK_S) return top - sg * SunP.OVER * SunP.BACK((r - SunP.D) / SunP.BACK_S)
        return target
    }
    fun vel(t: Double): Double { val h = 1.0 / 4800; return (pos(t + h) - pos(t - h)) / (2 * h) }
}

// MARK: motes and blue noise (same seeds as the web build)

private fun mulberry(seed: Int): () -> Double {
    var a = seed
    return {
        a += 0x6D2B79F5
        var t = a
        t = (t xor (t ushr 15)) * (t or 1)
        t = t xor (t + ((t xor (t ushr 7)) * (t or 61)))
        ((t xor (t ushr 14)).toLong() and 0xffffffffL).toDouble() / 4294967296.0
    }
}
class Mote(val x: Double, val y: Double, val z: Double, val r: Double, val b: Double, val ph: DoubleArray)
val MOTES: List<Mote> by lazy {
    val r = mulberry(0x017); fun L(a: Double, b: Double) = a + (b - a) * r()
    List(64) { Mote(L(0.0, 600.0), L(0.0, 176.0), L(8.0, 100.0), L(0.8, 1.3), L(0.45, 1.0), doubleArrayOf(L(0.0, 2 * PI), L(0.0, 2 * PI), L(0.0, 2 * PI))) }
}
/** period exactly 7.5 s */
fun motePos(m: Mote, t: Double): DoubleArray {
    val w = 2 * PI / 7.5
    return doubleArrayOf(m.x + 7 * sin(w * t + m.ph[0]) + 2.5 * sin(2 * w * t + m.ph[1]), m.y + 4 * sin(w * t + m.ph[1]) + 2 * sin(3 * w * t + m.ph[2]), m.z)
}
/** 64×64 void and cluster (toroidal Gaussian energy, σ 1.5); ranks over 0…255 */
private val blueNoise: IntArray by lazy {
    val n = 64; val N = n * n
    val ker = FloatArray(N); for (y in 0 until n) for (x in 0 until n) { val dx = min(x, n - x); val dy = min(y, n - y); ker[y * n + x] = exp(-(dx * dx + dy * dy) / 4.5).toFloat() }
    val on = ByteArray(N); val E = FloatArray(N); val rank = IntArray(N)
    fun put(p: Int, sg: Float) {
        val px = p % n; val py = p / n; on[p] = if (sg > 0) 1 else 0
        for (y in 0 until n) { val ry = ((y - py + n) % n) * n; val row = y * n; for (x in 0 until n) E[row + x] += sg * ker[ry + (x - px + n) % n] }
    }
    fun pick(want: Int, best: Boolean): Int {
        var b = -1; var bv = if (best) Float.NEGATIVE_INFINITY else Float.POSITIVE_INFINITY
        for (p in 0 until N) if (on[p].toInt() == want && (if (best) E[p] > bv else E[p] < bv)) { bv = E[p]; b = p }
        return b
    }
    val rnd = mulberry(0x017b1e)
    var ones = 0
    while (ones < N / 10) { val p = (rnd() * N).toInt(); if (on[p].toInt() == 0) { put(p, 1f); ones++ } }
    while (true) { val c = pick(1, true); put(c, -1f); val v = pick(0, false); if (v == c) { put(c, 1f); break }; put(v, 1f) }
    val start = on.copyOf(); val e0 = E.copyOf()
    for (r in ones - 1 downTo 0) { val c = pick(1, true); put(c, -1f); rank[c] = r }
    start.copyInto(on); e0.copyInto(E)
    for (r in ones until N) { val v = pick(0, false); put(v, 1f); rank[v] = r }
    IntArray(N) { rank[it] * 256 / N }
}

// MARK: the wall shader (AGSL, Android 13+)

private const val SUN_AGSL = """
uniform float2 uSize;     // wall, scene units
uniform float uPxS;       // device px per scene unit
uniform float uPillR;
uniform float uRim;       // width of the edge highlight, device px
uniform float2 uDial;     // R, cy
uniform float uGrain;     // grain cell, scene units
uniform float4 uSunA;     // tx, ty, dial x, gate
uniform float4 uSunB;     // the reduced-motion crossfade target
uniform float4 uLift;     // wall lift A, shaft lift A, wall lift B, shaft lift B
uniform float uMixB;
uniform int uMN;
uniform float4 uMote[64]; // x, y (device px from the top-left), σ (device px), brightness
uniform shader uBN;       // 64×64 blue-noise ranks, raw

const float ZB = 150.0; const float KT = 0.5;
const float WX0 = 40.0; const float WX1 = 384.0; const float WY0 = 71.0; const float WY1 = 314.0; const float BAR = 10.0;
const float C1 = 146.66667; const float C2 = 253.33333; const float YC = 206.94;
const float3 CSUN = float3(1.0, 0.90, 0.76); const float3 CSKY = float3(0.66, 0.76, 0.95); const float3 CAMB = float3(0.85, 0.82, 0.78);
const float3 ALB = float3(0.74, 0.71, 0.665);

float sst(float a, float b, float x) { float c = clamp((x - a) / (b - a), 0.0, 1.0); return c * c * (3.0 - 2.0 * c); }
float sbox(float v, float lo, float hi, float w) { return sst(lo - w * 0.5, lo + w * 0.5, v) * (1.0 - sst(hi - w * 0.5, hi + w * 0.5, v)); }
float winMask(float3 X, float2 tv, float skyA) {
  float lam = (ZB + KT * X.y - X.z) / (1.0 - KT * tv.y);
  if (lam <= 0.0) return 0.0;
  float qx = X.x + lam * tv.x; float qy = X.y + lam * tv.y; float t = lam * sqrt(1.0 + dot(tv, tv));
  float w = skyA > 0.0 ? max(skyA * t, 0.8) : clamp(0.045 * (t - 215.0), 1.5, 14.0);
  float m = sbox(qx, WX0, WX1, w) * sbox(qy, WY0, WY1, w);
  m *= 1.0 - sbox(qx, C1 - BAR * 0.5, C1 + BAR * 0.5, w);
  m *= 1.0 - sbox(qx, C2 - BAR * 0.5, C2 + BAR * 0.5, w);
  return m * (1.0 - sbox(qy, YC - BAR * 0.5, YC + BAR * 0.5, w));
}
float2 winMask2(float3 X, float2 tv) {
  float lam = (ZB + KT * X.y - X.z) / (1.0 - KT * tv.y);
  if (lam <= 0.0) return float2(0.0);
  float qx = X.x + lam * tv.x; float qy = X.y + lam * tv.y; float t = lam * sqrt(1.0 + dot(tv, tv));
  float w = clamp(0.045 * (t - 215.0), 1.5, 14.0);
  float o = sbox(qx, WX0, WX1, w) * sbox(qy, WY0, WY1, w);
  float b = (1.0 - sbox(qx, C1 - BAR * 0.5, C1 + BAR * 0.5, w)) * (1.0 - sbox(qx, C2 - BAR * 0.5, C2 + BAR * 0.5, w))
          * (1.0 - sbox(qy, YC - BAR * 0.5, YC + BAR * 0.5, w));
  return float2(o, o * b);
}
float hsh(float2 p, float seed) { return fract(sin(dot(p, float2(127.1, 311.7)) + seed * 74.7) * 43758.5453); }
float3 vnoise(float2 x, float cell, float seed) {
  float2 q = x / cell; float2 i = floor(q); float2 fr = q - i; float2 u = fr * fr * (3.0 - 2.0 * fr); float2 du = 6.0 * fr * (1.0 - fr);
  float a = hsh(i, seed); float b = hsh(i + float2(1.0, 0.0), seed); float c = hsh(i + float2(0.0, 1.0), seed); float d = hsh(i + float2(1.0, 1.0), seed);
  float v = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  return float3(v, du.x * ((b - a) + (a - b - c + d) * u.y) / cell, du.y * ((c - a) + (a - b - c + d) * u.x) / cell);
}
float3 shade(float X, float Y, float4 sun, float kw, float kv, float3 alb, float3 n, float msky, float off, float dust) {
  float2 tv = sun.xy; float g = sun.w; float3 s = normalize(float3(tv, 1.0));
  float R = uDial.x;
  float2 pd = float2(X - sun.z, Y - uDial.y); float r0 = length(pd);
  float inside = sst(R + 0.75 / uPxS, R - 0.75 / uPxS, r0);
  float e = clamp((r0 - (R - 7.0)) / 7.0, 0.0, 0.999);
  float hz = 14.0 - 7.0 * (1.0 - sqrt(1.0 - e * e)); float slope = e / sqrt(1.0 - e * e);
  float3 nt = normalize(float3(pd / max(r0, 1e-4) * slope, 1.0));
  float M = winMask(float3(X, Y, 0.0), tv, 0.0);
  float2 dd = tv * 14.0; float u = clamp(-dot(pd, dd) / (dot(dd, dd) + 1e-9), 0.0, 1.0);
  float tsh = sst(R - 1.4, R + 1.4, length(pd + u * dd));
  float ao = r0 > R ? 1.0 - 0.55 * exp(-(r0 - R) / 9.0) : 1.0;
  float3 Ew = 1.55 * g * kw * M * tsh * max(0.0, dot(n, s)) * CSUN + 0.10 * (0.18 + 0.82 * msky) * ao * CSKY + 0.010 * ao * CAMB;
  float Mt = winMask(float3(X, Y, hz), tv, 0.0); float mskyT = winMask(float3(X, Y, hz), float2(-0.55, 0.36), 0.20);
  float up = 0.55 + 0.45 * nt.z + 0.25 * nt.y;
  float3 Et = 1.55 * g * kw * Mt * max(0.0, dot(nt, s)) * CSUN + 0.10 * (0.25 + 0.75 * mskyT) * up * CSKY + 0.010 * up * CAMB;
  float3 c = mix(alb * Ew, ALB * 1.10 * Et, inside);
  // the shaft: 24 steps of 160/24 u, σ 0.0055·32/24 so the integral matches the web build's 32 steps
  float vs = 0.0;
  if (g > 0.0) {
    for (int i = 0; i < 24; i++) {
      float z = (float(i) + off) * 6.6666667; float2 mm = winMask2(float3(X, Y, z), tv);
      vs += (mm.x - (mm.x - mm.y) * 1.5) * exp(-z / 45.0);
    }
  }
  vs = max(vs, 0.0);
  c += g * 0.0055 * kv * vs * 6.6666667 * (1.0 - 0.85 * inside) * 1.55 * CSUN;
  c += dust * 0.9 * CSUN;
  return pow(1.0 - exp(-1.6 * c), float3(1.0 / 2.2));
}
half4 main(float2 px) {
  float X = px.x / uPxS; float Y = uSize.y - px.y / uPxS;
  float2 q = abs(float2(X, Y) - uSize * 0.5) - (uSize * 0.5 - uPillR);
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uPillR;
  float cov = clamp(0.5 - sd * uPxS, 0.0, 1.0);
  if (cov <= 0.0) return half4(0.0);
  float2 bq = float2(mod(floor(px.x), 64.0), mod(floor(uSize.y * uPxS - px.y), 64.0)) + 0.5;
  float bn = uBN.eval(bq).r; float off = uBN.eval(mod(bq + float2(29.0, 47.0), 64.0)).r;
  float2 W = float2(X, Y);
  float mott = (vnoise(W, 96.0, 3.0).x - 0.5) * 0.72 + (vnoise(W, 38.0, 5.0).x - 0.5) * 0.48;
  float3 g1 = vnoise(W, uGrain, 11.0); float3 g2 = vnoise(W, uGrain * 2.25, 13.0);
  float2 gr = 0.55 * g1.yz + 0.35 * g2.yz;
  float3 n = normalize(float3(-gr, 1.0));
  float3 alb = ALB * (1.0 + 0.06 * mott);
  float msky = winMask(float3(X, Y, 0.0), float2(-0.55, 0.36), 0.20);
  float dust = 0.0;
  for (int i = 0; i < 64; i++) {
    if (i >= uMN) break;
    float4 m = uMote[i]; float2 d = px - m.xy; float r2 = dot(d, d); float s2 = m.z * m.z;
    if (r2 < 25.0 * s2) dust += m.w * exp(-r2 / (2.0 * s2));
  }
  float3 col = shade(X, Y, uSunA, uLift.x, uLift.y, alb, n, msky, off, dust);
  if (uMixB > 0.0) col = mix(col, shade(X, Y, uSunB, uLift.z, uLift.w, alb, n, msky, off, dust), uMixB);
  col *= 1.0 - 0.45 * exp(-(uSize.y - Y) / 6.0);
  // a 1 u inner rim along the capsule edge: a lift of about 6 levels over a dark wall that fades out on bright light
  float depth = -sd * uPxS; float rim = clamp(depth * 2.0, 0.0, 1.0) * (1.0 - clamp(depth - (max(uRim, 1.0) - 0.5), 0.0, 1.0));
  col = mix(col, float3(1.0), rim * 0.03);
  col += (2.0 / 255.0) * (bn - 0.5);
  return half4(half3(col * cov), half(cov));
}
"""

class Sample(val tx: Double, val ty: Double, val dialX: Double, val g: Double, val kw: Double, val kv: Double, val kd: Double)

private class SunShader {
    private val shader = RuntimeShader(SUN_AGSL)
    private val bn = Bitmap.createBitmap(IntArray(64 * 64) { val v = blueNoise[it]; android.graphics.Color.argb(255, v, v, v) }, 64, 64, Bitmap.Config.ARGB_8888)
    private val motes = FloatArray(256)
    val paint = Paint()
    init {
        shader.setInputBuffer("uBN", BitmapShader(bn, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT).apply { filterMode = BitmapShader.FILTER_MODE_NEAREST })
        paint.shader = shader
    }
    fun update(L: SunP.Layout, pxS: Float, rimPx: Float, grain: Float, a: Sample, b: Sample, mixB: Double, moteList: List<FloatArray>) {
        shader.setFloatUniform("uSize", (L.tw / L.sc).toFloat(), (L.th / L.sc).toFloat())
        shader.setFloatUniform("uPxS", pxS); shader.setFloatUniform("uRim", rimPx); shader.setFloatUniform("uPillR", (L.tr / L.sc).toFloat())
        shader.setFloatUniform("uDial", (L.R / L.sc).toFloat(), (L.cy / L.sc).toFloat()); shader.setFloatUniform("uGrain", grain)
        shader.setFloatUniform("uSunA", a.tx.toFloat(), a.ty.toFloat(), a.dialX.toFloat(), a.g.toFloat())
        shader.setFloatUniform("uSunB", b.tx.toFloat(), b.ty.toFloat(), b.dialX.toFloat(), b.g.toFloat())
        shader.setFloatUniform("uLift", a.kw.toFloat(), a.kv.toFloat(), b.kw.toFloat(), b.kv.toFloat())
        shader.setFloatUniform("uMixB", mixB.toFloat())
        motes.fill(0f); moteList.forEachIndexed { i, m -> m.copyInto(motes, i * 4) }
        shader.setIntUniform("uMN", moteList.size); shader.setFloatUniform("uMote", motes)
    }
    fun recycle() = bn.recycle()
}

/** Below Android 13: the six panes projected on the CPU (wall point = window point − λ·τ), blurred, and the dial's capsule shadow. */
private fun DrawScope.drawFallbackWall(L: SunP.Layout, s: Sample) {
    val k = size.width / (L.tw / L.sc); val H = L.th / L.sc
    drawRect(Color(0xFF4D4F54))
    fun wall(qx: Double, qy: Double): Offset {
        val y = qy * (1 - SunP.K * s.ty) - s.ty * SunP.ZB; val lam = (SunP.ZB + SunP.K * y) / (1 - SunP.K * s.ty)
        return Offset(((qx - lam * s.tx) * k).toFloat(), ((H - y) * k).toFloat())
    }
    val c1 = SunP.BAR1; val c2 = SunP.BAR2
    val yc = SunP.YC; val hb = SunP.BAR / 2
    val xs = listOf(SunP.WX0 to c1 - hb, c1 + hb to c2 - hb, c2 + hb to SunP.WX1); val ys = listOf(SunP.WY0 to yc - hb, yc + hb to SunP.WY1)
    val light = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.argb((255 * clampD(s.g * min(1.0, s.kw), 0.0, 1.0)).toInt(), 237, 222, 199)
        maskFilter = BlurMaskFilter(4 * density, BlurMaskFilter.Blur.NORMAL)
    }
    val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.argb((140 * s.g).toInt(), 0, 0, 0); maskFilter = BlurMaskFilter((1.4 * k).toFloat(), BlurMaskFilter.Blur.NORMAL)
    }
    val R = L.R / L.sc; val cy = H - L.cy / L.sc
    drawIntoCanvas { cv ->
        for ((x0, x1) in xs) for ((y0, y1) in ys) {
            val a = wall(x0, y0); val b = wall(x1, y0); val c = wall(x1, y1); val d = wall(x0, y1)
            val p = Path().apply { moveTo(a.x, a.y); lineTo(b.x, b.y); lineTo(c.x, c.y); lineTo(d.x, d.y); close() }
            cv.nativeCanvas.drawPath(p, light)
        }
        // the gnomon shadow: the dial's disc swept 14 u along τ, as a filled capsule
        val len = (14 * hypot(s.tx, s.ty) * k).toFloat(); val rr = (R * k).toFloat()
        cv.nativeCanvas.save()
        cv.nativeCanvas.translate((s.dialX * k).toFloat(), (cy * k).toFloat())
        cv.nativeCanvas.rotate(Math.toDegrees(kotlin.math.atan2(-s.ty, s.tx)).toFloat())
        cv.nativeCanvas.drawRoundRect(-rr, -rr, rr + len, rr, rr, rr, shadow)
        cv.nativeCanvas.restore()
    }
    drawCircle(Color((0.36 + 0.5 * s.g).toFloat(), (0.36 + 0.45 * s.g).toFloat(), (0.37 + 0.38 * s.g).toFloat()), (R * k).toFloat(), Offset((s.dialX * k).toFloat(), (cy * k).toFloat()))
    // the 1 u inner rim along the capsule edge: white at 3%, about 6 levels over a dark wall
    val bu = (size.height / L.th).toFloat(); val ph = size.height / 2
    val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.argb((255 * SunP.RIM).toInt(), 255, 255, 255) }
    val rp = Path().apply {
        fillType = Path.FillType.EVEN_ODD
        addRoundRect(android.graphics.RectF(0f, 0f, size.width, size.height), ph, ph, Path.Direction.CW)
        addRoundRect(android.graphics.RectF(bu, bu, size.width - bu, size.height - bu), ph - bu, ph - bu, Path.Direction.CW)
    }
    drawIntoCanvas { it.nativeCanvas.drawPath(rp, ring) }
}

// MARK: sound: an AudioTrack float stream at 48 kHz, air and the settle knock through tanh(1.2x)/tanh(1.2)

private class SunAudio {
    @Volatile private var gT = 0.0; @Volatile private var fT = SunP.AIR_FC; @Volatile private var panT = 0.0; @Volatile private var masterT = 1.0
    private val pending = java.util.concurrent.ConcurrentLinkedQueue<Pair<FloatArray, Double>>()
    @Volatile private var running = false
    private var thread: Thread? = null

    fun start() {
        if (running) return
        running = true
        thread = Thread {
            val sr = SunP.SR.toDouble(); val block = 256
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(SunP.SR).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                .setBufferSizeInBytes(block * 8 * 4).setTransferMode(AudioTrack.MODE_STREAM).build()
            track.play()
            val noise = xorshift(2 * SunP.SR, 0x017); var ni = 0
            var x1 = 0.0; var x2 = 0.0; var y1 = 0.0; var y2 = 0.0; var b0 = 0.0; var b2 = 0.0; var a1 = 0.0; var a2 = 0.0
            var g = 0.0; var f = SunP.AIR_FC; var pan = 0.0; var master = masterT
            val a = 1 - exp(-1 / (0.012 * sr)); val am = 1 - exp(-1 / (SunP.OFF_RAMP / 3 * sr)); val nrm = tanh(SunP.LIMIT)
            val voices = ArrayList<Triple<FloatArray, IntArray, Double>>()
            val out = FloatArray(block * 2)
            while (running) {
                while (true) { val v = pending.poll() ?: break; voices.add(Triple(v.first, intArrayOf(0), v.second)) }
                for (i in 0 until block) {
                    g += (gT - g) * a; f += (fT - f) * a; pan += (panT - pan) * a; master += (masterT - master) * am
                    if (i % 32 == 0) { val w = 2 * PI * f / sr; val al = sin(w) / (2 * SunP.AIR_Q); val a0 = 1 + al; b0 = al / a0; b2 = -al / a0; a1 = -2 * cos(w) / a0; a2 = (1 - al) / a0 }
                    val xn = noise[ni].toDouble(); ni = (ni + 1) % noise.size
                    val y = b0 * xn + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = xn; y2 = y1; y1 = y
                    var l = y * g * cos((pan + 1) * PI / 4); var r = y * g * sin((pan + 1) * PI / 4)
                    for (v in voices) { val idx = v.second[0]; if (idx < v.first.size) { val s = v.first[idx].toDouble(); v.second[0] = idx + 1; val pp = v.third
                        l += s * (if (pp <= 0) 1.0 else 1 - pp); r += s * (if (pp >= 0) 1.0 else 1 + pp) } }
                    out[2 * i] = (tanh(SunP.LIMIT * l * master) / nrm).toFloat(); out[2 * i + 1] = (tanh(SunP.LIMIT * r * master) / nrm).toFloat()
                }
                voices.removeAll { it.second[0] >= it.first.size }
                track.write(out, 0, out.size, AudioTrack.WRITE_BLOCKING)
            }
            track.stop(); track.release()
        }.apply { priority = Thread.MAX_PRIORITY; start() }
    }
    fun air(k: Double, off: Boolean, pan: Double) { gT = SunP.AIR_GAIN * k * k * (if (off) SunP.AIR_OFF else 1.0); fT = SunP.AIR_FC + SunP.AIR_FC_SPAN * k; panT = pan }
    fun setOn(on: Boolean) { masterT = if (on) 1.0 else 0.0 }
    /** a knuckle on plaster: a 2.2 kHz band of noise (τ 5 ms) over a sine 180 → 140 Hz (τ 35 ms); ×0.84 pitch when off */
    fun settle(on: Boolean, pan: Double) {
        if (!running) return
        val sr = SunP.SR.toDouble(); val fm = if (on) 1.0 else SunP.ST_OFF_PITCH; val n = (SunP.ST_END * sr).toInt()
        val out = FloatArray(n); val nz = xorshift((0.06 * sr).toInt(), 0x17ab)
        val w = 2 * PI * SunP.ST_NOISE_HZ * fm / sr; val al = sin(w) / (2 * SunP.ST_NOISE_Q); val a0 = 1 + al
        val nb0 = al / a0; val nb2 = -al / a0; val na1 = -2 * cos(w) / a0; val na2 = (1 - al) / a0
        var nx1 = 0.0; var nx2 = 0.0; var ny1 = 0.0; var ny2 = 0.0; var ph = 0.0
        for (i in 0 until n) {
            val t = i / sr
            ph += 2 * PI * (SunP.ST_TO + (SunP.ST_FROM - SunP.ST_TO) * exp(-t / SunP.ST_TAU)) * fm / sr
            val env = if (t < SunP.ST_ATTACK) t / SunP.ST_ATTACK else exp(-(t - SunP.ST_ATTACK) / SunP.ST_TAU)
            val tail = if (t > SunP.ST_END - 0.02) (SunP.ST_END - t) / 0.02 else 1.0
            var s = SunP.ST_PEAK * env * tail * sin(ph)
            if (i < nz.size) {
                val x = nz[i].toDouble(); val y = nb0 * x + nb2 * nx2 - na1 * ny1 - na2 * ny2; nx2 = nx1; nx1 = x; ny2 = ny1; ny1 = y
                s += SunP.ST_NOISE_PEAK * (if (t < SunP.ST_ATTACK) t / SunP.ST_ATTACK else exp(-(t - SunP.ST_ATTACK) / SunP.ST_NOISE_TAU)) * y
            }
            out[i] = (s * SunP.ST_TRIM).toFloat()
        }
        pending.add(out to clampD(pan, -1.0, 1.0))
    }
    fun stop() { running = false; thread?.join(200); thread = null }
    companion object {
        fun xorshift(n: Int, seed: Int): FloatArray {
            var x = if (seed == 0) 1 else seed
            return FloatArray(n) { x = x xor (x shl 13); x = x xor (x ushr 17); x = x xor (x shl 5); ((x.toLong() and 0xffffffffL).toDouble() / 4294967296.0 * 2 - 1).toFloat() }
        }
    }
}

// MARK: model: a fixed 240 Hz step

class SunModel(private val haptic: () -> Unit) {
    enum class Mode { REST, MOVE, SPRING, DRAG, GUIDE }
    var checked by mutableStateOf(false)
    var soundOn by mutableStateOf(true)
    var fine by mutableStateOf(false)
    var reduced = false
    private var t = 0.0; private var acc = 0.0; private var lastNow = -1.0
    var mode = Mode.REST; private set
    private var x = SunP.CX0; private var v = 0.0; private var move: Move? = null; private var lpV = 0.0; private var dragRaw = SunP.CX0; private var target = SunP.CX0
    private var dustT = 0.0; private var settled = true; private var quiet = false; private var dir = true; private var g0 = 0.0
    private var drR0 = 0.0; private var drT0 = Double.POSITIVE_INFINITY; private var drFrozen = 0.0
    private var entryAt: Double? = SunP.ENTRY_AT; private var demoPhase = -1; private var demoNext = 0.0; private var demoPlan = false
    private var fadeT0 = -1.0; private var fadeFrom = 0.0
    private var lastSettle = -1e9
    private val audio = SunAudio()

    fun setup(reducedMotion: Boolean, hasMouse: Boolean) {
        reduced = reducedMotion; fine = hasMouse
        if (reduced) { checked = true; x = SunP.CX1; entryAt = null } else demoPlan = !hasMouse
    }
    fun pointerSeen() { if (!fine) { fine = true; demoPhase = -1; demoPlan = false } }
    val curX: Double get() = when (mode) { Mode.MOVE -> move!!.pos(t); Mode.SPRING -> Sun.shown(x); Mode.GUIDE -> guideX(t); else -> x }
    private val curV: Double get() = when (mode) { Mode.MOVE -> move!!.vel(t); Mode.DRAG -> lpV; Mode.GUIDE -> (guideX(t + 1e-3) - guideX(t - 1e-3)) / 2e-3; else -> v }
    /** the guided drag: p = 1 − (1 − 0.5)·(1 − cos 2πu)/2, eased in and out on each leg */
    private fun guideX(tt: Double): Double { val u = clampD((tt - g0) / SunP.GUIDE, 0.0, 1.0); return SunP.CX1 - SunP.TRAVEL * (1 - SunP.GUIDE_TO) * (1 - cos(2 * PI * u)) / 2 }
    private fun driftNow(tt: Double): Double = when {
        reduced -> 0.0
        drT0 == Double.POSITIVE_INFINITY -> drFrozen
        else -> drR0 + (1 - drR0) * Sun.driftProfile(tt - drT0, SunP.DRIFT_IN, SunP.DRIFT_HOLD, SunP.DRIFT_OUT)
    }
    private fun driftOn(t0: Double) { val r = driftNow(t); drR0 = r; drT0 = t0; drFrozen = r }
    private fun driftOff() { val r = driftNow(t); drR0 = r; drT0 = Double.POSITIVE_INFINITY; drFrozen = r }

    private fun toggle(on: Boolean, source: String) {
        if (on == checked && mode != Mode.SPRING && mode != Mode.DRAG) return
        checked = on
        if (reduced) { fadeT0 = t; fadeFrom = x; x = if (on) SunP.CX1 else SunP.CX0; v = 0.0; mode = Mode.REST; if (source != "demo" && source != "entry") settleSound(on); return }
        move = Move(t, curX, curV, on); mode = Mode.MOVE
        if (on) driftOn(t + SunP.DRIFT_START * SunP.D) else driftOff()
        settled = false; quiet = source == "demo" || source == "entry"; dir = on
    }
    fun userToggle(on: Boolean) { stopAuto(); if (soundOn) audio.start(); toggle(on, "user") }
    private fun stopAuto() { demoPhase = -1; entryAt = null }
    private fun settleSound(on: Boolean) {
        val now = System.nanoTime() / 1e9; if (now - lastSettle < SunP.ST_GAP) return; lastSettle = now
        audio.settle(on, Sun.pan(Sun.pOf(curX))); haptic()
    }
    fun setSound(on: Boolean) { soundOn = on; if (on) audio.start(); audio.setOn(on) }
    fun dragBegan() { stopAuto(); if (soundOn) audio.start(); driftOff(); x = curX; mode = Mode.DRAG; lpV = 0.0; dragRaw = x }
    fun dragTo(raw: Double) { dragRaw = raw }
    fun dragEnded() {
        val vv = lpV; val on = if (abs(vv) > SunP.V_TOGGLE) vv > 0 else Sun.pOf(dragRaw) >= 0.5
        checked = on; if (on) driftOn(t + 0.2) else driftOff()
        mode = Mode.SPRING; v = clampD(vv, -SunP.V_MAX, SunP.V_MAX); x = Sun.shown(dragRaw); target = if (on) SunP.CX1 else SunP.CX0
        settled = false; quiet = false; dir = on
    }
    private fun step(dt: Double) {
        t += dt
        if (!reduced) dustT += dt
        when (mode) {
            Mode.DRAG -> { val nx = Sun.shown(dragRaw); val vv = (nx - x) / dt; x = nx; lpV += dt / (SunP.DRAG_TAU + dt) * (vv - lpV) }
            Mode.SPRING -> {
                val a = -SunP.SPRING_K * (x - target) - SunP.SPRING_C * v; v += a * dt; x += v * dt
                if (!settled && abs(x - target) < 0.5) { settled = true; settleSound(dir) }
                if (abs(x - target) < 0.01 && abs(v) < 0.5) { x = target; v = 0.0; mode = Mode.REST }
            }
            Mode.GUIDE -> if (t - g0 >= SunP.GUIDE) { x = SunP.CX1; v = 0.0; mode = Mode.REST }
            Mode.MOVE -> {
                val m = move!!; val r = t - m.t0
                if (!settled && r >= SunP.D) { settled = true; if (!quiet) settleSound(m.on) }
                if (r >= SunP.D + SunP.BACK_S) { x = m.target; v = 0.0; mode = Mode.REST }
            }
            Mode.REST -> {}
        }
        if (mode == Mode.REST && !checked && x == SunP.CX0) { drR0 = 0.0; drT0 = Double.POSITIVE_INFINITY; drFrozen = 0.0 }
    }
    private fun demoStep() {
        when (demoPhase) {
            0 -> { toggle(true, "demo"); demoPhase = 1; demoNext = t + SunP.D + SunP.BACK_S + SunP.HOLD_A }
            1 -> { g0 = t; x = SunP.CX1; v = 0.0; mode = Mode.GUIDE; demoPhase = 2; demoNext = t + SunP.GUIDE + SunP.HOLD_B }
            else -> { toggle(false, "demo"); demoPhase = 0; demoNext = t + SunP.D + SunP.BACK_S + SunP.HOLD_OFF }
        }
    }
    class Frame(val x: Double, val k: Double, val drift: Double, val dotP: Double, val fadeFrom: Double?, val fadeMix: Double, val dustT: Double)
    fun frame(now: Double): Frame {
        val el = if (lastNow < 0) 0.0 else min(0.1, now - lastNow); lastNow = now
        acc += el; var n = 0
        while (acc >= SunP.DT && n < SunP.MAX_STEPS) { step(SunP.DT); acc -= SunP.DT; n++ }
        if (n == SunP.MAX_STEPS) acc = 0.0
        entryAt?.let { if (t >= it) { entryAt = null; toggle(true, "entry"); if (demoPlan) { demoPhase = 1; demoNext = t + SunP.D + SunP.BACK_S + SunP.HOLD_A } } }
        if (demoPhase >= 0 && t >= demoNext && mode == Mode.REST) demoStep()
        val cx = curX; val vv = curV; val k = if (reduced) 0.0 else Sun.kOf(vv)
        var from: Double? = null; var mix = 1.0; var dotP = Sun.pOf(cx)
        if (fadeT0 >= 0) {
            mix = clampD((t - fadeT0) / SunP.REDUCED_FADE, 0.0, 1.0); from = fadeFrom; dotP = Sun.pOf(fadeFrom) + (Sun.pOf(cx) - Sun.pOf(fadeFrom)) * mix
            if (mix >= 1) fadeT0 = -1.0
        }
        audio.air(if (reduced || (quiet && mode == Mode.MOVE)) 0.0 else k, vv < 0, Sun.pan(Sun.pOf(cx)))
        return Frame(cx, k, driftNow(t), dotP, from, mix, dustT)
    }
    fun dispose() = audio.stop()
}

// MARK: composable

@Composable
fun Sunlight(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val view = LocalView.current
    val reduced = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val model = remember {
        SunModel { view.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.CLOCK_TICK) }
    }
    var frame by remember { mutableStateOf<SunModel.Frame?>(null) }
    var shown by remember { mutableStateOf(false) }
    var nameW by remember { mutableStateOf(0f) }
    val inter = remember { FontFamily(Font(R.font.inter, FontWeight.Medium), Font(R.font.inter, FontWeight.SemiBold), Font(R.font.inter, FontWeight.Normal)) }
    DisposableEffect(Unit) { onDispose { model.dispose() } }

    BoxWithConstraints(modifier.fillMaxSize().background(SunP.page)) {
        val density = LocalDensity.current
        val dpx = density.density
        val portrait = maxWidth.value < 600f && maxHeight.value > maxWidth.value
        val L = if (portrait) SunP.port else SunP.land
        val u = min(min(720f, maxWidth.value * 0.92f) / L.bw.toFloat(), maxHeight.value * (if (portrait) 0.80f else 0.86f) / L.bh.toFloat()).toDouble()
        fun d(v: Double) = (v * u).toFloat().dp
        fun sp(v: Double) = (v / density.fontScale).sp
        val nfs = clampD(32 * u, 22.0, 32.0)
        LaunchedEffect(Unit) {
            model.setup(reduced, hasMouse())
            shown = true
            while (true) withFrameNanos { frame = model.frame(it / 1e9) }
        }
        val shader = remember { if (Build.VERSION.SDK_INT >= 33) SunShader() else null }
        DisposableEffect(shader) { onDispose { shader?.recycle() } }
        val pxS = (L.tw * u * dpx / (L.tw / L.sc)).toFloat()
        fun sample(x: Double, k: Double, drift: Double): Sample {
            val p = Sun.pOf(x); val (tx0, ty) = Sun.tau(p); val tx = tx0 + drift * Sun.driftTx; val kc = min(k, Sun.K0)
            return Sample(tx, ty, (L.cx0 + p * (L.cx1 - L.cx0)) / L.sc, Sun.gate(p), Sun.wallLift(tx, ty, k), 1 + SunP.K_VOL * kc, 1 + SunP.K_DUST * kc)
        }
        fun toLand(xu: Double) = SunP.CX0 + (xu - L.cx0) * SunP.TRAVEL / (L.cx1 - L.cx0)

        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            // one switch: the whole body is toggleable with Role.Switch, and "Sunlight" is merged in as its label
            Box(Modifier.size(d(L.bw), d(L.bh)).alpha(if (shown) 1f else 0f)
                .semantics(mergeDescendants = true) {}
                .toggleable(value = model.checked, role = Role.Switch, indication = null,
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }) { model.userToggle(it) }
                .onKeyEvent { e ->
                    if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
                    when (e.key) {
                        Key.Spacebar, Key.Enter -> { model.userToggle(!model.checked); true }
                        Key.DirectionLeft -> { model.userToggle(false); true }
                        Key.DirectionRight -> { model.userToggle(true); true }
                        else -> false
                    }
                }
                .focusable()
                .clip(RoundedCornerShape(d(L.br)))
                .background(Brush.linearGradient(listOf(Color.White.copy(alpha = 0.055f), Color.Transparent), end = Offset(L.bw.toFloat() * u.toFloat() * dpx * 0.42f, L.bh.toFloat() * u.toFloat() * dpx * 0.42f)))
                .background(SunP.body)
            ) {
                Text("LUMEN", Modifier.offset(d(L.edge), d(L.edge) - (13 * 0.136).dp).clearAndSetSemantics {},
                    style = TextStyle(fontFamily = inter, fontWeight = FontWeight.SemiBold, fontSize = sp(13.0), letterSpacing = 0.12.em, color = SunP.muted))
                // the wall
                val f = frame
                Canvas(Modifier.offset(d(L.tx), d(L.ty)).size(d(L.tw), d(L.th)).clip(RoundedCornerShape(d(L.tr)))
                    .pointerInput(L, u) {
                        awaitPointerEventScope {
                            while (true) {
                                val ev = awaitPointerEvent()
                                val ch = ev.changes.first()
                                // a mouse shows itself through hover; the guide stops and the hint changes
                                if (ev.type == PointerEventType.Enter || ev.type == PointerEventType.Move && !ch.pressed) {
                                    if (InputDevice.getDevice(ev.motionEvent?.deviceId ?: -1)?.supportsSource(InputDevice.SOURCE_MOUSE) == true) model.pointerSeen()
                                }
                                if (ev.type != PointerEventType.Press) continue
                                val sx = ch.position.x / (u * dpx); val sy = ch.position.y / (u * dpx)
                                val p = Sun.pOf(model.curX); val onDial = hypot(sx - (L.cx0 + p * (L.cx1 - L.cx0)), sy - (L.th - L.cy)) <= L.R
                                val grab = toLand(sx) - model.curX; val x0 = sx; var moving = false
                                ch.consume()
                                while (true) {
                                    val e2 = awaitPointerEvent(); val c2 = e2.changes.first()
                                    val xu = c2.position.x / (u * dpx)
                                    if (!c2.pressed) { if (moving) model.dragEnded() else model.userToggle(!model.checked); c2.consume(); break }
                                    if (!moving && onDial && !model.reduced && abs(xu - x0) >= SunP.TAP_U) { moving = true; model.dragBegan() }
                                    if (moving) { model.dragTo(toLand(xu) - grab); if (c2.positionChange() != Offset.Zero) c2.consume() }
                                }
                            }
                        }
                    }) {
                    if (f == null) return@Canvas
                    val b = sample(f.x, f.k, f.drift)
                    val a = f.fadeFrom?.let { sample(it, 0.0, f.drift) } ?: b
                    if (shader != null) {
                        val motes = ArrayList<FloatArray>()
                        if (b.g > 0) {
                            val H = L.th / L.sc; val sig = 0.6 * (if (L.sc == 1.0) u else 1.0) * dpx
                            for (i in 0 until L.motes) {
                                val m = MOTES[i]; val q = motePos(m, f.dustT)
                                val br = m.b * b.g * b.kd * Sun.winMask(q[0], q[1], q[2], b.tx, b.ty)
                                if (br >= 0.002) motes.add(floatArrayOf((q[0] * pxS).toFloat(), ((H - q[1]) * pxS).toFloat(), (sig * m.r).toFloat(), br.toFloat()))
                            }
                        }
                        val grain = if (L.sc == 1.0) 2f else (2.0 / (u * L.sc)).toFloat()
                        shader.update(L, pxS, (u * dpx).toFloat(), grain, a, b, if (f.fadeFrom != null) f.fadeMix else 0.0, motes)
                        drawIntoCanvas { it.nativeCanvas.drawRect(0f, 0f, size.width, size.height, shader.paint) }
                    } else drawFallbackWall(L, b)
                    // the recess lip over the top of the wall
                    drawRect(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.45f), Color.Transparent), endY = (6 * u * dpx).toFloat()))
                }
                // the name is the switch's visible label; the status dot sits 14 u to its right
                Text("Sunlight", Modifier.align(Alignment.BottomStart).padding(start = d(L.edge), bottom = d(L.edge) - (nfs * (1 - 0.863)).dp)
                    .onSizeChanged { nameW = it.width / dpx },
                    style = TextStyle(fontFamily = inter, fontWeight = FontWeight.Medium, fontSize = sp(nfs), letterSpacing = (-0.03).em, color = SunP.ink, lineHeight = sp(nfs)))
                Text("Nº 017", Modifier.align(Alignment.BottomEnd).padding(end = d(L.edge), bottom = d(L.edge) - (13 * (1 - 0.863)).dp).clearAndSetSemantics {},
                    style = TextStyle(fontFamily = inter, fontSize = sp(13.0), color = SunP.muted, fontFeatureSettings = "tnum", lineHeight = sp(13.0)))
                val mix = clampD(((f?.dotP ?: 0.0) - 0.35) / 0.3, 0.0, 1.0)
                Canvas(Modifier.offset((L.edge * u + nameW + 14 * u - 18 * u).toFloat().dp, ((L.bh - L.edge - 11 - 18) * u).toFloat().dp).size(d(36.0)).clearAndSetSemantics {}) {
                    val amber = Color(0xFFFFB547)
                    drawCircle(Brush.radialGradient(0f to amber.copy(alpha = 0.22f), 0.6f to amber.copy(alpha = 0.08f), 1f to Color.Transparent), alpha = mix.toFloat())
                    val c = DoubleArray(3) { SunP.dotOff[it] + (SunP.dotOn[it] - SunP.dotOff[it]) * mix }
                    drawCircle(Color((c[0] / 255).toFloat(), (c[1] / 255).toFloat(), (c[2] / 255).toFloat()), radius = (4 * u * dpx).toFloat())
                }
            }
            Spacer(Modifier.height(24.dp))
            Text(if (model.fine) "Click, drag, or press Space" else "Tap to let the sun in", Modifier.alpha(if (shown) 1f else 0f),
                style = TextStyle(fontFamily = inter, fontSize = sp(13.0), color = SunP.muted))
        }
        Text((if (model.soundOn) "Sound On" else "Sound Off"),
            Modifier.align(Alignment.TopEnd).padding(top = 20.dp, end = 24.dp)
                .toggleable(value = model.soundOn, role = Role.Switch, indication = null,
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }) { model.setSound(it) },
            style = TextStyle(fontFamily = inter, fontSize = sp(13.0), color = SunP.muted))
    }
}

/** a mouse or trackpad connected now; hover events from one switch it on later */
private fun hasMouse(): Boolean =
    InputDevice.getDeviceIds().any { id -> InputDevice.getDevice(id)?.supportsSource(InputDevice.SOURCE_MOUSE) == true }
