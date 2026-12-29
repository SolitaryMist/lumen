package dev.lumen.pieces.portal

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Lumen 029 · Portal — Jetpack Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Matches the 029 polish spec:
// - Podcast episode screen (Slow Hours · Episode 12, Hosted by Mara Lin, 18:24 / 48:00)
// - Four dock sheets: Queue, Save, Download, Share
// - Opaque #18181B sheet, 28dp radius, 56dp option rows
// - Warm-white #F3F1EC confirm CTA (#111113 ink), single #FFB547 check circle
// - Curved funnel silhouette (lead 0.55, Bezier handles 0.15/0.92, 1px 10% white contour)
// - Open/close spring: stiffness 140f, dampingRatio 0.93f; recoil: 380f, 0.67f

enum class PortalDockKey(val label: String, val title: String, val confirm: String, val done: String, val anchorRatio: Float, val options: List<Pair<String, String>>) {
    Queue("Queue", "Add to Queue", "Add", "Added", 0.24f, listOf("Play Next" to "Starts after this episode", "Play Last" to "Added to end of Up Next", "Replace Queue" to "Clear 4 queued episodes")),
    Save("Save", "Save Episode", "Save", "Saved", 0.41f, listOf("Favorites" to "14 episodes", "Commute" to "6 episodes", "Weekend" to "9 episodes")),
    Download("Download", "Download", "Download", "Downloading", 0.59f, listOf("Standard · 32 MB" to "128 kbps · AAC", "High · 64 MB" to "256 kbps · AAC", "Audio Only" to "Compact · 18 MB")),
    Share("Share", "Share", "Share", "Link Ready", 0.76f, listOf("Copy Link" to "Anyone with the link can listen", "Start at 18:24" to "Jump straight to this moment", "Send to a Friend" to "Private episode link")),
}

private fun ease(t: Float): Float {
    val c = t.coerceIn(0f, 1f)
    return c * c * (3f - 2f * c)
}

private fun bez(a: Float, b: Float, t: Float, c1: Float, c2: Float): Float {
    val mt = 1f - t
    return mt * mt * mt * a + 3f * mt * mt * t * c1 + 3f * mt * t * t * c2 + t * t * t * b
}

private fun buildFunnelPath(size: Size, progress: Float, anchorXRatio: Float): Path {
    val s = 1f - progress.coerceIn(0f, 1f)
    val lead = 0.55f
    val ix0 = size.width * anchorXRatio - 42f
    val ix1 = size.width * anchorXRatio + 42f
    val iyTop = size.height + 40f
    val iyBot = size.height + 92f
    val steps = 24
    val lxList = FloatArray(steps + 1)
    val rxList = FloatArray(steps + 1)
    val yList = FloatArray(steps + 1)
    for (j in 0..steps) {
        val v = j.toFloat() / steps
        val tv = (s * (1f + lead) - (1f - v) * lead).coerceIn(0f, 1f)
        val e = ease(tv)
        yList[j] = (v * size.height) * (1f - e) + (iyTop + (iyBot - iyTop) * v) * e
        lxList[j] = bez(0f, ix0, e, ix0 * 0.15f, ix0 * 0.92f)
        rxList[j] = bez(size.width, ix1, e, size.width + (ix1 - size.width) * 0.15f, size.width + (ix1 - size.width) * 0.92f)
    }
    return Path().apply {
        moveTo(lxList[0], yList[0])
        for (j in 0..steps) lineTo(rxList[j], yList[j])
        for (j in steps downTo 0) lineTo(lxList[j], yList[j])
        close()
    }
}

private class FunnelShape(private val progress: Float, private val anchorXRatio: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Generic(buildFunnelPath(size, progress, anchorXRatio))
}

private data class PortalRecordingFrame(
    val progress: Float,
    val key: PortalDockKey,
    val selected: Int,
    val opening: Boolean
)

