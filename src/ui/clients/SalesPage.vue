<script setup lang="ts">
/** Ses ventes : ce qu'il a acheté, ce qu'il doit encore, ses devis */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr } from '../../shared/i18n';
import { salesPlanText, type Sale } from '../../shared/sales';
import type { LeadDetail } from '../../shared/types';
import { api, errorMessage } from '../api';
import EmptyState from '../components/EmptyState.vue';
import { useLead } from '../components/panel/context';
import SaleCard from '../components/sales/SaleCard.vue';
import SaleDialog from '../components/sales/SaleDialog.vue';
import { notifySaleCreated } from '../sales/deals/actions';
import { isAdmin } from '../session';
import PaneHead from '../layout/PaneHead.vue';
import { leadName } from '../leads';
import { loadProducts, products } from '../products';
import { quoteClientOf } from '../sales/deals/quote-client';
import { soldText } from './record/sold';

const route = useRoute();
const router = useRouter();
const { reload, ...ctx } = useLead();
const lead = computed(() => ctx.lead.value as LeadDetail);

const sales = ref<Sale[] | null>(null);
const error = ref('');
let turn = 0;
async function load(): Promise<void> {
  // Deux gestes rapprochés : seule la dernière réponse compte
  const mine = ++turn;
  error.value = '';
  try {
    const list = await api.get<Sale[]>(`/sales?leadId=${lead.value.id}`);
    if (mine === turn) sales.value = list;
  } catch (e) {
    if (mine === turn) error.value = errorMessage(e);
  }
}

void load();

const creating = ref(false);
const withQuote = ref(false);
/** Les produits d'abord : la vente s'ouvre remplie avec ce qu'on comptait lui vendre */
async function open(quote = false): Promise<void> {
  withQuote.value = quote;
  if (!products.value.length) await loadProducts().catch(() => undefined);
  creating.value = true;
}
/** Une vente gagnée ou un paiement change aussi où on en est avec lui */
function refresh(): void {
  void load();
  void reload();
}
function sold(sale: Sale): void {
  creating.value = false;
  notifySaleCreated(sale);
  refresh();
}

/** `?new=1`, quand il vient de dire oui */
watch(
  () => route.query.new,
  async (wanted) => {
    if (wanted === undefined) return;
    await open();
    const { new: _, ...query } = route.query;
    await router.replace({ query });
  },
  { immediate: true },
);

const plan = computed(() => {
  const { salesPlan } = lead.value;
  return salesPlan ? salesPlanText(salesPlan, products.value) : '';
});
</script>

<template>
  <div class="frame">
    <PaneHead
      always
      :back="`/clients/${lead.id}`"
      :back-label="tr('Revenir à l’établissement')"
      :title="tr('Ses ventes')"
      :text="leadName(lead)"
    >
      <template #actions>
        <button v-if="sales?.length" type="button" class="btn primary" @click="open()">
          {{ tr('Noter une vente') }}
        </button>
        <button v-if="isAdmin" type="button" class="btn" @click="open(true)">
          {{ tr('Nouveau devis') }}
        </button>
      </template>
    </PaneHead>

    <div class="scroll">
      <div class="flow">
        <p v-if="error" class="notice danger" role="alert">
          <span class="grow">{{ error }}</span>
          <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
        </p>
        <div v-if="!sales && !error" class="stack" aria-busy="true">
          <span v-for="n in 2" :key="n" class="skeleton"></span>
        </div>
        <EmptyState
          v-else-if="sales && !sales.length"
          :title="tr('Rien de vendu pour l’instant')"
          :text="
            plan
              ? tr(
                  'Tu comptes lui vendre : {plan}. Dès qu’il dit oui ou te demande un devis, note-le ici.',
                  { plan },
                )
              : tr(
                  'Dès qu’il dit oui ou te demande un devis, note-le ici. Tu verras ce qu’il a payé et ce qu’il doit encore.',
                )
          "
        >
          <button type="button" class="btn primary" @click="open()">
            {{ tr('Noter une vente') }}
          </button>
        </EmptyState>
        <template v-else-if="sales">
          <p class="sum">{{ soldText(sales) }}</p>
          <SaleCard
            v-for="sale in sales"
            :key="sale.id"
            :sale="sale"
            :client="quoteClientOf(lead)"
            @changed="refresh"
          />
        </template>
      </div>
    </div>

    <SaleDialog
      v-if="creating"
      :lead-id="lead.id"
      :sale="null"
      :plan="lead.salesPlan"
      :start-with-quote="withQuote"
      @saved="sold"
      @close="creating = false"
    />
  </div>
</template>

<style scoped>
.frame {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.skeleton {
  height: 140px;
  border-radius: var(--r-lg);
}

.notice {
  margin-bottom: var(--s4);
}

.sum {
  margin-bottom: var(--s5);
  font-size: var(--fs-18);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
