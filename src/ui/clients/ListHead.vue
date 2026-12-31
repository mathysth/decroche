<script setup lang="ts">
/**
 * Ce qu'on regarde : la liste ouverte, une recherche qui comprend des phrases (« intéressés avec un site à
 * rappeler », « rappeler Alma lundi à 10 h »), les quatre onglets et les filtres posés. `wide` : au-dessus des étapes et
 * du tableau.
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr, trServer } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { EMPTY_FILTERS, isStatusView, type LeadView } from '../../shared/views';
import { api, errorMessage } from '../api';
import Handset from '../brand/Handset.vue';
import Icon, { type IconName } from '../components/Icon.vue';
import Spinner from '../components/Spinner.vue';
import UiMenu, { type MenuItem } from '../components/ui/UiMenu.vue';
import { ask as askFor, toast } from '../feedback';
import { countForView, isUsable, sameFilters, views } from '../lead-views';
import { leadName, leads } from '../leads';
import { listLinks } from '../modules/registry';
import { isAdmin } from '../session';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import type { Order } from './ask';
import { resumable } from './browse';
import ClientAiSearch from './ClientAiSearch.vue';
import FilterMenu from './FilterMenu.vue';
import { dueCalls, dueCount, dueEmails, dueLeads, fresh, now } from './inbox';
import {
  asked,
  canKeep,
  currentView,
  display,
  leaveView,
  listed,
  listTitle,
  openView,
  parts,
  query,
  removeView,
  searching,
  searchWithAi,
  setDisplay,
  show,
  tab,
  TAB_LABELS,
  tabOf,
  toCall,
  wanted,
  type Display,
  type Tab,
} from './list';
import ListsDialog from './ListsDialog.vue';
import { callable, run, runDone, runStep, stopRun } from './run';
import { exportCsv } from './several';
import { momentInText } from './words';

const props = defineProps<{ wide?: boolean }>();
const emit = defineEmits<{
  add: [];
  /** Entrée dans la recherche : le premier client trouvé */
  first: [];
  order: [order: Order];
  run: [leads: LeadSummary[], title: string];
  /** Passer les fiches une par une */
  browse: [];
  /** Revenir à la série d'appels commencée */
  resume: [];
}>();
const phone = useMediaQuery(PHONE_QUERY);
const route = useRoute();
const router = useRouter();
/** À côté d'un client ouvert, c'est son nom le titre de la page */
const heading = computed(() => (props.wide || !route.params.id ? 'h1' : 'h2'));

/* ---- Onglets et affichage ---- */
const TABS = computed<{ key: Tab; count?: number }[]>(() => [
  { key: 'todo', count: dueCount.value },
  { key: 'calls', count: dueCalls.value.length },
  { key: 'emails', count: dueEmails.value.length },
  { key: 'new', count: fresh.value.length },
  { key: 'all' },
]);
const DISPLAYS: { key: Display; label: string; icon: IconName }[] = [
  { key: 'chats', label: tr('Conversations'), icon: 'message' },
  { key: 'steps', label: tr('Étapes'), icon: 'columns' },
  { key: 'table', label: tr('Tableau'), icon: 'table' },
];
/** Les étapes et le tableau prennent toute la place : le client ouvert se referme */
function see(next: Display): void {
  setDisplay(next);
  if (next === 'chats') return;
  if (runDone.value) stopRun();
  if (route.params.id) void router.push('/clients');
}

/* ---- Listes enregistrées : le titre les ouvre ---- */
const arranging = ref(false);
const viewName = (view: LeadView) => trServer(view.name);
/** Les filtres ont bougé depuis l'ouverture de la liste */
const changed = computed(
  () =>
    !!currentView.value &&
    !asked.value.words.length &&
    !asked.value.tests.length &&
    !sameFilters(currentView.value.filters, wanted.value),
);
/** Un seul statut ou une seule étape : une liste créée d'office, dans le menu du titre */
const isBasic = ({ ai, filters }: LeadView): boolean =>
  !ai &&
  (sameFilters(filters, { ...EMPTY_FILTERS, segment: filters.segment }) ||
    (filters.statuses.length === 1 && isStatusView(filters, filters.statuses[0]!)));
