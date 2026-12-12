// Lumen 015 · Chrome — Jetpack Compose
// A volume control with a liquid metal level.
//
// Source only: not compiled, not run on a device.
//
// The liquid is a 48-node spring chain (same integration as chrome.js, 240 Hz fixed step). Its width
// profile is drawn by an AGSL RuntimeShader on Android 13+ (a line-for-line port of the WebGL fragment
// shader: a per-pixel mirror of a procedural studio), and below 13 by the same math evaluated on the CPU
// into a bitmap at a third of the device resolution. Sound: an AudioTrack stream that plays the music
// bed, the feedback voices and the flow hiss. Parameters match chrome.js; lengths are the web's design
// units (multiplied by u), times are seconds unless noted.

package lumen.chrome

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Paint
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.isShiftPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

// MARK: parameters (synced with chrome.js)

object ChromeP {
    const val VOL_MIN = 0; const val VOL_MAX = 100; const val VOL_DEFAULT = 84
    // geometry, landscape design units; the portrait layout draws the groove at ×0.5
    const val GROOVE_X = 40.0; const val GROOVE_W = 640.0; const val GROOVE_H = 160.0; const val TAIL_X = 56.0
    const val W = 128.0; const val LEN_MIN = 128.0; const val LEN_SPAN = 480.0
    const val BEAD_D = 88.0; const val BEAD_CX = 120.0
    const val SCALE_X0 = 120.0; const val SCALE_STEP = 24.0; const val SCALE_COUNT = 21; const val DOT_D = 8.0; const val GLOW_R = 22.0
    fun lengthOf(v: Double) = LEN_MIN + LEN_SPAN * clampD(v, 0.0, 100.0) / 100   // 128 … 608
    fun centreOf(v: Double) = 120 + 4.8 * v                                      // head centre, tick, dot
    // liquid
    const val N = 48; const val DT = 1.0 / 240; const val MAX_STEPS = 16
    const val HEAD_K = 306.0; const val HEAD_C = 12.5; const val HEAD_C_REDUCED = 35.0
    const val KS = 3000.0; const val CS = 14.0; const val CG = 2.0; const val TAU_R = 0.14
    const val PASSES = 6; const val LAMBDA = 0.35; const val A_LO = 0.3; const val A_HI = 1.8
    const val BULGE = 0.10; const val BULGE_E = 90.0; const val BULB_FROM = 190.0; const val BULB_TO = 64.0; const val HEAD_SOFT_MAX = 16.0
    const val CAPILLARY = 20.0
    const val PROF_N = 1281
    // bead
    const val BEAD_ENTER = 1; const val BEAD_EXIT = 3; const val BEAD_IN = 0.240; const val BEAD_OUT = 0.200; const val BEAD_REDUCED = 0.120
    val beadInEase = CubicBezier(0.3, 0.0, 0.1, 1.0); val beadOutEase = CubicBezier(0.2, 0.0, 0.0, 1.0)
    const val QUIVER_X = 0.06; const val QUIVER_Y = 0.04; const val QUIVER_DECAY = 8.0; const val QUIVER_HZ = 5.0
    const val GLOW_SCALE = 1.25; const val GLOW_DUR = 0.400
    // shine
    const val KEY = 2.6; const val KEY_BOOST = 1.0; const val TAU_S = 0.004; const val SPEED_FULL = 1100.0
    const val RY = 0.46; const val DRIFT = 0.04; const val PERIOD_S = 7.5
    // input
    const val KEY_DELAY_MS = 400L; const val KEY_EVERY_MS = 40L; const val KEY_BIG = 10; const val TWEEN = 0.140
    const val WHEEL_PER = 40.0; const val WHEEL_PER_BIG = 100.0; const val WHEEL_SETTLE = 0.140; const val WHEEL_NOTCH = 40.0
    // entry, guide and drift (no mouse)
    const val ENTRY_BEAD = 0.400; const val TO_POINTER = 84; const val TO_DEMO = 62
    val guideEase = CubicBezier(0.65, 0.0, 0.35, 1.0)
    val guideLegs = listOf(Triple(62.0, 78.0, 0.700), Triple(78.0, 42.0, 0.800))
    const val DRIFT_MID = 60.0; const val DRIFT_AMP = 18.0; const val DRIFT_PERIOD = 9.0
    // colours
    val page = Color(0xFF0B0B0C); val body = Color(0xFF151517); val groove = Color(0xFF0A0A0B)
    val ink = Color(0xFFE8E6E1); val muted = Color(0xFF8A8A8A); val amber = Color(0xFFFFB547)
    // Inter: ascender 0.96875 em above the baseline, cap height 0.727 em
    const val ASCENT = 0.96875f; const val CAP_H = 0.727f

    class Layout(val bw: Float, val bh: Float, val br: Float, val edge: Float, val g: Float, val gx: Float, val gy: Float,
                 val numBase: Float, val numSize: Float, val tickY: Float, val dotY: Float)
    val land = Layout(720f, 432f, 28f, 28f, 1f, 40f, 134f, 72f, 56f, 322f, 346f)
    val port = Layout(360f, 400f, 24f, 24f, 0.5f, 20f, 166f, 88f, 44f, 262f, 282f)

    // sound
    const val SR = 48000
    const val BED_SECONDS = 7.5; const val BED_BPM = 96.0; const val BED_PEAK = 0.63f; const val BED_CURVE = 1.6; const val BED_TAU = 0.045
    const val ZERO_HOLD = 0.3; const val ZERO_RAMP = 0.06; const val FADE_IN = 0.3
    val chords = listOf(doubleArrayOf(50.0, 53.0, 57.0, 60.0, 64.0), doubleArrayOf(50.0, 53.0, 57.0, 60.0, 62.0), doubleArrayOf(52.0, 55.0, 57.0, 62.0, 64.0))
    val bass = doubleArrayOf(73.42, 58.27, 65.41)
    const val PAD_GAIN = 0.045; const val PAD_CENTS = 7.0; const val PAD_XFADE = 0.7; const val PAD_CUTOFF = 900.0; const val PAD_CUTOFF_MOD = 300.0; const val PAD_Q_DB = 0.7
    const val BASS_GAIN = 0.20; const val BASS_OCT = 0.25; const val BASS_ATTACK = 0.03; const val BASS_TAU = 0.9; const val BASS_END = 2.4
    const val PLUCK_PEAK = 0.12; val pluckPattern = intArrayOf(0, 2, 3, 4, 3, 2, 1, 2); const val PLUCK_PARTIAL = 2.76; const val PLUCK_PARTIAL_GAIN = 0.12
    const val PLUCK_ATTACK = 0.003; const val PLUCK_TAU = 0.13; const val PLUCK_END = 0.52; val pluckAccent = setOf(0, 4); const val PLUCK_SOFT = 0.65
    const val DETENT_FROM = 1500.0; const val DETENT_TO = 1100.0; const val DETENT_TAU = 0.006; const val DETENT_ATTACK = 0.0004; const val DETENT_END = 0.04
    const val DETENT_PEAK_KEY = 0.06; const val DETENT_PEAK_DRAG = 0.04; const val DETENT_GAP = 0.036
    const val DROP_DELAY_MS = 60L; const val DROP_FROM = 540.0; const val DROP_TO = 180.0; const val DROP_TAU = 0.038; const val DROP_NOISE_HZ = 2400.0
    const val DROP_NOISE_TAU = 0.006; const val DROP_NOISE_GAIN = 0.4; const val DROP_END = 0.13; const val DROP_PEAK = 0.10
    const val RISE_FROM = 220.0; const val RISE_TO = 400.0; const val RISE_TAU = 0.03; const val RISE_END = 0.1; const val RISE_PEAK = 0.06
    const val FLOW_FC = 700.0; const val FLOW_FC_SPAN = 900.0; const val FLOW_Q = 1.2; const val FLOW_GAIN = 0.028; const val FLOW_SPEED = 800.0; const val FLOW_QUIET = 24.0
    const val EDGE_F = 700.0; const val EDGE_TAU = 0.012; const val EDGE_END = 0.06; const val EDGE_PEAK = 0.07
    const val LIMIT = 1.2
    fun gainOf(v: Int) = if (v <= 0) 0.0 else (v / 100.0).pow(BED_CURVE)
}

// MARK: math

fun clampD(v: Double, a: Double, b: Double) = min(b, max(a, v))
private fun modD(a: Double, n: Double): Double { val r = a % n; return if (r < 0) r + n else r }
private fun jsRound(x: Double) = floor(x + 0.5).toInt()
private fun easeOutCubic(x: Double) = 1 - (1 - clampD(x, 0.0, 1.0)).pow(3)

