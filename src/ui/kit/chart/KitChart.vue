<script setup lang="ts">
/**
 * Barres, lignes, aires, camembert, anneau. Un seul axe, une grille discrète, une légende dès deux séries, et les valeurs
 * au survol, aux flèches du clavier ou en tableau. Couleurs vérifiées, daltonisme compris (docs/design-notes.md).
 */
import { computed, ref, watch } from 'vue';

import { formatter } from '../../../shared/base';
import { currentLocale, tr } from '../../../shared/i18n';
import DataTable from '../DataTable.vue';
import { valueText, type Row, type ValueFormat } from '../values';
import PieChart from './PieChart.vue';
import { barPath, labelStep, linePaths, niceTicks } from './scale';
import { colorOf, COLORS, valueOf, type ChartType, type Series } from './series';

const props = withDefaults(
  defineProps<{
    type?: ChartType;
    rows: readonly Row[] | null;
    x: string;
    series: readonly Series[];
    format?: ValueFormat;
    height?: number;
    stacked?: boolean;
    horizontal?: boolean;
    target?: { value: number; label?: string };
    /** Sans bouton « tableau » : une diapo, une vignette */
    bare?: boolean;
  }>(),
  { type: 'bar', height: 280, rows: () => [], format: 'number' },
);

const rows = computed(() => props.rows ?? []);
const round = computed(() => props.type === 'pie' || props.type === 'donut');
/** Au-delà de sept, le reste s'additionne : une couleur de plus ne se distinguerait plus */
const REST = '__rest';
const series = computed<Required<Series>[]>(() => {
  const named = props.series.map(({ key, label }) => ({ key, label: label ?? key }));
  return named.length <= COLORS
    ? named
    : [...named.slice(0, COLORS), { key: REST, label: tr('Autres') }];
});
const read = (row: Row, key: string): number | null =>
  key === REST
    ? props.series.slice(COLORS).reduce((sum, other) => sum + (valueOf(row, other.key) ?? 0), 0)
    : valueOf(row, key);
const labels = computed(() => rows.value.map((row) => valueText(row[props.x], 'text')));
const text = (value: number | null) => (value === null ? '–' : valueText(value, props.format));

/* ---- Le cadre ----------------------------------------------------------------------------------------------------- */
const box = ref<HTMLElement | null>(null);
const width = ref(0);
// Le cadre arrive avec les données, et repart quand on regarde le tableau
watch(
  box,
  (frame, _, onCleanup) => {
    if (!frame) return;
    const watcher = new ResizeObserver(([entry]) => (width.value = entry!.contentRect.width));
    watcher.observe(frame);
    onCleanup(() => watcher.disconnect());
  },
  { flush: 'post' },
);

