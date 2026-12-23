import { useEffect, useRef } from 'react';
import { mountFrost } from '../frost.js';

/* Lumen 023 · Frost. A hold-to-confirm button under a thin layer of frost.
   Mount in a box that has a height. The module injects its own prefixed styles (fr-*) and draws the Inter Var
   face loaded by the host (the web page preloads ../inter-var.woff2). WebGL frost shader with a 2D canvas fallback.

   Landscape body 720×432, radius 28; portrait (narrow and tall) body 360×450, radius 24, button 281×118 (78% of the
   body width). Idle: cold silver-blue Voronoi frost covers the deep charcoal glass button and the label stays legible.
   Press and hold: one amber heat core (#FFB547) at the press point spreads, the frost retreats along crystal
   boundaries, and after 1.40 s the button clears and reads UNLOCKED. Release early: the heat goes out in 180 ms and
   the frost grows back from the outer edge in about 0.55 s. Keyboard: hold Space or Enter.

   Sound is synthesized with Web Audio (ice crackle, warm hum, unlock chime, refrost hiss) through a compressor and a
   brickwall ceiling at -23 dBFS. Audio only starts after a user gesture.

   prefers-reduced-motion: the frost thins and returns evenly instead of spreading fronts, and the confirm sweep is
   skipped. The module reads the setting when it mounts, so this component remounts it when it changes.

   Pass demo to auto-play the 7.5 s loop. Each copy keeps its own canvas, listeners, audio context and frame loop;
   unmount releases all of them. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Frost({ demo = false, onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountFrost(ref.current, { demo });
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
  }, [demo]);
  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', ...style }}
    />
  );
}
