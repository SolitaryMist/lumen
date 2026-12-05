import { useEffect, useRef } from 'react';
import { mountChrome } from '../chrome.js';

/* Lumen 015 · Chrome. A volume control with a liquid metal level.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (cr-*), so the host page is left alone. Needs WebGL1 and Web Audio.

   Matte body 720×432 (portrait 360×400), radius 28, #151517 with a top-left oblique light, 3% grain,
   1px gradient edge and a contact shadow. A 640×160 groove holds the liquid: a 48-node spring chain
   (head stiffness 306, damping 12.5; links 3000 / 14) whose drawn width is 128 at rest and only the head
   widens, at most +10 %, while it moves. The metal is a per-pixel mirror of a procedural studio (no image
   files): horizon −0.35, strips at +0.35 / +0.80, a dark band at +0.68, sky 150→200, floor 40→100, side
   panels and a key strip whose gain rises with the filling speed. Below 1 the liquid gathers into an
   88 bead (240 ms in, 200 ms out) that reflects the studio as a sphere. The amber dot #FFB547 and the
   number both read the drawn head of the liquid.

   Volume 0–100, step 1, default 84. Drag in the groove, arrows ±1, Shift/PageUp/PageDown ±10, Home 0,
   End 100, wheel 40 units per step (Shift: 100 per 10). Detent ticks every 10, at least 36 ms apart.

   Sound is synthesized: a 7.5 s bed at 96 BPM (pads, bass, plucks) under a volume curve (v/100)^1.6,
   a detent tone 1500→1100 Hz, a bead drop 540→180 Hz with a 2400 Hz noise tick, a rise 220→400 Hz, an
   edge tone at 700 Hz and a flow hiss that follows the head speed, all through a soft limiter. Audio only
   starts after a user gesture.

   prefers-reduced-motion: no entrance and no guide, a damped head (damping 35), no head bulge, no
   quiver, a fixed key strip, 120 ms bead crossfades and no flow hiss. The module reads the setting
   when it mounts, so this component remounts it when the setting changes.

   Each copy keeps its own canvas, GL context, listeners, audio context and frame loop; unmount
   releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Chrome({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountChrome(ref.current, {});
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