class CubicBezier(x1: Double, y1: Double, x2: Double, y2: Double) {
    private val cx = 3 * x1; private val bx = 3 * (x2 - x1) - cx; private val ax = 1 - cx - bx
    private val cy = 3 * y1; private val by = 3 * (y2 - y1) - cy; private val ay = 1 - cy - by
    private fun sx(t: Double) = ((ax * t + bx) * t + cx) * t
    private fun sy(t: Double) = ((ay * t + by) * t + cy) * t
    private fun dx(t: Double) = (3 * ax * t + 2 * bx) * t + cx
    operator fun invoke(p: Double): Double {
        if (p <= 0) return 0.0
        if (p >= 1) return 1.0
        var t = p
        for (i in 0 until 8) {
            val e = sx(t) - p; val d = dx(t)
            if (abs(e) < 1e-9) return sy(t)
            if (abs(d) < 1e-6) break
            t -= e / d
        }
        var lo = 0.0; var hi = 1.0; t = p
        for (i in 0 until 60) {
            val v = sx(t)
            if (abs(v - p) < 1e-10) break
            if (v < p) lo = t else hi = t
            t = (lo + hi) / 2
        }
        return sy(t)
    }
}

// MARK: liquid: spring chain and width profile (same as chrome.js)

class Chain(v0: Double) {
    val q = DoubleArray(ChromeP.N) { ChromeP.lengthOf(v0) * it / (ChromeP.N - 1) }
    val u = DoubleArray(ChromeP.N); private val F = DoubleArray(ChromeP.N)
    var vr = v0; var p = ChromeP.lengthOf(v0); var pv = 0.0; var f = v0
    fun step(f: Double, dt: Double, k: Double, c: Double) {
        val n = ChromeP.N
        this.f = f
        vr += (f - vr) * dt / ChromeP.TAU_R
        pv += (k * (ChromeP.lengthOf(f) - p) - c * pv) * dt; p += pv * dt
        q[n - 1] = p; u[n - 1] = pv
        val rest = ChromeP.lengthOf(vr) / (n - 1)
        F.fill(0.0)
        for (j in 0 until n - 1) { val s = ChromeP.KS * (q[j + 1] - q[j] - rest) + ChromeP.CS * (u[j + 1] - u[j]); F[j] += s; F[j + 1] -= s }
        for (j in 1 until n - 1) { u[j] += (F[j] - ChromeP.CG * u[j]) * dt; q[j] += u[j] * dt }
        q[0] = 0.0; u[0] = 0.0
    }
}

object Liquid {
    /** the head may run at most 16 u past the 100 mark (it eases in) */
    fun headDraw(p: Double): Double { val m = ChromeP.lengthOf(100.0); val s = ChromeP.HEAD_SOFT_MAX; return if (p <= m) p else m + s * tanh((p - m) / s) }
    /** the amber dot and the number both read the drawn head of the liquid (value units) */
    fun headValue(p: Double) = (headDraw(p) - ChromeP.LEN_MIN) / 4.8
    fun headNumber(p: Double) = clampD(jsRound(headValue(p)).toDouble(), 0.0, 100.0).toInt()
    /** the key brightens with the filling speed (6th power, so only the release flick reaches the top) */
    fun keyGain(s: Double) = ChromeP.KEY * (1 + ChromeP.KEY_BOOST * s.pow(6))
    fun quiver(s: Double) = if (s < 0 || s > 0.6) 0.0 else exp(-ChromeP.QUIVER_DECAY * s) * sin(2 * PI * ChromeP.QUIVER_HZ * s)
    fun glowAt(s: Double): Double {
        if (s < 0) return 1.0
        val r = 0.08; val up = clampD(s / r, 0.0, 1.0); val down = clampD((ChromeP.GLOW_DUR + r - s) / r, 0.0, 1.0)
        return 1 + (ChromeP.GLOW_SCALE - 1) * min(up, down)
    }

    /** segment stretch ratios after surface tension smoothing */
    fun ratios(c: Chain, flat: Boolean): DoubleArray {
        val n = ChromeP.N; val rest = ChromeP.lengthOf(c.vr) / (n - 1)
        val a = DoubleArray(n - 1) { j -> if (flat) 1.0 else clampD(rest / max(c.q[j + 1] - c.q[j], 1e-3), ChromeP.A_LO, ChromeP.A_HI) }
        val b = DoubleArray(n - 1)
        repeat(ChromeP.PASSES) { a.copyInto(b); for (j in 1 until n - 2) a[j] = b[j] + ChromeP.LAMBDA * (b[j - 1] - 2 * b[j] + b[j + 1]) }
        return a
    }

    private val AV = DoubleArray(ChromeP.PROF_N); private val XL = DoubleArray(ChromeP.PROF_N); private val TMP = DoubleArray(ChromeP.PROF_N)
    private fun blur(arr: DoubleArray, r0: Double) {
        val r = jsRound(r0); if (r < 1) return
        val n = arr.size; val w = (2 * r + 1).toDouble()
        repeat(3) {
            arr.copyInto(TMP); var acc = 0.0
            for (k in -r..r) acc += TMP[k.coerceIn(0, n - 1)]
            for (i in 0 until n) { arr[i] = acc / w; acc += TMP[min(i + r + 1, n - 1)] - TMP[max(i - r, 0)] }
        }
    }

    /** Width along the groove, one sample every 0.5 u from x 40 to 680, into [out]. Returns the liquid's ends. */
    fun profile(c: Chain, beta: Double, qv: Double, flat: Boolean, out: FloatArray): Pair<Double, Double> {
        val n = ChromeP.N; val a = ratios(c, flat); val q = c.q
        val pDraw = headDraw(c.p); val sc = pDraw / max(c.p, 1e-6)
        val qm = DoubleArray(n - 1) { 0.5 * (q[it] + q[it + 1]) * sc }
        val len0 = pDraw; val x00 = ChromeP.TAIL_X
        val lenB = len0 + (ChromeP.BEAD_D - len0) * beta
        val x0B = x00 + (ChromeP.BEAD_CX - ChromeP.BEAD_D / 2 - x00) * beta
        val sx = 1 + ChromeP.QUIVER_X * qv; val sy = 1 - ChromeP.QUIVER_Y * qv
        val mid = x0B + lenB / 2; val len = lenB * sx; val x0 = mid - len / 2; val x1 = mid + len / 2
        // pass 1: stretch ratio along the groove (Catmull-Rom between segment centres)
        var j = 0
        for (i in 0 until ChromeP.PROF_N) {
            val X = ChromeP.GROOVE_X + i * 0.5
            val xl = clampD((X - x0) / len * len0, 0.0, len0)
            while (j < n - 3 && qm[j + 1] < xl) j++
            val av = if (xl <= qm[0]) a[0] else if (xl >= qm[n - 2]) a[n - 2] else {
                val t = clampD((xl - qm[j]) / max(qm[j + 1] - qm[j], 1e-6), 0.0, 1.0)
                val p0 = a[max(j - 1, 0)]; val p1 = a[j]; val p2 = a[j + 1]; val p3 = a[min(j + 2, n - 2)]
                0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
            }
            AV[i] = av; XL[i] = xl
        }
        // pass 2: capillary floor (three-pass box blur, radius 20 u)
        blur(AV, ChromeP.CAPILLARY / 0.5)
        // pass 3: width. The column keeps the base width; only the head widens, at most +10 %, while it moves.
        val om = sqrt(ChromeP.HEAD_K); val en = hypot(ChromeP.lengthOf(c.f) - c.p, c.pv / om)
        val bulge = if (flat) 0.0 else ChromeP.BULGE * tanh(en / ChromeP.BULGE_E)
        fun sst(x: Double) = x * x * x * (x * (x * 6 - 15) + 10)
        // the two end caps take the width at their own base, so they stay round
        val capR = min(ChromeP.W / 2, (x1 - x0) / 2)
        val iL = jsRound((x0 + capR - ChromeP.GROOVE_X) * 2); val iR = jsRound((x1 - capR - ChromeP.GROOVE_X) * 2)
        for (i in 0 until ChromeP.PROF_N) {
            val ii = i.coerceIn(min(iL, iR), max(iL, iR)).coerceIn(0, ChromeP.PROF_N - 1); val xl = XL[ii]
            val g = sst(clampD((xl - (len0 - ChromeP.BULB_FROM)) / (ChromeP.BULB_FROM - ChromeP.BULB_TO), 0.0, 1.0))
            var w = ChromeP.W * (1 + bulge * g)
            w = (w + (ChromeP.BEAD_D - w) * beta) * sy
            out[i] = w.toFloat()
        }
        return Pair(x0, x1)
    }
}

// MARK: synthesis (same voices as chrome.js)

