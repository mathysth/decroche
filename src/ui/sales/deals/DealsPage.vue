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
    { key: 'due' as const, title: tr('To collect') },
    { key: 'quoted' as const, title: tr('Quotes waiting for an answer') },
    { key: 'signed' as const, title: tr('Signed quotes awaiting confirmation') },
    { key: 'todo' as const, title: tr('To do') },
  ]
    .map((group) => ({ ...group, sales: inGroup(group.key).sort(byWait) }))
    .filter((group) => group.sales.length),
);
const closed = computed(() =>
  [
    { key: 'settled' as const, title: tr('Settled') },
    { key: 'lost' as const, title: tr('Lost sales') },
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
          label: tr('My details'),
          hint: tr('Printed on your quotes'),
          icon: 'user' as const,
        },
        {
          key: 'products',
          label: tr('What you sell'),
          hint: tr('Your products and their prices'),
          icon: 'tag' as const,
        },
      ]
    : []),
  ...(sales.value?.length
    ? [{ key: 'export', label: tr('Export sales (CSV)'), icon: 'download' as const }]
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
  toast(tr('Details saved'));
}
</script>

<template>
  <SectionPage
    :title="tr('Sales')"
    :text="sales?.length ? monthLine(summary) : undefined"
    :class="{ answered: sales?.length }"
  >
    <template v-if="sales?.length" #title
      ><h1>{{ answer }}</h1></template
    >
    <template #actions>
      <button v-if="sales?.length" type="button" class="btn primary" @click="startSale()">
        {{ tr('Record a sale') }}
      </button>
      <button v-if="isAdmin" type="button" class="btn" @click="startSale(true)">
        {{ tr('New quote') }}
      </button>
      <button v-if="isAdmin" type="button" class="btn" @click="signedQuotes = true">
        {{ tr('Signed quotes') }}
      </button>
      <UiMenu
        v-if="menu.length"
        :items="menu"
        icon="more"
        :aria-label="tr('More actions')"
        align="end"
        button-class="btn icon"
        @select="onMenu"
      />
    </template>

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Try again') }}</button>
    </p>
    <div v-if="!sales && !error" class="stack" aria-busy="true">
      <span v-for="n in 4" :key="n" class="skeleton"></span>
    </div>
    <EmptyState
      v-else-if="sales && !sales.length"
      :title="tr('Nothing sold yet')"
      :text="
        tr(
          'As soon as a client says yes or asks for a quote, record it here. You’ll see what they’ve paid, what they still owe and who to chase.',
        )
      "
    >
      <button type="button" class="btn primary" @click="startSale()">
        {{ tr('Record a sale') }}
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
          tr('Since the start: {collected} collected, {sold} sold excluding subscriptions.', {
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
