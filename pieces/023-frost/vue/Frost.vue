<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { mountFrost } from '../frost.js';

/* Lumen 023 · Frost. A hold-to-confirm button under a thin layer of frost.
   Mount in a box that has a height. The module injects its own prefixed styles (fr-*). WebGL frost shader with a
   2D canvas fallback.

   Landscape body 720×432, radius 28; portrait body 360×450, radius 24, button 281×118 (78% of the body width).
   Press and hold: one amber heat core at the press point spreads, the frost retreats along crystal boundaries, and
   after 1.40 s the button clears and reads UNLOCKED. Release early: the frost grows back from the outer edge in
   about 0.55 s. Keyboard: hold Space or Enter.

   Sound is synthesized with Web Audio through a compressor and a brickwall ceiling at -23 dBFS, and only starts
   after a user gesture.

   prefers-reduced-motion: the frost thins and returns evenly, and the confirm sweep is skipped. The module reads
   the setting when it mounts, so this component remounts it when the setting changes.

   Cleanup: unmount removes the media listener, cancels the frame loop, closes the audio context and removes every
   node and listener the module added. */

const props = defineProps({ demo: { type: Boolean, default: false } });
const emit = defineEmits(['ready']);
const root = ref(null);
let handle = null;
let alive = false;
let mq = null;

function mount() {
  if (handle) handle.destroy();
  const h = mountFrost(root.value, { demo: props.demo });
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

watch(() => props.demo, () => { if (alive) mount(); });

onBeforeUnmount(() => {
  alive = false;
  if (mq) mq.removeEventListener('change', onChange);
  mq = null;
  if (handle) {
    handle.destroy();
    handle = null;
  }
});
<\/script>

<template>
  <div ref="root" style="position:relative;width:100%;height:100%"></div>
</template>
