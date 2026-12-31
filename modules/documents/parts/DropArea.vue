<script setup>
/**
 * La page reçoit ce qu'on y dépose : des fichiers de l'ordinateur, ou un document qu'on range ailleurs. Un élément qui
 * porte `data-folder` (l'id du client) et `data-name` est un dossier où déposer. `pick()` ouvre le choix d'un fichier.
 */
import { computed, ref } from 'vue';
import { t } from 'decroche';

import { dragged } from '../store.js';

const props = defineProps({
  /** Le dossier ouvert, { id, name } ; null : les documents de l'équipe */
  folder: { type: Object, default: null },
  /** On ne peut rien ajouter dans le dossier ouvert */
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

/** Où ça tomberait en lâchant maintenant ; `inside` : un dossier de la page, pas la page elle-même */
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
/** Sorti de la page, pas seulement passé d'un élément à l'autre */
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
  if (!name) return t('Ajouter pour toute l’équipe');
  return dragged.value ? t('Ranger chez {name}', { name }) : t('Ajouter chez {name}', { name });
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

/* On voit toujours les dossiers dessous : c'est là qu'on vise */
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