object Synth {
    fun noise(n: Int, seed: Int): FloatArray {
        var s = if (seed == 0) 1 else seed
        return FloatArray(n) {
            s = s xor (s shl 13); s = s xor (s ushr 17); s = s xor (s shl 5)
            ((s.toLong() and 0xFFFFFFFFL).toDouble() / 4294967295.0 * 2 - 1).toFloat()
        }
    }
    fun env(t: Double, attack: Double, tau: Double, end: Double, tail: Double? = null): Double {
        if (t >= end) return 0.0
        var v = if (t <= attack) t / attack else exp(-(t - attack) / tau)
        if (tail != null && t > tail) v *= clampD((end - t) / (end - tail), 0.0, 1.0)
        return v
    }
    class Biquad {
        private var b0 = 0.0; private var b1 = 0.0; private var b2 = 0.0; private var a1 = 0.0; private var a2 = 0.0
        private var x1 = 0.0; private var x2 = 0.0; private var y1 = 0.0; private var y2 = 0.0
        /** Web Audio "bandpass": constant 0 dB peak, Q as a plain Q */
        fun bandpass(f: Double, q: Double, sr: Double) {
            val w0 = 2 * PI * f / sr; val alpha = sin(w0) / (2 * q); val a0 = 1 + alpha
            b0 = alpha / a0; b1 = 0.0; b2 = -alpha / a0; a1 = -2 * cos(w0) / a0; a2 = (1 - alpha) / a0
        }
        /** Web Audio "lowpass": Q is a resonance in dB */
        fun lowpass(f: Double, qdB: Double, sr: Double) {
            val w0 = 2 * PI * f / sr; val alpha = sin(w0) / (2 * 10.0.pow(qdB / 20)); val cw = cos(w0); val a0 = 1 + alpha
            b0 = (1 - cw) / 2 / a0; b1 = (1 - cw) / a0; b2 = b0; a1 = -2 * cw / a0; a2 = (1 - alpha) / a0
        }
        fun run(x: Double): Double {
            val y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x; y2 = y1; y1 = y
            return y
        }
    }
    /** sine with an exponential glide from → to, under the envelope chrome.js uses for every tone */
    fun tone(from: Double, to: Double, tau: Double, attack: Double, end: Double, peak: Double, ampTau: Double, sr: Double): FloatArray {
        val out = FloatArray(((end + 0.005) * sr).toInt()); var phase = 0.0
        for (i in out.indices) {
            val t = i / sr
            out[i] = (sin(phase) * env(t, attack, ampTau, end, end * 0.7) * peak).toFloat()
            phase += 2 * PI * (to + (from - to) * exp(-t / tau)) / sr
        }
        return out
    }
    fun detent(key: Boolean, sr: Double) = tone(ChromeP.DETENT_FROM, ChromeP.DETENT_TO, ChromeP.DETENT_TAU, ChromeP.DETENT_ATTACK, ChromeP.DETENT_END,
        if (key) ChromeP.DETENT_PEAK_KEY else ChromeP.DETENT_PEAK_DRAG, ChromeP.DETENT_TAU, sr)
    fun rise(sr: Double) = tone(ChromeP.RISE_FROM, ChromeP.RISE_TO, ChromeP.RISE_TAU, 0.002, ChromeP.RISE_END, ChromeP.RISE_PEAK, 0.03, sr)
    fun edge(sr: Double) = tone(ChromeP.EDGE_F, ChromeP.EDGE_F, 1.0, 0.0005, ChromeP.EDGE_END, ChromeP.EDGE_PEAK, ChromeP.EDGE_TAU, sr)
    /** the bead drop: a falling tone plus a short band-passed noise tick, on a bus at 0.10 */
    fun drop(sr: Double): FloatArray {
        val out = tone(ChromeP.DROP_FROM, ChromeP.DROP_TO, ChromeP.DROP_TAU, 0.001, ChromeP.DROP_END, 1.0, ChromeP.DROP_TAU, sr)
        val nz = noise(jsRound(sr * 0.05), 0x015)
        val bp = Biquad().apply { bandpass(ChromeP.DROP_NOISE_HZ, 1.4, sr) }
        for (i in 0 until min(nz.size, out.size)) {
            val t = i / sr
            out[i] += (bp.run(nz[i].toDouble()) * env(t, 0.0005, ChromeP.DROP_NOISE_TAU, 0.04) * ChromeP.DROP_NOISE_GAIN).toFloat()
        }
        for (i in out.indices) out[i] *= ChromeP.DROP_PEAK.toFloat()
        return out
    }

    private fun midiHz(m: Double) = 440 * 2.0.pow((m - 69) / 12)
    /** whole cycles per loop, so held tones join at the seam */
    private fun loopHz(f: Double) = Math.round(f * ChromeP.BED_SECONDS) / ChromeP.BED_SECONDS
    /** equal-power crossfade, 700 ms wide, centred on each bar line (bar 3 wraps to bar 1) */
    private fun padLevel(c: Int, t0: Double): Double {
        val bar = 2.5; val h = ChromeP.PAD_XFADE / 2; val t = modD(t0, 7.5)
        val own = floor(t / bar).toInt(); val into = t - own * bar
        if (into < h) { val x = (into + h) / (2 * h); val prev = (own + 2) % 3; return if (c == own) sin(PI / 2 * x) else if (c == prev) cos(PI / 2 * x) else 0.0 }
        if (into > bar - h) { val x = (into - (bar - h)) / (2 * h); val next = (own + 1) % 3; return if (c == own) cos(PI / 2 * x) else if (c == next) sin(PI / 2 * x) else 0.0 }
        return if (c == own) 1.0 else 0.0
    }
    /** band-limited sawtooth (polyBLEP); the web build uses the Web Audio sawtooth */
    private fun saw(ph: Double, dt: Double): Double {
        var v = 2 * ph - 1
        if (ph < dt) { val t = ph / dt; v -= t + t - t * t - 1 } else if (ph > 1 - dt) { val t = (ph - 1) / dt; v -= t * t + t + t + 1 }
        return v
    }
    /** The 7.5 s music bed, strictly periodic: rendered from 0.5 s early so every tail of the previous pass is present,
     *  then normalized to its peak (0.63). */
    fun bed(sr: Double): FloatArray {
        val pre = 0.5; val n = jsRound(ChromeP.BED_SECONDS * sr); val p = jsRound(pre * sr); val total = p + n
        val mix = DoubleArray(total)
        // pads: 5 notes × 2 detuned saws per chord through one low-pass
        val lp = Biquad()
        val freqs = ChromeP.chords.map { ch -> ch.flatMap { m -> listOf(-1.0, 1.0).map { d -> loopHz(midiHz(m) * 2.0.pow(d * ChromeP.PAD_CENTS / 1200)) } }.toDoubleArray() }
        val phases = Array(3) { DoubleArray(10) }
        for (i in 0 until total) {
            val at = i / sr - pre
            lp.lowpass(ChromeP.PAD_CUTOFF + ChromeP.PAD_CUTOFF_MOD * sin(2 * PI * at / ChromeP.BED_SECONDS), ChromeP.PAD_Q_DB, sr)
            var x = 0.0
            for (c in 0 until 3) {
                val lvl = ChromeP.PAD_GAIN * padLevel(c, at); var s = 0.0
                for (k in 0 until 10) {
                    val dt = freqs[c][k] / sr
                    if (lvl > 0) s += saw(phases[c][k], dt)
                    phases[c][k] += dt; if (phases[c][k] >= 1) phases[c][k] -= 1.0
                }
                x += lvl * s
            }
            mix[i] = lp.run(x)
        }
        // bass and plucks, for this pass and the tail of the previous one
        val bar = 60 / ChromeP.BED_BPM * 4; val eighth = bar / 8
        for (b in 0 until 3) for (shift in doubleArrayOf(-ChromeP.BED_SECONDS, 0.0)) {
            val wb = pre + b * bar + shift
            if (wb >= -2.5) {
                val len = ChromeP.BASS_END; val f = ChromeP.bass[b]
                for (i in max(0, jsRound(wb * sr)) until min(total, jsRound((wb + len) * sr))) {
                    val t = i / sr - wb
                    val e = env(t, ChromeP.BASS_ATTACK, ChromeP.BASS_TAU, len, len - 0.1) * ChromeP.BASS_GAIN
                    mix[i] += e * (sin(2 * PI * f * t) + ChromeP.BASS_OCT * sin(2 * PI * 2 * f * t))
                }
            }
            for (s in 0 until 8) {
                val w = pre + b * bar + s * eighth + shift; val len = ChromeP.PLUCK_END
                if (w < 0 && w + len <= 0) continue
                val f = midiHz(ChromeP.chords[b][ChromeP.pluckPattern[s]] + 12)
                val vel = if (s in ChromeP.pluckAccent) 1.0 else ChromeP.PLUCK_SOFT
                for (i in max(0, jsRound(w * sr)) until min(total, jsRound((w + len) * sr))) {
                    val t = i / sr - w
                    val e = env(t, ChromeP.PLUCK_ATTACK, ChromeP.PLUCK_TAU, len, len - 0.07) * ChromeP.PLUCK_PEAK * vel
                    mix[i] += e * (sin(2 * PI * f * t) + ChromeP.PLUCK_PARTIAL_GAIN * sin(2 * PI * f * ChromeP.PLUCK_PARTIAL * t))
                }
            }
        }
        val out = FloatArray(n); var pk = 0f
        for (i in 0 until n) { out[i] = mix[p + i].toFloat(); pk = max(pk, abs(out[i])) }
        val k = ChromeP.BED_PEAK / (if (pk > 0) pk else 1f)
        for (i in 0 until n) out[i] *= k
        return out
    }
}

// MARK: audio: one AudioTrack stream mixes the bed, the feedback voices and the flow hiss

