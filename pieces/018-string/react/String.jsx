import { useEffect, useRef } from 'react';
import { mountString } from '../string.js';

/* Lumen 018 · String. A wire that sets its value as the sound fades.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (sg-*), so the host page is left alone. Needs Canvas 2D and Web Audio.

   Body 720×432 (portrait 360×440), radius 28, #16171A, with a recessed graphite panel. The wire runs
   520 u between two anchors; its shape is the closed-form solution of the damped 1D wave equation with
   8 modes (visual fundamental 1.5 Hz, T60 2.8 s). After a release the wire leaves 14 echo wires 16 ms
   apart and a soft envelope band of the first two modes. One amber dot rides the wire as the value mark.

   Input: press the panel to choose a place (value = position), draw the wire into an arc, let go and it
   rings; the readout settles as the tone fades. A native range input covers the panel for keyboard and
   screen readers: arrows ±1, PageUp / PageDown ±10, Home / End.

   Sound is synthesized: Karplus-Strong on an A minor pentatonic scale (A2 to A4, 11 steps), peak −26 to
   −23 dBFS, a short tick when the value crosses a step and a click on release. Audio starts only after a
   user gesture.

   prefers-reduced-motion: the wire returns flat over 200 ms with no ringing and no echoes; the sound
   stays. The module reads the setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own canvas, listeners, audio context and frame loop; unmount releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function WireString({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountString(ref.current, {});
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
