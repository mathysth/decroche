<script setup lang="ts">
/** Une ligne de la boîte : qui, quoi faire, quand. Si le client a écrit, ses mots passent avant tout. */
import { computed, onUnmounted } from 'vue';

import { tr } from '../../shared/i18n';
import { richTextExcerpt } from '../../shared/rich-text';
import type { LeadSummary } from '../../shared/types';
import Face from '../brand/Face.vue';
import Handset from '../brand/Handset.vue';
import Icon from '../components/Icon.vue';
import { leadName } from '../leads';
import { unsentTo } from './mail';
import { opensText } from './opens';
import { selected, selecting, toggleSelected } from './selection';
import { datesOf, dayAndHour, isLate, lineOf, nextUp, verbOf, type RowGroup } from './words';

const props = defineProps<{
  lead: LeadSummary;
  current: boolean;
  /** Le groupe où elle se trouve : on n'y répète pas ce que dit son titre */
  group?: RowGroup;
  /** Au téléphone avec lui, ou un appel reste à noter */
  calling: 'live' | 'note' | null;
}>();
const emit = defineEmits<{ call: [] }>();

const name = computed(() => leadName(props.lead));
const next = computed(() => nextUp(props.lead, props.group));
const dates = computed(() => datesOf(props.lead, props.group));
/** On attend sa réponse : a-t-il au moins ouvert le dernier e-mail ? */
const opened = computed(() =>
  props.lead.sentEmails && props.lead.awaitingSince ? opensText(props.lead.sentEmails.last) : '',
);
const line = computed(() => lineOf(props.lead, props.group, !!dates.value.length));
/** Commencé et pas envoyé, comme dans une messagerie */
const unsent = computed(() => richTextExcerpt(unsentTo(props.lead.id)));
const isSelected = computed(() => selected.value.has(props.lead.id));
const callable = computed(
  () => !!props.lead.phone && !!next.value && next.value.todo.kind !== 'email' && !props.calling,
);

/* ---- Choisir plusieurs clients : la coche au survol, un appui long sur téléphone, Maj pour une suite ---- */
let press = 0;
let pressed = false;
function onTouch(): void {
  pressed = false;
  window.clearTimeout(press);
  press = window.setTimeout(() => {
    pressed = true;
    toggleSelected(props.lead.id);
    navigator.vibrate?.(12);
  }, 460);
}
function offTouch(): void {
  window.clearTimeout(press);
}
onUnmounted(offTouch);
function onClick(event: MouseEvent): void {
  if (pressed || selecting.value || event.shiftKey) {
    event.preventDefault();
    event.stopPropagation();
    if (!pressed) toggleSelected(props.lead.id, event.shiftKey);
  }
  pressed = false;
}
</script>

<template>
  <li class="row" :class="{ selecting, selected: isSelected }">
    <RouterLink
      :to="`/clients/${lead.id}`"
      class="open"
      :aria-current="current || undefined"
      draggable="false"
      @click.capture="onClick"
      @contextmenu="pressed && $event.preventDefault()"
      @touchstart.passive="onTouch"
      @touchmove.passive="offTouch"
      @touchend.passive="offTouch"
      @touchcancel.passive="offTouch"
    >
      <Face :src="lead.photo" :name="name" :size="48" />
      <span class="text">
        <b class="ellipsis">{{ name }}</b>
        <span v-if="calling" class="line-on"
          ><Handset :size="15" />{{ calling === 'live' ? tr('En ligne') : tr('À noter') }}</span
        >
        <span v-if="unsent" class="about ellipsis"
          ><b>{{ tr('Brouillon :') }}</b> {{ unsent }}</span
        >
        <span v-else class="about ellipsis" :class="{ said: line.said }">{{ line.text }}</span>
        <span v-if="dates.length || lead.linkSentAt || opened" class="dates">
          <span
            v-for="(todo, index) in dates"
            :key="index"
            class="when"
            :class="{ late: isLate(todo) }"
            ><Handset v-if="todo.kind === 'call'" :size="14" /><Icon
              v-else
              :name="todo.kind === 'meeting' ? 'calendar' : 'mail'"
              :size="14"
            /><span class="sr-only">{{ verbOf(todo, lead) }}</span
            >{{ dayAndHour(todo) }}</span
          >
          <span v-if="lead.linkSentAt" class="when"
            ><Icon name="link" :size="14" />{{ tr('Lien envoyé') }}</span
          >
          <span v-if="opened" class="when"><Icon name="eye" :size="14" />{{ opened }}</span>
        </span>
      </span>
    </RouterLink>
    <button
      type="button"
      class="tick"
      role="checkbox"
      :aria-checked="isSelected"
      :aria-label="tr('Choisir {name}', { name })"
      @click="toggleSelected(lead.id, $event.shiftKey)"
    >
      <Icon v-if="isSelected" name="check" :size="14" />
    </button>
    <button
      v-if="callable && !selecting"
      type="button"
      class="btn call round quick"
      :aria-label="tr('Appeler {name}', { name })"
      :title="tr('Appeler')"
      @click="emit('call')"
    >
      <Handset :size="20" />
    </button>
  </li>
</template>

<style scoped>
.row {
  position: relative;
  display: block;
  list-style: none;
  content-visibility: auto;
  contain-intrinsic-size: auto 84px;
}

.open {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 10px;
  border-radius: 16px;
  scroll-margin: 42px 0 8px; /* le titre du groupe reste posé en haut */
  -webkit-touch-callout: none;
  user-select: none;
}

.open:hover {
  background: var(--hover);
}

.open[aria-current],
.selected .open {
  background: var(--sunken);
}

.open:focus-visible {
  outline-offset: -2px;
}

.text {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 1px 12px;
  min-width: 0;
  line-height: 1.4;
}

.about {
  grid-column: 1 / -1;
  color: var(--muted);
  font-size: var(--fs-14);
}

.dates {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  gap: 0 14px;
}

.about b {
  color: var(--text-2);
  font-weight: 600;
}

/* Ses mots à lui */
.about.said {
  color: var(--text);
  font-weight: 550;
}

.when,
.line-on {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: var(--fs-13);
  line-height: 21px;
}

.when.late {
  color: var(--danger);
  font-weight: 600;
}

.line-on {
  color: var(--ok);
  font-weight: 600;
}

/* La coche : au coin de la photo au survol, partout dès qu'on en a choisi un */
.tick {
  position: absolute;
  bottom: 8px;
  left: 40px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  outline: 2px solid var(--surface);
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

.tick:focus-visible,
.selecting .tick {
  opacity: 1;
}

.tick:focus-visible {
  outline-color: var(--text);
}

.quick {
  position: absolute;
  top: 50%;
  right: 12px;
  opacity: 0;
  transform: translateY(-50%) scale(0.8);
  transition:
    opacity var(--t-fast) var(--ease),
    transform 0.25s var(--ease);
}

@media (hover: hover) {
  .row:hover .tick {
    opacity: 1;
  }

  .row:hover .quick,
  .quick:focus-visible {
    opacity: 1;
    transform: translateY(-50%);
  }

  .row:has(.quick):hover .text {
    padding-right: 54px;
  }
}

@media (hover: none) {
  .quick,
  .row:not(.selecting) .tick {
    display: none;
  }
}
</style>
