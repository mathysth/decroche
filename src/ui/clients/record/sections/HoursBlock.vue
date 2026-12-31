<script setup lang="ts">
/** Ses horaires, comme il les dit : des heures, et les jours où elles valent */
import { computed, nextTick, ref } from 'vue';

import { formatter } from '../../../../shared/base';
import { currentLocale, tr } from '../../../../shared/i18n';
import { closedDays, isNextDay, newHours, WEEK, type HoursDraft } from '../draft';
import { focusAt, removeWithUndo } from '../lines';
import { moduleHint } from '../../../modules/registry';
import Icon from '../../../components/Icon.vue';

const hours = defineModel<HoursDraft[]>({ required: true });
const fmt = formatter(currentLocale());

/** Celles qu'on vient d'ajouter ne comptent pas tant qu'elles sont vides */
const known = computed(() => hours.value.filter(({ start, end }) => start && end));
const closed = computed(() =>
  fmt.list(closedDays(known.value).map((day) => tr('le {day}', { day: fmt.weekday(day) }))),
);
/** Il manque une heure, et on est passé à autre chose : pas de rouge sur la ligne qu'on remplit */
const current = ref<number | null>(null);
const isMissing = (line: HoursDraft, hour: string): boolean =>
  line.key !== current.value && !hour && !!(line.start || line.end);

function toggle(line: HoursDraft, day: number): void {
  line.days = line.days.includes(day)
    ? line.days.filter((item) => item !== day)
    : [...line.days, day];
}

const root = ref<HTMLElement | null>(null);
async function add(): Promise<void> {
  hours.value.push(newHours(hours.value));
  await nextTick();
  root.value?.querySelector<HTMLElement>('li:last-child input')?.focus();
}
function remove(index: number): void {
  removeWithUndo(() => hours.value, index, tr('Horaires retirés'));
  void focusAt(root.value, '.remove, .add', index);
}
</script>

<template>
  <section ref="root" data-field="openingHours">
    <h2 class="section-title">{{ tr('Ses horaires') }}</h2>
    <ul v-if="hours.length" class="list-plain">
      <li
        v-for="(line, index) in hours"
        :key="line.key"
        @focusin="current = line.key"
        @focusout="current = null"
      >
        <span class="times">
          <input
            v-model="line.start"
            type="time"
            :data-field="`openingHours.${index}.start`"
            :aria-label="tr('Ouvre à')"
            :aria-invalid="isMissing(line, line.start)"
          />
          {{ tr('à') }}
          <input
            v-model="line.end"
            type="time"
            :data-field="`openingHours.${index}.end`"
            :aria-label="tr('Ferme à')"
            :aria-invalid="isMissing(line, line.end)"
          />
          <span v-if="isNextDay(line)" class="muted small">{{ tr('le lendemain') }}</span>
        </span>
        <span
          class="days"
          role="group"
          :data-field="`openingHours.${index}.days`"
          :aria-label="tr('Jours')"
        >
          <button
            v-for="day in WEEK"
            :key="day"
            type="button"
            class="chip sm"
            :aria-pressed="line.days.includes(day)"
            :aria-label="fmt.weekday(day)"
            @click="toggle(line, day)"
          >
            {{ fmt.weekday(day, 'short').replace('.', '') }}
          </button>
        </span>
        <button
          type="button"
          class="btn ghost icon remove"
          :aria-label="tr('Retirer ces horaires')"
          :title="tr('Retirer')"
          @click="remove(index)"
        >
          <Icon name="x" :size="17" />
        </button>
      </li>
    </ul>
    <p class="muted">
      <template v-if="!known.length"
        >{{ tr('Pas d’horaires pour l’instant.') }} {{ moduleHint('hours') }}</template
      >
      <template v-else-if="closed">{{ tr('Fermé {days}.', { days: closed }) }}</template>
      <template v-else>{{ tr('Ouvert tous les jours.') }}</template>
    </p>
    <button type="button" class="btn sm add" @click="add">
      <Icon name="plus" :size="16" />{{
        hours.length ? tr('Ajouter d’autres heures') : tr('Ajouter ses horaires')
      }}
    </button>
  </section>
</template>

<style scoped>
ul {
  display: grid;
  gap: var(--s5);
  margin-bottom: var(--s3);
}

li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--s2);
}

.times {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px var(--s2);
}

.times input {
  width: 116px;
}

.days {
  display: flex;
  grid-row: 2;
  grid-column: 1 / -1;
  gap: 4px;
}

.days .chip {
  justify-content: center;
  min-width: 48px;
  padding: 0 6px;
}

.add {
  margin-top: var(--s3);
}

@media (max-width: 860px) {
  .days .chip {
    flex: 1;
    min-width: 0;
    padding: 0;
  }
}
</style>
