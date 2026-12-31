<script setup lang="ts">
/** Une carte des étapes : qui, et ce qui vient ensuite. Le reste est dans sa conversation. */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import type { LeadSummary } from '../../../shared/types';
import Face from '../../brand/Face.vue';
import Icon from '../../components/Icon.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { leadName } from '../../leads';
import { steps, type Step } from '../../pipeline';
import { statusDot, statusLabel } from '../../statuses';
import { setLinkSent } from '../gestures';
import { callable } from '../run';
import { selected, selecting, toggleSelected } from '../selection';
import { lineOf, nextUp } from '../words';
import { callText, dated } from './dated';

const props = defineProps<{
  lead: LeadSummary;
  /** On la fait glisser */
  held: boolean;
  /** Elle vient d'arriver dans cette colonne */
  landed: boolean;
}>();
const emit = defineEmits<{ open: []; call: []; move: [step: Step] }>();

const name = computed(() => leadName(props.lead));
const isSelected = computed(() => selected.value.has(props.lead.id));
/** À part : ce qu'on écrit pendant un appel ne redessine pas les cartes */
const call = computed(() => callText(props.lead.id));
/** « 2 j de retard : rappeler. Il veut voir la page avec son associé. » */
const line = computed(() => {
  if (call.value) return { said: true, ...dated(call.value) };
  const { text, said } = lineOf(props.lead);
  const reading = props.lead.jobState === 'queued' || props.lead.jobState === 'running';
  return { said, ...dated(text, reading ? undefined : nextUp(props.lead)?.todo) };
});

const CALL = 'call';
const LINK = 'link';
/** Un numéro, et jamais « Ne plus contacter » */
const canCall = computed(() => callable([props.lead]).length > 0);
const items = computed<MenuItem[]>(() => [
  ...(canCall.value ? [{ key: CALL, label: tr('Appeler'), icon: 'phone' as const }] : []),
  ...steps.value.map((step, index) => ({
    key: step.key,
    label: step.label,
    dot: step.color,
    on: step.statuses.includes(props.lead.status),
    group: index ? undefined : tr('Déplacer vers'),
  })),
  {
    key: LINK,
    label: tr('Lien envoyé'),
    icon: 'link' as const,
    on: !!props.lead.linkSentAt,
    separated: true,
  },
]);
const menuLabel = computed(() =>
  canCall.value
    ? tr('Appeler ou déplacer {name}', { name: name.value })
    : tr('Déplacer {name}', { name: name.value }),
);
function onSelect(key: string): void {
  if (key === CALL) emit('call');
  else if (key === LINK) void setLinkSent(props.lead, !props.lead.linkSentAt);
  else
    emit(
      'move',
      steps.value.find((step) => step.key === key)!,
    );
}

function onClick(event: MouseEvent): void {
  // Cmd ou Ctrl : dans un nouvel onglet, comme n'importe quel lien
  if (event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  if (selecting.value || event.shiftKey) toggleSelected(props.lead.id, event.shiftKey);
  else emit('open');
}
</script>

<template>
  <li
    class="client on-soft"
    :class="{ held, landed, selecting, selected: isSelected }"
    :data-lead="lead.id"
  >
    <Face :src="lead.photo" :name="name" :size="34" />
    <div class="text">
      <a :href="`/clients/${lead.id}`" class="name" draggable="false" @click="onClick">{{
        name
      }}</a>
      <p v-if="line.text" class="line" :class="{ said: line.said }">
        <span v-if="line.when" class="when" :class="{ late: line.late }">{{ line.when }}</span>
        {{ line.text }}
      </p>
      <p v-for="key in lead.alsoStatuses" :key="key" class="sent">
        <span class="status-dot" :style="{ background: statusDot(key) }" aria-hidden="true"></span
        >{{ statusLabel(key) }}
      </p>
      <p v-if="lead.linkSentAt" class="sent">
        <Icon name="link" :size="14" />{{ tr('Lien envoyé') }}
      </p>
    </div>
    <button
      type="button"
      class="tick"
      role="checkbox"
      :aria-checked="isSelected"
      :aria-label="tr('Choisir {name}', { name })"
      @click="toggleSelected(lead.id, $event.shiftKey)"
    >
      <Icon v-if="isSelected" name="check" :size="13" />
    </button>
    <UiMenu :items="items" align="end" class="menu" :aria-label="menuLabel" @select="onSelect">
      <template #trigger="{ open, toggle }">
        <button
          type="button"
          class="more"
          aria-haspopup="menu"
          :aria-expanded="open"
          :aria-label="menuLabel"
          :title="menuLabel"
          @click="toggle"
        >
          <Icon name="more" :size="18" />
        </button>
      </template>
    </UiMenu>
  </li>
</template>

<style scoped>
.client {
  position: relative;
  display: flex;
  gap: 11px;
  padding: 12px;
  border-radius: 16px;
  background: var(--sunken);
  line-height: 1.4;
  -webkit-touch-callout: none;
  user-select: none;
}

@media (hover: hover) {
  .client:hover {
    background: var(--raised);
  }
}

.client[draggable='true'] {
  cursor: grab;
}

/* Son image suit la souris ; elle attend, pâlie, à sa place */
.held {
  opacity: 0.4;
}

.selected {
  box-shadow: inset 0 0 0 2px var(--primary);
}

.landed {
  animation: land 1s var(--ease);
}

@keyframes land {
  from {
    background: var(--line-strong);
  }
}

.text {
  flex: 1;
  min-width: 0;
}

.name {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 650;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

/* Toute la carte ouvre le client */
.name::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 16px;
}

.name:focus-visible {
  outline: 0;
}

.name:focus-visible::after {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.sent {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: var(--fs-13);
}

.line {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-14);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

/* Ses mots à lui */
.line.said {
  color: var(--text);
  font-weight: 550;
}

.when {
  color: var(--text);
  font-weight: 500;
}

.when.late {
  color: var(--danger);
  font-weight: 600;
}

/* La coche : au coin de la photo au survol, partout dès qu'on en a choisi un */
.tick {
  position: absolute;
  top: 32px;
  left: 32px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: inset 0 0 0 1.5px var(--muted);
  color: var(--on-primary);
  opacity: 0;
  cursor: pointer;
}

.tick[aria-checked='true'] {
  background: var(--primary);
  box-shadow: none;
}

.client :deep(.menu) {
  position: absolute;
  top: 6px;
  right: 6px;
}

.more {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: var(--raised);
  color: var(--text-2);
  opacity: 0;
  cursor: pointer;
}

.more:is(:hover, [aria-expanded='true']) {
  color: var(--text);
}

.tick:focus-visible,
.selecting .tick,
.more:is(:focus-visible, [aria-expanded='true']) {
  opacity: 1;
}

@media (hover: hover) {
  .client:hover :is(.tick, .more) {
    opacity: 1;
  }
}

/* Au doigt : le menu se voit toujours, il a sa place à côté du nom */
@media (hover: none) {
  .client {
    padding-right: 46px;
  }

  .client:not(.selecting) .tick {
    display: none;
  }

  .client :deep(.menu) {
    top: 0;
    right: 0;
  }

  .more {
    width: 46px;
    height: 46px;
    background: none;
    opacity: 1;
  }
}
</style>
