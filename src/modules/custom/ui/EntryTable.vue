<script setup lang="ts">
/** Le tableau : le nom, puis les champs « dans la liste ». Un titre trie, puis inverse. Toute la ligne ouvre l'entrée. */
import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { Icon } from '../../../sdk/components';
import { tr } from '../../../sdk/ui';

import { activeFields, TITLE, type CustomField, type CustomModule } from '../shared/definition';
import type { Entry } from '../shared/entries';
import FieldValue from './FieldValue.vue';
import { pageOf } from './modules';

const props = defineProps<{
  module: CustomModule;
  entries: readonly Entry[];
  sort: string;
  down: boolean;
}>();
const emit = defineEmits<{ sort: [sort: string, down: boolean] }>();
const router = useRouter();

const columns = computed(() => activeFields(props.module).filter(({ listed }) => listed));
const isRight = ({ type }: CustomField) => type === 'number' || type === 'amount';
const direction = (id: string) =>
  props.sort !== id ? 'none' : props.down ? 'descending' : 'ascending';
/** Nombres et dates : le plus grand d'abord. Un troisième appui rend l'ordre de départ. */
function sortBy({ id, type }: CustomField): void {
  const first = type === 'number' || type === 'amount' || type === 'date';
  if (props.sort !== id) emit('sort', id, first);
  else if (props.down === first) emit('sort', id, !first);
  else emit('sort', 'created', true);
}
const pathOf = (entry: Entry) => `${pageOf(props.module.id)}/${entry.id}`;
function open(event: MouseEvent, entry: Entry): void {
  // Un lien fait déjà son travail ; un texte qu'on sélectionne n'est pas un clic
  if ((event.target as Element).closest('a, button') || getSelection()?.toString()) return;
  if (event.metaKey || event.ctrlKey) window.open(pathOf(entry), '_blank', 'noopener');
  else void router.push(pathOf(entry));
}
</script>

<template>
  <div class="tbl-wrap">
    <table class="tbl stack-sm">
      <thead>
        <tr>
          <th
            v-for="field in columns"
            :key="field.id"
            :class="{ right: isRight(field) }"
            :aria-sort="direction(field.id)"
          >
            <button
              type="button"
              class="th-sort"
              :class="{ active: sort === field.id }"
              :title="tr('Trier par {name}', { name: field.label })"
              @click="sortBy(field)"
            >
              {{ field.label
              }}<Icon v-if="sort === field.id" :name="down ? 'arrowDown' : 'arrowUp'" :size="14" />
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in entries" :key="entry.id" class="clickable" @click="open($event, entry)">
          <td
            v-for="field in columns"
            :key="field.id"
            :class="{
              right: isRight(field),
              'cell-main': field.id === TITLE,
              'cell-hide-sm': entry.values[field.id] === undefined,
            }"
            :data-label="field.id === TITLE ? undefined : field.label"
          >
            <RouterLink v-if="field.id === TITLE" :to="pathOf(entry)" class="name">{{
              entry.values[TITLE]
            }}</RouterLink>
            <FieldValue v-else :field="field" :value="entry.values[field.id]" short />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.name {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 600;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

/* Assez pour lire, pas assez pour qu'un long texte pousse les autres dehors */
td > :deep(*) {
  max-width: 260px;
}

td > :deep(.ellipsis) {
  display: inline-block;
  vertical-align: middle;
}

td.cell-main {
  min-width: 180px;
}

@media (max-width: 860px) {
  td > :deep(*) {
    max-width: 100%;
  }
}
</style>
