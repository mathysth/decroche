<script setup lang="ts">
/**
 * Appels par jour : les clients intéressés au pied de chaque barre, les autres appels au-dessus. La souris, le doigt ou
 * les flèches donnent les nombres d'un jour ; le tableau « Jour par jour » les redit tous.
 */
import { computed, ref, watch } from 'vue';

import {
  CALL_OUTCOME_LABELS,
  currentLocale,
  formatDay,
  formatter,
  plural,
  tr,
  trServer,
} from '../../../sdk/ui';

import type { CallStatsDay, CallStatsPerson } from '../shared/stats';
import { isLabelled, OUTCOMES, ticksFor } from './calls';

const props = defineProps<{
  days: readonly CallStatsDay[];
  /** Qui a appelé, quand ils sont plusieurs */
  people: readonly CallStatsPerson[];
}>();

const ticks = computed(() => ticksFor(Math.max(...props.days.map(({ counts }) => counts.total))));
const heightOf = (count: number) => `${(count / (ticks.value.at(-1) ?? 1)) * 100}%`;
const bars = computed(() =>
  props.days.map(({ day, counts }, index) => ({
    day,
    total: counts.total,
    interested: counts.byOutcome.interesse,
    others: counts.total - counts.byOutcome.interesse,
    label: isLabelled(index, props.days.length) ? shortDay(day) : '',
  })),
);

const fmt = formatter(currentLocale());
/** « lun. 22 » sur une semaine, « 22 déc. » au-delà */
function shortDay(day: string): string {
  const text = fmt.date(
    `${day}T12:00:00Z`,
    props.days.length <= 7 ? { weekday: 'short', day: 'numeric' } : 'dayMonth',
    { timeZone: 'UTC' },
  );
  // Une colonne étroite, sur téléphone : le jour passe sous son nom
  return text.replace(/[\u00a0\u202f]/g, ' ');
}

/* ---- Les nombres d'un jour ------------------------------------------------------------------------------------------------ */
const plot = ref<HTMLElement | null>(null);
const shown = ref<number | null>(null);
watch(
  () => props.days,
  () => (shown.value = null),
);
const last = computed(() => props.days.length - 1);
const show = (index: number) => (shown.value = Math.min(Math.max(index, 0), last.value));

function point({ clientX }: PointerEvent): void {
  if (!plot.value) return;
  const { left, width } = plot.value.getBoundingClientRect();
  show(Math.floor(((clientX - left) / width) * props.days.length));
}
/** Au doigt, les nombres restent jusqu'à ce qu'on touche ailleurs */
function leave({ pointerType }: PointerEvent): void {
  if (pointerType === 'mouse') shown.value = null;
}
function onKey(event: KeyboardEvent): void {
  const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!step) return;
  event.preventDefault();
  show((shown.value ?? last.value) + step);
}

const detail = computed(() => {
  const day = shown.value === null ? undefined : props.days[shown.value];
  if (!day || shown.value === null) return null;
  const count = props.days.length;
  return {
    title: formatDay(day.day),
    calls: plural(day.counts.total, 'appel'),
    outcomes: OUTCOMES.map((key) => ({ key, value: day.counts.byOutcome[key] })).filter(
      ({ value }) => value,
    ),
    people: props.people
      .map(({ key, name }) => ({ key, name, value: day.byPerson[key] }))
      .filter(({ value }) => value),
    // À côté de la barre, du côté où il y a de la place : elle ne la cache jamais
    side:
      shown.value < count / 2
        ? { left: `${((shown.value + 1) / count) * 100}%` }
        : { right: `${((count - shown.value) / count) * 100}%` },
  };
});
</script>