const flat = computed(() => props.type === 'bar' && !!props.horizontal);
const stacked = computed(
  () =>
    !!props.stacked && (props.type === 'bar' || props.type === 'area') && series.value.length > 1,
);
const extent = computed(() => {
  const values = rows.value.flatMap((row) => {
    const own = series.value.map(({ key }) => read(row, key) ?? 0);
    if (!stacked.value) return own;
    return [
      own.filter((value) => value > 0).reduce((sum, value) => sum + value, 0),
      own.filter((value) => value < 0).reduce((sum, value) => sum + value, 0),
    ];
  });
  if (props.target) values.push(props.target.value);
  return [Math.min(0, ...values), Math.max(0, ...values)] as const;
});
const whole = computed(() =>
  rows.value.every((row) => series.value.every(({ key }) => Number.isInteger(read(row, key) ?? 0))),
);
const ticks = computed(() => {
  const found = niceTicks(...extent.value);
  // Des appels ne se comptent pas par demi
  return props.format === 'number' && whole.value ? found.filter(Number.isInteger) : found;
});
const fmt = formatter(currentLocale());
function tickText(value: number): string {
  if (typeof props.format === 'function' || props.format === 'percent') return text(value);
  const shown = props.format === 'money' ? value / 100 : value;
  const large =
    Math.max(...ticks.value.map(Math.abs)) / (props.format === 'money' ? 100 : 1) >= 10_000;
  return fmt.number(shown, {
    ...(large && { notation: 'compact' as const }),
    maximumFractionDigits: large ? 1 : 2,
    ...(props.format === 'money' && {
      style: 'currency' as const,
      currency: 'EUR',
      minimumFractionDigits: 0,
    }),
  });
}
/** Assez juste pour réserver la place : Onest à 12,5 px */
const wide = (words: string) => words.length * 6.9;
const widest = computed(() => Math.max(0, ...labels.value.map(wide)));
const frame = computed(() => {
  const left = flat.value
    ? Math.min(widest.value, width.value * 0.36) + 12
    : Math.max(...ticks.value.map((tick) => wide(tickText(tick)))) + 10;
  const bottom = 26;
  const top = 10;
  return {
    left,
    top,
    right: flat.value ? 16 : 8,
    bottom,
    w: Math.max(0, width.value - left - (flat.value ? 16 : 8)),
    h: Math.max(0, props.height - top - bottom),
  };
});
const span = computed(() => ticks.value.at(-1)! - ticks.value[0]!);
/** Une valeur → sa place le long de l'axe des valeurs */
const place = (value: number): number => {
  const share = (value - ticks.value[0]!) / span.value;
  return flat.value
    ? frame.value.left + share * frame.value.w
    : frame.value.top + (1 - share) * frame.value.h;
};
const band = computed(
  () => (flat.value ? frame.value.h : frame.value.w) / Math.max(rows.value.length, 1),
);
const start = computed(() => (flat.value ? frame.value.top : frame.value.left));
const middle = (index: number) => start.value + (index + 0.5) * band.value;
const every = computed(() =>
  flat.value ? 1 : labelStep(rows.value.length, frame.value.w, Math.min(widest.value, 120)),
);
const cut = (label: string) => {
  const room = flat.value ? frame.value.left - 12 : Math.max(band.value * every.value - 8, 40);
  const most = Math.max(3, Math.floor(room / 6.9));
  return label.length > most ? `${label.slice(0, most - 1)}…` : label;
};

/* ---- Les marques --------------------------------------------------------------------------------------------------- */
const GAP = 2;
const bars = computed(() => {
  if (props.type !== 'bar') return [];
  const lanes = stacked.value ? 1 : series.value.length;
  const thick = Math.max(2, Math.min(24, (band.value * 0.72 - GAP * (lanes - 1)) / lanes));
  const group = thick * lanes + GAP * (lanes - 1);
  return rows.value.flatMap((row, index) => {
    let [up, down] = [0, 0];
    const last = { up: -1, down: -1 };
    if (stacked.value)
      series.value.forEach(({ key }, at) => {
        const value = read(row, key) ?? 0;
        if (value > 0) last.up = at;
        if (value < 0) last.down = at;
      });
    return series.value.flatMap(({ key }, at) => {
      const value = read(row, key);
      if (!value) return [];
      const from = stacked.value ? (value > 0 ? up : down) : 0;
      const to = from + value;
      if (value > 0) up = to;
      else down = to;
      const side = middle(index) - group / 2 + (stacked.value ? 0 : at * (thick + GAP));
      const [a, b] = [place(from), place(to)];
      const long = Math.max(Math.abs(b - a) - (from ? GAP : 0), 1);
      const tip = !stacked.value || at === (value > 0 ? last.up : last.down);
      const end = value > 0 ? (flat.value ? 'right' : 'top') : flat.value ? 'left' : 'bottom';
      const near = b < a ? b : b - long;
      const shape = flat.value
        ? { x: near, y: side, width: long, height: thick }
        : { x: side, y: near, width: thick, height: long };
      return [
        { id: `${index}:${key}`, index, color: colorOf(at), d: barPath(shape, tip ? end : null) },
      ];
    });
  });
});
const lines = computed(() => {
  if (props.type !== 'line' && props.type !== 'area') return [];
  const below = rows.value.map(() => 0);
  return series.value.map(({ key }, at) => {
    const points = rows.value.map((row, index) => {
      const value = read(row, key);
      if (value === null) return null;
      const base = stacked.value ? below[index]! : 0;
      if (stacked.value) below[index] = base + value;
      return { x: middle(index), y: place(base + value), base: place(base) };
    });
    const known = points.filter((point) => point !== null);
    const area =
      props.type === 'area' && known.length > 1
        ? `${linePaths(known).join('')}L${[...known]
            .reverse()
            .map(({ x, base }) => `${x},${base}`)
            .join('L')}Z`
        : '';
    return { key, color: colorOf(at), points, paths: linePaths(points), area };
  });
});

