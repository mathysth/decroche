<script setup>
/** Tous les documents, rangés comme dans un drive : ceux de l'équipe, et un dossier par client (/m/documents/12) */
import { computed, reactive, ref, watch } from 'vue';
import { core, t, usePlace } from 'decroche';

import { foldersOf, search } from '../documents.js';
import DropArea from '../parts/DropArea.vue';
import FileList from '../parts/FileList.vue';
import FolderList from '../parts/FolderList.vue';
import ListBar from '../parts/ListBar.vue';
import { useDocuments } from '../store.js';

const place = usePlace();
/** Le dossier ouvert ; null : ceux de l'équipe, et tous les dossiers */
const opened = computed(() => Number(place.value.rest[0]) || null);

/** Le nom de chaque client ; undefined : effacé, ou suivi par quelqu'un d'autre */
const names = reactive(new Map());
async function readNames(files = []) {
  const wanted = [...files.map(({ clientId }) => clientId), opened.value];
  const ids = [...new Set(wanted)].filter((id) => id && !names.has(id));
  if (!ids.length) return;
  const clients = await core.clients.list({ ids: ids.slice(0, 2000), limit: 2000 });
  for (const id of ids) names.set(id, undefined);
  for (const { id, name } of clients) names.set(id, name);
}
const store = useDocuments(undefined, readNames);
const { files, error, reload, busy, sending, isAdmin } = store;

const folder = computed(() => {
  const name = names.get(opened.value);
  return name === undefined ? null : { id: opened.value, name };
});
const ready = computed(() => !!files.value && (!opened.value || names.has(opened.value)));
const missing = computed(() => ready.value && !!opened.value && !folder.value);
const known = computed(() => new Map([...names].filter(([, name]) => name !== undefined)));
const folders = computed(() => foldersOf(files.value ?? [], known.value));

/* ---- Chercher : partout à la fois, et le dossier d'un client même s'il est encore vide ---- */
const query = ref('');
const clients = ref([]);
let timer = 0;
watch(query, (text) => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const found = text.trim() ? await core.clients.list({ search: text.trim(), limit: 40 }) : [];
    if (query.value === text) clients.value = found;
  }, 200);
});
watch(opened, () => {
  query.value = '';
  if (files.value) readNames();
});
const searching = computed(() => !opened.value && !!query.value.trim());
const shown = computed(() => {
  const all = files.value ?? [];
  if (searching.value)
    return search(query.value, {
      files: all,
      folders: folders.value,
      names: known.value,
      clients: clients.value,
    });
  return {
    folders: opened.value ? [] : folders.value,
    files: all.filter(({ clientId }) => clientId === opened.value),
  };
});

/* ---- Ajouter ---- */
const area = ref(null);
const NEW = computed(() => [
  ...(isAdmin()
    ? [
        {
          key: 'files',
          label: t('Ajouter des fichiers'),
          hint: t('Pour toute l’équipe'),
          icon: 'upload',
        },
      ]
    : []),
  {
    key: 'folder',
    label: t('Dossier d’un client'),
    hint: t('Choisis le client, puis ajoute ses fichiers'),
    icon: 'folder',
  },
]);
async function create(key) {
  if (key === 'files') return area.value.pick();
  const client = await core.ui.pickClient();
  if (client) core.ui.go({ to: String(client.id) });
}
</script>

<template>
  <DropArea
    ref="area"
    v-slot="{ target }"
    :folder="folder"
    :closed="opened ? !folder : !isAdmin()"
    :store="store"
  >
    <Page
      :key="opened ?? 0"
      :title="folder?.name ?? t('Documents')"
      :back="opened ? '' : undefined"
    >
      <template v-if="ready && !missing" #actions>
        <Menu
          v-if="!opened"
          :items="NEW"
          :label="t('Nouveau')"
          icon="plus"
          align="end"
          :disabled="busy"
          button-class="btn primary"
          @select="create"
        />
        <template v-else>
          <Link class="btn" :to="`/clients/${opened}`">{{ t('Voir le client') }}</Link>
          <button type="button" class="btn primary" :disabled="busy" @click="area.pick()">
            <Icon name="plus" :size="18" />{{ t('Ajouter des fichiers') }}
          </button>
        </template>
      </template>

      <Empty v-if="error && !files" :title="t('Les documents ne s’ouvrent pas')" :text="error">
        <button type="button" class="btn" @click="reload">{{ t('Réessayer') }}</button>
      </Empty>
      <Spinner v-else-if="!ready" />
      <Empty
        v-else-if="missing"
        :title="t('Ce dossier n’existe pas')"
        :text="t('Le client a été effacé, ou il est suivi par quelqu’un d’autre.')"
      />
      <template v-else>
        <ListBar v-if="opened ? shown.files.length : files.length || query">
          <label v-if="!opened" class="search">
            <Icon name="search" :size="18" />
            <input
              v-model="query"
              type="search"
              :placeholder="t('Chercher un fichier ou un client')"
              :aria-label="t('Chercher un fichier ou un client')"
            />
          </label>
          <p v-else class="muted">
            {{ t('{count} {count:fichier|fichiers}', { count: shown.files.length }) }}
          </p>
        </ListBar>
        <p v-if="sending" class="notice" role="status">
          <span class="ellipsis">{{ t('Ajout de {name}…', { name: sending }) }}</span>
        </p>

        <section v-if="shown.folders.length">
          <h2 class="section-title">{{ t('Dossiers') }}</h2>
          <FolderList :folders="shown.folders" :target="target" />
        </section>
        <section v-if="shown.files.length">
          <h2 v-if="!opened" class="section-title">{{ t('Fichiers') }}</h2>
          <FileList
            :files="shown.files"
            :store="store"
            :places="searching ? known : null"
            :draggable="!opened"
          />
        </section>

        <p v-if="searching && !shown.folders.length && !shown.files.length" class="muted">
          {{ t('Rien avec ces mots.') }}
        </p>
        <Empty
          v-else-if="opened && !shown.files.length"
          :title="t('Ce dossier est vide')"
          :text="
            t(
              'Ajoute ici ce que tu lui envoies : flyer, proposition, plan. Tu le retrouveras aussi sur sa page.',
            )
          "
        />
        <Empty
          v-else-if="!files.length"
          :title="t('Aucun document pour l’instant')"
          :text="
            isAdmin()
              ? t(
                  'Ajoute ici tes flyers et tes tableaux. Pour ranger un fichier chez un client, ouvre son dossier avec « Nouveau ».',
                )
              : t('Pour ranger un fichier chez un client, ouvre son dossier avec « Nouveau ».')
          "
        />
      </template>
    </Page>
  </DropArea>
</template>

<style scoped>
.search {
  position: relative;
  flex: 1;
  max-width: 560px;
}

.search svg {
  position: absolute;
  top: 50%;
  left: 14px;
  color: var(--muted);
  transform: translateY(-50%);
  pointer-events: none;
}

.search input {
  width: 100%;
  padding-left: 42px;
}
</style>
