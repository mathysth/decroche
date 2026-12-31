<script setup lang="ts">
/** Tous les documents, rangés comme dans un drive : ceux de l'équipe à la racine, et un dossier par client */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  EmptyState,
  Icon,
  LoadState,
  SectionPage,
  UiMenu,
  type MenuItem,
} from '../../../sdk/components';
import { isAdmin, leadName, leads, simplifyText, tr } from '../../../sdk/ui';
import type { StoredDocument } from '../shared/documents';
import DocumentItems from './DocumentItems.vue';
import { ROOT, useDocuments, type Folder } from './documents';
import DropArea from './DropArea.vue';
import FolderItems from './FolderItems.vue';
import FolderPicker from './FolderPicker.vue';
import ViewSwitch from './ViewSwitch.vue';

const route = useRoute();
const router = useRouter();
const { data, error, load, busy, sending, add, move, rename, remove } = useDocuments(ROOT);
const area = ref<InstanceType<typeof DropArea> | null>(null);

/** Le dossier ouvert ; null : la racine */
const opened = computed(() => Number(route.params.client) || null);
const files = computed(() => data.value ?? []);

/** Les dossiers qui ont quelque chose dedans, par ordre alphabétique */
const folders = computed(() => {
  const found = new Map<number, Folder & { count: number }>();
  for (const { client } of files.value) {
    if (!client) continue;
    const folder = found.get(client.id);
    if (folder) folder.count += 1;
    else found.set(client.id, { ...client, count: 1 });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
});
const folder = computed((): Folder | null => {
  const id = opened.value;
  if (id === null) return null;
  const lead = leads.value.find((client) => client.id === id);
  return (
    folders.value.find((filled) => filled.id === id) ?? (lead ? { id, name: leadName(lead) } : null)
  );
});
/** Un client effacé, ou qui n'est pas à ce compte */
const missing = computed(
  () => opened.value !== null && !folder.value && !!data.value && leads.value.length > 0,
);

/* ---- Chercher : partout à la fois, et le dossier d'un client même s'il est encore vide ---- */
const EMPTY_SHOWN = 12;
const query = ref('');
watch(opened, () => (query.value = ''));
const words = computed(() => simplifyText(query.value).split(' ').filter(Boolean));
const matches = (text: string): boolean => {
  const simple = simplifyText(text);
  return words.value.every((word) => simple.includes(word));
};
const searching = computed(() => opened.value === null && words.value.length > 0);

const shownFolders = computed(() => {
  if (opened.value !== null) return [];
  if (!searching.value) return folders.value;
  const filled = new Set(folders.value.map(({ id }) => id));
  return [
    ...folders.value.filter(({ name }) => matches(name)),
    ...leads.value
      .filter((lead) => !filled.has(lead.id) && matches(leadName(lead)))
      .slice(0, EMPTY_SHOWN)
      .map((lead) => ({ id: lead.id, name: leadName(lead), count: 0 })),
  ];
});
const shownFiles = computed(() =>
  searching.value
    ? files.value.filter(({ name, client }) => matches(`${name} ${client?.name ?? ''}`))
    : files.value.filter(({ client }) => (client?.id ?? null) === opened.value),
);

/* ---- Ajouter, ranger ---- */
const closed = computed(() => (opened.value === null ? !isAdmin.value : !folder.value));
const NEW = computed((): MenuItem[] => [
  ...(isAdmin.value
    ? [
        {
          key: 'files',
          label: tr('Ajouter des fichiers'),
          hint: tr('À la racine, pour toute l’équipe'),
          icon: 'upload' as const,
        },
      ]
    : []),
  {
    key: 'folder',
    label: tr('Dossier d’un client'),
    hint: tr('Choisis le client, puis ajoute ses fichiers'),
    icon: 'folder',
  },
]);
const picking = ref(false);
const moving = ref<StoredDocument | null>(null);
function create(key: string): void {
  if (key === 'files') area.value?.pick();
  else picking.value = true;
}
function open(to: Folder | null): void {
  if (to) void router.push(`/documents/${to.id}`);
}
</script>

<template>
  <DropArea
    ref="area"
    v-slot="{ target }"
    :folder="folder"
    :closed="closed"
    :busy="busy"
    @add="add"
    @move="move"
  >
    <SectionPage :key="opened ?? 'root'" wide :title="tr('Documents')">
      <template v-if="opened !== null && !missing" #title>
        <div class="path">
          <RouterLink
            to="/documents"
            :data-folder="isAdmin ? '' : undefined"
            :data-name="tr('Documents')"
            :class="{ target: target === null }"
            draggable="false"
            >{{ tr('Documents') }}</RouterLink
          >
          <Icon name="chevronRight" :size="22" />
          <h1>{{ folder?.name }}</h1>
        </div>
      </template>
      <template v-if="!missing" #actions>
        <UiMenu v-if="opened === null" :items="NEW" align="end" @select="create">
          <template #trigger="{ open: shown, toggle }">
            <button
              type="button"
              class="btn primary"
              aria-haspopup="menu"
              :aria-expanded="shown"
              :disabled="busy"
              @click="toggle"
            >
              <Icon name="plus" :size="18" />{{ tr('Nouveau') }}
            </button>
          </template>
        </UiMenu>
        <template v-else>
          <RouterLink class="btn" :to="`/clients/${opened}`">{{ tr('Voir le client') }}</RouterLink>
          <button type="button" class="btn primary" :disabled="busy" @click="area?.pick()">
            <Icon name="plus" :size="18" />{{ tr('Ajouter des fichiers') }}
          </button>
        </template>
      </template>

      <LoadState
        :ready="!!data && (missing || opened === null || !!folder)"
        :error="error"
        @retry="load"
      >
        <EmptyState
          v-if="missing"
          :title="tr('Ce dossier n’existe pas')"
          :text="tr('Le client a été effacé, ou il est suivi par quelqu’un d’autre.')"
        >
          <RouterLink class="btn primary" to="/documents">{{
            tr('Revenir aux documents')
          }}</RouterLink>
        </EmptyState>
        <template v-else>
          <div v-if="opened === null ? files.length : shownFiles.length" class="bar">
            <label v-if="opened === null" class="search">
              <Icon name="search" :size="18" />
              <input
                v-model="query"
                type="search"
                :placeholder="tr('Chercher un fichier ou un client')"
                :aria-label="tr('Chercher un fichier ou un client')"
              />
            </label>
            <p v-else class="muted">
              {{ tr('{count} {count:fichier|fichiers}', { count: shownFiles.length }) }}
            </p>
            <ViewSwitch />
          </div>
          <p v-if="sending" class="notice" role="status">
            <span class="ellipsis">{{ tr('Ajout de {name}…', { name: sending }) }}</span>
          </p>

          <section v-if="shownFolders.length">
            <h2 class="section-title">{{ tr('Dossiers') }}</h2>
            <FolderItems :folders="shownFolders" :target="target" />
          </section>
          <section v-if="shownFiles.length">
            <h2 v-if="opened === null" class="section-title">{{ tr('Fichiers') }}</h2>
            <DocumentItems
              :files="shownFiles"
              :label="tr('Fichiers')"
              :busy="busy"
              :places="searching"
              draggable
              @rename="rename"
              @move="moving = $event"
              @remove="remove"
            />
          </section>

          <p v-if="searching && !shownFolders.length && !shownFiles.length" class="muted">
            {{ tr('Rien avec ces mots.') }}
          </p>
          <EmptyState
            v-else-if="opened !== null && !shownFiles.length"
            :title="tr('Ce dossier est vide')"
            :text="
              tr(
                'Ajoute ici ce que tu lui envoies : flyer, proposition, plan. Tu le retrouveras aussi sur sa page.',
              )
            "
          />
          <EmptyState
            v-else-if="!files.length"
            :title="tr('Aucun document pour l’instant')"
            :text="
              tr(
                'Ajoute ici tes flyers et tes tableaux. Pour ranger un fichier chez un client, ouvre son dossier avec « Nouveau ».',
              )
            "
          />
        </template>
      </LoadState>
    </SectionPage>
  </DropArea>

  <FolderPicker
    v-if="picking"
    :title="tr('Dossier d’un client')"
    :submit-label="tr('Ouvrir le dossier')"
    @pick="open"
    @close="picking = false"
  />
  <FolderPicker
    v-if="moving"
    :title="tr('Déplacer le document')"
    :submit-label="tr('Déplacer')"
    :root="isAdmin && !!moving.client"
    :except="moving.client?.id ?? null"
    @pick="move(moving, $event)"
    @close="moving = null"
  />
</template>

<style scoped>
.path {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px var(--s1);
  min-width: 0;
}

.path a {
  margin: -4px 0 -4px -10px;
  padding: 4px 10px;
  border-radius: var(--r);
  color: var(--muted);
  font-size: var(--fs-title);
  font-weight: 500;
  line-height: var(--lh-tight);
  letter-spacing: -0.02em;
  text-decoration: none;
}

.path a:hover {
  background: var(--sunken);
  color: var(--text);
}

.path a.target {
  background: var(--raised);
  box-shadow: inset 0 0 0 2px var(--text);
  color: var(--text);
}

.path svg {
  flex: none;
  color: var(--muted);
}

.path h1 {
  min-width: 0;
  padding-left: 6px;
  overflow-wrap: anywhere;
}

.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s4);
  margin-bottom: var(--s6);
}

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

.notice {
  margin-bottom: var(--s5);
}

section + section {
  margin-top: var(--s8);
}

@media (max-width: 860px) {
  .bar {
    gap: var(--s3);
    margin-bottom: var(--s5);
  }
}
</style>