class ChromeAudio(flow: Boolean, startValue: Int) {
    enum class Voice { DETENT_DRAG, DETENT_KEY, RELEASE, EDGE, DROP }
    val sr = ChromeP.SR
    private val voices: List<FloatArray> = listOf(Synth.detent(false, sr.toDouble()), Synth.detent(true, sr.toDouble()),
        Synth.rise(sr.toDouble()), Synth.edge(sr.toDouble()), Synth.drop(sr.toDouble()))
    private data class Play(val buf: Int, val start: Long)
    private val plays = ArrayList<Play>()
    private val lock = Any()
    @Volatile private var written = 0L
    @Volatile private var bed: FloatArray? = null
    @Volatile private var value = startValue
    @Volatile private var masterTarget = 1f
    @Volatile private var fcTarget = ChromeP.FLOW_FC
    @Volatile private var fgTarget = 0.0
    @Volatile private var alive = true
    private val flowOn = flow
    private val flowNoise = Synth.noise(jsRound(ChromeP.BED_SECONDS * sr), 0x015)
    private val block = 256
    private val track: AudioTrack = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
        .setAudioFormat(AudioFormat.Builder().setSampleRate(sr).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
        .setTransferMode(AudioTrack.MODE_STREAM)
        .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
        .setBufferSizeInBytes(max(AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT), block * 2 * 4 * 4))
        .build()
    private val thread = Thread {
        val out = FloatArray(block * 2)
        val srD = sr.toDouble()
        val aVol = 1 - exp(-1 / (srD * ChromeP.BED_TAU)); val aFlow = 1 - exp(-1 / (srD * 0.02))
        val fadeStep = (1 / (ChromeP.FADE_IN * srD)).toFloat(); val mStep = (1 / (0.020 * srD)).toFloat()
        val norm = tanh(ChromeP.LIMIT).toFloat()
        // volume: one-pole toward (v/100)^1.6 with τ 45 ms; at 0 it holds 300 ms, then ramps to true zero in 60 ms
        var vol = ChromeP.gainOf(startValue); var zeroFor = 0.0; var rampFrom = -1.0; var rampLeft = 0.0
        var bedPos = 0; var bedFade = 0f; var master = 1f
        var fc = ChromeP.FLOW_FC; var fg = 0.0; var flowPos = 0
        val bp = Synth.Biquad().apply { bandpass(ChromeP.FLOW_FC, ChromeP.FLOW_Q, srD) }
        while (alive) {
            val base = written
            val ps = synchronized(lock) { ArrayList(plays) }
            val b = bed; val v = value; val mt = masterTarget; val fct = fcTarget; val fgt = fgTarget
            for (i in 0 until block) {
                val gf = base + i
                if (v == 0) {
                    zeroFor += 1 / srD
                    if (zeroFor > ChromeP.ZERO_HOLD) {
                        if (rampFrom < 0) { rampFrom = vol; rampLeft = ChromeP.ZERO_RAMP }
                        rampLeft -= 1 / srD; vol = max(0.0, rampFrom * (rampLeft / ChromeP.ZERO_RAMP))
                    } else vol += (0 - vol) * aVol
                } else { zeroFor = 0.0; rampFrom = -1.0; vol += (ChromeP.gainOf(v) - vol) * aVol }
                var y = 0f
                if (b != null) {
                    y = b[bedPos] * bedFade * vol.toFloat()
                    bedPos++; if (bedPos >= b.size) bedPos = 0
                    bedFade = min(1f, bedFade + fadeStep)
                }
                // feedback voices and flow, through the static soft limiter tanh(1.2·x) / tanh(1.2)
                var fb = 0f
                for (p in ps) { val k = (gf - p.start).toInt(); val vb = voices[p.buf]; if (k >= 0 && k < vb.size) fb += vb[k] }
                if (flowOn) {
                    fc += (fct - fc) * aFlow; fg += (fgt - fg) * aFlow
                    if (i % 32 == 0) bp.bandpass(fc, ChromeP.FLOW_Q, srD)
                    fb += (bp.run(flowNoise[flowPos].toDouble()) * fg).toFloat()
                    flowPos++; if (flowPos >= flowNoise.size) flowPos = 0
                }
                y += tanh(ChromeP.LIMIT.toFloat() * fb) / norm
                master = if (master < mt) min(mt, master + mStep) else max(mt, master - mStep)
                y *= master
                out[i * 2] = y; out[i * 2 + 1] = y
            }
            track.write(out, 0, out.size, AudioTrack.WRITE_BLOCKING)
            written = base + block
            synchronized(lock) { plays.removeAll { written - it.start > voices[it.buf].size } }
        }
    }.apply { priority = Thread.MAX_PRIORITY; name = "chrome-audio" }
    private val bedThread = Thread { bed = Synth.bed(sr.toDouble()) }.apply { name = "chrome-bed" }

    init { track.play(); thread.start(); bedThread.start() }

    fun setValue(v: Int) { value = v }
    fun setSound(on: Boolean) { masterTarget = if (on) 1f else 0f }
    /** head speed in u/s; below 24 u/s the hiss is fully off */
    fun setSpeed(s: Double) {
        val a = abs(s)
        fcTarget = ChromeP.FLOW_FC + ChromeP.FLOW_FC_SPAN * clampD(a / ChromeP.FLOW_SPEED, 0.0, 1.0)
        fgTarget = ChromeP.FLOW_GAIN * clampD((a - ChromeP.FLOW_QUIET) / (ChromeP.FLOW_SPEED - ChromeP.FLOW_QUIET), 0.0, 1.0)
    }
    fun play(v: Voice) = synchronized(lock) { plays.add(Play(v.ordinal, written + (0.003 * sr).toLong())) }
    fun release() { alive = false; thread.join(200); bedThread.join(200); track.stop(); track.release() }
}

// MARK: model: liquid, input, bead, entry

class ChromeModel(private val haptic: () -> Unit) {
    class Frame(val widths: FloatArray, val x0: Double, val x1: Double, val k: Double, val ry: Double, val beta: Double,
                val num: Int, val dotV: Double, val glow: Double, val value: Int, val settled: Boolean)
    private class Entry(val t0: Double, val to: Int, var released: Boolean)
    private class Tween(val from: Double, val to: Double, val t0: Double)

    var soundOn by mutableStateOf(true)
        private set
    var reduced = false
    var hasPointer = false
    private var chain = Chain(0.0)
    private var f = 0.0
    var value = ChromeP.VOL_DEFAULT
        private set
    private var drag: Double? = null
    private var tween: Tween? = null
    private var entry: Entry? = null
    private var demo: Double? = null
    private var beta = 1.0
    private var beadDir = 1; private var beadT0 = -1e9; private var beadFrom = 1.0
    private var sf = 0.0; private var vs = 0.0; private var glowT = -1e9
    private var settled = false
    private var acc = 0.0; private var lastNow = 0.0; private var lastNum = 0
    private var booted = false
    private var lastTick = -1e9
    private var wheelAcc = 0.0; private var wheelAt = -1e9
    private var audio: ChromeAudio? = null
    private val main = Handler(Looper.getMainLooper())
    private var keyRepeat: Runnable? = null

    private fun clock() = System.nanoTime() / 1e9

    fun boot(now: Double, reducedMotion: Boolean) {
        if (booted) return
        booted = true; reduced = reducedMotion
        val to = if (hasPointer) ChromeP.TO_POINTER else ChromeP.TO_DEMO
        if (reduced) {
            chain = Chain(to.toDouble()); f = to.toDouble(); value = to; vs = to.toDouble(); beta = 0.0
            beadDir = -1; beadT0 = -1e9; beadFrom = 0.0; settled = true; lastNum = to
        } else {
            chain = Chain(0.0); f = 0.0; value = 0; vs = 0.0; beta = 1.0; beadDir = 1; beadT0 = -1e9; beadFrom = 1.0
            entry = Entry(now, to, false); lastNum = 0
        }
        lastNow = now
    }

    // sound: starts with the first gesture
    private fun ensureAudio() { if (audio == null && soundOn) audio = ChromeAudio(!reduced, value) }
    fun toggleSound() { soundOn = !soundOn; if (soundOn) ensureAudio(); audio?.setSound(soundOn) }
    private fun feel(v: ChromeAudio.Voice, now: Double) {
        if (v == ChromeAudio.Voice.DETENT_DRAG || v == ChromeAudio.Voice.DETENT_KEY) {
            if (now - lastTick < ChromeP.DETENT_GAP) return
            lastTick = now; haptic()
        }
        audio?.play(v)
    }

