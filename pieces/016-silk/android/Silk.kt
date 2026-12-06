// Lumen 016 · Silk — Jetpack Compose. A silk tab bar that turns over to the light.
// Source only: not compiled, not run on a device.
//
// The strip is drawn by an AGSL RuntimeShader on Android 13+ (a line-for-line port of the WebGL fragment shader in
// silk.js: base ripple, the travelling fold, a small curl at each resting edge, drape folds on the bright face, a
// broad sheen on the dark face, static blue-noise dither). Below Android 13 the same per-pixel math runs on the CPU
// at one sample per 3×3 device px, without the dither. Edge motion, the fixed 240 Hz step, the light, the guide and
// the sound follow silk.js number for number.

package lumen.silk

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
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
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
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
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
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan
import kotlin.math.tanh

// MARK: parameters (synced with silk.js)

object SilkP {
    val TABS = listOf("Songs", "Albums", "Artists", "Radio")
    class R(val x: Double, val y: Double, val w: Double, val h: Double, val r: Double)
    class Layout(val bw: Double, val bh: Double, val br: Double, val edge: Double, val g: Double, val recess: R, val silk: R,
                 val labelBase: Double, val labelSize: Double, val dotY: Double, val over: Double, val spRef: Double)
    val land = Layout(720.0, 432.0, 28.0, 28.0, 1.0, R(52.0, 128.0, 616.0, 120.0, 26.0), R(60.0, 136.0, 600.0, 104.0, 18.0), 284.0, 15.0, 304.0, 3.0, 900.0)
    val port = Layout(360.0, 440.0, 24.0, 24.0, 0.6, R(12.0, 150.0, 336.0, 88.0, 22.0), R(20.0, 158.0, 320.0, 72.0, 14.0), 270.0, 13.0, 288.0, 2.0, 540.0)
    // motion: cubic-bezier(0.55, 0, 0.25, 1) over 560 / 720 / 880 ms for 1 / 2 / 3 tabs, 3 u past the target and back over 180 ms
    val EASE = Bezier(0.55, 0.0, 0.25, 1.0); val BACK = Bezier(0.45, 0.0, 0.55, 1.0)
    const val D1 = 0.56; const val DN = 0.16; const val BACK_S = 0.18; const val TRAIL = 0.07; const val TRAIL_N = 0.03; const val TRAIL_EXTRA = 0.06
    const val TAU_SP = 0.04; const val FAST_V = 20.0
    const val DT = 1.0 / 240; const val MAX_STEPS = 48
    const val KF = 0.60; const val WAVE_PERIOD = 7.5; const val WAVE_CENTRE = 0.55; const val WEAVE_PITCH = 3.0
    const val LIGHT_FOLLOW = 0.22; const val LIGHT_K = 170.0; const val LIGHT_C = 22.0; const val DEMO_AMP = 0.10; const val DEMO_PERIOD = 9.0
    const val ENTRY_PUSH = 0.240; const val DEMO_HOLD = 1.2; const val DEMO_EVERY = 2.4
    const val KEY_DELAY = 400L; const val KEY_EVERY = 160L
    const val REDUCED_FADE = 0.160; const val NEAR_FADE = 0.12
    // sound
    const val RUSTLE_SEED = 0x016; const val RUSTLE_FC = 2600.0; const val RUSTLE_FC_SPAN = 1800.0; const val RUSTLE_Q = 0.9; const val RUSTLE_GAIN = 0.030
    const val SETTLE_FROM = 220.0; const val SETTLE_TO = 165.0; const val SETTLE_TAU = 0.04; const val SETTLE_ATTACK = 0.002; const val SETTLE_END = 0.14
    const val SETTLE_PEAK = 0.08; const val SETTLE_NOISE_HZ = 3200.0; const val SETTLE_NOISE_Q = 1.2; const val SETTLE_NOISE_TAU = 0.006
    const val SETTLE_NOISE_GAIN = 0.35; const val SETTLE_GAP = 0.12; const val SETTLE_TRIM = 0.78
    const val LIMIT = 1.2; const val OUT = 1.0; const val OFF_RAMP = 0.02
    // colours
    val page = Color(0xFF0B0B0C); val body = Color(0xFF151517); val recessFill = Color(0xFF0A0A0B)
    val ink = Color(0xFFE8E6E1); val muted = Color(0xFF8A8A8A); val amber = Color(0xFFFFB547)
    val C_REST = doubleArrayOf(138.0, 138.0, 138.0); val C_NEAR = doubleArrayOf(180.0, 178.0, 173.0); val C_ON = doubleArrayOf(232.0, 230.0, 225.0)
    // Inter: with line-height 1 the baseline sits 0.863 em below the box top and cap tops 0.136 em below it
    const val BASE = 0.863; const val CAPTOP = 0.136
}

private fun clampD(v: Double, a: Double, b: Double) = min(b, max(a, v))
private fun signD(v: Double) = if (v > 0) 1.0 else if (v < 0) -1.0 else 0.0

/** cubic-bezier timing, solved by bisection like silk.js */
class Bezier(private val x1: Double, private val y1: Double, private val x2: Double, private val y2: Double) {
    operator fun invoke(x: Double): Double {
        if (x <= 0) return 0.0
        if (x >= 1) return 1.0
        var lo = 0.0; var hi = 1.0; var t: Double
        repeat(40) {
            t = (lo + hi) / 2
            val bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t
            if (bx < x) lo = t else hi = t
        }
        t = (lo + hi) / 2
        return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
    }
}

/** One edge move: x(τ) = p + (to + over − p)·E(τ) + v·D·τ(1−τ)², then back from the overshoot. */
class Move(val t0: Double, var p: Double, var v: Double, var target: Double, val sigma: Double, n: Int, val lead: Boolean, over: Double, fast: Boolean) {
    val D: Double = if (lead) SilkP.D1 + SilkP.DN * (n - 1) else SilkP.D1 + SilkP.DN * (n - 1) + SilkP.TRAIL_EXTRA
    val delay: Double = if (lead || fast) 0.0 else SilkP.TRAIL + SilkP.TRAIL_N * (n - 1)
    var over: Double = if (lead) over * sigma else 0.0
    fun pos(t: Double): Double {
        val r = t - t0 - delay
        if (r <= 0) return p
        if (r < D) { val s = r / D; return p + (target + over - p) * SilkP.EASE(s) + v * D * s * (1 - s) * (1 - s) }
        if (over != 0.0 && r < D + SilkP.BACK_S) return target + over * (1 - SilkP.BACK((r - D) / SilkP.BACK_S))
        return target
    }
    val end get() = t0 + delay + D + if (over != 0.0) SilkP.BACK_S else 0.0
}

private fun coverage(eL: Double, eR: Double, seg: Double) = DoubleArray(4) { k -> clampD((min(eR, seg * k + seg) - max(eL, seg * k)) / seg, 0.0, 1.0) }
private fun panOf(e: Double, w: Double) = clampD(0.5 * (e - w / 2) / (w / 2), -1.0, 1.0)
private fun sigmaOf(a: Double, moveSign: Double, side: Double) = if (a > 0.02 && moveSign != 0.0) moveSign else side

// MARK: synthesis

