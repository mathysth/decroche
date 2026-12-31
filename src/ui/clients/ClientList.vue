<script setup lang="ts">
/** La liste des conversations : ce qui attend d'abord, groupé par geste, et l'ordre de travail au clavier. */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import BulkBar from './BulkBar.vue';
import type { Order } from './ask';
import { callState } from './call';
import { fresh } from './inbox';
import {
  flat,
  isFolded,
  listTitle,
  query,
  searching,
  show,
  shown,
  tab,
  toggleFold,
  viewId,
  type Group,
} from './list';
import ListHead from './ListHead.vue';
import ListRow from './ListRow.vue';
import type { RowGroup } from './words';
import { leadsError, leadsLoaded, loadLeads } from '../leads';
import { callable } from './run';
import { revealInScrollArea } from '../scroll';
import { selecting } from './selection';

const props = defineProps<{
  /** Conversation ouverte */
  current: number | null;
}>();
const emit = defineEmits<{
  open: [id: number];
  call: [lead: LeadSummary];
  order: [order: Order];
  run: [leads: LeadSummary[], title: string];
  /** Passer les fiches une par une */
  browse: [];
  /** Les clients choisis un par un */
  chosen: [leads: LeadSummary[], title: string];
  /** Revenir à la série d'appels commencée */
  resume: [];
  approve: [leads: LeadSummary[]];
  add: [];
}>();

const head = ref<InstanceType<typeof ListHead> | null>(null);
const box = ref<HTMLElement | null>(null);

/* ---- Des centaines de clients : on affiche la suite en défilant ---- */
const PAGE = 60;
const limit = ref(PAGE);
const visible = computed(() => {
  let left = limit.value;
  return shown.value.map((group) => {
    const list = isFolded(group) ? [] : group.leads.slice(0, Math.max(0, left));
    left -= list.length;
    return { group, list };
  });
});
const more = computed(() => limit.value < flat.value.length);
const end = ref<HTMLElement | null>(null);
let watcher: IntersectionObserver | undefined;
onMounted(() => {
  watcher = new IntersectionObserver(
    ([entry]) => {
      if (entry?.isIntersecting && more.value) limit.value += PAGE;
    },
    { root: box.value, rootMargin: '600px' },
  );
  if (end.value) watcher.observe(end.value);
});
// Le bas de la liste n'existe qu'une fois les clients arrivés
watch(
  end,
  (mark) => {
    watcher?.disconnect();
    if (mark) watcher?.observe(mark);
  },
  { flush: 'post' },
);
onUnmounted(() => watcher?.disconnect());
// Une autre liste repart du haut
watch([tab, query, viewId], () => {
  limit.value = PAGE;
  box.value?.scrollTo({ top: 0 });
});

const titled = (group: Group) => !!group.title;
const actionOf = ({ kind, period, leads: list }: Group): string => {
  if (kind === 'call' && period !== 'later' && callable(list).length > 1) return tr('Enchaîner');
  if (kind === 'approve') return tr('Tout envoyer');
  return '';
};
/** Ce que le titre du groupe dit déjà de ses lignes */
const kindOf = (group: Group): RowGroup | undefined =>
  group.kind ?? (!searching.value && tab.value === 'new' ? 'new' : undefined);
function act(group: Group): void {
  if (group.kind === 'approve') emit('approve', group.leads);
  else emit('run', group.leads, group.period ? listTitle.value : group.title);
}

/** La conversation ouverte reste sous les yeux quand on descend au clavier */
watch(
  () => props.current,
  async (id) => {
    const at = flat.value.findIndex((lead) => lead.id === id);
    if (at >= limit.value) limit.value = at + PAGE;
    await nextTick();
    const row = box.value?.querySelector<HTMLElement>('[aria-current]');
    revealInScrollArea(row, 'nearest');
    if (box.value?.contains(document.activeElement)) row?.focus({ preventScroll: true });
  },
);

const emptyText = computed(() => {
  if (searching.value)
    return tr('Aucun client ne correspond. Retire un mot, ou cherche par ville.');
  if (tab.value === 'calls') return tr('Aucun appel prévu.');
  if (tab.value === 'todo') return tr('Plus personne n’attend.');
  if (tab.value === 'new') return tr('Tu as appelé tout le monde.');
  if (tab.value === 'emails') return tr('Aucun e-mail prévu ni envoyé d’ici.');
  return tr('Aucun client pour l’instant.');
});

