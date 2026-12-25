// Lumen 025 — Deck (Jetpack Compose)
// Stacked cards that expand in place and pull back mid motion.
// Source only: not compiled, not run on a device or emulator.

package com.lumen.pieces.deck

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.hypot

data class DeckTrack(val number: String, val name: String, val duration: String)

data class DeckCardData(
    val id: String,
    val indexLabel: String,
    val eyebrow: String,
    val title: String,
    val artist: String,
    val duration: String,
    val edition: String,
    val ambientCore: Color,
    val initialProgress: Float,
    val tracks: List<DeckTrack>,
)

private val AmberAccent = Color(0xFFFFB547)
private val WarmWhite = Color(0xFFF4F2EE)
private val DeepInk = Color(0xFF111216)

private val SampleCards = listOf(
    DeckCardData(
        id = "amber-meridian",
        indexLabel = "01 / 05",
        eyebrow = "AMBIENT · MODULAR",
        title = "Amber Meridian",
        artist = "Kaito Mori",
        duration = "42:18",
        edition = "ECM · 24-BIT",
        ambientCore = Color(0xFFFFB547),
        initialProgress = 0.34f,
        tracks = listOf(
            DeckTrack("01", "Solstice Harmonics", "04:28"),
            DeckTrack("02", "Brass & Tape Loop II", "05:14"),
            DeckTrack("03", "Warm Meridian", "04:02"),
            DeckTrack("04", "Quiet Dusk Study", "04:55"),
        ),
    ),
    DeckCardData(
        id = "quiet-architecture",
        indexLabel = "02 / 05",
        eyebrow = "DESIGN PODCAST · EP. 14",
        title = "Quiet Architecture",
        artist = "Sora & Lin",
        duration = "38:04",
        edition = "STEREO · 48KHZ",
        ambientCore = Color(0xFFB0BED0),
        initialProgress = 0.22f,
        tracks = listOf(
            DeckTrack("01", "Spaces Between Frames", "08:02"),
            DeckTrack("02", "Tactile Physics in UI", "10:15"),
            DeckTrack("03", "Why Springs Beat Curves", "08:58"),
            DeckTrack("04", "Restraint & Light", "10:49"),
        ),
    ),
    DeckCardData(
        id = "cobalt-nocturne",
        indexLabel = "03 / 05",
        eyebrow = "FELT PIANO · TAPE",
        title = "Cobalt Nocturne",
        artist = "Nadia Vesper",
        duration = "34:50",
        edition = "ANALOG MASTER",
        ambientCore = Color(0xFF487ED4),
        initialProgress = 0.48f,
        tracks = listOf(
            DeckTrack("01", "Blue Hour Prelude", "03:44"),
            DeckTrack("02", "Felt Hammers in Rain", "04:46"),
            DeckTrack("03", "Nocturne in Fourths", "05:12"),
            DeckTrack("04", "Ivory Afterimage", "04:18"),
        ),
    ),
)

