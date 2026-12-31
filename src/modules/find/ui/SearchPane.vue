<script setup lang="ts">
/**
 * Une recherche, racontée comme une conversation : la demande, le plan, ce qu'il rapporte. On trie un lieu à la
 * fois ; « Tout voir » montre les mêmes lieux dans un tableau, dont chaque ligne ouvre la même carte.
 */
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, Icon, PaneHead } from '../../../sdk/components';
import {
  api,
  ask,
  PHONE_QUERY,
  revealInScrollArea,
  setPageTitle,
  tr,
  useMediaQuery,
} from '../../../sdk/ui';

import type { DiscoveryItem } from '../shared/types';
import { REJECT_REASONS } from './triage/reject-reason';
import { useActions } from './actions';
import PlanMessage from './plan/PlanMessage.vue';
import MoreRequest from './run/MoreRequest.vue';
import NextSteps from './run/NextSteps.vue';
import OutcomeMessage from './run/OutcomeMessage.vue';
import ReplayLinks from './run/ReplayLinks.vue';
import RunBar from './run/RunBar.vue';
import SearchMenu from './SearchMenu.vue';
import { closeSearch, searches, showSearch } from './searches';
import Candidate from './triage/Candidate.vue';
import CandidateTable from './triage/CandidateTable.vue';
import DecisionBar from './triage/DecisionBar.vue';
import { useDecisions, type Decision } from './triage/decisions';
import { useKeys } from './triage/keys';
import LastDecision from './triage/LastDecision.vue';
import SelectionBar from './triage/SelectionBar.vue';
import { useSwipe } from './triage/swipe';
import { useTable } from './triage/table';
import { useTriage } from './triage/use-triage';
import { useSearch } from './use-search';
import { countsAfter, isHalted, stateOf } from './words';

const props = defineProps<{ id: number }>();
const route = useRoute();
const router = useRouter();

/* ---- La recherche, avec ce qui vient d'être décidé ici ---------------------------------------------------------------- */
const opened = useSearch(props.id);
const { detail, error, missing, busy, active, load, update, replaceItem } = opened;
const decisions = useDecisions(async () => {
  await load();
  return detail.value?.items ?? [];
});
const { last } = decisions;
const items = computed(() => detail.value?.items.map(decisions.applied) ?? []);
const search = computed(
  () =>
    detail.value && {
      ...detail.value,
      items: items.value,
      counts: countsAfter(detail.value.counts, items.value),
    },
);
const plan = ref<InstanceType<typeof PlanMessage> | null>(null);
const planOpen = ref(false);
const actions = useActions(props.id, opened, async () => {
  const [, saved = true] = await Promise.all([decisions.flush(), plan.value?.save()]);
  return saved;
});

/** La ligne de la liste dit déjà où elle en est, avant que le détail arrive */
const row = computed(
  () => search.value ?? (missing.value ? null : searches.value.find(({ id }) => id === props.id)),
);
watch(search, (now) => now && showSearch(now));
onUnmounted(closeSearch);
// Chaque navigation remet le titre de l'onglet à « Trouver »
watch(
  [() => row.value?.title || row.value?.prompt, () => route.fullPath],
  ([prompt]) => prompt && setPageTitle(prompt),
  { flush: 'post', immediate: true },
);

/* ---- Trier un par un, ou tout voir ------------------------------------------------------------------------------------- */
const table = useTable(items, active);
const { picked, pickedItems } = table;
const { inTable, current, exit, show, decide, undo, step, place } = useTriage(
  items,
  table,
  decisions,
);
const phone = useMediaQuery(PHONE_QUERY);
const MODES = [
  { all: false, label: tr('Un par un'), icon: 'message' },
  { all: true, label: tr('Tout voir'), icon: 'table' },
] as const;
async function setMode(all: boolean): Promise<void> {
  if (all === inTable.value && (!all || !current.value)) return;
  await router.push({ query: { ...route.query, view: all ? undefined : 'one', item: undefined } });
}

