import { useEffect, useRef } from 'react';
import { mountTape } from '../tape.js';

/* Lumen 022 · Tape. Dual reels that shift pitch as you wind the tape.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (tp-*), so the host page is left alone. Draws on a 2D canvas and uses Web Audio.

   Cold-graphite deck 720×432 (portrait 360×548), radius 28, #16171A, with a frosted acrylic window over
   two reels of iron-oxide tape. The packs trade area as the position moves, and each reel turns at w = v / R.
   Drag either reel round its centre and it follows the pointer angle 1:1; drag the bar between the bottom
   guide rollers to wind forward or back. The drag speed sets the playback rate and pitch. Let go and the
   reels coast, then settle back into 1× play within about 0.5 s if the tape was playing. A short press on
   the head, or Space, plays or pauses.

   Sound is synthesized: a 12 s electric-piano loop read at the signed tape rate, plus short mechanical
   clicks, through a soft limiter. Audio only starts after a user gesture.

   prefers-reduced-motion: no tension wave on the tape and no breathing of the head light. The module reads
   the setting when it mounts, so this component remounts it when it changes.

   Each copy keeps its own canvas, listeners, audio context and frame loop; unmount releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Tape({ onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountTape(ref.current, {});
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
