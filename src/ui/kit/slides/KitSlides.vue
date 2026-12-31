<script setup lang="ts">
/** Une présentation : les diapos à gauche, celle qu'on écrit au milieu, plein écran pour la montrer, PDF pour l'envoyer */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';

import { tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import Icon from '../../components/Icon.vue';
import UiField from '../../components/UiField.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import type { ChartType } from '../chart/series';
import SlideView from './SlideView.vue';
import {
  chartFromText,
  layoutLabels,
  LAYOUTS,
  newId,
  startingChart,
  textFromChart,
  type Layout,
  type Slide,
} from './slides';

const props = defineProps<{
  modelValue: readonly Slide[] | null | undefined;
  readonly?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [slides: Slide[]] }>();

const slides = computed(() => props.modelValue ?? []);
const at = ref(0);
const index = computed(() => Math.min(at.value, Math.max(slides.value.length - 1, 0)));
const slide = computed(() => slides.value[index.value]);

const save = (next: Slide[]) => emit('update:modelValue', next);
function change(fields: Partial<Slide>): void {
  save(slides.value.map((other, i) => (i === index.value ? { ...other, ...fields } : other)));
}
function add(layout: Layout = 'bullets'): void {
  const next = [...slides.value];
  next.splice(index.value + (slides.value.length ? 1 : 0), 0, {
    id: newId(),
    layout,
    ...(layout === 'chart' && { chart: startingChart() }),
  });
  save(next);
  at.value = slides.value.length ? index.value + 1 : 0;
}

const labels = layoutLabels();
const layouts = LAYOUTS.map((value) => ({ value, label: labels[value] }));
const actions = computed<MenuItem[]>(() => [
  ...(index.value > 0 ? [{ key: 'up', label: tr('Monter'), icon: 'arrowUp' as const }] : []),
  ...(index.value < slides.value.length - 1
    ? [{ key: 'down', label: tr('Descendre'), icon: 'arrowDown' as const }]
    : []),
  { key: 'copy', label: tr('Dupliquer'), icon: 'copy' },
  { key: 'remove', label: tr('Supprimer'), icon: 'trash', danger: true, separated: true },
]);
function act(key: string): void {
  const next = [...slides.value];
  const [current] = next.splice(index.value, 1);
  if (!current) return;
  if (key === 'copy') next.splice(index.value, 0, current, { ...current, id: newId() });
  if (key === 'up' || key === 'down')
    next.splice(index.value + (key === 'up' ? -1 : 1), 0, current);
  save(next);
  if (key === 'up') at.value = index.value - 1;
  if (key === 'down' || key === 'copy') at.value = index.value + 1;
}

/* ---- Le graphique d'une diapo ---------------------------------------------------------------------------------------- */
const values = ref<{ text: string; type: ChartType } | null>(null);
const TYPES = [
  { value: 'bar' as const, label: tr('Barres') },
  { value: 'line' as const, label: tr('Lignes') },
  { value: 'area' as const, label: tr('Aires') },
  { value: 'donut' as const, label: tr('Anneau') },
];
function openValues(): void {
  const chart = slide.value?.chart ?? startingChart();
  values.value = { type: chart.type ?? 'bar', text: chart.rows.length ? textFromChart(chart) : '' };
}
async function saveValues(): Promise<void> {
  const chart = chartFromText(values.value!.text, values.value!.type);
  if (!chart.series.length || !chart.rows.length)
    throw new Error(tr('Il faut une ligne de titres, puis au moins une ligne de valeurs.'));
  change({ chart: { ...chart, format: slide.value?.chart?.format } });
  values.value = null;
}

/* ---- Montrer ------------------------------------------------------------------------------------------------------------ */
const stage = ref<HTMLElement | null>(null);
const showing = ref(false);
async function present(): Promise<void> {
  showing.value = true;
  await nextTick();
  stage.value?.focus();
  // Refusé par certains téléphones : la diapo remplit quand même la page
  await stage.value?.requestFullscreen?.().catch(() => undefined);
}
function stop(): void {
  showing.value = false;
  if (document.fullscreenElement) void document.exitFullscreen();
}
const onFullscreen = () => {
  if (!document.fullscreenElement) showing.value = false;
};
document.addEventListener('fullscreenchange', onFullscreen);
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFullscreen));
const step = (by: number) =>
  (at.value = Math.min(Math.max(index.value + by, 0), slides.value.length - 1));
function onKey({ key }: KeyboardEvent): void {
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(key)) step(1);
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(key)) step(-1);
  else if (key === 'Escape') stop();
}

const printing = ref(false);
async function print(): Promise<void> {
  printing.value = true;
  await nextTick();
  // Le temps que les graphiques se mesurent
  await new Promise((resolve) => setTimeout(resolve, 150));
  window.print();
  printing.value = false;
}
</script>

