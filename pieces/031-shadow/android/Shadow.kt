package dev.lumen.pieces.shadow

import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// Lumen 031 · Shadow — Jetpack Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Five perforated metal sculptures sit on a dark satin table (#121110) before a warm plaster
// wall (#1A1816) on an obsidian ground (#0B0B0C). Dragging moves a desk lamp (#FFE9C7) along
// a brass rail. Only at each artist's exact lamp angle do the chaotic wall shadows resolve
// into a side-profile silhouette and artist name.
//
// Parameters (matched to Web & SwiftUI):
// - Lamp spring: stiffness 260, damping 26, mass 1
// - Camera follow spring: stiffness 180, damping 24, mass 1 (35% wall target follow)
// - Soft-to-sharp penumbra ramp: 80 ms before alignment
// - Light detent: 120 ms
// - Single #FFB547 amber accent on the Play dot

data class ShadowArtist(
    val id: String,
    val lines: List<String>,
    val name: String,
    val tracks: Int,
)

private val ARTISTS = listOf(
    ShadowArtist("halden", listOf("HALDEN", "GREY"), "Halden Grey", 14),
    ShadowArtist("mira", listOf("MIRA", "SOLENNE"), "Mira Solenne", 9),
    ShadowArtist("juno", listOf("JUNO", "ARDENT"), "Juno Ardent", 12),
    ShadowArtist("orrin", listOf("ORRIN", "VALE"), "Orrin Vale", 7),
    ShadowArtist("kite", listOf("KITE &", "LUMEN"), "Kite & Lumen", 11),
)

private val GroundObsidian = Color(0xFF0B0B0C)
private val WallPlaster = Color(0xFF1A1816)
private val TableSatin = Color(0xFF121110)
private val WarmLamp = Color(0xFFFFE9C7)
private val TextIvory = Color(0xFFECE8E1)
private val TextMuted = Color(0xFF9A968E)
private val AmberDot = Color(0xFFFFB547)

