<script setup lang="ts">
/**
 * Le tableau des clients : comparer, trier, et remplir à la suite les champs de n'importe quel produit. Ceux du
 * produit qu'on cherche se montrent tout seuls ; « Colonnes » donne les autres.
 */
import { computed, ref } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import Icon from '../components/Icon.vue';
import UiCheckbox from '../components/ui/UiCheckbox.vue';
import { leads, leadsLoaded } from '../leads';
import { useBack } from './board/back';
import { keptInView } from './board/in-view';
import { useMore } from './board/more';
import NoClients from './board/NoClients.vue';
import { everyone, listed, searching, sort, sortBy, sorted, tab } from './list';
import { clearSelection, selectAll, selected, selecting, toggleSelected } from './selection';
import { fieldValue, type Column, type Filling } from './table/columns';
import ColumnsMenu from './table/ColumnsMenu.vue';
import { useEdges } from './table/edges';
import FieldHead from './table/FieldHead.vue';
import { cellOf, editing } from './table/fill';
import { columns } from './table/shown';
import TableRow from './table/TableRow.vue';

const emit = defineEmits<{ open: [id: number]; call: [lead: LeadSummary] }>();

/** Dans l'ordre de l'en-tête choisi, sinon le plus pressé d'abord : les onglets ont le leur, refait ici */
const rows = computed(() => {
  if ((searching.value || tab.value === 'all') && !keptInView.value.length) return everyone.value;
  const ids = new Set([...listed.value, ...keptInView.value].map((lead) => lead.id));
  // Repris dans l'ordre de départ : à égalité, celui qu'on vient de remplir garde sa place
  const list = leads.value.filter((lead) => ids.has(lead.id));
  return sorted(list, sort.value);
});
const box = ref<HTMLElement | null>(null);
const { limit, end } = useMore(box, () => rows.value.length, 60);
const { left, right, measure } = useEdges(box);
useBack(box);

/** La dernière colonne : « Colonnes » en haut, les combinés dessous */
const END = 120;
const width = computed(() => columns.value.reduce((sum, column) => sum + column.width, END));

/* ---- Trier ---- */
const order = computed(() => sort.value ?? { key: 'next', dir: 1 });
const isSorted = (column: Column) => !!column.sort && column.sort === order.value.key;
const directionOf = (column: Column) => {
  if (!isSorted(column)) return undefined;
  return order.value.dir === 1 ? 'ascending' : 'descending';
};

/* ---- Cocher ---- */
const all = computed(
  () => rows.value.length > 0 && rows.value.every((lead) => selected.value.has(lead.id)),
);
/** Maj : tout ce qu'il y a entre la dernière coche et celle-ci, dans l'ordre du tableau */
let last = 0;
function pick(id: number, range: boolean): void {
  const ids = rows.value.map((lead) => lead.id);
  const [from, to] = [ids.indexOf(last), ids.indexOf(id)].sort((a, b) => a - b) as [number, number];
  if (range && from >= 0 && selected.value.has(last))
    selected.value = new Set([...selected.value, ...ids.slice(from, to + 1)]);
  else toggleSelected(id);
  last = id;
}

/* ---- Remplir à la suite ---- */
/** Le même champ, pour le client suivant à qui on vend ce produit */
function writeNext(from: LeadSummary, filling: Filling, by: 1 | -1): void {
  let at = rows.value.findIndex((lead) => lead.id === from.id) + by;
  while (rows.value[at] && fieldValue(rows.value[at]!, filling) === null) at += by;
  const next = rows.value[at];
  if (!next) return;
  limit.value = Math.max(limit.value, at + 1);
  editing.value = cellOf(next, filling);
}
</script>

<template>
  <div
    v-if="!leadsLoaded || rows.length"
    ref="box"
    class="tbl-wrap table"
    :class="{ selecting, 'cut-left': left, 'cut-right': right }"
    @scroll.passive="measure"
  >
    <table
      class="tbl sticky-first"
      :style="{ minWidth: `${width}px` }"
      :aria-label="tr('Clients')"
      :aria-busy="!leadsLoaded"
    >
      <thead>
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            :class="{ right: column.key === 'score' }"
            :style="{ width: `${column.width}px` }"
            :aria-sort="directionOf(column)"
          >
            <span v-if="column.key === 'name'" class="all">
              <UiCheckbox
                :model-value="all"
                :indeterminate="selecting && !all"
                :aria-label="tr('Tout cocher')"
                @update:model-value="$event ? selectAll(rows) : clearSelection()"
              />
            </span>
            <FieldHead v-if="column.filling" :column="column" :filling="column.filling" />
            <button
              v-else-if="column.sort"
              type="button"
              class="th-sort"
              :class="{ active: isSorted(column) }"
              @click="sortBy(column.sort)"
            >
              {{ column.label
              }}<Icon
                v-if="isSorted(column)"
                :name="order.dir === 1 ? 'arrowUp' : 'arrowDown'"
                :size="13"
              />
            </button>
            <template v-else>{{ column.label }}</template>
          </th>
          <th class="end" :style="{ width: `${END}px` }"><ColumnsMenu /></th>
        </tr>
      </thead>
      <tbody v-if="leadsLoaded">
        <TableRow
          v-for="lead in rows.slice(0, limit)"
          :key="lead.id"
          :lead="lead"
          :columns="columns"
          @open="emit('open', lead.id)"
          @call="emit('call', lead)"
          @pick="pick(lead.id, $event)"
          @next="(filling, by) => writeNext(lead, filling, by)"
        />
      </tbody>
      <tbody v-else>
        <tr v-for="n in 10" :key="n">
          <td v-for="column in columns" :key="column.key">
            <span class="skeleton" :style="{ width: `${40 + ((n * 17) % 45)}%` }"></span>
          </td>
          <td></td>
        </tr>
      </tbody>
    </table>
    <div ref="end"></div>
  </div>
  <NoClients v-else />
</template>

<style scoped>
.table {
  flex: 1;
  min-width: 0;
  min-height: 0;
  /* Au clavier, une cellule ne se cache pas sous l'en-tête, le nom ou le combiné */
  scroll-padding: 48px 132px 24px 308px;
}

/* Sous la barre des clients choisis */
.selecting {
  padding-bottom: 90px;
}

/* Les colonnes ne bougent pas quand on cherche ou que la suite arrive */
.tbl {
  table-layout: fixed;
}

:is(th, td):first-child {
  padding-left: 28px;
}

/* « Nom » s'aligne sur les noms, après la case et la photo */
.all {
  display: inline-block;
  width: 76px;
}

.end {
  z-index: 3;
  right: 0;
  padding-right: 28px;
  text-align: right;
}

/* Un long nom de champ se coupe, il ne passe pas sur la colonne d'à côté */
th :deep(.ui-menu-trigger) {
  max-width: 100%;
}

.cut-left :deep(:is(th, td):first-child) {
  box-shadow: 1px 0 var(--line);
}

.cut-right :deep(:is(th, td):last-child) {
  box-shadow: -1px 0 var(--line);
}

.skeleton {
  background: var(--sunken);
}

@media (max-width: 860px) {
  .table {
    scroll-padding-inline: 16px;
  }

  .tbl :deep(:is(th, td):first-child) {
    left: auto;
  }

  .tbl :deep(.end) {
    right: auto;
  }

  .cut-left :deep(:is(th, td):first-child),
  .cut-right :deep(:is(th, td):last-child) {
    box-shadow: none;
  }
}
</style>
