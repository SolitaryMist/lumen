// Lumen 014 · Tempo — Jetpack Compose
// A tempo dial that keeps the beat.
//
// Source only: not compiled, not run on a device.
//
// Drums: AGSL RuntimeShader on Android 13+ (same math as the WebGL shader in tempo.js), with a
// Canvas strip fallback below 13. Sound: an AudioTrack stream that mixes pre-rendered
// click / beat / accent voices on a frame counter. Parameters match tempo.js; layout is the
// 360-wide portrait design (body 360×400). Times are seconds unless noted, lengths are
// design dp (multiplied by u).

package lumen.tempo

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Paint
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.graphics.Typeface
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.core.content.res.ResourcesCompat
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sin
import kotlin.math.sqrt

// MARK: parameters (synced with tempo.js)

object TempoP {
    const val BPM_MIN = 40.0; const val BPM_MAX = 240.0; const val BPM_DEFAULT = 128.0
    const val DRAG_PER_BPM = 20.0                     // dp per BPM, up = faster
    const val RUBBER = 0.3; const val RUBBER_MAX = 1.2
    const val TAP_DP = 6.0; const val TAP_S = 0.35
    const val WHEEL_UNITS = 40.0; const val WHEEL_UNITS_SHIFT = 100.0; const val WHEEL_SETTLE = 0.14
    const val INERTIA_K = 4.0; const val INERTIA_VMAX = 300.0; const val INERTIA_VMIN = 12.0; const val INERTIA_HANDOFF = 4.0; const val VEL_WINDOW = 0.08
    // detent spring 420 / 30 / 1 = spring(dampingRatio = 0.73f, stiffness = 420f)
    const val STIFFNESS = 420.0; const val DAMPING = 30.0; const val MASS = 1.0
    val JUMP_EASE = doubleArrayOf(0.22, 1.0, 0.36, 1.0); const val JUMP_MIN = 0.160; const val JUMP_PER = 0.022; const val JUMP_MAX = 0.520
    const val ENTRY = 0.9; val ENTRY_STAGGER = doubleArrayOf(0.12, 0.06, 0.0); val ENTRY_EASE = doubleArrayOf(0.22, 1.0, 0.36, 1.0)
    val GUIDE_EASE = doubleArrayOf(0.65, 0.0, 0.35, 1.0)
    val GUIDE = arrayOf(doubleArrayOf(128.0, 140.0, 0.7), doubleArrayOf(140.0, 120.0, 0.6))
    const val DRIFT_MID = 130.0; const val DRIFT_AMP = 10.0; const val DRIFT_PERIOD = 10.0

    const val BODY_W = 360f; const val BODY_H = 400f; const val BODY_R = 24f
    const val WIN_X = 16f; const val WIN_Y = 100f; const val WIN_W = 328f; const val WIN_H = 208f; const val WIN_R = 14f
    const val LAMP_X = 180f; const val LAMP_Y = 58f; const val UNIT_Y = 340f; const val EDGE = 24f
    const val DRUM_W = 96f; const val PITCH = 80.0; const val RADIUS = 127.32
    const val BLUR_SAMPLES = 9; const val BLUR_MAX = 56.0; const val FALLBACK_TAPS = 5

    const val LAMP_FLOOR = 0.06; const val LAMP_RISE = 0.012
    const val BEAT_PEAK = 0.62; const val BEAT_TAU = 0.120; const val ACCENT_PEAK = 1.0; const val ACCENT_TAU = 0.160; const val TAU_SHARE = 0.4
    const val REDUCED_SCALE = 0.5; const val REDUCED_RISE = 0.040; const val REDUCED_TAU = 0.080

    const val CLICK_PEAK = 0.12f; const val CLICK_GAP = 0.022
    val CLICK_PITCH = floatArrayOf(1.00f, 0.96f, 1.04f, 0.98f, 1.03f, 0.97f, 1.02f, 0.99f)
    const val BEAT_GAIN = 0.20f; const val ACCENT_GAIN = 0.30f; const val THUNK_PEAK = 0.09f
    const val LOOK_AHEAD = 0.12; const val FIRST_BEAT = 0.06; const val SR = 48000

    val page = Color(0xFF0B0B0C); val body = Color(0xFF151517); val win = Color(0xFF0A0A0B)
    val ink = Color(0xFFE8E6E1); val muted = Color(0xFF8A8A8A); val amber = Color(0xFFFFB547)
    val lampOff = Color(0xFF2A1E10)
}

// MARK: math