@Composable
fun ShadowCarousel(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val reduceMotion = remember(context) {
        Settings.Global.getFloat(
            context.contentResolver,
            Settings.Global.ANIMATOR_DURATION_SCALE,
            1f,
        ) == 0f
    }

    var lampPos by remember { mutableFloatStateOf(0f) }
    var lampVel by remember { mutableFloatStateOf(0f) }
    var camPos by remember { mutableFloatStateOf(0f) }
    var camVel by remember { mutableFloatStateOf(0f) }
    var focus by remember { mutableFloatStateOf(1f) }
    var targetIdx by remember { mutableIntStateOf(0) }
    var playingIdx by remember { mutableIntStateOf(-1) }
    var dragging by remember { mutableStateOf(false) }

    LaunchedEffect(reduceMotion) {
        var lastNanos = 0L
        while (true) {
            withFrameNanos { nanos ->
                val dt = if (lastNanos == 0L) 0.016f else min(0.04f, max(0.001f, (nanos - lastNanos) / 1e9f))
                lastNanos = nanos

                if (!dragging && !reduceMotion) {
                    val a = -260f * (lampPos - targetIdx) - 26f * lampVel
                    lampVel += a * dt
                    lampPos += lampVel * dt
                }
                if (reduceMotion) {
                    camPos = lampPos
                    camVel = 0f
                } else {
                    val ca = -180f * (camPos - lampPos) - 24f * camVel
                    camVel += ca * dt
                    camPos += camVel * dt
                }

                val nearest = lampPos.roundToInt().coerceIn(0, ARTISTS.lastIndex)
                val err = abs(lampPos - nearest)
                val raw = (1f - err / 0.22f).coerceIn(0f, 1f)
                val smooth = raw * raw * (3f - 2f * raw)
                focus = if (reduceMotion) {
                    smooth
                } else {
                    val stepMax = dt / 0.08f
                    if (smooth > focus) min(smooth, focus + stepMax)
                    else max(smooth, focus - stepMax * 1.4f)
                }
            }
        }
    }

    val nearestIdx = lampPos.roundToInt().coerceIn(0, ARTISTS.lastIndex)
    val artist = ARTISTS[nearestIdx]
    val penumbraDp = (14f - 11.5f * focus).coerceAtLeast(1.5f).dp

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(GroundObsidian)
            .pointerInput(reduceMotion) {
                detectHorizontalDragGestures(
                    onDragStart = {
                        dragging = true
                        lampVel = 0f
                    },
                    onDragEnd = {
                        dragging = false
                        targetIdx = lampPos.roundToInt().coerceIn(0, ARTISTS.lastIndex)
                        if (reduceMotion) {
                            lampPos = targetIdx.toFloat()
                            camPos = lampPos
                        }
                    },
                    onDragCancel = {
                        dragging = false
                        targetIdx = lampPos.roundToInt().coerceIn(0, ARTISTS.lastIndex)
                    },
                    onHorizontalDrag = { _, dragAmount ->
                        val pxPerStep = max(130f, size.width * 0.42f)
                        var next = lampPos - dragAmount / pxPerStep
                        if (next < 0f) next *= 0.85f
                        if (next > 4f) next = 4f + (next - 4f) * 0.85f
                        lampPos = next.coerceIn(-0.4f, 4.4f)
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val splitY = size.height * 0.64f
            drawRect(WallPlaster, size = size.copy(height = splitY))
            drawRect(TableSatin, topLeft = Offset(0f, splitY), size = size.copy(height = size.height - splitY))

            val poolShiftX = -(camPos - 2f) * 18f * 0.35f
            val poolCenter = Offset(size.width * 0.5f + poolShiftX, splitY * 0.52f)
            val poolRadius = min(size.width, splitY) * 0.68f
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(WarmLamp.copy(alpha = 0.72f), WarmLamp.copy(alpha = 0.22f), Color.Transparent),
                    center = poolCenter,
                    radius = poolRadius,
                ),
                radius = poolRadius,
                center = poolCenter,
            )

            val railY = splitY + size.height * 0.14f
            drawLine(
                color = Color(0xFF947A57).copy(alpha = 0.45f),
                start = Offset(28.dp.toPx(), railY),
                end = Offset(size.width - 28.dp.toPx(), railY),
                strokeWidth = 3.dp.toPx(),
            )
            val lampFrac = ((lampPos + 0.4f) / 4.8f).coerceIn(0f, 1f)
            val lampX = 28.dp.toPx() + lampFrac * (size.width - 56.dp.toPx())
            drawCircle(WarmLamp, radius = 7.dp.toPx(), center = Offset(lampX, railY))
        }

        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 148.dp)
                .blur(penumbraDp)
                .alpha(0.35f + 0.65f * focus),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            artist.lines.forEach { line ->
                Text(
                    text = line,
                    color = Color(0xFF282522).copy(alpha = 0.88f),
                    fontSize = 32.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 2.5.sp,
                )
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 20.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("ARTISTS", color = TextIvory.copy(alpha = 0.56f), fontSize = 12.sp, letterSpacing = 1.2.sp)
            Text(
                text = "0${nearestIdx + 1} / 0${ARTISTS.size}",
                color = TextIvory.copy(alpha = 0.42f),
                fontSize = 12.sp,
            )
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 22.dp, vertical = 18.dp)
                    .alpha(if (focus > 0.84f) 1f else 0f),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("${artist.tracks} tracks", color = TextIvory.copy(alpha = 0.78f), fontSize = 12.sp)
                Spacer(Modifier.width(10.dp))
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(TableSatin.copy(alpha = 0.82f))
                        .border(1.dp, WarmLamp.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                        .clickable { playingIdx = if (playingIdx == nearestIdx) -1 else nearestIdx }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(AmberDot))
                    Spacer(Modifier.width(6.dp))
                    Text(if (playingIdx == nearestIdx) "Playing" else "Play", color = TextIvory, fontSize = 11.sp)
                }
            }

            Text(artist.name, color = TextIvory.copy(alpha = 0.32f + 0.56f * focus), fontSize = 12.sp)
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ARTISTS.indices.forEach { i ->
                    Box(
                        modifier = Modifier
                            .height(6.dp)
                            .width(if (i == nearestIdx) 18.dp else 6.dp)
                            .clip(CircleShape)
                            .background(TextIvory.copy(alpha = if (i == nearestIdx) 0.86f else 0.22f))
                            .clickable {
                                targetIdx = i
                                if (reduceMotion) {
                                    lampPos = i.toFloat()
                                    camPos = lampPos
                                }
                            },
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
            Text(
                text = "Drag to rotate the lamp · aim to read the name",
                color = TextMuted.copy(alpha = 0.62f),
                fontSize = 11.sp,
            )
        }
    }
}
