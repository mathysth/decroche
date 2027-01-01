<script setup>
/** What a client pays a competitor, even if they never buy: the last price noted, or a field to write it */
import { computed, reactive, ref } from 'vue';
import { cents, date, t } from 'decroche';

import { readPrice } from '../competitors.js';
import { priceText, UNIT_OPTIONS } from '../texts.js';

const props = defineProps({
  competitor: Object,
  /** The last price they gave: { …price, note } */
  last: Object,
  /** With no price noted, the field is already open; with several competitors, a button opens it */
  startOpen: Boolean,
  disabled: Boolean,
  save: Function,
});

const opened = ref(false);
const editing = computed(() => opened.value || (!props.last && props.startOpen));
const form = reactive({ amount: '', unit: 'per_month', plan: '', note: '' });
const price = computed(() =>
  readPrice(cents(form.amount), { ...form, competitorId: props.competitor.id }),
);
async function submit() {
  if (!price.value || !(await props.save(price.value, form.note.trim() || null))) return;
  Object.assign(form, { amount: '', plan: '', note: '' });
  opened.value = false;
}
</script>

<template>
  <form v-if="editing" class="price-form" @submit.prevent="submit">
    <input
      v-model="form.amount"
      inputmode="decimal"
      autocomplete="off"
      :placeholder="t('How much do they pay?')"
      :aria-label="t('Amount paid to {name}', { name: competitor.name })"
    />
    <Select v-model="form.unit" :options="UNIT_OPTIONS" size="sm" :aria-label="t('Unit')" />
    <template v-if="form.amount.trim()">
      <input
        v-model="form.plan"
        maxlength="120"
        :placeholder="t('Plan (optional)')"
        :aria-label="t('Plan')"
        class="wide"
      />
      <input
        v-model="form.note"
        maxlength="2000"
        :placeholder="t('Note (optional)')"
        :aria-label="t('Note')"
        class="wide"
      />
      <button class="btn primary sm" type="submit" :disabled="disabled || !price">
        {{ t('Save') }}
      </button>
    </template>
    <button v-if="opened" class="btn ghost sm" type="button" @click="opened = false">
      {{ t('Cancel') }}
    </button>
  </form>
  <button
    v-else
    type="button"
    class="paid"
    :disabled="disabled"
    :title="last?.note ?? undefined"
    @click="opened = true"
  >
    <template v-if="last">
      <span>
        {{ t('Pays') }} <b class="num">{{ priceText(last) }}</b>{{
          last.plan ? ` (${last.plan})` : ''
        }}
      </span>
      <span class="muted">{{ date(last.observedAt) }}</span>
    </template>
    <span v-else class="link">{{ t('Record what they pay') }}</span>
  </button>
</template>

<style scoped>
.price-form {
  display: grid;
  flex: 1 1 200px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
}

.wide {
  grid-column: 1 / -1;
}

.price-form input {
  height: var(--control-h-sm);
  font-size: var(--fs-14);
}

.price-form .btn {
  justify-self: start;
}

.paid {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--fs-14);
  text-align: left;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.paid:hover:not(:disabled) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
