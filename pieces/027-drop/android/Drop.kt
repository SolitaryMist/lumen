package dev.lumen.pieces.drop

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

// Lumen 027 · Drop — Jetpack Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Matches the 027 polish spec:
// - Dark frosted audio control card (#12141A, 1dp white 8% border, 28dp radius)
// - Header: AMBIENT MIX + live percentage readout (00%–100%)
// - Spring physics: stiffness 260, dampingRatio 0.74 (overshoot <= 6px)
// - Single accent (#FFB547) active hairline directly beneath the drop
// - Soft warm-white 135° caustic spot + 2dp inner-rim bright meniscus
// - Respects Android animator duration scale (0 = reduced motion)

@Composable
fun DropControl(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val reducedMotion = remember(context) {
        Settings.Global.getFloat(
            context.contentResolver,
            Settings.Global.ANIMATOR_DURATION_SCALE,
            1f
        ) == 0f
    }

    val scope = rememberCoroutineScope()
    val valueAnim = remember { Animatable(63f) }
    val stretchAnim = remember { Animatable(0f) }
    val springSpec = remember { spring<Float>(dampingRatio = 0.74f, stiffness = 260f) }

    val pageBg = Color(0xFF0B0B0C)
    val cardBg = Color(0xFF12141A)
    val grooveBg = Color(0xFF0C0D11)
    val ink = Color(0xFFE8E6E1)
    val muted = Color(0xFF8A8E96)
    val amber = Color(0xFFFFB547)

    val pct = valueAnim.value.roundToInt().coerceIn(0, 100)
    val pctLabel = if (pct < 10) "0$pct" else "$pct"

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(pageBg)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 680.dp)
                .fillMaxWidth()
                .background(cardBg, RoundedCornerShape(28.dp))
                .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(28.dp))
                .padding(32.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom
            ) {
                Text(
                    text = "AMBIENT MIX",
                    color = muted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 1.6.sp
                )
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(
                        text = pctLabel,
                        color = ink,
                        fontSize = 36.sp,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        text = "%",
                        color = muted,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Normal
                    )
                }
            }

            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(112.dp)
                    .semantics { contentDescription = "Ambient mix refractive drop control, $pct percent" }
                    .pointerInput(reducedMotion) {
                        val padPx = 42.dp.toPx()
                        detectHorizontalDragGestures(
                            onDragEnd = {
                                scope.launch { stretchAnim.animateTo(0f, springSpec) }
                            },
                            onDragCancel = {
                                scope.launch { stretchAnim.animateTo(0f, springSpec) }
                            },
                            onHorizontalDrag = { change, dragAmount ->
                                change.consume()
                                val trackW = (size.width - padPx * 2f).coerceAtLeast(1f)
                                val next = (((change.position.x - padPx) / trackW) * 100f).coerceIn(0f, 100f)
                                scope.launch { valueAnim.snapTo(next) }
                                if (!reducedMotion) {
                                    val s = (dragAmount / 26f).coerceIn(-1f, 1f)
                                    scope.launch { stretchAnim.snapTo(s) }
                                }
                            }
                        )
                    }
            ) {
                val padPx = 42.dp.toPx()
                val trackW = (size.width - padPx * 2f).coerceAtLeast(1f)
                val cy = size.height * 0.5f
                val grooveH = 76.dp.toPx()
                val grooveTop = cy - grooveH * 0.5f

                drawRoundRect(
                    color = grooveBg,
                    topLeft = Offset(0f, grooveTop),
                    size = Size(size.width, grooveH),
                    cornerRadius = CornerRadius(grooveH * 0.5f, grooveH * 0.5f)
                )
                drawRoundRect(
                    color = Color.White.copy(alpha = 0.08f),
                    topLeft = Offset(0f, grooveTop),
                    size = Size(size.width, grooveH),
                    cornerRadius = CornerRadius(grooveH * 0.5f, grooveH * 0.5f),
                    style = Stroke(width = 1.dp.toPx())
                )

                for (i in 0..100) {
                    val isMajor = i % 10 == 0
                    val isMid = !isMajor && i % 5 == 0
                    val tx = padPx + trackW * (i / 100f)
                    val top = cy - (if (isMajor) 17f else if (isMid) 11.5f else 6.5f).dp.toPx()
                    val bot = cy + (if (isMajor || isMid) 9f else 6.5f).dp.toPx()
                    drawLine(
                        color = Color.White.copy(alpha = if (isMajor) 0.58f else if (isMid) 0.34f else 0.18f),
                        start = Offset(tx, top),
                        end = Offset(tx, bot),
                        strokeWidth = (if (isMajor) 2f else 1.5f).dp.toPx()
                    )
                }

                val dropX = padPx + trackW * (valueAnim.value / 100f)
                val baseR = 32.dp.toPx()
                val s = if (reducedMotion) 0f else stretchAnim.value
                val rx = baseR * (1f + abs(s) * 0.12f)
                val ry = baseR * (1f - abs(s) * 0.045f)

                // Single-accent (#FFB547) active hairline directly beneath the drop
                drawLine(
                    color = amber.copy(alpha = 0.92f),
                    start = Offset(dropX, cy - 20.dp.toPx()),
                    end = Offset(dropX, cy + 20.dp.toPx()),
                    strokeWidth = 2.dp.toPx()
                )

                // Warm-white 135° caustic spot
                val causticCenter = Offset(dropX + baseR * 0.65f, cy + baseR * 0.40f)
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0xFFFFF7EB).copy(alpha = 0.42f), Color.Transparent),
                        center = causticCenter,
                        radius = baseR * 0.92f
                    ),
                    radius = baseR * 0.92f,
                    center = causticCenter
                )

                // Liquid-glass drop with 2dp tight inner-rim bright meniscus
                drawOval(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.22f),
                            Color.White.copy(alpha = 0.07f),
                            Color.Black.copy(alpha = 0.34f)
                        ),
                        center = Offset(dropX - rx * 0.32f, cy - ry * 0.32f),
                        radius = rx * 1.1f
                    ),
                    topLeft = Offset(dropX - rx, cy - ry),
                    size = Size(rx * 2f, ry * 2f)
                )
                drawOval(
                    color = Color.White.copy(alpha = 0.55f),
                    topLeft = Offset(dropX - rx, cy - ry),
                    size = Size(rx * 2f, ry * 2f),
                    style = Stroke(width = 2.dp.toPx())
                )
                drawOval(
                    color = Color.White.copy(alpha = 0.72f),
                    topLeft = Offset(dropX - rx * 0.52f, cy - ry * 0.56f),
                    size = Size(rx * 0.55f, ry * 0.32f)
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom
            ) {
                Text(text = "Drop", color = ink, fontSize = 21.sp, fontWeight = FontWeight.Medium)
                Text(text = "Nº 027", color = muted, fontSize = 12.5.sp)
            }
        }
    }
}
