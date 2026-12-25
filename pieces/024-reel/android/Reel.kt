package studio.lumen.pieces.reel

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.tanh

// Lumen 024 · Reel — Parallax Depth Cover Carousel + Linked Vernier Scale
// Spring: stiffness 280f, dampingRatio 0.896f (matches Web stiffness 280 / damping 30 / mass 1)
// Single amber accent (#FFB547) reserved for center vernier focal tick, diamond pointer, and active readout.
// Source only: written to match the Web implementation parameters.

private data class ReelCover(
    val id: String,
    val num: String,
    val title: String,
    val artist: String,
    val catalog: String,
    val year: String,
    val duration: String,
    val bloom: Color,
    val baseDark: Color,
    val midTone: Color,
    val highlight: Color
)

private val ReelCovers = listOf(
    ReelCover("solstice",   "01", "Solstice Study",    "Kaito Mori",     "ECM-01", "2026", "04:18", Color(0xFFFFAF46), Color(0xFF1B130C), Color(0xFFC77029), Color(0xFFFFCE7A)),
    ReelCover("nocturne",   "02", "Nocturne IV",       "Sora Takahashi", "KRN-04", "2025", "05:42", Color(0xFF5C90EB), Color(0xFF0D121F), Color(0xFF3D70C7), Color(0xFF8CBCFF)),
    ReelCover("terracotta", "03", "Fluted Clay",       "Elena Rostova",  "VNL-09", "2026", "03:54", Color(0xFFE0724A), Color(0xFF231410), Color(0xFFB84E30), Color(0xFFE8835C)),
    ReelCover("monolith",   "04", "Monolith 08",       "Henrik Lind",    "ARC-12", "2024", "06:11", Color(0xFFB8C2D2), Color(0xFF14171D), Color(0xFF75808F), Color(0xFFE6ECF5)),
    ReelCover("dune",       "05", "Dune Horizon",      "Amara Okafor",   "SLT-07", "2025", "04:36", Color(0xFFDAB686), Color(0xFF211A14), Color(0xFFAD875C), Color(0xFFE5C69D)),
    ReelCover("garnet",     "06", "Velvet Refraction", "Clara Vance",    "MRN-18", "2026", "04:05", Color(0xFFD64A5A), Color(0xFF230A0F), Color(0xFFA8293B), Color(0xFFE86373)),
    ReelCover("bronze",     "07", "Bronze Echo",       "Theo Marceau",   "BRZ-24", "2026", "05:19", Color(0xFFCC925E), Color(0xFF1F1712), Color(0xFF9E663D), Color(0xFFD9A370))
)

private val BgColor = Color(0xFF0A0B0D)
private val InkColor = Color(0xFFF2F0EC)
private val InkMuted = Color(0xFF8B8F98)
private val InkDim = Color(0xFF525660)
private val Amber = Color(0xFFFFB547)

private const val SPRING_STIFFNESS = 280f
private const val SPRING_DAMPING_RATIO = 0.896f
private const val TICKS_PER_CARD = 10
private const val PARALLAX_ART_DP = 18f
private const val PARALLAX_FOIL_DP = 8f

private fun rubberBand(raw: Float, maxIdx: Float): Float {
    if (raw < 0f) {
        val over = -raw
        return -(over * 0.28f) / (1f + over * 0.35f)
    }
    if (raw > maxIdx) {
        val over = raw - maxIdx
        return maxIdx + (over * 0.28f) / (1f + over * 0.35f)
    }
    return raw
}

