<script setup lang="ts">
/** Le texte d'un message reçu, isolé de l'application. Ses images du web ne se chargent que si on les
    demande, une fois par personne. */
import { computed, onBeforeUnmount, ref } from 'vue';

import { Icon } from '../../../sdk/components';
import { api, tr, useAction } from '../../../sdk/ui';

import { cleanMail } from './clean';
import { API, imagesChoice } from './mail';

const props = defineProps<{
  html: string;
  title: string;
  sender: string;
  /** On a déjà voulu voir les images de cette personne */
  images: boolean;
}>();

const showImages = computed(() => imagesChoice.get(props.sender) ?? props.images);
const { busy, run } = useAction();
async function choose(shown: boolean): Promise<void> {
  const { sender } = props;
  if (await run('images', () => api.put(`${API}/images`, { address: sender, shown })))
    imagesChoice.set(sender, shown);
}
const mail = computed(() => cleanMail(props.html, showImages.value));

const frame = ref<HTMLIFrameElement | null>(null);
const height = ref(0);
const SMALLEST = 0.55;
let observer: ResizeObserver | null = null;
function measure(): void {
  const body = frame.value?.contentDocument?.body;
  if (!body) return;
  // Un message plus large que l'écran rétrécit, comme dans une messagerie de téléphone ; trop large, il défile de côté
  body.style.zoom = '1';
  const available = frame.value!.clientWidth;
  const ratio = Math.max(SMALLEST, Math.min(1, available / body.scrollWidth));
  body.style.zoom = String(ratio);
  height.value =
    Math.ceil(body.getBoundingClientRect().height) +
    (body.scrollWidth * ratio > available + 2 ? 18 : 0);
}
function onLoad(): void {
  observer?.disconnect();
  const body = frame.value?.contentDocument?.body;
  if (!body) return;
  measure();
  observer = new ResizeObserver(measure);
  observer.observe(body);
}
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <p v-if="mail.hasRemoteImages && !showImages" class="images">
    <Icon name="image" :size="17" />
    <span class="grow">{{
      tr('Images masquées : les afficher dit à l’expéditeur que tu as ouvert son message.')
    }}</span>
    <button type="button" class="btn sm" :disabled="!!busy" @click="choose(true)">
      {{ tr('Toujours les afficher') }}
    </button>
  </p>
  <iframe
    ref="frame"
    sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    :srcdoc="mail.page"
    :title="title"
    :style="{ height: `${height}px` }"
    @load="onLoad"
  ></iframe>
  <button
    v-if="mail.hasRemoteImages && showImages"
    type="button"
    class="link small hide"
    :disabled="!!busy"
    @click="choose(false)"
  >
    {{ tr('Ne plus afficher ses images') }}
  </button>
</template>

<style scoped>
iframe {
  display: block;
  width: 100%;
  border: 0;
}

.hide {
  justify-self: start;
}

.images {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 14px;
  border-radius: var(--r);
  background: var(--sunken);
  color: var(--text-2);
  font-size: var(--fs-14);
  line-height: 1.4;
}

.images .btn {
  flex: none;
  background: var(--raised);
}
</style>
