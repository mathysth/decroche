<script setup lang="ts">
/** La page d'un module fait dans l'interface : ses entrées en tableau ou en colonnes, cherchées, filtrées, comptées */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  EmptyState,
  Icon,
  LoadState,
  SectionPage,
  UiMenu,
  UiSegmented,
  UiSelect,
  type MenuItem,
} from '../../../sdk/components';
import {
  api,
  errorMessage,
  formatShortCents,
  isAdmin,
  kept,
  loadAccountOptions,
  setPageTitle,
  toast,
  tr,
  withColon,
} from '../../../sdk/ui';

import { activeFields, fieldsOf } from '../shared/definition';
import {
  canFilter,
  PAGE_SIZE,
  readWanted,
  writeWanted,
  type Entry,
  type EntryPage,
  type Wanted,
} from '../shared/entries';
import EntryBoard from './EntryBoard.vue';
import EntryDialog from './EntryDialog.vue';
import EntryTable from './EntryTable.vue';
import FilterPanel from './FilterPanel.vue';
import ImportDialog from './ImportDialog.vue';
import { API, countText, customModule, download, editPageOf, LANG, numberText } from './modules';

const props = defineProps<{ module: string }>();
const route = useRoute();
const router = useRouter();
const module = computed(() => customModule(props.module));

/* ---- Ce qu'on regarde : dans l'adresse, pour y revenir et la partager ---- */
const wanted = computed(() => readWanted(route.query, module.value ?? { fields: [] }));
function want(change: Partial<Wanted>): void {
  // Une autre liste repart de sa première page
  void router.replace({ query: writeWanted({ ...wanted.value, page: 1, ...change }) });
}
const params = computed(() => new URLSearchParams(writeWanted(wanted.value)).toString());

const words = ref(wanted.value.q);
let timer = 0;
watch(words, (q) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => q.trim() !== wanted.value.q && want({ q: q.trim() }), 200);
});

/* ---- Tableau ou colonnes : retenu par module, sur cet appareil ---- */
const views = kept('custom-views', (value) => ({
  ...(value && typeof value === 'object' ? (value as Record<string, string>) : {}),
}));
const boards = computed(() => (module.value ? fieldsOf(module.value, 'choice') : []));
/** Le champ qui fait les colonnes ; undefined : le tableau */
const board = computed(() => boards.value.find(({ id }) => id === views.value[props.module]));
const view = computed({
  get: () => (board.value ? 'board' : 'table'),
  set: (next) => (views.value[props.module] = next === 'board' ? boards.value[0]!.id : ''),
});
const boardField = computed({
  get: () => board.value?.id ?? '',
  set: (id) => (views.value[props.module] = id),
});
const VIEWS = [
  { value: 'table', label: tr('Tableau'), icon: 'table' as const },
  { value: 'board', label: tr('Colonnes'), icon: 'board' as const },
];

/* ---- La liste ---- */
const page = ref<EntryPage | null>(null);
const error = ref<string | null>(null);
let turn = 0;
async function load(): Promise<void> {
  const mine = ++turn;
  try {
    const next = await api.get<EntryPage>(`${API}/${props.module}/entries?${params.value}`);
    if (mine !== turn) return;
    page.value = next;
    error.value = null;
    // La dernière page s'est vidée
    if (!next.entries.length && next.count) want({});
  } catch (e) {
    if (mine === turn) error.value = errorMessage(e);
  }
}
watch(params, load);
onMounted(() => {
  if (!module.value) return;
  setPageTitle(module.value.name);
  void load();
  if (isAdmin.value) void loadAccountOptions().catch(() => undefined);
});
/** Les colonnes se relisent à part, au même moment */
const version = ref(0);
function reload(): void {
  version.value += 1;
  void load();
}

const narrowed = computed(() => !!wanted.value.q || wanted.value.filters.length > 0);
const totals = computed(() =>
  page.value && module.value
    ? fieldsOf(module.value, 'amount')
        .filter(({ id }) => page.value!.totals[id])
        .map(({ id, label }) => `${withColon(label)} ${formatShortCents(page.value!.totals[id]!)}`)
    : [],
);
const pages = computed(() => Math.max(1, Math.ceil((page.value?.count ?? 0) / PAGE_SIZE)));
const range = computed(() => {
  const from = (wanted.value.page - 1) * PAGE_SIZE;
  return tr('{from} à {to} sur {total}', {
    from: numberText(from + 1),
    to: numberText(from + (page.value?.entries.length ?? 0)),
    total: numberText(page.value?.count ?? 0),
  });
});

/* ---- Filtrer ---- */
const filterable = computed(() =>
  module.value ? activeFields(module.value).filter(canFilter) : [],
);
const filtering = ref(wanted.value.filters.length > 0);
function clear(): void {
  words.value = '';
  want({ q: '', filters: [] });
}

