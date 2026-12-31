<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import {
  PaymentDialog,
  RichTextEditor,
  RichTextView,
  SellerDialog,
  SignedPdf,
  UiField,
  UiSelect,
} from '../../../sdk/components';
import {
  api,
  confirmAction,
  errorMessage,
  formatDate,
  latestDay,
  type LeadDetail,
  lineTotals,
  localDay,
  type QuoteClient,
  quoteClientOf,
  type QuoteContent,
  type QuoteSeller,
  type Sale,
  type SaleQuote,
  toast,
  totalsText,
  tr,
} from '../../../sdk/ui';

import {
  CONTRACT_TEXT_FIELDS,
  CONTRACT_TEXT_MAX,
  contractEnd,
  type ContractTemplates,
  type ContractTerms,
  type ContractTextField,
  type SaleContract,
} from '../shared/contracts';
import ContractAssistant from './ContractAssistant.vue';
import ContractSchedule from './ContractSchedule.vue';

const props = defineProps<{ sale: Sale; back: { to: string; label: string } }>();
const endpoint = `/modules/contracts/${props.sale.id}`;
const sale = ref(props.sale);
const current = ref<SaleContract | null>(null);
const seller = ref<QuoteSeller | null>(null);
const quote = ref<(SaleQuote & { content: QuoteContent }) | null>(null);
const quoteId = ref('');
const fallbackClient = ref<QuoteClient>({
  name: props.sale.clientName,
  address: null,
  email: null,
  siret: null,
});
const client = reactive({ name: '', address: '', email: '', siret: '' });
const day = localDay();
const form = reactive({
  title: '',
  startsOn: day,
  commitmentMonths: '',
  firstRecurringOn: '',
  balanceOn: '',
  services: '',
  providerTerms: '',
  clientTerms: '',
  endTerms: '',
});
const acceptedOn = ref(day);
const loading = ref(true);
const error = ref('');
const busy = ref(false);
const choosingQuote = ref(false);
const sellerOpen = ref(false);
const paymentOpen = ref(false);
const reading = ref(false);
const assistantField = ref<ContractTextField>('services');
const assistant = ref<HTMLElement | null>(null);
const saving = ref(false);
const submitError = ref('');
let savedDraft = '';
const snapshot = () => JSON.stringify({ form, client, quoteId: quoteId.value });

onBeforeRouteLeave(async () => {
  if (saving.value || busy.value) return false;
  if (loading.value || error.value || finalized.value || savedDraft === snapshot()) return true;
  return confirmAction({
    title: tr('Fermer sans enregistrer ?'),
    message: tr('Ce que tu as écrit ici sera perdu.'),
    confirmLabel: tr('Fermer'),
    cancelLabel: tr('Continuer à écrire'),
  });
});

async function applySuggestion(field: ContractTextField, text: string): Promise<void> {
  if (
    form[field].trim() &&
    !(await confirmAction({
      title: tr('Remplacer le texte de cette clause ?'),
      confirmLabel: tr('Remplacer'),
    }))
  )
    return;
  form[field] = text;
  assistantField.value = field;
  reading.value = false;
}
const templates = ref<ContractTemplates>({});
const savingTemplate = ref(false);
const clauseLabels: Record<ContractTextField, string> = {
  services: tr('Prestations prévues'),
  providerTerms: tr('Conditions du prestataire'),
  clientTerms: tr('Conditions du client'),
  endTerms: tr('Fin, renouvellement et résiliation'),
};
const context = computed(() =>
  (quote.value?.content.lines ?? sale.value.lines)
    .map(({ label }) => label)
    .join(', ')
    .slice(0, 2000),
);

async function saveTemplate(key: ContractTextField, text: string | null): Promise<void> {
  if (savingTemplate.value) return;
  if (
    templates.value[key] &&
    !(await confirmAction({
      title:
        text === null
          ? tr('Supprimer ce modèle de clause ?')
          : tr('Remplacer ce modèle de clause ?'),
      message: tr('Ce changement s’applique aux prochains contrats.'),
      confirmLabel: text === null ? tr('Supprimer') : tr('Remplacer'),
    }))
  )
    return;
  savingTemplate.value = true;
  try {
    templates.value = await api.put<ContractTemplates>(`/modules/contracts/templates/${key}`, {
      text,
    });
    toast(text === null ? tr('Modèle supprimé') : tr('Modèle enregistré'));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    savingTemplate.value = false;
  }
}

