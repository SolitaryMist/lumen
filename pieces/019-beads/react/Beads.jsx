import { useEffect, useRef } from 'react';
import { mountBeads } from '../beads.js';

/* Lumen 019 · Beads. A stepper you can count by ear.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (bd-*), so the host page is left alone. Needs Canvas 2D and Web Audio.

   Porcelain-white body 720×432 (portrait 360×440), radius 28. A steel rail runs between a − and a + disc;
   the count is the number of indigo-glazed porcelain beads on it, 0 to 8 (starts at 4, the entrance adds one).
   + sends a bead out from behind its disc: 40 ms to 1300 u/s, then it meets the stack; the impulse is handed
   on 14 ms per bead and the far bead lifts 10 u (a second 2.5 u lift). − takes the leftmost bead in behind
   the − disc on an arc and the others close up 30 ms apart. Motion is closed-form on a fixed 1/240 s clock.

   Input: the two discs are real buttons ("Add a bead", "Remove a bead"); holding one repeats after 420 ms,
   every 260 ms. The body is a spinbutton: ↑ → add, ↓ ← remove, Home / End to 0 / 8. Without hover a 7.5 s
   demonstration plays until the first tap.

   Sound is synthesized: a three-mode porcelain note (C5…E6, one step per bead) with a short click, a low
   tock on release, ticks as beads close up, through tanh(1.2x)/tanh(1.2). Audio starts after a gesture.

   prefers-reduced-motion: no flight and no lift; a bead is added or removed with a 200 ms crossfade.
   The module reads the setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own layout, canvases, listeners, audio context and frame loop; unmount releases them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Beads({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountBeads(ref.current, {});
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
  return <div ref={ref} className={className} style={{ position: 'relative', width: '100%', height: '100%', ...style }} />;
}
