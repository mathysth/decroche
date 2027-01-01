<script setup lang="ts">
/** Columns of cards. With a mouse they can be dragged; with touch and keyboard, their menu moves them. */
import { computed, ref } from 'vue';

import UiMenu from '../components/ui/UiMenu.vue';
import { tr } from '../../shared/i18n';
import type { Row } from './values';

const props = withDefaults(
  defineProps<{
    items: readonly Row[] | null;
    columns: readonly { key: string; label: string }[];
    /** Key of the object that says its column */
    by?: string;
  }>(),
  { by: 'step', items: () => [] },
);
const emit = defineEmits<{ move: [item: Row, column: string] }>();

const lanes = computed(() =>
  props.columns.map((column) => ({
    ...column,
    items: (props.items ?? []).filter((item) => item[props.by] === column.key),
  })),
);
const held = ref<Row | null>(null);
const over = ref<string | null>(null);

function take(event: DragEvent, item: Row): void {
  held.value = item;
  event.dataTransfer!.effectAllowed = 'move';
  event.dataTransfer!.setData('text/plain', '');
}
function drop(column: string): void {
  const item = held.value;
  held.value = null;
  over.value = null;
  if (item && item[props.by] !== column) emit('move', item, column);
}
const elsewhere = (item: Row) =>
  props.columns
    .filter(({ key }) => key !== item[props.by])
    .map(({ key, label }) => ({ key, label }));
</script>

<template>
  <div class="kit-board">
    <section
      v-for="lane in lanes"
      :key="lane.key"
      class="lane"
      :class="{ over: over === lane.key }"
      @dragover.prevent="over = lane.key"
      @dragleave.self="over = null"
      @drop.prevent="drop(lane.key)"
    >
      <h2>
        {{ lane.label }} <span class="muted num">{{ lane.items.length }}</span>
      </h2>
      <article
        v-for="(item, index) in lane.items"
        :key="(item.id as number) ?? index"
        draggable="true"
        :class="{ held: held === item }"
        @dragstart="take($event, item)"
        @dragend="held = over = null"
      >
        <div class="content"><slot :item="item" /></div>
        <UiMenu
          :items="elsewhere(item)"
          :heading="tr('Déplacer vers')"
          icon="more"
          align="end"
          button-class="btn ghost icon sm"
          :aria-label="tr('Déplacer')"
          @select="emit('move', item, $event)"
        />
      </article>
    </section>
  </div>
</template>

<style scoped>
.kit-board {
  display: grid;
  grid-auto-columns: minmax(240px, 1fr);
  grid-auto-flow: column;
  align-items: start;
  gap: var(--s4);
  overflow-x: auto;
}

.lane {
  display: grid;
  gap: var(--s2);
  align-content: start;
  min-height: 160px;
  padding: var(--s3);
  border-radius: var(--r-lg);
  background: var(--sunken);
}

.lane.over {
  box-shadow: inset 0 0 0 2px var(--text);
}

h2 {
  padding: var(--s1) var(--s2) var(--s2);
  font-size: var(--fs-15);
  font-weight: 600;
}

article {
  display: flex;
  align-items: flex-start;
  gap: var(--s1);
  padding: var(--s3) var(--s2) var(--s3) var(--s3);
  border-radius: var(--r);
  background: var(--surface);
  cursor: grab;
}

article.held {
  opacity: 0.4;
}

.content {
  display: grid;
  flex: 1;
  gap: 2px;
  justify-items: start;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
