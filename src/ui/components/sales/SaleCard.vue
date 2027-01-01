<script setup lang="ts">
/** A sale on a client's record: what is sold, what they paid, their quotes */
import { computed, onUnmounted, watch } from 'vue';

import { tr } from '../../../shared/i18n';
import {
  isConcluded,
  lineTotals,
  SALE_STATUS_LABELS,
  saleTotals,
  type QuoteClient,
  type Sale,
} from '../../../shared/sales';
import { formatDate, formatShortCents } from '../../format';
import { slotComponents } from '../../modules/registry';
import { leftText, SALE_STATUS_DOTS, totalsText } from '../../sales';
import { quoteDownloadUrl, quoteUrl, useSaleActions } from '../../sales/deals/actions';
import { saleMenu, type SaleAction } from '../../sales/deals/deals';
import SaleDialogs from '../../sales/deals/SaleDialogs.vue';
import { isAdmin } from '../../session';
import Icon from '../Icon.vue';
import SignedPdf from './SignedPdf.vue';
import RichTextView from '../ui/RichTextView.vue';
import UiMenu from '../ui/UiMenu.vue';

const props = defineProps<{ sale: Sale; client: QuoteClient }>();
const emit = defineEmits<{ changed: [] }>();

/**
 * The reloaded sale arrives through the prop; if deleted, its card disappears. Until then, an action would start again
 * from the old one.
 */
let refreshed: (() => void) | undefined;
watch(
  () => props.sale,
  () => refreshed?.(),
);
onUnmounted(() => refreshed?.());
const { dialog, busy, act, removePayment, dialogDone } = useSaleActions(() => {
  emit('changed');
  return new Promise<void>((resolve) => {
    refreshed = resolve;
  });
});
const totals = computed(() => saleTotals(props.sale));
const menu = computed(() => saleMenu(props.sale, isAdmin.value));
</script>

<template>
  <section class="card">
    <div class="head">
      <p class="grow">
        <span class="status-dot" :style="{ background: SALE_STATUS_DOTS[sale.status] }"></span>
        <strong>{{ SALE_STATUS_LABELS[sale.status] }}</strong>
        <span v-if="sale.soldOn" class="muted small">{{
          tr('le {soldOn}', { soldOn: formatDate(sale.soldOn) })
        }}</span>
        <span v-if="sale.userName" class="muted small">{{
          tr('par {userName}', { userName: sale.userName })
        }}</span>
      </p>
      <button
        v-if="menu.next"
        type="button"
        class="btn sm"
        :disabled="busy"
        @click="act(menu.next.key, sale)"
      >
        {{ menu.next.label }}
      </button>
      <UiMenu
        :items="menu.others"
        icon="more"
        :aria-label="tr('Autres actions sur cette vente')"
        align="end"
        button-class="btn ghost icon sm"
        :disabled="busy"
        @select="act($event as SaleAction, sale)"
      />
    </div>

    <ul class="list-plain">
      <li v-for="(line, index) in sale.lines" :key="index">
        <div class="grow">
          {{ line.label }}
          <RichTextView
            v-if="line.description"
            class="muted small text"
            :value="line.description"
          />
        </div>
        <strong class="num">{{ totalsText(lineTotals([line])) }}</strong>
      </li>
    </ul>
    <RichTextView v-if="sale.notes" class="muted small text notes" :value="sale.notes" />

    <template v-if="sale.payments.length || (isConcluded(sale.status) && totals.onceCents > 0)">
      <h3>{{ tr('Paiements reçus') }}</h3>
      <p v-if="isConcluded(sale.status) && totals.onceCents > 0" class="muted">
        {{ leftText(totals) }}
      </p>
      <ul class="list-plain">
        <li v-for="payment in sale.payments" :key="payment.id">
          <span class="grow">
            {{ formatDate(payment.paidOn) }}
            <span v-if="payment.recurring || payment.note" class="muted small">{{
              [payment.recurring ? tr('Abonnement') : null, payment.note].filter(Boolean).join(', ')
            }}</span>
          </span>
          <strong class="num">{{ formatShortCents(payment.amountCents) }}</strong>
          <button
            v-if="isAdmin"
            type="button"
            class="btn ghost icon sm"
            :aria-label="
              tr('Supprimer le paiement de {amount}', {
                amount: formatShortCents(payment.amountCents),
              })
            "
            :title="tr('Supprimer')"
            :disabled="busy"
            @click="removePayment(sale, payment)"
          >
            <Icon name="trash" :size="16" />
          </button>
        </li>
      </ul>
    </template>

    <component
      :is="slot.view"
      v-for="slot in slotComponents('sale-card')"
      :key="slot.id"
      :sale="sale"
      :busy="busy"
      @changed="emit('changed')"
    />

    <template v-if="isAdmin && sale.quotes.length">
      <h3>{{ tr('Devis') }}</h3>
      <ul class="list-plain">
        <li v-for="(quote, index) in sale.quotes" :key="quote.id" class="quote-row">
          <span class="grow">
            <a :href="quoteUrl(quote)" class="link" target="_blank" rel="noopener">{{
              quote.number
            }}</a>
            <span class="muted small">{{
              tr('du {issuedOn}, valable jusqu’au {validUntil}', {
                issuedOn: formatDate(quote.issuedOn),
                validUntil: formatDate(quote.validUntil),
              })
            }}</span>
          </span>
          <button
            v-if="index === 0"
            type="button"
            class="btn ghost sm"
            :disabled="busy"
            @click="act('quote', sale)"
          >
            {{ tr('Modifier le devis') }}
          </button>
          <a class="btn sm" :href="quoteDownloadUrl(quote)" download>{{
            tr('Télécharger le PDF')
          }}</a>
          <SignedPdf
            :endpoint="`/sales/quotes/${quote.id}/signed`"
            :signed-at="quote.signedAt"
            @uploaded="emit('changed')"
          />
        </li>
      </ul>
    </template>

    <SaleDialogs
      v-if="dialog"
      v-bind="dialog"
      :client="client"
      @done="dialogDone"
      @close="dialog = null"
    />
  </section>
</template>

<style scoped>
.quote-row {
  flex-wrap: wrap;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2);
  margin-bottom: var(--s2);
}

.head p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px var(--s2);
}

li {
  display: flex;
  align-items: center;
  gap: var(--s3);
  min-height: 42px;
  padding: 6px 0;
}

li + li {
  border-top: 1px solid var(--line);
}

li .grow {
  overflow-wrap: anywhere;
}

li .small {
  margin-left: 6px;
}

.text {
  white-space: pre-line;
}

li .text {
  display: block;
  margin-left: 0;
}

.notes {
  margin-top: var(--s2);
}

h3 {
  margin: var(--s5) 0 2px;
}

@media (max-width: 860px) {
  /* A quote opens with the thumb */
  li a {
    padding-block: 11px;
  }
}
</style>
