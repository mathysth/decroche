<script setup>
/**
 * The page receives what is dropped on it: files from the computer, or a document being moved. An element with
 * `data-folder` (the client's id) and `data-name` is a folder to drop on. `pick()` opens the file chooser.
 */
import { computed, ref } from 'vue';
import { t } from 'decroche';

import { dragged } from '../store.js';

const props = defineProps({
  /** The open folder, { id, name }; null: the team's documents */
  folder: { type: Object, default: null },
  /** Nothing can be added to the open folder */
  closed: Boolean,
  store: { type: Object, required: true },
});

const picker = ref(null);
defineExpose({ pick: () => picker.value?.click() });
function picked({ target }) {
  const files = [...target.files];
  target.value = '';
  props.store.add(files, props.folder?.id);
}

/** Where it would land if dropped now; `inside`: a folder on the page, not the page itself */
const place = ref(null);
function placeOf({ dataTransfer, target }) {
  const file = dragged.value;
  if (props.store.busy.value || !(file || dataTransfer.types.includes('Files'))) return null;
  const { folder: id, name } = target.closest?.('[data-folder]')?.dataset ?? {};
  if (id) return { folder: { id: Number(id), name }, inside: true };
  return file || props.closed ? null : { folder: props.folder, inside: false };
}
function over(event) {
  place.value = placeOf(event);
  event.dataTransfer.dropEffect = !place.value ? 'none' : dragged.value ? 'move' : 'copy';
}
/** Left the page, not just moved from one element to another */
function leave({ currentTarget, relatedTarget }) {
  if (!currentTarget.contains(relatedTarget)) place.value = null;
}
function drop(event) {
  const found = placeOf(event);
  const file = dragged.value;
  place.value = null;
  dragged.value = null;
  if (!found) return;
  if (file) props.store.move(file, found.folder);
  else props.store.add([...event.dataTransfer.files], found.folder?.id);
}

const target = computed(() => (place.value?.inside ? place.value.folder.id : null));
const hint = computed(() => {
  const name = place.value?.folder?.name;
  if (!name) return t('Add for the whole team');
  return dragged.value ? t('File under {name}', { name }) : t('Add to {name}', { name });
});
</script>

<template>
  <div class="area" @dragover.prevent="over" @dragleave="leave" @drop.prevent="drop">
    <slot :target="target" />
    <input ref="picker" hidden type="file" multiple @change="picked" />
    <span v-if="place && !place.inside" class="outline"></span>
    <p v-if="place" class="where" role="status">{{ hint }}</p>
  </div>
</template>

<style scoped>
.area {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

/* The folders below stay visible: that is what people aim at */
.outline {
  position: absolute;
  inset: var(--s2);
  z-index: 2;
  border: 2px dashed var(--line-control);
  border-radius: var(--r-lg);
  pointer-events: none;
}

.where {
  position: absolute;
  bottom: var(--s8);
  left: 50%;
  z-index: 3;
  max-width: calc(100% - 2 * var(--s8));
  padding: 12px 20px;
  border-radius: var(--r);
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 550;
  overflow-wrap: anywhere;
  transform: translateX(-50%);
  pointer-events: none;
}
</style>
