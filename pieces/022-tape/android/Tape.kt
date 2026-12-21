// Lumen 022 · Tape — Jetpack Compose. Dual reels that shift pitch as you wind the tape.
// Source only: not compiled, not run on a device.
//
// A port of tape.js drawn with Compose Canvas: cold-graphite deck, frosted acrylic window, two iron-oxide packs
// whose areas trade places (R_L^2 + R_R^2 constant), steel guide rollers, the head with the single amber slit, and
// the recessed position scale between the bottom rollers. Reel angles are a function of position, so a grabbed reel
// follows the pointer angle 1:1 (dp = -dTheta * R_active / L), the other reel follows by the radius ratio, and the
// bar between the rollers moves the tape by its linear travel. On release the reels coast for 0.5 s and settle back
// into 1x play if the tape was playing. A short press on the head toggles play / pause.
// Sound: the 12 s electric-piano loop is rendered once and streamed by an AudioTrack at the signed tape rate
// (negative rates play backwards), through the same soft limiter. Audio starts on the first gesture.
// Animations off (ANIMATOR_DURATION_SCALE = 0): no tension wave on the tape and no breathing of the head light.

package com.lumen.tape

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

private const val TAPE_TOTAL = 180.0
private const val P0 = 0.38
private const val GAUGE = 1.9
private const val MAX_RATE = 8.0

private fun clamp(v: Double, a: Double, b: Double) = min(b, max(a, v))
private fun radii(p: Double, rMin: Double, rMax: Double): Pair<Double, Double> {
    val a = rMin * rMin; val b = rMax * rMax - a
    return Pair(sqrt(a + (1 - p) * b), sqrt(a + p * b))
}

private class TapeLayout(val portrait: Boolean) {
    val bw = if (portrait) 360.0 else 720.0
    val bh = if (portrait) 548.0 else 432.0
    val winX = if (portrait) 14.0 else 52.0
    val winY = if (portrait) 112.0 else 76.0
    val winW = if (portrait) 332.0 else 616.0
    val winH = if (portrait) 312.0 else 250.0
    val cL = if (portrait) Offset(106f, 244f) else Offset(228f, 196f)
    val cR = if (portrait) Offset(254f, 244f) else Offset(492f, 196f)
    val hub = if (portrait) 21.0 else 24.0
    val rMax = if (portrait) 64.0 else 76.0
    val rMin = if (portrait) 25.0 else 30.0
    val gL = if (portrait) Offset(50f, 372f) else Offset(164f, 286f)
    val gR = if (portrait) Offset(310f, 372f) else Offset(556f, 286f)
    val head = if (portrait) Offset(180f, 382f) else Offset(360f, 294f)
    val k = if (portrait) 0.86 else 1.0
    val tapeLen = PI * (rMax * rMax - rMin * rMin) / GAUGE
    fun angles(p: Double): Pair<Double, Double> {
        val b = rMax * rMax - rMin * rMin; val kk = 2 * tapeLen / b
        val (l, r) = radii(p, rMin, rMax); val (l0, r0) = radii(P0, rMin, rMax)
        return Pair(kk * (l - l0), -kk * (r - r0))
    }
}

private class TapeState {
    var p = P0; var v = 1.0; var playing = true; var led = 1.0
    var wasPlaying = true; var coast = false; var coastT = 0.0; var coastFrom = 0.0
    var reduced = false
    var tick by mutableStateOf(0L)

    fun advance(dt: Double, rate: Double) { p = clamp(p + rate * dt / TAPE_TOTAL, 0.0, 1.0) }

    fun step(dt: Double, t: Double) {
        if (coast) {
            coastT += dt
            val q = clamp(coastT / 0.5, 0.0, 1.0); val target = if (wasPlaying) 1.0 else 0.0
            val e = q * q * (3 - 2 * q)
            v = coastFrom + (target - coastFrom) * e
            advance(dt, v)
            if (q >= 1) { coast = false; v = target; if (wasPlaying) playing = true }
        } else if (playing) {
            v += (1 - v) * (1 - exp(-dt / 0.22))
            if (abs(1 - v) < 1e-3) v = 1.0
            advance(dt, v)
            if (p >= 1) { playing = false; v = 0.0 }
        } else v = 0.0
        val moving = abs(v) > 0.05
        var target = if (moving) 1.0 else 0.18
        if (moving && !reduced) target *= 1 + 0.04 * sin(t * 2 * PI / 2.5)
        led += (target - led) * (1 - exp(-dt / 0.08))
    }

