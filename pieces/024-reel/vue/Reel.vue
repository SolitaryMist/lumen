<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { mountReel } from '../reel.js';

/* Lumen 024 · Reel. A parallax cover carousel synced to a vernier scale.
   Mount in a container with an explicit height.

   Spring: stiffness 280, damping 30, mass 1.
   Dual-layer internal cover parallax (+/-18px art, +/-8px foil), ambient color bloom with static 3%
   anti-banding grain, and a pixel-aligned vernier scale (>= 2px ticks) with a single amber accent (#FFB547).
   Readout shows clean integer (03 / 07) at rest and expands to decimals during drag/glide.

   Cleanup: onBeforeUnmount removes the reduced-motion listener, cancels rAF, removes all DOM/window
   listeners, closes the Web Audio context, and clears mounted nodes. */

const props = defineProps({
  demo: { type: Boolean, default: false }
});
const emit = defineEmits(['ready']);

const root = ref(null);
let handle = null;
let alive = false;
let mq = null;

function mount() {
  if (handle) {
    handle.destroy();
    handle = null;
  }
  if (!root.value) return;
  const h = mountReel(root.value, { demo: props.demo });
  handle = h;
  h.ready.then(() => {
    if (alive && handle === h) emit('ready', h);
  });
}

function onMotionChange() {
  if (alive) mount();
}

onMounted(() => {
  alive = true;
  mount();
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.addEventListener) mq.addEventListener('change', onMotionChange);
  }
});

watch(() => props.demo, () => {
  if (alive) mount();
});

onBeforeUnmount(() => {
  alive = false;
  if (mq && mq.removeEventListener) mq.removeEventListener('change', onMotionChange);
  mq = null;
  if (handle) {
    handle.destroy();
    handle = null;
  }
});
</script>

<template>
  <div ref="root" class="reel-vue-host" />
</template>

<style scoped>
.reel-vue-host {
  position: relative;
  width: 100%;
  height: 100%;
}
</style>
