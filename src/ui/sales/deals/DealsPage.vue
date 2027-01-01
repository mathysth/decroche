<script setup lang="ts">
/** Sales: where the money is and what to follow up. The next action is done on the row, without opening the client. */
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { tr } from '../../../shared/i18n';
import { salesSummary, type QuoteSeller, type Sale } from '../../../shared/sales';
import type { LeadSummary } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import EmptyState from '../../components/EmptyState.vue';
import Fold from '../../components/Fold.vue';
import SaleDialog from '../../components/sales/SaleDialog.vue';
import SellerDialog from '../../components/sales/SellerDialog.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { toast } from '../../feedback';
import { formatShortCents } from '../../format';
import SectionPage from '../../layout/SectionPage.vue';
import { leadName, leads, loadLeads } from '../../leads';
import { localDay } from '../../sales';
import { isAdmin } from '../../session';
import { notifySaleCreated, useSaleActions } from './actions';
import { conversionLine } from './conversion';
import DealRow from './DealRow.vue';
import { byWait, groupOf, headline, monthLine, type DealGroup } from './deals';
import PickClientDialog from './PickClientDialog.vue';
import SaleDialogs from './SaleDialogs.vue';
import SignedQuotesDialog from './SignedQuotesDialog.vue';

const router = useRouter();

const sales = ref<Sale[] | null>(null);
const error = ref('');
let turn = 0;
async function load(): Promise<void> {
  // Two actions close together: only the last response counts
  const mine = ++turn;
  error.value = '';
  try {
    const list = await api.get<Sale[]>('/sales');
    if (mine === turn) sales.value = list;
  } catch (e) {
    if (mine === turn) error.value = errorMessage(e);
  }
}
onMounted(load);
const { dialog, busy, act, dialogDone } = useSaleActions(() => Promise.all([load(), loadLeads()]));
/** A sale is saved as a whole: on a list that could not be reread, an action would erase the previous one */
const frozen = computed(() => busy.value || !!error.value);

/* ---- Arranged by what needs doing ------------------------------------------------------------------------------------- */
const inGroup = (group: DealGroup) => (sales.value ?? []).filter((sale) => groupOf(sale) === group);
const waiting = computed(() =>
  [
    { key: 'due' as const, title: tr('À encaisser') },
    { key: 'quoted' as const, title: tr('Devis sans réponse') },
    { key: 'signed' as const, title: tr('Devis signés à confirmer') },
    { key: 'todo' as const, title: tr('À faire') },
  ]
    .map((group) => ({ ...group, sales: inGroup(group.key).sort(byWait) }))
    .filter((group) => group.sales.length),
);
const closed = computed(() =>
  [
    { key: 'settled' as const, title: tr('Réglées') },
    { key: 'lost' as const, title: tr('Perdues') },
  ]
    .map((group) => ({ ...group, sales: inGroup(group.key) }))
    .filter((group) => group.sales.length),
);

const summary = computed(() => salesSummary(sales.value ?? [], localDay().slice(0, 7)));
const answer = computed(() => headline(summary.value.dueCents, inGroup('quoted').length));

/* ---- Record a sale from here ------------------------------------------------------------------------------------------- */
const picking = ref(false);
const signedQuotes = ref(false);
const withQuote = ref(false);
function startSale(quote = false): void {
  withQuote.value = quote;
  picking.value = true;
}
const buyer = ref<LeadSummary | null>(null);
function pick(lead: LeadSummary): void {
  picking.value = false;
  buyer.value = lead;
}
function sold(sale: Sale): void {
  buyer.value = null;
  notifySaleCreated(sale);
  void load();
}

/* ---- What is rarely used ------------------------------------------------------------------------------------------------ */
const seller = ref<QuoteSeller | null>(null);
const menu = computed<MenuItem[]>(() => [
  ...(isAdmin.value
    ? [
        {
          key: 'seller',
          label: tr('Mes coordonnées'),
          hint: tr('Imprimées sur tes devis'),
          icon: 'user' as const,
        },
        {
          key: 'products',
          label: tr('Ce que tu vends'),
          hint: tr('Tes produits et leurs prix'),
          icon: 'tag' as const,
        },
      ]
    : []),
  ...(sales.value?.length
    ? [{ key: 'export', label: tr('Exporter les ventes (CSV)'), icon: 'download' as const }]
    : []),
]);
async function onMenu(key: string): Promise<void> {
  if (key === 'products') await router.push('/settings/products');
  else if (key === 'export')
    Object.assign(document.createElement('a'), {
      href: '/api/sales/export.csv',
      download: '',
    }).click();
  else
    try {
      seller.value = await api.get<QuoteSeller>('/sales/seller');
    } catch (e) {
      toast(errorMessage(e), 'danger');
    }
}
function sellerSaved(): void {
  seller.value = null;
  toast(tr('Coordonnées enregistrées'));
}
</script>