private fun clampD(v: Double, a: Double, b: Double) = min(b, max(a, v))
private fun smoothD(a: Double, b: Double, v: Double): Double { val t = clampD((v - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t) }
private fun modD(a: Double, n: Double): Double { val r = a % n; return if (r < 0) r + n else r }

class CubicBezier(c: DoubleArray) {
    private val cx = 3 * c[0]; private val bx = 3 * (c[2] - c[0]) - cx; private val ax = 1 - cx - bx
    private val cy = 3 * c[1]; private val by = 3 * (c[3] - c[1]) - cy; private val ay = 1 - cy - by
    operator fun invoke(p: Double): Double {
        if (p <= 0) return 0.0; if (p >= 1) return 1.0
        var t = p
        repeat(8) {
            val x = ((ax * t + bx) * t + cx) * t - p; val d = (3 * ax * t + 2 * bx) * t + cx
            if (abs(x) < 1e-7 || abs(d) < 1e-6) return@repeat
            t -= x / d
        }
        t = clampD(t, 0.0, 1.0)
        return ((ay * t + by) * t + cy) * t
    }
}

/** Display position: integers are sticky (slope 0.5), half steps run fast (slope 1.5). */
fun displayPos(x: Double) = x - (0.5 / (2 * PI)) * sin(2 * PI * x)
/** Odometer carry → [hundreds, tens, ones] drum positions in faces. */
fun drumPositions(x: Double): DoubleArray {
    val b = displayPos(x)
    return doubleArrayOf(floor(b / 100) + smoothD(99.0, 100.0, modD(b, 100.0)), floor(b / 10) + smoothD(9.0, 10.0, modD(b, 10.0)), b)
}

data class LampBeat(val t: Double, val accent: Boolean, val interval: Double)
fun lampLevel(t: Double, beats: List<LampBeat>, reduced: Boolean): Double {
    var m = 0.0
    for (b in beats) {
        var peak = if (b.accent) TempoP.ACCENT_PEAK else TempoP.BEAT_PEAK
        var tau = min(if (b.accent) TempoP.ACCENT_TAU else TempoP.BEAT_TAU, TempoP.TAU_SHARE * b.interval)
        var rise = TempoP.LAMP_RISE
        if (reduced) { peak *= TempoP.REDUCED_SCALE; tau = min(TempoP.REDUCED_TAU, tau); rise = TempoP.REDUCED_RISE }
        val d = t - b.t
        val e = when {
            d >= -rise && d <= 0 -> { val u = (d + rise) / rise; peak * (1 - (1 - u).pow(3)) }
            d > 0 -> peak * exp(-d / tau)
            else -> 0.0
        }
        m = max(m, e)
    }
    return TempoP.LAMP_FLOOR + (1 - TempoP.LAMP_FLOOR) * m
}

// MARK: synthesis (same voices as tempo.js; each buffer normalized to unit peak)

object Synth {
    fun noise(n: Int, seed: Int): FloatArray {
        var s = if (seed == 0) 1 else seed
        return FloatArray(n) {
            s = s xor (s shl 13); s = s xor (s ushr 17); s = s xor (s shl 5)
            ((s.toLong() and 0xFFFFFFFFL).toDouble() / 4294967295.0 * 2 - 1).toFloat()
        }
    }
    /** RBJ band-pass, constant 0 dB peak (the Web Audio "bandpass" form). */
    fun bandpass(x: FloatArray, f: Float, q: Float, sr: Float): FloatArray {
        val w0 = 2 * PI.toFloat() * f / sr; val alpha = sin(w0) / (2 * q); val a0 = 1 + alpha
        val b0 = alpha / a0; val b2 = -alpha / a0; val a1 = -2 * cos(w0) / a0; val a2 = (1 - alpha) / a0
        val y = FloatArray(x.size); var x1 = 0f; var x2 = 0f; var y1 = 0f; var y2 = 0f
        for (i in x.indices) { val v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v }
        return y
    }
    fun env(t: Float, attack: Float, tau: Float, end: Float, tail: Float? = null): Float {
        if (t >= end) return 0f
        var v = if (t <= attack) t / attack else exp(-(t - attack) / tau)
        if (tail != null && t > tail) v *= max(0f, (end - t) / (end - tail))
        return v
    }
    private fun normalize(x: FloatArray): FloatArray { val m = x.maxOf { abs(it) }; return if (m > 0) FloatArray(x.size) { x[it] / m } else x }
    fun click(pitch: Float, sr: Float): FloatArray {
        val n = (0.040f * sr).toInt()
        val nz = bandpass(noise((0.030f * sr).toInt(), 0x014), 3200 * pitch, 1.4f, sr)
        var phase = 0f
        return normalize(FloatArray(n) { i ->
            val t = i / sr
            val a = if (i < nz.size) nz[i] * env(t, 0.0004f, 0.005f, 0.030f) else 0f
            val f = 800 * pitch + (1500 * pitch - 800 * pitch) * exp(-t / 0.010f)
            val b = sin(phase) * 0.5f * env(t, 0.0004f, 0.009f, 0.040f)
            phase += 2 * PI.toFloat() * f / sr
            a + b
        })
    }
    fun beat(accent: Boolean, sr: Float): FloatArray {
        val f = if (accent) 1320f else 880f; val tau = if (accent) 0.026f else 0.022f
        val nz = bandpass(noise((0.002f * sr).toInt(), 0x2400), 2400f, 1f, sr)
        return normalize(FloatArray((0.120f * sr).toInt()) { i ->
            val t = i / sr
            var v = sin(2 * PI.toFloat() * f * t) + 0.25f * sin(2 * PI.toFloat() * f * 2.76f * t)
            if (i < nz.size) v += 0.15f * nz[i]
            v * env(t, 0.001f, tau, 0.120f, 0.100f)
        })
    }
    fun thunk(sr: Float) = FloatArray((0.060f * sr).toInt()) { i -> val t = i / sr; sin(2 * PI.toFloat() * 700 * t) * env(t, 0.0005f, 0.012f, 0.060f) * TempoP.THUNK_PEAK }
}

// MARK: audio: AudioTrack stream with a frame-counted mixer

class TempoAudio {
    val sr = TempoP.SR
    private val buffers: List<FloatArray> = TempoP.CLICK_PITCH.map { Synth.click(it, sr.toFloat()) } +
        listOf(Synth.beat(false, sr.toFloat()), Synth.beat(true, sr.toFloat()), Synth.thunk(sr.toFloat()))
    private data class Voice(val buf: Int, val start: Long, val gain: Float)
    private val voices = ArrayList<Voice>()
    private val lock = Any()
    @Volatile var written = 0L; private set
    @Volatile private var gainTarget = 1f
    private var gain = 1f
    @Volatile private var alive = true
    private val block = 256
    private val track: AudioTrack = AudioTrack.Builder()
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        .setAudioFormat(AudioFormat.Builder().setSampleRate(sr).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
        .setTransferMode(AudioTrack.MODE_STREAM)
        .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
        .setBufferSizeInBytes(max(AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT), block * 2 * 4 * 4))
        .build()
    private val thread = Thread {
        val out = FloatArray(block * 2); val step = 1f / (0.020f * sr)    // Sound on/off: 20 ms linear ramp
        while (alive) {
            val base = written
            val vs = synchronized(lock) { ArrayList(voices) }
            for (i in 0 until block) {
                val gf = base + i
                var y = 0f
                for (v in vs) { val k = (gf - v.start).toInt(); val b = buffers[v.buf]; if (k >= 0 && k < b.size) y += b[k] * v.gain }
                // static compressor shape from tempo.js: threshold −6 dBFS, ratio 12, knee 0
                val a = abs(y); if (a > 0.5f) y = sign(y) * (0.5f + (a - 0.5f) / 12f)
                gain = if (gain < gainTarget) min(gainTarget, gain + step) else max(gainTarget, gain - step)
                y *= gain
                out[i * 2] = y; out[i * 2 + 1] = y
            }
            track.write(out, 0, out.size, AudioTrack.WRITE_BLOCKING)
            written = base + block
            synchronized(lock) { voices.removeAll { written - it.start > buffers[it.buf].size } }
        }
    }.apply { priority = Thread.MAX_PRIORITY; name = "tempo-audio" }

    init { track.play(); thread.start() }

    private val ts = AudioTimestamp()
    /** Frame being heard now, from the track timestamp; falls back to written minus the buffer. */
    fun heardFrame(): Double {
        if (track.getTimestamp(ts)) return ts.framePosition + (System.nanoTime() - ts.nanoTime) * sr / 1e9
        return (written - track.bufferSizeInFrames).toDouble()
    }
    fun setSound(on: Boolean) { gainTarget = if (on) 1f else 0f }
    private fun add(buf: Int, at: Long, g: Float) = synchronized(lock) { voices.add(Voice(buf, at, g)) }
    fun click(index: Int, g: Float) = add(index % 8, written + (0.003 * sr).toLong(), g)
    fun beat(accent: Boolean, at: Long) = add(if (accent) 9 else 8, at, if (accent) TempoP.ACCENT_GAIN else TempoP.BEAT_GAIN)
    fun thunk() = add(10, written + (0.003 * sr).toLong(), 1f)
    fun cancelBeats(after: Long) = synchronized(lock) { voices.removeAll { it.start > after && (it.buf == 8 || it.buf == 9) } }
    fun release() { alive = false; thread.join(200); track.stop(); track.release() }
}

// MARK: model

class TempoModel(private val haptic: () -> Unit) {
    enum class Mode { Rest, Drag, Inertia, Spring, Tween, Demo }
    class Frame(val samples: List<DoubleArray>, val weights: DoubleArray, val fade: DoubleArray, val lamp: Double, val spill: Boolean)

    var reduced = false
    var running by mutableStateOf(false); private set
    var soundOn by mutableStateOf(true); private set
    var bpm by mutableStateOf(TempoP.BPM_DEFAULT.toInt()); private set
    var settled by mutableStateOf(false); private set

    var x = TempoP.BPM_DEFAULT; private var v = 0.0; private var target = TempoP.BPM_DEFAULT; var mode = Mode.Rest; private set
    private var tw: DoubleArray? = null                     // from, to, t0, dur
    private var entryT0: Double? = null; private var demoT0: Double? = null; private var last: Double? = null
    private var dragX0 = 0.0; private var dragT0 = 0.0; private var dragMoved = 0.0; private var dragBounded = false
    private val hist = ArrayDeque<Pair<Double, Double>>()
    private var prevRound = TempoP.BPM_DEFAULT.toInt(); private var lastClick = -1.0; private var clickIdx = 0
    private var prevDrums = drumPositions(TempoP.BPM_DEFAULT); private val drumVel = DoubleArray(3)
    private var fadeFrom: DoubleArray? = null; private var fadeAt = 0.0
    private val visBeats = ArrayList<LampBeat>(); private val audioBeats = ArrayList<LampBeat>(); private var demoN = 0
    private var wheelAcc = 0.0; private var wheelAt = 0.0

    private var audio: TempoAudio? = null
    private var nextBeat = 0L; private var beatNo = 0
    private val easeJump = CubicBezier(TempoP.JUMP_EASE); private val easeEntry = CubicBezier(TempoP.ENTRY_EASE); private val easeGuide = CubicBezier(TempoP.GUIDE_EASE)

    fun boot(now: Double, reduced: Boolean) {
        this.reduced = reduced
        if (reduced) { settled = true; visBeats.add(LampBeat(now + TempoP.LAMP_RISE, true, 1e9)) } else entryT0 = now
    }
    private fun ensureAudio(): TempoAudio = audio ?: TempoAudio().also { it.setSound(soundOn); audio = it }
    fun endDemo() { if (mode == Mode.Demo) { demoT0 = null; visBeats.clear(); springTo(x, 0.0) } }

    fun press(time: Double) {
        if (entryT0 != null) return
        ensureAudio(); endDemo()
        dragX0 = if (reduced) x else clampD(x, TempoP.BPM_MIN - TempoP.RUBBER_MAX, TempoP.BPM_MAX + TempoP.RUBBER_MAX)
        dragT0 = time; dragMoved = 0.0; dragBounded = false; hist.clear(); hist.addLast(time to dragX0); mode = Mode.Drag; v = 0.0
    }
    fun move(dy: Double, distance: Double, time: Double) {
        if (mode != Mode.Drag) return
        dragMoved = max(dragMoved, distance)
        var nx = dragX0 - dy / TempoP.DRAG_PER_BPM
        if (nx > TempoP.BPM_MAX) {
            if (!dragBounded && nx > TempoP.BPM_MAX + 0.5) { dragBounded = true; audio?.thunk() }
            nx = TempoP.BPM_MAX + min(TempoP.RUBBER_MAX, (nx - TempoP.BPM_MAX) * TempoP.RUBBER)
        } else if (nx < TempoP.BPM_MIN) {
            if (!dragBounded && nx < TempoP.BPM_MIN - 0.5) { dragBounded = true; audio?.thunk() }
            nx = TempoP.BPM_MIN - min(TempoP.RUBBER_MAX, (TempoP.BPM_MIN - nx) * TempoP.RUBBER)
        }
        if (reduced) nx = clampD(nx.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX)
        x = nx; hist.addLast(time to nx)
        while (hist.size > 2 && time - hist.first().first > TempoP.VEL_WINDOW) hist.removeFirst()
    }
    fun release(time: Double) {
        if (mode != Mode.Drag) return
        if (dragMoved < TempoP.TAP_DP && time - dragT0 < TempoP.TAP_S) { springTo(dragX0, 0.0); toggle(); return }
        if (reduced) { target = clampD(x.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX); x = target; mode = Mode.Rest; return }
        var vel = 0.0
        if (hist.size >= 2) {
            val t0 = hist.first().first; val n = hist.size.toDouble()
            var st = 0.0; var sx = 0.0; var stt = 0.0; var stx = 0.0
            for ((t, xv) in hist) { val tt = t - t0; st += tt; sx += xv; stt += tt * tt; stx += tt * xv }
            val den = n * stt - st * st
            vel = if (den > 1e-12) (n * stx - st * sx) / den else 0.0
        }
        if (time - hist.last().first > TempoP.VEL_WINDOW) vel = 0.0
        vel = clampD(vel, -TempoP.INERTIA_VMAX, TempoP.INERTIA_VMAX); if (abs(vel) < TempoP.INERTIA_VMIN) vel = 0.0
        if (x > TempoP.BPM_MAX || x < TempoP.BPM_MIN || vel == 0.0) springTo(clampD(x, TempoP.BPM_MIN, TempoP.BPM_MAX), 0.0)
        else { v = vel; mode = Mode.Inertia }
    }
    fun wheel(deltaY: Double, shift: Boolean, now: Double) {
        val unit = if (shift) TempoP.WHEEL_UNITS_SHIFT else TempoP.WHEEL_UNITS; val mult = if (shift) 10 else 1
        if (now - wheelAt > TempoP.WHEEL_SETTLE) wheelAcc = 0.0
        wheelAt = now; wheelAcc += -deltaY
        while (abs(wheelAcc) >= unit) { val s = sign(wheelAcc); wheelAcc -= s * unit; jump((s * mult).toInt(), now) }
    }
    private fun springTo(t: Double, nv: Double? = null) {
        target = clampD(t.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX); if (nv != null) v = nv; mode = Mode.Spring; tw = null
    }
    fun jump(delta: Int, now: Double) {
        ensureAudio(); endDemo(); if (entryT0 != null) return
        val base = when (mode) { Mode.Tween -> tw!![1]; Mode.Spring -> target; else -> x.roundToInt().toDouble() }
        val to = clampD(base + delta, TempoP.BPM_MIN, TempoP.BPM_MAX)
        if (to == base && (base == TempoP.BPM_MIN || base == TempoP.BPM_MAX)) { audio?.thunk(); return }
        if (reduced) { x = to; target = to; v = 0.0; mode = Mode.Rest; return }
        val d = abs(to - x)
        if (d <= 2) springTo(to) else { mode = Mode.Tween; v = 0.0; tw = doubleArrayOf(x, to, now, clampD(TempoP.JUMP_MIN + TempoP.JUMP_PER * d, TempoP.JUMP_MIN, TempoP.JUMP_MAX)) }
    }
    fun jumpTo(value: Double, now: Double) = jump((value - (if (mode == Mode.Rest) x.roundToInt().toDouble() else target)).toInt(), now)
    fun setValue(value: Double, now: Double) = jumpTo(clampD(value.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX), now)

    fun toggle() { if (running) stop() else start() }
    private fun start() {
        val a = ensureAudio(); running = true; beatNo = 0
        nextBeat = a.written + (TempoP.FIRST_BEAT * a.sr).toLong()
    }
    private fun stop() {
        running = false
        audio?.let { a -> a.cancelBeats(a.written); val heard = a.heardFrame() / a.sr; audioBeats.removeAll { it.t > heard + 0.2 } }
    }
    /** Lookahead scheduler; called from the frame loop and from a 25 ms ticker. */
    fun schedule() {
        val a = audio ?: return
        if (!running) return
        while (nextBeat < a.written + (TempoP.LOOK_AHEAD * a.sr).toLong()) {
            val b = clampD(x.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX); val iv = 60 / b; val accent = beatNo % 4 == 0
            a.beat(accent, nextBeat)
            synchronized(audioBeats) { audioBeats.add(LampBeat(nextBeat.toDouble() / a.sr, accent, iv)); if (audioBeats.size > 8) audioBeats.removeAt(0) }
            nextBeat += (iv * a.sr).toLong(); beatNo++
        }
    }
    fun toggleSound() { soundOn = !soundOn; audio?.setSound(soundOn) }

    fun frame(now: Double, hasPointer: Boolean): Frame {
        val dt = clampD(now - (last ?: now), 0.0, 0.05); last = now
        var dr: DoubleArray
        val t0 = entryT0
        if (t0 != null) {
            val t = now - t0; val from = doubleArrayOf(0.0, 4.0, 0.0); val to = doubleArrayOf(1.0, 12.0, 18.0)
            dr = DoubleArray(3) { i -> from[i] + (to[i] - from[i]) * easeEntry(clampD((t - TempoP.ENTRY_STAGGER[i]) / TempoP.ENTRY, 0.0, 1.0)) }
            if (t >= TempoP.ENTRY + TempoP.ENTRY_STAGGER.max()) {
                entryT0 = null; dr = drumPositions(x); prevDrums = dr; drumVel.fill(0.0); settled = true
                visBeats.clear(); visBeats.add(LampBeat(now + TempoP.LAMP_RISE, true, 1e9))
                if (!hasPointer && !reduced) { mode = Mode.Demo; demoT0 = now + 0.4 }
            }
        } else {
            step(if (dt > 0) dt else 1.0 / 60, now)
            if (mode == Mode.Demo) {
                val r = clampD(x.roundToInt().toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX); val iv = 60 / r
                val lb = visBeats.lastOrNull()
                if (lb == null || now >= lb.t) {
                    val t = (if (lb != null && now - lb.t < iv) lb.t else now) + iv
                    demoN++; visBeats.add(LampBeat(t, demoN % 4 == 0, iv)); if (visBeats.size > 4) visBeats.removeAt(0)
                }
            }
            val r = x.roundToInt()
            if (r != prevRound) {
                val inRange = { n: Int -> n >= TempoP.BPM_MIN.toInt() && n <= TempoP.BPM_MAX.toInt() }
                if (inRange(r) && inRange(prevRound) && mode != Mode.Demo) click(abs(v), now)
                if (reduced) { fadeFrom = drumPositions(prevRound.toDouble()); fadeAt = now }
                prevRound = r
                bpm = clampD(r.toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX).toInt()
            }
            dr = drumPositions(if (reduced) clampD(r.toDouble(), TempoP.BPM_MIN, TempoP.BPM_MAX) else x)
        }
        for (i in 0 until 3) { val vel = if (dt > 0) (dr[i] - prevDrums[i]) / dt else 0.0; drumVel[i] = drumVel[i] * 0.4 + vel * 0.6 }
        prevDrums = dr
        schedule()

        val samples: List<DoubleArray>; val weights: DoubleArray; var fade = DoubleArray(3)
        if (reduced) {
            val ff = fadeFrom
            val a = if (ff != null) clampD((now - fadeAt) / 0.120, 0.0, 1.0) else 1.0
            if (a < 1 && ff != null) { samples = listOf(ff, dr); weights = doubleArrayOf(1 - a, a) } else { samples = listOf(dr); weights = doubleArrayOf(1.0) }
        } else {
            val spans = DoubleArray(3) { clampD(abs(drumVel[it]) * TempoP.PITCH / 60, 0.0, TempoP.BLUR_MAX) / TempoP.PITCH }
            if (spans.max() * TempoP.PITCH < 0.25) { samples = listOf(dr); weights = doubleArrayOf(1.0) }
            else {
                samples = List(TempoP.BLUR_SAMPLES) { k -> val f = k.toDouble() / (TempoP.BLUR_SAMPLES - 1) - 0.5; DoubleArray(3) { i -> dr[i] - f * spans[i] * sign(drumVel[i]) } }
                weights = DoubleArray(TempoP.BLUR_SAMPLES) { 1.0 / TempoP.BLUR_SAMPLES }
            }
            fade = DoubleArray(3) { 0.35 * smoothD(1000.0, 3000.0, abs(drumVel[it]) * TempoP.PITCH) }
        }
        var L = lampLevel(now, visBeats, reduced)
        audio?.let { a -> val beats = synchronized(audioBeats) { ArrayList(audioBeats) }; L = max(L, lampLevel(a.heardFrame() / a.sr, beats, reduced)) }
        return Frame(samples, weights, fade, L, !reduced)
    }

    private fun click(rate: Double, now: Double) {
        if (now - lastClick < TempoP.CLICK_GAP) return
        lastClick = now
        val a = audio ?: return
        a.click(clickIdx++, TempoP.CLICK_PEAK * (0.75 + 0.25 * min(1.0, rate / 40)).toFloat())
        haptic()
    }

    private fun step(dt: Double, now: Double) {
        when (mode) {
            Mode.Tween -> {
                val t = tw ?: run { mode = Mode.Rest; return }
                val p = clampD((now - t[2]) / t[3], 0.0, 1.0); val px = x
                x = t[0] + (t[1] - t[0]) * easeJump(p); v = (x - px) / dt
                if (p >= 1) springTo(t[1], 0.0)
            }
            Mode.Inertia -> {
                val sub = max(1, ceil(dt / 0.004).toInt()); val h = dt / sub
                repeat(sub) { x += v * h; v *= exp(-TempoP.INERTIA_K * h) }
                if (x > TempoP.BPM_MAX + 0.5 || x < TempoP.BPM_MIN - 0.5) { audio?.thunk(); springTo(if (x > TempoP.BPM_MAX) TempoP.BPM_MAX else TempoP.BPM_MIN, v * 0.3) }
                else if (abs(v) < TempoP.INERTIA_HANDOFF) springTo(x)
            }
            Mode.Spring -> {
                val sub = max(1, ceil(dt / 0.002).toInt()); val h = dt / sub
                repeat(sub) { val a = (-TempoP.STIFFNESS * (x - target) - TempoP.DAMPING * v) / TempoP.MASS; v += a * h; x += v * h }
                if (abs(x - target) < 1e-4 && abs(v) < 1e-3) { x = target; v = 0.0; mode = Mode.Rest }
            }
            Mode.Demo -> {
                val d0 = demoT0 ?: return
                val t = now - d0; var acc = 0.0
                for (leg in TempoP.GUIDE) { if (t < acc + leg[2]) { x = leg[0] + (leg[1] - leg[0]) * easeGuide(max(0.0, t - acc) / leg[2]); return }; acc += leg[2] }
                x = TempoP.DRIFT_MID - TempoP.DRIFT_AMP * cos(2 * PI * (t - acc) / TempoP.DRIFT_PERIOD)
            }
            else -> {}
        }
    }

    fun dispose() { audio?.release(); audio = null }
}

// MARK: drum shader (AGSL, Android 13+); same math as the WebGL fragment shader

private const val DRUM_AGSL = """
uniform float2 iSize;
uniform float2 atlasSize;
uniform shader fillTex;
uniform shader edgeTex;
uniform float pos[27];
uniform float wts[9];
uniform float4 cfg;      // sample count, interp 0/1, lamp level, unused
uniform float3 fade3;

const float R = 127.32;
const float P = 80.0;
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float noise1(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
float gauss(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }

half4 main(float2 fc) {
  float2 q = fc / iSize * float2(328.0, 208.0);
  float lx = q.x - 12.0;
  float di = floor(lx / 104.0);
  float cx = lx - di * 104.0;
  if (lx < 0.0 || di > 2.0 || cx >= 96.0) return half4(10.0 / 255.0, 10.0 / 255.0, 11.0 / 255.0, 1.0);
  float y = q.y - 104.0;
  float phi = asin(clamp(y / R, -1.0, 1.0));
  float s = R * phi;
  float3 n = float3(0.0, sin(phi), cos(phi));
  float S = 0.22 + 0.95 * max(0.0, dot(n, normalize(float3(-0.18, -0.52, 0.84))));
  float aphi = abs(degrees(phi));
  S *= 1.0 - 0.5 * clamp((aphi - 45.0) / 12.0, 0.0, 1.0);
  float c = cos(phi);
  S *= 0.30 + 0.70 * c * c * c * c;
  float fade = di < 0.5 ? fade3.x : (di < 1.5 ? fade3.y : fade3.z);
  const float3 BASE = float3(43.0, 43.0, 48.0) / 255.0;
  const float3 INK = float3(232.0, 230.0, 225.0) / 255.0;
  const float3 AMB = float3(255.0, 181.0, 71.0) / 255.0;
  int N = int(cfg.x);
  bool interp = cfg.y > 0.5;
  float3 acc = float3(0.0);
  float wsum = 0.0;
  for (int t = 0; t < 33; t++) {
    int k = interp ? t / 4 : t;
    float f = interp ? float(t - k * 4) / 4.0 : 0.0;
    if (k >= N || (interp && k == N - 1 && f > 0.0)) break;
    float p0 = 0.0; float p1 = 0.0; float wgt = 0.0;
    for (int j = 0; j < 27; j++) {
      if (j == k * 3 + int(di)) p0 = pos[j];
      if (j == (k + 1) * 3 + int(di)) p1 = pos[j];
    }
    for (int j = 0; j < 9; j++) { if (j == k) wgt = wts[j]; }
    float p = interp ? mix(p0, p1, f) : p0;
    if (interp) wgt = 1.0;
    float w = s / P + p + 0.5;
    float d = mod(floor(w), 10.0);
    float v = (d + fract(w)) / 10.0;
    float2 uv = float2(cx / 96.0 * atlasSize.x, v * atlasSize.y);
    float fill = fillTex.eval(uv).a;
    float edge = edgeTex.eval(uv).a;
    if (di < 0.5 && d < 0.5) { fill = 0.0; edge = 0.0; }
    fill *= 1.0 - fade; edge *= 1.0 - fade;
    float sv = s + p * P;
    float brush = noise1(sv * 2.1 + floor(cx * 0.07) * 17.31) * 0.6 + noise1(sv * 5.3 + 3.7) * 0.4;
    float3 col = BASE * S * (1.0 + (brush - 0.5) * 2.0 * 0.04);
    col = mix(col, float3(0.0), 0.35 * edge * (1.0 - fill));
    col = mix(col, INK * S * 0.92, fill);
    acc += col * wgt; wsum += wgt;
  }
  float3 col = acc / max(wsum, 1e-5);
  float hl = 0.30 * gauss(degrees(phi), -6.0, 8.0) + 0.06 * gauss(degrees(phi), 38.0, 8.0);
  col = col * (1.0 - hl) + hl;
  float bev = 0.45 * (clamp(1.0 - cx / 2.0, 0.0, 1.0) + clamp(1.0 - (96.0 - cx) / 2.0, 0.0, 1.0));
  col *= 1.0 - bev;
  if (di > 1.5) col += AMB * 0.10 * cfg.z * clamp(1.0 - (96.0 - cx) / 24.0, 0.0, 1.0);
  return half4(half3(col), 1.0);
}
"""

/** Fill and etched-edge digit atlases, white on clear, 10 faces stacked at the face pitch. */
class DigitAtlas(context: Context, val scale: Float) {
    val fill: Bitmap; val edge: Bitmap
    init {
        val w = (TempoP.DRUM_W * scale).roundToInt(); val h = (TempoP.PITCH * 10 * scale).roundToInt()
        fill = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); edge = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val base = ResourcesCompat.getFont(context, R.font.inter) ?: Typeface.DEFAULT
        val tf = if (Build.VERSION.SDK_INT >= 28) Typeface.create(base, 500, false) else base
        fun paint(stroke: Boolean) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = tf; textSize = 80f * scale; color = android.graphics.Color.WHITE; textAlign = Paint.Align.CENTER
            fontFeatureSettings = "'tnum'"
            if (stroke) { style = Paint.Style.STROKE; strokeWidth = 1f * scale }
        }
        val pf = paint(false); val pe = paint(true)
        val bounds = android.graphics.Rect(); pf.getTextBounds("0", 0, 1, bounds)
        val glyphH = bounds.height().toFloat()
        val cf = android.graphics.Canvas(fill); val ce = android.graphics.Canvas(edge)
        for (d in 0..9) {
            val baseline = (d * TempoP.PITCH.toFloat() + TempoP.PITCH.toFloat() / 2) * scale + glyphH / 2
            cf.drawText("$d", w / 2f, baseline, pf); ce.drawText("$d", w / 2f, baseline, pe)
        }
    }
    fun recycle() { fill.recycle(); edge.recycle() }
}

