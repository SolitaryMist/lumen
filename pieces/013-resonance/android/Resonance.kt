// Lumen 013 · Resonance — Jetpack Compose
// Sand settles into the shape of a sound.
//
// Source only: not compiled, not run on a device.
//
// 20,000 CPU particles on Dispatchers.Default, drawn with Canvas. Field, ± signs,
// RMS-normalized mix and 1.2 s ease-out switch match resonance.js. AudioTrack sine
// (gain 0.08, 40 ms ramps). Positions are in plate coords x,y ∈ [−1, 1]; velocities
// in coordinate units per second; times in seconds unless noted.

package lumen.resonance

import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.PointMode
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.inset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext

// ---------- parameters (synced with resonance.js) ----------

private object RP {
    val bg = Color(0xFF0B0B0C)
    val plateHi = Color(0xFF262629)
    val plateMid = Color(0xFF17171A)
    val plateLo = Color(0xFF121215)
    val sand = Color(0xE8E8E6E1)
    const val sandA = 0.85f
    const val shadowA = 0.35f
    val label = Color(0xFF8A8780)
    const val labelSp = 13
    const val labelTracking = 0.08
    const val labelGapDp = 14
    const val radiusDp = 6
    const val sideMaxDp = 560
    const val sideVh = 0.72f
    const val sideVw = 0.86f

    const val count = 20_000
    const val sizeMin = 2.0f
    const val sizeMax = 3.2f
    const val shadowPx = 1.2f
    const val force = 0.35f
    const val walk = 0.9f
    const val walkFloor = 0.10f
    const val uBand = 0.085f
    const val hopperFrac = 0.05f
    const val hopperForce = 0.18f
    const val hopperWalk = 0.28f
    const val blendWalk = 0.4f
    const val glow = 0.10f
    const val glowPx = 6
    const val plateWidth = 2f
    const val dt = 1f / 120f
    const val frameDt = 1f / 60f
    const val substeps = 2

    val modes = arrayOf(
        floatArrayOf(1f, 2f), floatArrayOf(1f, 3f), floatArrayOf(2f, 3f), floatArrayOf(1f, 4f),
        floatArrayOf(3f, 4f), floatArrayOf(2f, 5f), floatArrayOf(3f, 5f), floatArrayOf(1f, 5f)
    )
    val signs = floatArrayOf(-1f, 1f, -1f, 1f, -1f, 1f, -1f, 1f)
    const val startMode = 2
    const val freqRef = 220f
    const val freqDen = 2.236067977f

    const val springK = 120f
    const val springD = 20f
    const val idleSnap = 0.12
    const val idleAuto = 3.0
    const val hold = 2.8
    const val blend = 1.2
    const val enter = 1.2
    const val knockDur = 0.3
    const val knockPeak = 2.2f
    const val knockLift = 0.5f
    const val soundGain = 0.08f
    const val soundRamp = 0.04
    const val fadeDur = 0.3
    const val prerun = 4.0
    const val recSeed = 13
}

private fun switchWeight(s: Float): Float {
    val t = s.coerceIn(0f, 1f)
    return 1f - (1f - t) * (1f - t)
}
private fun smooth01(x: Float): Float {
    val t = x.coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
}
private fun freqOf(n: Float, m: Float) = RP.freqRef * sqrt(n * n + m * m) / RP.freqDen
private fun field(x: Float, y: Float, n: Float, m: Float, s: Float): Float {
    val pi = PI.toFloat()
    return cos(n * pi * x) * cos(m * pi * y) + s * cos(m * pi * x) * cos(n * pi * y)
}
private fun gradX(x: Float, y: Float, n: Float, m: Float, s: Float): Float {
    val pi = PI.toFloat()
    return -n * pi * sin(n * pi * x) * cos(m * pi * y) - s * m * pi * sin(m * pi * x) * cos(n * pi * y)
}
private fun gradY(x: Float, y: Float, n: Float, m: Float, s: Float): Float {
    val pi = PI.toFloat()
    return -m * pi * cos(n * pi * x) * sin(m * pi * y) - s * n * pi * cos(m * pi * x) * sin(n * pi * y)
}
private fun meanPair(n0: Float, m0: Float, s0: Float, n1: Float, m1: Float, s1: Float): Float {
    fun I(a: Float, b: Float) = if (a == b) if (a == 0f) 2f else 1f else 0f
    return 0.25f * (
        I(n0, n1) * I(m0, m1) +
            s1 * I(n0, m1) * I(m0, n1) +
            s0 * I(m0, n1) * I(n0, m1) +
            s0 * s1 * I(m0, m1) * I(n0, n1)
        )
}
private fun mixRms(n0: Float, m0: Float, s0: Float, n1: Float, m1: Float, s1: Float, t: Float): Float {
    val a2 = meanPair(n0, m0, s0, n0, m0, s0)
    val b2 = meanPair(n1, m1, s1, n1, m1, s1)
    val ab = meanPair(n0, m0, s0, n1, m1, s1)
    val u = 1f - t
    val mix2 = max(0f, u * u * a2 + t * t * b2 + 2f * t * u * ab)
    val rmsMix = sqrt(mix2)
    val rmsA = sqrt(max(a2, 1e-8f))
    return rmsA / max(rmsMix, 0.35f * rmsA)
}
private fun pcg(v0: Int): Int {
    var v = v0 * 747796405 + 2891336453
    val s = (v ushr 28) + 4
    v = ((v ushr s) xor v) * 277803737
    return (v ushr 22) xor v
}