/* ---- Agir ---- */
const adding = ref(false);
const importing = ref(false);
function added(entry: Entry | null): void {
  adding.value = false;
  if (entry)
    toast(tr('Ajouté'), 'ok', undefined, {
      label: tr('Ouvrir'),
      to: `/custom/${props.module}/${entry.id}`,
    });
  reload();
}
const menu = computed<MenuItem[]>(() => [
  { key: 'export', label: tr('Exporter en CSV'), icon: 'download' },
  { key: 'import', label: tr('Importer un CSV'), icon: 'upload' },
  ...(isAdmin.value
    ? [{ key: 'edit', label: tr('Modifier le module'), icon: 'sliders' as const, separated: true }]
    : []),
]);
function act(key: string): void {
  if (key === 'export') download(`${API}/${props.module}/entries.csv?${LANG}&${params.value}`);
  else if (key === 'import') importing.value = true;
  else void router.push(editPageOf(props.module));
}
</script>

<template>
  <SectionPage v-if="module" :title="module.name" wide>
    <template #actions>
      <button type="button" class="btn primary" @click="adding = true">
        <Icon name="plus" :size="17" />{{ tr('Ajouter') }}
      </button>
      <UiMenu
        :items="menu"
        icon="more"
        align="end"
        button-class="btn icon"
        :aria-label="tr('Autres actions')"
        @select="act"
      />
    </template>

    <LoadState :ready="!!page" :error="error" @retry="load">
      <template v-if="page">
        <EmptyState
          v-if="!page.count && !narrowed"
          :title="tr('Rien ici pour l’instant')"
          :text="tr('Ajoute la première ligne, ou importe un fichier CSV.')"
        />
        <template v-else>
          <div class="bar">
            <input
              v-model="words"
              type="search"
              class="search"
              :placeholder="tr('Chercher')"
              :aria-label="tr('Chercher dans {name}', { name: module.name })"
              autocomplete="off"
            />
            <button
              v-if="filterable.length"
              type="button"
              class="btn"
              :aria-expanded="filtering"
              @click="filtering = !filtering"
            >
              <Icon name="filter" :size="17" />{{ tr('Filtrer')
              }}<span v-if="wanted.filters.length" class="num">{{ wanted.filters.length }}</span>
            </button>
            <UiSegmented v-if="boards.length" v-model="view" :options="VIEWS" :label="tr('Vue')" />
            <UiSelect
              v-if="board && boards.length > 1"
              v-model="boardField"
              variant="pill"
              :options="boards.map(({ id, label }) => ({ value: id, label }))"
              :aria-label="tr('Une colonne par')"
            />
          </div>
          <FilterPanel
            v-if="filtering"
            :fields="filterable"
            :filters="wanted.filters"
            @change="want({ filters: $event })"
          />
          <p class="sums small" role="status">
            <span>{{ countText(module, page.count) }}</span>
            <span v-for="total in totals" :key="total" class="num">{{ total }}</span>
            <button v-if="narrowed" type="button" class="link" @click="clear">
              {{ tr('Tout afficher') }}
            </button>
          </p>

          <p v-if="!page.count" class="muted none">{{ tr('Rien ne correspond.') }}</p>
          <EntryBoard
            v-else-if="board"
            :module="module"
            :field="board"
            :params="params"
            :version="version"
            @changed="load"
            @more="
              (filters) => {
                view = 'table';
                filtering = true;
                want({ filters });
              }
            "
          />
          <template v-else>
            <EntryTable
              :module="module"
              :entries="page.entries"
              :sort="wanted.sort"
              :down="wanted.down"
              @sort="(sort, down) => want({ sort, down })"
            />
            <nav v-if="pages > 1" class="pages" :aria-label="tr('Pages')">
              <button
                type="button"
                class="btn sm"
                :disabled="wanted.page <= 1"
                @click="want({ page: wanted.page - 1 })"
              >
                {{ tr('Précédent') }}
              </button>
              <span class="muted small num">{{ range }}</span>
              <button
                type="button"
                class="btn sm"
                :disabled="wanted.page >= pages"
                @click="want({ page: wanted.page + 1 })"
              >
                {{ tr('Suivant') }}
              </button>
            </nav>
          </template>
        </template>
      </template>
    </LoadState>

    <EntryDialog v-if="adding" :module="module" @saved="added" @close="adding = false" />
    <ImportDialog v-if="importing" :module="module" @done="reload" @close="importing = false" />
  </SectionPage>
  <SectionPage v-else :title="tr('Module éteint')">
    <p class="muted">
      {{ tr('Ce module est éteint ou supprimé. Un administrateur peut le rallumer.') }}
    </p>
  </SectionPage>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2) var(--s3);
}

.search {
  flex: 1 1 220px;
  max-width: 360px;
}

.sums {
  display: flex;
  flex-wrap: wrap;
  gap: 4px var(--s4);
  margin: var(--s4) 0 var(--s2);
  color: var(--text-2);
}

.none {
  padding: var(--s6) 0;
}

.pages {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s4);
  margin-top: var(--s5);
}

@media (max-width: 860px) {
  .search {
    flex-basis: 100%;
    max-width: none;
  }
}
</style>
