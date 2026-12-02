# Tempo — Jetpack Compose

Lumen piece 014
Subtitle: A tempo dial that keeps the beat.

Source only: not compiled, not run on a device.

## Integration

1. Drop `Tempo.kt` into a Compose module (Material 3 for `Text`) and import your app's `R`.
2. Add Inter (variable) as `res/font/inter.ttf`.
3. Call `Tempo(Modifier.fillMaxSize())`.

## How it maps to the web piece

- **Body and layout:** the 360-wide portrait design is used. The body is 360×400 dp, radius 24, #151517. It has a top-left oblique light, a narrow light band, a bottom-right vignette, 3% grain (same seed as the web tile), a 1 dp gradient edge and a contact shadow.
- **Drums:** three drums sit in a 328×208 window. The cylinder is R 127.32, the face pitch is 80, and the odometer carry is the same as `tempo.js`.
  - On Android 13+ an AGSL `RuntimeShader` is a line-for-line port of the WebGL fragment shader. Light is per pixel: 0.22 + 0.95·max(0, n·l) with l = (−0.18, −0.52, 0.84), times 0.30 + 0.70·cos⁴φ.
  - There is a highlight band at −6° (0.30) and a bounce at +38° (0.06).
  - Motion blur uses 9 samples joined by in-between taps, capped at 56 dp.
  - Below 13, a strip fallback draws 2 px rows with the same per-row light and falloff, plus up to 5 blur taps. It has no etched digit edge and no amber edge light.
- **Input:**
  - Drag is 20 dp per BPM (up = faster), with a rubber band ×0.3 up to 1.2 steps.
  - Inertia is v0·e^(−4t), handing off below 4 BPM/s to the detent spring (stiffness 420, damping 30, mass 1).
  - The spring is integrated per frame. In Compose terms it is `spring(dampingRatio = 0.73f, stiffness = 420f)`.
  - Jumps over 2 steps use `CubicBezierEasing(0.22f, 1f, 0.36f, 1f)` for 160 + 22·|Δ| ms (max 520).
  - The mouse wheel moves 40 units per step (Shift: 100 per 10 steps).
  - Keys: arrows ±1, Shift/PageUp/PageDown ±10, Home/End, Space/Enter.
  - Semantics: `progressBarRangeInfo`, `stateDescription` "128 BPM", `setProgress`.
- **Sound:** an `AudioTrack` float stream mixes pre-rendered voices on a frame counter, with lookahead scheduling (25 ms tick, 120 ms ahead).
  - Voices: a detent click (3200 Hz band-passed noise plus a 1500→800 Hz tone, ≤ 40 ms, peak 0.12 × speed factor) and a beat at 880 Hz (peak 0.20). The accent is 1320 Hz on beat 1 of each bar (peak 0.30), cut to zero at 120 ms.
  - Each click plays `CLOCK_TICK` haptics.
- **Lamp:** #FFB547. It rises over 12 ms before the beat. A beat peaks at 0.62 with τ 120 ms, an accent at 1.0 with τ 160 ms, and the floor is 0.06. Timing comes from the heard frame (`AudioTrack.getTimestamp`).
- **No mouse:** a guide (128 → 140 → 120) then a drift 130 − 10·cos(2πt/10 s). A mouse switches to pointer mode, which rests at 128.
- **Animations off** (`ANIMATOR_DURATION_SCALE` = 0): no entrance, no drift and no blur. Changes use 120 ms crossfades, and the lamp is at half strength.
- The 7.5 s rec loop is not driven here; this is the live piece.

## Differences from the web build

- There is no compressor node. Each voice buffer is normalized to its exact peak, and a static −6 dBFS / 12:1 curve guards overlaps.

The Kotlin in this folder was never compiled and has not been run on a device.
