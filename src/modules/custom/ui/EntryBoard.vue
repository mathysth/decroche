<script setup lang="ts">
/**
 * Une colonne par réponse d'un champ « choix ». On fait glisser une carte pour changer sa réponse ; au clavier et au
 * doigt, on la choisit dans son menu.
 */
import { computed, nextTick, ref, watch } from 'vue';

import { Icon, UiMenu, type MenuItem } from '../../../sdk/components';
import {
  api,
  errorMessage,
  formatShortCents,
  toast,
  TOUCH_QUERY,
  tr,
  useMediaQuery,
} from '../../../sdk/ui';

import {
  activeFields,
  isKept,
  TITLE,
  type CustomField,
  type CustomModule,
} from '../shared/definition';
import { NONE, readWanted, type BoardColumn, type Entry, type Filter } from '../shared/entries';
import FieldValue from './FieldValue.vue';
import { API, colorOf, numberText, pageOf } from './modules';

const props = defineProps<{
  module: CustomModule;
  field: CustomField;
  /** Recherche, filtres et tri, comme dans l'adresse */
  params: string;
  /** Change quand il faut relire */
  version: number;
}>();
const emit = defineEmits<{ changed: []; more: [filters: Filter[]] }>();
const touch = useMediaQuery(TOUCH_QUERY);

const columns = ref<BoardColumn[] | null>(null);
const error = ref('');
let turn = 0;
async function load(): Promise<void> {
  const mine = ++turn;
  try {
    const next = await api.get<BoardColumn[]>(
      `${API}/${props.module.id}/board/${props.field.id}?${props.params}`,
    );
    if (mine !== turn) return;
    columns.value = next;
    error.value = '';
  } catch (e) {
    if (mine === turn) error.value = errorMessage(e);
  }
}
watch(() => [props.field.id, props.params, props.version], load, { immediate: true });

const choiceOf = (id: string) => props.field.choices?.find((choice) => choice.id === id);
const nameOf = (id: string) => choiceOf(id)?.label ?? tr('Non rempli');
const dotOf = (id: string) => {
  const choice = choiceOf(id);
  return choice ? colorOf(choice) : 'var(--line-strong)';
};
const facts = computed(() =>
  activeFields(props.module).filter(
    ({ id, listed }) => listed && id !== TITLE && id !== props.field.id,
  ),
);
const shownFacts = (entry: Entry) =>
  facts.value.filter(({ id }) => entry.values[id] !== undefined).slice(0, 3);

/* ---- Changer de colonne ---- */
const box = ref<HTMLElement | null>(null);
async function move(entry: Entry, to: string, undone = false): Promise<void> {
  const from = columns.value?.find(({ entries }) => entries.some(({ id }) => id === entry.id))?.id;
  if (!columns.value || !from || from === to) return;
  const amount = activeFields(props.module).find(({ type }) => type === 'amount')?.id;
  const cents = amount ? Number(entry.values[amount] ?? 0) : 0;
  // La carte bouge tout de suite ; un refus relit tout
  columns.value = columns.value.map((column) => {
    const by = column.id === to ? 1 : column.id === from ? -1 : 0;
    if (!by) return column;
    return {
      ...column,
      count: column.count + by,
      total: column.total === null ? null : column.total + by * cents,
      entries:
        by > 0 ? [entry, ...column.entries] : column.entries.filter(({ id }) => id !== entry.id),
    };
  });
  await nextTick();
  box.value
    ?.querySelector<HTMLElement>(`[data-entry="${entry.id}"] a`)
    ?.focus({ preventScroll: true });
  try {
    await api.patch(`${API}/${props.module.id}/entries/${entry.id}`, {
      values: { [props.field.id]: to === NONE ? null : to },
    });
    if (!undone)
      toast(tr('Passé à « {name} »', { name: nameOf(to) }), 'ok', undefined, {
        label: tr('Annuler'),
        run: () => void move(entry, from, true),
      });
    emit('changed');
  } catch (e) {
    toast(errorMessage(e), 'danger');
    void load();
  }
}
const menuOf = (column: BoardColumn): MenuItem[] =>
  [
    ...(props.field.choices ?? []).filter(isKept),
    ...(props.field.required ? [] : [{ id: NONE }]),
  ].map(({ id }, index) => ({
    key: id,
    label: nameOf(id),
    dot: dotOf(id),
    on: id === column.id,
    group: index ? undefined : tr('Déplacer vers'),
  }));

/* ---- Faire glisser ---- */
const held = ref<Entry | null>(null);
const aimed = ref('');
const under = ({ target }: Event, selector: string) =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null;
let frame = 0;
function onDragStart(event: DragEvent): void {
  const id = Number(under(event, '[data-entry]')?.dataset.entry);
  const entry = columns.value?.flatMap(({ entries }) => entries).find((one) => one.id === id);
  if (!entry || !event.dataTransfer) return;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', String(entry.values[TITLE]));
  // À l'image suivante : la carte pâlit, celle qui suit la souris est déjà prise, nette
  frame = requestAnimationFrame(() => (held.value = entry));
}
function onDragOver(event: DragEvent): void {
  if (!held.value) return;
  const id = under(event, '[data-column]')?.dataset.column ?? '';
  const here = columns.value?.find((column) => column.id === id);
  const takes =
    here &&
    !here.entries.some((entry) => entry.id === held.value!.id) &&
    (id === NONE ? !props.field.required : isKept(choiceOf(id)!));
  aimed.value = takes ? id : '';
  if (!takes) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'move';
}
function letGo(): void {
  cancelAnimationFrame(frame);
  held.value = null;
  aimed.value = '';
}
function onDrop(): void {
  const entry = held.value;
  const to = aimed.value;
  letGo();
  if (entry && to) void move(entry, to);
}

