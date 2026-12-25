import { useEffect, useRef } from 'react';
import { mountTray } from '../tray.js';

/* Lumen 026 · Tray. A bottom tray that morphs height and corners across steps.
   Mount inside a sized container (uses the page styles from ../index.html).
   Spring parameters: height & corner radius (stiffness 340, damping 32, mass 1);
   open/dismiss (stiffness 310, damping 30, mass 1); pull-to-dismiss drag (stiffness 420, damping 34, mass 1).

   Step content transitions: outgoing scales to 0.97 + fades out in 160 ms; incoming enters after a 40 ms
   delay from +-12 px over 220 ms with cubic-bezier(0.22, 1, 0.36, 1).
   Background app screen scales from 1.0 -> 0.93, shifts -8 px, rounds to 24 px, and dims/desaturates
   linearly with tray presence; pull-down drag inversely interpolates in real time.

   prefers-reduced-motion: disables background scale/shift and uses 160 ms opacity cross-fades.
   The component listens for media query changes and remounts cleanly.
   Pass demo to run the looping showcase, or rec for the deterministic 7.50 s loop.
   Unmount cancels rAF loops, clears timers, removes window listeners, and closes the AudioContext. */

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export default function Tray({ demo = false, rec = false, onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    let handle = null;
    let alive = true;

    const mount = () => {
      if (handle) {
        handle.destroy();
        handle = null;
      }
      if (!ref.current) return;
      const h = mountTray(ref.current, { demo, rec });
      handle = h;
      h.ready.then(() => {
        if (alive && handle === h && readyRef.current) {
          readyRef.current(h);
        }
      });
    };

    mount();
    const mq = typeof matchMedia === 'function' ? matchMedia(REDUCED_QUERY) : null;
    const onChange = () => {
      if (alive) mount();
    };
    if (mq) mq.addEventListener('change', onChange);

    return () => {
      alive = false;
      if (mq) mq.removeEventListener('change', onChange);
      if (handle) {
        handle.destroy();
        handle = null;
      }
    };
  }, [demo, rec]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', ...style }}
    />
  );
}