<template>
  <SectionPage
    :title="tr('Ventes')"
    :text="sales?.length ? monthLine(summary) : undefined"
    :class="{ answered: sales?.length }"
  >
    <template v-if="sales?.length" #title
      ><h1>{{ answer }}</h1></template
    >
    <template #actions>
      <button v-if="sales?.length" type="button" class="btn primary" @click="startSale()">
        {{ tr('Noter une vente') }}
      </button>
      <button v-if="isAdmin" type="button" class="btn" @click="startSale(true)">
        {{ tr('Nouveau devis') }}
      </button>
      <button v-if="isAdmin" type="button" class="btn" @click="signedQuotes = true">
        {{ tr('Devis signés') }}
      </button>
      <UiMenu
        v-if="menu.length"
        :items="menu"
        icon="more"
        :aria-label="tr('Autres actions')"
        align="end"
        button-class="btn icon"
        @select="onMenu"
      />
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <div v-if="!sales && !error" class="stack" aria-busy="true">
      <span v-for="n in 4" :key="n" class="skeleton"></span>
    </div>
    <EmptyState
      v-else-if="sales && !sales.length"
      :title="tr('Rien de vendu pour l’instant')"
      :text="
        tr(
          'Dès qu’un client dit oui ou te demande un devis, note-le ici. Tu verras ce qu’il a payé, ce qu’il doit encore et qui relancer.',
        )
      "
    >
      <button type="button" class="btn primary" @click="startSale()">
        {{ tr('Noter une vente') }}
      </button>
    </EmptyState>
    <template v-else-if="sales">
      <section v-for="group in waiting" :key="group.key" class="group">
        <h2 class="section-title">{{ group.title }}</h2>
        <ul class="list-plain">
          <DealRow
            v-for="sale in group.sales"
            :key="sale.id"
            :sale="sale"
            :busy="frozen"
            @act="act($event, sale)"
          />
        </ul>
      </section>
      <Fold
        v-for="group in closed"
        :key="group.key"
        :title="group.title"
        :count="group.sales.length"
      >
        <ul class="list-plain">
          <DealRow
            v-for="sale in group.sales"
            :key="sale.id"
            :sale="sale"
            :busy="frozen"
            @act="act($event, sale)"
          />
        </ul>
      </Fold>
      <p class="muted small total">
        {{
          tr('Depuis le début : {collected} encaissés, {sold} vendus hors abonnements.', {
            collected: formatShortCents(summary.collectedCents),
            sold: formatShortCents(summary.soldCents),
          })
        }}
        {{ conversionLine(leads) }}
      </p>
    </template>

    <PickClientDialog v-if="picking" @pick="pick" @close="picking = false" />
    <SaleDialog
      v-if="buyer"
      :lead-id="buyer.id"
      :client-name="leadName(buyer)"
      :sale="null"
      :plan="buyer.salesPlan"
      :start-with-quote="withQuote"
      @saved="sold"
      @close="buyer = null"
    />
    <SaleDialogs v-if="dialog" v-bind="dialog" @done="dialogDone" @close="dialog = null" />
    <SignedQuotesDialog v-if="signedQuotes" @close="signedQuotes = false" />
    <SellerDialog v-if="seller" :seller="seller" @saved="sellerSaved" @close="seller = null" />
  </SectionPage>
</template>

<style scoped>
.group + .group {
  margin-top: var(--s8);
}

.skeleton {
  height: 52px;
  border-radius: var(--r);
}

.total {
  margin-top: var(--s8);
}

@media (max-width: 1100px) {
  /* The sentence across the full width, the buttons below */
  .answered :deep(.page-head) {
    flex-wrap: wrap;
  }

  .answered :deep(.page-head > .grow) {
    flex-basis: 100%;
  }
}
</style>