private object Synth {
    /** xorshift32 noise in −1…1, the same sequence as silk.js */
    fun noise(n: Int, seed: Int): FloatArray {
        var x = if (seed == 0) 1 else seed
        return FloatArray(n) {
            x = x xor (x shl 13); x = x xor (x ushr 17); x = x xor (x shl 5)
            ((x.toLong() and 0xffffffffL).toDouble() / 4294967296.0 * 2 - 1).toFloat()
        }
    }
    /** RBJ band-pass, 0 dB peak, as the Web Audio BiquadFilterNode */
    class Biquad {
        private var b0 = 0.0; private var b2 = 0.0; private var a1 = 0.0; private var a2 = 0.0
        private var x1 = 0.0; private var x2 = 0.0; private var y1 = 0.0; private var y2 = 0.0
        fun bandpass(f: Double, q: Double, sr: Double) {
            val w = 2 * PI * f / sr; val al = sin(w) / (2 * q); val a0 = 1 + al
            b0 = al / a0; b2 = -al / a0; a1 = -2 * cos(w) / a0; a2 = (1 - al) / a0
        }
        fun run(x: Double): Double { val y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y }
    }
    /** the settle note: a short low sine that falls a fourth, with a tiny band of noise on its front (trim included) */
    fun settle(sr: Double): FloatArray {
        val n = ((SilkP.SETTLE_END + 0.01) * sr).toInt()
        val nz = noise((0.05 * sr).toInt(), 0x16ab)
        val bp = Biquad().apply { bandpass(SilkP.SETTLE_NOISE_HZ, SilkP.SETTLE_NOISE_Q, sr) }
        val P = SilkP.SETTLE_PEAK; val at = SilkP.SETTLE_ATTACK; val tau = SilkP.SETTLE_TAU; val end = SilkP.SETTLE_END
        val tail = P * exp(-(end - 0.02 - at) / tau)
        var ph = 0.0
        return FloatArray(n) { i ->
            val t = i / sr
            ph += 2 * PI * (SilkP.SETTLE_TO + (SilkP.SETTLE_FROM - SilkP.SETTLE_TO) * exp(-t / tau)) / sr
            val g = when { t < at -> P * t / at; t < end - 0.02 -> P * exp(-(t - at) / tau); t < end -> tail * (end - t) / 0.02; else -> 0.0 }
            var y = sin(ph) * g
            if (i < nz.size) {
                val ng = if (t < at) P * SilkP.SETTLE_NOISE_GAIN * t / at else P * SilkP.SETTLE_NOISE_GAIN * exp(-(t - at) / SilkP.SETTLE_NOISE_TAU)
                y += bp.run(nz[i].toDouble()) * ng
            }
            (y * SilkP.SETTLE_TRIM).toFloat()
        }
    }
}

// MARK: audio: one float stream mixes the rustle and the settle notes through the soft limiter

private class SilkAudio(private val rustleOn: Boolean) {
    val sr = 48000
    private val settleBuf = Synth.settle(sr.toDouble())
    private val rustleNoise = Synth.noise(2 * sr, SilkP.RUSTLE_SEED)
    private class Play(val start: Long, val gl: Float, val gr: Float)
    private val plays = ArrayList<Play>()
    private val lock = Any()
    @Volatile private var frames = 0L
    @Volatile private var fcT = SilkP.RUSTLE_FC; @Volatile private var rgT = 0.0; @Volatile private var rpT = 0.0; @Volatile private var masterT = 1f
    @Volatile private var running = false
    private var track: AudioTrack? = null
    private var thread: Thread? = null

    fun start(soundOn: Boolean) {
        if (running) return
        masterT = if (soundOn) 1f else 0f
        val minBuf = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT)
        val t = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(sr).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
            .setBufferSizeInBytes(max(minBuf, 4 * 2 * 512)).setTransferMode(AudioTrack.MODE_STREAM).build()
        track = t; running = true; t.play()
        thread = Thread {
            val n = 256; val buf = FloatArray(n * 2)
            val bp = Synth.Biquad().apply { bandpass(SilkP.RUSTLE_FC, SilkP.RUSTLE_Q, sr.toDouble()) }
            var fc = SilkP.RUSTLE_FC; var rg = 0.0; var rp = 0.0; var rPos = 0; var master = masterT
            val a = 1 - exp(-1.0 / (sr * 0.012)); val mStep = (1 / (SilkP.OFF_RAMP * sr)).toFloat(); val norm = tanh(SilkP.LIMIT)
            while (running) {
                val ps = synchronized(lock) { plays.toList() }
                val base = frames
                for (i in 0 until n) {
                    var l = 0.0; var r = 0.0
                    if (rustleOn) {
                        fc += (fcT - fc) * a; rg += (rgT - rg) * a; rp += (rpT - rp) * a
                        if (i % 32 == 0) bp.bandpass(fc, SilkP.RUSTLE_Q, sr.toDouble())
                        val y = bp.run(rustleNoise[rPos].toDouble()) * rg
                        if (++rPos >= rustleNoise.size) rPos = 0
                        val x = (rp + 1) / 2 * PI / 2   // equal-power pan, as StereoPannerNode
                        l += y * cos(x); r += y * sin(x)
                    }
                    for (p in ps) { val k = (base + i - p.start).toInt(); if (k >= 0 && k < settleBuf.size) { l += settleBuf[k] * p.gl; r += settleBuf[k] * p.gr } }
                    if (master < masterT) master = min(masterT, master + mStep) else if (master > masterT) master = max(masterT, master - mStep)
                    buf[2 * i] = (tanh(SilkP.LIMIT * l) / norm * SilkP.OUT).toFloat() * master
                    buf[2 * i + 1] = (tanh(SilkP.LIMIT * r) / norm * SilkP.OUT).toFloat() * master
                }
                t.write(buf, 0, buf.size, AudioTrack.WRITE_BLOCKING)
                frames = base + n
                synchronized(lock) { plays.removeAll { frames - it.start > settleBuf.size } }
            }
        }.apply { priority = Thread.MAX_PRIORITY; start() }
    }
    val isRunning get() = running
    fun setSound(on: Boolean) { masterT = if (on) 1f else 0f }
    fun setRustle(a: Double, pan: Double) { rgT = SilkP.RUSTLE_GAIN * a * a; fcT = SilkP.RUSTLE_FC + SilkP.RUSTLE_FC_SPAN * a; rpT = pan }
    fun settle(pan: Double) {
        val x = (clampD(pan, -1.0, 1.0) + 1) / 2 * PI / 2
        synchronized(lock) { plays.add(Play(frames + (0.003 * sr).toLong() + 512, cos(x).toFloat(), sin(x).toFloat())) }
    }
    fun stop() { running = false; thread?.join(200); track?.stop(); track?.release(); track = null }
}

// MARK: model: edges, light, guide, sound

class SilkModel(private val haptic: () -> Unit) {
    class Frame(
        val eL: Double, val eR: Double, val aL: Double, val aR: Double, val sL: Double, val sR: Double,
        val phi1: Double, val phi2: Double, val lx: Double, val mix: Double, val oL: Double, val oR: Double, val dotC: Double,
        val labels: List<Color>, val sel: Int,
    )
    var sel by mutableStateOf(0); private set
    var soundOn by mutableStateOf(true); private set
    var reduced = false
    var hasMouse = false
    var nearK = -1
    var lxTarget = 0.0
    var layout = SilkP.land; private set
    private var seg = 150.0
    private var ed = arrayOf<Move>()
    private var t = 0.0; private var acc = 0.0; private val sp = doubleArrayOf(0.0, 0.0); private var lx = 0.0; private var lxv = 0.0; private var phiT = 0.0
    private var leadI = 1; private var sigma = 0.0; private var quiet = false; private var settleDone = true
    private var entryAt: Double? = null; private var demoPlan = false
    private class Demo(val t0: Double, var next: Double, var dir: Int, val guide: Boolean, var staged: Boolean = false)
    private var demo: Demo? = null
    private class Rm(val t0: Double, val oL: Double, val oR: Double)
    private var rm: Rm? = null
    private val near = DoubleArray(4)
    private var last = 0.0
    private var booted = false
    private var audio: SilkAudio? = null
    private var lastSettle = -1e9
    private val handler = Handler(Looper.getMainLooper())
    private var keyRun: Runnable? = null

