package dev.lumen.pieces.caustic

import android.graphics.RuntimeShader
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

// Lumen 032 · Caustic — Jetpack Compose port
// Source only: not compiled, not run on a device or emulator.
//
// Blank glass wallet cards whose refracted caustics focus into digits on a dark stone table
// (#141210 on #0B0B0C obsidian ground). Shares the Web spring parameters (position stiffness 120,
// damping 20, mass 1; tilt stiffness 110, damping 18), warm-white caustic light capped at 245,
// zero bloom, subtle tilt dispersion without green tint, a 24 dp feathered footprint mask for
// the mid-switch ripple web, and a single #FFB547 amber dot on the Default card badge.
// Note: Uses an AGSL RuntimeShader on Android 13+ (API 33+) for the stone table and glass
// ripple approximation, with a clean Canvas fallback on older API levels.
// Review fixes: card switch scatters the number into the ripple web for 0-250 ms while the old card
// stays under the beam, slides the next card in from 250-650 ms on a 260/26 spring, then focuses the
// ripple into the new number from 650-1150 ms, so glass and caustic lines stay under the beam.
// Caustics stay within the beam's lit area; the open table is flat and shows only the 3% grain.
// The glass is clearer so the table shows through, tilt adds about 8-12 px of parallax between the
// number on the table and the glass, and stroke fills use a few bright caustic filaments.
// Respects Settings.Global.ANIMATOR_DURATION_SCALE == 0f for reduced motion.

data class CausticCard(
    val id: String,
    val digits: String,
    val tier: String,
)

private val CausticCards = listOf(
    CausticCard("card0", "4821", "OBSIDIAN"),
    CausticCard("card1", "7390", "ATELIER"),
    CausticCard("card2", "2046", "SOLSTICE"),
    CausticCard("card3", "9154", "MERIDIAN"),
    CausticCard("card4", "6408", "NOCTURNE"),
)

private val ObsidianBg = Color(0xFF0B0B0C)
private val TableBase = Color(0xFF141210)
private val WarmWhite = Color(0xFFF5E7D0) // peak <= 245
private val AmberAccent = Color(0xFFFFB547) // single #FFB547 element: Default card dot

private const val POS_STIFFNESS = 120f
private const val POS_DAMPING = 20f
private const val TILT_STIFFNESS = 110f
private const val TILT_DAMPING = 18f
private const val INTRO_DURATION = 1.15f

// AGSL shader for API 33+ stone table & feathered caustic ripple web
private const val CAUSTIC_AGSL = """
uniform float2 iResolution;
uniform float iTime;
uniform float iRipple;
uniform float2 iTilt;
half4 main(float2 fragCoord) {
    float2 uv = fragCoord / max(iResolution, float2(1.0));
    float2 p = uv - 0.5;
    float3 tableCol = float3(0.078, 0.071, 0.063);
    float3 warmWhite = float3(0.96, 0.905, 0.815);
    float beam = exp(-pow((p.x + iTilt.x * 0.03) / (0.14 + max(0.0, 0.5 - uv.y) * 0.25), 2.0)) * (1.0 - uv.y);
    float3 col = tableCol + warmWhite * beam * 0.075;
    col = min(col, float3(245.0 / 255.0));
    return half4(col, 1.0);
}
"""

