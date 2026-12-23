import { useEffect, useRef } from 'react';
import { mountAperture } from '../aperture.js';

/* Lumen 021 · Aperture. Nine anodized blades that open and close by stop.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (ap-*), so the host page is left alone. Needs Canvas 2D and Web Audio.

   Body 720×432 (portrait 360×480), radius 28, #16171A, with a recessed panel. Nine curved matte black
   blades (arc radius 118 u) form the opening, stacked in a cycle so blade 8 lies under blade 0. Six stops:
   f/1.4, f/2, f/2.8, f/4, f/5.6, f/11; the piece starts at f/2.8. One amber light sits in the opening and
   grows with it.

   Input: turn the outer ring or drag around the centre, pick a stop on the scale, wheel, or keyboard
   (ArrowUp / ArrowRight open one stop, ArrowDown / ArrowLeft close one, Home / End go to the ends). While
   held, the ring holds near each stop and lets go between stops; on release it settles with a spring
   (wn 28 rad/s, zeta 0.69, about 4% overshoot).

   Sound is synthesized: a short metal pulse plus a ratchet seat on each stop, peak about −25 to −23 dBFS,
   through a safety limiter. Audio starts only after a user gesture.

   prefers-reduced-motion: stops change at once with no spring and no demo loop. The module reads the
   setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own canvas, listeners, audio context and frame loop; unmount releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Aperture({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountAperture(ref.current, {});
      handle = h;
      h.ready.then(() => { if (alive && handle === h && readyRef.current) readyRef.current(h); });
    };
    mount();
    const mq = typeof matchMedia === 'function' ? matchMedia(QUERY) : null;
    const onChange = () => { if (alive) mount(); };
    if (mq) mq.addEventListener('change', onChange);
    return () => {
      alive = false;
      if (mq) mq.removeEventListener('change', onChange);
      if (handle) handle.destroy();
      handle = null;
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
