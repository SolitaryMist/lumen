package lumen.frost

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.provider.Settings
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

// Lumen 023 · Frost — a hold-to-confirm button under a thin layer of frost.
// Source only: not compiled, not run on a device.
//
// Landscape body 720×432 (radius 28), portrait body 360×450 (radius 24) when narrow and tall.
// Frost: seeded Voronoi crystal cells drawn on a Canvas. Each cell melts when the heat front from the centre
// passes its crystal threshold, so the frost retreats along crystal boundaries. Hold 1.40 s to unlock; an early
// release refreezes from the outer edge in 0.55 s; after 1.8 s unlocked the frost returns from the four corners.
// Reduced motion (animator duration scale 0): frost thins and returns evenly. Sound is not included in this port.

private enum class FrostPhase { Idle, Holding, Refrost, Unlocked, Reset }

private class FrostCell(val c: Offset, val h: Float, val poly: List<Offset>)

private fun frostHash(x: Int, y: Int, seed: Int): Float {
    var v = x * 374761393 + y * 668265263 + seed * 224682251
    v = (v xor (v ushr 13)) * 1274126177
    v = v xor (v ushr 16)
    return (v.toLong() and 0xffffffffL).toFloat() / 4294967296f
}

private fun frostCells(w: Float, h: Float, cell: Float, seed: Int): List<FrostCell> {
    val cols = ceil(w / cell).toInt() + 2
    val rows = ceil(h / cell).toInt() + 2
    val pts = ArrayList<Offset>()
    for (j in -1 until rows) for (i in -1 until cols) {
        pts.add(Offset((i + 0.15f + 0.7f * frostHash(i, j, seed)) * cell, (j + 0.15f + 0.7f * frostHash(i, j, seed + 77)) * cell))
    }
    val out = ArrayList<FrostCell>()
    for ((n, p) in pts.withIndex()) {
        var poly = listOf(
            Offset(p.x - 2 * cell, p.y - 2 * cell), Offset(p.x + 2 * cell, p.y - 2 * cell),
            Offset(p.x + 2 * cell, p.y + 2 * cell), Offset(p.x - 2 * cell, p.y + 2 * cell)
        )
        for ((m, q) in pts.withIndex()) {
            if (m == n || abs(q.x - p.x) > 3 * cell || abs(q.y - p.y) > 3 * cell) continue
            val dx = q.x - p.x; val dy = q.y - p.y
            val mx = (p.x + q.x) / 2; val my = (p.y + q.y) / 2
            val clipped = ArrayList<Offset>()
            for (k in poly.indices) {
                val a = poly[k]; val b = poly[(k + 1) % poly.size]
                val fa = (a.x - mx) * dx + (a.y - my) * dy
                val fb = (b.x - mx) * dx + (b.y - my) * dy
                if (fa <= 0) clipped.add(a)
                if ((fa <= 0) != (fb <= 0)) { val t = fa / (fa - fb); clipped.add(Offset(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) }
            }
            poly = clipped
            if (poly.isEmpty()) break
        }
        out.add(FrostCell(p, 0.18f + 0.62f * frostHash(n, 3, seed + 5), poly))
    }
    return out
}

private fun frostPath(poly: List<Offset>): Path = Path().apply {
    moveTo(poly[0].x, poly[0].y)
    for (i in 1 until poly.size) lineTo(poly[i].x, poly[i].y)
    close()
}

private fun frostOutline(poly: List<Offset>, w: Float): Path = Path().apply {
    for (i in poly.indices) {
        val a = poly[i]; val b = poly[(i + 1) % poly.size]
        val dx = b.x - a.x; val dy = b.y - a.y
        val len = max(0.001f, hypot(dx, dy))
        val nx = -dy / len * w / 2; val ny = dx / len * w / 2
        moveTo(a.x + nx, a.y + ny); lineTo(b.x + nx, b.y + ny); lineTo(b.x - nx, b.y - ny); lineTo(a.x - nx, a.y - ny); close()
    }
}

private fun frostStep(a: Float, b: Float, x: Float): Float { val c = ((x - a) / (b - a)).coerceIn(0f, 1f); return c * c * (3 - 2 * c) }

@Composable
fun FrostScreen() {
    val context = LocalContext.current
    val reduced = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    var phase by remember { mutableStateOf(FrostPhase.Idle) }
    var holdT by remember { mutableStateOf(0f) }
    var releaseT by remember { mutableStateOf(0f) }
    var resetT by remember { mutableStateOf(0f) }
    var unlockedT by remember { mutableStateOf(0f) }
    var heatAtRelease by remember { mutableStateOf(0f) }
    var amber by remember { mutableStateOf(0f) }
    var held by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        var last = 0L
        while (true) {
            withFrameNanos { now ->
                val dt = if (last == 0L) 0f else min(0.05f, (now - last) / 1e9f)
                last = now
                when (phase) {
                    FrostPhase.Holding -> {
                        holdT += dt; amber += (1 - amber) * min(1f, dt / 0.08f)
                        if (holdT >= 1.4f) { phase = FrostPhase.Unlocked; unlockedT = 0f; held = false }
                    }
                    FrostPhase.Refrost -> {
                        releaseT += dt; amber *= exp(-dt / 0.06f)
                        if (releaseT >= 0.55f) { phase = FrostPhase.Idle; amber = 0f }
                    }
                    FrostPhase.Unlocked -> {
                        unlockedT += dt; amber *= exp(-dt / 0.12f)
                        if (unlockedT >= 1.8f) { phase = FrostPhase.Reset; resetT = 0f }
                    }
                    FrostPhase.Reset -> { resetT += dt; if (resetT >= 1.4f) phase = FrostPhase.Idle }
                    FrostPhase.Idle -> {}
                }
            }
        }
    }

    val heat = when (phase) {
        FrostPhase.Holding -> 1.36f * (holdT / 1.4f).coerceIn(0f, 1f).pow(0.8f)
        FrostPhase.Refrost -> heatAtRelease
        else -> 0f
    }
    val ref = when (phase) {
        FrostPhase.Refrost -> { val r = (releaseT / 0.55f).coerceIn(0f, 1f); r * r * (3 - 2 * r) }
        FrostPhase.Reset -> (resetT / 1.4f).coerceIn(0f, 1f)
        else -> 0f
    }

    BoxWithConstraints(Modifier.fillMaxSize().background(Color(0xFF0B0B0C)), contentAlignment = Alignment.Center) {
        val portrait = maxWidth < 600.dp && maxHeight > maxWidth
        val bw = if (portrait) 360f else 720f
        val bh = if (portrait) 450f else 432f
        val u = if (portrait) min(maxHeight.value * 0.82f / bh, (maxWidth.value - 24f) / bw)
                else min(maxHeight.value * 0.80f / bh, maxWidth.value * 0.92f / bw)
        val edge = if (portrait) 24f else 28f
        val panel = if (portrait) floatArrayOf(18f, 84f, 324f, 262f, 20f) else floatArrayOf(52f, 76f, 616f, 260f, 22f)
        val btn = if (portrait) floatArrayOf(180f - 140.5f, 215f - 59f, 281f, 118f, 26f) else floatArrayOf(190f, 158f, 340f, 96f, 22f)
        val unlocked = phase == FrostPhase.Unlocked

        Box(Modifier.size((bw * u).dp, (bh * u).dp).clip(RoundedCornerShape(((if (portrait) 24f else 28f) * u).dp)).background(Color(0xFF16171A))) {
            Box(
                Modifier.offset((panel[0] * u).dp, (panel[1] * u).dp).size((panel[2] * u).dp, (panel[3] * u).dp)
                    .clip(RoundedCornerShape((panel[4] * u).dp))
                    .background(Brush.verticalGradient(listOf(Color(0xFF13161B), Color(0xFF0E1014))))
            )
            Box(
                Modifier.offset((btn[0] * u).dp, (btn[1] * u).dp).size((btn[2] * u).dp, (btn[3] * u).dp)
                    .clip(RoundedCornerShape((btn[4] * u).dp)).background(Color(0xFF1C1F26))
                    .semantics { contentDescription = if (unlocked) "Unlocked" else "Hold to unlock" }
                    .pointerInput(Unit) {
                        awaitEachGesture {
                            awaitFirstDown()
                            if (phase == FrostPhase.Unlocked) { phase = FrostPhase.Reset; resetT = 0f }
                            else if (phase != FrostPhase.Reset) { held = true; holdT = 0f; phase = FrostPhase.Holding }
                            do { val ev = awaitPointerEvent() } while (ev.changes.any { it.pressed })
                            if (held) {
                                held = false
                                if (phase == FrostPhase.Holding) { heatAtRelease = 1.36f * (holdT / 1.4f).coerceIn(0f, 1f).pow(0.8f); phase = FrostPhase.Refrost; releaseT = 0f }
                            }
                        }
                    }
            ) {
                Canvas(Modifier.fillMaxSize()) {
                    val k = u * density
                    val big = frostCells(size.width, size.height, 24f * k, 0x023)
                    val centre = Offset(size.width / 2, size.height / 2)
                    val far = hypot(size.width / 2, size.height / 2)
                    if (amber > 0.01f) {
                        drawCircle(
                            Brush.radialGradient(listOf(Color(0xFFFFB547).copy(alpha = 0.34f * amber), Color.Transparent), centre, 40f * k),
                            radius = 40f * k, center = centre
                        )
                    }
                    for (cell in big) {
                        if (cell.poly.size < 3) continue
                        val dist = hypot(cell.c.x - centre.x, cell.c.y - centre.y) / far
                        val melt: Float = when (phase) {
                            FrostPhase.Unlocked -> 1f
                            FrostPhase.Refrost -> {
                                if (reduced) frostStep(cell.h - 0.14f, cell.h + 0.04f, heat - dist * 1.02f) * (1 - ref)
                                else {
                                    val m2 = frostStep(cell.h - 0.14f, cell.h + 0.04f, heat - dist * 1.02f)
                                    val front = (1 - ref) * 1.2f - 0.12f
                                    val again = frostStep(front - 0.07f, front + 0.12f, (1 - dist) + 0.16f * (cell.h - 0.5f))
                                    val veil = frostStep(0f, 0.55f, ref) * (0.62f + 0.2f * cell.h)
                                    m2 * again * (1 - veil)
                                }
                            }
                            FrostPhase.Reset -> {
                                if (reduced) 1 - ref
                                else {
                                    val fromCorner = hypot(size.width / 2 - abs(cell.c.x - centre.x), size.height / 2 - abs(cell.c.y - centre.y)) / far
                                    val fr = frostStep(cell.h * 0.3f - 0.16f, cell.h * 0.3f + 0.2f, ref * 1.35f - fromCorner)
                                    val veil = frostStep(0f, 0.28f, ref) * (1 - frostStep(0.62f, 1f, ref)) * (0.5f + 0.22f * cell.h)
                                    (1 - fr) * (1 - veil)
                                }
                            }
                            else -> if (reduced) frostStep(0f, 1f, (heat / 1.36f) * 1.25f - 0.12f - 0.18f * cell.h)
                                    else frostStep(cell.h - 0.14f, cell.h + 0.04f, heat - dist * 1.02f)
                        }
                        val frost = 1 - melt
                        if (frost <= 0.01f) continue
                        val col = Color(0xFFD8E4F2).copy(alpha = (0.38f + 0.2f * cell.h) * frost)
                        drawPath(frostPath(cell.poly), col)
                        drawPath(frostOutline(cell.poly, 0.8f * k), Color.White.copy(alpha = 0.22f * frost))
                    }
                }
                Text(
                    if (unlocked) "UNLOCKED" else "HOLD TO UNLOCK",
                    color = Color(0xFFE8E6E1), fontSize = (15f * u).sp, fontWeight = FontWeight.Medium, letterSpacing = (1.2f * u).sp,
                    modifier = Modifier.align(Alignment.Center).offset(x = (12f * u).dp)
                )
            }
            Text("LUMEN", color = Color(0xFF8A8A8A), fontSize = (13f * u).sp, fontWeight = FontWeight.SemiBold, letterSpacing = (1.5f * u).sp,
                modifier = Modifier.offset((edge * u).dp, (edge * u).dp))
            Text("Frost", color = Color(0xFFE8E6E1), fontSize = (max(22f, 32f * u)).sp, fontWeight = FontWeight.Medium,
                modifier = Modifier.align(Alignment.BottomStart).offset((edge * u).dp, -(edge * u).dp))
            Text("Nº 023", color = Color(0xFF8A8A8A), fontSize = (13f * u).sp,
                modifier = Modifier.align(Alignment.BottomEnd).offset(-(edge * u).dp, -(edge * u).dp))
        }
    }
}
