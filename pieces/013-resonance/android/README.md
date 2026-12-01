# Resonance — Jetpack Compose

Lumen piece 013
Subtitle: Sand settles into the shape of a sound.

Source only: not compiled, not run on a device.

## Integration

1. Drop `Resonance.kt` into a Compose module (Material 3 for `Text`) and import your app's `R`.
2. Add JetBrains Mono Regular as `res/font/jetbrains_mono_regular.ttf`.
3. Call `Resonance(Modifier.fillMaxSize())`. Pass `seed` for a repeatable start.

## How it maps to the web piece

- Native simplification from the spec: 20,000 CPU particles (one third of the web desktop count) stepped on `Dispatchers.Default`, drawn with `Canvas`. The field, plus/minus signs, RMS-normalized mix, ease-out 1.2 s switch, walk floor, band and hoppers match `resonance.js`.
- A cheap downsampled density bitmap (~6 px blur, glow #E8E6E1 at 0.10) is drawn under the sharp grains. Grains are 2.0–3.2 px with a 1.2 px contact shadow and 0.75–1.0 brightness.
- Plate: side = min(560.dp, 72 vh, 86 vw), radius 6.dp, #17171A with a top-left raking light. Labels (LUMEN, Resonance, Hz, Sound) sit outside the plate at 13.sp, #8A8780.
- Pointer x maps to a continuous mode index; a spring (stiffness 120, damping 20, mass 1) follows it. Press is a knock (walk peaks at 2.2× over 300 ms, plus a 0.5 plate-width/s lift).
- Sound is off by default: an `AudioTrack` sine at the current frequency, gain 0.08, 40 ms ramps.
- Auto play holds 2.8 s then switches 1.2 s along the mode list.
- When system animations are off (`ANIMATOR_DURATION_SCALE` = 0): a still (2,3), with a 300 ms fade if the mode changes.
- At 20k grains the ridges are a little thinner than on the 60k web plate; that is the expected cost of the CPU budget.

The Kotlin in this folder was never compiled and has not been run on a device.
