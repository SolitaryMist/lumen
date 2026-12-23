// Lumen 021 · Aperture — Jetpack Compose. Nine anodized blades that open and close by stop.
// Source only: not compiled, not run on a device.

package lumen.aperture

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.*

private class Lay(
    val bw: Float, val bh: Float, val br: Float, val edge: Float,
    val px: Float, val py: Float, val pw: Float, val ph: Float, val pr: Float,
    val cx: Float, val cy: Float, val ro: Float, val ri: Float, val clip: Float,
    val readX: Float, val readBase: Float, val readSize: Float, val evX: Float, val evBase: Float,
    val evRight: Boolean, val horizontal: Boolean,
    val sx0: Float, val sx1: Float, val sy0: Float, val sdy: Float,
)

private val LAND = Lay(720f, 432f, 28f, 28f, 52f, 76f, 616f, 260f, 22f, 360f, 206f, 108f, 92f, 86f, 86f, 214f, 36f, 86f, 238f, false, false, 596f, 634f, 128f, 31f)
private val PORT = Lay(360f, 480f, 24f, 24f, 14f, 58f, 332f, 356f, 20f, 180f, 228f, 124f, 106f, 99f, 32f, 104f, 32f, 328f, 104f, true, true, 44f, 316f, 388f, 0f)
private val STOPS = listOf("f/1.4", "f/2", "f/2.8", "f/4", "f/5.6", "f/11")
private val RADII = floatArrayOf(56f, 46f, 36f, 27f, 19f, 11f)
private val EVS = listOf("EV 0.0", "EV \u22121.0", "EV \u22122.0", "EV \u22123.0", "EV \u22124.0", "EV \u22126.0")
private const val WN = 28f
private const val ZETA = 0.69f
private val PER_STOP = (14.0 * PI / 180.0).toFloat()
private const val MAG = 0.62f
private const val RB = 118f
private const val SWING = 0.55f
private const val START = 2
private const val DT = 1f / 240f
private val TAU = (2 * PI).toFloat()

private fun radiusAt(p: Float): Float {
    val q = p.coerceIn(0f, 5f); val i = q.toInt().coerceAtMost(4); val f = q - i
    return RADII[i] + (RADII[i + 1] - RADII[i]) * f
}
private fun magnet(x: Float) = x - MAG / TAU * sin(TAU * x)

class ApertureSound {
    var on = true
    private val tracks = Array(6) { s ->
        val pcm = ratchet(s)
        AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(48000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(pcm.size * 2)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build().also { it.write(pcm, 0, pcm.size) }
    }
    fun play(stop: Int) {
        if (!on) return
        val t = tracks[stop.coerceIn(0, 5)]
        try { t.stop(); t.reloadStaticData(); t.play() } catch (_: Exception) {}
    }
    fun release() { tracks.forEach { it.release() } }

    companion object {
        // metal pulse (band noise 2.6–4.2 kHz, 26 ms) + ratchet seat (sine 360→110 Hz, 22 ms), capped at −22.5 dBFS
        fun ratchet(stop: Int): ShortArray {
            val sr = 48000; val n = (sr * 0.08).toInt(); val out = ShortArray(n)
            var seed = 0x21
            fun rnd(): Float { seed = seed xor (seed shl 13); seed = seed xor (seed ushr 17); seed = seed xor (seed shl 5); return (seed.toLong() and 0xFFFFFFFFL).toFloat() / 4294967296f * 2f - 1f }
            val up = stop / 5f
            val f0 = 360f * (1 + 0.18f * up); val f1 = 110f * (1 + 0.18f * up)
            val fc = 2600f + stop * 320f
            val alpha = 1f - exp(-TAU * fc / sr)
            var lp = 0f; var prev = 0f; var phase = 0f
            val ceil = 10.0.pow(-22.5 / 20).toFloat()
            for (i in 0 until n) {
                val t = i.toFloat() / sr
                lp += alpha * (rnd() - lp)
                val hp = lp - prev; prev = lp
                val envN = if (t < 0.0015f) t / 0.0015f else exp(-(t - 0.0015f) / 0.006f)
                val f = f0 * (f1 / f0).pow((t / 0.018f).coerceAtMost(1f))
                phase += TAU * f / sr
                val envO = if (t < 0.001f) t / 0.001f else exp(-(t - 0.001f) / 0.005f)
                val v = (hp * 0.9f * envN + sin(phase) * 0.048f * envO).coerceIn(-ceil, ceil)
                out[i] = (v * 32767).toInt().toShort()
            }
            return out
        }
    }
}

class ApertureState(private val sound: ApertureSound) {
    var p by mutableFloatStateOf(START.toFloat())
    var settled by mutableIntStateOf(START)
    var v = 0f
    var target = START.toFloat()
    var lastDet = START
    var dragRaw: Float? = null
    var dragAngle = 0f
    var reduced = false
    var running by mutableStateOf(false)

