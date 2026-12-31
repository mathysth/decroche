<script setup lang="ts">
/**
 * Où en est chaque client : une colonne par étape. On fait glisser une carte vers l'étape où il est passé ; au
 * clavier et au doigt, l'étape se choisit dans son menu.
 */
import { computed, nextTick, ref, shallowRef, watch } from 'vue';

import type { LeadSummary } from '../../shared/types';
import { leadName, leads, leadsLoaded } from '../leads';
import { stepOf, steps, type Step } from '../pipeline';
import { revealInScrollArea, scrollMotion } from '../scroll';
import { PHONE_QUERY, TOUCH_QUERY, useMediaQuery } from '../viewport';
import { useBack } from './board/back';
import BoardCard from './board/BoardCard.vue';
import BoardLane from './board/BoardLane.vue';
import { keepInView, keptInView } from './board/in-view';
import { lanesOf, type Lane, type Moved } from './board/lanes';
import NoClients from './board/NoClients.vue';
import StepTabs from './board/StepTabs.vue';
import { useGestures } from './gestures';
import { filters, folded, listed, query, searching, tab, toggleFold } from './list';
import { selecting } from './selection';

const emit = defineEmits<{
  open: [id: number];
  call: [lead: LeadSummary];
  /** Il passe à « Contacté » grâce à un appel, dont il reste à noter l'issue */
  log: [lead: LeadSummary];
}>();
const { setStep } = useGestures();
const phone = useMediaQuery(PHONE_QUERY);
const touch = useMediaQuery(TOUCH_QUERY);
const box = ref<HTMLElement | null>(null);
const find = (selector: string) => box.value?.querySelector<HTMLElement>(selector);
useBack(box);

/* ---- Les colonnes ---- */
const list = computed(() => [...listed.value, ...keptInView.value]);
const NOBODY: Moved = { id: 0, to: null };
const moved = ref(NOBODY);
// Une autre liste, un autre ordre : le dernier déplacé reprend sa place
watch([tab, query, filters], () => (moved.value = NOBODY));

/** Une recherche ou un onglet : les étapes sans personne s'effacent, et les perdus qu'on a trouvés se montrent */
const filtered = computed(() => searching.value || tab.value !== 'all');
const lanes = computed(() => {
  const all = lanesOf(list.value, steps.value, moved.value);
  return phone.value && filtered.value ? all.filter((lane) => lane.leads.length) : all;
});
const isNarrow = ({ step, leads: inside }: Lane) =>
  !phone.value && (filtered.value ? !inside.length : folded.value.has(step.key));

/* ---- Changer d'étape ---- */
/** Vient d'arriver dans sa colonne : la carte se voit une seconde */
const landed = ref(0);
async function move(lead: LeadSummary, step: Step): Promise<void> {
  moved.value = { id: lead.id, to: step.key };
  keepInView(lead.id);
  const result = await setStep(lead, step);
  // Une autre carte a pu bouger pendant ce temps
  if (moved.value.id === lead.id)
    moved.value = result === 'moved' ? { id: lead.id, to: null } : NOBODY;
  if (result === 'call') emit('log', lead);
  await nextTick();
  const card = find(`[data-lead="${lead.id}"]`);
  if (card && result === 'moved') {
    landed.value = lead.id;
    window.setTimeout(() => {
      if (landed.value === lead.id) landed.value = 0;
    }, 1000);
    if (!phone.value) revealInScrollArea(card);
  }
  // Son menu est parti avec l'ancienne carte : le clavier continue sur la nouvelle, ou sur l'étape repliée
  if (document.activeElement === document.body)
    (card?.querySelector('a') ?? find(`[data-step="${step.key}"] button`))?.focus({
      preventScroll: true,
    });
}

/* ---- Faire glisser une carte ---- */
const held = shallowRef<LeadSummary | null>(null);
/** Étape visée ; vide : lâcher ici ne change rien */
const aimed = ref('');
let frame = 0;
const under = ({ target }: Event, selector: string) =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null;

function onDragStart(event: DragEvent): void {
  const id = Number(under(event, '[data-lead]')?.dataset.lead);
  const lead = leads.value.find((item) => item.id === id);
  if (!lead || !event.dataTransfer) return;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', leadName(lead));
  // À l'image suivante : la carte pâlit, mais celle qui suit la souris est déjà prise, nette
  frame = requestAnimationFrame(() => (held.value = lead));
}
function onDragOver(event: DragEvent): void {
  if (!held.value) return;
  const key = under(event, '[data-step]')?.dataset.step ?? '';
  aimed.value = key === stepOf(held.value.status).key ? '' : key;
  if (!aimed.value) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'move';
}
/** Sortie des colonnes : plus rien n'est visé. Safari ne dit pas où va la souris, on regarde où elle est. */
function onDragLeave({ clientX: x, clientY: y }: DragEvent): void {
  const { left, right, top, bottom } = box.value!.getBoundingClientRect();
  if (x <= left || x >= right || y <= top || y >= bottom) aimed.value = '';
}
/** Lâchée, ou Échap */
function letGo(): void {
  cancelAnimationFrame(frame);
  held.value = null;
  aimed.value = '';
}
function onDrop(): void {
  const lead = held.value;
  const step = steps.value.find(({ key }) => key === aimed.value);
  letGo();
  if (lead && step) void move(lead, step);
}

/* ---- Téléphone : une étape à la fois ---- */
const at = ref(0);
const widthOf = (element: HTMLElement) => element.scrollWidth / lanes.value.length;
function onScroll(): void {
  if (phone.value && box.value) at.value = Math.round(box.value.scrollLeft / widthOf(box.value));
}
function goTo(index: number): void {
  box.value!.scrollTo({ left: index * widthOf(box.value!), behavior: scrollMotion() });
}
</script>

<template>
  <div class="steps">
    <NoClients v-if="leadsLoaded && !list.length" />
    <template v-else>
      <StepTabs v-if="phone" :lanes="lanes" :at="at" @go="goTo" />
      <div
        ref="box"
        class="board"
        :aria-busy="!leadsLoaded"
        @scroll.passive="onScroll"
        @dragstart="onDragStart"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @dragend="letGo"
        @drop.prevent="onDrop"
      >
        <BoardLane
          v-for="lane in lanes"
          :key="lane.step.key"
          :step="lane.step"
          :count="lane.leads.length"
          :narrow="isNarrow(lane)"
          :foldable="!phone && !filtered"
          :aimed="aimed === lane.step.key"
          @fold="toggleFold(lane.step.key)"
        >
          <template #default="{ limit }">
            <BoardCard
              v-for="lead in lane.leads.slice(0, limit)"
              :key="lead.id"
              :lead="lead"
              :held="held?.id === lead.id"
              :landed="landed === lead.id"
              :draggable="!touch && !selecting"
              @open="emit('open', lead.id)"
              @call="emit('call', lead)"
              @move="move(lead, $event)"
            />
          </template>
        </BoardLane>
      </div>
    </template>
  </div>
</template>

<style scoped>
.steps {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.board {
  position: relative;
  display: flex;
  flex: 1;
  gap: 8px;
  min-height: 0;
  padding: 0 22px;
  overflow: auto hidden;
  overscroll-behavior-x: contain;
  scrollbar-color: var(--line-strong) transparent;
  scrollbar-width: thin;
}

@media (max-width: 860px) {
  .board {
    gap: 12px;
    padding: 0 16px;
    scroll-padding: 0 16px;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
}
</style>
