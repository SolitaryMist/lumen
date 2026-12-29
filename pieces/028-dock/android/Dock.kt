package dev.lumen.pieces.dock

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.pow

// Lumen 028 · Dock — Jetpack Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Liquid-glass bottom dock for a music app: nav capsule with four tabs plus a detachable
// mini-player capsule that expands into a 192dp Now Playing card while the nav recedes.
// Spring mapping (stiffness/damping -> Compose spring):
//   lens 220/24, expand 210/25, press 420/30. Compose springs use stiffness and dampingRatio:
//   dampingRatio = c / (2 * sqrt(k)).
// Page switch: old page fades out in 100 ms, new page waits 80 ms then fades in over 180 ms.

private data class Track(val title: String, val artist: String, val duration: String, val art: Int)

private val Ink = Color(0xFFF2EFEA)
private val Sub = Color(0xFF9A968F)
private val Amber = Color(0xFFFFB547)
private val Ground = Color(0xFF0B0B0C)
private val ArtColors = listOf(
    listOf(Color(0xFF3A2418), Color(0xFFB8693A)),
    listOf(Color(0xFF1B2230), Color(0xFF4C5E7A)),
    listOf(Color(0xFF2B211C), Color(0xFF8A6A52)),
    listOf(Color(0xFF33170F), Color(0xFFA8432A)),
    listOf(Color(0xFF26221E), Color(0xFFC9A36A)),
    listOf(Color(0xFF1E1A17), Color(0xFF6B5647)),
)
private val Tracks = listOf(
    Track("Amber Static", "Halden Grey", "3:42", 0),
    Track("Low Tide Radio", "Mira Solenne", "4:08", 1),
    Track("Paper Satellites", "Orrin Vale", "2:57", 2),
    Track("Nightshift Lines", "Kite & Lumen", "5:11", 3),
    Track("Slow Copper", "Juno Ardent", "3:26", 4),
    Track("Glasshouse", "Thessaly", "4:33", 5),
    Track("Northern Rooms", "Halden Grey", "3:15", 2),
    Track("Velvet Circuit", "Mira Solenne", "3:58", 0),
)
private val Tabs = listOf("Listen", "Library", "Radio", "Search")

private fun ratio(k: Float, c: Float) = c / (2f * kotlin.math.sqrt(k))

