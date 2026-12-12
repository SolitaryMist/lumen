# Silk — Jetpack Compose

Lumen piece 016
Subtitle: A silk tab bar that turns over to the light.

Source only: not compiled, not run on a device.

## Requirements

- Android 13 (API 33) or later for the full shader (AGSL `RuntimeShader`).
- Below Android 13 a CPU fallback runs the same shading at one sample per 3×3 device pixels, drawn with filtering and without the dither: softer folds, and the frame cost on older phones is unknown. Older versions have not been tested.
- Not compiled and not checked against the web piece for look or sound.

## Integration

1. Drop `Silk.kt` into a Compose module (Material 3 for `Text`) and import your app's `R`.
2. Add Inter (variable) as `res/font/inter.ttf`.
3. Call `Silk(Modifier.fillMaxSize())`.

## How it maps to the web piece

- **Body and layout:** both web layouts are kept. Landscape is a 720×432 dp body, radius 28, with a 600×104 silk strip in a 616×120 recess; portrait (narrow and tall) is 360×440, radius 24, with a 320×72 strip and the silk geometry at ×0.6. The body is #151517 with a top-left oblique light, a narrow light band, a bottom-right vignette, 3% grain (same seed as the web tile), a 1 dp gradient edge and a contact shadow.
- **Motion:** each edge of the selected segment is its own move, stepped at a fixed 240 Hz.
  - The lead edge runs `cubic-bezier(0.55, 0, 0.25, 1)` over 560 / 720 / 880 ms for a move of 1 / 2 / 3 tabs, goes 3 u past the target (2 u in portrait) and comes back over 180 ms with `cubic-bezier(0.45, 0, 0.55, 1)`.
  - The trailing edge starts 70 ms later (+30 ms per extra tab) and takes 60 ms longer. A move that interrupts another keeps the edge's speed.
  - Fold strength follows each edge's speed (low-passed with τ 40 ms) over 900 u/s (540 in portrait).
- **Material:**
  - On Android 13+ an AGSL `RuntimeShader` is a line-for-line port of the WebGL fragment shader in `silk.js`, with the same constants. The 64×64 blue noise (void and cluster, same seed as the web build) goes in as a bitmap read raw with `setInputBuffer`.
  - Base ripple (4.5 u, 190 / 260×110 u, 7.5 s period), the travelling fold (height 2 → 9 u, bow 6 u, valley shade), a small curl at each resting edge and its shadow.
  - Bright face: two drape folds leaning at 46.5° and 47.4°, one with an S of 8 u, the other 3 u; each a narrow bell core (σ 2.55 u) in a wide glow that falls off fast on one side (6 u) and slowly on the other (18–19.5 u). The folds sway 10 u with the ripple.
  - Dark face: a broad sheen from the vertical tangent, lightly modulated by 3 u threads; a moving fold lights one line at its outer foot.
  - Tone `pow(1 − exp(−1.6c), 1/2.2)` between #1C1A18 and #F2EEE6, then a static ±1 step dither.
  - Below 13, the same math runs on the CPU into a bitmap with one sample per 3×3 device px.
- **Light:** two lights at ±0.58; with a mouse they lean up to 0.22 towards it (spring 170 / 22). Without one, a guide plays after the entrance (tab 2, then 4, then one step every 2.4 s) and the light drifts ±0.10 over 9 s.
- **Labels and dot:** label colour follows how much of each segment shows the bright face (#8A8A8A → #E8E6E1, #B4B2AD when the mouse is near, 120 ms). The amber dot #FFB547 (6 dp, 36 dp glow 0.22 → 0.08 → 0) sits under the middle of the bright face.
- **Input:** tap or click a tab; ←/→ move one tab (held keys repeat every 160 ms after 400 ms), Home and End go to the first and last tab. Tabs are `selectable` with `Role.Tab` in a `selectableGroup` labelled "Library".
- **Sound:** an `AudioTrack` float stream at 48 kHz mixes everything through the soft limiter tanh(1.2·x) / tanh(1.2).
  - Rustle: looped xorshift noise through a band-pass at 2600 + 1800·a Hz (Q 0.9), level 0.030·a², panned with the lead edge.
  - Settle: a 140 ms sine falling 220 → 165 Hz (τ 40 ms, peak 0.08) with a 3200 Hz noise front, played when the lead edge reaches the top of its overshoot, at least 120 ms apart. Sound On/Off ramps over 20 ms. Audio starts with the first gesture.
  - Each settle plays `CLOCK_TICK` haptics.
- **Animations off** (`ANIMATOR_DURATION_SCALE` = 0): no entrance, no guide, no folds or curl motion, a fixed light, and selection crossfades over 160 ms; no rustle.

## Differences from the web build

- The settle note is scheduled one audio block late (about 11 ms) relative to the frame that triggers it.
- Text is placed from the CSS line-box offsets with `lineHeight` equal to the font size, so labels can sit up to about 1 dp off.
- The 7.5 s rec loop is not driven here; this is the live piece.

The Kotlin in this folder was never compiled and has not been run on a device.
