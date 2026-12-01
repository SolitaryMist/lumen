# Resonance — SwiftUI

Sand settles into the shape of a sound.

Lumen piece 013 in SwiftUI.

> **Note:** Source only: not compiled, not run on a device.

## Setup

1. Add `ResonanceView.swift` to an iOS 17+ target (Metal compute is required for the 60,000-grain plate).
2. Bundle JetBrains Mono Regular (`JetBrainsMono-Regular`) and list it under `UIAppFonts`.
3. Use `ResonanceView()`, or `ResonanceView(seed: 13)` for a repeatable start.

## How it maps to the web piece

- Metal compute updates 60,000 particles (the same count as the web desktop path) with the Chladni field, plus/minus signs, analytic RMS normalization and ease-out 1.2 s switch from `resonance.js`.
- Contact shadows and sharp grains are rendered into an off-screen scene; a ~6 px downsampled density is composited onto the drawable as an #E8E6E1 glow at strength 0.10, under the sharp scene. The first drawable pass is the top-left raking plate (#262629 to #121215).
- Plate: side = min(560 pt, 72 vh, 86 vw), radius 6 pt. Labels (LUMEN, Resonance, Hz, Sound) sit outside the plate at 13 pt, #8A8780.
- Pointer x maps to a continuous mode index; a spring (stiffness 120, damping 20, mass 1) follows it. Press is a knock (walk peaks at 2.2× over 300 ms, plus a 0.5 plate-width/s lift).
- Sound is off by default: an `AVAudioEngine` sine at the current frequency, gain 0.08, 40 ms ramps.
- Auto play holds 2.8 s then switches 1.2 s along the mode list.
- Reduce Motion: a still (2,3), with a 300 ms fade if the mode changes.
- The 8 s rec loop is not driven here; this view is the live piece.

The Swift and Metal in this folder were never compiled and have not been run on a device.