    private fun rest(k: Int, t0: Double) = arrayOf(
        Move(t0, seg * k, 0.0, seg * k, -1.0, 1, false, 0.0, true),
        Move(t0, seg * k + seg, 0.0, seg * k + seg, 1.0, 1, false, 0.0, true))

    fun boot(now: Double, reducedMotion: Boolean, L: SilkP.Layout) {
        if (booted) return
        booted = true; reduced = reducedMotion; layout = L; seg = L.silk.w / 4
        val start = if (reduced) 1 else 0
        sel = start; ed = rest(start, 0.0); leadI = 1; sigma = 0.0
        if (!reduced) { entryAt = SilkP.ENTRY_PUSH; demoPlan = !hasMouse }
        last = now
    }
    /** rotation or a window resize: edges keep their tab, scaled to the new segment */
    fun setLayout(L: SilkP.Layout) {
        if (L.silk.w == layout.silk.w) return
        val k = (L.silk.w / 4) / seg
        layout = L; seg = L.silk.w / 4
        for (m in ed) { m.p *= k; m.target *= k; m.v *= k; if (m.over != 0.0) m.over = signD(m.over) * L.over }
    }
    fun dispose() { keyUp(); audio?.stop(); audio = null; booted = false }

    private fun edgeAt(i: Int, t: Double) = ed[i].pos(t)
    private fun edgeVel(i: Int, t: Double): Double { val h = 1.0 / 960; return (ed[i].pos(t + h) - ed[i].pos(t - h)) / (2 * h) }

    fun ensureAudio() { if (audio == null) audio = SilkAudio(!reduced); audio?.start(soundOn) }
    fun toggleSound() { ensureAudio(); soundOn = !soundOn; audio?.setSound(soundOn) }
    private fun settleSound(e: Double) {
        val now = System.nanoTime() / 1e9
        if (now - lastSettle < SilkP.SETTLE_GAP) return
        lastSettle = now
        audio?.let { if (it.isRunning) it.settle(panOf(e, layout.silk.w)) }
        haptic()
    }

    fun stopAuto() { demo = null; entryAt = null }
    fun select(k0: Int, src: String) {
        val k = k0.coerceIn(0, 3)
        if (k == sel || ed.isEmpty()) return
        val sg = signD((k - sel).toDouble()); val n = abs(k - sel)
        sel = k
        if (reduced) {
            rm = Rm(t, ed[0].target, ed[1].target)
            ed = rest(k, t)
            if (src != "demo" && src != "entry") settleSound(seg * k + seg / 2)
            return
        }
        ed = Array(2) { i ->
            val p = edgeAt(i, t); val v = edgeVel(i, t); val lead = (i == 1) == (sg > 0)
            Move(t, p, v, seg * k + seg * i, sg, n, lead, layout.over, abs(v) > SilkP.FAST_V)
        }
        leadI = if (sg > 0) 1 else 0; sigma = sg; quiet = src == "demo" || src == "entry"; settleDone = false
    }
    fun tap(k: Int) { ensureAudio(); stopAuto(); select(k, "click") }
    /** ← → move one tab; held keys repeat every 160 ms after 400 ms */
    fun keyDown(d: Int) {
        ensureAudio(); stopAuto(); keyUp()
        select(sel + d, "key")
        val r = object : Runnable { override fun run() { select(sel + d, "key"); handler.postDelayed(this, SilkP.KEY_EVERY) } }
        keyRun = r; handler.postDelayed(r, SilkP.KEY_DELAY)
    }
    fun keyUp() { keyRun?.let { handler.removeCallbacks(it) }; keyRun = null }
    fun jump(k: Int) { ensureAudio(); stopAuto(); select(k, "key") }

    private fun step(dt: Double) {
        t += dt
        val a = dt / (SilkP.TAU_SP + dt)
        for (i in 0..1) sp[i] += a * (abs(edgeVel(i, t)) - sp[i])
        if (!reduced) phiT += dt
        val d = demo
        if (reduced) lx = 0.0
        else if (d != null) lx = SilkP.DEMO_AMP * sin(2 * PI * (t - d.t0) / SilkP.DEMO_PERIOD)
        else { lxv += (SilkP.LIGHT_K * (lxTarget - lx) - SilkP.LIGHT_C * lxv) * dt; lx += lxv * dt }
        for (k in 0..3) near[k] = clampD(near[k] + (if (nearK == k) 1 else -1) * dt / SilkP.NEAR_FADE, 0.0, 1.0)
    }

    fun frame(now: Double): Frame? {
        if (!booted || ed.isEmpty()) return null
        val el = min(0.1, now - last); last = now
        acc += el
        var n = 0
        while (acc >= SilkP.DT && n < SilkP.MAX_STEPS) { step(SilkP.DT); acc -= SilkP.DT; n++ }
        if (n == SilkP.MAX_STEPS) acc = 0.0
        // entrance push, then the guide when there is no mouse
        entryAt?.let { at -> if (t >= at) {
            entryAt = null; select(1, "entry")
            if (demoPlan) demo = Demo(t, max(ed[0].end, ed[1].end) + 0.02, 1, true)
        } }
        demo?.let { d -> if (t >= d.next) {
            if (d.guide && sel == 1 && !d.staged) { d.staged = true; select(3, "demo"); d.next = max(ed[0].end, ed[1].end) + SilkP.DEMO_HOLD; d.dir = -1 }
            else { if (sel + d.dir < 0 || sel + d.dir > 3) d.dir = -d.dir; select(sel + d.dir, "demo"); d.next = t + SilkP.DEMO_EVERY }
        } }
        val eL = edgeAt(0, t); val eR = edgeAt(1, t)
        val aL = if (reduced) 0.0 else clampD(sp[0] / layout.spRef, 0.0, 1.0)
        val aR = if (reduced) 0.0 else clampD(sp[1] / layout.spRef, 0.0, 1.0)
        var mix = 1.0; var oL = eL; var oR = eR; var dotC = (eL + eR) / 2
        var cv = coverage(eL, eR, seg)
        rm?.let { r ->
            val m = clampD((t - r.t0) / SilkP.REDUCED_FADE, 0.0, 1.0)
            mix = m; oL = r.oL; oR = r.oR
            dotC = (r.oL + r.oR) / 2 + ((eL + eR) / 2 - (r.oL + r.oR) / 2) * m
            val o = coverage(r.oL, r.oR, seg); cv = DoubleArray(4) { o[it] + (cv[it] - o[it]) * m }
            if (m >= 1) rm = null
        }
        val labels = List(4) { k ->
            val c = cv[k]; val nk = near[k] * (1 - c)
            val rgb = DoubleArray(3) { i -> val a = SilkP.C_REST[i] + (SilkP.C_NEAR[i] - SilkP.C_REST[i]) * nk; a + (SilkP.C_ON[i] - a) * c }
            Color(rgb[0].roundToInt(), rgb[1].roundToInt(), rgb[2].roundToInt())
        }
        // settle note and a short haptic when the lead edge reaches the top of its overshoot
        if (!reduced && !settleDone && t >= ed[leadI].t0 + ed[leadI].D) {
            settleDone = true
            if (!quiet) settleSound(edgeAt(leadI, t))
        }
        audio?.let { if (it.isRunning && !reduced) it.setRustle(if (quiet) 0.0 else if (leadI == 1) aR else aL, panOf(if (leadI == 1) eR else eL, layout.silk.w)) }
        return Frame(eL, eR, aL, aR, sigmaOf(aL, sigma, -1.0), sigmaOf(aR, sigma, 1.0),
            2 * PI * phiT / SilkP.WAVE_PERIOD + SilkP.WAVE_CENTRE * ((eL + eR) / 2 - 1.5 * seg) / seg, -2 * PI * phiT / SilkP.WAVE_PERIOD,
            lx, mix, oL, oR, dotC, labels, sel)
    }
}