@Composable
fun DeckStudy(
    modifier: Modifier = Modifier,
    reducedMotion: Boolean = false,
) {
    val scope = rememberCoroutineScope()
    var order by remember { mutableStateOf(SampleCards.indices.toList()) }
    var isExpanded by remember { mutableStateOf(false) }
    var isPlaying by remember { mutableStateOf(false) }
    var activeTrack by remember { mutableStateOf(0) }

    val dragX = remember { Animatable(0f) }
    val dragY = remember { Animatable(0f) }
    val expandSpec = spring<Float>(dampingRatio = 0.88f, stiffness = 320f)
    val stackSpec = spring<Float>(dampingRatio = 0.84f, stiffness = 300f)

    val expandProgress by animateFloatAsState(
        targetValue = if (isExpanded) 1f else 0f,
        animationSpec = expandSpec,
        label = "expand",
    )

    val frontCard = SampleCards[order.first()]

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF0A0B0D))
            .background(
                Brush.radialGradient(
                    0.0f to frontCard.ambientCore.copy(alpha = 0.18f),
                    0.6f to frontCard.ambientCore.copy(alpha = 0.06f),
                    1.0f to Color.Transparent,
                )
            ),
        contentAlignment = Alignment.Center,
    ) {
        val dragProg = (hypot(dragX.value, dragY.value * 0.6f) / 108f).coerceIn(0f, 1f)

        order.asReversed().forEach { cardIdx ->
            val slot = order.indexOf(cardIdx)
            val card = SampleCards[cardIdx]
            val isFront = slot == 0
            val depth = if (isFront) 0f else (slot - dragProg).coerceAtLeast(0f)

            val scale = (1f - depth * 0.06f - (if (isFront) 0f else expandProgress * 0.055f)).coerceAtLeast(0.74f)
            val protrudeDp = if (depth <= 1f) depth * 14f else 14f + (depth - 1f) * 12f
            val restOpacity = when {
                isFront -> 1f
                depth <= 1f -> 1f - 0.14f * depth
                depth <= 2f -> 0.86f - 0.24f * (depth - 1f)
                else -> 0f
            }
            val opacity = if (isFront) 1f else restOpacity * (1f - expandProgress * 0.88f)

            val surfaceColor = when (slot) {
                1 -> Color(0xFF181A22)
                2 -> Color(0xFF13151B)
                else -> Color(0xFF15171C)
            }
            val edgeAlpha = when (slot) {
                0 -> 0.14f
                1 -> 0.09f
                else -> 0.06f
            }

            val cardWidth by animateDpAsState(
                targetValue = if (isFront && isExpanded) 500.dp else 348.dp,
                animationSpec = spring(dampingRatio = 0.88f, stiffness = 320f),
                label = "cardW",
            )
            val cardHeight by animateDpAsState(
                targetValue = if (isFront && isExpanded) 572.dp else 448.dp,
                animationSpec = spring(dampingRatio = 0.88f, stiffness = 320f),
                label = "cardH",
            )

            Box(
                modifier = Modifier
                    .width(cardWidth)
                    .height(cardHeight)
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                        translationX = if (isFront) dragX.value else 0f
                        translationY = (if (isFront) dragY.value else 0f) + protrudeDp.dp.toPx()
                        rotationZ = if (isFront && !isExpanded && !reducedMotion) (dragX.value * 0.044f).coerceIn(-16f, 16f) else 0f
                        alpha = opacity
                    }
                    .clip(RoundedCornerShape(if (isExpanded && isFront) 28.dp else 24.dp))
                    .background(surfaceColor)
                    .border(1.dp, Color.White.copy(alpha = edgeAlpha), RoundedCornerShape(if (isExpanded && isFront) 28.dp else 24.dp))
                    .then(
                        if (isFront) {
                            Modifier
                                .clickable {
                                    if (!isExpanded) {
                                        isExpanded = true
                                        isPlaying = true
                                    }
                                }
                                .pointerInput(isExpanded) {
                                    detectDragGestures(
                                        onDrag = { change, amount ->
                                            change.consume()
                                            scope.launch {
                                                dragX.snapTo(dragX.value + amount.x)
                                                dragY.snapTo(dragY.value + amount.y)
                                            }
                                        },
                                        onDragEnd = {
                                            scope.launch {
                                                if (isExpanded) {
                                                    if (dragY.value > 80f) isExpanded = false
                                                } else if (abs(dragX.value) > 108f) {
                                                    order = order.drop(1) + order.first()
                                                }
                                                launch { dragX.animateTo(0f, stackSpec) }
                                                launch { dragY.animateTo(0f, stackSpec) }
                                            }
                                        },
                                    )
                                }
                        } else Modifier
                    )
                    .padding(if (isFront && isExpanded) 24.dp else 16.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(card.eyebrow, color = WarmWhite.copy(alpha = 0.52f), fontSize = 10.5.sp)
                    Text(card.title, color = WarmWhite, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Text(card.artist, color = WarmWhite.copy(alpha = 0.64f), fontSize = 13.5.sp)

                    // Single warm amber (#FFB547) playback scrubber
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(if (isFront && isExpanded) 4.dp else 2.2.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.11f)),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxHeight()
                                .fillMaxWidth(card.initialProgress)
                                .background(AmberAccent),
                        )
                    }

                    if (isFront && isExpanded) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (isPlaying) "NOW PLAYING" else "PAUSED",
                                color = WarmWhite.copy(alpha = 0.55f),
                                fontSize = 11.sp,
                            )
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(WarmWhite)
                                    .clickable { isPlaying = !isPlaying },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(if (isPlaying) "II" else ">", color = DeepInk, fontWeight = FontWeight.Bold)
                            }
                        }

                        card.tracks.forEachIndexed { ti, tr ->
                            val active = ti == activeTrack
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (active) Color.White.copy(alpha = 0.06f) else Color.Transparent)
                                    .clickable {
                                        activeTrack = ti
                                        isPlaying = true
                                    }
                                    .padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(tr.number, color = WarmWhite.copy(alpha = if (active) 0.55f else 0.38f), fontSize = 11.sp)
                                Spacer(Modifier.width(12.dp))
                                Text(tr.name, color = WarmWhite.copy(alpha = if (active) 0.96f else 0.78f), fontSize = 13.sp, modifier = Modifier.weight(1f))
                                Text(tr.duration, color = WarmWhite.copy(alpha = 0.52f), fontSize = 11.5.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}