    fun toggle() { if (playing) { playing = false; v = 0.0 } else { if (p >= 1) p = 0.0; playing = true } }
}

private class TapeSound {
    @Volatile var target = 1.0
    private var track: AudioTrack? = null
    private var thread: Thread? = null
    @Volatile private var running = false

    fun start() {
        if (running) return
        running = true
        val sr = 48000
        val (l, r) = renderMusic(sr)
        val minBuf = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_FLOAT)
        val t = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).build())
            .setBufferSizeInBytes(max(minBuf, 4096 * 8))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        track = t
        t.play()
        thread = Thread {
            val n = l.size; val frames = 1024; val out = FloatArray(frames * 2)
            var pos = 0.0; var rate = 1.0; var gain = 1.0
            while (running) {
                val tgt = target
                val mag = abs(tgt); val audible = if (mag > 0.001) min(1.0, mag / 0.08) else 0.0
                for (i in 0 until frames) {
                    rate += (tgt - rate) * 0.002
                    gain += (audible - gain) * 0.0015
                    val j = pos.toInt(); val fr = (pos - j).toFloat(); val kk = (j + 1) % n
                    out[2 * i] = limit((l[j] * (1 - fr) + l[kk] * fr) * gain.toFloat())
                    out[2 * i + 1] = limit((r[j] * (1 - fr) + r[kk] * fr) * gain.toFloat())
                    pos += rate
                    if (pos >= n) pos -= n else if (pos < 0) pos += n
                }
                t.write(out, 0, out.size, AudioTrack.WRITE_BLOCKING)
            }
        }.also { it.start() }
    }

    fun stop() {
        running = false
        thread?.join(200)
        track?.let { it.pause(); it.flush(); it.release() }
        track = null
    }

    private fun limit(x: Float): Float {
        val th = 10.0.pow(-23.5 / 20).toFloat(); val c = 10.0.pow(-21.2 / 20).toFloat(); val m = abs(x)
        return if (m <= th) x else (if (x < 0) -1f else 1f) * (th + (c - th) * tanh((m - th) / (c - th)))
    }

    private fun renderMusic(sr: Int): Pair<FloatArray, FloatArray> {
        val n = 12 * sr
        val l = FloatArray(n); val r = FloatArray(n)
        val chords = arrayOf(intArrayOf(48, 52, 55, 59, 62), intArrayOf(45, 48, 52, 55, 59), intArrayOf(41, 45, 48, 52, 55), intArrayOf(43, 47, 50, 52, 57))
        chords.forEachIndexed { ci, ch ->
            val t0 = ci * 3.0
            ch.forEachIndexed { vi, m ->
                val f = 440 * 2.0.pow((m - 69) / 12.0); val pan = (vi - 2) / 2.0 * 0.35
                val gl = min(1.0, 1 - pan); val gr = min(1.0, 1 + pan)
                val amp = (if (vi == 0) 0.9 else 0.55) / (1 + vi * 0.15)
                val start = ((t0 + vi * 0.012) * sr).toInt(); val dur = (3.6 * sr).toInt()
                for (i in 0 until dur) {
                    val t = i.toDouble() / sr; val idx = (start + i) % n
                    val env = min(1.0, t / 0.012) * exp(-t / 1.9)
                    val trem = 1 + 0.06 * sin(2 * PI * 4.3 * t + vi)
                    val ph = 2 * PI * f * t
                    val s = (sin(ph) + 0.32 * sin(2 * ph) * exp(-t / 0.6) + 0.12 * sin(3 * ph) * exp(-t / 0.25)) * env * amp * trem
                    l[idx] += (s * gl).toFloat(); r[idx] += (s * gr).toFloat()
                }
            }
        }
        var pk = 0f
        for (i in 0 until n) { l[i] = (tanh(1.3 * l[i]) / 1.3).toFloat(); r[i] = (tanh(1.3 * r[i]) / 1.3).toFloat(); pk = max(pk, max(abs(l[i]), abs(r[i]))) }
        val kk = (10.0.pow(-22.7 / 20) / max(pk, 1e-6f)).toFloat()
        for (i in 0 until n) { l[i] *= kk; r[i] *= kk }
        return Pair(l, r)
    }
}