/* ---- Les valeurs d'une colonne -------------------------------------------------------------------------------------- */
const shown = ref<number | null>(null);
function point(event: PointerEvent): void {
  const rect = box.value!.getBoundingClientRect();
  const at = flat.value ? event.clientY - rect.top : event.clientX - rect.left;
  const index = Math.floor((at - start.value) / band.value);
  shown.value = index >= 0 && index < rows.value.length ? index : null;
}
const leave = ({ pointerType }: PointerEvent) => {
  if (pointerType === 'mouse') shown.value = null;
};
function onKey(event: KeyboardEvent): void {
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (!step || !rows.value.length) return;
  event.preventDefault();
  const from = shown.value ?? (step > 0 ? -1 : rows.value.length);
  shown.value = Math.min(Math.max(from + step, 0), rows.value.length - 1);
}
const tip = computed(() => {
  if (shown.value === null || !rows.value[shown.value]) return null;
  const row = rows.value[shown.value]!;
  const at = middle(shown.value);
  const before = at > start.value + (band.value * rows.value.length) / 2;
  return {
    title: labels.value[shown.value],
    lines: series.value.map(({ key, label }, index) => ({
      key,
      label,
      color: colorOf(index),
      value: text(read(row, key)),
    })),
    style: flat.value
      ? before
        ? { right: '12px', bottom: `${props.height - at + band.value / 2}px` }
        : { right: '12px', top: `${at + band.value / 2}px` }
      : before
        ? { right: `${width.value - at + band.value / 2}px`, top: '0' }
        : { left: `${at + band.value / 2}px`, top: '0' },
  };
});

/* ---- En tableau ----------------------------------------------------------------------------------------------------- */
const asTable = ref(false);
const columns = computed(() => [
  { key: props.x, label: '' },
  ...series.value.map(({ key, label }) => ({
    key,
    label,
    format: ((_, row) => text(read(row, key))) as ValueFormat,
    align: 'right' as const,
  })),
]);
</script>