async function rename(): Promise<void> {
  const currentSearch = search.value;
  if (!currentSearch) return;
  const title = await ask({
    title: tr('Renommer la recherche'),
    input: { label: tr('Nom de la recherche'), value: currentSearch.title ?? '' },
    confirmLabel: tr('Enregistrer'),
  });
  if (title === null) return;
  await opened.act(() =>
    api.put(`/modules/find/searches/${props.id}/title`, { title: title.trim() }),
  );
}

defineExpose({ rename });

const matching = computed(() =>
  items.value.filter(
    ({ status, qualification }) => status === 'pending' && qualification?.status === 'qualifie',
  ),
);
function decideMany(kind: Decision['kind'], chosen: DiscoveryItem[]): void {
  decisions.decide(kind, chosen);
  picked.value = new Set();
}
function restore(chosen: DiscoveryItem[]): void {
  decisions.restore(chosen);
  picked.value = new Set();
}
async function reverify(ids: number[]): Promise<void> {
  if (await actions.reverify(ids)) picked.value = new Set();
}

const { dx, pushing, aim, handlers, reset } = useSwipe((side) =>
  decide(side === 'right' ? 'accepted' : 'rejected'),
);

const lastBar = ref<InstanceType<typeof LastDecision> | null>(null);
useKeys((key) => {
  const reason = REJECT_REASONS[Number(key) - 1];
  if (reason && lastBar.value?.asking) lastBar.value.choose(reason.code);
  else if (key === 'z') return undo();
  else if (key === 'Escape' && inTable.value && current.value) show(null);
  else if (key === 'Escape' && picked.value.size) picked.value = new Set();
  else if (!current.value) return false;
  else if (key === 'e' || key === 'ArrowLeft') return decide('rejected');
  else if (key === 'g' || key === 'ArrowRight') return decide('accepted');
  else if (key === 'n' || key === 'j') return step(1);
  else if (key === 'p' || key === 'k') return step(-1);
  else return false;
  return true;
});

/* ---- Le lieu à trier en haut de l'écran, la conversation juste au-dessus ----------------------------------------------- */
const scroller = ref<HTMLElement | null>(null);
const slot = ref<HTMLElement | null>(null);
function toCard(): void {
  if (current.value && scroller.value && slot.value)
    scroller.value.scrollTop = slot.value.offsetTop - 16;
}
watch(scroller, toCard, { flush: 'post' });

/** Un lieu en remplace un autre. Le tout premier trouvé, lui, ne fait rien bouger : on lit peut-être encore le plan */
let replaced = false;
watch(
  () => current.value?.id,
  (id, before) => {
    reset();
    replaced = !!id && !!before;
  },
);
const onEnter = () => replaced && toCard();

/** « En trouver d'autres » sans attendre d'avoir tout trié */
const request = ref<HTMLElement | null>(null);
const asking = ref(false);
async function askMore(): Promise<void> {
  if (!((await plan.value?.save()) ?? true)) return;
  planOpen.value = false;
  asking.value = true;
  await nextTick();
  revealInScrollArea(request.value);
  request.value?.querySelector('input')?.focus({ preventScroll: true });
}
async function more(count: number, wish: string): Promise<void> {
  if (await actions.more(count, wish)) asking.value = false;
}

/** Elle vient de finir sous nos yeux : le bandeau le dit, sauf si la conversation le raconte déjà */
const justEnded = ref(false);
watch(active, (now, before) => (justEnded.value = before && !now));

/** Un seul bouton principal : garder, sinon appeler, sinon reprendre ou chercher encore */
const tableResults = computed(() => inTable.value && !current.value && items.value.length > 0);
const nothingElse = computed(() => !current.value && !search.value?.counts.accepted);
const halted = computed(() => !!search.value && isHalted(search.value.status));
const canAsk = computed(
  () =>
    !active.value &&
    search.value?.status !== 'draft' &&
    (asking.value || (!current.value && !halted.value)),
);
const bar = computed(() => {
  if (current.value) return 'card';
  return inTable.value && (pickedItems.value.length || matching.value.length) ? 'table' : null;
});
</script>

