# Aperture — Jetpack Compose

Lumen piece 021
Subtitle: Nine anodized blades that open and close by stop.

Source only: not compiled, not run on a device.

## Integration

1. Drop `Aperture.kt` into a Compose module.
2. Show `Aperture(Modifier.fillMaxSize(), reducedMotion = ...)`. The composable fills the space it is given and picks the landscape or portrait layout from its size.

## How it maps to the web piece

- Both web layouts: landscape 720×432, portrait 360×480.
- Nine curved blades, arc radius 118 u, stacked in a cycle: blade 0 is drawn first, then 1–8, then blade 0 again on its own layer with blade 1 punched out, so blade 8 lies under blade 0.
- Six stops f/1.4, f/2, f/2.8, f/4, f/5.6, f/11. Starts at f/2.8.
- While held the ring is pulled toward each stop; on release a spring (wn 28 rad/s, zeta 0.69) settles it.
- Turn the ring or drag around the centre, or pick a stop on the scale. The semantics progress action moves between stops.
- Sound: synthesized ratchet per stop (metal pulse plus seat tone), capped at −22.5 dBFS. Audio starts on the first gesture.
- Reduce Motion: stops change at once, no spring.
- Simplified compared with the web piece: no static grain on the blades, no warm edge reflection near the opening, flat contact shadow.
