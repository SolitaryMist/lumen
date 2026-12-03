import { useEffect, useRef } from 'react';
import { mountTempo } from '../tempo.js';

/* Lumen 014 · Tempo. A tempo dial that keeps the beat.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (tp-*), so the host page is left alone. Needs WebGL1 and Web Audio.

   Matte body 720×432 (portrait 360×400), radius 28, #151517 with a top-left oblique light, 3% grain,
   1px gradient edge and a contact shadow. Three drums 96 wide in a 328×208 window, cylinder R 127.32,
   face pitch 80, graphite #2B2B30, Inter 500 80px #E8E6E1 with odometer carry. Drum light is per pixel:
   0.22 + 0.95·max(0, n·l), l = (−0.18, −0.52, 0.84), times 0.30 + 0.70·cos⁴φ, a white highlight band
   at −6° (0.30) and a bounce at +38° (0.06). Motion blur: 9 samples joined by in-between taps, capped
   at 56 px. The only amber is the lamp #FFB547: 12 ms rise, beat peak 0.62 τ 120 ms, accent peak 1.0
   τ 160 ms, floor 0.06.

   BPM 40–240, step 1, default 128. Drag 20 px per BPM (up = faster), rubber band ×0.3 up to 1.2 steps,
   inertia v0·e^(−4t) handing off below 4 BPM/s to a detent spring (stiffness 420, damping 30, mass 1).
   Wheel 40 units per step (Shift: 100 per 10), arrows ±1, Shift/PageUp/PageDown ±10, Home 40, End 240.
   Jumps over 2 steps use cubic-bezier(0.22, 1, 0.36, 1) for 160 + 22·|Δ| ms (max 520). Press, Space or
   Enter starts and stops the metronome.

   Sound is synthesized: detent click (band-passed noise 3200 Hz plus a 1500→800 Hz tone, ≤ 40 ms, peak
   0.12), beat 880 Hz (peak 0.20) and accent 1320 Hz on beat 1 of each bar (peak 0.30), each cut to zero
   by 120 ms, scheduled 120 ms ahead on the audio clock. Audio only starts after a user gesture.
   prefers-reduced-motion: no entrance, no drift, no blur, 120 ms crossfades, lamp at half strength
   (the module listens for changes).

   Each copy keeps its own canvas, GL context, listeners, audio context and frame loop; unmount
   releases all of them. */

export default function Tempo({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    const handle = mountTempo(ref.current, {});
    let alive = true;
    handle.ready.then(() => { if (alive && readyRef.current) readyRef.current(handle); });
    return () => {
      alive = false;
      handle.destroy();
    };
  }, []);
  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', ...style }}
    />
  );
}