// ---------- sine (AudioTrack) ----------

internal class ResonanceTone {
    private val sr = 22_050
    private var track: AudioTrack? = null
    @Volatile var freq = 354.7
    @Volatile private var gain = 0.0
    @Volatile private var target = 0.0
    private var phase = 0.0
    private var thread: Thread? = null
    @Volatile private var running = false

    fun set(on: Boolean, hz: Double) {
        freq = hz
        target = if (on) RP.soundGain.toDouble() else 0.0
        if (on) start()
    }

    @Synchronized
    fun start() {
        if (running) return
        val min = AudioTrack.getMinBufferSize(
            sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        val t = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sr)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(max(min, 2048))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        track = t
        running = true
        t.play()
        thread = Thread {
            val buf = ShortArray(512)
            val rampN = RP.soundRamp * sr
            while (running) {
                for (i in buf.indices) {
                    if (abs(gain - target) > 1e-6) {
                        val step = (target - gain) / max(rampN, 1.0)
                        gain += step
                        if ((target - gain) * step < 0) gain = target
                    }
                    val sample = (sin(phase * 2 * PI) * gain * 32767.0).toInt().coerceIn(-32767, 32767)
                    phase += freq / sr
                    if (phase >= 1) phase -= 1
                    buf[i] = sample.toShort()
                }
                t.write(buf, 0, buf.size)
            }
        }.also { it.start() }
    }

    @Synchronized
    fun stop() {
        running = false
        thread?.join(200)
        thread = null
        track?.stop()
        track?.release()
        track = null
        gain = 0.0
        target = 0.0
    }
}

// ---------- simulation ----------

internal class ResonanceSim(seed0: Int) {
    val count = RP.count
    val x = FloatArray(count)
    val y = FloatArray(count)
    val shade = FloatArray(count)
    val hopper = FloatArray(count)
    var seed = seed0
    var stepCount = 0
    var simT = 0.0
    var index = RP.startMode.toFloat()
    var indexV = 0f
    var modeA = RP.startMode
    var modeB = RP.startMode
    var blend = 0f
    var pointerU = 0.5f
    var hasPointer = false
    var snapping = false
    var snapTarget = RP.startMode.toFloat()
    var lastMoveT = -1e9
    var lastInputT = -1e9
    var knockT = -1e9
    var entered = false
    var enterT = 0.0
    var autoPhase = 0.0
    var autoBlending = false
    var autoDir = 1
    var hz = freqOf(2f, 3f)
    var soundOn = false
    val tone = ResonanceTone()

    init { scatter() }

    private fun scatter() {
        var a = seed
        fun next(): Float {
            a += 0x6D2B79F5
            var t = (a xor (a ushr 15)) * (1 or a)
            t = (t + ((t xor (t ushr 7)) * (61 or t))) xor t
            return ((t xor (t ushr 14)).toLong() and 0xffffffffL).toFloat() / 4294967296f
        }
        for (i in 0 until count) {
            x[i] = next() * 2f - 1f
            y[i] = next() * 2f - 1f
            shade[i] = next()
            hopper[i] = next()
        }
    }

    fun reset(reduced: Boolean) {
        stepCount = 0; simT = 0.0
        index = RP.startMode.toFloat(); indexV = 0f
        modeA = RP.startMode; modeB = RP.startMode; blend = 0f
        knockT = -1e9; hasPointer = false; snapping = false
        entered = reduced; enterT = 0.0; autoPhase = 0.0; autoBlending = false
        scatter()
        val seconds = if (reduced) RP.prerun else 0.0
        val n = (seconds / RP.dt).roundToInt()
        repeat(n) { substep() }
        hz = freqOf(2f, 3f)
    }

