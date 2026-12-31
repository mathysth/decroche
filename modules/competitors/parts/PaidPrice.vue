<script setup>
/** Ce qu'un client paie chez un concurrent, même s'il n'achète jamais : le dernier prix noté, ou de quoi l'écrire */
import { computed, reactive, ref } from 'vue';
import { cents, date, t } from 'decroche';

import { readPrice } from '../competitors.js';
import { priceText, UNIT_OPTIONS } from '../texts.js';

const props = defineProps({
  competitor: Object,
  /** Le dernier prix qu'il a dit : { …prix, note } */
  last: Object,
  /** Sans prix noté, le champ est déjà ouvert ; avec plusieurs concurrents, un bouton l'ouvre */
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
      :placeholder="t('Il paie combien ?')"
      :aria-label="t('Montant payé chez {name}', { name: competitor.name })"
    />
    <Select v-model="form.unit" :options="UNIT_OPTIONS" size="sm" :aria-label="t('Unité')" />
    <template v-if="form.amount.trim()">
      <input
        v-model="form.plan"
        maxlength="120"
        :placeholder="t('Formule (facultatif)')"
        :aria-label="t('Formule')"
        class="wide"
      />
      <input
        v-model="form.note"
        maxlength="2000"
        :placeholder="t('Note (facultatif)')"
        :aria-label="t('Note')"
        class="wide"
      />
      <button class="btn primary sm" type="submit" :disabled="disabled || !price">
        {{ t('Enregistrer') }}
      </button>
    </template>
    <button v-if="opened" class="btn ghost sm" type="button" @click="opened = false">
      {{ t('Annuler') }}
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
        {{ t('Paie') }} <b class="num">{{ priceText(last) }}</b>{{
          last.plan ? ` (${last.plan})` : ''
        }}
      </span>
      <span class="muted">{{ date(last.observedAt) }}</span>
    </template>
    <span v-else class="link">{{ t('Noter ce qu’il paie') }}</span>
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