@Composable
fun DockScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val reduceMotion = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val scope = rememberCoroutineScope()
    var tab by remember { mutableIntStateOf(0) }
    var trackIdx by remember { mutableIntStateOf(0) }
    var playing by remember { mutableStateOf(true) }
    var expanded by remember { mutableStateOf(false) }
    val lens = remember { Animatable(0f) }
    val expand = remember { Animatable(0f) }
    val lensSpec = spring<Float>(dampingRatio = ratio(220f, 24f), stiffness = 220f)
    val expandSpec = spring<Float>(dampingRatio = ratio(210f, 25f), stiffness = 210f)

    fun select(i: Int) {
        if (i == tab) return
        tab = i
        scope.launch {
            if (reduceMotion) lens.animateTo(i.toFloat(), androidx.compose.animation.core.tween(160))
            else lens.animateTo(i.toFloat(), lensSpec)
        }
    }
    fun setExpanded(v: Boolean) {
        expanded = v
        scope.launch {
            if (reduceMotion) expand.animateTo(if (v) 1f else 0f, androidx.compose.animation.core.tween(160))
            else expand.animateTo(if (v) 1f else 0f, expandSpec)
        }
    }

    Box(modifier.fillMaxSize().background(Color(0xFF0A0A0B)), contentAlignment = Alignment.Center) {
        Box(
            Modifier.widthIn(max = 390.dp).fillMaxSize()
                .clip(RoundedCornerShape(46.dp))
                .background(Ground)
                .border(1.dp, Color.White.copy(alpha = 0.085f), RoundedCornerShape(46.dp))
        ) {
            Page(tab)
            Box(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(158.dp)
                    .background(Brush.verticalGradient(listOf(Ground.copy(alpha = 0f), Ground.copy(alpha = 0.35f), Ground.copy(alpha = 0.6f))))
            )
            DockBar(
                tab = tab, lens = lens.value, expand = expand.value, track = Tracks[trackIdx], playing = playing,
                onSelect = { select(it) },
                onExpand = { setExpanded(it) },
                onToggle = { playing = !playing },
                onTrack = { d -> trackIdx = (trackIdx + d + Tracks.size) % Tracks.size },
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }
}

@Composable
private fun Page(tab: Int) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Spacer(Modifier.height(56.dp))
        Text(listOf("SATURDAY EVENING", "YOUR COLLECTION", "LIVE STATIONS", "FIND ANYTHING")[tab], color = Sub, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        Text(listOf("Listen Now", "Library", "Radio", "Search")[tab], color = Ink, fontSize = 32.sp, fontWeight = FontWeight.Bold)
        when (tab) {
            2 -> {
                val names = listOf("Late Signals", "Warm Static", "Copper FM", "Low Orbit")
                names.forEachIndexed { i, n ->
                    val art = (i + 1) % 6
                    Row(
                        Modifier.fillMaxWidth().height(104.dp).clip(RoundedCornerShape(18.dp))
                            .background(Brush.linearGradient(listOf(ArtColors[art][1].copy(alpha = 0.35f), ArtColors[art][0].copy(alpha = 0.35f))))
                            .padding(horizontal = 18.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(n, color = Ink, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Art(art, Modifier.size(72.dp).clip(RoundedCornerShape(12.dp)))
                    }
                }
            }
            3 -> {
                val cats = listOf("Late Night", "Focus", "Warm Up", "Commute", "Acoustic", "Instrumental", "Live", "Chill")
                val arts = listOf(0, 4, 3, 1, 2, 5, 3, 0)
                cats.chunked(2).forEachIndexed { row, pair ->
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        pair.forEachIndexed { col, c ->
                            val art = arts[row * 2 + col]
                            Row(
                                Modifier.weight(1f).height(80.dp).clip(RoundedCornerShape(14.dp))
                                    .background(ArtColors[art][1].copy(alpha = 0.35f)).padding(horizontal = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(c, color = Ink, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                Art(art, Modifier.size(56.dp).clip(RoundedCornerShape(10.dp)))
                            }
                        }
                    }
                }
            }
            else -> Tracks.forEach { t ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Art(t.art, Modifier.size(50.dp).clip(RoundedCornerShape(8.dp)))
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(t.title, color = Ink, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                        Text(t.artist, color = Sub, fontSize = 13.sp)
                    }
                    Text(t.duration, color = Sub.copy(alpha = 0.7f), fontSize = 12.5.sp)
                }
            }
        }
        Spacer(Modifier.height(176.dp))
    }
}

@Composable
private fun Art(i: Int, modifier: Modifier) {
    Box(modifier.background(Brush.linearGradient(ArtColors[i % 6])))
}

@Composable
private fun Glass(radius: Float, expandedFill: Float, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(radius.dp)
    Box(
        modifier.clip(shape)
            .background(Color(0xFF121211).copy(alpha = 0.42f + 0.52f * expandedFill))
            .border(1.dp, Color.White.copy(alpha = 0.22f), shape)
    )
}

@Composable
private fun DockBar(
    tab: Int, lens: Float, expand: Float, track: Track, playing: Boolean,
    onSelect: (Int) -> Unit, onExpand: (Boolean) -> Unit, onToggle: () -> Unit, onTrack: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val e = expand.coerceIn(0f, 1f)
    val navA = 1f - dockSmooth(0f, 0.18f, e)
    val merge = dockSmooth(0.15f, 0.6f, e)
    val goo = 6f + 16f * dockSmooth(0f, 0.2f, e) * (1f - dockSmooth(0.75f, 1f, e))
    Box(modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 22.dp).height(192.dp)) {
        // The connecting bridge appears only during expansion and collapse.
        androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
            val blend = (goo - 6f) / 16f
            if (blend > 0.001f) {
                val initialW = size.width * 0.58f
                val playerW = size.width * (0.40f + 0.60f * e)
                val playerX = size.width - playerW
                val playerY = size.height - (64f + 128f * e).dp.toPx() / 2f
                val navW = initialW + (playerW * 0.9f - initialW) * merge
                val navCenterX = initialW / 2f + (playerX + playerW / 2f - initialW / 2f) * merge
                val navRight = navCenterX + navW / 2f
                val navY = size.height - 32.dp.toPx() + (playerY - (size.height - 32.dp.toPx())) * merge
                val x1 = navRight - 8.dp.toPx()
                val x2 = maxOf(x1, playerX + 12.dp.toPx(), navRight + 16.dp.toPx())
                val y2 = playerY + (navY - playerY) * 0.7f * dockSmooth(0.1f, 0.6f, e)
                val half = (22f * blend + 4f).dp.toPx()
                val mid = (x1 + x2) / 2f
                val midY = (navY + y2) / 2f
                val path = androidx.compose.ui.graphics.Path().apply {
                    moveTo(x1, navY - half)
                    quadraticTo(mid, midY - 12f * blend * density, x2, y2 - half)
                    lineTo(x2, y2 + half)
                    quadraticTo(mid, midY + 12f * blend * density, x1, navY + half)
                    close()
                }
                drawPath(path, Color(0xFF191917).copy(alpha = 0.85f * blend * (1f - merge)))
            }
        }

        // Nav capsule
        Box(
            Modifier.align(Alignment.BottomStart).fillMaxWidth(0.58f).height(64.dp)
                .graphicsLayer {
                    val parentW = size.width / 0.58f
                    val playerW = parentW * (0.40f + 0.60f * e)
                    val playerH = (64f + 128f * e).dp.toPx()
                    scaleX = (size.width + (playerW * 0.9f - size.width) * merge) / size.width
                    scaleY = (size.height + (playerH * 0.9f - size.height) * merge) / size.height
                    translationX = (parentW - playerW / 2f - size.width / 2f) * merge
                    translationY = -(playerH - size.height) / 2f * merge
                }
                .clip(RoundedCornerShape(32.dp))
        ) {
            Glass(32f, 0f, Modifier.fillMaxSize())
            Row(Modifier.fillMaxSize().alpha(navA)) {
                Tabs.forEachIndexed { i, name ->
                    Column(
                        Modifier.weight(1f).fillMaxSize().clickable { onSelect(i) },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        val selected = i == tab
                        val inside = kotlin.math.abs(lens - i) < 0.5f
                        Text(name.take(1), color = if (selected) Ink else Ink.copy(alpha = 0.64f), fontSize = if (inside) 20.sp else 18.sp)
                        Text(name, color = if (selected) Ink else Ink.copy(alpha = 0.66f), fontSize = if (inside) 11.3.sp else 10.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium)
                    }
                }
            }
            // Selection lens
            Box(
                Modifier.align(Alignment.CenterStart)
                    .alpha(navA)
                    .offset(x = (lens * 52f + 3f).dp)
                    .size(width = 48.dp, height = 54.dp)
                    .border(1.dp, Color.White.copy(alpha = 0.28f), RoundedCornerShape(27.dp))
                    .background(Color.White.copy(alpha = 0.07f), RoundedCornerShape(27.dp))
            )
        }

        // Player capsule -> card
        val miniW = 150f
        Box(
            Modifier.align(Alignment.BottomEnd)
                .fillMaxWidth(0.40f + 0.60f * e)
                .height((64f + (192f - 64f) * e).dp)
                .clip(RoundedCornerShape((32f - 2f * e).dp))
                .pointerInput(Unit) {
                    detectVerticalDragGestures { _, dy -> if (dy < -6) onExpand(true) else if (dy > 6) onExpand(false) }
                }
                .pointerInput(Unit) { detectTapGestures { onExpand(expand < 0.5f) } }
        ) {
            Glass(32f - 2f * e, e, Modifier.fillMaxSize())
            val artS = 40f + 24f * e
            Art(track.art, Modifier.offset(x = (12f + 6f * e).dp, y = (12f + 16f * e).dp).size(artS.dp).clip(RoundedCornerShape((9f + 3f * e).dp)))
            Column(Modifier.offset(x = (60f + 38f * e).dp, y = (14f + 26f * e).dp)) {
                Text(track.title, color = Ink, fontSize = (12f + 5f * e).sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                Text(track.artist, color = Sub, fontSize = (10.5f + 3f * e).sp, maxLines = 1)
            }
            if (e > 0.001f) {
                Box(
                    Modifier.align(Alignment.TopCenter)
                        .offset(y = 10.dp)
                        .size(width = 36.dp, height = 4.5.dp)
                        .alpha(((e - 0.35f) / 0.5f).coerceIn(0f, 1f))
                        .background(Color.White.copy(alpha = 0.28f), CircleShape)
                )
            }
            if (e > 0.85f) {
                val rest = ((e - 0.85f) / 0.15f).coerceIn(0f, 1f)
                val progressY = 12f + 16f * e + artS + 24f
                Box(Modifier.fillMaxSize().alpha(rest)) {
                    Box(
                        Modifier.align(Alignment.TopCenter)
                            .padding(horizontal = 20.dp)
                            .offset(y = (progressY - 2f).dp)
                            .fillMaxWidth().height(4.dp)
                            .background(Color.White.copy(alpha = 0.14f), CircleShape)
                    ) {
                        Box(Modifier.fillMaxWidth(0.36f).height(4.dp).background(Amber, CircleShape))
                    }
                    Row(
                        Modifier.align(Alignment.TopCenter).fillMaxWidth()
                            .padding(horizontal = 20.dp)
                            .offset(y = (progressY + 40f - 22f).dp)
                            .height(44.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("◀◀", color = Ink, modifier = Modifier.clickable { onTrack(-1) }.padding(12.dp))
                        Box(Modifier.size(44.dp).background(Ink, CircleShape).clickable { onToggle() }, contentAlignment = Alignment.Center) {
                            Text(if (playing) "❚❚" else "▶", color = Color(0xFF111113), fontSize = 16.sp)
                        }
                        Text("▶▶", color = Ink, modifier = Modifier.clickable { onTrack(1) }.padding(12.dp))
                    }
                }
            }
        }
    }
}

private fun dockSmooth(a: Float, b: Float, v: Float): Float {
    val u = ((v - a) / (b - a)).coerceIn(0f, 1f)
    return u * u * (3f - 2f * u)
}