    private fun knockAmp(t: Double): Float {
        val u = ((t - knockT) / RP.knockDur).toFloat()
        if (u < 0f || u >= 1f) return 1f
        return 1f + (RP.knockPeak - 1f) * 4f * u * (1f - u)
    }

    private fun setMixFromIndex(i: Float) {
        val n = (RP.modes.size - 1).toFloat()
        val c = i.coerceIn(0f, n)
        val i0 = floor(c).toInt()
        modeA = i0
        modeB = min(RP.modes.size - 1, i0 + 1)
        blend = c - i0
    }

    private fun substep() {
        val a = RP.modes[modeA]; val b = RP.modes[modeB]
        val s0 = RP.signs[modeA]; val s1 = RP.signs[modeB]
        val w = blend
        val flow = modeA != modeB && w > 0f && w < 1f
        val scale = mixRms(a[0], a[1], s0, b[0], b[1], s1, w)
        val walkK = if (flow) RP.blendWalk else 1f
        val kn = knockAmp(simT)
        for (i in 0 until count) {
            val px = x[i]; val py = y[i]
            val u0 = field(px, py, a[0], a[1], s0)
            val u1 = field(px, py, b[0], b[1], s1)
            val gx0 = gradX(px, py, a[0], a[1], s0)
            val gy0 = gradY(px, py, a[0], a[1], s0)
            val gx1 = gradX(px, py, b[0], b[1], s1)
            val gy1 = gradY(px, py, b[0], b[1], s1)
            val u = (u0 * (1 - w) + u1 * w) * scale
            val gx = (gx0 * (1 - w) + gx1 * w) * scale
            val gy = (gy0 * (1 - w) + gy1 * w) * scale
            val hop = if (hopper[i] >= 1f - RP.hopperFrac) 1f else 0f
            val pullK = if (hop > 0f) RP.hopperForce else 1f
            val au = abs(u) / RP.uBand
            val pull = if (au <= 0f) 0f else if (au >= 1f) 1f else au * au * (3f - 2f * au)
            var vx = -RP.force * 2f * u * gx * pull * pullK
            var vy = -RP.force * 2f * u * gy * pull * pullK
            var rng = pcg((i + 1) xor pcg(seed xor pcg(stepCount + 1)))
            val ang = (rng.toLong() and 0xffffffffL).toDouble() / 4294967295.0 * 2.0 * PI
            var amp = (RP.walk * abs(u) + RP.walkFloor) * walkK * kn * RP.plateWidth
            amp += hop * RP.hopperWalk * walkK * RP.plateWidth
            amp += max(kn - 1f, 0f) * RP.knockLift * RP.plateWidth
            vx += (amp * cos(ang)).toFloat()
            vy += (amp * sin(ang)).toFloat()
            var nx = px + vx * RP.dt
            var ny = py + vy * RP.dt
            if (abs(nx) > 1f || abs(ny) > 1f) {
                rng = pcg(rng + 17)
                val ry = pcg(rng)
                nx = (rng.toLong() and 0xffffffffL).toFloat() / 4294967295f * 2f - 1f
                ny = (ry.toLong() and 0xffffffffL).toFloat() / 4294967295f * 2f - 1f
            }
            x[i] = nx; y[i] = ny
        }
        stepCount++
        simT += RP.dt.toDouble()
    }

    fun advance(dt: Double, reduced: Boolean) {
        if (!reduced) {
            advanceControl(dt)
            repeat(RP.substeps) { substep() }
        }
        val a = RP.modes[modeA]; val b = RP.modes[modeB]
        hz = freqOf(a[0], a[1]) * (1 - blend) + freqOf(b[0], b[1]) * blend
        tone.set(soundOn, hz.toDouble())
    }