private class DrumShader(atlas: DigitAtlas) {
    val shader = RuntimeShader(DRUM_AGSL)
    init {
        shader.setInputShader("fillTex", BitmapShader(atlas.fill, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { filterMode = BitmapShader.FILTER_MODE_LINEAR })
        shader.setInputShader("edgeTex", BitmapShader(atlas.edge, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { filterMode = BitmapShader.FILTER_MODE_LINEAR })
        shader.setFloatUniform("atlasSize", atlas.fill.width.toFloat(), atlas.fill.height.toFloat())
    }
    val paint = Paint().apply { shader = this@DrumShader.shader }
    fun update(w: Float, h: Float, f: TempoModel.Frame) {
        val pos = FloatArray(27); val wts = FloatArray(9)
        f.samples.forEachIndexed { k, s -> pos[k * 3] = s[0].toFloat(); pos[k * 3 + 1] = s[1].toFloat(); pos[k * 3 + 2] = s[2].toFloat(); wts[k] = f.weights[k].toFloat() }
        shader.setFloatUniform("iSize", w, h)
        shader.setFloatUniform("pos", pos); shader.setFloatUniform("wts", wts)
        shader.setFloatUniform("cfg", f.samples.size.toFloat(), if (f.samples.size == TempoP.BLUR_SAMPLES) 1f else 0f, f.lamp.toFloat(), 0f)
        shader.setFloatUniform("fade3", f.fade[0].toFloat(), f.fade[1].toFloat(), f.fade[2].toFloat())
    }
}

/** Below Android 13: horizontal strips, same per-pixel light and cos⁴ falloff per row, up to 5 blur taps. */
private fun DrawScope.drawDrumStrips(atlas: DigitAtlas, f: TempoModel.Frame, u: Float) {
    val px = size.width / TempoP.WIN_W
    drawRect(TempoP.win)
    val rowH = 2f                                      // device px per strip
    val taps = if (f.samples.size == TempoP.BLUR_SAMPLES) (0 until TempoP.BLUR_SAMPLES step 2).toList() else f.samples.indices.toList()
    val inkPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    drawIntoCanvas { cv ->
        val nc = cv.nativeCanvas
        for (d in 0 until 3) {
            val x0 = (12f + d * 104f) * px
            var yDev = 0f
            while (yDev < size.height) {
                val y = yDev / px - TempoP.WIN_H / 2 + rowH / px / 2
                val phi = asin(clampD(y / TempoP.RADIUS, -1.0, 1.0))
                val s = TempoP.RADIUS * phi
                val nl = (-0.52 * sin(phi) + 0.84 * cos(phi)) / sqrt(0.18 * 0.18 + 0.52 * 0.52 + 0.84 * 0.84)
                var S = 0.22 + 0.95 * max(0.0, nl)
                S *= 1 - 0.5 * clampD((abs(Math.toDegrees(phi)) - 45) / 12, 0.0, 1.0)
                val c = cos(phi); S *= 0.30 + 0.70 * c * c * c * c
                val deg = Math.toDegrees(phi)
                val hl = 0.30 * exp(-0.5 * ((deg + 6) / 8).pow(2)) + 0.06 * exp(-0.5 * ((deg - 38) / 8).pow(2))
                fun lit(v: Double) = ((v * S) * (1 - hl) + hl).toFloat().coerceIn(0f, 1f)
                drawRect(Color(lit(43 / 255.0), lit(43 / 255.0), lit(48 / 255.0)), Offset(x0, yDev), Size(TempoP.DRUM_W * px, rowH))
                val inkC = Color(lit(232 / 255.0 * 0.92), lit(230 / 255.0 * 0.92), lit(225 / 255.0 * 0.92))
                inkPaint.colorFilter = android.graphics.PorterDuffColorFilter(inkC.toArgbInt(), android.graphics.PorterDuff.Mode.SRC_IN)
                val wSum = taps.sumOf { f.weights.getOrElse(it) { 1.0 } }
                for (k in taps) {
                    val p = f.samples[k][d]
                    val w = s / TempoP.PITCH + p + 0.5
                    val dg = modD(floor(w), 10.0)
                    if (d == 0 && dg < 0.5) continue
                    val srcY = ((dg + (w - floor(w))) / 10.0 * atlas.fill.height).toFloat()
                    inkPaint.alpha = ((f.weights.getOrElse(k) { 1.0 } / wSum) * (1 - f.fade[d]) * 255).roundToInt().coerceIn(0, 255)
                    nc.drawBitmap(atlas.fill, android.graphics.Rect(0, srcY.toInt(), atlas.fill.width, (srcY + 1).toInt().coerceAtMost(atlas.fill.height)),
                        android.graphics.RectF(x0, yDev, x0 + TempoP.DRUM_W * px, yDev + rowH), inkPaint)
                }
                yDev += rowH
            }
        }
    }
}
private fun Color.toArgbInt(): Int = android.graphics.Color.argb((alpha * 255).roundToInt(), (red * 255).roundToInt(), (green * 255).roundToInt(), (blue * 255).roundToInt())

// MARK: composable

@Composable
fun Tempo(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val view = LocalView.current
    val reduced = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val model = remember { TempoModel { view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } }
    var hasPointer by remember { mutableStateOf(hasMouse(context)) }
    var frame by remember { mutableStateOf<TempoModel.Frame?>(null) }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    val inter = remember { FontFamily(Font(R.font.inter, FontWeight.Medium), Font(R.font.inter, FontWeight.SemiBold), Font(R.font.inter, FontWeight.Normal)) }

    LaunchedEffect(Unit) {
        model.boot(System.nanoTime() / 1e9, reduced)
        while (true) withFrameNanos { frame = model.frame(it / 1e9, hasPointer) }
    }
    LaunchedEffect(Unit) { while (true) { kotlinx.coroutines.delay(25); model.schedule() } }
    DisposableEffect(Unit) { onDispose { model.dispose() } }

    BoxWithConstraints(modifier.fillMaxSize().background(TempoP.page)) {
        val density = LocalDensity.current
        val u = min(maxWidth.value * 0.92f, 720f) / TempoP.BODY_W
        val dpx = density.density
        val atlas = remember(u, dpx) { DigitAtlas(context, u * dpx) }
        DisposableEffect(atlas) { onDispose { atlas.recycle() } }
        val drum = remember(atlas) { if (Build.VERSION.SDK_INT >= 33) DrumShader(atlas) else null }
        val f = frame
        val L = f?.lamp ?: TempoP.LAMP_FLOOR

        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center) {
            Box(Modifier.size((TempoP.BODY_W * u).dp, (TempoP.BODY_H * u).dp)) {
                // contact shadow
                Box(Modifier.offset((TempoP.BODY_W * u * 0.11f).dp, (TempoP.BODY_H * u - 5 * u).dp).size((TempoP.BODY_W * u * 0.78f).dp, (22 * u).dp)
                    .blur(14.dp).background(Brush.radialGradient(listOf(Color.Black.copy(alpha = 0.75f), Color.Transparent)), RoundedCornerShape(50)))
                val shape = RoundedCornerShape((TempoP.BODY_R * u).dp)
                Box(
                    Modifier.fillMaxSize().clip(shape)
                        .drawBehind {
                            // matte body: base, oblique light, narrow band, vignette
                            drawRect(TempoP.body)
                            drawRect(Brush.linearGradient(0f to Color.White.copy(alpha = 0.055f), 0.42f to Color.Transparent, start = Offset.Zero, end = Offset(size.width, size.height)))
                            drawRect(Brush.linearGradient(0.2f to Color.Transparent, 0.34f to Color.White.copy(alpha = 0.035f), 0.48f to Color.Transparent,
                                start = Offset(0f, size.height * 0.3f), end = Offset(size.width, size.height * 0.7f)))
                            drawRect(Brush.radialGradient(0f to Color.Black.copy(alpha = 0.25f), 0.6f to Color.Transparent, center = Offset(size.width, size.height), radius = max(size.width, size.height) * 1.2f))
                            drawGrain()
                            // lamp spill and glow, under the text
                            val c = Offset(TempoP.LAMP_X * u * dpx, TempoP.LAMP_Y * u * dpx)
                            if (f?.spill != false) drawCircle(Brush.radialGradient(listOf(TempoP.amber.copy(alpha = 0.05f * L.toFloat()), Color.Transparent), c, 140 * u * dpx), 140 * u * dpx, c)
                            drawCircle(Brush.radialGradient(0f to TempoP.amber.copy(alpha = 0.22f * L.toFloat()), 0.6f to TempoP.amber.copy(alpha = 0.08f * L.toFloat()), 1f to Color.Transparent, center = c, radius = 46 * u * dpx), 46 * u * dpx, c)
                        }
                        .border(1.dp, Brush.linearGradient(0f to Color.White.copy(alpha = 0.14f), 0.4f to Color.White.copy(alpha = 0.03f), 1f to Color.White.copy(alpha = 0.02f)), shape)
                        .pointerInput(Unit) {
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                val start = down.position
                                model.press(System.nanoTime() / 1e9)
                                while (true) {
                                    val e = awaitPointerEvent()
                                    val ch = e.changes.firstOrNull { it.id == down.id } ?: break
                                    val d = ch.position - start
                                    model.move((d.y / dpx / u).toDouble(), (hypot(d.x, d.y) / dpx).toDouble(), System.nanoTime() / 1e9)
                                    ch.consume()
                                    if (!ch.pressed) break
                                }
                                model.release(System.nanoTime() / 1e9)
                            }
                        }
                        .pointerInput(Unit) {
                            awaitPointerEventScope {
                                while (true) {
                                    val e = awaitPointerEvent()
                                    val ch = e.changes.firstOrNull() ?: continue
                                    if (ch.type == PointerType.Mouse && !hasPointer) { hasPointer = true; model.endDemo() }
                                    if (e.type == PointerEventType.Scroll) {
                                        model.wheel((ch.scrollDelta.y * 16).toDouble(), e.keyboardModifiers.isShiftPressed, System.nanoTime() / 1e9)
                                        ch.consume()
                                    }
                                }
                            }
                        }
                ) {
                    // drum window
                    Box(
                        Modifier.offset((TempoP.WIN_X * u).dp, (TempoP.WIN_Y * u).dp).size((TempoP.WIN_W * u).dp, (TempoP.WIN_H * u).dp)
                            .clip(RoundedCornerShape((TempoP.WIN_R * u).dp))
                            .then(if (focused) Modifier.border(2.dp, TempoP.ink.copy(alpha = 0.6f), RoundedCornerShape((TempoP.WIN_R * u + 4).dp)) else Modifier)
                            .focusRequester(focus).onFocusChanged { focused = it.isFocused }.focusable()
                            .onKeyEvent { k ->
                                if (k.type != KeyEventType.KeyDown) return@onKeyEvent false
                                val big = if (k.isShiftPressed) 10 else 1; val now = System.nanoTime() / 1e9
                                when (k.key) {
                                    Key.DirectionUp, Key.DirectionRight -> model.jump(big, now)
                                    Key.DirectionDown, Key.DirectionLeft -> model.jump(-big, now)
                                    Key.PageUp -> model.jump(10, now); Key.PageDown -> model.jump(-10, now)
                                    Key.MoveHome -> model.jumpTo(TempoP.BPM_MIN, now); Key.MoveEnd -> model.jumpTo(TempoP.BPM_MAX, now)
                                    Key.Spacebar, Key.Enter -> model.toggle()
                                    else -> return@onKeyEvent false
                                }
                                true
                            }
                            .semantics {
                                contentDescription = "Tempo in beats per minute"
                                progressBarRangeInfo = ProgressBarRangeInfo(model.bpm.toFloat(), 40f..240f, steps = 199)
                                stateDescription = "${model.bpm} BPM"
                                setProgress { v -> model.setValue(v.toDouble(), System.nanoTime() / 1e9); true }
                                onClick(label = if (model.running) "Stop metronome" else "Start metronome") { model.toggle(); true }
                            }
                    ) {
                        Canvas(Modifier.fillMaxSize()) {
                            if (f == null) { drawRect(TempoP.win); return@Canvas }
                            if (drum != null) { drum.update(size.width, size.height, f); drawIntoCanvas { it.nativeCanvas.drawRect(0f, 0f, size.width, size.height, drum.paint) } }
                            else drawDrumStrips(atlas, f, u)
                            // window occlusion and 1 dp rims
                            drawRect(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.55f), 1f to Color.Transparent, endY = 28 * u * dpx), size = Size(size.width, 28 * u * dpx))
                            drawRect(Brush.verticalGradient(0f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.35f), startY = size.height - 20 * u * dpx, endY = size.height),
                                topLeft = Offset(0f, size.height - 20 * u * dpx), size = Size(size.width, 20 * u * dpx))
                            drawRect(Color.Black.copy(alpha = 0.8f), size = Size(size.width, dpx))
                            drawRect(Color.White.copy(alpha = 0.06f), topLeft = Offset(0f, size.height - dpx), size = Size(size.width, dpx))
                        }
                    }
                    // lamp: ring, bead, highlight
                    Box(Modifier.offset(((TempoP.LAMP_X - 15) * u).dp, ((TempoP.LAMP_Y - 15) * u).dp).size((30 * u).dp)
                        .background(Brush.radialGradient(listOf(Color(0xFF3A3A3E), Color(0xFF1A1A1D))), CircleShape)
                        .border(1.dp, Brush.linearGradient(listOf(Color.White.copy(alpha = 0.12f), Color.Transparent)), CircleShape), contentAlignment = Alignment.Center) {
                        Box(Modifier.size((18 * u).dp).background(lerpColor(TempoP.lampOff, TempoP.amber, L.toFloat()), CircleShape)) {
                            Box(Modifier.offset((4 * u).dp, (3.5f * u).dp).size((4 * u).dp).background(Color.White.copy(alpha = 0.25f), CircleShape))
                        }
                    }
                    // labels
                    val labelAlpha = if (model.settled) 1f else 0f
                    val label = TextStyle(fontFamily = inter, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.12.em, color = TempoP.muted)
                    Text("LUMEN", style = label, modifier = Modifier.offset((TempoP.EDGE * u).dp, (TempoP.EDGE * u - 2).dp).alpha(labelAlpha))
                    Text("BPM", style = label, modifier = Modifier.align(Alignment.TopCenter).offset(y = (TempoP.UNIT_Y * u - 8).dp).alpha(labelAlpha))
                    Text("Tempo", style = TextStyle(fontFamily = inter, fontSize = min(32f, max(22f, 32 * u)).sp, fontWeight = FontWeight.Medium, letterSpacing = (-0.03).em, color = TempoP.ink),
                        modifier = Modifier.align(Alignment.BottomStart).padding(start = (TempoP.EDGE * u).dp, bottom = (TempoP.EDGE * u - 6).dp).alpha(labelAlpha))
                    Text("Nº 014", style = TextStyle(fontFamily = inter, fontSize = 13.sp, color = TempoP.muted, fontFeatureSettings = "tnum"),
                        modifier = Modifier.align(Alignment.BottomEnd).padding(end = (TempoP.EDGE * u).dp, bottom = (TempoP.EDGE * u - 3).dp).alpha(labelAlpha))
                }
            }
            Spacer(Modifier.height(24.dp))
            Text(if (hasPointer) "Press to start · drag, scroll or use ↑ ↓" else "Press to start",
                style = TextStyle(fontFamily = inter, fontSize = 13.sp, color = TempoP.muted), modifier = Modifier.alpha(if (model.settled) 1f else 0f))
        }
        Text(
            if (model.soundOn) "Sound On" else "Sound Off",
            style = TextStyle(fontFamily = inter, fontSize = 13.sp, color = TempoP.muted),
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 20.dp, end = 24.dp)
                .semantics { stateDescription = if (model.soundOn) "On" else "Off"; onClick { model.toggleSound(); true } }
                .pointerInput(Unit) { awaitEachGesture { awaitFirstDown(); model.toggleSound() } }
        )
    }
}

private fun lerpColor(a: Color, b: Color, t: Float) = Color(a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t, 1f)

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