<template>
  <PaneHead
    :back="inTable && current ? { query: { ...route.query, item: undefined } } : '/find'"
    :back-label="inTable && current ? tr('Retour au tableau') : tr('Retour aux recherches')"
    :always="inTable && !!current"
    :title="row?.title || row?.prompt || tr('Recherche')"
    :text="row ? stateOf(row).text : undefined"
  >
    <template v-if="search" #actions>
      <div v-if="items.length" class="segmented" role="group" :aria-label="tr('Affichage')">
        <button
          v-for="{ all, label, icon } in MODES"
          :key="label"
          type="button"
          :aria-pressed="all ? inTable && !current : !inTable"
          :aria-label="label"
          :title="label"
          @click="setMode(all)"
        >
          <Icon :name="icon" :size="17" /><span v-if="!phone">{{ label }}</span>
        </button>
      </div>
      <SearchMenu
        :search="search"
        :actions="actions"
        :busy="busy"
        @more="askMore"
        @rename="rename"
      />
    </template>
  </PaneHead>

  <p v-if="error" class="notice danger banner" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
  </p>

  <EmptyState
    v-if="missing"
    :title="tr('Je ne trouve pas cette recherche')"
    :text="
      tr(
        'Elle a été supprimée, ou elle est à quelqu’un d’autre. Tes clients, eux, sont toujours là.',
      )
    "
  >
    <RouterLink class="btn primary" to="/find?new=1">{{ tr('Nouvelle recherche') }}</RouterLink>
  </EmptyState>

  <div v-else-if="!search" class="scroll" :aria-busy="!error">
    <div v-if="!error" class="flow thread" aria-hidden="true">
      <span class="skeleton me" style="width: 60%; height: 46px"></span>
      <span class="skeleton them" style="width: 70%; height: 72px"></span>
      <span class="skeleton" style="height: 320px"></span>
    </div>
  </div>

  <RunBar
    v-if="search && (active || (justEnded && (tableResults || current)))"
    :search="search"
    :active="active"
    :busy="busy"
    @stop="actions.stop"
    @reload="load"
    @close="justEnded = false"
  />

  <div v-if="search && search.status !== 'draft'" class="plan-bar">
    <button type="button" class="btn sm" :aria-expanded="planOpen" @click="planOpen = !planOpen">
      <Icon name="file" :size="16" />{{ planOpen ? tr('Cacher le plan') : tr('Voir le plan') }}
    </button>
    <span v-if="search.plan.geography" class="ellipsis">{{ search.plan.geography }}</span>
  </div>
  <div v-if="search && planOpen && search.status !== 'draft'" class="plan-content">
    <p class="plan-prompt">{{ search.prompt }}</p>
    <PlanMessage
      ref="plan"
      expanded
      :search="search"
      :active="active"
      :busy="busy"
      :update="update"
      @launch="actions.run"
    />
    <div v-if="!active" class="plan-actions">
      <button type="button" class="btn sm" :disabled="busy" @click="actions.copyPlan">
        {{ tr('Nouvelle recherche avec ce plan') }}
      </button>
      <button v-if="halted" type="button" class="btn sm" :disabled="busy" @click="actions.run">
        {{ tr('Reprendre la recherche') }}
      </button>
      <button type="button" class="btn sm" :disabled="busy" @click="askMore">
        {{ tr('En trouver d’autres') }}
      </button>
    </div>
  </div>

  <div v-if="search && tableResults && asking && canAsk" ref="request" class="plan-content">
    <MoreRequest :search="search" :busy="busy" :main="true" @more="more" @cap="actions.setCap" />
    <button type="button" class="btn ghost sm" @click="asking = false">{{ tr('Fermer') }}</button>
  </div>

  <CandidateTable v-if="search && tableResults" :search="search" :table="table" :active="active" />

  <div v-else-if="search" ref="scroller" class="scroll">
    <div class="flow thread" :class="{ wide: current, reviewing: current }">
      <template v-if="!inTable || !current">
        <p class="me">{{ search.prompt }}</p>
        <ReplayLinks :search="search" />
        <PlanMessage
          v-if="search.status === 'draft'"
          ref="plan"
          :search="search"
          :active="active"
          :busy="busy"
          :update="update"
          @launch="actions.run"
        />
        <OutcomeMessage
          v-if="!active && search.status !== 'draft'"
          :search="search"
          :busy="busy"
          :main="nothingElse"
          @resume="actions.run"
          @cap="actions.setCap"
          @reload="load"
        />
      </template>

      <div v-if="search.status !== 'draft'" ref="slot" class="slot">
        <Transition :name="exit" mode="out-in" @enter="onEnter">
          <div v-if="current" :key="current.id">
            <div
              class="pushed"
              :class="{ pushing }"
              :style="dx ? { transform: `translateX(${dx}px)` } : undefined"
              v-on="handlers"
            >
              <Candidate
                :item="current"
                :search="search"
                :active="active"
                :busy="busy"
                :replace="replaceItem"
                @recheck="actions.recheck(current.id)"
                @reverify="actions.reverify([current.id])"
              />
            </div>
          </div>
          <p v-else-if="active" class="them">
            {{
              search.counts.accepted || search.counts.rejected
                ? tr('Tu as tout trié pour l’instant. Dès que j’en trouve un autre, il arrive ici.')
                : tr('Dès que j’en trouve un, il arrive ici. Tu peux aller appeler en attendant.')
            }}
          </p>
          <NextSteps
            v-else
            :search="search"
            :busy="busy"
            @reverify="actions.reverify()"
            @later="actions.learnLater"
          />
        </Transition>
      </div>

      <div v-if="canAsk" ref="request">
        <MoreRequest
          :search="search"
          :busy="busy"
          :main="nothingElse && !halted"
          @more="more"
          @cap="actions.setCap"
        />
      </div>
    </div>
  </div>

  <footer v-if="search && (bar || last)">
    <div :class="{ centered: bar !== 'table' }">
      <LastDecision
        v-if="last"
        ref="lastBar"
        :decision="last"
        @explain="decisions.explain"
        @undo="undo"
      />
      <DecisionBar
        v-if="current"
        :item="current"
        v-bind="place"
        :aim="aim"
        @keep="decide('accepted')"
        @reject="decide('rejected')"
        @restore="restore([current])"
        @previous="step(-1)"
        @next="step(1)"
      />
      <SelectionBar
        v-else-if="bar"
        :picked="pickedItems"
        :matching="matching"
        :search="search"
        :active="active"
        :busy="busy"
        @keep="decideMany('accepted', $event)"
        @reject="decideMany('rejected', $event)"
        @restore="restore"
        @reverify="reverify"
        @clear="picked = new Set()"
      />
    </div>
  </footer>