    private fun advanceControl(dt: Double) {
        if (hasPointer || snapping) {
            val raw = pointerU * (RP.modes.size - 1)
            if (hasPointer && simT - lastMoveT >= RP.idleSnap) {
                snapping = true
                snapTarget = raw.roundToInt().toFloat()
                hasPointer = false
            }
            val target = if (hasPointer) raw else snapTarget
            val acc = -RP.springK * (index - target) - RP.springD * indexV
            indexV += acc * dt.toFloat()
            index += indexV * dt.toFloat()
            if (!hasPointer && abs(index - snapTarget) < 0.001f && abs(indexV) < 0.001f) {
                index = snapTarget; indexV = 0f; snapping = false
            }
            setMixFromIndex(index)
            return
        }
        if (simT - lastInputT < RP.idleAuto && lastInputT > 0) {
            setMixFromIndex(index)
            return
        }
        if (!entered) {
            enterT += dt
            modeA = RP.startMode; modeB = modeA; blend = 0f
            index = RP.startMode.toFloat()
            if (enterT >= RP.enter) { entered = true; autoPhase = 0.0; autoBlending = false }
            return
        }
        autoPhase += dt
        if (!autoBlending) {
            if (autoPhase >= RP.hold) {
                autoBlending = true
                autoPhase = 0.0
                val cur = index.roundToInt()
                var next = cur + autoDir
                if (next < 0 || next > RP.modes.size - 1) {
                    autoDir *= -1
                    next = cur + autoDir
                }
                snapTarget = next.toFloat()
                index = cur.toFloat()
            } else {
                setMixFromIndex(index.roundToInt().toFloat())
            }
        }
        if (autoBlending) {
            val t = switchWeight(min(1.0, autoPhase / RP.blend).toFloat())
            val cur = index.roundToInt().toFloat()
            index = cur + (snapTarget - cur) * t
            setMixFromIndex(index)
            if (t >= 1f) {
                index = snapTarget
                autoBlending = false
                autoPhase = 0.0
                setMixFromIndex(index)
            }
        }
    }

    fun move(u: Float, press: Boolean) {
        pointerU = u.coerceIn(0f, 1f)
        lastMoveT = simT
        lastInputT = simT
        hasPointer = true
        snapping = false
        if (press) knockT = simT
    }

    fun release() { lastMoveT = simT - RP.idleSnap }

    fun toggleSound() {
        soundOn = !soundOn
        tone.set(soundOn, hz.toDouble())
    }

    fun destroy() { tone.stop() }
}

// ---------- UI ----------

@Composable
fun Resonance(modifier: Modifier = Modifier, seed: Int = RP.recSeed) {
    val context = LocalContext.current
    val reduced = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val sim = remember(seed) { ResonanceSim(seed) }
    var hzText by remember { mutableStateOf("355 Hz") }
    var soundOn by remember { mutableStateOf(false) }
    val density = LocalDensity.current

    DisposableEffect(sim) { onDispose { sim.destroy() } }

    LaunchedEffect(sim, reduced) {
        withContext(Dispatchers.Default) { synchronized(sim) { sim.reset(reduced) } }
        if (reduced) {
            hzText = "${freqOf(2f, 3f).roundToInt()} Hz"
            return@LaunchedEffect
        }
        while (isActive) {
            withFrameNanos { }
            withContext(Dispatchers.Default) {
                synchronized(sim) { sim.advance(RP.frameDt.toDouble(), false) }
            }
            hzText = "${sim.hz.roundToInt()} Hz"
            soundOn = sim.soundOn
        }
    }

    val mono = FontFamily(Font(resId = R.font.jetbrains_mono_regular))
    BoxWithConstraints(modifier.fillMaxSize().background(RP.bg).semantics { contentDescription = "Resonance" }) {
        val side = minOf(
            with(density) { RP.sideMaxDp.dp.toPx() },
            maxHeight * RP.sideVh,
            maxWidth * RP.sideVw
        )
        val sideDp = with(density) { side.toDp() }
        val gap = RP.labelGapDp.dp
        Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.size(width = sideDp, height = RP.labelSp.sp * 1.2f)) {
                Text(
                    "LUMEN",
                    color = RP.label,
                    style = TextStyle(
                        fontFamily = mono,
                        fontSize = RP.labelSp.sp,
                        letterSpacing = RP.labelTracking.em
                    )
                )
                Spacer(Modifier.weight(1f))
            }
            Box(
                Modifier
                    .size(sideDp)
                    .clip(RoundedCornerShape(RP.radiusDp.dp))
                    .background(
                        Brush.linearGradient(
                            listOf(RP.plateHi, RP.plateMid, RP.plateLo),
                            start = Offset.Zero,
                            end = Offset.Infinite
                        )
                    )
                    .pointerInput(sim, reduced) {
                        if (reduced) return@pointerInput
                        detectTapGestures(
                            onPress = { off ->
                                synchronized(sim) { sim.move(off.x / size.width, true) }
                                try {
                                    awaitRelease()
                                } finally {
                                    synchronized(sim) { sim.release() }
                                }
                            }
                        )
                    }
                    .pointerInput(sim, reduced) {
                        if (reduced) return@pointerInput
                        detectDragGestures(
                            onDragStart = { off -> synchronized(sim) { sim.move(off.x / size.width, false) } },
                            onDragEnd = { synchronized(sim) { sim.release() } },
                            onDragCancel = { synchronized(sim) { sim.release() } },
                            onDrag = { change, _ ->
                                synchronized(sim) { sim.move(change.position.x / size.width, false) }
                            }
                        )
                    }
            ) {
                Canvas(Modifier.fillMaxSize()) {
                    synchronized(sim) { drawPlate(sim) }
                }
            }
            Box(Modifier.size(width = sideDp, height = RP.labelSp.sp * 1.6f + gap)) {
                Text(
                    "Resonance",
                    color = RP.label,
                    style = TextStyle(fontFamily = mono, fontSize = RP.labelSp.sp, letterSpacing = RP.labelTracking.em),
                    modifier = Modifier.align(Alignment.TopStart).offset(y = gap)
                )
                Text(
                    hzText,
                    color = RP.label,
                    style = TextStyle(fontFamily = mono, fontSize = RP.labelSp.sp, letterSpacing = RP.labelTracking.em),
                    modifier = Modifier.align(Alignment.TopEnd).offset(y = gap)
                )
                TextButton(
                    onClick = { synchronized(sim) { sim.toggleSound(); soundOn = sim.soundOn } },
                    modifier = Modifier.align(Alignment.TopEnd)
                ) {
                    Text(
                        if (soundOn) "Sound on" else "Sound off",
                        color = RP.label,
                        style = TextStyle(fontFamily = mono, fontSize = RP.labelSp.sp, letterSpacing = RP.labelTracking.em)
                    )
                }
            }
        }
    }
}