async function applyTemplate(key: ContractTextField): Promise<void> {
  const text = templates.value[key];
  if (!text) return;
  if (
    form[key].trim() &&
    !(await confirmAction({
      title: tr('Remplacer le texte de cette clause ?'),
      confirmLabel: tr('Appliquer le modèle'),
    }))
  )
    return;
  form[key] = text;
}

function fillClient(value: QuoteClient): void {
  Object.assign(client, {
    name: value.name,
    address: value.address ?? '',
    email: value.email ?? '',
    siret: value.siret ?? '',
  });
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const [existing, identity, lead, defaults] = await Promise.all([
      api.get<SaleContract | null>(endpoint),
      api.get<QuoteSeller>('/sales/seller'),
      props.sale.leadId ? api.get<LeadDetail>(`/leads/${props.sale.leadId}`) : null,
      api.get<ContractTemplates>('/modules/contracts/templates'),
    ]);
    if (lead) fallbackClient.value = quoteClientOf(lead);
    seller.value = identity;
    current.value = existing;
    templates.value = defaults;
    const preferred = existing ? existing.quoteId : props.sale.quotes[0]?.id;
    quoteId.value = preferred ? String(preferred) : '';
    quote.value = preferred ? await api.get(`/sales/quotes/${preferred}`) : null;
    fillClient(existing?.content.client ?? quote.value?.content.client ?? fallbackClient.value);
    const amounts = quote.value?.content ?? props.sale;
    const totals = lineTotals(amounts.lines);
    const recurring = totals.monthlyCents + totals.yearlyCents > 0;
    Object.assign(form, {
      title: existing?.title ?? '',
      startsOn: existing?.startsOn ?? day,
      commitmentMonths: existing ? String(existing.commitmentMonths ?? '') : recurring ? '12' : '',
      firstRecurringOn: existing?.firstRecurringOn ?? '',
      balanceOn: existing?.balanceOn ?? '',
      services: existing
        ? existing.services
        : quote.value?.content.details || defaults.services || '',
      providerTerms: (existing ? existing.providerTerms : defaults.providerTerms) ?? '',
      clientTerms: (existing ? existing.clientTerms : defaults.clientTerms) ?? '',
      endTerms: (existing ? existing.endTerms : defaults.endTerms) ?? '',
    });
    savedDraft = snapshot();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function selectQuote(value: string): Promise<void> {
  if (choosingQuote.value) return;
  choosingQuote.value = true;
  try {
    quote.value = value ? await api.get(`/sales/quotes/${value}`) : null;
    quoteId.value = value;
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    choosingQuote.value = false;
  }
}

const finalized = computed(() => !!current.value?.finalizedAt);
const content = computed<QuoteContent | null>(() => {
  if (finalized.value) return current.value?.content ?? null;
  if (!seller.value) return null;
  const selected = quote.value?.content ?? sale.value;
  return {
    seller: seller.value,
    client,
    lines: selected.lines,
    depositPercent: selected.depositPercent,
    details: null,
  };
});
const totals = computed(() => lineTotals(content.value?.lines ?? []));
const recurring = computed(() => totals.value.monthlyCents + totals.value.yearlyCents > 0);

const terms = computed<ContractTerms>(() => ({
  title: form.title.trim(),
  startsOn: form.startsOn,
  commitmentMonths: form.commitmentMonths.trim() ? Number(form.commitmentMonths) : null,
  firstRecurringOn: recurring.value ? form.firstRecurringOn || null : null,
  balanceOn: totals.value.onceCents ? form.balanceOn || null : null,
  services: form.services.trim(),
  providerTerms: form.providerTerms.trim() || null,
  clientTerms: form.clientTerms.trim() || null,
  endTerms: form.endTerms.trim() || null,
}));
const monthsOk = computed(() => {
  const months = terms.value.commitmentMonths;
  return months === null
    ? !recurring.value
    : Number.isInteger(months) && months >= 1 && months <= 120;
});
const end = computed(() => (monthsOk.value && form.startsOn ? contractEnd(terms.value) : null));
const valid = computed(
  () =>
    !!content.value &&
    !!seller.value?.address &&
    !!form.startsOn &&
    !!terms.value.title &&
    !!terms.value.services &&
    CONTRACT_TEXT_FIELDS.every((key) => form[key].trim().length <= CONTRACT_TEXT_MAX) &&
    !!client.name.trim() &&
    monthsOk.value &&
    !choosingQuote.value &&
    (!terms.value.balanceOn || terms.value.balanceOn >= form.startsOn) &&
    (!terms.value.firstRecurringOn ||
      (terms.value.firstRecurringOn >= form.startsOn &&
        (!end.value || terms.value.firstRecurringOn < end.value))),
);
const options = computed(() => [
  { value: '', label: tr('Montants de la vente') },
  ...sale.value.quotes.map(({ id, number }) => ({
    value: String(id),
    label: tr('Devis {number}', { number }),
  })),
]);

async function save(): Promise<void> {
  const submitted = snapshot();
  current.value = await api.put<SaleContract>(endpoint, {
    ...terms.value,
    version: current.value?.version ?? 0,
    quoteId: quoteId.value ? Number(quoteId.value) : null,
    client,
  });
  savedDraft = submitted;
}
async function finalize(): Promise<void> {
  if (!valid.value || busy.value || saving.value) return;
  if (
    !(await confirmAction({
      title: tr('Valider ce contrat ?'),
      message: tr('Les conditions et les montants de cette version seront figés.'),
      confirmLabel: tr('Valider le contrat'),
    }))
  )
    return;
  busy.value = true;
  try {
    await save();
    current.value = await api.post<SaleContract>(`${endpoint}/finalize`, {
      version: current.value!.version,
    });
    toast(tr('Contrat validé'));
  } catch (e) {
    toast(errorMessage(e), 'danger');
  } finally {
    busy.value = false;
  }
}
async function submit(): Promise<void> {
  if (!finalized.value) {
    await save();
    toast(tr('Brouillon enregistré'));
    return;
  }
  const confirmed = await confirmAction({
    title: tr('Noter l’acceptation du contrat ?'),
    message: tr(
      'La vente reprend les montants du contrat. Lorsque la vente est encore proposée, elle passe à « Vendu ».',
    ),
    confirmLabel: tr('Noter l’acceptation'),
  });
  if (confirmed) {
    current.value = await api.post<SaleContract>(`${endpoint}/accept`, {
      acceptedOn: acceptedOn.value,
    });
    toast(tr('Acceptation enregistrée'));
  }
}
const canSubmit = computed(
  () =>
    !loading.value &&
    !error.value &&
    !busy.value &&
    !saving.value &&
    (finalized.value ? !current.value?.acceptedOn && !!acceptedOn.value : valid.value),
);

async function submitPage(): Promise<void> {
  if (!canSubmit.value) return;
  saving.value = true;
  submitError.value = '';
  try {
    await submit();
  } catch (e) {
    submitError.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}

function notePayment(): void {
  if (!current.value?.acceptedOn) return;
  sale.value = {
    ...sale.value,
    lines: current.value.content.lines,
    depositPercent: current.value.content.depositPercent,
  };
  paymentOpen.value = true;
}
</script>

<template>
  <SellerDialog
    v-if="sellerOpen && seller"
    :seller="seller"
    @saved="
      seller = $event;
      sellerOpen = false;
    "
    @close="sellerOpen = false"
  />
  <PaymentDialog
    v-if="paymentOpen"
    :sale="sale"
    @saved="
      sale = $event;
      paymentOpen = false;
    "
    @close="paymentOpen = false"
  />
  <div class="scroll contract-page" data-scroll>
    <form class="contract-form" @submit.prevent="submitPage">
      <header class="contract-head">
        <div class="grow">
          <RouterLink class="link small" :to="back.to">
            {{ back.label }}
          </RouterLink>
          <h1>{{ tr('Contrat de prestation') }}</h1>
          <p class="muted">{{ sale.clientName }}</p>
        </div>
        <div v-if="!loading && !error" class="row">
          <button
            v-if="!finalized"
            type="button"
            class="btn sm assistant-jump"
            @click="assistant?.scrollIntoView({ block: 'nearest' })"
          >
            {{ tr('Assistant de rédaction') }}
          </button>
          <button
            v-if="!current?.acceptedOn"
            type="submit"
            class="btn primary"
            :disabled="!canSubmit"
          >
            {{
              saving
                ? tr('Enregistrement…')
                : finalized
                  ? tr('Noter l’acceptation')
                  : tr('Enregistrer le brouillon')
            }}
          </button>
        </div>
      </header>
      <p v-if="submitError" class="notice danger" role="alert">{{ submitError }}</p>
      <div class="workspace" :class="{ editing: !finalized && !loading && !error }">
        <div class="document">
          <p v-if="loading" class="muted" role="status">{{ tr('Chargement…') }}</p>
          <p v-else-if="error" class="notice danger" role="alert">
            {{ error }}
            <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
          </p>
          <template v-else-if="!finalized">
            <div class="chips" role="group" :aria-label="tr('Affichage du contrat')">
              <button
                type="button"
                class="chip sm"
                :aria-pressed="!reading"
                @click="reading = false"
              >
                {{ tr('Modifier') }}
              </button>
              <button type="button" class="chip sm" :aria-pressed="reading" @click="reading = true">
                {{ tr('Lire les clauses') }}
              </button>
            </div>
            <div v-show="!reading" class="contract-settings">
              <div class="row">
                <span>{{ seller?.name }} · {{ seller?.legalForm }}</span>
                <button type="button" class="link" @click="sellerOpen = true">
                  {{ tr('Mes coordonnées') }}
                </button>
              </div>
              <p v-if="!seller?.address" class="notice">
                {{ tr('Renseigne ton adresse pour préparer le contrat.') }}
              </p>
              <div class="fields">
                <UiField :label="tr('Intitulé du contrat')"
                  ><input v-model="form.title" maxlength="200" required
                /></UiField>
                <UiField :label="tr('Devis de référence')"
                  ><UiSelect
                    :model-value="quoteId"
                    :disabled="choosingQuote"
                    :options="options"
                    @update:model-value="selectQuote"
                /></UiField>
                <UiField :label="tr('Client')"
                  ><input v-model="client.name" maxlength="200" required
                /></UiField>
                <UiField :label="tr('SIRET (facultatif)')"
                  ><input v-model="client.siret" maxlength="40"
                /></UiField>
                <UiField :label="tr('Adresse')">
                  <textarea v-model="client.address" rows="2" maxlength="500"></textarea>
                </UiField>
                <UiField :label="tr('E-mail (facultatif)')"
                  ><input v-model="client.email" type="email" maxlength="200"
                /></UiField>
                <UiField :label="tr('Début du contrat')"
                  ><input v-model="form.startsOn" type="date" required
                /></UiField>
                <UiField
                  :label="tr('Engagement (mois)')"
                  :hint="
                    end ? tr('Fin de l’engagement le {date}', { date: formatDate(end) }) : undefined
                  "
                >
                  <input
                    v-model="form.commitmentMonths"
                    inputmode="numeric"
                    maxlength="3"
                    :aria-invalid="!monthsOk"
                  />
                </UiField>
                <UiField
                  v-if="recurring"
                  :label="tr('Première échéance récurrente')"
                  :hint="tr('Par défaut, à la date de début.')"
                >
                  <input v-model="form.firstRecurringOn" type="date" :min="form.startsOn" />
                </UiField>
                <UiField
                  v-if="totals.onceCents"
                  :label="tr('Date du solde ou du paiement unique')"
                  :hint="tr('Par défaut, à la date de début.')"
                >
                  <input v-model="form.balanceOn" type="date" :min="form.startsOn" />
                </UiField>
              </div>
              <p class="num">{{ totalsText(totals) }}</p>
            </div>
            <div v-show="!reading" class="clauses">
              <div class="chips" role="group" :aria-label="tr('Clause à rédiger')">
                <button
                  v-for="key in CONTRACT_TEXT_FIELDS"
                  :key="key"
                  type="button"
                  class="chip sm"
                  :aria-pressed="assistantField === key"
                  @click="assistantField = key"
                >
                  {{ clauseLabels[key] }}
                </button>
              </div>
              <section
                v-for="key in CONTRACT_TEXT_FIELDS"
                v-show="assistantField === key"
                :key="key"
              >
                <h2>{{ clauseLabels[key] }}</h2>
                <RichTextEditor
                  v-model="form[key]"
                  :label="clauseLabels[key]"
                  :rows="12"
                  :maxlength="CONTRACT_TEXT_MAX"
                  :disabled="saving || busy"
                />
                <div class="row template-actions">
                  <button
                    type="button"
                    class="btn ghost sm"
                    :disabled="
                      savingTemplate ||
                      !form[key].trim() ||
                      form[key].trim().length > CONTRACT_TEXT_MAX ||
                      templates[key] === form[key].trim()
                    "
                    @click="saveTemplate(key, form[key].trim())"
                  >
                    {{ tr('Enregistrer comme modèle') }}
                  </button>
                  <template v-if="templates[key]">
                    <button
                      type="button"
                      class="btn ghost sm"
                      :disabled="templates[key] === form[key]"
                      @click="applyTemplate(key)"
                    >
                      {{ tr('Appliquer le modèle') }}
                    </button>
                    <button
                      type="button"
                      class="btn ghost sm"
                      :disabled="savingTemplate"
                      @click="saveTemplate(key, null)"
                    >
                      {{ tr('Supprimer le modèle') }}
                    </button>
                  </template>
                </div>
              </section>
            </div>
            <div class="row">
              <button
                type="button"
                class="btn"
                :disabled="!valid || busy || saving"
                @click="finalize"
              >
                {{ tr('Valider le contrat') }}
              </button>
              <a
                v-if="current"
                :href="`/api${endpoint}/pdf`"
                class="link"
                target="_blank"
                rel="noopener"
                >{{ tr('Ouvrir le brouillon PDF') }}</a
              >
            </div>
          </template>
          <template v-else-if="current">
            <h3>{{ current.title }}</h3>
            <p v-if="current.acceptedOn">
              {{ tr('Accepté le {date}', { date: formatDate(current.acceptedOn) }) }}
            </p>
            <p v-else>{{ tr('Contrat validé, en attente d’acceptation.') }}</p>
            <div class="row">
              <a :href="`/api${endpoint}/pdf?download=1`" class="btn sm" download>{{
                tr('Télécharger le PDF')
              }}</a>
              <button v-if="current.acceptedOn" type="button" class="btn sm" @click="notePayment">
                {{ tr('Noter un paiement') }}
              </button>
            </div>
            <SignedPdf
              :endpoint="`${endpoint}/signed`"
              :signed-at="current.signedAt"
              @uploaded="current.signedAt = $event"
            />
            <UiField v-if="!current.acceptedOn" :label="tr('Date d’acceptation')"
              ><input v-model="acceptedOn" type="date" :max="latestDay()" required
            /></UiField>
          </template>

          <div v-if="!loading && !error && (reading || finalized)" class="clause-reading">
            <header v-if="!finalized">
              <h2>{{ form.title || tr('Contrat de prestation') }}</h2>
              <p>{{ seller?.name }} · {{ client.name }}</p>
              <p class="muted">{{ totalsText(totals) }}</p>
            </header>
            <section
              v-for="key in CONTRACT_TEXT_FIELDS.filter((key) => form[key].trim())"
              :key="key"
            >
              <h3>{{ clauseLabels[key] }}</h3>
              <RichTextView :value="form[key]" />
            </section>
            <p v-if="!CONTRACT_TEXT_FIELDS.some((key) => form[key].trim())" class="muted">
              {{ tr('Aucune clause rédigée.') }}
            </p>
          </div>

          <ContractSchedule
            v-if="content && (finalized || valid)"
            :contract="finalized && current ? current : terms"
            :content="content"
            :payments="sale.payments"
            :accepted="!!current?.acceptedOn"
          />
        </div>
        <div v-if="!finalized && !loading && !error" ref="assistant" class="assistant-side">
          <ContractAssistant
            v-model:field="assistantField"
            :labels="clauseLabels"
            :clauses="form"
            :context="context"
            @apply="applySuggestion"
          />
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.contract-form {
  width: min(100%, 1460px);
  margin: 0 auto;
  padding: clamp(16px, 3vw, 42px);
}

.contract-head {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: var(--s3);
  padding-bottom: var(--s4);
  margin-bottom: var(--s5);
  border-bottom: 1px solid var(--line);
}

.contract-head h1 {
  margin-top: var(--s2);
}

.workspace {
  display: grid;
  gap: var(--s5);
  align-items: start;
}

.document,
.contract-settings {
  display: grid;
  gap: var(--s4);
  min-width: 0;
}

.clauses,
.clauses section {
  display: grid;
  gap: var(--s3);
}

.clauses h2 {
  font-size: var(--fs-18);
}

@media (min-width: 1050px) {
  .workspace.editing {
    grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
  }

  .assistant-side {
    position: sticky;
    top: var(--s3);
  }

  .assistant-jump {
    display: none;
  }
}

.template-actions {
  margin-top: var(--s3);
}

.clause-reading {
  display: grid;
  gap: var(--s5);
  width: 100%;
  max-width: 80ch;
  margin-inline: auto;
  padding: var(--s5);
  border: 1px solid var(--line);
  border-radius: var(--r);
  line-height: 1.65;
}
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s3);
  align-items: center;
}
</style>