// MARK: material

/** 64×64 blue noise by void and cluster (toroidal Gaussian energy, σ 1.5), seeded like silk.js; ranks spread over 0…255 */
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
    // the web version computes seed·1103515245 in doubles (so the low bits round) before ToUint32; do the same
    var seed = 0x016b1eL
    fun rnd(): Double { seed = ((seed.toDouble() * 1103515245.0 + 12345.0) % 4294967296.0).toLong(); return seed / 4294967296.0 }
    var ones = 0
    while (ones < N / 10) { val p = (rnd() * N).toInt(); if (on[p].toInt() == 0) { put(p, 1f); ones++ } }
    while (true) { val c = pick(1, true); put(c, -1f); val v = pick(0, false); if (v == c) { put(c, 1f); break }; put(v, 1f) }
    val start = on.copyOf(); val e0 = E.copyOf()
    for (r in ones - 1 downTo 0) { val c = pick(1, true); put(c, -1f); rank[c] = r }
    start.copyInto(on); e0.copyInto(E)
    for (r in ones until N) { val v = pick(0, false); put(v, 1f); rank[v] = r }
    IntArray(N) { rank[it] * 256 / N }
}

private const val SILK_AGSL = """
uniform float2 uSize;    // silk size, u
uniform float uScale;    // device px per u
uniform float uG;        // geometry scale (1 landscape, 0.6 portrait)
uniform float4 uEdge;    // eL, eR, old eL, old eR (u)
uniform float4 uAmt;     // aL, aR, σL, σR
uniform float uMix;
uniform float2 uPhi;
uniform float uLx;
uniform float uPitch;    // thread pitch, device px
uniform float uRad;
uniform float uKf;
uniform shader uBN;      // 64×64 blue-noise ranks, raw
const float PI = 3.14159265;
float sst(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float s5(float v) { v = clamp(v, 0., 1.); return v * v * v * (v * (v * 6. - 15.) + 10.); }
float ds5(float v) { if (v <= 0. || v >= 1.) return 0.; return 30. * v * v * (v - 1.) * (v - 1.); }
float tone(float c) { return pow(1. - exp(-1.6 * c), 1. / 2.2); }
float hash1(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
void fold(float x, float y, float e, float a, float sg, float wt, float wnd, inout float3 hd, inout float ao, inout float kr, inout float gd, inout float ff, inout float zf, inout float rr) {
  float hh = uSize.y * 0.5, q = (y - hh) / hh;
  float H = (2.0 + 7.0 * a) * uG;
  float wa = (14.0 - 4.0 * a) * uG, wb = (14.0 + 16.0 * a) * uG;
  float b = 6.0 * a * uG;
  float s = (x - e) * sg + b * q * q;
  float w = s > 0. ? wa : wb;
  float g = exp(-(s / w) * (s / w));
  float m = 1. - 0.55 * q * q * q * q;
  float dv = (s - 1.8 * wa) / (0.9 * wa), vv = exp(-dv * dv);
  float tr = -0.25 * H * a * vv;
  float dds = H * m * g * (-2. * s / (w * w)) + tr * (-2. * dv / (0.9 * wa));
  float dmy = H * g * (-2.2 * q * q * q) / hh;
  float R = 3.5 * uG, xr = s / R, rw = 1. - a;
  float rh = 0.;
  if (abs(xr) < 1.) { float o = 1. - xr * xr; rh = rw * 2.5 * uG * o * o; dds += rw * 2.5 * uG * (-4. * xr * o) / R; }
  float rs = (s - R) / (0.6 * R);
  ao -= wt * rw * 0.45 * sst(0., R, s) * exp(-rs * rs);
  float rq = s / (s < 0. ? 5.5 * uG : 2.4 * uG); rr = max(rr, wt * rw * exp(-rq * rq));
  float dsx = sg, dsy = 2. * b * q / hh;
  hd += wt * float3(H * g * m + tr + rh, dds * dsx, dds * dsy + dmy);
  ao -= wt * 0.45 * a * vv;
  kr = max(kr, wt * a * g);
  float r = s / wa;
  gd *= 1. - wt * a * sst(-1.5, 0., s) * (1. - sst(0.85, 1.2, r));
  gd *= 1. - wt * a * sst(-1.5, 0., s) * (1. - sst(2.4, 3.2, r)) * (1. - wnd);
  float rf = (r - 1.5) / 0.45;
  ff = max(ff, wt * a * sst(0.85, 1.2, r) * exp(-rf * rf));
  float zw = s / (2.5 * w);
  zf = max(zf, wt * a * exp(-zw * zw) * (s < 0. ? 0.7 : 1.));
}
float crest(float e, float a, float sg, float y) {
  float hh = uSize.y * 0.5, q = (y - hh) / hh;
  if (e <= 0.01) return -8.;
  if (e >= uSize.x - 0.01) return uSize.x + 8.;
  return e - sg * 6.0 * a * uG * q * q;
}
float faceMask(float x, float y, float eL, float eR) {
  float k = 2.0 * uG;
  return sst(-k, k, x - crest(eL, uAmt.x, uAmt.z, y)) * sst(-k, k, crest(eR, uAmt.y, uAmt.w, y) - x);
}
half4 main(float2 fc) {
  float2 px = fc;
  float x = px.x / uScale, y = px.y / uScale;
  float2 cq = abs(float2(x, y) - uSize * 0.5) - (uSize * 0.5 - uRad);
  float sd = length(max(cq, 0.)) + min(max(cq.x, cq.y), 0.) - uRad;
  float cov = clamp(0.5 - sd * uScale, 0., 1.);
  if (cov <= 0.) return half4(0.);
  float G = uG;
  float ey0 = 28. * G, ex0 = 48. * G;
  float ay = s5(y / ey0) * s5((uSize.y - y) / ey0), ax = s5(x / ex0) * s5((uSize.x - x) / ex0);
  float aydy = (ds5(y / ey0) * s5((uSize.y - y) / ey0) - s5(y / ey0) * ds5((uSize.y - y) / ey0)) / ey0;
  float axdx = (ds5(x / ex0) * s5((uSize.x - x) / ex0) - s5(x / ex0) * ds5((uSize.x - x) / ex0)) / ex0;
  float em = ax * ay;
  float A = 4.5 * G, k1 = 2. * PI / (190.0 * G), k2 = 2. * PI / (260.0 * G), k3 = 2. * PI / (110.0 * G);
  float a1 = k1 * x + uPhi.x, a2 = k2 * x + k3 * y + uPhi.y;
  float3 hd = float3(A * (0.55 * sin(a1) + 0.45 * sin(a2)), A * (0.55 * k1 * cos(a1) + 0.45 * k2 * cos(a2)), A * 0.45 * k3 * cos(a2));
  float e0 = 24.0 * G, el = 12.0 * G;
  float wnd = sst(e0, e0 + el, y) * sst(e0, e0 + el, uSize.y - y);
  float ao = 1., kr = 0., gd = 1., ff = 0., zf = 0., rr = 0.;
  fold(x, y, uEdge.x, uAmt.x, uAmt.z, uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
  fold(x, y, uEdge.y, uAmt.y, uAmt.w, uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
  float fA = faceMask(x, y, uEdge.x, uEdge.y);
  if (uMix < 0.999) {
    fold(x, y, uEdge.z, uAmt.x, uAmt.z, 1. - uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
    fold(x, y, uEdge.w, uAmt.y, uAmt.w, 1. - uMix, wnd, hd, ao, kr, gd, ff, zf, rr);
    fA = mix(faceMask(x, y, uEdge.z, uEdge.w), fA, uMix);
  }
  float hx = axdx * ay * hd.x + em * hd.y;
  float hy = ax * aydy * hd.x + em * hd.z;
  float3 n = normalize(float3(-hx, hy, 1.));
  float K = 1. + uKf * kr;
  float3 V = normalize(float3(0., -0.12, 0.993));
  float3 L1 = normalize(float3(0.58 + uLx, 0.55, 0.75)), L2 = normalize(float3(-0.58 + uLx, 0.55, 0.75));
  float3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);
  float v = 0., shade = 1. - 0.9 * rr;
  if (fA > 0.001) {
    // bright face: two drape folds, one bending in an S of about 8 u, the other nearly straight and dimmer
    float Y = uSize.y - y, Hs = uSize.y;
    float ub = clamp((Y - 0.5 * Hs) / (100.0 * G), -0.5, 0.5), cb = cos(PI * ub);
    float sb = G * sin(2. * PI * ub) * cb * cb;
    float Pd = 200.0 * G;
    float s = x + 10.0 * G * sin(uPhi.x) + 12. * uLx * G;
    float pg = 0., pc = 0.;
    { float d = (mod(s - 8.0 * sb - Y * 0.9490 - 0.0 * G + 0.5 * Pd, Pd) - 0.5 * Pd) * 0.7254 / G;
      float wg = d < 0. ? 6.0 : 19.5; pg += 0.5 * exp(-d * d / (2. * wg * wg)); pc += 0.18 * exp(-d * d / 13.0050); }
    { float d = (mod(s - 3.0 * sb - Y * 0.9195 - 95.0 * G + 0.5 * Pd, Pd) - 0.5 * Pd) * 0.7361 / G;
      float wg = d < 0. ? 6.5 : 18.0; pg += 0.16 * exp(-d * d / (2. * wg * wg)); pc += 0.11 * exp(-d * d / 13.0050); }
    float vb = tone((0.044 + K * pg) * ao * shade) + K * pc * ao * shade;
    v += fA * clamp(vb, 0., 1.);
  }
  if (fA < 0.999) {
    float3 ns = normalize(float3(-hx, em * hd.z, 1.));
    float3 Tv = normalize(float3(0., 1., 0.) - ns.y * ns);
    float d1 = dot(Tv, H1), d2 = dot(Tv, H2);
    float lv = 0.5 * (exp(-d1 * d1 / 0.0049) + exp(-d2 * d2 / 0.0049));
    float cd = 0.00004 + 0.5 * lv;
    if (zf > 0.001) {
      float3 T = normalize(float3(1., 0., 0.) - n.x * n), T1 = normalize(T - 0.05 * n);
      float e1 = mix(80., 40.0, ff), kk = K * (1. + 1.8 * ff);
      for (int i = 0; i < 2; i++) {
        float3 L = i == 0 ? L1 : L2; float3 H = i == 0 ? H1 : H2;
        float dd = dot(T1, H);
        cd += 0.5 * 0.47 * zf * kk * gd * pow(max(1. - dd * dd, 0.), e1) * sst(-0.1, 0.25, dot(n, L));
      }
    }
    float pxx = px.x / uPitch, tv = 1. + 0.04 * (2. * hash1(floor(pxx) + 517.) - 1.) + 0.085 * cos(2. * PI * pxx);
    v += (1. - fA) * tone(cd * ao * shade) * tv;
  }
  float3 col = mix(float3(0.1098, 0.1020, 0.0941), float3(0.9490, 0.9333, 0.9020), v);
  // static blue noise, rows counted from the bottom as gl_FragCoord in the web build
  float2 bq = float2(mod(floor(px.x), 64.), mod(floor(uSize.y * uScale - px.y), 64.)) + 0.5;
  col += 0.0078 * (uBN.eval(bq).r - 0.5);
  return half4(half3(col * cov), half(cov));
}
"""