    fun step() {
        val raw = dragRaw
        if (raw != null) p += (magnet(raw) - p) * (1 - exp(-DT / 0.028f))
        else if (!reduced) {
            val a = -WN * WN * (p - target) - 2 * ZETA * WN * v
            v += a * DT; p += v * DT
            if (abs(p - target) < 2e-4f && abs(v) < 2e-3f) { p = target; v = 0f }
        }
        val d = p.roundToInt().coerceIn(0, 5)
        if (d != lastDet) {
            val dir = if (d > lastDet) 1 else -1
            var s = lastDet + dir
            while (if (dir > 0) s <= d else s >= d) { sound.play(s); s += dir }
            lastDet = d
        }
        if (dragRaw == null && p == target && v == 0f) running = false
    }

    fun set(n: Int) {
        val m = n.coerceIn(0, 5)
        target = m.toFloat(); settled = m
        if (reduced && m != p.roundToInt()) { p = m.toFloat(); v = 0f; if (m != lastDet) sound.play(m); lastDet = m }
        running = true
    }
}

@Composable
fun Aperture(modifier: Modifier = Modifier, reducedMotion: Boolean = false) {
    val sound = remember { ApertureSound() }
    val st = remember { ApertureState(sound) }
    val tm = rememberTextMeasurer()
    DisposableEffect(Unit) { onDispose { sound.release() } }
    LaunchedEffect(reducedMotion) { st.reduced = reducedMotion }
    LaunchedEffect(st.running) { while (st.running) { st.step(); delay(4) } }

    var lay by remember { mutableStateOf(LAND) }
    var unit by remember { mutableFloatStateOf(1f) }

    Canvas(
        modifier.fillMaxSize()
            .focusable()
            .semantics {
                contentDescription = "Aperture stop"
                stateDescription = STOPS[st.settled] + ", " + EVS[st.settled]
                setProgress { t -> st.set((5 - (t * 5).roundToInt())); true }
            }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { o ->
                        val L = lay; val u = unit
                        val left = (size.width - L.bw * u) / 2; val top = (size.height - L.bh * u) / 2
                        val x = (o.x - left) / u; val y = (o.y - top) / u
                        scaleHit(x, y, L)?.let { st.set(it); return@detectDragGestures }
                        if (hypot(x - L.cx, y - L.cy) > L.ro + 14) return@detectDragGestures
                        st.dragRaw = st.p; st.v = 0f
                        st.dragAngle = atan2(y - L.cy, x - L.cx)
                    },
                    onDrag = { ch, _ ->
                        if (st.dragRaw != null) {
                            val L = lay; val u = unit
                            val left = (size.width - L.bw * u) / 2; val top = (size.height - L.bh * u) / 2
                            val x = (ch.position.x - left) / u; val y = (ch.position.y - top) / u
                            val ang = atan2(y - L.cy, x - L.cx)
                            val da = atan2(sin(ang - st.dragAngle), cos(ang - st.dragAngle))
                            st.dragAngle = ang
                            st.dragRaw = (st.dragRaw!! + da / PER_STOP).coerceIn(-0.15f, 5.15f)
                            st.running = true
                        }
                    },
                    onDragEnd = { st.dragRaw?.let { st.dragRaw = null; st.set(it.roundToInt().coerceIn(0, 5)) } },
                    onDragCancel = { st.dragRaw?.let { st.dragRaw = null; st.set(it.roundToInt().coerceIn(0, 5)) } },
                )
            }
    ) {
        val portrait = size.width < 600 && size.height > size.width
        val L = if (portrait) PORT else LAND
        val u = min(size.height * 0.8f / L.bh, size.width * 0.92f / L.bw)
        lay = L; unit = u
        drawRect(Color(0xFF0B0B0C))
        withTransform({
            translate((size.width - L.bw * u) / 2, (size.height - L.bh * u) / 2)
            scale(u, u, Offset.Zero)
        }) { drawPiece(L, st, tm) }
    }
}