    // value changes: number, amber dot, gain, bead state, detents
    private fun commit(v0: Double, src: String, now: Double) {
        val v = clampD(jsRound(v0).toDouble(), ChromeP.VOL_MIN.toDouble(), ChromeP.VOL_MAX.toDouble()).toInt()
        val prev = value
        if (v == prev) return
        value = v; audio?.setValue(v)
        if (src == "drag" || src == "wheel") {
            val lo = min(prev, v); val hi = max(prev, v)
            var cross = false; var m = ceil((lo + 1) / 10.0).toInt() * 10
            while (m <= hi) { if (m != 0 && (if (v > prev) m <= v && m > prev else m >= v && m < prev)) cross = true; m += 10 }
            if (cross && v != 0) feel(ChromeAudio.Voice.DETENT_DRAG, now)
        } else if (src == "key" && v != 0) feel(ChromeAudio.Voice.DETENT_KEY, now)
        if (v <= ChromeP.BEAD_ENTER && beadDir < 0) beadTo(1, now) else if (v >= ChromeP.BEAD_EXIT && beadDir > 0) beadTo(-1, now)
    }
    private fun beadTo(dir: Int, now: Double) {
        beadFrom = beta; beadDir = dir; beadT0 = now
        if (dir > 0) {
            glowT = now + if (reduced) ChromeP.BEAD_REDUCED else ChromeP.BEAD_IN
            val t0 = now
            main.postDelayed({ if (beadDir > 0 && beadT0 == t0) feel(ChromeAudio.Voice.DROP, clock()) }, ChromeP.DROP_DELAY_MS)
        } else feel(ChromeAudio.Voice.RELEASE, now)
    }
    private fun betaAt(now: Double): Double {
        val s = now - beadT0
        if (reduced) { val x = clampD(s / ChromeP.BEAD_REDUCED, 0.0, 1.0); return if (beadDir > 0) beadFrom + (1 - beadFrom) * x else beadFrom * (1 - x) }
        return if (beadDir > 0) beadFrom + (1 - beadFrom) * ChromeP.beadInEase(s / ChromeP.BEAD_IN) else beadFrom * (1 - ChromeP.beadOutEase(s / ChromeP.BEAD_OUT))
    }

    // drive sources
    private fun stopAuto() { demo = null; if (entry != null) { entry = null; settled = true } }
    fun pointerArrived() { hasPointer = true; stopAuto() }
    private fun driveAt(now: Double): Double {
        drag?.let { return it }
        entry?.let { e ->
            val s = now - e.t0
            if (s < ChromeP.ENTRY_BEAD) return 0.0
            if (!e.released) { e.released = true; beadTo(-1, now) }
            return e.to.toDouble()
        }
        demo?.let { d0 ->
            val s = now - d0; var acc = 0.0
            for ((a, b, dur) in ChromeP.guideLegs) { if (s < acc + dur) return a + (b - a) * ChromeP.guideEase((s - acc) / dur); acc += dur }
            return ChromeP.DRIFT_MID - ChromeP.DRIFT_AMP * cos(2 * PI * (s - acc) / ChromeP.DRIFT_PERIOD)
        }
        tween?.let { t ->
            val x = (now - t.t0) / ChromeP.TWEEN
            if (x >= 1) { f = t.to; tween = null; return f }
            return t.from + (t.to - t.from) * easeOutCubic(x)
        }
        return f
    }

    // pointer: x in landscape groove units
    fun press(grooveX: Double, now: Double) {
        ensureAudio(); stopAuto()
        val v = clampD((grooveX - 120) / 4.8, 0.0, 100.0)
        drag = v; tween = null; commit(v, "drag", now)
    }
    fun move(grooveX: Double, now: Double) {
        if (drag == null) return
        val v = clampD((grooveX - 120) / 4.8, 0.0, 100.0)
        drag = v; commit(v, "drag", now)
    }
    fun release() { drag?.let { f = it }; drag = null }

    // keys: one step at once, then every 40 ms after 400 ms
    fun stepBy(d: Int, now: Double) {
        ensureAudio(); stopAuto()
        val to = (value + d).coerceIn(ChromeP.VOL_MIN, ChromeP.VOL_MAX)
        if (to == value) { if (d > 0 && value == ChromeP.VOL_MAX) feel(ChromeAudio.Voice.EDGE, now); return }
        if (reduced) { f = to.toDouble(); tween = null } else tween = Tween(f, to.toDouble(), now)
        commit(to.toDouble(), "key", now)
    }
    fun setTo(v: Int, now: Double) {
        ensureAudio(); stopAuto()
        if (v == value) return
        if (reduced) { f = v.toDouble(); tween = null } else tween = Tween(f, v.toDouble(), now)
        commit(v.toDouble(), "key", now)
    }
    fun keyDown(act: () -> Unit) {
        keyUp(); act()
        val r = object : Runnable { override fun run() { act(); main.postDelayed(this, ChromeP.KEY_EVERY_MS) } }
        keyRepeat = r; main.postDelayed(r, ChromeP.KEY_DELAY_MS)
    }
    fun keyUp() { keyRepeat?.let { main.removeCallbacks(it) }; keyRepeat = null }
    // mouse wheel: 40 units per step (Shift: 100 per 10 steps); one notch counts as 40 units
    fun wheel(notches: Double, shift: Boolean, now: Double) {
        stopAuto()
        if (now - wheelAt > ChromeP.WHEEL_SETTLE) wheelAcc = 0.0
        wheelAt = now
        val per = if (shift) ChromeP.WHEEL_PER_BIG else ChromeP.WHEEL_PER
        wheelAcc += -notches * ChromeP.WHEEL_NOTCH
        while (abs(wheelAcc) >= per) {
            val sgn = if (wheelAcc > 0) 1 else -1
            wheelAcc -= sgn * per
            val to = (value + sgn * (if (shift) 10 else 1)).coerceIn(0, 100)
            if (to != value) { tween = Tween(f, to.toDouble(), now); commit(to.toDouble(), "wheel", now) }
        }
    }
    fun setProgress(v: Float, now: Double) = setTo(v.roundToInt().coerceIn(0, 100), now)

    private val widths = FloatArray(ChromeP.PROF_N)
    /** one display frame: fixed 240 Hz physics steps, then the profile for the shader */
    fun frame(now: Double): Frame {
        val dtF = min(0.1, max(0.0, now - lastNow)); lastNow = now
        val fNow = driveAt(now)
        f = fNow
        if (demo != null) commit(fNow, "demo", now)
        entry?.let { e ->
            if (e.released) {
                // the number counts up with the liquid
                lastNum = Liquid.headNumber(chain.p)
                val s = now - e.t0 - ChromeP.ENTRY_BEAD
                if (s > 0.4 && abs(chain.pv) < 6 && abs(ChromeP.lengthOf(fNow) - chain.p) < 2) {
                    entry = null; value = -1; commit(e.to.toDouble(), "entry", now); f = e.to.toDouble(); settled = true
                    if (!hasPointer && !reduced) demo = now
                }
            }
        }
        acc += dtF; var n = 0
        val aS = 1 - exp(-ChromeP.DT / ChromeP.TAU_S); val c = if (reduced) ChromeP.HEAD_C_REDUCED else ChromeP.HEAD_C
        while (acc >= ChromeP.DT && n < ChromeP.MAX_STEPS) {
            chain.step(f, ChromeP.DT, ChromeP.HEAD_K, c)
            sf += ((if (reduced) 0.0 else clampD(max(chain.pv, 0.0) / ChromeP.SPEED_FULL, 0.0, 1.0)) - sf) * aS
            vs = Liquid.headValue(chain.p)
            acc -= ChromeP.DT; n++
        }
        if (n == ChromeP.MAX_STEPS) acc = 0.0
        beta = betaAt(now)
        val qv = if (beadDir > 0 && !reduced) Liquid.quiver(now - beadT0) else 0.0
        val ry = if (reduced) ChromeP.RY else ChromeP.RY + ChromeP.DRIFT * sin(2 * PI * now / ChromeP.PERIOD_S)
        val (x0, x1) = Liquid.profile(chain, beta, qv, reduced, widths)
        if (entry == null) lastNum = Liquid.headNumber(chain.p)
        audio?.setSpeed(if (reduced) 0.0 else chain.pv)
        val dotV = if (entry?.released == false) 0.0 else vs
        return Frame(widths.copyOf(), x0, x1, Liquid.keyGain(sf), ry, beta, lastNum, dotV, Liquid.glowAt(now - glowT), max(value, 0), settled)
    }

    fun dispose() { keyUp(); main.removeCallbacksAndMessages(null); audio?.release(); audio = null }
}

// MARK: liquid shader (AGSL, Android 13+); same math as the WebGL fragment shader in chrome.js