// Deterministic 7.5-second recording loop, with one pre-roll cycle.
private fun portalRecordingFrame(time: Double): PortalRecordingFrame {
    val dt = 1.0 / 240.0
    val count = kotlin.math.round((7.5 + time.coerceAtLeast(0.0)) / dt).toInt()
    var p = 0.0
    var v = 0.0
    var target = 0.0
    var key = PortalDockKey.Save
    var selected = 0
    var catchPending = false
    var previousCycle = -1
    var previous = -1.0
    for (i in 1..count) {
        val sim = i * dt
        val cycle = kotlin.math.floor(sim / 7.5).toInt()
        val u = sim - cycle * 7.5
        val before = if (cycle == previousCycle) previous else -0.000001
        previousCycle = cycle
        previous = u
        fun crossed(mark: Double) = before < mark && u >= mark
        if (crossed(0.80)) selected = 1
        if (u >= 1.30 && u < 1.85) {
            val t = ((u - 1.30) / 0.55).coerceIn(0.0, 1.0)
            p = 1.0 - 0.45 * t * t * (3.0 - 2.0 * t)
            v = 0.0
        } else {
            if (crossed(1.85)) target = 1.0
            if (crossed(3.40)) { target = 0.0; catchPending = true }
            if (catchPending && p <= 0.40) { target = 1.0; catchPending = false }
            if (crossed(4.90)) target = 0.0
            if (crossed(5.60)) { key = PortalDockKey.Share; target = 1.0 }
            if (crossed(6.40)) target = 0.0
            if (crossed(7.38)) { key = PortalDockKey.Save; selected = 0; target = 1.0 }
            val steps = kotlin.math.ceil(dt / 0.004).toInt()
            val h = dt / steps
            repeat(steps) {
                v += (-140.0 * (p - target) - 22.0 * v) * h
                p += v * h
            }
            if (kotlin.math.abs(p - target) < 0.0015 && kotlin.math.abs(v) < 0.02) {
                p = target
                v = 0.0
            }
        }
    }
    return PortalRecordingFrame(p.toFloat(), key, selected, target == 1.0)
}