<template>
  <div class="kit-slides">
    <div class="bar">
      <template v-if="!readonly && slide">
        <UiSelect
          :model-value="slide.layout"
          :options="layouts"
          size="sm"
          :aria-label="tr('Mise en page')"
          @update:model-value="
            change({
              layout: $event,
              ...($event === 'chart' && !slide.chart && { chart: startingChart() }),
            })
          "
        />
        <button v-if="slide.layout === 'chart'" type="button" class="btn sm" @click="openValues">
          <Icon name="edit" :size="16" />{{ tr('Valeurs') }}
        </button>
        <UiMenu
          :items="actions"
          icon="more"
          button-class="btn ghost icon sm"
          :aria-label="tr('Autres actions')"
          @select="act"
        />
      </template>
      <span class="grow"></span>
      <button type="button" class="btn sm" :disabled="!slides.length" @click="print">
        <Icon name="download" :size="16" />PDF
      </button>
      <button type="button" class="btn sm" :disabled="!slides.length" @click="present">
        <Icon name="play" :size="16" />{{ tr('Présenter') }}
      </button>
    </div>
    <div class="desk">
      <ol class="rail">
        <li v-for="(other, i) in slides" :key="other.id">
          <button
            type="button"
            :aria-current="i === index"
            :aria-label="tr('Diapo {number}', { number: i + 1 })"
            @click="at = i"
          >
            <span class="muted num">{{ i + 1 }}</span>
            <SlideView :slide="other" inert />
          </button>
        </li>
        <li v-if="!readonly">
          <button type="button" class="btn sm" @click="add()">
            <Icon name="plus" :size="16" />{{ tr('Diapo') }}
          </button>
        </li>
      </ol>
      <div v-if="slide" class="work">
        <SlideView
          :key="slide.id"
          class="main-slide"
          :slide="slide"
          :editable="!readonly"
          @change="change"
          @chart="openValues"
        />
        <UiField v-if="!readonly || slide.notes" :label="tr('Notes, pour toi seul')">
          <textarea
            :value="slide.notes"
            rows="3"
            :readonly="readonly"
            @input="change({ notes: ($event.target as HTMLTextAreaElement).value })"
          ></textarea>
        </UiField>
      </div>
    </div>

    <FormDialog
      v-if="values"
      :title="tr('Valeurs du graphique')"
      :hint="tr('Colle un tableau depuis Excel. La première ligne nomme les colonnes.')"
      :submit-label="tr('Enregistrer')"
      :submit="saveValues"
      @close="values = null"
    >
      <UiField :label="tr('Forme')">
        <UiSelect v-model="values.type" :options="TYPES" />
      </UiField>
      <UiField :label="tr('Tableau')">
        <textarea
          v-model="values.text"
          rows="8"
          wrap="off"
          :placeholder="tr('Mois;Ventes\nJanvier;12\nFévrier;18')"
        ></textarea>
      </UiField>
    </FormDialog>

    <Teleport to="body">
      <div
        v-if="showing && slide"
        ref="stage"
        class="kit-stage"
        tabindex="-1"
        role="dialog"
        :aria-label="tr('Diapo {number}', { number: index + 1 })"
        @keydown.prevent="onKey"
        @click="step(1)"
      >
        <div class="fit"><SlideView :slide="slide" /></div>
        <button type="button" class="btn icon close" :aria-label="tr('Quitter')" @click.stop="stop">
          <Icon name="x" :size="18" />
        </button>
      </div>
      <div v-if="printing" class="kit-print">
        <SlideView v-for="other in slides" :key="other.id" :slide="other" />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.kit-slides {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s4);
}

.bar {
  display: flex;
  align-items: center;
  gap: var(--s2);
}

.bar :deep(.ui-select) {
  flex: none;
  width: 180px;
}

.desk {
  display: grid;
  grid-template-columns: 176px minmax(0, 1fr);
  align-items: start;
  gap: var(--s5);
}

.rail {
  display: grid;
  gap: var(--s3);
  max-height: calc(100vh - 220px);
  margin: 0;
  padding: 3px;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
}

.rail li > button:not(.btn) {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 6px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: var(--fs-12);
  cursor: pointer;
}

.rail .slide {
  border-radius: var(--r-xs);
  box-shadow: 0 0 0 1px var(--line);
}

.rail [aria-current='true'] .slide {
  box-shadow: 0 0 0 2px var(--text);
}

.rail .btn {
  margin-left: 24px;
}

.work {
  display: grid;
  gap: var(--s4);
}

.main-slide {
  border-radius: var(--r);
  box-shadow: 0 0 0 1px var(--line);
}

.kit-stage {
  position: fixed;
  z-index: 100;
  inset: 0;
  display: grid;
  place-items: center;
  background: #000;
  outline: none;
}

.fit {
  width: min(100vw, 100vh * 16 / 9);
}

.close {
  position: absolute;
  top: var(--s4);
  right: var(--s4);
  opacity: 0;
}

.kit-stage:hover .close,
.close:focus-visible {
  opacity: 1;
}

.kit-print {
  display: none;
}

@media (max-width: 860px) {
  .desk {
    grid-template-columns: minmax(0, 1fr);
  }

  .rail {
    display: flex;
    overflow: auto hidden;
  }

  .rail li {
    flex: 0 0 130px;
  }
}
</style>

<style>
@media print {
  body:has(> .kit-print) > :not(.kit-print) {
    display: none !important;
  }

  html:has(.kit-print),
  body:has(> .kit-print) {
    height: auto;
    overflow: visible;
  }

  .kit-print {
    page: slides;
    display: block !important;
    print-color-adjust: exact;
  }

  .kit-print .slide {
    break-after: page;
  }

  @page slides {
    size: 338mm 190mm;
    margin: 0;
  }
}
</style>
