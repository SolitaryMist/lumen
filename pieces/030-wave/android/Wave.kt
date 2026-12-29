package dev.lumen.pieces.wave

import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

// Lumen 030 · Wave — Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Waveform seek bar with 88 bars that lift and fan around the playhead, pointer or drag
// position. Per-bar springs use stiffness 260, damping 24, mass 1. A hover arch away from
// the playhead lifts in cool light gray; only the crest around the playhead warms to the
// single #FFB547 amber accent. Press and hold for 320 ms, or drag down 26 dp, to enter
// precision seek: 3.4x visual zoom, 0.25x drag speed, floating chapter capsule.
// Respects the system animator duration scale (0 = reduced motion).

private data class Chapter(val at: Float, val name: String)

private val Chapters = listOf(
    Chapter(0.00f, "01 Prelude"),
    Chapter(0.19f, "02 Drift"),
    Chapter(0.41f, "03 Crest"),
    Chapter(0.63f, "04 Echo"),
    Chapter(0.84f, "05 Coda"),
)

private fun springStep(x: Float, v: Float, target: Float, dt: Float, k: Float = 260f, d: Float = 24f): Pair<Float, Float> {
    val a = (-k * (x - target) - d * v)
    val nv = v + a * dt
    return (x + nv * dt) to nv
}

private fun clamp(v: Float, a: Float, b: Float) = max(a, min(b, v))

private class WaveState {
    val n = 88
    val duration = 252f
    val fineZoom = 3.4f
    val fineSpeed = 0.25f
    val archSigma = 0.062f
    val pad = 6f

    var t = 0.27f * duration
    var playing = false
    var hover = false
    var hoverU = 0f
    var down = false
    var moved = false
    var fine = false
    var fineTarget = 0f
    var zoom = 1f; var zoomV = 0f
    var viewC = 0.5f; var viewCV = 0f
    var capShow = 0f; var capV = 0f
    var capAge = 0f
    val capOpacity: Float get() = if (fineTarget == 1f) min(1f, capAge / 0.12f) else clamp(capShow, 0f, 1f)
    var detent = 0f; var detentV = 0f
    var time = 0f
    var lastChapter = -1
    var anchorX = 0f; var anchorY = 0f
    var lastX = 0f
    var fineAnchorX = 0f; var fineAnchorT = 0f
    var downAt = 0L
    var width = 500f
    var height = 150f
    var reduced = false

    val base = FloatArray(n)
    val lift = FloatArray(n)
    val liftV = FloatArray(n)
    val fan = FloatArray(n)
    val fanV = FloatArray(n)
    val breath = FloatArray(n) { 1f }

    init {
        var seed = 28028L
        fun rnd(): Float {
            seed = (seed * 1664525L + 1013904223L) and 0xFFFFFFFFL
            return (seed.toDouble() / 4294967296.0).toFloat()
        }
        val chapLevel = floatArrayOf(0.42f, 0.62f, 0.95f, 0.7f, 0.38f)
        for (i in 0 until n) {
            val u = (i + 0.5f) / n
            var c = 0
            for (k in Chapters.indices) if (u >= Chapters[k].at) c = k
            val next = if (c + 1 < Chapters.size) Chapters[c + 1].at else 1f
            val local = (u - Chapters[c].at) / (next - Chapters[c].at)
            val lvlNext = chapLevel[min(c + 1, 4)]
            val lvl = chapLevel[c] + (lvlNext - chapLevel[c]) * local.toDouble().pow(2.2).toFloat() * 0.6f
            val phrase = 0.78f + 0.22f * sin(u * Math.PI.toFloat() * 11 + c) * sin(u * Math.PI.toFloat() * 3.3f)
            val beat = 0.86f + 0.14f * abs(sin(i * 1.7f))
            val noise = 0.82f + 0.3f * rnd()
            val fadeIn = min(1f, 0.35f + u * 4)
            val fadeOut = min(1f, 0.3f + (1 - u) * 5)
            base[i] = max(0.08f, min(1f, lvl * phrase * beat * noise * fadeIn * fadeOut))
        }
    }