@Composable
fun TapePiece(modifier: Modifier = Modifier) {
    val st = remember { TapeState() }
    val sound = remember { TapeSound() }
    val ctx = LocalContext.current
    DisposableEffect(Unit) {
        st.reduced = Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        onDispose { sound.stop() }
    }
    LaunchedEffect(Unit) {
        var last = 0L; val t0 = System.nanoTime()
        while (true) {
            withFrameNanos { now ->
                if (last != 0L) st.step(min(0.05, (now - last) / 1e9), (now - t0) / 1e9)
                last = now
                sound.target = if (st.playing || st.coast) st.v else 0.0
                st.tick = now
            }
        }
    }
    BoxWithConstraints(modifier.fillMaxSize().background(Color(0xFF0B0B0C))) {
        val portrait = maxHeight > maxWidth * 1.05f
        val ly = remember(portrait) { TapeLayout(portrait) }
        Canvas(
            Modifier.fillMaxSize().pointerInput(portrait) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    sound.start()
                    val u = tapeScale(size.width.toDouble(), size.height.toDouble(), ly)
                    val ox = (size.width - ly.bw * u) / 2; val oy = (size.height - ly.bh * u) / 2 - 12
                    fun ux(o: Offset) = Offset(((o.x - ox) / u).toFloat(), ((o.y - oy) / u).toFloat())
                    val s0 = ux(down.position)
                    val (rL0, rR0) = radii(st.p, ly.rMin, ly.rMax)
                    val kind = when {
                        hypot((s0.x - ly.cL.x).toDouble(), (s0.y - ly.cL.y).toDouble()) <= rL0 + 10 -> 0
                        hypot((s0.x - ly.cR.x).toDouble(), (s0.y - ly.cR.y).toDouble()) <= rR0 + 10 -> 1
                        abs(s0.y - (ly.gL.y + 8)) < 22 && s0.x > ly.gL.x - 10 && s0.x < ly.gR.x + 10 -> 2
                        abs(s0.x - ly.head.x) < 30 && abs(s0.y - ly.head.y) < 14 -> 3
                        else -> -1
                    }
                    if (kind in 0..2) { st.wasPlaying = st.playing; st.coast = false }
                    val c = if (kind == 1) ly.cR else ly.cL
                    var lastAngle = atan2((s0.y - c.y).toDouble(), (s0.x - c.x).toDouble())
                    var lastX = s0.x.toDouble(); var vEst = 0.0; var moved = false
                    var lastT = System.nanoTime(); val tDown = lastT
                    while (true) {
                        val ev = awaitPointerEvent()
                        val ch = ev.changes.firstOrNull { it.id == down.id } ?: break
                        val pt = ux(ch.position)
                        if (hypot((ch.position.x - down.position.x).toDouble(), (ch.position.y - down.position.y).toDouble()) > 4) moved = true
                        if (kind in 0..2 && moved) {
                            val (rL, rR) = radii(st.p, ly.rMin, ly.rMax)
                            val dp: Double
                            if (kind == 2) { dp = (pt.x - lastX) / ly.tapeLen; lastX = pt.x.toDouble() } else {
                                val cc = if (kind == 1) ly.cR else ly.cL
                                val a = atan2((pt.y - cc.y).toDouble(), (pt.x - cc.x).toDouble())
                                var da = a - lastAngle
                                while (da > PI) da -= 2 * PI
                                while (da < -PI) da += 2 * PI
                                lastAngle = a
                                dp = if (kind == 0) -da * rL / ly.tapeLen else da * rR / ly.tapeLen
                            }
                            val before = st.p; val np = clamp(before + dp, 0.0, 1.0)
                            val now = System.nanoTime(); val dtm = max(1.0 / 240, (now - lastT) / 1e9); lastT = now
                            vEst += ((np - before) / dtm * TAPE_TOTAL - vEst) * 0.5
                            st.p = np; st.v = clamp(vEst, -MAX_RATE, MAX_RATE)
                        }
                        ch.consume()
                        if (!ch.pressed) break
                    }
                    val held = (System.nanoTime() - tDown) / 1e9
                    if (kind == 3 || (kind in 0..2 && !moved && held < 0.6)) st.toggle()
                    else if (kind in 0..2 && moved) { st.coast = true; st.coastT = 0.0; st.coastFrom = clamp(vEst, -MAX_RATE, MAX_RATE); st.v = st.coastFrom }
                }
            }
        ) {
            @Suppress("UNUSED_VARIABLE") val frame = st.tick
            val u = tapeScale(size.width.toDouble(), size.height.toDouble(), ly).toFloat()
            val ox = ((size.width - ly.bw * u) / 2).toFloat(); val oy = ((size.height - ly.bh * u) / 2 - 12).toFloat()
            translate(ox, oy) { scale(u, pivot = Offset.Zero) { drawTape(st, ly) } }
        }
    }
}