/** AGSL path; the canvas is the silk rect, in device px. */
private class SilkShader {
    private val shader = RuntimeShader(SILK_AGSL)
    private val bn = Bitmap.createBitmap(IntArray(64 * 64) { val v = blueNoise[it]; android.graphics.Color.argb(255, v, v, v) }, 64, 64, Bitmap.Config.ARGB_8888)
    val paint = Paint()
    init {
        shader.setInputBuffer("uBN", BitmapShader(bn, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT).apply { filterMode = BitmapShader.FILTER_MODE_NEAREST })
        paint.shader = shader
    }
    fun update(f: SilkModel.Frame, L: SilkP.Layout, scale: Float, pitch: Float) {
        shader.setFloatUniform("uSize", L.silk.w.toFloat(), L.silk.h.toFloat())
        shader.setFloatUniform("uScale", scale); shader.setFloatUniform("uG", L.g.toFloat())
        shader.setFloatUniform("uEdge", f.eL.toFloat(), f.eR.toFloat(), f.oL.toFloat(), f.oR.toFloat())
        shader.setFloatUniform("uAmt", f.aL.toFloat(), f.aR.toFloat(), f.sL.toFloat(), f.sR.toFloat())
        shader.setFloatUniform("uMix", f.mix.toFloat()); shader.setFloatUniform("uPhi", f.phi1.toFloat(), f.phi2.toFloat())
        shader.setFloatUniform("uLx", f.lx.toFloat()); shader.setFloatUniform("uPitch", pitch)
        shader.setFloatUniform("uRad", L.silk.r.toFloat()); shader.setFloatUniform("uKf", SilkP.KF.toFloat())
    }
    fun recycle() = bn.recycle()
}

/** Below Android 13: the same per-pixel math on the CPU, one sample per 3×3 device px, drawn with filtering; no dither. */
private class SilkFallback(val w: Int, val h: Int) {
    val step = 3
    private val bw = (w + step - 1) / step; private val bh = (h + step - 1) / step
    private val bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
    private val px = IntArray(bw * bh)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private var sw = 600.0; private var sh = 104.0; private var G = 1.0
    private var eL = 0.0; private var eR = 0.0; private var aL = 0.0; private var aR = 0.0; private var sL = -1.0; private var sR = 1.0
    // fold() accumulators
    private var hx0 = 0.0; private var hy0 = 0.0; private var hz0 = 0.0; private var ao = 1.0; private var kr = 0.0; private var gd = 1.0
    private var ff = 0.0; private var zf = 0.0; private var rr = 0.0