private const val LIQUID_AGSL = """
uniform shader uProf;   // 1281×1: width as 16 bits, high byte in R, low byte in G (read raw, nearest)
uniform float uScale, uPx, uX0, uX1, uK, uRy, uBead;

// smoothstep that also accepts edge0 > edge1 (the web shader relies on that form)
float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float wAt(float i) {
    half4 t = uProf.eval(float2(i + 0.5, 0.5));
    return (floor(float(t.r) * 255.0 + 0.5) * 256.0 + floor(float(t.g) * 255.0 + 0.5)) / 65535.0 * 160.0;
}
float widthAt(float x) {
    float i = clamp((x - 40.0) * 2.0, 0.0, 1280.0);
    float i0 = floor(i);
    return mix(wAt(i0), wAt(min(i0 + 1.0, 1280.0)), i - i0);
}
// squared normalised distance from the liquid spine: 1 on the outline
float rho2(float2 P, float r, float grow) {
    float rc = min(r, 0.5 * (uX1 - uX0));
    float d = max(0.0, uX0 + rc - P.x) + max(0.0, P.x - (uX1 - rc));
    float rr = r * grow, rcc = rc * grow;
    return (d * d) / (rcc * rcc) + (P.y * P.y) / (rr * rr);
}
float lumE(float L) { return -log(1.0 - pow(clamp(L / 255.0, 0.0, 0.995), 2.2)) / (1.1 * 0.87); }
float envE(float3 R, float px) {
    // the horizon sags toward the sides (a round studio floor), so on caps and on the bead it bends into a smooth arc
    float y = R.y + 0.350 + 0.32 * R.x * R.x;
    float below = 165.0 + 60.0 * exp(-max(y, 0.0) / 0.12);
    float above = mix(150.0, 200.0, sst(0.60, 1.00, R.y));
    float Ls = mix(below, above, sst(0.605, 0.755, R.y));
    float bd = sst(0.095, 0.055, abs(R.y - 0.68));
    Ls = mix(Ls, 45.0, bd);
    float sx = 1.0 - sst(0.55, 0.80, abs(R.x));
    Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(R.y - 0.35)));
    Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(R.y - 0.80)));
    // floor: from the horizon line down and round to the lower outline
    float ph = atan(R.y, R.z), p0 = -0.3576, p1 = -2.2143;
    float sf = sst(0.0, 0.9, clamp((p0 - ph) / (p0 - p1), 0.0, 1.0));
    float Lg = mix(40.0, 100.0, sf);
    Lg = mix(Lg, 16.0, 1.0 - sst(0.0, 0.050, -y));
    // the horizon is sharp facing the viewer and softens toward grazing angles
    float he = 0.012 + 0.22 * sst(0.35, -0.2, R.z);
    float L = mix(Lg, Ls, sst(-he, he, y));
    L = mix(L, 235.0, (1.0 - 1.0 * uBead) * sst(0.55, 0.95, abs(R.x)));
    float E = lumE(L);
    // key strip, with faint softbox grid divisions fixed along the groove (slight parallax with the reflection)
    float ex = mix(4.0, 3.0, uBead), hx = mix(0.75, 0.80, uBead);
    float m = pow(abs(R.x / hx), ex) + pow(abs((R.y - uRy) / 0.055), ex);
    float kx = px + 40.0 * R.x, gd = 0.0;
    gd += exp(-pow((kx - 200.0) / 4.0, 2.0));
    gd += exp(-pow((kx - 340.0) / 4.0, 2.0));
    gd += exp(-pow((kx - 480.0) / 4.0, 2.0));
    // the key hangs in front: rays that wrap far behind the bead do not see it again
    float kf = sst(-0.5, -0.32, R.z);
    return E + uK * kf * (1.0 - 0.35 * min(gd, 1.0)) * sst(0.0, 1.0, clamp((1.0 - m) / 0.45, 0.0, 1.0));
}
half4 main(float2 fc) {
    float2 c = fc / uScale;
    float2 P = float2(40.0 + c.x, 214.0 - (134.0 + c.y));
    float r = max(0.5 * widthAt(P.x), 0.5);
    // contact shadow: the same outline, 8 u lower, softened over 12 u
    float sg = 1.0 - 0.1 * uBead;
    float qs = rho2(P + float2(0.0, 8.0), r, sg);
    float sh = 0.65 * (1.0 - sst(-12.0, 12.0, (sqrt(qs) - 1.0) * r * sg));
    float q = rho2(P, r, 1.0);
    float out_ = (sqrt(q) - 1.0) * r;
    float ao = 0.50 * (1.0 - sst(0.0, 10.0, out_));
    float under = max(sh, ao);
    float cov = clamp((1.0 - sqrt(q)) * r * uScale * uPx + 0.5, 0.0, 1.0);
    if (cov <= 0.0) { return half4(0.0, 0.0, 0.0, under); }
    float h = 0.5;
    float rl = max(0.5 * widthAt(P.x - h), 0.5), rr = max(0.5 * widthAt(P.x + h), 0.5);
    float ql = rho2(P - float2(h, 0.0), rl, 1.0), qr = rho2(P + float2(h, 0.0), rr, 1.0);
    // rounded tube: the cross-section is a half circle of the local half-width, so normals sweep the whole sky
    float s = sqrt(max(1.0 - q, 2e-4));
    float zx = (rr - rl) / (2.0 * h) * s - r * ((qr - ql) / (2.0 * h)) / (2.0 * s);
    float zy = -r * (2.0 * P.y / (r * r)) / (2.0 * s);
    float3 n = normalize(float3(-zx, -zy, 1.0));
    float inside = (1.0 - sqrt(q)) * r;
    // the normal's tilt from the view eases to a limit near the outline; on the bead (a sphere) the limit opens up
    float th = acos(clamp(n.z, 0.0, 1.0));
    float thk = mix(0.6981, 1.2217, uBead), thm = mix(0.9425, 1.5359, uBead);
    float th2 = th < thk ? th : thk + (thm - thk) * (1.0 - 2.0 / (exp(2.0 * (th - thk) / (thm - thk)) + 1.0));
    n = float3(n.xy * (sin(th2) / max(sin(th), 1e-4)), cos(th2));
    float3 V = normalize(float3(0.0, -0.18, 1.0));
    float3 R = 2.0 * dot(n, V) * n - V;
    float E = envE(R, P.x);
    float3 col = pow(1.0 - exp(-1.1 * E * float3(0.86, 0.87, 0.90)), float3(1.0 / 2.2));
    // rim: a short inward gradient, brightest at the outline, lifting the reflection by at most 16 levels
    col = min(col + 0.0627 * (1.0 - sst(0.0, 3.0, inside)), 1.0);
    return half4(half3(col * cov), cov + under * (1.0 - cov));
}
"""

/** AGSL path. uScale is device px per groove unit, so uPx is 1. */
private class LiquidShader {
    private val shader = RuntimeShader(LIQUID_AGSL)
    private val bitmap = Bitmap.createBitmap(ChromeP.PROF_N, 1, Bitmap.Config.ARGB_8888)
    private val px = IntArray(ChromeP.PROF_N)
    val paint = Paint()
    fun update(f: ChromeModel.Frame, scale: Float) {
        for (i in 0 until ChromeP.PROF_N) {
            val e = (clampD(f.widths[i] / 160.0, 0.0, 1.0) * 65535).roundToInt()
            px[i] = android.graphics.Color.argb(255, e shr 8, e and 255, 0)
        }
        bitmap.setPixels(px, 0, ChromeP.PROF_N, 0, 0, ChromeP.PROF_N, 1)
        shader.setInputBuffer("uProf", BitmapShader(bitmap, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { filterMode = BitmapShader.FILTER_MODE_NEAREST })
        shader.setFloatUniform("uScale", scale); shader.setFloatUniform("uPx", 1f)
        shader.setFloatUniform("uX0", f.x0.toFloat()); shader.setFloatUniform("uX1", f.x1.toFloat())
        shader.setFloatUniform("uK", f.k.toFloat()); shader.setFloatUniform("uRy", f.ry.toFloat()); shader.setFloatUniform("uBead", f.beta.toFloat())
        paint.shader = shader
    }
    fun recycle() = bitmap.recycle()
}

/** Below Android 13: the same per-pixel math on the CPU, at one sample per 3×3 device px, drawn with filtering. */
private class LiquidFallback(val w: Int, val h: Int) {
    val step = 3
    private val bw = (w + step - 1) / step; private val bh = (h + step - 1) / step
    private val bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
    private val px = IntArray(bw * bh)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private var x0 = 0.0; private var x1 = 0.0; private var K = 0.0; private var ry = 0.0; private var bead = 0.0
    private lateinit var wd: FloatArray

