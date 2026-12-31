<script setup lang="ts">
/**
 * Du HTML d'un inconnu. L'application autour le nettoie et le mesure (`ui.html`) ; ici, il s'affiche dans un cadre à lui, où
 * rien ne s'exécute.
 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { kitHost } from './host';

const props = defineProps<{ html: string; title: string; images?: Record<string, string> }>();
const emit = defineEmits<{
  /** Les images du web qui y sont : elles ne se chargent pas toutes seules */
  remote: [urls: string[]];
}>();

const box = ref<HTMLElement | null>(null);
const shown = shallowRef<{ page: string; height: number; remote: string[] } | null>(null);
let width = 0;
let turn = 0;
async function draw(): Promise<void> {
  const mine = (turn += 1);
  const { html, images } = props;
  const next = await kitHost().call('ui.html', { html, images, width });
  if (mine !== turn) return;
  shown.value = next as typeof shown.value;
  emit('remote', shown.value!.remote);
}
watch(() => [props.html, props.images], draw);

let timer = 0;
const sizes = new ResizeObserver(() => {
  const next = box.value?.clientWidth ?? 0;
  if (!next || next === width) return;
  const first = !width;
  width = next;
  window.clearTimeout(timer);
  if (first) void draw();
  else timer = window.setTimeout(draw, 120);
});
onMounted(() => sizes.observe(box.value!));
onBeforeUnmount(() => {
  window.clearTimeout(timer);
  sizes.disconnect();
});
</script>

<template>
  <div ref="box">
    <!-- Un cadre neuf à chaque texte : en changer sur place ajouterait une étape au retour arrière -->
    <iframe
      v-if="shown"
      :key="shown.page"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      :srcdoc="shown.page"
      :title="title"
      :style="{ height: `${shown.height}px` }"
    ></iframe>
  </div>
</template>

<style scoped>
iframe {
  display: block;
  width: 100%;
  border: 0;
}
</style>