private fun scaleHit(x: Float, y: Float, L: Lay): Int? {
    for (i in 0..5) {
        if (L.horizontal) {
            val cx = L.sx0 + (L.sx1 - L.sx0) * i / 5f
            if (abs(x - cx) < 22 && abs(y - L.sy0) < 18) return i
        } else {
            val cy = L.sy0 + i * L.sdy
            if (x > L.sx0 - 26 && x < L.sx1 + 24 && abs(y - cy) < L.sdy / 2) return i
        }
    }
    return null
}

private fun DrawScope.txt(tm: TextMeasurer, s: String, x: Float, y: Float, size: Float, color: Color, weight: FontWeight = FontWeight.Normal, anchor: String = "tl") {
    val r = tm.measure(s, TextStyle(color = color, fontSize = size.sp, fontWeight = weight))
    val w = r.size.width.toFloat(); val h = r.size.height.toFloat()
    val ox = when { anchor.endsWith("r") -> w; anchor.endsWith("c") -> w / 2; else -> 0f }
    val oy = when { anchor.startsWith("b") -> h; anchor.startsWith("c") -> h / 2; else -> 0f }
    drawText(r, topLeft = Offset(x - ox, y - oy))
}

private class BladeG(val phi: Float, val rb: Float, val qx: Float, val qy: Float)
private fun bladeGeom(i: Int, a: Float, rot: Float, S: Float): BladeG {
    val sw = SWING * (RADII[0] * S - a) / ((RADII[0] - RADII[5]) * S)
    val phi = rot + i * TAU / 9 + sw
    val rb = RB * S; val d = rb - a
    return BladeG(phi, rb, -cos(phi) * d, -sin(phi) * d)
}
private fun bladePath(g: BladeG, C: Offset): Path {
    val B = 420f
    return Path().apply {
        fillType = PathFillType.EvenOdd
        addRect(Rect(C.x - B, C.y - B, C.x + B, C.y + B))
        addOval(Rect(C.x + g.qx - g.rb, C.y + g.qy - g.rb, C.x + g.qx + g.rb, C.y + g.qy + g.rb))
    }
}
private fun circle(c: Offset, r: Float) = Path().apply { addOval(Rect(c.x - r, c.y - r, c.x + r, c.y + r)) }

private fun DrawScope.paintBlade(i: Int, a: Float, rot: Float, C: Offset, S: Float) {
    val g = bladeGeom(i, a, rot, S)
    val path = bladePath(g, C)
    val sh = bladePath(g, C); sh.translate(Offset(2 * S, 3 * S))
    drawPath(sh, Color.Black.copy(alpha = 0.2f))
    drawPath(path, Brush.linearGradient(listOf(Color(0xFF24272D), Color(0xFF131519)), start = Offset(C.x - 70, C.y - 86), end = Offset(C.x + 50, C.y + 86)))
    val facing = -(cos(g.phi) + sin(g.phi)) / sqrt(2f)
    val f = ((facing + 1) / 2).coerceIn(0f, 1f)
    val col = Color(0.145f + 0.149f * f, 0.157f + 0.161f * f, 0.180f + 0.176f * f)
    val arc = Path().apply { arcTo(Rect(C.x + g.qx - g.rb, C.y + g.qy - g.rb, C.x + g.qx + g.rb, C.y + g.qy + g.rb), Math.toDegrees((g.phi - 1.25f).toDouble()).toFloat(), Math.toDegrees(2.5).toFloat(), true) }
    val Q = Offset(C.x + g.qx, C.y + g.qy)
    val band = Path().apply {
        arcTo(Rect(Q.x - g.rb - 1.5f * S, Q.y - g.rb - 1.5f * S, Q.x + g.rb + 1.5f * S, Q.y + g.rb + 1.5f * S), Math.toDegrees((g.phi - 1.25f).toDouble()).toFloat(), 143.2f, true)
        arcTo(Rect(Q.x - g.rb, Q.y - g.rb, Q.x + g.rb, Q.y + g.rb), Math.toDegrees((g.phi + 1.25f).toDouble()).toFloat(), -143.2f, false)
        close()
    }
    drawPath(band, col)
}

