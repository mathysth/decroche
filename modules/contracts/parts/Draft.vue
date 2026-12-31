<script setup>
/** Un contrat qu'on écrit : ses champs, ses clauses, et le document tel qu'il s'imprimera */
import { computed, reactive, ref, watch } from 'vue';
import { core, date, t, today, useUnsaved } from 'decroche';

import { cleaned, CLAUSES, endOf, problemOf, totalsOf } from '../contracts.js';
import { amountsText, PROBLEMS } from '../texts.js';
import Clause from './Clause.vue';
import ContractDocument from './Document.vue';
import Schedule from './Schedule.vue';

const props = defineProps({
  sale: { type: Object, required: true },
  seller: { type: Object, required: true },
  /** Null : rien d'enregistré encore */
  contract: { type: Object, default: null },
  /** Le devis de départ : ses montants, son client et ses détails */
  quote: { type: Object, default: null },
  /** Ses coordonnées sur sa fiche ; null : client effacé */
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
/** Une date ou un texte vide se tape comme un champ vide */
const filled = (values) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value ?? '']));
const kept = props.contract;
const form = reactive({
  quoteId: kept ? kept.quoteId : (props.quote?.id ?? null),
  title: kept?.title ?? '',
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

/** La version qu'on a ouverte : quelqu'un d'autre a pu enregistrer depuis */
let since = kept?.updatedAt ?? null;
const saved = ref(JSON.stringify(form));
useUnsaved(() => JSON.stringify(form) !== saved.value);

/** Le contrat comme il sera gardé */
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
  { value: null, label: t('Montants de la vente') },
  ...props.sale.quotes.map(({ id, number }) => ({
    value: id,
    label: t('Devis {number}', { number }),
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
      title: t('Valider ce contrat ?'),
      text: t('Ses clauses et ses montants ne pourront plus changer.'),
      yes: t('Valider le contrat'),
    }))
  )
    return;
  busy.value = true;
  const written = JSON.stringify(form);
  try {
    const input = { ...form, saleId: props.sale.id, since, validate };
    since = (await core.server.run({ name: 'save', input })).updatedAt;
    saved.value = written;
    core.ui.toast({ text: validate ? t('Contrat validé') : t('Brouillon enregistré') });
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
  <Page
    :title="contract ? contract.title : t('Nouveau contrat')"
    :text="sale.clientName"
    :back="back"
  >
    <template #actions>
      <button type="button" class="btn" :disabled="busy" @click="save(true)">
        {{ t('Valider le contrat') }}
      </button>
      <button type="button" class="btn primary" :disabled="busy" @click="save(false)">
        {{ t('Enregistrer le brouillon') }}
      </button>
    </template>

    <p v-if="error" class="notice danger" role="alert">{{ error }}</p>
    <Segmented
      v-model="view"
      :label="t('Affichage du contrat')"
      :options="[
        { value: 'edit', label: t('Modifier') },
        { value: 'read', label: t('Aperçu') },
      ]"
    />

    <template v-if="view === 'edit'">
      <p v-if="!seller.address" class="notice">
        <span class="grow">{{ t('Ton adresse manque : elle s’imprime sur le contrat.') }}</span>
        <button type="button" class="btn sm" @click="editSeller">
          {{ t('Remplir mes coordonnées') }}
        </button>
      </p>
      <div class="fields">
        <Field :label="t('Intitulé du contrat')">
          <input v-model="form.title" maxlength="200" />
        </Field>
        <Field :label="t('Montants')" :hint="amountsText(amounts.lines)" group>
          <Select
            :model-value="form.quoteId"
            :options="QUOTES"
            :disabled="busy"
            :aria-label="t('Montants')"
            @update:model-value="pickQuote"
          />
        </Field>
        <Field :label="t('Début du contrat')">
          <input v-model="form.startsOn" type="date" />
        </Field>
        <Field
          :label="t('Engagement en mois')"
          :hint="end ? t('Jusqu’au {date}', { date: date(end) }) : undefined"
        >
          <input v-model="form.commitmentMonths" inputmode="numeric" maxlength="3" />
        </Field>
        <Field
          v-if="isRegular(amounts.lines)"
          :label="t('Première échéance de l’abonnement')"
          :hint="t('Sans date, le jour du début.')"
        >
          <input v-model="form.firstRecurringOn" type="date" :min="form.startsOn" />
        </Field>
        <Field
          v-if="totals.onceCents"
          :label="amounts.depositPercent ? t('Date du solde') : t('Date du paiement')"
          :hint="t('Sans date, le jour du début.')"
        >
          <input v-model="form.balanceOn" type="date" :min="form.startsOn" />
        </Field>
      </div>

      <section>
        <h2 class="section-title">{{ t('Le client') }}</h2>
        <div class="fields">
          <Field :label="t('Nom')">
            <input v-model="form.client.name" maxlength="200" />
          </Field>
          <Field :label="t('SIRET (facultatif)')">
            <input v-model="form.client.siret" maxlength="40" />
          </Field>
          <Field :label="t('Adresse (facultatif)')">
            <textarea v-model="form.client.address" rows="2" maxlength="500"></textarea>
          </Field>
          <Field :label="t('E-mail (facultatif)')">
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
        {{ t('Imprimer ou enregistrer en PDF') }}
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
