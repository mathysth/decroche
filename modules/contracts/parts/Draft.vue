<script setup>
/** A contract being written: its fields, its clauses, and the document as it will print */
import { computed, reactive, ref, watch } from 'vue';
import { core, date, locale, t, today, useUnsaved } from 'decroche';

import { cleaned, CLAUSES, endOf, problemOf, totalsOf } from '../contracts.js';
import { amountsText, PROBLEMS } from '../texts.js';
import Clause from './Clause.vue';
import ContractDocument from './Document.vue';
import Schedule from './Schedule.vue';

const props = defineProps({
  sale: { type: Object, required: true },
  seller: { type: Object, required: true },
  /** Null: nothing saved yet */
  contract: { type: Object, default: null },
  /** The quote it starts from: its amounts, its client and its details */
  quote: { type: Object, default: null },
  /** Their details on their page; null: deleted client */
  legal: { type: Object, default: null },
  templates: { type: Array, required: true },
  back: { type: String, required: true },
});
const emit = defineEmits(['changed']);

const isRegular = (lines) => {
  const { monthlyCents, yearlyCents } = totalsOf(lines);
  return monthlyCents + yearlyCents > 0;
};
const amounts = ref(props.quote ?? props.sale);
const templateOf = (clause) => props.templates.find(({ field }) => field === clause) ?? null;
/** An empty date or text is typed like an empty field */
const filled = (values) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? '']));
const kept = props.contract;
const form = reactive({
  quoteId: kept ? kept.quoteId : (props.quote?.id ?? null),
  title: kept?.title ?? '',
  /** Theirs at the start, then always the same */
  language: kept ? (kept.language ?? 'fr') : locale,
  startsOn: kept?.startsOn ?? today(),
  commitmentMonths: String(
    kept ? (kept.commitmentMonths ?? '') : isRegular(amounts.value.lines) ? 12 : '',
  ),
  firstRecurringOn: kept?.firstRecurringOn ?? '',
  balanceOn: kept?.balanceOn ?? '',
  ...Object.fromEntries(
    CLAUSES.map((clause) => [clause, (kept ? kept[clause] : templateOf(clause)?.text) ?? '']),
  ),
  client: filled(
    kept?.client ?? props.quote?.client ?? props.legal ?? { name: props.sale.clientName },
  ),
});
if (!kept && props.quote?.details) form.services = props.quote.details;

/** The version we opened: someone else may have saved since */
let since = kept?.updatedAt ?? null;
const saved = ref(JSON.stringify(form));
useUnsaved(() => JSON.stringify(form) !== saved.value);

/** The contract as it will be kept */
const draft = computed(() => {
  const { lines, depositPercent } = amounts.value;
  return {
    ...cleaned(form, lines),
    lines,
    depositPercent,
    quoteNumber: props.sale.quotes.find(({ id }) => id === form.quoteId)?.number ?? null,
    seller: props.seller,
  };
});
const totals = computed(() => totalsOf(amounts.value.lines));
const problem = computed(() => problemOf(draft.value));
const end = computed(() => endOf(draft.value));

const view = ref('edit');
const paper = ref(null);
const busy = ref(false);
const error = ref('');
watch(form, () => (error.value = ''));

