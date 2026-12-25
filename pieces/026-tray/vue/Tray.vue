<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { mountTray } from '../tray.js';

/* Lumen 026 · Tray. A bottom tray that morphs height and corners across steps.
   Mount inside a sized container (uses the page styles from ../index.html).
   Spring parameters: height & corner radius (stiffness 340, damping 32, mass 1);
   open/dismiss (stiffness 310, damping 30, mass 1); pull-to-dismiss drag (stiffness 420, damping 34, mass 1).

   prefers-reduced-motion: disables background scale/shift and uses 160 ms opacity cross-fades.
   Cleanup: onUnmounted removes the media query listener, cancels rAF loops, clears timers,
   closes the Web Audio context, and detaches all DOM listeners. */

const props = defineProps({
  demo: { type: Boolean, default: false },
  rec: { type: Boolean, default: false }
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
  const h = mountTray(root.value, { demo: props.demo, rec: props.rec });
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
  <div ref="root" style="position:relative;width:100%;height:100%;display:grid;place-items:center"></div>
</template>
