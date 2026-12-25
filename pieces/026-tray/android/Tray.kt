// Lumen 026 — Tray (Jetpack Compose)
// Progressive bottom tray with adaptive height & corner radius morphing,
// single amber accent discipline, and interruptible pull-to-dismiss depth coupling.
// Source only: not compiled, not run on a device or emulator.

package studio.lumen.tray

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.pow
import kotlin.math.roundToInt

private val BgOuter = Color(0xFF0A0B0D)
private val BgTray = Color(0xFF161820)
private val TextPrimary = Color(0xFFF4F2EE)
private val TextDark = Color(0xFF111216)
private val TextSecondary = Color(0xFF9297A3)
private val Amber = Color(0xFFFFB547)

private const val SPRING_STIFFNESS = 340f
private const val SPRING_DAMPING_RATIO = 0.88f

private enum class TrayStep(val cornerDp: Float) {
    SELECT(28f),
    CONFIGURE(30f),
    CONFIRM(28f),
    DONE(26f)
}

@Composable
fun TrayScreen(
    reduceMotion: Boolean = false,
    modifier: Modifier = Modifier
) {
    var isOpen by remember { mutableStateOf(true) }
    var step by remember { mutableStateOf(TrayStep.SELECT) }
    var formatIndex by remember { mutableIntStateOf(0) }
    var rateIndex by remember { mutableIntStateOf(0) }
    var limiterEnabled by remember { mutableStateOf(true) }
    var dragOffsetPx by remember { mutableFloatStateOf(0f) }

    val formats = remember { listOf("WAV 24-bit", "FLAC", "ALAC") }
    val rates = remember { listOf("48 kHz", "96 kHz") }

    val rawPresence = if (!isOpen) 0f else (1f - (dragOffsetPx / 340f).coerceIn(0f, 1f))
    val presence by animateFloatAsState(
        targetValue = rawPresence,
        animationSpec = if (reduceMotion) tween(160) else spring(
            dampingRatio = SPRING_DAMPING_RATIO,
            stiffness = SPRING_STIFFNESS
        ),
        label = "trayPresence"
    )

    val trayCorner by animateDpAsState(
        targetValue = step.cornerDp.dp,
        animationSpec = if (reduceMotion) tween(160) else spring(
            dampingRatio = SPRING_DAMPING_RATIO,
            stiffness = SPRING_STIFFNESS
        ),
        label = "trayCorner"
    )

    val appScale = if (reduceMotion) 1f else 1f - presence * 0.07f
    val appShiftY = if (reduceMotion) 0f else -presence * 24f
    val appCorner = (presence * 24f).dp

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(BgOuter)
    ) {
        // Background Studio Screen with real-time depth coupling
        Column(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = appScale
                    scaleY = appScale
                    translationY = appShiftY
                    alpha = 1f - presence * 0.32f
                }
                .clip(RoundedCornerShape(appCorner))
                .background(
                    Brush.verticalGradient(
                        listOf(Color(0xFF13161D), Color(0xFF0E1015))
                    )
                )
                .padding(20.dp)
        ) {
            Text("STUDIO · MASTER 04", color = TextSecondary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(4.dp))
            Text("Nocturne in D", color = TextPrimary, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(16.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color.White.copy(alpha = 0.035f))
                    .padding(16.dp)
            ) {
                Text("Nocturne in D (Final)", color = TextPrimary, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                Text("3 Stems · -14.0 LUFS", color = TextSecondary, fontSize = 12.sp)
            }

            Spacer(Modifier.weight(1f))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.08f))
                    .clickable {
                        if (step == TrayStep.DONE) step = TrayStep.SELECT
                        dragOffsetPx = 0f
                        isOpen = true
                    },
                contentAlignment = Alignment.Center
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(Amber))
                    Text("Share or Export", color = TextPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // Scrim
        if (presence > 0.01f) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF040507).copy(alpha = presence * 0.44f))
                    .clickable {
                        dragOffsetPx = 0f
                        isOpen = false
                    }
            )
        }

        // Progressive Dynamic Tray
        if (isOpen) {
            Surface(
                color = BgTray,
                shape = RoundedCornerShape(trayCorner),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(12.dp)
                    .fillMaxWidth()
                    .offset { IntOffset(0, dragOffsetPx.roundToInt()) }
                    .border(1.dp, Color.White.copy(alpha = 0.10f), RoundedCornerShape(trayCorner))
                    .animateContentSize(
                        animationSpec = if (reduceMotion) tween(160) else spring(
                            dampingRatio = SPRING_DAMPING_RATIO,
                            stiffness = SPRING_STIFFNESS
                        )
                    )
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragEnd = {
                                if (dragOffsetPx > 100f) {
                                    isOpen = false
                                }
                                dragOffsetPx = 0f
                            },
                            onDragCancel = { dragOffsetPx = 0f }
                        ) { _, dragAmount ->
                            val next = dragOffsetPx + dragAmount
                            dragOffsetPx = if (next >= 0f) next else -(-next).pow(0.72f) * 1.35f
                        }
                    }
            ) {
                Column(modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
                    // Drag pill
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterHorizontally)
                            .width(36.dp)
                            .height(4.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.22f))
                    )
                    Spacer(Modifier.height(12.dp))

                    AnimatedContent(
                        targetState = step,
                        transitionSpec = {
                            val enter = fadeIn(tween(220, delayMillis = 40)) +
                                slideInVertically(tween(220, delayMillis = 40)) { if (reduceMotion) 0 else 12 }
                            val exit = fadeOut(tween(160)) + scaleOut(tween(160), targetScale = if (reduceMotion) 1f else 0.97f)
                            enter togetherWith exit
                        },
                        label = "trayStep"
                    ) { activeStep ->
                        when (activeStep) {
                            TrayStep.SELECT -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Share Master", color = TextPrimary, fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold)
                                TrayActionItem("Export Audio Stems", "Lossless WAV or FLAC bundle", accent = true) {
                                    step = TrayStep.CONFIGURE
                                }
                                TrayActionItem("Create Listening Link", "Private stream with expiry", accent = false) {
                                    step = TrayStep.CONFIGURE
                                }
                                TrayActionItem("Issue Studio Pass", "Signed lossless transfer key", accent = false) {
                                    step = TrayStep.CONFIGURE
                                }
                            }

                            TrayStep.CONFIGURE -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("Export Stems", color = TextPrimary, fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold)
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                    formats.forEachIndexed { idx, label ->
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(36.dp)
                                                .clip(RoundedCornerShape(9.dp))
                                                .background(if (idx == formatIndex) Color(0xFF282D3A) else Color.Black.copy(alpha = 0.28f))
                                                .clickable { formatIndex = idx },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(label, color = if (idx == formatIndex) TextPrimary else TextSecondary, fontSize = 12.sp)
                                        }
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                    rates.forEachIndexed { idx, label ->
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(36.dp)
                                                .clip(RoundedCornerShape(9.dp))
                                                .background(if (idx == rateIndex) Color(0xFF282D3A) else Color.Black.copy(alpha = 0.28f))
                                                .clickable { rateIndex = idx },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(label, color = if (idx == rateIndex) TextPrimary else TextSecondary, fontSize = 12.sp)
                                        }
                                    }
                                }
                                // Single amber accent on Step 1: True-Peak Limiter switch
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(15.dp))
                                        .background(Color.White.copy(alpha = 0.032f))
                                        .padding(horizontal = 13.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column {
                                        Text("True-Peak Limiter", color = TextPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                                        Text("Ceiling at -1.0 dBTP", color = TextSecondary, fontSize = 11.5.sp)
                                    }
                                    Switch(
                                        checked = limiterEnabled,
                                        onCheckedChange = { limiterEnabled = it },
                                        colors = SwitchDefaults.colors(checkedTrackColor = Amber, checkedThumbColor = TextPrimary)
                                    )
                                }
                                TrayPrimaryButton("Continue") { step = TrayStep.CONFIRM }
                            }

                            TrayStep.CONFIRM -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("Confirm Transfer", color = TextPrimary, fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold)
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(17.dp))
                                        .background(Color.White.copy(alpha = 0.032f))
                                        .padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text("Output: ${formats[formatIndex]} · ${rates[rateIndex]}", color = TextPrimary, fontSize = 13.sp)
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Box(
                                            Modifier
                                                .size(6.dp)
                                                .clip(CircleShape)
                                                .background(if (limiterEnabled) Amber else TextSecondary)
                                        )
                                        Text(
                                            if (limiterEnabled) "True-Peak Limiter Enabled" else "True-Peak Limiter Off",
                                            color = TextPrimary,
                                            fontSize = 13.sp
                                        )
                                    }
                                }
                                TrayPrimaryButton("Export Now") { step = TrayStep.DONE }
                            }

                            TrayStep.DONE -> Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(50.dp)
                                        .clip(CircleShape)
                                        .background(Amber.copy(alpha = 0.14f))
                                        .border(1.dp, Amber.copy(alpha = 0.36f), CircleShape),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text("✓", color = Amber, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                                }
                                Text("Master Exported", color = TextPrimary, fontSize = 16.5.sp, fontWeight = FontWeight.SemiBold)
                                Text("${formats[formatIndex]} · ${rates[rateIndex]}", color = TextSecondary, fontSize = 12.5.sp)
                                TrayPrimaryButton("Done") { isOpen = false }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
    }
}

@Composable
private fun TrayActionItem(title: String, subtitle: String, accent: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(17.dp))
            .background(Color.White.copy(alpha = 0.032f))
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(if (accent) Amber.copy(alpha = 0.10f) else Color.White.copy(alpha = 0.06f)),
            contentAlignment = Alignment.Center
        ) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(if (accent) Amber else TextPrimary))
        }
        Column {
            Text(title, color = TextPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = TextSecondary, fontSize = 12.sp)
        }
    }
}

@Composable
private fun TrayPrimaryButton(label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(46.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(TextPrimary)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = TextDark, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
    }
}