</template>

<style scoped>
.banner {
  flex: none;
  border-radius: 0;
  padding: 10px 28px;
}

.plan-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--s3);
  padding: 8px 16px;
  border-bottom: 1px solid var(--line);
  color: var(--muted);
}

.plan-content {
  flex: none;
  max-height: 48%;
  padding: 12px 16px;
  overflow: auto;
  border-bottom: 1px solid var(--line);
}

.plan-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s2);
  margin-top: var(--s3);
}

.plan-prompt {
  margin-bottom: var(--s3);
  overflow-wrap: anywhere;
}

.thread {
  display: flex;
  flex-direction: column;
  gap: var(--s4);
}

.thread > .skeleton {
  border-radius: var(--r-bubble);
}

.reviewing {
  padding-top: var(--s4);
}

.reviewing > .slot {
  margin-top: 0;
}

.slot {
  margin-top: var(--s2);
}

/* ---- La carte part du côté de la décision, la suivante prend sa place ---- */
.pushed {
  touch-action: pan-y;
  transition: transform var(--t-mid) var(--ease);
}

.pushing {
  transition: none;
}

.left-leave-active,
.right-leave-active,
.still-leave-active {
  transition:
    opacity var(--t-fast) var(--ease),
    transform var(--t-fast) var(--ease);
}

.left-leave-to,
.right-leave-to,
.still-leave-to {
  opacity: 0;
}

.left-leave-to {
  transform: translateX(-64px);
}

.right-leave-to {
  transform: translateX(64px);
}

footer {
  flex: none;
  padding: 12px 28px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
}

.centered {
  max-width: 716px;
  margin: 0 auto;
}

@media (max-width: 860px) {
  .banner,
  footer {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
