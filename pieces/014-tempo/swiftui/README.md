# Tempo — SwiftUI

A tempo dial that keeps the beat.

Lumen piece 014 in SwiftUI.

> **Note:** Source only: not compiled, not run on a device.

## Setup

1. Add `TempoView.swift` and `TempoDrums.metal` to an iOS 17+ target. The drums use `.colorEffect` with a stitchable Metal shader.
2. Bundle Inter (variable, `Inter`) and list it under `UIAppFonts`.
3. Use `TempoView()`.

## How it maps to the web piece

- **Body and layout:** the 360-wide portrait design is used. The body is 360×400, radius 24, #151517. It has a top-left oblique light, a narrow light band, a bottom-right vignette, 3% grain, a 1 pt gradient edge and a contact shadow.
- **Drums:** three drums sit in a 328×208 window. The cylinder is R 127.32, the face pitch is 80, and the odometer carry is the same as `tempo.js`.
  - `TempoDrums.metal` is a line-for-line port of the WebGL fragment shader. Light is per pixel: 0.22 + 0.95·max(0, n·l) with l = (−0.18, −0.52, 0.84), times 0.30 + 0.70·cos⁴φ.
  - There is a highlight band at −6° (0.30) and a bounce at +38° (0.06).
  - Motion blur uses 9 samples joined by in-between taps, capped at 56 pt.
- **Input:**
  - Drag is 20 pt per BPM (up = faster), with a rubber band ×0.3 up to 1.2 steps.
  - Inertia is v0·e^(−4t), handing off below 4 BPM/s to the detent spring (stiffness 420, damping 30, mass 1).
  - The spring is integrated per frame, so it matches the web curve exactly. In SwiftUI terms it is `.spring(response: 0.31, dampingFraction: 0.73)`.
  - Jumps over 2 steps use cubic-bezier(0.22, 1, 0.36, 1) for 160 + 22·|Δ| ms (max 520).
  - Keyboard: ↑/→ is +1, ↓/← is −1, Shift or PageUp/PageDown is ±10, Home is 40, End is 240, and Space/Return starts or stops. VoiceOver can adjust the value.
- **Sound:** an `AVAudioEngine` source node mixes pre-rendered voices on a sample counter, with lookahead scheduling (25 ms timer, 120 ms ahead).
  - Voices: a detent click (3200 Hz band-passed noise plus a 1500→800 Hz tone, ≤ 40 ms, peak 0.12 × speed factor) and a beat at 880 Hz (peak 0.20). The accent is 1320 Hz on beat 1 of each bar (peak 0.30), cut to zero at 120 ms.
  - A light haptic plays with each click.
- **Lamp:** #FFB547. It rises over 12 ms before the beat. A beat peaks at 0.62 with τ 120 ms, an accent at 1.0 with τ 160 ms, and the floor is 0.06. Timing comes from the audio frame counter minus output latency.
- **No pointer:** a guide (128 → 140 → 120) then a drift 130 − 10·cos(2πt/10 s). A connected mouse or trackpad hover switches to pointer mode, which rests at 128.
- **Reduce Motion:** no entrance, no drift and no blur. Changes use 120 ms crossfades, and the lamp is at half strength.
- The 7.5 s rec loop is not driven here; this view is the live piece.

## Differences from the web build

- There is no compressor node. Each voice buffer is normalized to its exact peak, and a static −6 dBFS / 12:1 curve guards overlaps.
- There is no scroll-wheel input.

The Swift and Metal in this folder were never compiled and have not been run on a device.
