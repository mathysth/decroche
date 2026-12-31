<script setup lang="ts">
/** La vignette d'un fichier. Décorative : le nom à côté dit déjà ce que c'est. */
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';

import Icon from '../Icon.vue';
import { iconByName } from './preview';
import { COLUMNS, hasThumb, thumbOf, type Thumb } from './thumb';

const props = defineProps<{ file: { name: string; size: number }; url: string }>();

const box = ref<HTMLElement | null>(null);
const thumb = shallowRef<Thumb | null>(null);
let observer: IntersectionObserver | null = null;

onMounted(() => {
  if (!hasThumb(props.file)) return;
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      observer?.disconnect();
      void thumbOf(props.file.name, props.url).then((found) => (thumb.value = found));
    },
    { rootMargin: '200px' },
  );
  observer.observe(box.value!);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <span ref="box" class="thumb" aria-hidden="true">
    <img v-if="thumb?.kind === 'image'" :src="thumb.url" alt="" draggable="false" />
    <table v-else-if="thumb?.kind === 'sheet'">
      <tbody>
        <tr v-for="(cells, row) in thumb.rows" :key="row">
          <td
            v-for="(cell, column) in cells"
            :key="column"
            :colspan="column === cells.length - 1 ? COLUMNS - column : undefined"
            :class="{ bold: cell.bold }"
          >
            {{ cell.text }}
          </td>
        </tr>
      </tbody>
    </table>
    <span v-else-if="thumb" class="text">{{ thumb.text }}</span>
    <Icon v-else :name="iconByName(file.name)" :size="40" />
  </span>
</template>

<style scoped>
.thumb {
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--surface);
  color: var(--line-strong);
}

img {
  align-self: start;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top;
}

table {
  align-self: start;
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

td {
  height: 20px;
  padding: 0 6px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  color: var(--text-2);
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bold {
  color: var(--text);
  font-weight: 600;
}

.text {
  place-self: start;
  padding: 12px;
  color: var(--text-2);
  font-size: 9px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
