<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { mountDeck } from '../deck.js';

/* Lumen 025 · Deck. Stacked cards that expand in place and pull back mid motion.
   Mount in a container with an explicit height. The module injects its own styles if not already present on the host
   page, and runs a real rAF spring state machine for stacking (k=300, d=28) and shared-element expansion (k=320, d=32).

   Single amber accent (#FFB547) stays on the playback scrubber bridge; expanded play button uses warm white (#F4F2EE).
   prefers-reduced-motion uses a 180ms in-place transition with no tilt and remounts automatically when toggled.
   onUnmounted removes the media listener, cancels rAF, closes Web Audio, and cleans up every DOM node and listener. */

const props = defineProps({
  demo: { type: Boolean, default: false },
  rec: { type: Boolean, default: false },
});
const emit = defineEmits(['ready']);
const root = ref(null);
let handle = null;
let alive = false;
let mq = null;

function mount() {
  if (handle) handle.destroy();
  const h = mountDeck(root.value, { demo: props.demo, rec: props.rec });
  handle = h;
  h.ready.then(() => {
    if (alive && handle === h) emit('ready', h);
  });
}

function onChange() {
  if (alive) mount();
}

onMounted(() => {
  alive = true;
  mount();
  mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (mq) mq.addEventListener('change', onChange);
});

watch(() => [props.demo, props.rec], () => {
  if (alive) mount();
});

onUnmounted(() => {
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
  <div ref="root" style="position:relative;width:100%;height:100%;background:#0A0B0D"></div>
</template>
