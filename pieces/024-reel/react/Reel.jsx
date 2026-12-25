import { useEffect, useRef } from 'react';
import { mountReel } from '../reel.js';

/* Lumen 024 · Reel. A parallax cover carousel synced to a vernier scale.
   Mount in a container with an explicit height. The module injects its own styles if needed and uses the
   Inter Var face loaded by the host page.

   Seven editorial covers sit in depth with +/-18px dual-layer internal window parallax, dynamic ambient
   color bloom, and a linked pixel-aligned vernier scale (>= 2px ticks). Drag either the covers or the
   vernier rail, scroll with wheel/trackpad, or use Left/Right arrow keys.

   Spring: stiffness 280, damping 30, mass 1 (carries release velocity with <= 4px overshoot).
   Readout: clean integer (03 / 07) at rest, expanding to two decimals (03.42 / 07) only while dragging
   or gliding, then settling back after 180ms. Single amber accent (#FFB547) on the center vernier focal
   indicator, diamond pointer, and active readout value.

   Sound is synthesized with Web Audio through a compressor (peak < -20 dBFS) and unlocks on user gesture.
   prefers-reduced-motion disables 3D tilt and parallax while keeping a 160ms crossfade.
   Unmount cancels rAF, removes all listeners, closes AudioContext, and cleans up DOM nodes. */

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export default function Reel({ demo = false, onReady, style, className }) {
  const hostRef = useRef(null);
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
      if (!hostRef.current) return;
      const h = mountReel(hostRef.current, { demo });
      handle = h;
      h.ready.then(() => {
        if (alive && handle === h && readyRef.current) {
          readyRef.current(h);
        }
      });
    };

    mount();

    const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(REDUCED_MOTION_QUERY)
      : null;
    const onMotionChange = () => {
      if (alive) mount();
    };
    if (mq && mq.addEventListener) mq.addEventListener('change', onMotionChange);

    return () => {
      alive = false;
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMotionChange);
      if (handle) {
        handle.destroy();
        handle = null;
      }
    };
  }, [demo]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', ...style }}
    />
  );
}