<template>
  <figure class="kit-chart">
    <figcaption v-if="(series.length > 1 && !round) || (!bare && rows.length)" class="top">
      <ul v-if="series.length > 1 && !round" class="legend">
        <li v-for="({ key, label }, index) in series" :key="key">
          <i :style="{ background: colorOf(index) }" :class="{ line: lines.length }"></i>{{ label }}
        </li>
      </ul>
      <button v-if="!bare && rows.length" type="button" class="swap" @click="asTable = !asTable">
        {{ asTable ? tr('Voir le graphique') : tr('Voir les valeurs') }}
      </button>
    </figcaption>
    <p v-if="!rows.length" class="muted none" :style="{ minHeight: `${height}px` }">
      {{ tr('Rien à montrer pour l’instant.') }}
    </p>
    <DataTable v-else-if="asTable" :rows="rows" :columns="columns" />
    <PieChart
      v-else-if="round"
      :rows="rows"
      :x="x"
      :value="series[0]!.key"
      :donut="type === 'donut'"
      :height="height"
      :text="text"
    />
    <div
      v-else
      ref="box"
      class="plot"
      role="img"
      tabindex="0"
      :aria-label="
        tr('Graphique : {series}. Les flèches donnent les valeurs.', {
          series: series.map(({ label }) => label).join(', '),
        })
      "
      :style="{ height: `${height}px` }"
      @pointermove="point"
      @pointerdown="point"
      @pointerleave="leave"
      @keydown="onKey"
      @blur="shown = null"
    >
      <svg v-if="width" :width="width" :height="height" aria-hidden="true">
        <g v-for="tick in ticks" :key="tick">
          <line
            :class="tick === 0 ? 'zero' : 'grid'"
            :x1="flat ? place(tick) : frame.left"
            :x2="flat ? place(tick) : frame.left + frame.w"
            :y1="flat ? frame.top : place(tick)"
            :y2="flat ? frame.top + frame.h : place(tick)"
          />
          <text
            :x="flat ? place(tick) : frame.left - 10"
            :y="flat ? height - 6 : place(tick) + 4"
            :text-anchor="flat ? 'middle' : 'end'"
          >
            {{ tickText(tick) }}
          </text>
        </g>
        <rect
          v-if="shown !== null && !lines.length"
          class="hover"
          :x="flat ? frame.left : middle(shown) - band / 2"
          :y="flat ? middle(shown) - band / 2 : frame.top"
          :width="flat ? frame.w : band"
          :height="flat ? band : frame.h"
        />
        <line
          v-if="shown !== null && lines.length"
          class="cross"
          :x1="middle(shown)"
          :x2="middle(shown)"
          :y1="frame.top"
          :y2="frame.top + frame.h"
        />
        <path v-for="bar in bars" :key="bar.id" :d="bar.d" :style="{ fill: bar.color }" />
        <g v-for="line in lines" :key="line.key">
          <path v-if="line.area" :d="line.area" class="area" :style="{ fill: line.color }" />
          <path
            v-for="path in line.paths"
            :key="path"
            :d="path"
            class="stroke"
            :style="{ stroke: line.color }"
          />
          <template v-for="(dot, index) in line.points" :key="index">
            <circle
              v-if="dot && (index === shown || rows.length === 1)"
              :cx="dot.x"
              :cy="dot.y"
              r="5"
              :style="{ fill: line.color }"
            />
          </template>
        </g>
        <g v-if="target" class="target">
          <line
            :x1="flat ? place(target.value) : frame.left"
            :x2="flat ? place(target.value) : frame.left + frame.w"
            :y1="flat ? frame.top : place(target.value)"
            :y2="flat ? frame.top + frame.h : place(target.value)"
          />
          <text
            v-if="target.label"
            :x="flat ? place(target.value) + 6 : frame.left + frame.w"
            :y="flat ? frame.top + 10 : place(target.value) - 6"
            :text-anchor="flat ? 'start' : 'end'"
          >
            {{ target.label }}
          </text>
        </g>
        <template v-for="(label, index) in labels" :key="index">
          <text
            v-if="index % every === 0"
            :x="flat ? frame.left - 10 : middle(index)"
            :y="flat ? middle(index) + 4 : height - 6"
            :text-anchor="flat ? 'end' : 'middle'"
          >
            {{ cut(label) }}
          </text>
        </template>
      </svg>
      <div role="status">
        <div v-if="tip" class="tip" :style="tip.style">
          <p class="muted small">{{ tip.title }}</p>
          <p v-for="line in tip.lines" :key="line.key" class="small">
            <i :style="{ background: line.color }"></i><b class="num">{{ line.value }}</b>
            <span class="muted">{{ line.label }}</span>
          </p>
        </div>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.kit-chart {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s3);
}

.top {
  display: flex;
  align-items: baseline;
  gap: var(--s4);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s1) var(--s4);
  margin: 0;
  padding: 0;
  font-size: var(--fs-13);
  list-style: none;
}

i {
  display: inline-block;
  flex: none;
  width: 10px;
  height: 10px;
  margin-right: 7px;
  border-radius: 3px;
}

i.line {
  height: 3px;
  vertical-align: middle;
}

.swap {
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-13);
  white-space: nowrap;
  cursor: pointer;
}

.swap:hover {
  color: var(--text);
}

.plot {
  position: relative;
  touch-action: pan-y;
}

svg {
  position: absolute;
  inset: 0;
  overflow: visible;
}

text {
  fill: var(--muted);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
}

.grid {
  stroke: var(--line-soft);
}

.zero {
  stroke: var(--line-strong);
}

.cross {
  stroke: var(--line-control);
}

.hover {
  fill: var(--line-soft);
}

.stroke {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
}

.area {
  opacity: 0.14;
}

circle {
  stroke: var(--surface);
  stroke-width: 2;
}

.target line {
  stroke: var(--text);
  stroke-dasharray: 4 4;
}

.target text {
  fill: var(--text);
}

.tip {
  position: absolute;
  z-index: 2;
  display: grid;
  gap: 2px;
  width: max-content;
  max-width: 260px;
  margin: 0 var(--s2);
  padding: 10px 14px;
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  pointer-events: none;
}

.tip b {
  margin-right: 6px;
}

.none {
  display: grid;
  place-items: center;
}
</style>
