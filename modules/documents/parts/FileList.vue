<script setup>
/** Des fichiers en vignettes ou en lignes : un clic les montre en grand, le reste est dans leur menu */
import { ref } from 'vue';
import { ago, core, fileSize, t } from 'decroche';

import { iconOf } from '../documents.js';
import { dragged, view } from '../store.js';

const props = defineProps({
  files: { type: Array, required: true },
  store: { type: Object, required: true },
  /** id → nom : dire chez qui est chacun, dans les résultats d'une recherche */
  places: { type: Map, default: null },
  /** Il y a des dossiers à côté, vers lesquels glisser */
  draggable: Boolean,
});
const { busy, isAdmin, rename, move, remove } = props.store;

/** Ceux de l'équipe, seul un administrateur les change */
const mine = ({ clientId }) => clientId !== null || isAdmin();
const actions = (file) => [
  { key: 'save', label: t('Télécharger'), icon: 'download' },
  ...(mine(file)
    ? [
        { key: 'rename', label: t('Renommer'), icon: 'edit' },
        {
          key: 'move',
          label: file.clientId ? t('Ranger chez un autre client') : t('Ranger chez un client'),
          icon: 'folder',
        },
        ...(file.clientId && isAdmin()
          ? [{ key: 'share', label: t('Ranger pour toute l’équipe'), icon: 'users' }]
          : []),
        { key: 'remove', label: t('Supprimer'), icon: 'trash', danger: true, separated: true },
      ]
    : []),
];
const renaming = ref(null);
const name = ref('');
async function act(key, file) {
  if (key === 'save') core.ui.openFile({ id: file.id });
  else if (key === 'share') move(file, null);
  else if (key === 'remove') remove(file);
  else if (key === 'rename') {
    name.value = file.name;
    renaming.value = file;
  } else {
    const client = await core.ui.pickClient();
    if (client) move(file, client);
  }
}
async function save() {
  await rename(renaming.value, name.value);
  renaming.value = null;
}

function drag({ dataTransfer }, file) {
  dragged.value = file;
  dataTransfer.effectAllowed = 'move';
  // Sans une donnée, Firefox ne commence pas à glisser
  dataTransfer.setData('text/plain', file.name);
}
</script>

<template>
  <ul :class="view" :aria-label="t('Fichiers')">
    <li
      v-for="file in files"
      :key="file.id"
      :draggable="draggable && mine(file) && !busy"
      :class="{ moving: dragged?.id === file.id }"
      @dragstart="drag($event, file)"
      @dragend="dragged = null"
    >
      <span class="head">
        <Icon :name="iconOf(file.name)" :size="20" />
        <button
          type="button"
          class="name"
          :title="file.name"
          @click="core.ui.viewFile({ id: file.id, name: file.name, size: file.size })"
        >
          {{ file.name }}
        </button>
        <span class="tools">
          <Menu
            :items="actions(file)"
            :aria-label="t('Autres actions pour {name}', { name: file.name })"
            :disabled="busy"
            button-class="btn ghost icon"
            icon="more"
            align="end"
            @select="act($event, file)"
          />
        </span>
      </span>
      <FileThumb v-if="view === 'grid'" class="sheet" :file="file" />
      <span class="about">
        <span class="ellipsis">{{
          !places
            ? t('Ajouté {when}', { when: ago(file.addedAt) })
            : places.has(file.clientId)
              ? t('Chez {name}', { name: places.get(file.clientId) })
              : t('Pour toute l’équipe')
        }}</span>
        <span class="size num">{{ fileSize(file.size) }}</span>
      </span>
    </li>
  </ul>
  <Dialog
    v-if="renaming"
    :title="t('Renommer le document')"
    :submit-label="t('Renommer')"
    :disabled="!name.trim()"
    :submit="save"
    @close="renaming = null"
  >
    <Field :label="t('Nom')"><input v-model="name" maxlength="200" /></Field>
  </Dialog>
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

/* Le menu reste au bout de la ligne, après la date et la taille */
.list .head {
  display: contents;
}

.list .name,
.list .about {
  order: 1;
}

.list .about {
  flex: none;
  width: 300px;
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

  .grid .sheet {
    height: 124px;
  }

  /* La vignette dit déjà ce que c'est : la place va au nom */
  .grid .head > svg,
  .grid .size,
  .list .about > .ellipsis {
    display: none;
  }

  .list li {
    gap: var(--s3);
  }

  .list .about {
    width: auto;
  }
}
</style>