@Composable
fun PortalScreen(
    modifier: Modifier = Modifier,
    recTime: Double? = null
) {
    val context = LocalContext.current
    val reduced = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val scope = rememberCoroutineScope()
    val progress = remember { Animatable(if (recTime != null) portalRecordingFrame(recTime).progress else 0f) }
    val recoil = remember { Animatable(1f) }
    var activeKey by remember { mutableStateOf(PortalDockKey.Save) }
    var isOpening by remember { mutableStateOf(false) }
    var confirmed by remember { mutableStateOf(false) }
    val selected = remember { mutableStateMapOf(PortalDockKey.Queue to 0, PortalDockKey.Save to 0, PortalDockKey.Download to 0, PortalDockKey.Share to 0) }

    val bgOuter = Color(0xFF0A0A0B)
    val bgDevice = Color(0xFF070708)
    val sheetBg = Color(0xFF18181B)
    val ink = Color(0xFFF3F1EC)
    val muted = Color(0xFF62615D)
    val amber = Color(0xFFFFB547)
    val sheetSpring = spring<Float>(dampingRatio = 0.93f, stiffness = 140f)
    val recoilSpring = spring<Float>(dampingRatio = 0.67f, stiffness = 380f)

    fun pulse() {
        if (reduced) return
        scope.launch {
            recoil.animateTo(0.88f, recoilSpring)
            recoil.animateTo(1f, recoilSpring)
        }
    }

    fun open(key: PortalDockKey) {
        activeKey = key
        isOpening = true
        pulse()
        scope.launch { progress.animateTo(1f, sheetSpring) }
    }

    fun close() {
        isOpening = false
        scope.launch {
            progress.animateTo(0f, sheetSpring)
            pulse()
        }
    }

    LaunchedEffect(recTime) {
        if (recTime != null) {
            val frame = portalRecordingFrame(recTime)
            activeKey = frame.key
            isOpening = frame.opening
            PortalDockKey.entries.forEach { selected[it] = if (it == PortalDockKey.Save) frame.selected else 0 }
            confirmed = false
            progress.snapTo(frame.progress)
            recoil.snapTo(1f)
        }
    }

    Box(modifier = modifier.fillMaxSize().background(bgOuter), contentAlignment = Alignment.Center) {
        Box(
            modifier = Modifier
                .size(width = 376.dp, height = 740.dp)
                .clip(RoundedCornerShape(44.dp))
                .background(bgDevice)
                .border(1.dp, Color.White.copy(alpha = 0.085f), RoundedCornerShape(44.dp))
        ) {
            // Podcast episode content
            Column(
                modifier = Modifier.fillMaxSize().padding(top = 52.dp, start = 20.dp, end = 20.dp).graphicsLayer {
                    val d = if (reduced) 0f else ease(progress.value)
                    scaleX = 1f - 0.035f * d
                    scaleY = 1f - 0.035f * d
                    alpha = 1f - 0.22f * d
                },
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column {
                        Text("PODCAST · EPISODE 12", color = muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        Text("Slow Hours", color = ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Text("48 min", color = Color(0xFF9A9893), fontSize = 11.5.sp)
                }
                Column(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color.White.copy(alpha = 0.03f)).border(1.dp, Color.White.copy(alpha = 0.07f), RoundedCornerShape(20.dp)).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("The Long Way Home", color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                            Text("Hosted by Mara Lin", color = muted, fontSize = 11.5.sp)
                        }
                        Text("18:24 / 48:00", color = Color(0xFF9A9893), fontSize = 12.sp)
                    }
                    Box(Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(6.dp)).background(Color.White.copy(alpha = 0.05f)))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("1.0×", color = muted, fontSize = 11.sp)
                        Text("Sleep 30m", color = muted, fontSize = 11.sp)
                        Text("Chapters 6", color = muted, fontSize = 11.sp)
                    }
                }
                Text("UP NEXT", color = muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                listOf("The Quiet Room" to "Episode 13 · 41 min", "Paper Cities" to "Episode 14 · 52 min", "Night Shift" to "Episode 15 · 37 min", "Open Water" to "Episode 16 · 45 min").forEach { (title, sub) ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Text(title, color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(sub, color = muted, fontSize = 12.sp)
                    }
                }
            }

            // Scrim
            if (progress.value > 0.005f) {
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.58f * ease(progress.value))).clickable { close() })
            }

            // Funnel sheet
            if (progress.value > 0.005f) {
                val funnelShape = FunnelShape(if (reduced) 1f else progress.value, activeKey.anchorRatio)
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(start = 12.dp, end = 12.dp, bottom = 98.dp)
                        .fillMaxWidth()
                        .graphicsLayer {
                            translationY = if (reduced) (1f - progress.value) * 12f else 0f
                            alpha = (progress.value / 0.14f).coerceIn(0f, 1f)
                        }
                        .clip(funnelShape)
                        .background(sheetBg)
                        .pointerInput(activeKey) {
                            detectVerticalDragGestures(
                                onDragEnd = {
                                    if (progress.value < 0.5f) close() else open(activeKey)
                                },
                                onVerticalDrag = { _, dragAmount ->
                                    scope.launch { progress.snapTo((progress.value - dragAmount / 320f).coerceIn(0f, 1.04f)) }
                                }
                            )
                        }
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(Modifier.align(Alignment.CenterHorizontally).size(36.dp, 5.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.18f)))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column {
                                Text("SLOW HOURS · EP. 12", color = muted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                Text(activeKey.title, color = ink, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Box(Modifier.size(28.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.07f)).clickable { close() }, contentAlignment = Alignment.Center) {
                                Text("×", color = Color(0xFFB9B7B1), fontSize = 14.sp)
                            }
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            activeKey.options.forEachIndexed { idx, (name, sub) ->
                                val isSelected = (selected[activeKey] ?: 0) == idx
                                Row(
                                    modifier = Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.035f)).clickable { selected[activeKey] = idx }.padding(horizontal = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column {
                                        Text(name, color = ink, fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
                                        Text(sub, color = muted, fontSize = 12.sp)
                                    }
                                    Box(
                                        modifier = Modifier.size(20.dp).clip(CircleShape).background(if (isSelected) amber else Color.Transparent).border(1.5.dp, if (isSelected) amber else Color.White.copy(alpha = 0.2f), CircleShape),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        if (isSelected) Text("✓", color = Color(0xFF1A1206), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                        Box(
                            modifier = Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(16.dp)).background(ink).clickable {
                                confirmed = true
                                scope.launch {
                                    delay(500)
                                    confirmed = false
                                    close()
                                }
                            },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(if (confirmed) activeKey.done else activeKey.confirm, color = Color(0xFF111113), fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    // 1px funnel edge contour
                    Canvas(Modifier.matchParentSize()) {
                        drawPath(buildFunnelPath(size, if (reduced) 1f else progress.value, activeKey.anchorRatio), color = Color.White.copy(alpha = 0.10f), style = Stroke(width = 1f))
                    }
                }
            }

            // Floating bottom dock
            Row(
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 22.dp).clip(RoundedCornerShape(26.dp)).background(sheetBg.copy(alpha = 0.92f)).border(1.dp, Color.White.copy(alpha = 0.09f), RoundedCornerShape(26.dp)).padding(7.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                PortalDockKey.entries.forEach { key ->
                    Box(
                        modifier = Modifier.size(52.dp).clip(RoundedCornerShape(19.dp)).background(if (activeKey == key && progress.value > 0.5f) Color.White.copy(alpha = 0.1f) else Color.Transparent).clickable { open(key) }.graphicsLayer {
                            val sc = if (activeKey == key) recoil.value else 1f
                            scaleX = sc; scaleY = sc
                        },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(key.label.take(1), color = ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }
}