const QUOTES = [
  { value: null, label: t('Amounts from the sale') },
  ...props.sale.quotes.map(({ id, number }) => ({
    value: id,
    label: t('Quote {number}', { number }),
  })),
];
async function pickQuote(id) {
  busy.value = true;
  try {
    amounts.value = id ? await core.sales.quote({ id }) : props.sale;
    form.quoteId = id;
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}

async function save(validate) {
  error.value = problem.value ? PROBLEMS[problem.value] : '';
  if (error.value) return;
  if (
    validate &&
    !(await core.ui.confirm({
      title: t('Finalize this contract?'),
      text: t('Its clauses and amounts can no longer change.'),
      yes: t('Finalize contract'),
    }))
  )
    return;
  busy.value = true;
  const written = JSON.stringify(form);
  try {
    const input = { ...form, saleId: props.sale.id, since, validate };
    since = (await core.server.run({ name: 'save', input })).updatedAt;
    saved.value = written;
    core.ui.toast({ text: validate ? t('Contract finalized') : t('Draft saved') });
    emit('changed');
  } catch (failure) {
    error.value = failure.message;
  } finally {
    busy.value = false;
  }
}
async function editSeller() {
  if (await core.ui.editSeller()) emit('changed');
}
</script>

<template>
  <Page :title="contract ? contract.title : t('New contract')" :text="sale.clientName" :back="back">
    <template #actions>
      <button type="button" class="btn" :disabled="busy" @click="save(true)">
        {{ t('Finalize contract') }}
      </button>
      <button type="button" class="btn primary" :disabled="busy" @click="save(false)">
        {{ t('Save draft') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
    <Segmented
      v-model="view"
      :label="t('Contract view')"
      :options="[
        { value: 'edit', label: t('Edit') },
        { value: 'read', label: t('Preview') },
      ]"
    />

    <template v-if="view === 'edit'">
      <p v-if="!seller.address" class="notice">
        <span class="grow">{{ t('Your address is missing: it is printed on the contract.') }}</span>
        <button type="button" class="btn sm" @click="editSeller">
          {{ t('Fill in my details') }}
        </button>
      </p>
      <div class="fields">
        <Field :label="t('Title of the contract')">
          <input v-model="form.title" maxlength="200" />
        </Field>
        <Field :label="t('Amounts')" :hint="amountsText(amounts.lines)" group>
          <Select
            :model-value="form.quoteId"
            :options="QUOTES"
            :disabled="busy"
            :aria-label="t('Amounts')"
            @update:model-value="pickQuote"
          />
        </Field>
        <Field :label="t('Contract start')">
          <input v-model="form.startsOn" type="date" />
        </Field>
        <Field
          :label="t('Commitment in months')"
          :hint="end ? t('Until {date}', { date: date(end) }) : undefined"
        >
          <input v-model="form.commitmentMonths" inputmode="numeric" maxlength="3" />
        </Field>
        <Field
          v-if="isRegular(amounts.lines)"
          :label="t('First subscription due date')"
          :hint="t('Without a date, the start day.')"
        >
          <input v-model="form.firstRecurringOn" type="date" :min="form.startsOn" />
        </Field>
        <Field
          v-if="totals.onceCents"
          :label="amounts.depositPercent ? t('Balance date') : t('Payment date')"
          :hint="t('Without a date, the start day.')"
        >
          <input v-model="form.balanceOn" type="date" :min="form.startsOn" />
        </Field>
      </div>

      <section>
        <h2 class="section-title">{{ t('The client') }}</h2>
        <div class="fields">
          <Field :label="t('Name')">
            <input v-model="form.client.name" maxlength="200" />
          </Field>
          <Field :label="t('Company number (optional)')">
            <input v-model="form.client.siret" maxlength="40" />
          </Field>
          <Field :label="t('Address (optional)')">
            <textarea v-model="form.client.address" rows="2" maxlength="500"></textarea>
          </Field>
          <Field :label="t('Email (optional)')">
            <input v-model="form.client.email" type="email" maxlength="200" />
          </Field>
        </div>
      </section>

      <Clause
        v-for="clause in CLAUSES"
        :key="clause"
        v-model="form[clause]"
        :clause="clause"
        :template="templateOf(clause)"
        :sold="amounts.lines.map(({ label }) => label).join(', ')"
        :client-id="sale.clientId"
        @template="emit('changed')"
      />
      <Schedule v-if="draft.startsOn" :contract="draft" />
    </template>

    <template v-else>
      <button type="button" class="btn print" @click="paper.print()">
        {{ t('Print or save as PDF') }}
      </button>
      <ContractDocument ref="paper" :contract="draft" />
    </template>
  </Page>
</template>

<style scoped>
.print {
  justify-self: start;
}
</style>
