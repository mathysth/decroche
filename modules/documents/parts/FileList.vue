<script setup>
/** Files as thumbnails or rows: a click shows them full size, the rest is in their menu */
import { ref } from 'vue';
import { ago, core, fileSize, t } from 'decroche';

import { iconOf } from '../documents.js';
import { dragged, view } from '../store.js';

const props = defineProps({
  files: { type: Array, required: true },
  store: { type: Object, required: true },
  /** id → name: says whose each one is, in search results */
  places: { type: Map, default: null },
  /** There are folders next to them to drag onto */
  draggable: Boolean,
});
const { busy, isAdmin, rename, move, remove } = props.store;

/** Only an administrator changes the team's files */
const mine = ({ clientId }) => clientId !== null || isAdmin();
const actions = (file) => [
  { key: 'save', label: t('Download'), icon: 'download' },
  ...(mine(file)
    ? [
        { key: 'rename', label: t('Rename'), icon: 'edit' },
        {
          key: 'move',
          label: file.clientId ? t('File under another client') : t('File under a client'),
          icon: 'folder',
        },
        ...(file.clientId && isAdmin()
          ? [{ key: 'share', label: t('Share with the whole team'), icon: 'users' }]
          : []),
        { key: 'remove', label: t('Delete'), icon: 'trash', danger: true, separated: true },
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
  // Without data, Firefox does not start dragging
  dataTransfer.setData('text/plain', file.name);
}
</script>

<template>
  <ul :class="view" :aria-label="t('Files')">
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
            :aria-label="t('More actions for {name}', { name: file.name })"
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
            ? t('Added {when}', { when: ago(file.addedAt) })
            : places.has(file.clientId)
              ? t('With {name}', { name: places.get(file.clientId) })
              : t('For the whole team')
        }}</span>
        <span class="size num">{{ fileSize(file.size) }}</span>
      </span>
    </li>
  </ul>
  <Dialog
    v-if="renaming"
    :title="t('Rename document')"
    :submit-label="t('Rename')"
    :disabled="!name.trim()"
    :submit="save"
    @close="renaming = null"
  >
    <Field :label="t('Name')"><input v-model="name" maxlength="200" /></Field>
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

/* Two lines: the end of a name often tells two versions of a document apart */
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

/* The whole block opens the document */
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

/* The menu stays at the end of the row, after the date and the size */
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

  /* The thumbnail already says what it is: the room goes to the name */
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
