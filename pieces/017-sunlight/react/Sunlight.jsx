import { useEffect, useRef } from 'react';
import { mountSunlight } from '../sunlight.js';

/* Lumen 017 · Sunlight. A switch that lets the sun in.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (sn-*), so the host page is left alone. Needs WebGL2 and Web Audio.

   Matte body 720×432 (portrait 360×440), radius 28, #151517. The switch track is a 600×176 capsule of
   warm-grey plaster wall; the dial is a raised plaster disc (Ø128, 14 u high) that travels 424 u. The
   dial's travel is the sun's path: p = 0 is evening skylight, p = 1 the sun through a skylight window.
   Every pixel is projected along the sun direction onto a tilted window plane (penumbra grows with
   distance), the air is integrated along the view ray in 32 steps so the shaft carries the mullion gaps,
   64 deterministic motes light up only inside the beam, and the dial casts a gnomon shadow.

   Motion: a toggle runs cubic-bezier(0.45, 0, 0.25, 1) over 1100 ms to 5 u past the end, then 220 ms
   back. Dragging the dial carries the sun with no lag; release springs 420 / 40. After switching on the
   sun keeps drifting west by 0.7° (the patch creeps 6 u). Without a mouse a short guide plays: on, a
   guided drag to the middle and back, off.

   Input: click or tap the track or the title, drag the dial, Space / Enter toggle, ← off, → on.
   role="switch" with aria-checked, labelled by the visible "Sunlight".

   Sound is synthesized: air (band-passed noise that opens with the dial's speed, panned with the edge of
   the light) and a settle knock on plaster at the top of each move, through a soft limiter. Audio only
   starts after a user gesture.

   prefers-reduced-motion: no entrance, no guide, still motes, and a toggle crossfades over 200 ms; no
   air. The module reads the setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own canvas, GL context, listeners, audio context and frame loop; unmount
   releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Sunlight({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountSunlight(ref.current, {});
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
