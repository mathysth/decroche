<script setup lang="ts">
/**
 * Shares of a whole, the largest first. Each share is named and quantified next to it: color says nothing on its own.
 */
import { computed, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import { percent } from '../functions';
import { valueText, type Row } from '../values';
import { slicePath } from './scale';
import { colorOf, COLORS, valueOf } from './series';

const props = defineProps<{
  rows: readonly Row[];
  x: string;
  value: string;
  donut: boolean;
  height: number;
  text: (value: number | null) => string;
}>();

const parts = computed(() => {
  const all = props.rows
    .map((row, index) => ({
      key: String(index),
      label: valueText(row[props.x], 'text'),
      value: Math.max(0, valueOf(row, props.value) ?? 0),
    }))
    .filter(({ value }) => value > 0);
  const kept = all.length > COLORS ? all.slice(0, COLORS) : all;
  const rest = all.slice(kept.length).reduce((sum, { value }) => sum + value, 0);
  const list = rest ? [...kept, { key: 'rest', label: tr('Others'), value: rest }] : kept;
  const total = list.reduce((sum, { value }) => sum + value, 0);
  let from = 0;
  return list.map((part, index) => {
    const share = part.value / total;
    const slice = {
      ...part,
      share,
      color: colorOf(index),
      d: slicePath(100, props.donut ? 64 : 0, from, from + share),
    };
    from += share;
    return slice;
  });
});
const total = computed(() => parts.value.reduce((sum, { value }) => sum + value, 0));
const shown = ref<string | null>(null);
const focused = computed(() => parts.value.find(({ key }) => key === shown.value));
</script>

<template>
  <div class="pie">
    <svg
      viewBox="-102 -102 204 204"
      :style="{ height: `${Math.min(height, 260)}px` }"
      aria-hidden="true"
      @pointerleave="shown = null"
    >
      <path
        v-for="part in parts"
        :key="part.key"
        :d="part.d"
        :style="{ fill: part.color }"
        :class="{ faded: shown !== null && shown !== part.key }"
        @pointerenter="shown = part.key"
      />
      <g v-if="donut">
        <text y="2">{{ text(focused?.value ?? total) }}</text>
        <text y="20" class="under">
          {{ focused ? percent(focused.share * 100) : tr('in total') }}
        </text>
      </g>
    </svg>
    <ul>
      <li
        v-for="part in parts"
        :key="part.key"
        :class="{ on: shown === part.key }"
        @pointerenter="shown = part.key"
        @pointerleave="shown = null"
      >
        <i :style="{ background: part.color }"></i>
        <span class="grow">{{ part.label }}</span>
        <b class="num">{{ text(part.value) }}</b>
        <span class="muted num share">{{ percent(part.share * 100) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pie {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--s4) var(--s6);
}

svg {
  flex: 0 1 auto;
  max-width: 100%;
}

path {
  stroke: var(--surface);
  stroke-width: 2;
  transition: opacity var(--t-fast) var(--ease);
}

path.faded {
  opacity: 0.35;
}

text {
  fill: var(--text);
  font-size: 24px;
  font-weight: 650;
  text-anchor: middle;
}

text.under {
  fill: var(--muted);
  font-size: 13px;
  font-weight: 400;
}

ul {
  flex: 1 1 190px;
  margin: 0;
  padding: 0;
  font-size: var(--fs-14);
  list-style: none;
}

li {
  display: flex;
  align-items: baseline;
  gap: var(--s2);
  padding: 5px 8px;
  border-radius: var(--r-sm);
}

li.on {
  background: var(--hover);
}

i {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.share {
  width: 5ch;
  text-align: right;
}
</style>