    private fun sst(a: Double, b: Double, x: Double): Double { val t = clampD((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t) }
    private fun s5(v0: Double): Double { val v = clampD(v0, 0.0, 1.0); return v * v * v * (v * (v * 6 - 15) + 10) }
    private fun ds5(v: Double) = if (v <= 0 || v >= 1) 0.0 else 30 * v * v * (v - 1) * (v - 1)
    private fun tone(c: Double) = (1 - exp(-1.6 * c)).pow(1 / 2.2)
    private fun hash1(n: Double): Double { val v = sin(n * 12.9898 + 4.1414) * 43758.5453; return v - floor(v) }
    private fun gmod(a: Double, n: Double) = a - n * floor(a / n)

    private fun fold(x: Double, y: Double, e: Double, a: Double, sg: Double, wt: Double, wnd: Double) {
        val hh = sh * 0.5; val q = (y - hh) / hh
        val H = (2.0 + 7.0 * a) * G; val wa = (14.0 - 4.0 * a) * G; val wb = (14.0 + 16.0 * a) * G; val b = 6.0 * a * G
        val s = (x - e) * sg + b * q * q; val w = if (s > 0) wa else wb
        val g = exp(-(s / w) * (s / w)); val m = 1 - 0.55 * q * q * q * q
        val dv = (s - 1.8 * wa) / (0.9 * wa); val vv = exp(-dv * dv); val tr = -0.25 * H * a * vv
        var dds = H * m * g * (-2 * s / (w * w)) + tr * (-2 * dv / (0.9 * wa))
        val dmy = H * g * (-2.2 * q * q * q) / hh
        val R = 3.5 * G; val xr = s / R; val rw = 1 - a
        var rh = 0.0
        if (abs(xr) < 1) { val o = 1 - xr * xr; rh = rw * 2.5 * G * o * o; dds += rw * 2.5 * G * (-4 * xr * o) / R }
        val rs = (s - R) / (0.6 * R)
        ao -= wt * rw * 0.45 * sst(0.0, R, s) * exp(-rs * rs)
        val rq = s / (if (s < 0) 5.5 * G else 2.4 * G); rr = max(rr, wt * rw * exp(-rq * rq))
        val dsy = 2 * b * q / hh
        hx0 += wt * (H * g * m + tr + rh); hy0 += wt * dds * sg; hz0 += wt * (dds * dsy + dmy)
        ao -= wt * 0.45 * a * vv
        kr = max(kr, wt * a * g)
        val r = s / wa
        gd *= 1 - wt * a * sst(-1.5, 0.0, s) * (1 - sst(0.85, 1.2, r))
        gd *= 1 - wt * a * sst(-1.5, 0.0, s) * (1 - sst(2.4, 3.2, r)) * (1 - wnd)
        val rf = (r - 1.5) / 0.45
        ff = max(ff, wt * a * sst(0.85, 1.2, r) * exp(-rf * rf))
        val zw = s / (2.5 * w)
        zf = max(zf, wt * a * exp(-zw * zw) * (if (s < 0) 0.7 else 1.0))
    }
    private fun crest(e: Double, a: Double, sg: Double, y: Double): Double {
        val hh = sh * 0.5; val q = (y - hh) / hh
        if (e <= 0.01) return -8.0
        if (e >= sw - 0.01) return sw + 8.0
        return e - sg * 6.0 * a * G * q * q
    }
    private fun faceMask(x: Double, y: Double, l: Double, r: Double): Double { val k = 2.0 * G; return sst(-k, k, x - crest(l, aL, sL, y)) * sst(-k, k, crest(r, aR, sR, y) - x) }
    private fun norm3(v: DoubleArray): DoubleArray { val l = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return doubleArrayOf(v[0] / l, v[1] / l, v[2] / l) }
    private fun dot3(a: DoubleArray, b: DoubleArray) = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    private val C30 = 1 / tan(46.5 * PI / 180); private val S30 = sin(46.5 * PI / 180)
    private val C31 = 1 / tan(47.4 * PI / 180); private val S31 = sin(47.4 * PI / 180)

    fun draw(scope: DrawScope, f: SilkModel.Frame, L: SilkP.Layout, scale: Double, pitch: Double) {
        sw = L.silk.w; sh = L.silk.h; G = L.g; eL = f.eL; eR = f.eR; aL = f.aL; aR = f.aR; sL = f.sL; sR = f.sR
        val V = norm3(doubleArrayOf(0.0, -0.12, 0.993))
        val L1 = norm3(doubleArrayOf(0.58 + f.lx, 0.55, 0.75)); val L2 = norm3(doubleArrayOf(-0.58 + f.lx, 0.55, 0.75))
        val H1 = norm3(doubleArrayOf(L1[0] + V[0], L1[1] + V[1], L1[2] + V[2])); val H2 = norm3(doubleArrayOf(L2[0] + V[0], L2[1] + V[1], L2[2] + V[2]))
        val rad = L.silk.r
        for (j in 0 until bh) for (i in 0 until bw) {
            val pX = (i * step + step / 2.0); val pY = (j * step + step / 2.0)
            val x = pX / scale; val y = pY / scale
            val cqx = abs(x - sw * 0.5) - (sw * 0.5 - rad); val cqy = abs(y - sh * 0.5) - (sh * 0.5 - rad)
            val sd = sqrt(max(cqx, 0.0).pow(2) + max(cqy, 0.0).pow(2)) + min(max(cqx, cqy), 0.0) - rad
            val cov = clampD(0.5 - sd * scale / step, 0.0, 1.0)
            if (cov <= 0) { px[j * bw + i] = 0; continue }
            val ey0 = 28 * G; val ex0 = 48 * G
            val ay = s5(y / ey0) * s5((sh - y) / ey0); val ax = s5(x / ex0) * s5((sw - x) / ex0)
            val aydy = (ds5(y / ey0) * s5((sh - y) / ey0) - s5(y / ey0) * ds5((sh - y) / ey0)) / ey0
            val axdx = (ds5(x / ex0) * s5((sw - x) / ex0) - s5(x / ex0) * ds5((sw - x) / ex0)) / ex0
            val em = ax * ay
            val A = 4.5 * G; val k1 = 2 * PI / (190 * G); val k2 = 2 * PI / (260 * G); val k3 = 2 * PI / (110 * G)
            val a1 = k1 * x + f.phi1; val a2 = k2 * x + k3 * y + f.phi2
            hx0 = A * (0.55 * sin(a1) + 0.45 * sin(a2)); hy0 = A * (0.55 * k1 * cos(a1) + 0.45 * k2 * cos(a2)); hz0 = A * 0.45 * k3 * cos(a2)
            ao = 1.0; kr = 0.0; gd = 1.0; ff = 0.0; zf = 0.0; rr = 0.0
            val e0 = 24 * G; val el = 12 * G
            val wnd = sst(e0, e0 + el, y) * sst(e0, e0 + el, sh - y)
            fold(x, y, f.eL, f.aL, f.sL, f.mix, wnd); fold(x, y, f.eR, f.aR, f.sR, f.mix, wnd)
            var fA = faceMask(x, y, f.eL, f.eR)
            if (f.mix < 0.999) {
                fold(x, y, f.oL, f.aL, f.sL, 1 - f.mix, wnd); fold(x, y, f.oR, f.aR, f.sR, 1 - f.mix, wnd)
                fA = faceMask(x, y, f.oL, f.oR) + (fA - faceMask(x, y, f.oL, f.oR)) * f.mix
            }
            val hx = axdx * ay * hx0 + em * hy0; val hy = ax * aydy * hx0 + em * hz0
            val n = norm3(doubleArrayOf(-hx, hy, 1.0))
            val K = 1 + SilkP.KF * kr
            var v = 0.0; val shade = 1 - 0.9 * rr
            if (fA > 0.001) {
                val Y = sh - y
                val ub = clampD((Y - 0.5 * sh) / (100 * G), -0.5, 0.5); val cb = cos(PI * ub)
                val sb = G * sin(2 * PI * ub) * cb * cb; val Pd = 200 * G
                val s = x + 10 * G * sin(f.phi1) + 12 * f.lx * G
                var pg = 0.0; var pc = 0.0
                var d = (gmod(s - 8 * sb - Y * C30 + 0.5 * Pd, Pd) - 0.5 * Pd) * S30 / G
                var wg = if (d < 0) 6.0 else 19.5; pg += 0.5 * exp(-d * d / (2 * wg * wg)); pc += 0.18 * exp(-d * d / 13.005)
                d = (gmod(s - 3 * sb - Y * C31 - 95 * G + 0.5 * Pd, Pd) - 0.5 * Pd) * S31 / G
                wg = if (d < 0) 6.5 else 18.0; pg += 0.16 * exp(-d * d / (2 * wg * wg)); pc += 0.11 * exp(-d * d / 13.005)
                v += fA * clampD(tone((0.044 + K * pg) * ao * shade) + K * pc * ao * shade, 0.0, 1.0)
            }
            if (fA < 0.999) {
                val ns = norm3(doubleArrayOf(-hx, em * hz0, 1.0))
                val Tv = norm3(doubleArrayOf(-ns[1] * ns[0], 1 - ns[1] * ns[1], -ns[1] * ns[2]))
                val d1 = dot3(Tv, H1); val d2 = dot3(Tv, H2)
                var cd = 0.00004 + 0.5 * 0.5 * (exp(-d1 * d1 / 0.0049) + exp(-d2 * d2 / 0.0049))
                if (zf > 0.001) {
                    val T = norm3(doubleArrayOf(1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]))
                    val T1 = norm3(doubleArrayOf(T[0] - 0.05 * n[0], T[1] - 0.05 * n[1], T[2] - 0.05 * n[2]))
                    val e1 = 80 + (40 - 80) * ff; val kk = K * (1 + 1.8 * ff)
                    for (Lh in listOf(L1 to H1, L2 to H2)) {
                        val dd = dot3(T1, Lh.second)
                        cd += 0.5 * 0.47 * zf * kk * gd * max(1 - dd * dd, 0.0).pow(e1) * sst(-0.1, 0.25, dot3(n, Lh.first))
                    }
                }
                val pxx = pX / pitch
                val tv = 1 + 0.04 * (2 * hash1(floor(pxx) + 517) - 1) + 0.085 * cos(2 * PI * pxx)
                v += (1 - fA) * tone(cd * ao * shade) * tv
            }
            val r = (0.1098 + (0.9490 - 0.1098) * v) * cov; val g = (0.1020 + (0.9333 - 0.1020) * v) * cov; val b = (0.0941 + (0.9020 - 0.0941) * v) * cov
            px[j * bw + i] = android.graphics.Color.argb((cov * 255).roundToInt(), (clampD(r, 0.0, 1.0) * 255).roundToInt(), (clampD(g, 0.0, 1.0) * 255).roundToInt(), (clampD(b, 0.0, 1.0) * 255).roundToInt())
        }
        bitmap.setPremultiplied(true)
        bitmap.setPixels(px, 0, bw, 0, 0, bw, bh)
        scope.drawIntoCanvas { it.nativeCanvas.drawBitmap(bitmap, null, android.graphics.RectF(0f, 0f, (bw * step).toFloat(), (bh * step).toFloat()), paint) }
    }
    fun recycle() = bitmap.recycle()
}