defineExpose({ focusSearch: () => head.value?.focusSearch() });
</script>

<template>
  <ListHead
    ref="head"
    @add="emit('add')"
    @first="flat[0] && emit('open', flat[0].id)"
    @order="emit('order', $event)"
    @run="(leads, title) => emit('run', leads, title)"
    @browse="emit('browse')"
    @resume="emit('resume')"
  />
  <div ref="box" class="scroll" :class="{ picking: selecting }">
    <ul v-if="!leadsLoaded" class="rows" aria-busy="true">
      <li v-for="n in 8" :key="n" class="ghost">
        <span class="skeleton round"></span
        ><span class="grow"
          ><span class="skeleton" :style="{ width: `${50 + ((n * 17) % 40)}%` }"></span
          ><span class="skeleton" :style="{ width: `${35 + ((n * 23) % 50)}%` }"></span
        ></span>
      </li>
    </ul>
    <div v-else-if="leadsError && !flat.length" class="none">
      <p>{{ leadsError }}</p>
      <button type="button" class="btn" @click="loadLeads">{{ tr('Réessayer') }}</button>
    </div>
    <template v-else>
      <section
        v-for="{ group, list } in visible"
        :key="group.key"
        :aria-label="group.title || undefined"
      >
        <h2 v-if="titled(group)" :class="{ late: group.period === 'late' }">
          <button
            v-if="tab === 'all'"
            type="button"
            class="fold"
            :aria-expanded="!isFolded(group)"
            @click="toggleFold(group.key)"
          >
            <span class="status-dot" :style="{ background: group.color }"></span>{{ group.title }}
            <span class="count">{{ group.leads.length }}</span>
          </button>
          <template v-else
            >{{ group.title }} <span class="count">{{ group.leads.length }}</span></template
          >
          <button v-if="actionOf(group)" type="button" class="link go" @click="act(group)">
            {{ actionOf(group) }}
          </button>
        </h2>
        <TransitionGroup v-if="list.length" tag="ul" name="row" class="rows">
          <ListRow
            v-for="lead in list"
            :key="lead.id"
            :lead="lead"
            :current="lead.id === current"
            :group="kindOf(group)"
            :calling="callState(lead.id)"
            @call="emit('call', lead)"
          />
        </TransitionGroup>
      </section>
      <div v-if="!flat.length && !shown.length" class="none">
        <p>{{ emptyText }}</p>
        <button
          v-if="!searching && tab !== 'new' && fresh.length"
          type="button"
          class="btn"
          @click="show('new')"
        >
          {{ tr('Voir les nouveaux ({count})', { count: fresh.length }) }}
        </button>
      </div>
      <div ref="end"></div>
    </template>
  </div>
  <BulkBar v-if="selecting" @run="(leads, title) => emit('chosen', leads, title)" />
</template>

<style scoped>
section + section {
  margin-top: 6px;
}

h2 {
  position: sticky;
  z-index: 3;
  top: 0;
  display: flex;
  align-items: baseline;
  gap: 7px;
  padding: 10px 22px 8px 18px;
  background: rgb(255 255 255 / 95%);
  font-size: var(--fs-14);
  font-weight: 600;
  letter-spacing: 0;
}

.count {
  color: var(--muted);
  font-weight: 400;
}

h2.late {
  color: var(--danger);
}

.go {
  margin-left: auto;
  font-weight: 500;
}

.fold {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.fold .status-dot {
  margin-right: 2px;
}

.fold[aria-expanded='false'] {
  color: var(--muted);
}

.rows {
  position: relative;
  margin: 0;
  padding: 0 8px 8px;
  list-style: none;
}

/* Un client qui n'attend plus s'efface, les autres remontent */
.row-move {
  transition: transform 0.4s var(--ease);
}

.row-leave-active {
  position: absolute;
  right: 8px;
  left: 8px;
  transition: opacity var(--t-fast) var(--ease);
}

.row-leave-to {
  opacity: 0;
}

.none {
  display: grid;
  justify-items: start;
  gap: 14px;
  padding: 14px 18px;
  color: var(--muted);
}

.ghost {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 10px;
}

.ghost .grow {
  display: grid;
  gap: 9px;
}

.ghost .skeleton {
  background: var(--sunken);
}

.ghost .round {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 50%;
}

.picking {
  padding-bottom: 72px;
}
</style>
