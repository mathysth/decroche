<script setup lang="ts">
/** Des documents en vignettes ou en lignes : un clic les montre en grand, le reste est dans leur menu */
import { ref } from 'vue';

import { FileThumb, FileViewer, Icon, UiMenu, type MenuItem } from '../../../sdk/components';
import { ago, formatBytes, iconByName, isAdmin, tr } from '../../../sdk/ui';
import type { StoredDocument } from '../shared/documents';
import { dragged, urlOf, view } from './documents';

defineProps<{
  files: StoredDocument[];
  label: string;
  busy: boolean;
  /** Dire dans quel dossier est chacun : les résultats d'une recherche */
  places?: boolean;
  /** Il y a des dossiers à côté, vers lesquels glisser */
  draggable?: boolean;
}>();
const emit = defineEmits<{
  rename: [file: StoredDocument];
  move: [file: StoredDocument];
  remove: [file: StoredDocument];
}>();

const shown = ref<StoredDocument | null>(null);
/** Ceux de l'équipe, seul un administrateur les change */
const mine = (file: StoredDocument): boolean => !!file.client || isAdmin.value;
const DOWNLOAD: MenuItem = { key: 'download', label: tr('Télécharger'), icon: 'download' };
const ALL: MenuItem[] = [
  DOWNLOAD,
  { key: 'rename', label: tr('Renommer'), icon: 'edit' },
  { key: 'move', label: tr('Déplacer'), icon: 'folder' },
  { key: 'remove', label: tr('Supprimer'), icon: 'trash', danger: true, separated: true },
];
function select(key: string, file: StoredDocument): void {
  if (key === 'rename') emit('rename', file);
  else if (key === 'move') emit('move', file);
  else if (key === 'remove') emit('remove', file);
  else {
    const link = document.createElement('a');
    link.href = urlOf(file);
    link.download = file.name;
    link.click();
  }
}

function drag(event: DragEvent, file: StoredDocument): void {
  dragged.value = file;
  if (!event.dataTransfer) return;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', file.name);
}
</script>

<template>
  <ul :class="view" :aria-label="label">
    <li
      v-for="file in files"
      :key="file.id"
      :draggable="draggable && mine(file) && !busy"
      :class="{ moving: dragged?.id === file.id }"
      @dragstart="drag($event, file)"
      @dragend="dragged = null"
    >
      <span class="head">
        <Icon :name="iconByName(file.name)" :size="20" />
        <button type="button" class="name" :title="file.name" @click="shown = file">
          {{ file.name }}
        </button>
        <span class="tools">
          <UiMenu
            :items="mine(file) ? ALL : [DOWNLOAD]"
            :aria-label="tr('Autres actions pour {name}', { name: file.name })"
            :disabled="busy"
            button-class="btn ghost icon"
            icon="more"
            align="end"
            @select="select($event, file)"
          />
        </span>
      </span>
      <FileThumb v-if="view === 'grid'" class="sheet" :file="file" :url="urlOf(file)" />
      <span class="about">
        <span v-if="places" class="ellipsis">{{
          tr('Dans {name}', { name: file.client?.name ?? tr('Documents') })
        }}</span>
        <span v-else class="ellipsis">{{ tr('Ajouté {when}', { when: ago(file.addedAt) }) }}</span>
        <span class="size num">{{ formatBytes(file.size) }}</span>
      </span>
    </li>
  </ul>
  <FileViewer v-if="shown" :file="shown" :url="urlOf(shown)" @close="shown = null" />
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  position: relative;
  min-width: 0;
}

.moving {
  opacity: 0.45;
}

.head {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--s3);
  min-width: 0;
}

.head > svg {
  flex: none;
  color: var(--muted);
}

/* Deux lignes : la fin d'un nom distingue souvent deux versions d'un même document */
.name {
  display: -webkit-box;
  flex: 1;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 500;
  line-height: 1.3;
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

/* Tout le bloc ouvre le document */
.name::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
}

.name:focus-visible {
  outline: none;
}

li:has(.name:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: 2px;
}

.tools {
  position: relative;
  z-index: 1;
  flex: none;
}

.about {
  display: flex;
  justify-content: space-between;
  gap: var(--s3);
  min-width: 0;
  color: var(--muted);
  font-size: var(--fs-13);
}

.size {
  flex: none;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: var(--s4);
}

.grid li {
  display: flex;
  flex-direction: column;
  padding: 6px var(--s2) var(--s3);
  border-radius: var(--r-lg);
  background: var(--sunken);
  transition: background-color var(--t-fast);
}

.grid .head {
  flex: none;
  gap: 10px;
  min-height: 48px;
  padding-left: var(--s2);
  font-size: var(--fs-14);
}

.grid .sheet {
  height: 168px;
  margin: 4px 0 10px;
  border-radius: var(--r);
}

.grid .about {
  padding: 0 var(--s2);
}

.list li {
  display: flex;
  align-items: center;
  gap: var(--s5);
  min-height: 56px;
  padding: 6px var(--s2) 6px var(--s3);
}

.list li + li {
  border-top: 1px solid var(--line-soft);
}

.list .about {
  flex: none;
  order: 1;
  width: 300px;
}

/* Le menu reste au bout de la ligne, après la date et la taille */
.list .head {
  display: contents;
}

.list .head > svg {
  order: 0;
  margin-right: calc(-1 * var(--s2));
}

.list .name {
  order: 1;
}

.list .tools {
  order: 2;
}

@media (hover: hover) {
  .grid li:hover {
    background: var(--raised);
  }

  .list li:hover {
    background: var(--hover);
  }
}

@media (max-width: 860px) {
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
    gap: var(--s3);
  }

  /* La vignette dit déjà ce que c'est : la place va au nom */
  .grid .head > svg {
    display: none;
  }

  .grid .sheet {
    height: 124px;
  }

  .grid .size {
    display: none;
  }

  .list li {
    gap: var(--s3);
  }

  .list .about {
    width: auto;
  }

  .list .about > .ellipsis {
    display: none;
  }

  .list .head > svg {
    margin-right: 0;
  }
}
</style>
