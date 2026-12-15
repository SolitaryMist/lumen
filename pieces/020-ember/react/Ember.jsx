import { useEffect, useRef } from 'react';
import { mountEmber } from '../ember.js';

/* Lumen 020 · Ember. An incense timer that burns down to ash.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects its own
   prefixed styles (em-*), so the host page is left alone. Canvas 2D and Web Audio, no WebGL.

   Warm charcoal body 720×432 (portrait 360×440), radius 28. A bone-white stick (Ø16 u, 520 u = 3:00) is held level
   in a clay block; the ember at its right end is the only amber on the page and burns to the left, so the remaining
   length reads like a progress bar, and the room light dims with it. Ash builds out to the right as a chain of rigid
   links, sags, opens at the first joint and breaks at 44.2 u; the far part falls and turns to grains in 0.62 s.
   Smoke is three layers on analytic paths that repeat every 7.5 s: 40 haze clumps, 3 main wisps, 56 fine threads
   (20 / 2 / 24 on coarse pointers).

   Input: press the stick to take hold of the ember and move it to set the time (right knocks the ash off first,
   left turns the passed stick to dust); a short press pauses or resumes; a press relights it once burned out.
   Keyboard: ← → ±5 s, PageUp / PageDown ±15 s, Home / End, Space / Enter. role="spinbutton", aria-label
   "Incense timer", aria-valuetext "mm:ss left".

   Sound is synthesized: ember crackle, ash break, grains, the knock and the end tick, each rendered once and scaled
   to its peak, through a soft limiter. Audio only starts after a user gesture.

   prefers-reduced-motion: no smoke lines (one still soft cloud), no sag or fall, no jitter. The module reads the
   setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own canvas, listeners, audio context and frame loop; unmount releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Ember({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountEmber(ref.current, {});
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