const only = (id: string): Filter[] => [
  ...readWanted(Object.fromEntries(new URLSearchParams(props.params)), props.module).filters.filter(
    (filter) => filter.field.id !== props.field.id,
  ),
  { field: props.field, kind: 'among', values: [id] },
];
</script>

<template>
  <p v-if="error" class="notice danger" role="alert">
    <span class="grow">{{ error }}</span>
    <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
  </p>
  <div
    v-else
    ref="box"
    class="board"
    :aria-busy="!columns"
    @dragstart="onDragStart"
    @dragover="onDragOver"
    @dragend="letGo"
    @drop.prevent="onDrop"
  >
    <section
      v-for="column in columns ?? []"
      :key="column.id"
      class="column"
      :class="{ aimed: aimed === column.id }"
      :data-column="column.id"
      :aria-label="nameOf(column.id)"
    >
      <h2>
        <span class="status-dot" :style="{ background: dotOf(column.id) }"></span>
        <span class="ellipsis">{{ nameOf(column.id) }}</span>
        <span class="count num">{{ numberText(column.count) }}</span>
        <span v-if="column.total" class="total num">{{
          formatShortCents(Math.round(column.total / 100) * 100)
        }}</span>
      </h2>
      <ul class="list-plain">
        <li
          v-for="entry in column.entries"
          :key="entry.id"
          class="on-soft"
          :class="{ held: held?.id === entry.id }"
          :data-entry="entry.id"
          :draggable="!touch"
        >
          <div class="text">
            <RouterLink :to="`${pageOf(module.id)}/${entry.id}`" class="name" draggable="false">{{
              entry.values[TITLE]
            }}</RouterLink>
            <p v-for="fact in shownFacts(entry)" :key="fact.id" class="fact small">
              <template v-if="fact.type === 'boolean'">{{ fact.label }} : </template>
              <FieldValue :field="fact" :value="entry.values[fact.id]" short />
            </p>
          </div>
          <UiMenu
            :items="menuOf(column)"
            icon="more"
            align="end"
            class="menu"
            button-class="btn ghost icon sm"
            :aria-label="tr('Déplacer {name}', { name: entry.values[TITLE] })"
            @select="move(entry, $event)"
          />
        </li>
        <li v-if="!column.count" class="nobody small">{{ tr('Rien ici.') }}</li>
      </ul>
      <button
        v-if="column.count > column.entries.length"
        type="button"
        class="btn sm more"
        @click="emit('more', only(column.id))"
      >
        <Icon name="list" :size="16" />{{
          tr('Tout voir ({count})', { count: numberText(column.count) })
        }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.board {
  display: flex;
  gap: var(--s2);
  min-height: 240px;
  margin: 0 -8px;
  padding-bottom: var(--s3);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-color: var(--line-strong) transparent;
  scrollbar-width: thin;
}

.column {
  flex: 1 0 224px;
  min-width: 0;
  max-width: 380px;
  padding: 0 8px 10px;
  border-radius: var(--r-lg);
}

.aimed {
  outline: 2px solid var(--text);
  outline-offset: -2px;
  background: var(--hover);
}

h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 4px;
  font-size: var(--fs-14);
  font-weight: 600;
  letter-spacing: 0;
}

.count,
.total {
  color: var(--muted);
  font-weight: 400;
}

.total {
  margin-left: auto;
  white-space: nowrap;
}

ul {
  display: grid;
  gap: 8px;
}

li:not(.nobody) {
  position: relative;
  display: flex;
  gap: 4px;
  padding: 12px 6px 12px 14px;
  border-radius: 16px;
  background: var(--sunken);
  line-height: 1.4;
  user-select: none;
}

@media (hover: hover) {
  li:not(.nobody):hover {
    background: var(--raised);
  }
}

li[draggable='true'] {
  cursor: grab;
}

.held {
  opacity: 0.4;
}

.text {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 2px;
  min-width: 0;
}

.name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Toute la carte ouvre l'entrée ; son menu reste au-dessus */
.name::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 16px;
}

.menu {
  z-index: 1;
  margin-top: -5px;
}

.fact {
  overflow: hidden;
  color: var(--text-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nobody {
  padding: 4px;
  color: var(--muted);
}

.more {
  margin-top: 8px;
}

@media (max-width: 860px) {
  .board {
    margin: 0 -16px;
    padding: 0 16px 8px;
    scroll-padding: 0 16px;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  .column {
    flex: 0 0 calc(100vw - 72px);
    max-width: none;
    padding-inline: 0;
    scroll-snap-align: start;
  }
}
</style>