private fun tapeScale(w: Double, h: Double, ly: TapeLayout) = max(0.1, min((w - 32) / ly.bw, (h - 96) / ly.bh))

private fun DrawScope.drawTape(st: TapeState, ly: TapeLayout) {
    drawRoundRect(Color(0xFF16171A), size = Size(ly.bw.toFloat(), ly.bh.toFloat()), cornerRadius = CornerRadius(if (ly.portrait) 26f else 28f))
    val win = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(ly.winX.toFloat(), ly.winY.toFloat(), (ly.winX + ly.winW).toFloat(), (ly.winY + ly.winH).toFloat(), CornerRadius(22f))) }
    drawPath(win, Color(0xFF121316))
    clipPath(win) {
        val p = st.p; val (rL, rR) = radii(p, ly.rMin, ly.rMax); val (thL, thR) = ly.angles(p)
        val runY = ly.gL.y + 9f
        val pts = listOf(Offset(ly.cL.x - rL.toFloat() - 1f, ly.cL.y), Offset(ly.gL.x, runY), Offset(ly.gR.x, runY), Offset(ly.cR.x + rR.toFloat() + 1f, ly.cR.y))
        val band = Path()
        for (i in 0 until pts.size - 1) {
            val a = pts[i]; val b = pts[i + 1]
            val dx = b.x - a.x; val dy = b.y - a.y; val l = max(0.001f, hypot(dx, dy)); val nx = -dy / l; val ny = dx / l
            band.moveTo(a.x + nx, a.y + ny); band.lineTo(b.x + nx, b.y + ny); band.lineTo(b.x - nx, b.y - ny); band.lineTo(a.x - nx, a.y - ny); band.close()
        }
        drawPath(band, Color(0xFF3D2A22))
        drawReel(ly.cL, rL, thL, ly.hub, ly.k)
        drawReel(ly.cR, rR, thR, ly.hub, ly.k)
        for (c in listOf(ly.gL, ly.gR)) drawCircle(Color(0xFF9AA0A8), 8f, c)
        val h = ly.head
        drawRoundRect(Color(0xFF2A2D32), Offset(h.x - 26, h.y - 8), Size(52f, 16f), CornerRadius(3f))
        val amber = Color(0xFFFFB547)
        drawCircle(amber.copy(alpha = (0.16 * st.led).toFloat()), (16 * ly.k).toFloat(), Offset(h.x, (h.y + 1.5).toFloat()))
        drawRoundRect(amber.copy(alpha = min(1.0, 0.25 + 0.75 * st.led).toFloat()), Offset((h.x - 1.25 * ly.k).toFloat(), (h.y + 1.5 - 5 * ly.k).toFloat()), Size((2.5 * ly.k).toFloat(), (10 * ly.k).toFloat()), CornerRadius((1.25 * ly.k).toFloat()))
        val k = ly.k.toFloat(); val x0 = ly.gL.x; val x1 = ly.gR.x; val gy = runY + 6 * k
        drawRoundRect(Color.White.copy(alpha = 0.06f), Offset(x0, gy), Size(x1 - x0, 2 * k), CornerRadius(k))
        for (i in 0 until 7) {
            val tx = x0 + (x1 - x0) * i / 6f
            drawRect(Color.White.copy(alpha = 0.06f), Offset(tx - 0.25f * k, gy - 0.5f * k), Size(0.5f * k, 1f * k))
        }
        val mx = x0 + (x1 - x0) * p.toFloat(); val my = gy - 1.2f * k
        val tri = Path().apply { moveTo(mx - 1.8f * k, my - 2.2f * k); lineTo(mx + 1.8f * k, my - 2.2f * k); lineTo(mx, my); close() }
        drawPath(tri, Color(0xFF9DA2AA).copy(alpha = 0.55f))
        drawPath(win, Brush.linearGradient(listOf(Color.White.copy(alpha = 0f), Color.White.copy(alpha = 0.04f), Color.White.copy(alpha = 0f)), Offset(ly.winX.toFloat(), ly.winY.toFloat()), Offset((ly.winX + ly.winW).toFloat(), (ly.winY + ly.winH).toFloat())))
    }
}

