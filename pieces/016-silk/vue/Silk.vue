<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { mountSilk } from '../silk.js';

/* Lumen 016 · Silk. A silk tab bar that turns over to the light.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (sk-*), so the host page is left alone. Needs WebGL1 and Web Audio.

   Matte body 720×432 (portrait 360×440), radius 28, #151517 with a top-left oblique light, 3% grain and a
   contact shadow. A 600×104 strip of two-faced silk sits in a recess: four tabs (Songs, Albums, Artists,
   Radio) of 150 u each. The selected segment shows the warm bright face (#F2EEE6 highlights), the others
   the dark face (#1C1A18 shadows). Changing tabs pushes a fold along the strip; the region it passes turns
   over, and its light with it. The amber dot #FFB547 follows the middle of the bright face.

   Motion: the lead edge moves with cubic-bezier(0.55, 0, 0.25, 1) over 560 / 720 / 880 ms for one, two or
   three tabs, goes 3 u past the target and comes back over 180 ms; the trailing edge starts 70 ms later.
   The material is drawn per pixel (no image files): a base ripple, the travelling fold, a small curl at
   each resting edge, drape folds with a soft core and a long glow on the bright face, a broad vertical
   sheen on the dark face, and a static blue-noise dither.

   Click or tap a tab, ← → (held keys repeat every 160 ms after 400 ms), Home, End. With a mouse the light
   leans a little towards it; without one the bar runs a short guide.

   Sound is synthesized: a rustle (band-passed noise that opens with the lead fold's speed) and a settle
   note 220→165 Hz when the lead edge reaches the end of its move, through a soft limiter. Audio only
   starts after a user gesture.

   prefers-reduced-motion: no entrance and no guide, no fold travel (the bright face crossfades over
   160 ms), a still light and no rustle. The module reads the setting when it mounts, so this component
   remounts it when the setting changes.

   Each copy keeps its own canvas, GL context, listeners, audio context and frame loop; unmount
   releases all of them. */

const emit = defineEmits(['ready']);
const root = ref(null);
let handle = null;
let alive = false;
let mq = null;

function mount() {
  if (handle) handle.destroy();
  const h = mountSilk(root.value, {});
  handle = h;
  h.ready.then(() => { if (alive && handle === h) emit('ready', h); });
}
function onChange() { if (alive) mount(); }

onMounted(() => {
  alive = true;
  mount();
  mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (mq) mq.addEventListener('change', onChange);
});

onBeforeUnmount(() => {
  alive = false;
  if (mq) mq.removeEventListener('change', onChange);
  mq = null;
  if (handle) {
    handle.destroy();
    handle = null;
  }
});
</script>

<template>
  <div ref="root" style="position:relative;width:100%;height:100%"></div>
</template>