    private fun sst(a: Double, b: Double, x: Double): Double { val t = clampD((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t) }
    private fun mix(a: Double, b: Double, t: Double) = a + (b - a) * t
    private fun widthAt(x: Double): Double {
        val i = clampD((x - 40) * 2, 0.0, 1280.0); val i0 = floor(i).toInt(); val i1 = min(i0 + 1, 1280)
        return mix(wd[i0].toDouble(), wd[i1].toDouble(), i - i0)
    }
    private fun rho2(px: Double, py: Double, r: Double, grow: Double): Double {
        val rc = min(r, 0.5 * (x1 - x0)); val d = max(0.0, x0 + rc - px) + max(0.0, px - (x1 - rc))
        val rr = r * grow; val rcc = rc * grow
        return d * d / (rcc * rcc) + py * py / (rr * rr)
    }
    private fun lumE(L: Double) = -ln(1 - clampD(L / 255, 0.0, 0.995).pow(2.2)) / (1.1 * 0.87)
    private fun envE(rx: Double, ry0: Double, rz: Double, pxX: Double): Double {
        val y = ry0 + 0.35 + 0.32 * rx * rx
        val below = 165 + 60 * exp(-max(y, 0.0) / 0.12)
        val above = mix(150.0, 200.0, sst(0.60, 1.00, ry0))
        var Ls = mix(below, above, sst(0.605, 0.755, ry0))
        Ls = mix(Ls, 45.0, sst(0.095, 0.055, abs(ry0 - 0.68)))
        val sx = 1 - sst(0.55, 0.80, abs(rx))
        Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(ry0 - 0.35)))
        Ls = mix(Ls, 190.0, sx * sst(0.0395, 0.0155, abs(ry0 - 0.80)))
        val ph = atan2(ry0, rz); val p0 = -0.3576; val p1 = -2.2143
        var Lg = mix(40.0, 100.0, sst(0.0, 0.9, clampD((p0 - ph) / (p0 - p1), 0.0, 1.0)))
        Lg = mix(Lg, 16.0, 1 - sst(0.0, 0.050, -y))
        val he = 0.012 + 0.22 * sst(0.35, -0.2, rz)
        var L = mix(Lg, Ls, sst(-he, he, y))
        L = mix(L, 235.0, (1 - bead) * sst(0.55, 0.95, abs(rx)))
        val ex = mix(4.0, 3.0, bead); val hx = mix(0.75, 0.80, bead)
        val m = abs(rx / hx).pow(ex) + abs((ry0 - ry) / 0.055).pow(ex)
        val kx = pxX + 40 * rx
        var gd = 0.0
        for (g in doubleArrayOf(200.0, 340.0, 480.0)) gd += exp(-((kx - g) / 4).pow(2))
        val kf = sst(-0.5, -0.32, rz)
        return lumE(L) + K * kf * (1 - 0.35 * min(gd, 1.0)) * sst(0.0, 1.0, clampD((1 - m) / 0.45, 0.0, 1.0))
    }
    private fun shade(fx: Double, fy: Double, scale: Double): Int {
        val Px = 40 + fx / scale; val Py = 214 - (134 + fy / scale)
        val r = max(0.5 * widthAt(Px), 0.5)
        val sg = 1 - 0.1 * bead
        val qs = rho2(Px, Py + 8, r, sg)
        val sh = 0.65 * (1 - sst(-12.0, 12.0, (sqrt(qs) - 1) * r * sg))
        val q = rho2(Px, Py, r, 1.0)
        val ao = 0.5 * (1 - sst(0.0, 10.0, (sqrt(q) - 1) * r))
        val under = max(sh, ao)
        val cov = clampD((1 - sqrt(q)) * r * scale + 0.5, 0.0, 1.0)
        if (cov <= 0) return android.graphics.Color.argb((under * 255).roundToInt(), 0, 0, 0)
        val hh = 0.5
        val rl = max(0.5 * widthAt(Px - hh), 0.5); val rr = max(0.5 * widthAt(Px + hh), 0.5)
        val ql = rho2(Px - hh, Py, rl, 1.0); val qr = rho2(Px + hh, Py, rr, 1.0)
        val s = sqrt(max(1 - q, 2e-4))
        val zx = (rr - rl) / (2 * hh) * s - r * ((qr - ql) / (2 * hh)) / (2 * s)
        val zy = -r * (2 * Py / (r * r)) / (2 * s)
        var nl = sqrt(zx * zx + zy * zy + 1); var nx = -zx / nl; var ny = -zy / nl; var nz = 1 / nl
        val th = acos(clampD(nz, 0.0, 1.0))
        val thk = mix(0.6981, 1.2217, bead); val thm = mix(0.9425, 1.5359, bead)
        val th2 = if (th < thk) th else thk + (thm - thk) * (1 - 2 / (exp(2 * (th - thk) / (thm - thk)) + 1))
        val k = sin(th2) / max(sin(th), 1e-4); nx *= k; ny *= k; nz = cos(th2)
        nl = sqrt(1 + 0.18 * 0.18); val vx = 0.0; val vy = -0.18 / nl; val vz = 1 / nl
        val nv = nx * vx + ny * vy + nz * vz
        val E = envE(2 * nv * nx - vx, 2 * nv * ny - vy, 2 * nv * nz - vz, Px)
        val inside = (1 - sqrt(q)) * r; val rim = 0.0627 * (1 - sst(0.0, 3.0, inside))
        fun ch(f0: Double) = (min((1 - exp(-1.1 * E * f0)).pow(1 / 2.2) + rim, 1.0) * cov * 255).roundToInt()
        val a = ((cov + under * (1 - cov)) * 255).roundToInt()
        // premultiplied colour over the groove: store unpremultiplied for the ARGB bitmap
        val ia = if (a > 0) 255.0 / a else 0.0
        return android.graphics.Color.argb(a, min(255, (ch(0.86) * ia).roundToInt()), min(255, (ch(0.87) * ia).roundToInt()), min(255, (ch(0.90) * ia).roundToInt()))
    }
    fun draw(scope: DrawScope, f: ChromeModel.Frame, scale: Float) {
        wd = f.widths; x0 = f.x0; x1 = f.x1; K = f.k; ry = f.ry; bead = f.beta
        for (j in 0 until bh) for (i in 0 until bw) px[j * bw + i] = shade((i * step + step / 2.0), (j * step + step / 2.0), scale.toDouble())
        bitmap.setPixels(px, 0, bw, 0, 0, bw, bh)
        scope.drawIntoCanvas { it.nativeCanvas.drawBitmap(bitmap, null, android.graphics.RectF(0f, 0f, (bw * step).toFloat(), (bh * step).toFloat()), paint) }
    }
    fun recycle() = bitmap.recycle()
}

// MARK: composable