<template>
  <figure :class="{ long: days.length > 7 }">
    <figcaption class="row muted small">
      <span><i class="status-dot interested"></i>{{ CALL_OUTCOME_LABELS.interesse }}</span>
      <span><i class="status-dot others"></i>{{ tr('Les autres appels') }}</span>
    </figcaption>
    <div class="frame">
      <div aria-hidden="true">
        <span v-for="tick in ticks" :key="tick" class="tick" :style="{ bottom: heightOf(tick) }"
          ><span class="num muted">{{ tick }}</span></span
        >
      </div>
      <div
        ref="plot"
        class="plot"
        role="img"
        tabindex="0"
        :aria-label="
          tr(
            'Appels par jour. Les flèches donnent les nombres d’un jour, le tableau les donne tous.',
          )
        "
        @pointermove="point"
        @pointerdown="point"
        @pointerleave="leave"
        @keydown="onKey"
        @focus="show(shown ?? last)"
        @blur="shown = null"
      >
        <div
          v-for="(bar, index) in bars"
          :key="bar.day"
          class="slot"
          :class="{ on: index === shown }"
        >
          <div v-if="bar.total" class="bar" :style="{ height: heightOf(bar.total) }">
            <span v-if="bar.others" class="others" :style="{ flexGrow: bar.others }"></span>
            <span
              v-if="bar.interested"
              class="interested"
              :style="{ flexGrow: bar.interested }"
            ></span>
          </div>
          <span v-if="bar.label" class="day muted">{{ bar.label }}</span>
        </div>
      </div>
      <div role="status">
        <div v-if="detail" class="tip" :style="detail.side">
          <p class="muted small">{{ detail.title }}</p>
          <p class="calls">{{ detail.calls }}</p>
          <p v-for="{ key, value } in detail.outcomes" :key="key" class="small">
            <i class="status-dot" :class="key === 'interesse' ? 'interested' : 'others'"></i>
            <b class="num">{{ value }}</b> {{ CALL_OUTCOME_LABELS[key] }}
          </p>
          <p v-if="detail.people.length" class="muted small people">
            <span v-for="{ key, name, value } in detail.people" :key="key">
              <b class="num">{{ value }}</b> {{ trServer(name) }}
            </span>
          </p>
        </div>
      </div>
    </div>
  </figure>
</template>

<style scoped>
/*
 * Vérifié avec le script de la skill dataviz, sur blanc : le vert et le gris ont tous deux plus de 3:1, et se distinguent
 * l'un de l'autre, daltonisme compris. Un gris plus clair s'efface, un gris plus vert se confond.
 */
.interested {
  background: var(--st-interesse);
}

.others {
  background: var(--muted);
}

figcaption {
  gap: var(--s1) var(--s5);
}

figcaption > span {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.frame {
  position: relative;
  height: 220px;
  margin: var(--s4) 0 calc(var(--s10) + var(--s5)) 34px;
}

.tick {
  position: absolute;
  right: 0;
  left: 0;
  border-top: 1px solid var(--line-soft);
}

.tick .num {
  position: absolute;
  top: -10px;
  right: calc(100% + 8px);
  font-size: var(--fs-13);
}

.plot {
  position: absolute;
  inset: 0;
  display: flex;
  touch-action: pan-y;
}

.slot {
  position: relative;
  display: flex;
  flex: 1 1 0;
  align-items: flex-end;
  justify-content: center;
  min-width: 0;
}

.slot.on {
  background: var(--line-soft);
}

.bar {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: min(24px, 70%);
  overflow: hidden;
  border-radius: 4px 4px 0 0;
}

.bar span {
  flex-basis: 0;
  min-height: 2px;
}

.day {
  position: absolute;
  top: calc(100% + 8px);
  font-size: var(--fs-13);
  line-height: 1.25;
  text-align: center;
}

@media (max-width: 860px) {
  figure:not(.long) .day {
    width: min-content;
  }
}

/* Au-delà d'une semaine, la date est plus large que sa colonne ; la dernière ne dépasse pas à droite */
.long .day {
  white-space: nowrap;
}

.long .slot:last-child .day {
  right: 0;
}

.tip {
  position: absolute;
  z-index: 2;
  top: 0;
  display: grid;
  gap: 2px;
  min-width: 150px;
  margin: 0 var(--s2);
  padding: var(--s3) var(--s4);
  border-radius: var(--r);
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  pointer-events: none;
}

.calls {
  font-weight: 600;
}

.tip .status-dot {
  margin-right: 5px;
}

.people {
  display: grid;
  margin-top: var(--s1);
}

@media (max-width: 860px) {
  /* Au milieu d'un petit écran, elle se serre plutôt que de sortir de la page */
  .tip {
    min-width: 0;
  }
}
</style>