/** Celles faites à la main ou par l'IA, et celle qu'on regarde */
const mine = computed(() =>
  views.value.filter(
    (view) =>
      !tabOf(view) && isUsable(view) && (!isBasic(view) || view.id === currentView.value?.id),
  ),
);
const row = ref<HTMLElement | null>(null);
watch(
  () => currentView.value?.id,
  () =>
    row.value
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
  { flush: 'post' },
);
const again = ref(false);
async function runAgain(): Promise<void> {
  again.value = true;
  try {
    await searchWithAi(currentView.value!.ai!.query, 'records');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    again.value = false;
  }
}
const lists = computed<MenuItem[]>(() => {
  const own = views.value
    .filter((view) => !tabOf(view) && isUsable(view))
    .map((view) => ({
      key: String(view.id),
      label: viewName(view),
      count: countForView(leads.value, view, now.value),
      on: view.id === currentView.value?.id,
    }));
  return [
    ...own,
    ...(views.value.length
      ? [{ key: 'arrange', label: tr('Ranger mes listes'), icon: 'list' as const, separated: true }]
      : []),
    ...(isAdmin.value && listed.value.length
      ? [
          {
            key: 'export',
            label: tr('Exporter cette liste en CSV'),
            icon: 'download' as const,
            separated: true,
          },
        ]
      : []),
    ...listLinks.value.map(({ to, label, icon }) => ({ key: to, label, icon })),
  ];
});
function onList(key: string): void {
  if (key === 'arrange') arranging.value = true;
  else if (key === 'export') void exportCsv(listed.value.map((lead) => lead.id));
  else if (key.startsWith('/')) void router.push(key);
  else openView(views.value.find((item) => String(item.id) === key)!);
}
async function keep(): Promise<void> {
  const name = await askFor({
    title: tr('Enregistrer cette liste'),
    message: tr('Tu la retrouveras sous les onglets, à jour toute seule.'),
    input: {
      label: tr('Son nom'),
      value: parts.value
        .map((part) => part.label)
        .join(', ')
        .slice(0, 60),
    },
    confirmLabel: tr('Enregistrer'),
  });
  if (!name?.trim()) return;
  try {
    const result = await api.post<{ view: LeadView; views: LeadView[] }>('/views', {
      name: name.trim().slice(0, 60),
      filters: wanted.value,
    });
    views.value = result.views;
    openView(result.view);
    toast(tr('« {name} » est dans tes listes', { name: result.view.name }));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
async function update(): Promise<void> {
  const view = currentView.value!;
  try {
    views.value = await api.patch<LeadView[]>(`/views/${view.id}`, { filters: wanted.value });
    openView(views.value.find((item) => item.id === view.id)!);
    toast(tr('« {name} » est à jour', { name: viewName(view) }));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

/* ---- La recherche ---- */
const field = ref<HTMLInputElement | null>(null);
const focused = ref(false);
const aiOpen = ref(false);
/** Des phrases à essayer, la dernière avec un vrai client : la recherche sait aussi faire */
const examples = computed(() => {
  const lead = dueLeads.value[0] ?? fresh.value[0];
  return [
    tr('Intéressés avec un site à rappeler'),
    tr('Sans nouvelles depuis 5 jours'),
    tr('Qui a répondu'),
    ...(lead ? [tr('Rappeler {name} lundi à 10 h', { name: leadName(lead) })] : []),
  ];
});
const orderText = (order: Order): string => {
  const name = leadName(order.lead);
  if (order.kind === 'step')
    return tr('{name} passe à « {step} »', { name, step: order.step.label });
  const when = momentInText(order.at.toISOString());
  return order.kind === 'call'
    ? tr('Rappeler {name} {when}', { name, when })
    : tr('Écrire à {name} {when}', { name, when });
};
function onEnter(): void {
  const [order, other] = asked.value.orders;
  if (order && !other) emit('order', order);
  else if (!order && query.value.trim()) emit('first');
}
function focus(): void {
  field.value?.focus();
  field.value?.select();
}
defineExpose({ focusSearch: focus });

/* ---- Ce que la liste contient ---- */
const counted = computed(
  () => !!listed.value.length && (props.wide || searching.value || tab.value === 'new'),
);
/** Série commencée, et on regarde ailleurs : elle attend ici */
const paused = computed(() =>
  runStep.value && Number(route.params.id) !== runStep.value.id ? run.value : null,
);
</script>

<template>
  <header class="list-head" :class="{ wide }">
    <div class="title">
      <component :is="heading" class="name">
        <UiMenu
          v-if="lists.length"
          :items="lists"
          :heading="tr('Mes listes')"
          :aria-label="tr('Mes listes')"
          @select="onList"
        >
          <template #trigger="{ open, toggle }">
            <button
              type="button"
              class="switch"
              aria-haspopup="menu"
              :aria-expanded="open"
              :title="tr('Mes listes')"
              @click="toggle"
            >
              <span class="ellipsis">{{ tr('Clients') }}</span><Icon
                name="chevronDown"
                :size="18"
              />
            </button>
          </template>
        </UiMenu>
        <template v-else>{{ tr('Clients') }}</template>
      </component>
      <div class="segmented" role="group" :aria-label="tr('Affichage')">
        <button
          v-for="item in DISPLAYS"
          :key="item.key"
          type="button"
          :aria-pressed="display === item.key"
          :aria-label="item.label"
          :title="item.label"
          @click="see(item.key)"
        >
          <Icon :name="item.icon" :size="17" /><span v-if="wide && !phone">{{ item.label }}</span>
        </button>
      </div>
      <button
        type="button"
        class="btn icon"
        :aria-label="tr('Ajouter un client')"
        :title="tr('Ajouter un client')"
        @click="emit('add')"
      >
        <Icon name="plus" :size="19" />
      </button>
    </div>

    <div class="seek-box">
      <div class="seek">
        <label>
          <Icon name="search" :size="18" />
          <span class="sr-only">{{ tr('Chercher un client') }}</span>
          <input
            ref="field"
            v-model="query"
            type="text"
            enterkeyhint="search"
            autocomplete="off"
            spellcheck="false"
            :placeholder="tr('Chercher un client')"
            @focus="focused = true"
            @blur="focused = false"
            @keydown.enter.prevent="onEnter"
            @keydown.esc.stop="query ? (query = '') : field?.blur()"
          />
        </label>
        <button
          v-if="query"
          type="button"
          class="erase"
          :aria-label="tr('Effacer la recherche')"
          @mousedown.prevent
          @click="query = ''"
        >
          <Icon name="x" :size="17" />
        </button>
        <button
          type="button"
          class="erase"
          :title="tr('Recherche IA')"
          :aria-label="tr('Recherche IA')"
          @click="aiOpen = true"
        >
          <span class="ai-label">{{ tr('IA') }}</span>
        </button>
        <FilterMenu />
      </div>
      <ul v-if="focused && !query" class="examples">
        <li v-for="text in examples" :key="text">
          <button type="button" @mousedown.prevent @click="query = text">
            <Icon name="search" :size="16" /><span class="ellipsis">{{ text }}</span>
          </button>
        </li>
      </ul>
    </div>

    <ClientAiSearch v-if="aiOpen" :initial="query" @close="aiOpen = false" />
    <div class="chips line tabs" role="group" :aria-label="tr('Filtrer')">
      <button
        v-for="item in TABS"
        :key="item.key"
        type="button"
        class="chip sm"
        :aria-pressed="!searching && tab === item.key"
        @click="show(item.key)"
      >
        {{ TAB_LABELS[item.key] }}<span v-if="item.count" class="count">{{ item.count }}</span>
      </button>
      <RouterLink v-for="link in listLinks" :key="link.to" class="chip sm" :to="link.to">{{
        link.label
      }}</RouterLink>
    </div>

    <div
      v-if="mine.length"
      ref="row"
      class="chips line mine"
      role="group"
      :aria-label="tr('Mes listes')"
    >
      <button
        v-for="view in mine"
        :key="view.id"
        type="button"
        class="chip sm"
        :aria-pressed="view.id === currentView?.id"
        :title="view.ai?.query ?? viewName(view)"
        @click="view.id === currentView?.id ? leaveView() : openView(view)"
      >
        <Icon :name="view.ai ? 'sparkles' : 'bookmark'" :size="14" /><span class="ellipsis">{{
          viewName(view)
        }}</span
        ><span class="count">{{ countForView(leads, view, now) }}</span>
      </button>
    </div>

    <div v-if="currentView || parts.length" class="open">
      <div class="what">
        <p v-if="currentView?.ai">
          {{ currentView.ai.query }}
          <small v-if="currentView.ai.mode === 'records'" class="muted">{{
            currentView.ai.reviewed < currentView.ai.available
              ? tr('{reviewed} fiches lues sur {available}, {when}', {
                  reviewed: currentView.ai.reviewed,
                  available: currentView.ai.available,
                  when: momentInText(currentView.ai.at),
                })
              : tr('Fiches lues {when}', { when: momentInText(currentView.ai.at) })
          }}</small>
        </p>
        <div v-if="parts.length" class="chips parts">
          <button
            v-for="part in parts"
            :key="part.key"
            type="button"
            class="chip sm"
            :title="tr('Enlever « {name} »', { name: part.label })"
            @click="part.remove()"
          >
            <span class="ellipsis">{{ part.label }}</span><Icon name="x" :size="14" />
          </button>
          <button v-if="changed" type="button" class="btn sm" @click="update">
            {{ tr('Mettre à jour la liste') }}
          </button>
          <button v-if="canKeep" type="button" class="btn sm" @click="keep">
            <Icon name="bookmark" :size="15" />{{ tr('Enregistrer') }}
          </button>
        </div>
      </div>
      <template v-if="currentView">
        <button
          v-if="currentView.ai?.mode === 'records'"
          type="button"
          class="btn ghost icon sm"
          :disabled="again"
          :aria-label="tr('Relancer la recherche')"
          :title="tr('Relancer la recherche')"
          @click="runAgain"
        >
          <Spinner v-if="again" :size="16" /><Icon v-else name="refresh" :size="16" />
        </button>
        <button
          type="button"
          class="btn ghost icon sm"
          :aria-label="tr('Supprimer cette liste')"
          :title="tr('Supprimer cette liste')"
          @click="removeView(currentView)"
        >
          <Icon name="trash" :size="16" />
        </button>
        <button
          type="button"
          class="btn ghost icon sm"
          :aria-label="tr('Quitter cette liste')"
          :title="tr('Quitter cette liste')"
          @click="leaveView"
        >
          <Icon name="x" :size="16" />
        </button>
      </template>
    </div>

    <div v-if="asked.orders.length" class="orders">
      <button
        v-for="(order, index) in asked.orders"
        :key="index"
        type="button"
        class="order"
        @click="emit('order', order)"
      >
        <Handset v-if="order.kind === 'call'" :size="19" />
        <Icon v-else :name="order.kind === 'email' ? 'mail' : 'check'" :size="18" />
        <span>{{ orderText(order) }}</span>
        <kbd v-if="asked.orders.length === 1 && !phone">{{ tr('Entrée') }}</kbd>
      </button>
    </div>

    <p v-if="counted || paused" class="result">
      <span v-if="counted" class="muted">{{
        tr('{count} {count:client|clients}', { count: listed.length })
      }}</span>
      <button
        v-if="counted && !route.params.id && listed.length > 1"
        type="button"
        class="link tap"
        @click="emit('browse')"
      >
        {{
          resumable
            ? tr('Reprendre à la fiche {at} sur {total}', {
                at: resumable.at + 1,
                total: resumable.leads.length,
              })
            : tr('Passer les fiches une par une')
        }}
      </button>
      <button v-if="paused" type="button" class="link tap" @click="emit('resume')">
        {{
          tr('Reprendre les appels, {at} sur {total}', {
            at: paused.at + 1,
            total: paused.steps.length,
          })
        }}
      </button>
      <button
        v-else-if="callable(toCall).length > 1"
        type="button"
        class="link tap"
        @click="emit('run', toCall, listTitle)"
      >
        {{ tr('Enchaîner les appels') }}
      </button>
    </p>

    <ListsDialog v-if="arranging" @close="arranging = false" />
  </header>
</template>

<style scoped>
.mine .chip {
  max-width: 230px;
}

.open {
  display: flex;
  align-items: flex-start;
  gap: 2px;
}

.what {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
  margin-right: 6px;
}

.what p {
  font-size: var(--fs-14);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.what small {
  display: block;
}

.ai-label {
  font-size: var(--fs-13);
  font-weight: 650;
}
.list-head {
  display: grid;
  flex: none;
  /* Un filtre très long se coupe au lieu d'élargir la colonne */
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 16px 16px 12px;
}

.title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.name {
  flex: 1;
  min-width: 0;
  font-size: 22px;
  line-height: 1.25;
  letter-spacing: -0.025em;
}

/* Le titre ouvre les listes enregistrées */
.switch {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  margin-left: -8px;
  padding: 4px 8px;
  border: 0;
  border-radius: 11px;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.switch:is(:hover, [aria-expanded='true']) {
  background: var(--sunken);
}

.switch svg {
  flex: none;
  color: var(--muted);
}

.name :deep(.ui-menu-trigger) {
  display: flex;
  min-width: 0;
}

.segmented {
  flex: none;
}

.segmented button {
  height: 34px;
  padding: 0 11px;
}

.btn.icon {
  flex: none;
}

/* ---- Recherche ---- */
.seek-box {
  position: relative;
  min-width: 0;
}

.seek {
  display: flex;
  align-items: center;
  height: 44px;
  padding-right: 4px;
  border-radius: 14px;
  background: var(--sunken);
  color: var(--muted);
}

.seek label {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  height: 100%;
  padding-left: 14px;
  cursor: text;
}

.seek:has(input:focus-visible) {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.seek input[type='text'] {
  flex: 1;
  height: 100%;
  padding: 0;
  background: none;
  outline: 0;
}

.erase {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: none;
  color: inherit;
  cursor: pointer;
}

.erase:hover {
  color: var(--text);
}

/* Phrases à essayer, tant qu'on n'a rien tapé */
.examples {
  position: absolute;
  z-index: 6;
  top: calc(100% + 6px);
  right: 0;
  left: 0;
  margin: 0;
  padding: 6px;
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  list-style: none;
  animation: ui-pop-in var(--t-mid) var(--ease) both;
}

.examples button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 9px 12px;
  border: 0;
  border-radius: 12px;
  background: none;
  color: var(--text-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.examples button:hover {
  background: var(--sunken);
  color: var(--text);
}

.examples svg {
  flex: none;
  color: var(--muted);
}

/* ---- Onglets et filtres posés ---- */
.chips.tabs {
  flex-wrap: wrap;
  overflow: visible;
  gap: 5px;
  margin: 0 -16px;
  padding: 0 16px;
}

.tabs .chip {
  gap: 5px;
  padding: 0 10px;
}

.parts .chip {
  max-width: 100%;
}

.orders {
  display: grid;
  gap: 6px;
}

.order {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 14px;
  border: 0;
  border-radius: 14px;
  background: var(--primary);
  color: var(--on-primary);
  font: inherit;
  font-weight: 550;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

.order:hover {
  background: var(--primary-hover);
}

.order svg {
  flex: none;
}

.order kbd {
  margin-left: auto;
  font: inherit;
  font-size: var(--fs-13);
  opacity: 0.65;
}

.result {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: var(--fs-14);
}

/* ---- Au-dessus des étapes et du tableau : tout sur deux lignes ---- */
.wide {
  grid-template-columns: minmax(260px, 420px) minmax(0, 1fr);
  align-items: center;
  gap: 12px 16px;
  padding: 18px 28px 14px;
}

.wide > :is(.title, .mine, .open, .orders, .result) {
  grid-column: 1 / -1;
}

.wide .name {
  font-size: 24px;
}

.wide .tabs {
  margin: 0;
  padding: 0;
}

.wide .order {
  width: fit-content;
}

/* Liste étroite à côté du fil : tout tient sur une ligne, seul « À faire » garde son nombre */
@media (min-width: 861px) and (max-width: 1100px) {
  .list-head:not(.wide) .segmented button {
    padding: 0 8px;
  }

  .list-head:not(.wide) .tabs .chip:not(:first-child) .count {
    display: none;
  }
}

@media (max-width: 860px) {
  .list-head,
  .wide {
    grid-template-columns: minmax(0, 1fr);
    gap: 11px;
    padding: 12px 16px 10px;
  }

  .segmented button {
    height: 38px;
    padding: 0 13px;
  }

  .seek {
    padding-right: 0;
  }

  .erase {
    width: 40px;
    height: 44px;
  }

  .wide .tabs {
    margin: 0 -16px;
    padding: 0 16px;
  }
}
</style>
