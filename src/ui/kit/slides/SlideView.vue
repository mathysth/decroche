<script setup lang="ts">
/** Une diapo, à n'importe quelle taille : tout se mesure à sa largeur */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import KitChart from '../chart/KitChart.vue';
import SlideText from './SlideText.vue';
import type { Slide } from './slides';

const props = defineProps<{ slide: Slide; editable?: boolean }>();
const emit = defineEmits<{ change: [fields: Partial<Slide>]; chart: [] }>();
const set = (field: keyof Slide) => (value: string | string[]) =>
  emit('change', { [field]: value });

const el = ref<HTMLElement | null>(null);
const width = ref(960);
let watcher: ResizeObserver | null = null;
onMounted(() => {
  watcher = new ResizeObserver(([entry]) => (width.value = entry!.contentRect.width));
  watcher.observe(el.value!);
});
onBeforeUnmount(() => watcher?.disconnect());
/** Le graphique se dessine à 960 px, puis suit la taille de la diapo */
const zoom = computed(() => width.value / 960);
</script>

<template>
  <div ref="el" class="slide" :class="slide.layout" :style="{ '--u': `${width / 100}px` }">
    <template v-if="slide.layout === 'title'">
      <SlideText
        class="huge"
        :model-value="slide.title"
        :editable="!!editable"
        :placeholder="tr('Titre')"
        @update:model-value="set('title')($event)"
      />
      <SlideText
        class="lead"
        :model-value="slide.text"
        :editable="!!editable"
        :placeholder="tr('Sous-titre')"
        @update:model-value="set('text')($event)"
      />
    </template>
    <template v-else-if="slide.layout === 'quote'">
      <SlideText
        class="quote"
        :model-value="slide.text"
        :editable="!!editable"
        :placeholder="tr('Ce qui a été dit')"
        @update:model-value="set('text')($event)"
      />
      <SlideText
        class="lead"
        :model-value="slide.title"
        :editable="!!editable"
        :placeholder="tr('Par qui')"
        @update:model-value="set('title')($event)"
      />
    </template>
    <template v-else>
      <SlideText
        class="heading"
        :model-value="slide.title"
        :editable="!!editable"
        :placeholder="tr('Titre')"
        @update:model-value="set('title')($event)"
      />
      <SlideText
        v-if="slide.layout === 'bullets'"
        class="body"
        lines
        :model-value="slide.bullets"
        :editable="!!editable"
        :placeholder="tr('Un point par ligne')"
        @update:model-value="set('bullets')($event)"
      />
      <div v-else-if="slide.layout === 'columns'" class="pair body">
        <SlideText
          v-for="side in ['left', 'right'] as const"
          :key="side"
          lines
          :model-value="slide[side]"
          :editable="!!editable"
          :placeholder="tr('Un point par ligne')"
          @update:model-value="set(side)($event)"
        />
      </div>
      <template v-else-if="slide.layout === 'number'">
        <SlideText
          class="figure"
          :model-value="slide.value"
          :editable="!!editable"
          placeholder="42"
          @update:model-value="set('value')($event)"
        />
        <SlideText
          class="lead"
          :model-value="slide.text"
          :editable="!!editable"
          :placeholder="tr('Ce que dit ce chiffre')"
          @update:model-value="set('text')($event)"
        />
      </template>
      <div v-else class="chart">
        <div class="scaled" :style="{ zoom }">
          <KitChart
            v-if="slide.chart?.rows.length"
            bare
            :height="360"
            :type="slide.chart.type"
            :rows="slide.chart.rows"
            :x="slide.chart.x"
            :series="slide.chart.series"
            :format="slide.chart.format"
          />
          <button v-else-if="editable" type="button" class="btn" @click="emit('chart')">
            {{ tr('Donner les valeurs') }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.slide {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  aspect-ratio: 16 / 9;
  padding: calc(var(--u) * 6);
  overflow: hidden;
  background: var(--surface);
  color: var(--text);
  text-align: left;
}

.slide.title {
  justify-content: flex-end;
  background: var(--primary);
  color: var(--on-primary);
}

.slide:is(.quote, .number) {
  justify-content: center;
}

.huge {
  font-size: calc(var(--u) * 7);
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 1.05;
}

.heading {
  font-size: calc(var(--u) * 4.2);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.number .heading {
  color: var(--muted);
  font-size: calc(var(--u) * 2.6);
  font-weight: 450;
  letter-spacing: 0;
}

.lead {
  margin-top: calc(var(--u) * 1.6);
  font-size: calc(var(--u) * 2.5);
  opacity: 0.72;
}

.body {
  flex: 1;
  margin-top: calc(var(--u) * 3.4);
  font-size: calc(var(--u) * 2.6);
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: calc(var(--u) * 5);
}

div.quote:not(.slide) {
  font-size: calc(var(--u) * 4.6);
  font-weight: 500;
  letter-spacing: -0.015em;
  line-height: 1.2;
}

.figure {
  font-size: calc(var(--u) * 16);
  font-weight: 650;
  letter-spacing: -0.04em;
  line-height: 1;
}

.chart {
  flex: 1;
  min-height: 0;
  margin-top: calc(var(--u) * 2.6);
}
</style>