    fun trackW() = width - pad * 2
    fun uToX(u: Float): Float {
        val span = 1f / zoom
        return pad + ((u - viewC) / span + 0.5f) * trackW()
    }
    fun xToU(x: Float): Float {
        val span = 1f / zoom
        return viewC + ((x - pad) / trackW() - 0.5f) * span
    }
    fun chapterAt(u: Float): Int {
        var c = 0
        for (k in Chapters.indices) if (u >= Chapters[k].at - 1e-6f) c = k
        return c
    }

    fun enterFine() {
        if (fine) return
        fine = true; fineTarget = 1f
        fineAnchorX = lastX; fineAnchorT = t
    }
    fun exitFine() {
        if (!fine) return
        fine = false; fineTarget = 0f
    }
    fun togglePlay() {
        playing = !playing
        if (playing && t >= duration - 0.01f) t = 0f
    }
    fun seekChapter(dir: Int) {
        val u = t / duration
        val c = chapterAt(u)
        t = if (dir > 0) Chapters[min(c + 1, Chapters.size - 1)].at * duration
        else {
            val start = Chapters[c].at
            (if (u - start > 0.03f || c == 0) start else Chapters[c - 1].at) * duration
        }
    }

    fun pointerDown(x: Float, y: Float, now: Long) {
        down = true; moved = false
        anchorX = x; lastX = x; anchorY = y; downAt = now
        t = clamp(xToU(x), 0f, 1f) * duration
        hover = true; hoverU = t / duration
    }
    fun pointerMove(x: Float, y: Float) {
        if (!down) return
        val dx = x - anchorX
        val dy = y - anchorY
        if (hypot(dx, dy) > 6f) moved = true
        if (!fine && dy > 26f && dy > abs(dx) * 0.8f) enterFine()
        if (fine) {
            // Precision speed is 0.25x of the overview drag speed; the 3.4x zoom is visual only.
            val du = ((x - fineAnchorX) / trackW()) * fineSpeed
            t = clamp(fineAnchorT + du * duration, 0f, duration)
        } else if (moved) {
            t = clamp(xToU(x), 0f, 1f) * duration
        }
        lastX = x
        hoverU = t / duration
    }
    fun pointerUp(touch: Boolean) {
        if (!down) return
        down = false
        exitFine()
        if (touch) hover = false
    }

    fun step(dt: Float, now: Long) {
        time += dt
        if (down && !fine && !moved && now - downAt >= 320L) enterFine()
        if (playing && !down) {
            t += dt
            if (t >= duration) { t = duration; playing = false }
        }
        val zT = 1f + (fineZoom - 1f) * fineTarget
        if (reduced) zoom = zT else { val r = springStep(zoom, zoomV, zT, dt, 220f, 26f); zoom = r.first; zoomV = r.second }
        val u = t / duration
        val half = 0.5f / zoom
        val cT = if (fineTarget == 1f) clamp(u, half, 1f - half) else 0.5f
        if (reduced) viewC = cT else { val r = springStep(viewC, viewCV, cT, dt, 200f, 26f); viewC = r.first; viewCV = r.second }
        run { val r = springStep(capShow, capV, fineTarget, dt, 280f, 26f); capShow = r.first; capV = r.second }
        capAge = if (fineTarget == 1f) capAge + dt else 0f
        run { val r = springStep(detent, detentV, 0f, dt, 300f, 18f); detent = r.first; detentV = r.second }
        val c = chapterAt(u)
        if (lastChapter != -1 && c != lastChapter && fine) detentV += (if (c > lastChapter) -1f else 1f) * 9f
        lastChapter = c

        var focusU = u
        if (hover && !down) focusU = hoverU
        val sigma = archSigma * (if (fine) 1.25f else 1f)
        val span = 1f / zoom
        for (i in 0 until n) {
            val bu = (i + 0.5f) / n
            val d = (bu - focusU) / span
            val g = exp(-(d * d) / (2 * sigma * sigma))
            breath[i] = if (playing && !reduced) 1f + 0.035f * sin(time * 3.1f + i * 0.55f) else 1f
            val fanT = clamp(d / sigma, -2f, 2f) * 0.5f * g
            if (reduced) { lift[i] = g; fan[i] = 0f } else {
                val a = springStep(lift[i], liftV[i], g, dt); lift[i] = a.first; liftV[i] = a.second
                val b = springStep(fan[i], fanV[i], fanT, dt); fan[i] = b.first; fanV[i] = b.second
            }
        }
    }
}

