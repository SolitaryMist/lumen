<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { mountResonance } from '../resonance.js';

/* Lumen 013 · Resonance. Sand settles into the shape of a sound.
   Mount in a box that has a height. The host registers JetBrains Mono 400 (jetbrains-mono.woff2).
   Needs WebGL2 with float render targets; without them a Canvas 2D fallback runs the same field.

   Square metal plate, side = min(560px, 72vh, 86vw), radius 6px, plate #17171A with a top-left
   raking light (#262629 to #121215). Background #0B0B0C. Sand #E8E6E1 at 0.85, grains 2.0–3.2
   device px, contact shadow 1.2 px, a ~6 px density glow at 0.10, per-grain brightness 0.75–1.0.
   Labels (LUMEN, Resonance, Hz, Sound) sit outside the plate at 13px, #8A8780.

   Chladni field u = cos(nπx)cos(mπy) ± cos(mπx)cos(nπy) on x,y ∈ [−1,1]. Signs alternate along
   the mode list so (2,3) is minus and (1,4) is plus. During a switch the fields are mixed and
   divided by max(rms(mix), 0.35·rms(uA)), then multiplied back by rms(uA) so a settled mode
   keeps the accepted force. Blend t is an ease-out over 1.2 s (0.4 s slide, 0.8 s fill).
   vel = −0.35 · ∇(u²) + random walk; walk floor 0.10, |u| band 0.085, 5% hoppers.
   60k grains on desktop, 30k on mobile; dt 1/120, two substeps per 1/60 frame.

   Pointer x maps to a continuous mode index; a spring (stiffness 120, damping 20, mass 1) follows
   it in live play. Press is a knock (walk peaks at 2.2× over 300 ms, plus a 0.5 plate-width/s lift).
   Sound is off by default: a sine at the current frequency, gain 0.08, 40 ms ramps.
   Auto play holds 2.8 s then switches 1.2 s along the mode list.
   prefers-reduced-motion: a still (2,3), with a 300 ms fade if the mode changes
   (the module listens for changes).

   Each copy keeps its own canvas, GL context, listeners, audio and frame; unmount releases all of them. */

const props = defineProps({ seed: { type: Number, default: undefined } });
const root = ref(null);
let handle = null;

function mount() {
  handle = mountResonance(root.value, { seed: props.seed });
}
function unmount() {
  if (handle) {
    handle.destroy();
    handle = null;
  }
}

onMounted(mount);
watch(() => props.seed, () => { unmount(); mount(); });
onBeforeUnmount(unmount);
</script>

<template>
  <div ref="root" style="position:relative;width:100%;height:100%"></div>
</template>
