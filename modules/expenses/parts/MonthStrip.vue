<script setup>
/** Les sorties de chaque mois, côte à côte ; un clic ouvre le mois. Ce qui est prévu a un contour, sans fond. */
import { computed, nextTick, onMounted, ref } from 'vue';
import { money, month as monthName, t } from 'decroche';

const props = defineProps({ bars: Array });
const month = defineModel();

const max = computed(() => Math.max(1, ...props.bars.map(({ cents }) => cents)));
/** L'année, sous le premier mois montré puis à chaque mois de janvier */
const yearOf = (value, index) => (index === 0 || value.endsWith('-01') ? value.slice(0, 4) : '');
const spoken = (bar) => {
  const facts = { month: monthName(bar.month), amount: money(bar.cents) };
  return bar.planned ? t('{month} : {amount} prévus', facts) : t('{month} : {amount}', facts);
};

const strip = ref(null);
/** Un long historique défile : on arrive sur le mois ouvert, pas sur le plus ancien */
onMounted(async () => {
  await nextTick();
  const chosen = strip.value?.querySelector('[aria-pressed="true"]');
  if (chosen)
    strip.value.scrollLeft = chosen.offsetLeft - (strip.value.clientWidth - chosen.offsetWidth) / 2;
});
</script>

<template>
  <div ref="strip" class="strip" role="group" :aria-label="t('Sorties mois par mois')">
    <button
      v-for="(bar, index) in bars"
      :key="bar.month"
      type="button"
      class="month"
      :class="{ planned: bar.planned }"
      :aria-pressed="bar.month === month"
      :aria-label="spoken(bar)"
      @click="month = bar.month"
    >
      <span class="plot">
        <span class="num amount">{{ money(bar.cents) }}</span>
        <span v-if="bar.cents" class="bar" :style="{ height: `${(bar.cents / max) * 100}px` }" />
      </span>
      <span class="label">{{ monthName(bar.month, 'short') }}</span>
      <span class="year muted">{{ yearOf(bar.month, index) }}</span>
    </button>
  </div>
</template>

<style scoped>
.strip {
  position: relative;
  display: flex;
  gap: 4px;
  margin-bottom: var(--s6);
  padding-bottom: var(--s2);
  overflow-x: auto;
}

.month {
  display: grid;
  flex: 1 0 64px;
  justify-items: center;
  max-width: 112px;
  padding: var(--s2) 4px;
  border: 0;
  border-radius: var(--r);
  background: none;
  color: var(--text-2);
  font: inherit;
  cursor: pointer;
}

.month:hover {
  background: var(--sunken);
}

.month:focus-visible {
  outline-offset: -2px;
}

.month[aria-pressed='true'] {
  background: var(--sunken);
  color: var(--text);
  font-weight: 600;
}

.plot {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  height: 126px;
  margin-bottom: 7px;
}

.amount {
  font-size: var(--fs-13);
  white-space: nowrap;
}

.bar {
  width: 26px;
  min-height: 3px;
  border-radius: 4px 4px 0 0;
  background: var(--muted);
}

[aria-pressed='true'] .bar {
  background: var(--text);
}

.planned .bar {
  border: 1.5px solid var(--line-control);
  border-bottom-width: 0;
  background: none;
}

.planned[aria-pressed='true'] .bar {
  border-color: var(--text);
}

.label {
  font-size: var(--fs-14);
}

.year {
  min-height: 1.4em;
  font-size: var(--fs-13);
  font-weight: 400;
}
</style>