private fun DrawScope.drawReel(c: Offset, r: Double, th: Double, hub: Double, k: Double) {
    val rf = r.toFloat()
    drawCircle(Color.Black.copy(alpha = 0.45f), rf, Offset(c.x, c.y + (2.5 * k).toFloat()))
    drawCircle(Brush.radialGradient(listOf(Color(0xFF4A3328), Color(0xFF2E1F19)), center = c, radius = rf), rf, c)
    var rr = hub + 2; var i = 0
    while (rr < r - 0.6) {
        val a = 1.15 * (0.05 + 0.05 * (0.5 + 0.5 * sin(i * 2.3)))
        drawPath(ring(c, rr - 0.225, rr + 0.225), Color(0xFF140C09).copy(alpha = a.toFloat()), style = androidx.compose.ui.graphics.drawscope.Fill)
        rr += 1.35 * k + 0.25; i++
    }
    drawPath(ring(c, r - 0.7 * k, r), Color(0xFF6B4B3C).copy(alpha = 0.85f))
    drawCircle(Color(0xFF9BA1AA), hub.toFloat(), c)
    rotate(Math.toDegrees(th).toFloat(), pivot = c) {
        drawCircle(Color(0xFF1A1B1E), (hub * 0.5).toFloat(), c)
        for (t in 0 until 3) {
            rotate(t * 120f, pivot = c) {
                val tooth = Path().apply {
                    moveTo((c.x - hub * 0.1).toFloat(), (c.y - hub * 0.5).toFloat()); lineTo((c.x + hub * 0.1).toFloat(), (c.y - hub * 0.5).toFloat())
                    lineTo((c.x + hub * 0.13).toFloat(), (c.y - hub * 0.2).toFloat()); lineTo((c.x - hub * 0.13).toFloat(), (c.y - hub * 0.2).toFloat()); close()
                }
                drawPath(tooth, Color(0xFFAEB4BC))
            }
        }
    }
}

private fun ring(c: Offset, r0: Double, r1: Double): Path = Path().apply {
    fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
    addOval(androidx.compose.ui.geometry.Rect(c.x - r1.toFloat(), c.y - r1.toFloat(), c.x + r1.toFloat(), c.y + r1.toFloat()))
    addOval(androidx.compose.ui.geometry.Rect(c.x - r0.toFloat(), c.y - r0.toFloat(), c.x + r0.toFloat(), c.y + r0.toFloat()))
}
