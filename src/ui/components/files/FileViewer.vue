<script setup lang="ts">
/** Un fichier en grand, sans l'enregistrer. Fenêtre native : Échap la ferme et le focus revient au fichier. */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';

import { tr } from '../../../shared/i18n';
import { errorMessage } from '../../api';
import { formatBytes } from '../../format';
import LoadState from '../../settings/shared/LoadState.vue';
import Icon from '../Icon.vue';
import PdfPages from './PdfPages.vue';
import { imageType, kindByName } from './preview';
import SheetPages from './SheetPages.vue';

const props = defineProps<{ file: { name: string; size: number }; url: string }>();
const emit = defineEmits<{ close: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);
const kind = computed(() => kindByName(props.file.name));
const bytes = shallowRef<Uint8Array | null>(null);
const image = ref<string | null>(null);
const text = ref<string | null>(null);
const error = ref<string | null>(null);
const unreadable = computed(() =>
  tr('Ce fichier ne s’affiche pas ici : enregistre-le pour l’ouvrir.'),
);
const stop = new AbortController();

async function load(): Promise<void> {
  error.value = null;
  try {
    const response = await fetch(props.url, { signal: stop.signal });
    if (!response.ok) throw new Error(tr('Ce fichier n’a pas pu être lu. Réessaie.'));
    const content = new Uint8Array(await response.arrayBuffer());
    if (kind.value === 'image') {
      const type = imageType(content);
      if (!type) throw new Error(unreadable.value);
      image.value = URL.createObjectURL(new Blob([content], { type }));
    } else if (kind.value === 'text') text.value = new TextDecoder().decode(content);
    bytes.value = content;
  } catch (e) {
    if (!stop.signal.aborted) error.value = errorMessage(e);
  }
}
onMounted(() => {
  dialog.value?.showModal();
  // Ce qu'on ne sait pas montrer ne se télécharge pas pour rien
  if (kind.value) void load();
});
onBeforeUnmount(() => {
  stop.abort();
  if (image.value) URL.revokeObjectURL(image.value);
});
function onClick({ target }: MouseEvent): void {
  if (target instanceof HTMLElement && target.hasAttribute('data-backdrop')) dialog.value?.close();
}
</script>

<template>
  <dialog ref="dialog" :aria-label="file.name" @close="emit('close')" @click="onClick">
    <header>
      <p>
        <b class="ellipsis">{{ file.name }}</b>
        <span class="muted small">{{ formatBytes(file.size) }}</span>
      </p>
      <a class="btn" :href="url" :download="file.name"
        ><Icon name="download" :size="17" /><span class="wide">{{ tr('Enregistrer') }}</span></a
      >
      <button
        type="button"
        class="btn icon"
        :aria-label="tr('Fermer (Échap)')"
        :title="tr('Fermer (Échap)')"
        @click="dialog?.close()"
      >
        <Icon name="x" :size="20" />
      </button>
    </header>
    <div class="stage" data-backdrop>
      <p v-if="!kind">{{ unreadable }}</p>
      <LoadState v-else-if="!bytes" :ready="false" :error="error" @retry="load" />
      <PdfPages v-else-if="kind === 'pdf'" :bytes="bytes" />
      <SheetPages v-else-if="kind === 'sheet'" :bytes="bytes" />
      <p v-else-if="error" role="alert">{{ error }}</p>
      <img v-else-if="image" :src="image" :alt="file.name" @error="error = unreadable" />
      <pre v-else>{{ text }}</pre>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  position: fixed;
  inset: 0;
  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--sunken);
  color: var(--text);
  overscroll-behavior: contain;
}

dialog[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}

header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px 10px 20px;
  background: var(--raised);
}

header p {
  display: flex;
  flex: 1;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

header .small {
  flex: none;
}

.stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  align-content: safe center;
  padding: 24px;
  overflow: auto;
}

img {
  max-width: 100%;
  border-radius: var(--r-sm);
}

pre {
  width: min(100%, 900px);
  padding: 24px;
  border-radius: var(--r);
  background: var(--raised);
  font-size: var(--fs-14);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 860px) {
  .stage {
    padding: 12px;
  }

  .wide {
    display: none;
  }
}
</style>
