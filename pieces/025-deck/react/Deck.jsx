import { useEffect, useRef } from 'react';
import { mountDeck } from '../deck.js';

/* Lumen 025 · Deck. Stacked cards that expand in place and pull back mid motion.
   Mount in a container with an explicit height. The module injects its own styles if not already present on the host
   page, and renders five editorial music/podcast cards in an interruptible spring stack.

   Stack physics: stiffness 300, damping 28, mass 1. Back cards peek +14px (scale 0.94, opacity 0.86) and +26px
   (scale 0.88, opacity 0.62) with luminous 1px edges. Tap the front card to expand in place (stiffness 320,
   damping 32, mass 1) with continuous shared-element interpolation on artwork, title, and the single warm amber
   (#FFB547) playback scrubber. Pull down (>80px or downward release velocity) to interrupt and spring back into the
   stack at any point. Keyboard: ArrowLeft / ArrowRight to cycle, Enter / Space to toggle, Escape to dismiss.

   prefers-reduced-motion: switches to a 180ms linear in-place crossfade with no 3D tilt. The component remounts
   automatically when the media query changes.

   Pass demo to auto-play the interactive showcase, or rec for the deterministic 7.50s closed loop.
   Unmount cancels the frame loop, removes all listeners, closes the audio context, and detaches the stage DOM. */

const QUERY = '(prefers-reduced-motion: reduce)';

export default function Deck({ demo = false, rec = false, onReady, style, className }) {
  const ref = useRef(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    let handle = null;
    let alive = true;
    const mount = () => {
      if (handle) handle.destroy();
      const h = mountDeck(ref.current, { demo, rec });
      handle = h;
      h.ready.then(() => {
        if (alive && handle === h && readyRef.current) readyRef.current(h);
      });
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
  }, [demo, rec]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', background: '#0A0B0D', ...style }}
    />
  );
}