@Composable
fun Chrome(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val view = LocalView.current
    val reduced = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val model = remember { ChromeModel { view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } }
    var hasPointer by remember { mutableStateOf(hasMouse(context)) }
    var frame by remember { mutableStateOf<ChromeModel.Frame?>(null) }
    var focused by remember { mutableStateOf(false) }
    val inter = remember { FontFamily(Font(R.font.inter, FontWeight.Medium), Font(R.font.inter, FontWeight.SemiBold), Font(R.font.inter, FontWeight.Normal)) }

    LaunchedEffect(Unit) {
        model.hasPointer = hasPointer
        model.boot(System.nanoTime() / 1e9, reduced)
        while (true) withFrameNanos { frame = model.frame(it / 1e9) }
    }
    DisposableEffect(Unit) { onDispose { model.dispose() } }

    BoxWithConstraints(modifier.fillMaxSize().background(ChromeP.page).drawBehind { drawGrain() }) {
        val density = LocalDensity.current
        val dpx = density.density
        val portrait = maxWidth.value < 600f && maxHeight.value > maxWidth.value
        val L = if (portrait) ChromeP.port else ChromeP.land
        val u = if (portrait) min(720f, maxWidth.value * 0.92f) / L.bw
                else min(min(720f, maxWidth.value * 0.92f) / L.bw, maxHeight.value * 0.86f / L.bh)
        val g = L.g
        val gw = (ChromeP.GROOVE_W * g * u).toFloat(); val gh = (ChromeP.GROOVE_H * g * u).toFloat()
        val f = frame
        val settled = f?.settled ?: reduced
        val labelAlpha = if (settled) 1f else 0f
        val labelDy = if (settled || reduced) 0f else 4f
        fun toBody(x: Double) = (L.gx + (x - ChromeP.GROOVE_X) * g).toFloat()
        fun sp(px: Float) = (px / density.fontScale).sp      // design size in dp, independent of the font scale

        val liquid = remember(gw, gh, dpx) { if (Build.VERSION.SDK_INT >= 33) LiquidShader() else null }
        val fallback = remember(gw, gh, dpx) { if (Build.VERSION.SDK_INT < 33) LiquidFallback((gw * dpx).roundToInt(), (gh * dpx).roundToInt()) else null }
        DisposableEffect(liquid, fallback) { onDispose { liquid?.recycle(); fallback?.recycle() } }

        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Box(Modifier.size((L.bw * u).dp, (L.bh * u).dp)) {
                // contact shadow
                Box(Modifier.offset((L.bw * u * 0.11f).dp, (L.bh * u - 5 * u).dp).size((L.bw * u * 0.78f).dp, (22 * u).dp)
                    .blur(14.dp).background(Brush.radialGradient(listOf(Color.Black.copy(alpha = 0.75f), Color.Transparent)), RoundedCornerShape(50)))
                val shape = RoundedCornerShape((L.br * u).dp)
                Box(
                    Modifier.fillMaxSize().clip(shape)
                        .drawBehind {
                            // matte body: base, narrow light band, top-left oblique light, bottom-right vignette, grain
                            drawRect(ChromeP.body)
                            drawRect(Brush.linearGradient(0.2f to Color.Transparent, 0.34f to Color.White.copy(alpha = 0.035f), 0.48f to Color.Transparent,
                                start = Offset(0f, size.height * 0.3f), end = Offset(size.width, size.height * 0.7f)))
                            drawRect(Brush.linearGradient(0f to Color.White.copy(alpha = 0.055f), 0.42f to Color.Transparent, start = Offset.Zero, end = Offset(size.width, size.height)))
                            drawRect(Brush.radialGradient(0f to Color.Black.copy(alpha = 0.25f), 0.6f to Color.Transparent, center = Offset(size.width, size.height), radius = max(size.width, size.height) * 1.2f))
                            drawGrain()
                            // amber dot: glow under the text, pip above the glow
                            if (f != null) {
                                val c = Offset(toBody(ChromeP.centreOf(f.dotV)) * u * dpx, L.dotY * u * dpx)
                                val gr = (ChromeP.GLOW_R * u * dpx * f.glow).toFloat()
                                drawCircle(Brush.radialGradient(0f to ChromeP.amber.copy(alpha = 0.22f), 0.6f to ChromeP.amber.copy(alpha = 0.08f), 1f to Color.Transparent, center = c, radius = gr), gr, c)
                                drawCircle(ChromeP.amber, (ChromeP.DOT_D / 2 * u * dpx).toFloat(), c)
                            }
                            // scale ticks, 2 device px wide on even device pixels
                            for (k in 0 until ChromeP.SCALE_COUNT) {
                                val major = k % 2 == 0; val th = (if (major) 12f else 6f) * g * u * dpx
                                val x = (toBody(ChromeP.SCALE_X0 + ChromeP.SCALE_STEP * k) * u * dpx / 2).roundToInt() * 2f
                                drawRect(ChromeP.ink.copy(alpha = if (major) 0.40f else 0.22f), Offset(x, L.tickY * u * dpx - th / 2), Size(2f, th))
                            }
                        }
                        .border(1.dp, Brush.linearGradient(0f to Color.White.copy(alpha = 0.14f), 0.4f to Color.White.copy(alpha = 0.03f), 1f to Color.White.copy(alpha = 0.02f)), shape)
                ) {
                    // labels
                    val label = TextStyle(fontFamily = inter, fontSize = sp(13f), fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em, color = ChromeP.muted)
                    val e = L.edge * u
                    Text("LUMEN", style = label, modifier = Modifier.offset(e.dp, (e + (ChromeP.CAP_H - ChromeP.ASCENT) * 13 + labelDy).dp).alpha(labelAlpha))
                    val nfs = L.numSize * u
                    Text("${f?.num ?: 0}", style = TextStyle(fontFamily = inter, fontSize = sp(nfs), fontWeight = FontWeight.Medium, letterSpacing = (-0.02).em,
                        color = ChromeP.ink, textAlign = TextAlign.End, fontFeatureSettings = "tnum"),
                        modifier = Modifier.width((L.bw * u - e).dp).offset(y = (L.numBase * u - ChromeP.ASCENT * nfs).dp).clearAndSetSemantics { })
                    val fs = min(32f, max(22f, 32 * u))
                    Text("Chrome", style = TextStyle(fontFamily = inter, fontSize = sp(fs), fontWeight = FontWeight.Medium, letterSpacing = (-0.03).em, color = ChromeP.ink),
                        modifier = Modifier.offset(e.dp, (L.bh * u - e - ChromeP.ASCENT * fs + labelDy).dp).alpha(labelAlpha))
                    Text("Nº 015", style = TextStyle(fontFamily = inter, fontSize = sp(13f), color = ChromeP.muted, textAlign = TextAlign.End, fontFeatureSettings = "tnum"),
                        modifier = Modifier.width((L.bw * u - e).dp).offset(y = (L.bh * u - e - ChromeP.ASCENT * 13 + labelDy).dp).alpha(labelAlpha))

                    // bevel round the groove
                    Box(Modifier.offset(((L.gx - 2 * g) * u).dp, ((L.gy - 2 * g) * u).dp).size((gw + 4 * g * u).dp, (gh + 4 * g * u).dp)
                        .background(Brush.linearGradient(0f to Color.White.copy(alpha = 0.10f), 0.6f to Color.Transparent), RoundedCornerShape((gh / 2 + 2 * g * u).dp)))
                    // groove with the liquid
                    Box(
                        Modifier.offset((L.gx * u).dp, (L.gy * u).dp).size(gw.dp, gh.dp)
                            .clip(RoundedCornerShape(50))
                            .onFocusChanged { focused = it.isFocused }.focusable()
                            .onKeyEvent { k ->
                                if (k.type == KeyEventType.KeyUp) { model.keyUp(); return@onKeyEvent false }
                                if (k.type != KeyEventType.KeyDown) return@onKeyEvent false
                                if (k.nativeKeyEvent.repeatCount > 0) return@onKeyEvent true   // the model repeats on its own clock
                                val big = if (k.isShiftPressed) ChromeP.KEY_BIG else 1
                                when (k.key) {
                                    Key.DirectionRight, Key.DirectionUp -> model.keyDown { model.stepBy(big, System.nanoTime() / 1e9) }
                                    Key.DirectionLeft, Key.DirectionDown -> model.keyDown { model.stepBy(-big, System.nanoTime() / 1e9) }
                                    Key.PageUp -> model.keyDown { model.stepBy(ChromeP.KEY_BIG, System.nanoTime() / 1e9) }
                                    Key.PageDown -> model.keyDown { model.stepBy(-ChromeP.KEY_BIG, System.nanoTime() / 1e9) }
                                    Key.MoveHome -> model.setTo(0, System.nanoTime() / 1e9)
                                    Key.MoveEnd -> model.setTo(100, System.nanoTime() / 1e9)
                                    else -> return@onKeyEvent false
                                }
                                true
                            }
                            .pointerInput(u, g) {
                                awaitEachGesture {
                                    val down = awaitFirstDown(requireUnconsumed = false)
                                    val toGroove = { x: Float -> ChromeP.GROOVE_X + x / dpx / (g * u) }
                                    model.press(toGroove(down.position.x), System.nanoTime() / 1e9)
                                    while (true) {
                                        val ev = awaitPointerEvent()
                                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                                        if (!ch.pressed) break
                                        model.move(toGroove(ch.position.x), System.nanoTime() / 1e9)
                                        ch.consume()
                                    }
                                    model.release()
                                }
                            }
                            .pointerInput(Unit) {
                                awaitPointerEventScope {
                                    while (true) {
                                        val ev = awaitPointerEvent()
                                        val ch = ev.changes.firstOrNull() ?: continue
                                        if (ch.type == PointerType.Mouse && !hasPointer) { hasPointer = true; model.pointerArrived() }
                                        if (ev.type == PointerEventType.Scroll) {
                                            model.wheel(ch.scrollDelta.y.toDouble(), ev.keyboardModifiers.isShiftPressed, System.nanoTime() / 1e9)
                                            ch.consume()
                                        }
                                    }
                                }
                            }
                            .semantics {
                                contentDescription = "Volume"
                                progressBarRangeInfo = ProgressBarRangeInfo((f?.value ?: 0).toFloat(), 0f..100f, steps = 99)
                                stateDescription = "${f?.value ?: 0} percent"
                                setProgress { v -> model.setProgress(v, System.nanoTime() / 1e9); true }
                            }
                    ) {
                        Canvas(Modifier.fillMaxSize()) {
                            drawRect(ChromeP.groove)
                            // floor: lip shadow at the top, a darker far end, a 1 dp light at the bottom
                            drawRect(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.55f), 1f to Color.Transparent, endY = 12 * g * u * dpx), size = Size(size.width, 12 * g * u * dpx))
                            drawRect(Brush.horizontalGradient(0f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.25f), startX = size.width - 24 * g * u * dpx, endX = size.width),
                                topLeft = Offset(size.width - 24 * g * u * dpx, 0f), size = Size(24 * g * u * dpx, size.height))
                            drawRect(Color.White.copy(alpha = 0.06f), topLeft = Offset(0f, size.height - dpx), size = Size(size.width, dpx))
                            if (f == null) return@Canvas
                            val scale = size.width / ChromeP.GROOVE_W.toFloat()     // device px per groove unit
                            if (liquid != null) { liquid.update(f, scale); drawIntoCanvas { it.nativeCanvas.drawRect(0f, 0f, size.width, size.height, liquid.paint) } }
                            else fallback?.draw(this, f, scale)
                        }
                    }
                    // keyboard focus ring
                    if (focused) Box(Modifier.offset((L.gx * u - 4).dp, (L.gy * u - 4).dp).size((gw + 8).dp, (gh + 8).dp)
                        .border(2.dp, ChromeP.ink.copy(alpha = 0.6f), RoundedCornerShape(50)))
                }
            }
            Spacer(Modifier.height(24.dp))
            Text(if (hasPointer) "Drag or use ← → · Shift for ±10" else "Tap to start sound",
                style = TextStyle(fontFamily = inter, fontSize = sp(13f), color = ChromeP.muted), modifier = Modifier.alpha(labelAlpha))
        }
        Text(
            if (model.soundOn) "Sound On" else "Sound Off",
            style = TextStyle(fontFamily = inter, fontSize = sp(13f), color = ChromeP.muted),
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 20.dp, end = 24.dp)
                .semantics { stateDescription = if (model.soundOn) "On" else "Off"; onClick { model.toggleSound(); true } }
                .pointerInput(Unit) { awaitEachGesture { awaitFirstDown(); model.toggleSound() } }
        )
    }
}

/** 128 px monochrome noise tile, same seed as the web grain; drawn repeated at 3%. */
private val grainBitmap: Bitmap by lazy {
    val n = 128; var s = 0x9e37
    val px = IntArray(n * n) {
        s = s xor (s shl 13); s = s xor (s ushr 17); s = s xor (s shl 5)
        if (s < 0) android.graphics.Color.WHITE else android.graphics.Color.BLACK
    }
    Bitmap.createBitmap(px, n, n, Bitmap.Config.ARGB_8888)
}
private val grainBrush by lazy { ShaderBrush(BitmapShader(grainBitmap, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)) }
private fun DrawScope.drawGrain() = drawRect(grainBrush, alpha = 0.03f)

private fun hasMouse(@Suppress("UNUSED_PARAMETER") context: Context): Boolean =
    InputDevice.getDeviceIds().any { id -> InputDevice.getDevice(id)?.supportsSource(InputDevice.SOURCE_MOUSE) == true }
