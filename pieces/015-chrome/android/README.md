# Chrome — Jetpack Compose

Lumen piece 015
Subtitle: A volume control with a liquid metal level.

Source only: not compiled, not run on a device.

## Requirements

- Android 13 (API 33) or later for the full shader (AGSL `RuntimeShader`).
- Below Android 13 a CPU fallback runs the same shading at one sample per 3×3 device pixels: softer edges, and the frame cost on older phones is unknown. Older versions have not been tested.
- Not compiled and not checked against the web piece for look or sound.

## Integration

1. Drop `Chrome.kt` into a Compose module (Material 3 for `Text`) and import your app's `R`.
2. Add Inter (variable) as `res/font/inter.ttf`.
3. Call `Chrome(Modifier.fillMaxSize())`.

## How it maps to the web piece

- **Body and layout:** both web layouts are kept. Landscape is 720×432 dp, radius 28; portrait (narrow and tall) is 360×400 dp, radius 24, with the groove at ×0.5. The body is #151517 with a top-left oblique light, a narrow light band, a bottom-right vignette, 3% grain (same seed as the web tile), a 1 dp gradient edge and a contact shadow.
- **Liquid:** a 48-node spring chain at a fixed 240 Hz step, the same integration as `chrome.js`.
  - Head stiffness 306, damping 12.5 (35 with animations off); links 3000 / 14; ground damping 2; rest length eases with τ 0.14 s.
  - Surface tension: 6 smoothing passes at λ 0.35, ratios clamped to 0.3–1.8, then a 20 u capillary blur.
  - The column keeps its base width of 128 everywhere. Only the head widens, at most +10 %, while it is displaced or moving (0.10·tanh(energy / 90), eased over the last 190 → 64 u). The head may run at most 16 u past the 100 mark.
  - Below 1 the liquid gathers into an 88 bead centred at x 120: 240 ms in with `CubicBezier(0.3, 0, 0.1, 1)`, 200 ms out with `CubicBezier(0.2, 0, 0, 1)`, a 5 Hz quiver that decays at 8/s, and a 1.25× glow on the dot for 400 ms.
- **Material:**
  - On Android 13+ an AGSL `RuntimeShader` is a line-for-line port of the WebGL fragment shader. The width profile goes in as a 1281×1 bitmap (16 bits per sample, read raw with `setInputBuffer`), one sample every 0.5 u.
  - A per-pixel mirror of a procedural studio, written as luminances: horizon −0.35 with a 16-level line, strips at +0.35 / +0.80 (190), a dark band at +0.68 (45), sky 150→200, floor 40→100, side panels at 235 and a key strip with grid breaks at 200 / 340 / 480.
  - Constant F0 (0.86, 0.87, 0.90), exposure 1.1, a 3 u rim lift of at most 16 levels, and a tilt limit that eases from 40° to 54° on the column and 70° to 88° on the bead.
  - The key gain is 2.6 × (1 + S⁶), where S follows the filling speed over 1100 u/s with τ 4 ms, so the release flick is the brightest moment. The key strip drifts ±0.04 over 7.5 s.
  - Below 13, the same math runs on the CPU into a bitmap with one sample per 3×3 device px, drawn with filtering. It is softer at the outline than the shader.
- **Dot and number:** the amber dot #FFB547 (8 dp, glow radius 22 with a solid radial gradient 0.22 → 0.08 → 0) and the number both read the drawn head of the liquid, so they always agree.
- **Input:**
  - Drag anywhere in the groove: the value is the groove position, (x − 120) / 4.8.
  - Keys: ←/→ and ↓/↑ are ±1, Shift or PageUp/PageDown are ±10, Home is 0, End is 100. Held keys repeat every 40 ms after 400 ms. Key, wheel and drag changes ease over 140 ms with an ease-out cubic.
  - The mouse wheel moves 40 units per step (Shift: 100 per 10 steps); one notch counts as 40 units.
  - Semantics: `progressBarRangeInfo` 0–100, `stateDescription` "84 percent", `setProgress`.
- **Sound:** an `AudioTrack` float stream mixes everything on a frame counter.
  - The 7.5 s bed (96 BPM, three bars: pads of 5 notes × 2 saws ±7 cents through a 900 ± 300 Hz low-pass, bass, plucks) is rendered once on a worker thread and looped. Its level follows (v/100)^1.6 with τ 45 ms; at 0 it holds 300 ms, then ramps to true zero in 60 ms.
  - Feedback voices: a detent 1500→1100 Hz at each multiple of 10 (peak 0.04 drag, 0.06 keys, at least 36 ms apart), a bead drop 540→180 Hz with a 2400 Hz noise tick (peak 0.10, 60 ms after the bead forms), a rise 220→400 Hz (peak 0.06) and an edge tone at 700 Hz (peak 0.07) when pushing past 100.
  - A flow hiss follows the head speed: band-pass 700 + 900·(speed / 800) Hz, level 0.028 above 24 u/s.
  - Feedback and hiss go through the same soft limiter, tanh(1.2·x) / tanh(1.2). Sound On/Off ramps over 20 ms. Audio starts with the first gesture.
  - Each detent plays `CLOCK_TICK` haptics.
- **No mouse:** an entrance (the bead holds 400 ms, then the liquid fills to 62 and the number counts up with it), then a guide 62 → 78 → 42 and a drift 60 − 18·cos(2πt/9 s). A mouse ends it, and a mouse at start fills to 84 instead.
- **Animations off** (`ANIMATOR_DURATION_SCALE` = 0): no entrance and no guide, a damped head, no head bulge, no quiver, a fixed key strip, linear 120 ms bead changes, no flow hiss, and keys set the value at once.
- The 7.5 s rec loop is not driven here; this is the live piece.

## Differences from the web build

- The pad saws are polyBLEP, not the Web Audio band-limited sawtooth, and the oscillator phases of the tails from the previous pass are continuous rather than restarted.
- The audio runs at 48 kHz regardless of the device rate.
- Text is placed from Inter's ascender (0.96875 em) instead of the CSS line box, so labels can sit up to about 1 dp off.

The Kotlin in this folder was never compiled and has not been run on a device.