private fun mix(a: FloatArray, b: FloatArray, k: Float) = FloatArray(3) { a[it] + (b[it] - a[it]) * k }
private fun col(c: FloatArray, alpha: Float = 1f) = Color(c[0] / 255f, c[1] / 255f, c[2] / 255f, alpha)

private fun fmt(s: Float): String {
    val v = max(0f, s).toInt()
    return "${v / 60}:${(v % 60).toString().padStart(2, '0')}"
}
private fun fmtFine(s: Float): String {
    val v = max(0f, s)
    val m = (v / 60).toInt()
    val r = v - m * 60
    return m.toString().padStart(2, '0') + ":" + (if (r < 10) "0" else "") + String.format("%.1f", r)
}

@Composable
fun WaveScreen() {
    val context = LocalContext.current
    val density = LocalDensity.current.density
    val reduced = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val s = remember { WaveState().also { it.reduced = reduced } }
    var tick by remember { mutableFloatStateOf(0f) }
    var playingUi by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        var last = 0L
        while (true) {
            withFrameNanos { now ->
                if (last != 0L) {
                    val dt = ((now - last) / 1_000_000_000f).coerceIn(0.001f, 0.033f)
                    s.step(dt, now / 1_000_000L)
                }
                last = now
                tick += 1f
                playingUi = s.playing
            }
        }
    }

    Box(
        Modifier.fillMaxSize().background(
            Brush.radialGradient(listOf(Color(0xFF121214), Color(0xFF0B0B0C), Color(0xFF09090A)))
        ),
        contentAlignment = Alignment.Center
    ) {
        Column(
            Modifier
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .padding(horizontal = 14.dp)
                .clip(RoundedCornerShape(28.dp))
                .background(Brush.verticalGradient(listOf(Color(0xFF161618), Color(0xFF111113))))
                .border(1.dp, Color.White.copy(alpha = 0.07f), RoundedCornerShape(28.dp))
                .padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 22.dp)
        ) {
            val frame = tick // read to recompose each frame
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(52.dp).clip(RoundedCornerShape(14.dp))
                        .background(Brush.linearGradient(listOf(Color(0xFF26262A), Color(0xFF151517)))),
                    contentAlignment = Alignment.Center
                ) {
                    Box(Modifier.size(12.dp).clip(CircleShape).background(Color(0xFFE4DED3)))
                }
                Spacer(Modifier.width(16.dp))
                Column(Modifier.weight(1f)) {
                    Text("Low Tide Letters", color = Color(0xFFECE8E1), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                    Text("Maren Sol · Night Tapes", color = Color(0xFF9A968E), fontSize = 13.sp)
                }
                Text(
                    Chapters[s.chapterAt(s.t / s.duration)].name,
                    color = Color(0xFFCFCBC3), fontSize = 12.sp, fontWeight = FontWeight.Medium,
                    modifier = Modifier.alpha(if (s.capOpacity > 0.02f) 0.4f else 1f).clip(CircleShape).background(Color.White.copy(alpha = 0.045f)).padding(horizontal = 11.dp, vertical = 6.dp)
                )
            }

            Spacer(Modifier.height(60.dp))
            Box(Modifier.fillMaxWidth()) {
                Canvas(
                    Modifier
                        .fillMaxWidth()
                        .height(150.dp)
                        .pointerInput(Unit) {
                            awaitEachGesture {
                                val down = awaitFirstDown()
                                val touch = down.type == PointerType.Touch
                                s.pointerDown(down.position.x / density, down.position.y / density, System.currentTimeMillis())
                                down.consume()
                                while (true) {
                                    val event = awaitPointerEvent()
                                    val change = event.changes.firstOrNull() ?: break
                                    if (!change.pressed) break
                                    s.pointerMove(change.position.x / density, change.position.y / density)
                                    change.consume()
                                }
                                s.pointerUp(touch)
                            }
                        }
                ) {
                    frame.let { }
                    s.width = size.width / density
                    s.height = size.height / density
                    val W = s.width
                    val H = s.height
                    val u = s.t / s.duration
                    val midY = H * 0.54f
                    val maxH = H * 0.78f
                    val slot = (s.trackW() / s.n) * s.zoom
                    val bw = clamp(slot * 0.42f, 1.5f, 7f)
                    val px = s.uToX(u) + s.detent * 1.2f
                    fun dp(v: Float) = v * density

                    drawRect(Color.White.copy(alpha = 0.05f), Offset(dp(s.pad), dp(midY + maxH * 0.5f + 10.5f)), Size(dp(s.trackW()), dp(1f)))
                    for (k in 1 until Chapters.size) {
                        val x = s.uToX(Chapters[k].at)
                        if (x < -10f || x > W + 10f) continue
                        var y = midY - maxH * 0.56f
                        while (y < midY + maxH * 0.56f) {
                            drawRect(Color.White.copy(alpha = 0.16f), Offset(dp(x - 0.5f), dp(y)), Size(dp(1f), dp(2.5f)))
                            y += 6f
                        }
                    }
                    if (s.hover && !s.down && !s.fine) {
                        val hx = s.uToX(s.hoverU)
                        drawRect(Color(0xFFEDE7DC).copy(alpha = 0.16f), Offset(dp(hx - 0.5f), dp(midY - maxH * 0.58f)), Size(dp(1f), dp(maxH * 1.16f)))
                    }
                    for (i in 0 until s.n) {
                        val bu = (i + 0.5f) / s.n
                        val x = s.uToX(bu)
                        if (x < -20f || x > W + 20f) continue
                        val L = clamp(s.lift[i], 0f, 1.3f)
                        val played = bu <= u
                        var c = if (played) floatArrayOf(222f, 215f, 202f) else floatArrayOf(62f, 63f, 68f)
                        val crest = clamp(L, 0f, 1f).toDouble().pow(2.2).toFloat()
                        val dPlay = (bu - u) / (1f / s.zoom)
                        val sigP = s.archSigma * (if (s.fine) 1.25f else 1f)
                        val playW = exp(-(dPlay * dPlay) / (2 * sigP * sigP))
                        c = mix(c, if (played) floatArrayOf(240f, 235f, 226f) else floatArrayOf(120f, 118f, 114f), clamp(L, 0f, 1f) * 0.55f * playW)
                        c = mix(c, if (played) floatArrayOf(214f, 218f, 224f) else floatArrayOf(150f, 154f, 162f), clamp(L, 0f, 1f) * 0.8f * (1f - playW))
                        c = mix(c, floatArrayOf(255f, 181f, 71f), crest * 0.92f * playW)
                        val h = s.base[i] * maxH * s.breath[i] * (1f + 0.34f * L)
                        val rise = 7f * L * (H / 150f)
                        val ang = if (reduced) 0f else s.fan[i] * 0.16f * 2f * (180f / Math.PI.toFloat())
                        rotate(ang, Offset(dp(x), dp(midY - rise))) {
                            drawRoundRect(
                                col(c, if (played) 1f else 0.95f),
                                Offset(dp(x - bw / 2), dp(midY - rise - h / 2)),
                                Size(dp(bw), dp(h)),
                                CornerRadius(dp(bw / 2))
                            )
                        }
                    }
                    val top = midY - maxH * 0.62f
                    val bot = midY + maxH * 0.62f
                    val amber = Color(0xFFFFB547)
                    // Precision zoom: fade the waveform out over 28dp at each edge instead of a hard cut.
                    if (s.zoom > 1.001f) {
                        val fadeK = clamp((s.zoom - 1f) / 0.4f, 0f, 1f)
                        drawRect(
                            Brush.horizontalGradient(0f to Color.Black.copy(alpha = fadeK), (28f / W) to Color.Transparent, (1f - 28f / W) to Color.Transparent, 1f to Color.Black.copy(alpha = fadeK)),
                            Offset.Zero, size, blendMode = androidx.compose.ui.graphics.BlendMode.DstOut
                        )
                    }
                    // Soft glow behind the line: 12dp wide, 0.18 at the centre.
                    drawRect(
                        Brush.radialGradient(listOf(amber.copy(alpha = 0.18f), amber.copy(alpha = 0f)), center = Offset(dp(px), dp((top + bot) / 2)), radius = dp(6f)),
                        Offset(dp(px - 6f), dp(top)), Size(dp(12f), dp(bot - top))
                    )
                    // Snap the 2dp playhead so its edges land on even device pixels.
                    val pxSnap = (Math.round((px * density - 1f) / 2f) * 2f + 1f) / density
                    drawRoundRect(amber, Offset(dp(pxSnap - 1f), dp(top)), Size(dp(2f), dp(bot - top)), CornerRadius(dp(1f)))
                    drawCircle(amber, dp(3f), Offset(dp(pxSnap), dp(top - 3f)))
                }

                val show = clamp(s.capShow, 0f, 1f)
                val capOp = s.capOpacity
                if (show > 0.01f) {
                    val c = s.chapterAt(s.t / s.duration)
                    Column(
                        Modifier
                            .align(Alignment.TopStart)
                            .offset { IntOffset(((s.uToX(s.t / s.duration) - 66f).coerceIn(2f, s.width - 134f) * density).roundToInt(), ((-54f + (1f - show) * 14f) * density).roundToInt()) }
                            .width(132.dp)
                            .alpha(capOp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color(0xEB18181B))
                            .border(1.dp, Color.White.copy(alpha = 0.1f), RoundedCornerShape(14.dp))
                            .padding(horizontal = 12.dp, vertical = 9.dp)
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(Chapters[c].name, color = Color(0xFFECE8E1), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(fmtFine(s.t), color = Color(0xFF9A968E), fontSize = 12.sp)
                        }
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(fmt(s.t), color = Color(0xFF9A968E), fontSize = 12.sp)
                Text("0.25×", color = Color(0xFF5E5C58), fontSize = 12.sp, modifier = Modifier.alpha(if (s.fine) 1f else 0f))
                Text("-" + fmt(s.duration - s.t), color = Color(0xFF9A968E), fontSize = 12.sp)
            }

            Spacer(Modifier.height(18.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Text("⏮", color = Color(0xFFA9A59D), fontSize = 18.sp, modifier = Modifier.padding(8.dp).pointerInput(Unit) {
                    awaitEachGesture { awaitFirstDown(); s.seekChapter(-1) }
                })
                Spacer(Modifier.width(18.dp))
                Box(
                    Modifier.size(56.dp).clip(CircleShape).background(Color(0xFFEDE7DC)).pointerInput(Unit) {
                        awaitEachGesture { awaitFirstDown(); s.togglePlay() }
                    },
                    contentAlignment = Alignment.Center
                ) {
                    Text(if (playingUi) "❚❚" else "▶", color = Color(0xFF111113), fontSize = 18.sp)
                }
                Spacer(Modifier.width(18.dp))
                Text("⏭", color = Color(0xFFA9A59D), fontSize = 18.sp, modifier = Modifier.padding(8.dp).pointerInput(Unit) {
                    awaitEachGesture { awaitFirstDown(); s.seekChapter(1) }
                })
            }
        }
    }
}