private fun DrawScope.drawPiece(L: Lay, st: ApertureState, tm: TextMeasurer) {
    val S = L.ro / 108f
    drawRoundRect(Color(0xFF16171A), size = Size(L.bw, L.bh), cornerRadius = androidx.compose.ui.geometry.CornerRadius(L.br))
    drawRoundRect(Brush.verticalGradient(listOf(Color(0xFF191B1F), Color(0xFF121316)), L.py, L.py + L.ph), topLeft = Offset(L.px, L.py), size = Size(L.pw, L.ph), cornerRadius = androidx.compose.ui.geometry.CornerRadius(L.pr))
    val C = Offset(L.cx, L.cy)
    val p = st.p.coerceIn(0f, 5f)
    val a = radiusAt(p) * S
    val ringRot = (st.p - START) * PER_STOP

    drawPath(circle(C, L.ro), Brush.linearGradient(listOf(Color(0xFF3A3E46), Color(0xFF1B1D21)), Offset(C.x - L.ro, C.y - L.ro), Offset(C.x + L.ro, C.y + L.ro)))
    for (i in 0 until 72) {
        val t = ringRot + i * TAU / 72
        val lit = -(cos(t) + sin(t)) / sqrt(2f)
        val col = if (lit > 0) Color.White.copy(alpha = 0.05f + 0.07f * lit) else Color.Black.copy(alpha = 0.22f - 0.1f * lit)
        val hw = 0.8f * S; val nx = -sin(t) * hw; val ny = cos(t) * hw
        val r1 = L.ro - 1.5f * S; val r0 = L.ro - 7 * S
        drawPath(Path().apply {
            moveTo(C.x + cos(t) * r0 + nx, C.y + sin(t) * r0 + ny)
            lineTo(C.x + cos(t) * r1 + nx, C.y + sin(t) * r1 + ny)
            lineTo(C.x + cos(t) * r1 - nx, C.y + sin(t) * r1 - ny)
            lineTo(C.x + cos(t) * r0 - nx, C.y + sin(t) * r0 - ny)
            close()
        }, col)
    }
    withTransform({ translate(C.x, C.y); rotate(Math.toDegrees(ringRot.toDouble()).toFloat(), Offset.Zero) }) {
        drawRect(Color(0xFFD8DCE2), Offset(-1 * S, -L.ro + 2 * S), Size(2 * S, 8 * S))
    }

    clipPath(circle(C, L.ri)) {
        clipPath(circle(C, L.clip)) {
            drawRect(Color(0xFF0C0B0A), Offset(C.x - L.clip, C.y - L.clip), Size(2 * L.clip, 2 * L.clip))
            val f = a / (56 * S)
            val glowR = a * (1.2f + 1.6f * f) + 6 * S
            drawPath(circle(C, glowR), Brush.radialGradient(listOf(Color(0xFFFFB547).copy(alpha = 0.55f + 0.35f * f), Color(0xFFFFAB3C).copy(alpha = 0.22f + 0.25f * f), Color.Transparent), center = C, radius = glowR))
            val rc = max(1.2f * S, a * 0.36f)
            drawPath(circle(C, rc), Brush.radialGradient(listOf(Color(0xFFFFE2A8), Color(0xFFFFB547)), center = C, radius = rc))
            val rot = -PI.toFloat() / 2 + ringRot
            paintBlade(0, a, rot, C, S)
            for (i in 1 until 9) paintBlade(i, a, rot, C, S)
            drawContext.canvas.saveLayer(Rect(C.x - L.clip, C.y - L.clip, C.x + L.clip, C.y + L.clip), Paint())
            paintBlade(0, a, rot, C, S)
            drawPath(bladePath(bladeGeom(1, a, rot, S), C), Color.Black, blendMode = BlendMode.DstOut)
            drawContext.canvas.restore()
        }
    }

    val idx = st.settled
    txt(tm, "LUMEN", L.edge, L.edge, 13f, Color(0xFF8A8A8A), FontWeight.SemiBold)
    txt(tm, "Aperture", L.edge, L.bh - L.edge, 32f, Color(0xFFE8E6E1), FontWeight.Medium, "bl")
    txt(tm, "N\u{00BA} 021", L.bw - L.edge, L.bh - L.edge, 13f, Color(0xFF8A8A8A), anchor = "br")
    drawCircle(Color(0xFF4B4E54), 4f, Offset(L.edge + 118 + 4, L.bh - L.edge - 11))
    txt(tm, STOPS[idx], L.readX, L.readBase, L.readSize, Color(0xFFE8E6E1), FontWeight.Medium, "bl")
    txt(tm, EVS[idx], L.evX, L.evBase, 13f, Color(0xFF7C8088), anchor = if (L.evRight) "br" else "bl")
    for (i in 0..5) {
        val col = if (i == idx) Color(0xFFE8E6E1) else Color(0xFF6A6E76)
        if (L.horizontal) txt(tm, STOPS[i], L.sx0 + (L.sx1 - L.sx0) * i / 5f, L.sy0, 13f, col, FontWeight.Medium, "cc")
        else txt(tm, STOPS[i], L.sx1, L.sy0 + i * L.sdy, 13f, col, FontWeight.Medium, "cr")
    }
}
