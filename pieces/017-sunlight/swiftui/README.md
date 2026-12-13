# Sunlight — SwiftUI

Lumen piece 017
Subtitle: A switch that lets the sun in.

Source only: not compiled, not run on a device.

## Requirements

- iOS 17 or later for the full wall (`.colorEffect` with a `[[ stitchable ]]` Metal shader, `onKeyPress`).
- iOS 16 gets a reduced wall: the six window panes projected on the CPU as parallelograms with a 4 pt blur, plus the dial's capsule shadow. No shaft, no motes, no plaster grain, no keyboard shortcuts (VoiceOver still toggles it).
- Not compiled and not checked against the web piece for look or sound.

## Setup

1. Add `SunlightView.swift` and `SunlightShader.metal` to an app target (the shader is found through `ShaderLibrary.sunlight`).
2. Add Inter (variable) to the target and list it under `UIAppFonts`, so `.custom("Inter", …)` resolves.
3. Show `SunlightView()` full screen.

## How it maps to the web piece

- **Body and layout:** both web layouts are kept. Landscape is a 720×432 body, radius 28, with a 600×176 plaster track (radius 88) and a Ø128 dial that travels 424 u; portrait (narrow and tall) is 360×440, radius 24, with a 320×96 track, a Ø68 dial, and the scene lengths at ×320/600 (the plaster grain cell is not scaled).
- **Sun:** p is the dial's travel. h = 1 − (1 − p)², τx = 1.8 − 2.8h, τy = 0.42 + 0.03·sin(πp); azimuth +60.9° → −45°, elevation 11.5° → 24.2° → 16.5°. The sun is gated off below p = 0.08 (sstep).
- **Drift:** after switching on, the sun keeps moving west by 0.7° (the patch creeps 6 u at y = 88), easing in and out; switching off freezes it, and it resets once the sun is below the window.
- **Rim:** a 1 u inner highlight follows the capsule edge: `col = mix(col, 1, 0.03)`, about +6 levels over the dark wall, almost nothing on bright light. The iOS 16 fallback adds the same ring as a white 3% even-odd fill.
- **Light:** each pixel is projected along the sun onto the skylight plane z = 150 + 0.5·y (window 40–384 × 71–314, so at full on the whole right end of the capsule sits in the light even at the end of the drift; two mullions at x = 146.7 and 253.3 and a transom, 10 u). Penumbra w = clamp(0.045·(t − 215), 1.5, 14). Plaster albedo (0.74, 0.71, 0.665) with low mottle; a fine grain (2 / 4.5 u) shows only through n·d. The dial casts a gnomon shadow (capsule, 14 u along τ) and has contact occlusion. Cool skylight through the same window from a fixed direction is the only light when off.
- **Shaft and motes:** the air is integrated along the view ray through the window-shaped beam with a static per-pixel offset, so the mullion gaps show in the haze. 64 motes (40 in portrait), seeded like the web build, drift with a 7.5 s period and only show inside the beam.
- **First-frame cap:** the direct light, the shaft and the motes never lift past their level at the web loop's first frame (p = 0.6 mid-move), as in the web build.
- **Motion:** toggle = cubic-bezier(0.45, 0, 0.25, 1) over 1100 ms to 5 u past the end, then 220 ms back with cubic-bezier(0.45, 0, 0.55, 1); interrupting keeps the speed. Drag carries the sun with no lag; past the ends the dial follows 6·tanh(e/6). Release springs 420 / 40 with the release speed (≤ 1500 u/s); over 400 u/s the direction decides, else p ≥ 0.5. Fixed 240 Hz step.
- **Guide without a mouse:** on, rest 0.6 s, a guided drag from p = 1 to 0.5 and back over 2.7 s (raised cosine, eased in and out), rest 0.78 s, off, rest 0.78 s, repeat. Silent; the first gesture stops it.
- **Dot:** #3A3A3C → #FFB547 over p 0.35–0.65, 8 u, 14 u right of "Sunlight", with a solid radial glow (0.22 → 0.08 → 0). It is the only amber.
- **Sound:** air (looped xorshift noise, band-pass 700 + 900·k Hz, Q 0.7, level 0.022·k², ×0.6 when switching off, panned with the leading edge of the light) and a settle knock at the top of each move (2.2 kHz noise band τ 5 ms + sine 180 → 140 Hz τ 35 ms, ×0.84 pitch when off, 120 ms, at least 120 ms apart), through tanh(1.2x)/tanh(1.2). Sound On/Off ramps over 20 ms. Audio starts with the first gesture.
- **Input and access:** tap the track or "Sunlight" to toggle; press on the dial and move 4 u to carry the sun. Space / Return toggle, ← off, → on (iOS 17+). The card is a `Toggle` with a custom `ToggleStyle` and reads as "Sunlight, switch, on/off".
- **Pointer:** a Mac, an iOS app on a Mac, or a connected mouse or trackpad (`GCMouse`) count as a fine pointer at launch; hover events switch it on later. Without one the guide plays.
- **Reduce Motion:** no entrance, no guide, still motes, no air, and a toggle crossfades over 200 ms between the two end states.
- **Haptics:** a soft impact with each settle.

## Differences from the web build

- The shader has one sun sample per frame (the 24-sample shutter exists only in the web ?rec loop).
- The dial's edge is antialiased over 0.75 scene units instead of 0.75 device pixels.
- Audio runs at the session's sample rate; the air filter coefficients update every 32 samples.
- The 7.5 s rec loop is not driven here; this is the live piece.

The Swift and Metal in this folder were never compiled and have not been run on a device.