// MARK: composable

@Composable
fun Silk(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val view = LocalView.current
    val reduced = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val model = remember { SilkModel { view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } }
    val hasMouse = remember { hasMouse(context) }
    var frame by remember { mutableStateOf<SilkModel.Frame?>(null) }
    var focused by remember { mutableStateOf(false) }
    var shown by remember { mutableStateOf(false) }
    val inter = remember { FontFamily(Font(R.font.inter, FontWeight.Medium), Font(R.font.inter, FontWeight.SemiBold), Font(R.font.inter, FontWeight.Normal)) }
    DisposableEffect(Unit) { onDispose { model.dispose() } }

    BoxWithConstraints(modifier.fillMaxSize().background(SilkP.page).drawBehind { drawGrain() }) {
        val density = LocalDensity.current
        val dpx = density.density
        val portrait = maxWidth.value < 600f && maxHeight.value > maxWidth.value
        val L = if (portrait) SilkP.port else SilkP.land
        val u = (if (portrait) min(min(720f, maxWidth.value * 0.92f) / L.bw.toFloat(), maxHeight.value * 0.80f / L.bh.toFloat())
                 else min(min(720f, maxWidth.value * 0.92f) / L.bw.toFloat(), maxHeight.value * 0.86f / L.bh.toFloat())).toDouble()
        fun d(v: Double) = (v * u).toFloat().dp
        fun sp(px: Double) = (px / density.fontScale).sp      // design size in dp, independent of the font scale
        val S = L.silk; val Rc = L.recess; val seg = S.w / 4
        val f = frame
        val textAlpha = if (shown) 1f else 0f
        val textDy = if (shown || reduced) 0f else 4f

        LaunchedEffect(Unit) {
            model.hasMouse = hasMouse
            model.boot(System.nanoTime() / 1e9, reduced, L)
            shown = true
            while (true) withFrameNanos { frame = model.frame(it / 1e9) }
        }
        LaunchedEffect(portrait) { model.setLayout(L) }

        val sw = (S.w * u * dpx).roundToInt(); val sh = (S.h * u * dpx).roundToInt()
        val shader = remember { if (Build.VERSION.SDK_INT >= 33) SilkShader() else null }
        val fallback = remember(sw, sh) { if (Build.VERSION.SDK_INT < 33) SilkFallback(sw, sh) else null }
        DisposableEffect(shader, fallback) { onDispose { shader?.recycle(); fallback?.recycle() } }
        val pitch = (if (portrait) SilkP.WEAVE_PITCH else SilkP.WEAVE_PITCH * u) * dpx

        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Box(Modifier.size(d(L.bw), d(L.bh)).alpha(if (shown) 1f else 0f)) {
                // contact shadow
                Box(Modifier.offset(d(L.bw * 0.11), d(L.bh - 5)).size(d(L.bw * 0.78), d(22.0))
                    .blur(14.dp).background(Brush.radialGradient(listOf(Color.Black.copy(alpha = 0.75f), Color.Transparent)), RoundedCornerShape(50)))
                val shape = RoundedCornerShape(d(L.br))
                Box(
                    Modifier.fillMaxSize().clip(shape).background(SilkP.body)
                        .drawBehind {
                            // narrow light band, top-left oblique light, bottom-right vignette, grain
                            val w = size.width; val h = size.height
                            fun ang(deg: Double): Pair<Offset, Offset> {
                                val a = deg * PI / 180; val dx = sin(a); val dy = -cos(a)
                                val half = (abs(w * dx) + abs(h * dy)) / 2
                                val c = Offset(w / 2, h / 2); val v = Offset((dx * half).toFloat(), (dy * half).toFloat())
                                return (c - v) to (c + v)
                            }
                            val (a0, a1) = ang(115.0)
                            drawRect(Brush.linearGradient(0.20f to Color.Transparent, 0.34f to Color.White.copy(alpha = 0.035f), 0.48f to Color.Transparent, start = a0, end = a1))
                            val (b0, b1) = ang(135.0)
                            drawRect(Brush.linearGradient(0f to Color.White.copy(alpha = 0.055f), 0.42f to Color.Transparent, start = b0, end = b1))
                            drawRect(Brush.radialGradient(0f to Color.Black.copy(alpha = 0.25f), 0.6f to Color.Transparent, center = Offset(w, h), radius = max(w, h) * 1.2f))
                            drawGrain()
                        }
                        .border(1.dp, Brush.linearGradient(0f to Color.White.copy(alpha = 0.14f), 0.4f to Color.White.copy(alpha = 0.03f), 1f to Color.White.copy(alpha = 0.02f)), shape)
                        .pointerInput(Unit) {
                            // with a mouse the light leans a little towards it
                            awaitPointerEventScope {
                                while (true) {
                                    val e = awaitPointerEvent()
                                    val c = e.changes.firstOrNull() ?: continue
                                    if (c.type != PointerType.Mouse || reduced) continue
                                    when (e.type) {
                                        PointerEventType.Move, PointerEventType.Enter -> model.lxTarget = SilkP.LIGHT_FOLLOW * clampD((c.position.x / dpx / u - L.bw / 2) / (L.bw * 300 / 720), -1.0, 1.0)
                                        PointerEventType.Exit -> model.lxTarget = 0.0
                                        else -> {}
                                    }
                                }
                            }
                        }
                ) {
                    Text("LUMEN", style = TextStyle(fontFamily = inter, fontWeight = FontWeight.SemiBold, fontSize = sp(13.0), letterSpacing = 0.12.em, color = SilkP.muted, lineHeight = sp(13.0)),
                        modifier = Modifier.offset(d(L.edge), (L.edge * u - SilkP.CAPTOP * 13 + textDy).toFloat().dp).alpha(textAlpha))
                    // recess with its bevel
                    Box(Modifier.offset(d(Rc.x - 2), d(Rc.y - 2)).size(d(Rc.w + 4), d(Rc.h + 4))
                        .background(Brush.linearGradient(0f to Color.White.copy(alpha = 0.10f), 0.6f to Color.Transparent), RoundedCornerShape(d(Rc.r + 2))))
                    Box(Modifier.offset(d(Rc.x), d(Rc.y)).size(d(Rc.w), d(Rc.h)).clip(RoundedCornerShape(d(Rc.r))).background(SilkP.recessFill)) {
                        Canvas(Modifier.offset(d(S.x - Rc.x), d(S.y - Rc.y)).size(d(S.w), d(S.h))) {
                            if (f == null) return@Canvas
                            val scale = size.width / S.w.toFloat()     // device px per u
                            if (shader != null) { shader.update(f, L, scale, pitch.toFloat()); drawIntoCanvas { it.nativeCanvas.drawRect(0f, 0f, size.width, size.height, shader.paint) } }
                            else fallback?.draw(this, f, L, scale.toDouble(), pitch)
                        }
                        Canvas(Modifier.fillMaxSize()) {
                            // lip shadow at the top, a 1 dp light at the bottom
                            drawRect(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.55f), 1f to Color.Transparent, endY = (10 * u * dpx).toFloat()), size = Size(size.width, (10 * u * dpx).toFloat()))
                            drawRect(Color.White.copy(alpha = 0.06f), topLeft = Offset(0f, size.height - dpx), size = Size(size.width, dpx))
                        }
                    }
                    // amber dot: glow under the pip, both at the middle of the bright face
                    val dotX = S.x + (f?.dotC ?: (seg / 2))
                    Box(Modifier.offset(d(dotX - 18), d(L.dotY - 18)).size(d(36.0))
                        .background(Brush.radialGradient(0f to SilkP.amber.copy(alpha = 0.22f), 0.6f to SilkP.amber.copy(alpha = 0.08f), 1f to SilkP.amber.copy(alpha = 0f)), CircleShape))
                    Box(Modifier.offset(d(dotX - 3), d(L.dotY - 3)).size(d(6.0)).background(SilkP.amber, CircleShape))
                    // tab labels, coloured by how much of each segment shows the bright face
                    for (k in 0..3) {
                        Text(SilkP.TABS[k], textAlign = TextAlign.Center,
                            style = TextStyle(fontFamily = inter, fontWeight = FontWeight.Medium, fontSize = sp(L.labelSize), letterSpacing = (-0.01).em,
                                color = f?.labels?.get(k) ?: SilkP.muted, lineHeight = sp(L.labelSize)),
                            modifier = Modifier.offset(d(S.x + seg * k), (L.labelBase * u - SilkP.BASE * L.labelSize + textDy).toFloat().dp).width(d(seg)).alpha(textAlpha))
                    }
                    // the tabs: segment plus label, one selectable group
                    Box(Modifier.fillMaxSize().selectableGroup()
                        .onFocusChanged { focused = it.isFocused }
                        .focusable()
                        .onKeyEvent { k ->
                            if (k.type == KeyEventType.KeyUp) { model.keyUp(); return@onKeyEvent false }
                            if (k.type != KeyEventType.KeyDown) return@onKeyEvent false
                            if (k.nativeKeyEvent.repeatCount > 0) return@onKeyEvent true   // the model repeats on its own clock
                            when (k.key) {
                                Key.DirectionRight -> model.keyDown(1)
                                Key.DirectionLeft -> model.keyDown(-1)
                                Key.MoveHome -> model.jump(0)
                                Key.MoveEnd -> model.jump(3)
                                else -> return@onKeyEvent false
                            }
                            true
                        }
                        .semantics { contentDescription = "Library" }
                    ) {
                        for (k in 0..3) {
                            Box(Modifier.offset(d(S.x + seg * k), d(S.y)).size(d(seg), d(L.dotY + 8 - S.y))
                                .selectable(selected = model.sel == k, interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Tab) { model.tap(k) }
                                .semantics { contentDescription = SilkP.TABS[k] }
                                .pointerInput(k) {
                                    awaitPointerEventScope {
                                        while (true) {
                                            val e = awaitPointerEvent()
                                            if (e.changes.firstOrNull()?.type != PointerType.Mouse) continue
                                            if (e.type == PointerEventType.Enter) model.nearK = k
                                            if (e.type == PointerEventType.Exit && model.nearK == k) model.nearK = -1
                                        }
                                    }
                                })
                        }
                    }
                    // keyboard focus ring round the selected segment, 3 dp outside
                    if (focused) Box(Modifier.offset((S.x + seg * (f?.sel ?: model.sel)).let { d(it) } - 3.dp, d(S.y) - 3.dp)
                        .size(d(seg) + 6.dp, d(S.h) + 6.dp)
                        .border(2.dp, SilkP.ink.copy(alpha = 0.6f), RoundedCornerShape(d(S.r) + 3.dp)))
                    val nfs = min(32.0, max(22.0, 32 * u))
                    Text("Silk", style = TextStyle(fontFamily = inter, fontWeight = FontWeight.Medium, fontSize = sp(nfs), letterSpacing = (-0.03).em, color = SilkP.ink, lineHeight = sp(nfs)),
                        modifier = Modifier.offset(d(L.edge), (L.bh * u - L.edge * u - SilkP.BASE * nfs + textDy).toFloat().dp).alpha(textAlpha))
                    Text("Nº 016", textAlign = TextAlign.End,
                        style = TextStyle(fontFamily = inter, fontSize = sp(13.0), fontFeatureSettings = "tnum", color = SilkP.muted, lineHeight = sp(13.0)),
                        modifier = Modifier.offset(0.dp, (L.bh * u - L.edge * u - SilkP.BASE * 13 + textDy).toFloat().dp).width(d(L.bw - L.edge)).alpha(textAlpha))
                }
            }
            Spacer(Modifier.height(24.dp))
            Text(if (hasMouse) "Click a tab or use ← →" else "Tap a tab",
                style = TextStyle(fontFamily = inter, fontSize = sp(13.0), color = SilkP.muted), modifier = Modifier.alpha(textAlpha))
        }
        Text(
            if (model.soundOn) "Sound On" else "Sound Off",
            style = TextStyle(fontFamily = inter, fontSize = sp(13.0), color = SilkP.muted),
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 20.dp, end = 24.dp)
                .semantics { stateDescription = if (model.soundOn) "On" else "Off"; onClick { model.toggleSound(); true } }
                .selectable(selected = model.soundOn, interactionSource = remember { MutableInteractionSource() }, indication = null, role = Role.Switch) { model.toggleSound() }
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