private fun DrawScope.drawPlate(sim: ResonanceSim) {
    val w = size.width
    val h = size.height
    val cx = w * 0.5f
    val cy = h * 0.5f
    val scale = w * 0.5f
    // Raking plate, then ~6 px density glow, then contact shadow, then sharp grains.
    drawRect(
        brush = Brush.linearGradient(
            listOf(RP.plateHi, RP.plateMid, RP.plateLo),
            start = Offset.Zero,
            end = Offset(w, h)
        )
    )
    val gw = max(1, (w / RP.glowPx).roundToInt())
    val gh = max(1, (h / RP.glowPx).roundToInt())
    val dens = IntArray(gw * gh)
    for (i in 0 until sim.count) {
        val ix = ((sim.x[i] + 1f) * 0.5f * gw).toInt().coerceIn(0, gw - 1)
        val iy = ((1f - sim.y[i]) * 0.5f * gh).toInt().coerceIn(0, gh - 1)
        dens[iy * gw + ix]++
    }
    val cap = 24f
    val bmp = Bitmap.createBitmap(gw, gh, Bitmap.Config.ARGB_8888)
    val sand = 0xE8E6E1
    for (i in dens.indices) {
        val a = (RP.glow * (dens[i] / cap).coerceIn(0f, 1f) * 255f).toInt().coerceIn(0, 255)
        bmp.setPixel(i % gw, i / gw, (a shl 24) or sand)
    }
    drawImage(
        bmp.asImageBitmap(),
        dstSize = IntSize(w.roundToInt(), h.roundToInt()),
        filterQuality = FilterQuality.Linear
    )

    val shadowPts = ArrayList<Offset>(sim.count)
    val sandPts = ArrayList<Offset>(sim.count)
    val colors = ArrayList<Color>(sim.count)
    for (i in 0 until sim.count) {
        val px = cx + sim.x[i] * scale
        val py = cy - sim.y[i] * scale
        shadowPts += Offset(px + RP.shadowPx, py + RP.shadowPx)
        sandPts += Offset(px, py)
        val vary = 0.75f + 0.25f * sim.shade[i]
        colors += Color(0xE8 / 255f * vary, 0xE6 / 255f * vary, 0xE1 / 255f * vary, RP.sandA)
    }
    val grain = (RP.sizeMin + RP.sizeMax) * 0.5f
    drawPoints(PointMode.Points, shadowPts, Color(0f, 0f, 0f, RP.shadowA), grain, StrokeCap.Round)
    for (i in sandPts.indices) {
        drawCircle(colors[i], radius = (RP.sizeMin + sim.shade[i] * (RP.sizeMax - RP.sizeMin)) * 0.5f, center = sandPts[i])
    }
}