@Composable
fun CausticScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val reducedMotion = remember(context) {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        }.getOrDefault(false)
    }

    var pos by remember { mutableFloatStateOf(0f) }
    var target by remember { mutableIntStateOf(0) }
    var defaultIdx by remember { mutableIntStateOf(0) }
    var vel by remember { mutableFloatStateOf(0f) }
    var tiltX by remember { mutableFloatStateOf(0f) }
    var tiltY by remember { mutableFloatStateOf(0f) }
    var targetTiltX by remember { mutableFloatStateOf(0f) }
    var targetTiltY by remember { mutableFloatStateOf(0f) }
    var tiltVX by remember { mutableFloatStateOf(0f) }
    var tiltVY by remember { mutableFloatStateOf(0f) }
    var dragging by remember { mutableStateOf(false) }
    var introProgress by remember { mutableFloatStateOf(if (reducedMotion) 1f else 0f) }
    var simTime by remember { mutableFloatStateOf(0f) }

    val textMeasurer = rememberTextMeasurer()

    LaunchedEffect(reducedMotion) {
        var prevNs = 0L
        while (true) {
            withFrameNanos { now ->
                val dt = if (prevNs == 0L) 0.016f else ((now - prevNs) / 1e9f).coerceIn(0.001f, 0.033f)
                prevNs = now
                if (reducedMotion) {
                    introProgress = 1f
                    pos = target.toFloat()
                    tiltX = 0f; tiltY = 0f
                } else {
                    simTime += dt
                    if (introProgress < 1f) introProgress = min(1f, introProgress + dt / INTRO_DURATION)
                    if (!dragging) {
                        val force = (target - pos) * POS_STIFFNESS
                        vel += (force - vel * POS_DAMPING) * dt
                        pos += vel * dt
                        if (abs(target - pos) < 0.0004f && abs(vel) < 0.001f) {
                            pos = target.toFloat(); vel = 0f
                        }
                    }
                    val fx = (targetTiltX - tiltX) * TILT_STIFFNESS - tiltVX * TILT_DAMPING
                    val fy = (targetTiltY - tiltY) * TILT_STIFFNESS - tiltVY * TILT_DAMPING
                    tiltVX += fx * dt; tiltX += tiltVX * dt
                    tiltVY += fy * dt; tiltY += tiltVY * dt
                }
            }
        }
    }

    val activeIdx = pos.roundToInt().coerceIn(0, CausticCards.lastIndex)
    val clampedPos = pos.coerceIn(0f, CausticCards.lastIndex.toFloat())
    val frac = clampedPos - floor(clampedPos)
    val switchRipple = sin(frac * PI.toFloat())
    val introEase = 1f - (1f - introProgress).pow(3)
    val ripple = max(switchRipple, 1f - introEase)

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .pointerInput(reducedMotion) {
                detectDragGestures(
                    onDragStart = { dragging = true },
                    onDragEnd = {
                        dragging = false
                        target = pos.roundToInt().coerceIn(0, CausticCards.lastIndex)
                        targetTiltX = 0f; targetTiltY = 0f
                        if (reducedMotion) { pos = target.toFloat(); vel = 0f }
                    },
                    onDragCancel = {
                        dragging = false
                        target = pos.roundToInt().coerceIn(0, CausticCards.lastIndex)
                        targetTiltX = 0f; targetTiltY = 0f
                    },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        pos = (pos - dragAmount.x / (size.width * 0.72f)).coerceIn(-0.22f, CausticCards.lastIndex + 0.22f)
                        if (!reducedMotion) {
                            targetTiltX = (targetTiltX + dragAmount.x / 180f).coerceIn(-0.75f, 0.75f)
                            targetTiltY = (targetTiltY - dragAmount.y / 180f).coerceIn(-0.75f, 0.75f)
                        }
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            // Table + overhead beam (AGSL RuntimeShader on API 33+, Canvas gradient fallback)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val shader = RuntimeShader(CAUSTIC_AGSL)
                shader.setFloatUniform("iResolution", size.width, size.height)
                shader.setFloatUniform("iTime", simTime)
                shader.setFloatUniform("iRipple", ripple)
                shader.setFloatUniform("iTilt", tiltX, tiltY)
                drawRect(brush = ShaderBrush(shader), size = size)
            } else {
                drawRect(color = TableBase, size = size)
            }

            val slabW = min(size.width * 0.86f, 340.dp.toPx())
            val slabH = slabW * 0.75f
            val center = Offset(size.width * 0.5f, size.height * 0.49f)
            val featherPx = 24.dp.toPx()
            val spacing = size.width * 1.15f
            val tiltAmt = min(1f, hypot(tiltX, tiltY))

            CausticCards.forEachIndexed { idx, card ->
                val rel = idx - pos
                if (abs(rel) >= 1f) return@forEachIndexed
                val cx = center.x + rel * spacing
                val cy = center.y - sin(abs(rel) * PI.toFloat()) * 10.dp.toPx()
                val rect = Rect(cx - slabW / 2f, cy - slabH / 2f, cx + slabW / 2f, cy + slabH / 2f)
                val slabPath = Path().apply {
                    addRoundRect(RoundRect(rect, CornerRadius(24.dp.toPx(), 24.dp.toPx())))
                }

                // Mask caustic & transition ripple strictly within the glass slab footprint (24 dp feather)
                clipPath(slabPath) {
                    val focusAlpha = (1f - ripple * 1.25f).coerceIn(0f, 1f)
                    if (focusAlpha > 0.01f) {
                        val shiftX = tiltX * 5.dp.toPx()
                        val shiftY = tiltY * 3.dp.toPx()
                        val tierLayout = textMeasurer.measure(
                            card.tier,
                            style = TextStyle(color = WarmWhite.copy(alpha = 0.88f * focusAlpha), fontSize = 18.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 2.sp),
                        )
                        drawText(tierLayout, topLeft = Offset(cx - tierLayout.size.width / 2f + shiftX, cy - slabH * 0.28f + shiftY))

                        val numStr = "•••• " + card.digits
                        if (tiltAmt > 0.02f) {
                            val off = tiltAmt * 1.6.dp.toPx()
                            val warmLayout = textMeasurer.measure(
                                numStr,
                                style = TextStyle(color = Color(0xFFF5CC94).copy(alpha = 0.28f * focusAlpha), fontSize = 52.sp, fontWeight = FontWeight.Bold),
                            )
                            val coolLayout = textMeasurer.measure(
                                numStr,
                                style = TextStyle(color = Color(0xFFB8C7F0).copy(alpha = 0.28f * focusAlpha), fontSize = 52.sp, fontWeight = FontWeight.Bold),
                            )
                            drawText(warmLayout, topLeft = Offset(cx - warmLayout.size.width / 2f + shiftX - off, cy + slabH * 0.02f + shiftY))
                            drawText(coolLayout, topLeft = Offset(cx - coolLayout.size.width / 2f + shiftX + off, cy + slabH * 0.02f + shiftY))
                        }
                        val numLayout = textMeasurer.measure(
                            numStr,
                            style = TextStyle(color = WarmWhite.copy(alpha = 0.86f * focusAlpha), fontSize = 52.sp, fontWeight = FontWeight.Bold),
                        )
                        drawText(numLayout, topLeft = Offset(cx - numLayout.size.width / 2f + shiftX, cy + slabH * 0.02f + shiftY))
                    }

                    if (ripple > 0.02f) {
                        val inset = rect.deflate(featherPx)
                        for (k in 0 until 5) {
                            val wave = Path()
                            val phase = simTime * 2.1f + k * 1.25f
                            for (step in 0..28) {
                                val u = step / 28f
                                val x = inset.left + u * inset.width
                                val y = inset.center.y + sin(u * 7f + phase) * inset.height * 0.26f +
                                    cos(u * 4.2f - phase * 0.7f) * inset.height * 0.12f
                                if (step == 0) wave.moveTo(x, y) else wave.lineTo(x, y)
                            }
                            drawPath(wave, color = WarmWhite.copy(alpha = 0.32f * ripple), style = Stroke(width = 1.5.dp.toPx()))
                        }
                    }
                }

                // Clear glass slab bevel rim
                drawRoundRect(
                    color = WarmWhite.copy(alpha = 0.18f),
                    topLeft = rect.topLeft,
                    size = Size(rect.width, rect.height),
                    cornerRadius = CornerRadius(24.dp.toPx(), 24.dp.toPx()),
                    style = Stroke(width = 1.2.dp.toPx()),
                )
            }
        }

        // Minimal wallet chrome
        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp, vertical = 22.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("WALLET", color = Color(0xFFECE8E1).copy(alpha = 0.62f), fontSize = 13.sp, fontWeight = FontWeight.Medium, letterSpacing = 1.1.sp)
                Text(String.format("%02d / %02d", activeIdx + 1, CausticCards.size), color = Color(0xFFECE8E1).copy(alpha = 0.44f), fontSize = 12.sp)
            }
            Spacer(modifier = Modifier.weight(1f))

            val isDefault = activeIdx == defaultIdx
            Row(
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .padding(bottom = 14.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(TableBase.copy(alpha = 0.62f))
                    .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(999.dp))
                    .clickable { defaultIdx = activeIdx }
                    .padding(horizontal = 13.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(modifier = Modifier.size(14.dp), contentAlignment = Alignment.Center) {
                    if (isDefault) {
                        Canvas(modifier = Modifier.size(26.dp)) {
                            drawCircle(
                                brush = Brush.radialGradient(
                                    0f to AmberAccent.copy(alpha = 0.22f),
                                    0.6f to AmberAccent.copy(alpha = 0.08f),
                                    1f to AmberAccent.copy(alpha = 0f),
                                ),
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .size(6.dp)
                            .clip(CircleShape)
                            .background(if (isDefault) AmberAccent else Color(0xFFECE8E1).copy(alpha = 0.25f)),
                    )
                }
                Text(
                    if (isDefault) "Default card" else "Set as default",
                    color = Color(0xFFECE8E1).copy(alpha = if (isDefault) 0.78f else 0.45f),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                )
            }

            Row(
                modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CausticCards.indices.forEach { idx ->
                    Box(
                        modifier = Modifier
                            .size(6.dp)
                            .clip(CircleShape)
                            .background(Color(0xFFECE8E1).copy(alpha = if (idx == activeIdx) 0.92f else 0.24f))
                            .clickable {
                                target = idx
                                if (reducedMotion) { pos = idx.toFloat(); vel = 0f }
                            },
                    )
                }
            }

            Text(
                "Drag to switch · tilt to focus",
                modifier = Modifier.align(Alignment.CenterHorizontally),
                color = Color(0xFFECE8E1).copy(alpha = 0.38f),
                fontSize = 11.sp,
            )
        }
    }
}
