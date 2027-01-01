<script setup lang="ts">
/**
 * The thumbnail of a `core.files` file, made by the application. Decorative: the name next to it already says what it
 * is.
 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import Icon from '../components/Icon.vue';
import {
  hasThumb,
  iconByName,
  THUMB_COLUMNS as COLUMNS,
  type Thumb,
} from '../components/files/preview';
import { kitHost } from './host';

const props = defineProps<{ file: { id: number; name: string; size: number } }>();

const box = ref<HTMLElement | null>(null);
const thumb = shallowRef<Thumb | null>(null);
const image = ref('');
watch(thumb, (found) => {
  if (found?.kind === 'image') image.value = URL.createObjectURL(found.image);
});
let observer: IntersectionObserver | null = null;

onMounted(() => {
  if (!hasThumb(props.file)) return;
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      observer?.disconnect();
      const { id, name, size } = props.file;
      // Without a thumbnail, the icon is enough
      kitHost()
        .call('ui.fileThumb', { id, name, size })
        .then((found) => (thumb.value = found as Thumb | null))
        .catch(() => undefined);
    },
    { rootMargin: '200px' },
  );
  observer.observe(box.value!);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  if (image.value) URL.revokeObjectURL(image.value);
});
</script>

<template>
  <span ref="box" class="thumb" aria-hidden="true">
    <img v-if="image" :src="image" alt="" draggable="false" />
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
    <span v-else-if="thumb?.kind === 'text'" class="text">{{ thumb.text }}</span>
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
