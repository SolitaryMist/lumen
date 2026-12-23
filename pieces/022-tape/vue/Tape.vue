<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { mountTape } from '../tape.js';

/* Lumen 022 · Tape. Dual reels that shift pitch as you wind the tape.
   Mount in a box that has a height. The module registers Inter Var from ../inter-var.woff2 and injects
   its own prefixed styles (tp-*), so the host page is left alone. Draws on a 2D canvas and uses Web Audio.

   Drag either reel round its centre and it follows the pointer angle 1:1; drag the bar between the bottom
   guide rollers to wind forward or back. The drag speed sets the playback rate and pitch. Let go and the
   reels coast, then settle back into 1× play within about 0.5 s if the tape was playing. A short press on
   the head, or Space, plays or pauses. Sound only starts after a user gesture.

   prefers-reduced-motion: no tension wave on the tape and no breathing of the head light. The module reads
   the setting when it mounts, so this component remounts it when it changes.

   Cleanup: unmount destroys the handle (frame loop, resize observer, listeners, audio context, DOM and
   styles) and removes the media-query listener. */

const emit = defineEmits(['ready']);
const host = ref(null);
let handle = null;
let alive = false;
let mq = null;

function mount() {
  if (handle) handle.destroy();
  const h = mountTape(host.value, {});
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
  if (handle) handle.destroy();
  handle = null;
});
<\/script>

<template>
  <div ref="host" class="tape-host" />
</template>

<style scoped>
.tape-host { position: relative; width: 100%; height: 100%; }
</style>
