<script setup lang="ts">
/** A table that is sorted, searched and paginated. The data stays in the page: everything responds right away. */
import { computed, ref, watch } from 'vue';

import { plural, tr } from './words';
import Icon from '../components/Icon.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import { fold } from '../components/ui/popover';
import { compareValues, isNumeric, valueText, type Row, type ValueFormat } from './values';

interface Column {
  key: string;
  label: string;
  format?: ValueFormat;
  align?: 'left' | 'right';
  width?: number;
  /** False: this column can't be sorted */
  sort?: boolean;
}
const props = withDefaults(
  defineProps<{
    rows: readonly Row[] | null;
    columns: readonly Column[];
    searchable?: boolean;
    sort?: { key: string; desc?: boolean };
    empty?: string;
    pageSize?: number;
    selected?: readonly (number | string)[];
    onOpen?: (row: Row) => void;
  }>(),
  { pageSize: 50, rows: () => [] },
);
const emit = defineEmits<{ 'update:selected': [ids: (number | string)[]] }>();

const typed = ref('');
const order = ref(props.sort ? { key: props.sort.key, desc: !!props.sort.desc } : null);
const page = ref(0);

const all = computed(() => props.rows ?? []);
const idOf = (row: Row, index: number) => (row.id as number | string | undefined) ?? index;
const textOf = (row: Row, { key, format }: Column) => valueText(row[key], format, row);
const right = ({ align, format }: Column) => (align ? align === 'right' : isNumeric(format));

const found = computed(() => {
  const words = fold(typed.value).split(/\s+/).filter(Boolean);
  if (!words.length) return all.value;
  return all.value.filter((row) => {
    const text = fold(props.columns.map((column) => textOf(row, column)).join(' '));
    return words.every((word) => text.includes(word));
  });
});
const sorted = computed(() => {
  if (!order.value) return found.value;
  const { key, desc } = order.value;
  return [...found.value].sort((a, b) => compareValues(a[key], b[key], desc));
});
const pages = computed(() => Math.max(1, Math.ceil(sorted.value.length / props.pageSize)));
const current = computed(() => Math.min(page.value, pages.value - 1));
const shown = computed(() =>
  sorted.value.slice(current.value * props.pageSize, (current.value + 1) * props.pageSize),
);
watch([typed, order], () => (page.value = 0));

/** A number reads from largest first, a name from A to Z; a second click reverses */
function sortBy(column: Column): void {
  const same = order.value?.key === column.key;
  order.value = { key: column.key, desc: same ? !order.value!.desc : isNumeric(column.format) };
}
const ariaSort = (key: string) =>
  order.value?.key !== key ? undefined : order.value.desc ? 'descending' : 'ascending';

/* ---- Check -------------------------------------------------------------------------------------------------------- */
const chosen = computed(() => new Set(props.selected));
const everyone = computed(() => sorted.value.map((row, index) => idOf(row, index)));
const allChosen = computed(
  () => everyone.value.length > 0 && everyone.value.every((id) => chosen.value.has(id)),
);
function choose(id: number | string, on: boolean): void {
  emit(
    'update:selected',
    on ? [...chosen.value, id] : [...chosen.value].filter((other) => other !== id),
  );
}
const chooseAll = (on: boolean) => emit('update:selected', on ? [...everyone.value] : []);

/** A click on a button or link in the row doesn't open the row */
function open(event: Event, row: Row): void {
  if (!props.onOpen || (event.target as Element).closest('a, button, input, label, select')) return;
  if (window.getSelection()?.toString()) return;
  props.onOpen(row);
}
</script>

<template>
  <div class="kit-table">
    <div v-if="searchable && all.length" class="tools">
      <label class="find">
        <Icon name="search" :size="17" />
        <input
          v-model="typed"
          type="search"
          :placeholder="tr('Chercher')"
          :aria-label="tr('Chercher')"
        />
      </label>
      <span class="muted small" role="status">{{ plural(sorted.length, 'ligne') }}</span>
    </div>
    <div v-if="shown.length" class="tbl-wrap">
      <table class="tbl stack-sm">
        <thead>
          <tr>
            <th v-if="selected" class="check">
              <UiCheckbox
                :model-value="allChosen"
                :indeterminate="!allChosen && chosen.size > 0"
                :aria-label="tr('Tout cocher')"
                @update:model-value="chooseAll"
              />
            </th>
            <th
              v-for="column in columns"
              :key="column.key"
              :class="{ right: right(column) }"
              :style="column.width ? { width: `${column.width}px` } : undefined"
              :aria-sort="ariaSort(column.key)"
            >
              <template v-if="column.sort === false">{{ column.label }}</template>
              <button
                v-else
                type="button"
                class="th-sort"
                :class="{ active: order?.key === column.key }"
                @click="sortBy(column)"
              >
                {{ column.label
                }}<Icon
                  v-if="order?.key === column.key"
                  :name="order.desc ? 'arrowDown' : 'arrowUp'"
                  :size="14"
                />
              </button>
            </th>
            <th v-if="$slots.actions" class="actions-cell">
              <span class="sr-only">{{ tr('Actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, index) in shown"
            :key="idOf(row, index)"
            :class="{ clickable: onOpen, selected: chosen.has(idOf(row, index)) }"
            @click="open($event, row)"
          >
            <td v-if="selected" class="check">
              <UiCheckbox
                :model-value="chosen.has(idOf(row, index))"
                :aria-label="textOf(row, columns[0]!)"
                @update:model-value="choose(idOf(row, index), $event)"
              />
            </td>
            <td
              v-for="(column, at) in columns"
              :key="column.key"
              :class="{ right: right(column), 'cell-main': at === 0 }"
              :data-label="at === 0 ? undefined : column.label"
            >
              <slot :name="column.key" :row="row" :value="row[column.key]">
                <button v-if="at === 0 && onOpen" type="button" class="name" @click="onOpen(row)">
                  {{ textOf(row, column) || tr('Sans nom') }}
                </button>
                <template v-else>{{ textOf(row, column) }}</template>
              </slot>
            </td>
            <td v-if="$slots.actions" class="actions-cell">
              <slot name="actions" :row="row" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="muted none">
      {{ typed ? tr('Rien avec ces mots.') : (empty ?? tr('Rien à montrer pour l’instant.')) }}
    </p>
    <nav v-if="pages > 1" class="pager" :aria-label="tr('Pages du tableau')">
      <button type="button" class="btn sm" :disabled="current === 0" @click="page = current - 1">
        {{ tr('Précédent') }}
      </button>
      <span class="muted small num">{{
        tr('{page} sur {pages}', { page: current + 1, pages })
      }}</span>
      <button
        type="button"
        class="btn sm"
        :disabled="current >= pages - 1"
        @click="page = current + 1"
      >
        {{ tr('Suivant') }}
      </button>
    </nav>
  </div>
</template>

<style scoped>
.kit-table {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s3);
}

.tools {
  display: flex;
  align-items: center;
  gap: var(--s4);
}

.tools [role='status'] {
  white-space: nowrap;
}

.find {
  position: relative;
  flex: 0 1 320px;
}

.find svg {
  position: absolute;
  top: 50%;
  left: 13px;
  color: var(--muted);
  transform: translateY(-50%);
}

.find input {
  width: 100%;
  padding-left: 38px;
}

.name {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 550;
  text-align: left;
  cursor: pointer;
}

.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

th.right .th-sort {
  flex-direction: row-reverse;
}

.actions-cell {
  width: 1%;
  text-align: right;
  white-space: nowrap;
}

.none {
  padding: var(--s6) 0;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s4);
}
</style>