@Composable
fun ReelScreen(
    modifier: Modifier = Modifier,
    reducedMotion: Boolean = false
) {
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val posAnim = remember { Animatable(2f) }
    var isDragging by remember { mutableStateOf(false) }
    var showDecimal by remember { mutableStateOf(false) }

    val pos = posAnim.value
    val activeIdx = pos.roundToInt().coerceIn(0, ReelCovers.lastIndex)
    val activeCover = ReelCovers[activeIdx]

    LaunchedEffect(isDragging, posAnim.isRunning) {
        if (isDragging || posAnim.isRunning) {
            showDecimal = true
        } else {
            delay(180L)
            showDecimal = false
        }
    }

    val cardSizeDp = 280.dp
    val cardSizePx = with(density) { cardSizeDp.toPx() }
    val artMaxPx = with(density) { PARALLAX_ART_DP.dp.toPx() }
    val foilMaxPx = with(density) { PARALLAX_FOIL_DP.dp.toPx() }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(BgColor),
        contentAlignment = Alignment.Center
    ) {
        // Ambient color bloom behind active cover
        Canvas(modifier = Modifier.fillMaxSize()) {
            val center = Offset(size.width * 0.5f, size.height * 0.44f)
            val radius = min(size.width * 0.65f, 460.dp.toPx())
            drawCircle(
                brush = Brush.radialGradient(
                    colorStops = arrayOf(
                        0.0f to activeCover.bloom.copy(alpha = 0.22f),
                        0.6f to activeCover.bloom.copy(alpha = 0.08f),
                        1.0f to Color.Transparent
                    ),
                    center = center,
                    radius = radius
                ),
                center = center,
                radius = radius
            )
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(22.dp)
        ) {
            // Depth Carousel
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(cardSizeDp + 28.dp)
                    .pointerInput(Unit) {
                        detectHorizontalDragGestures(
                            onDragStart = { isDragging = true },
                            onDragEnd = {
                                isDragging = false
                                val target = posAnim.value.roundToInt().coerceIn(0, ReelCovers.lastIndex).toFloat()
                                scope.launch {
                                    posAnim.animateTo(
                                        targetValue = target,
                                        animationSpec = if (reducedMotion) {
                                            tween(160)
                                        } else {
                                            spring(dampingRatio = SPRING_DAMPING_RATIO, stiffness = SPRING_STIFFNESS)
                                        }
                                    )
                                }
                            },
                            onDragCancel = { isDragging = false },
                            onHorizontalDrag = { _, dragAmount ->
                                val next = rubberBand(posAnim.value - dragAmount / (cardSizePx * 0.82f), ReelCovers.lastIndex.toFloat())
                                scope.launch { posAnim.snapTo(next) }
                            }
                        )
                    },
                contentAlignment = Alignment.Center
            ) {
                ReelCovers.forEachIndexed { idx, cover ->
                    val d = idx - pos
                    val absD = abs(d)
                    val spreadX = (tanh(d * 1.15f) * cardSizePx * 0.16f + d * cardSizePx * 0.76f)
                    val scale = 0.56f + 0.44f / (1f + 0.78f * d * d)
                    val rotY = if (reducedMotion) 0f else (-d * 15f).coerceIn(-28f, 28f)
                    val focus = (1f - absD * 0.9f).coerceIn(0f, 1f)
                    val cardAlpha = (1f - max(0f, absD - 2f) * 0.45f).coerceIn(0f, 1f)
                    val artTx = if (reducedMotion) 0f else (d * -artMaxPx).coerceIn(-artMaxPx, artMaxPx)
                    val foilTx = if (reducedMotion) 0f else (d * -foilMaxPx).coerceIn(-foilMaxPx, foilMaxPx)

                    Box(
                        modifier = Modifier
                            .size(cardSizeDp)
                            .zIndex(20f - absD * 4f)
                            .graphicsLayer {
                                translationX = spreadX
                                translationY = min(d * d * 4.5f, 22f)
                                scaleX = scale
                                scaleY = scale
                                rotationY = rotY
                                alpha = cardAlpha
                                cameraDistance = 12f * density.density
                            }
                            .clip(RoundedCornerShape(22.dp))
                            .background(cover.baseDark)
                            .border(1.dp, Color.White.copy(alpha = 0.14f * (0.35f + focus * 0.65f)), RoundedCornerShape(22.dp))
                    ) {
                        // Oversized inner artwork layer (+/-18dp parallax)
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    scaleX = 1.24f
                                    scaleY = 1.24f
                                    translationX = artTx
                                }
                                .background(
                                    Brush.radialGradient(
                                        colors = listOf(cover.highlight.copy(alpha = 0.78f), cover.midTone.copy(alpha = 0.45f), cover.baseDark)
                                    )
                                )
                        )

                        // Foreground foil metadata (+/-8dp parallax)
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(16.dp)
                                .graphicsLayer {
                                    translationX = foilTx
                                    alpha = 0.35f + focus * 0.65f
                                },
                            verticalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = cover.catalog,
                                    color = Color.White.copy(alpha = 0.76f),
                                    fontSize = 10.sp,
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(Color.Black.copy(alpha = 0.34f))
                                        .padding(horizontal = 7.dp, vertical = 3.dp)
                                )
                                Text(text = cover.num, color = Color.White.copy(alpha = 0.76f), fontSize = 10.sp)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(text = cover.year, color = Color.White.copy(alpha = 0.60f), fontSize = 10.sp)
                                Text(text = cover.duration, color = Color.White.copy(alpha = 0.60f), fontSize = 10.sp)
                            }
                        }

                        // Depth dimming scrim
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(Color(0xFF08090B).copy(alpha = (absD * 0.34f).coerceIn(0f, 0.68f)))
                        )
                    }
                }
            }

            // Linked Pixel-Aligned Vernier Scale (>= 2dp stroke)
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Canvas(
                    modifier = Modifier
                        .width(340.dp)
                        .height(62.dp)
                ) {
                    val cx = (size.width * 0.5f).roundToInt().toFloat()
                    val baseBottom = (size.height - 6.dp.toPx()).roundToInt().toFloat()
                    val tickPx = 10.dp.toPx()
                    val strokePx = 2.dp.toPx()
                    val totalTicks = ReelCovers.lastIndex * TICKS_PER_CARD

                    for (t in 0..totalTicks) {
                        val tickPos = t.toFloat() / TICKS_PER_CARD
                        val x = (cx + (tickPos - pos) * TICKS_PER_CARD * tickPx).roundToInt().toFloat()
                        if (x < -12f || x > size.width + 12f) continue

                        val dist = abs(x - cx)
                        val edgeFade = (1f - max(0f, dist - size.width * 0.34f) / (size.width * 0.16f)).coerceIn(0f, 1f)
                        if (edgeFade <= 0.01f) continue

                        val isMajor = t % TICKS_PER_CARD == 0
                        val isMid = !isMajor && t % (TICKS_PER_CARD / 2) == 0
                        val focus = exp(-(dist * dist) / (2f * 90f * 90f))
                        val amberMix = exp(-(dist * dist) / (2f * 28f * 28f))

                        val baseLen = if (isMajor) 16.dp.toPx() else if (isMid) 11.dp.toPx() else 7.dp.toPx()
                        val len = baseLen + focus * (if (isMajor) 9.dp.toPx() else 6.dp.toPx())

                        val r = ((96f + 136f * focus) * (1f - amberMix) + 255f * amberMix) / 255f
                        val g = ((100f + 130f * focus) * (1f - amberMix) + 181f * amberMix) / 255f
                        val b = ((110f + 115f * focus) * (1f - amberMix) + 71f * amberMix) / 255f
                        val alpha = edgeFade * ((if (isMajor) 0.62f else 0.34f) + (if (isMajor) 0.38f else 0.66f) * focus)

                        drawLine(
                            color = Color(r, g, b, alpha),
                            start = Offset(x, baseBottom),
                            end = Offset(x, baseBottom - len),
                            strokeWidth = strokePx
                        )
                    }

                    // Single amber focal hairline & diamond pointer
                    drawLine(
                        color = Amber.copy(alpha = 0.96f),
                        start = Offset(cx, baseBottom + 2.dp.toPx()),
                        end = Offset(cx, baseBottom - 28.dp.toPx()),
                        strokeWidth = strokePx
                    )
                    val dPath = Path().apply {
                        val r = 3.2.dp.toPx()
                        val cy = baseBottom - 31.6.dp.toPx()
                        moveTo(cx, cy - r)
                        lineTo(cx + r, cy)
                        lineTo(cx, cy + r)
                        lineTo(cx - r, cy)
                        close()
                    }
                    drawPath(dPath, color = Amber)
                }

                // Readout: integer at rest, 2 decimals during motion
                val displayVal = (pos + 1f).coerceIn(1f, ReelCovers.size.toFloat())
                val valText = if (showDecimal) String.format("%05.2f", displayVal) else String.format("%02d", displayVal.roundToInt())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(text = valText, color = Amber, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(text = "/", color = InkDim, fontSize = 11.sp)
                    Text(text = String.format("%02d", ReelCovers.size), color = InkDim, fontSize = 11.sp)
                }
            }

            // Staggered Metadata
            AnimatedContent(
                targetState = activeCover,
                transitionSpec = {
                    if (reducedMotion) {
                        fadeIn(tween(160)) togetherWith fadeOut(tween(160))
                    } else {
                        (slideInVertically(tween(220)) { 10 } + fadeIn(tween(220))) togetherWith
                            (slideOutVertically(tween(220)) { -10 } + fadeOut(tween(220)))
                    }
                },
                label = "reelMeta"
            ) { item ->
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(text = item.title, color = InkColor, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(text = "${item.artist} · ${item.catalog} · ${item.year}", color = InkMuted, fontSize = 13.sp)
                }
            }
        }
    }
}
