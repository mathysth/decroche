<script setup lang="ts">
/**
 * La page reçoit ce qu'on y dépose : des fichiers de l'ordinateur, ou un document qu'on range ailleurs. Un élément qui
 * porte `data-folder` (l'id du client, vide pour la racine) et `data-name` est un dossier où déposer. `pick()` ouvre le
 * choix d'un fichier.
 */
import { computed, ref } from 'vue';

import { tr } from '../../../sdk/ui';
import type { StoredDocument } from '../shared/documents';
import { dragged, type Folder } from './documents';

const props = defineProps<{
  /** Le dossier ouvert : null à la racine */
  folder: Folder | null;
  /** On ne peut rien ajouter dans le dossier ouvert */
  closed?: boolean;
  busy?: boolean;
}>();
const emit = defineEmits<{
  add: [files: File[], folder: number | null];
  move: [file: StoredDocument, to: Folder | null];
}>();

const picker = ref<HTMLInputElement | null>(null);
defineExpose({ pick: () => picker.value?.click() });
function picked(event: Event): void {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  emit('add', files, props.folder?.id ?? null);
}

interface Place {
  folder: Folder | null;
  /** Un dossier de la page, pas la page elle-même */
  inside: boolean;
}
/** Où ça tomberait en lâchant maintenant */
const place = ref<Place | null>(null);
const verb = ref<'add' | 'move'>('add');

function placeOf(event: DragEvent): Place | null {
  const files = !!event.dataTransfer?.types.includes('Files');
  const file = dragged.value;
  if (props.busy || (!files && !file)) return null;
  const element = (event.target as Element | null)?.closest<HTMLElement>('[data-folder]');
  if (element) {
    const id = Number(element.dataset.folder) || null;
    if (file && (file.client?.id ?? null) === id) return null;
    return { folder: id === null ? null : { id, name: element.dataset.name ?? '' }, inside: true };
  }
  return file || props.closed ? null : { folder: props.folder, inside: false };
}
function over(event: DragEvent): void {
  place.value = placeOf(event);
  verb.value = dragged.value ? 'move' : 'add';
  if (event.dataTransfer)
    event.dataTransfer.dropEffect = !place.value ? 'none' : dragged.value ? 'move' : 'copy';
}
/** Sorti de la page, pas seulement passé d'un élément à l'autre */
function leave(event: DragEvent): void {
  if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null))
    place.value = null;
}
function drop(event: DragEvent): void {
  const found = placeOf(event);
  place.value = null;
  if (!found) return;
  if (dragged.value) emit('move', dragged.value, found.folder);
  else emit('add', [...(event.dataTransfer?.files ?? [])], found.folder?.id ?? null);
  dragged.value = null;
}

const name = computed(() => place.value?.folder?.name ?? tr('Documents'));
/** Le dossier survolé, pour qu'il se montre : `undefined` quand il n'y en a pas */
const target = computed(() => (place.value?.inside ? (place.value.folder?.id ?? null) : undefined));
</script>

<template>
  <div class="area" @dragover.prevent="over" @dragleave="leave" @drop.prevent="drop">
    <slot :target="target" />
    <input ref="picker" hidden type="file" multiple @change="picked" />
    <span v-if="place && !place.inside" class="outline"></span>
    <p v-if="place" class="where" role="status">
      {{
        verb === 'move' ? tr('Déplacer dans {name}', { name }) : tr('Ajouter dans {name}', { name })
      }}
    </p>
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
