<script setup lang="ts">
/** Une vente : à qui, quoi, combien, et le geste suivant sans changer de page */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import { SALE_STATUS_LABELS, saleTotals, type Sale } from '../../../shared/sales';
import { ago } from '../../clients/words';
import UiMenu from '../../components/ui/UiMenu.vue';
import { formatShortCents } from '../../format';
import { localDay, totalsText } from '../../sales';
import { isAdmin } from '../../session';
import { quoteUrl } from './actions';
import { groupOf, saleMenu, type SaleAction } from './deals';

const props = defineProps<{ sale: Sale; busy: boolean }>();
const emit = defineEmits<{ act: [action: SaleAction] }>();

const totals = computed(() => saleTotals(props.sale));
const menu = computed(() => saleMenu(props.sale, isAdmin.value));
const what = computed(() => props.sale.lines.map((line) => line.label).join(', '));
/** Sous ce qu'il doit : sur combien, et l'abonnement vendu avec */
const outOf = computed(() => {
  const { onceCents, paidOnceCents, dueCents, monthlyCents, yearlyCents } = totals.value;
  if (!dueCents) return '';
  return [
    paidOnceCents > 0 && tr('sur {onceCents}', { onceCents: formatShortCents(onceCents) }),
    monthlyCents + yearlyCents > 0 &&
      `+ ${totalsText({ onceCents: 0, monthlyCents, yearlyCents })}`,
  ]
    .filter(Boolean)
    .join(' ');
});

/** Le devis dont on attend la réponse */
const quote = computed(() =>
  ['quoted', 'signed'].includes(groupOf(props.sale)) ? props.sale.quotes[0] : undefined,
);
const expired = computed(
  () => !!quote.value && !quote.value.signedAt && quote.value.validUntil < localDay(),
);

/** Midi : le même jour dans tous les fuseaux */
const since = (day: string) => ago(`${day}T12:00`);
const story = computed(() => {
  const { status, soldOn } = props.sale;
  if (quote.value?.signedAt) return tr('PDF signé');
  if (quote.value)
    return expired.value
      ? tr('expiré {ago}', { ago: since(quote.value.validUntil) })
      : tr('fait {ago}', { ago: since(quote.value.issuedOn) });
  if (status === 'proposed') return tr('pas encore de devis');
  if (status === 'lost' || !soldOn) return SALE_STATUS_LABELS[status].toLowerCase();
  const sold = tr('vendu {ago}', { ago: since(soldOn) });
  return status === 'sold' ? sold : `${SALE_STATUS_LABELS[status].toLowerCase()}, ${sold}`;
});
</script>

<template>
  <li>
    <div class="deal">
      <div class="who">
        <RouterLink v-if="sale.leadId" :to="`/clients/${sale.leadId}/sales`" class="name">{{
          sale.clientName
        }}</RouterLink>
        <template v-else>
          <span class="name">{{ sale.clientName }}</span>
          <span class="muted small">{{ ` ${tr('client supprimé')}` }}</span>
        </template>
        <p class="muted small facts">
          <span class="ellipsis" :title="what">{{ `${what},` }}</span>
          <template v-if="quote">
            <a v-if="isAdmin" :href="quoteUrl(quote)" class="link" target="_blank" rel="noopener">{{
              tr('devis {number}', { number: quote.number })
            }}</a>
            <span v-else>{{ tr('devis {number}', { number: quote.number }) }}</span>
          </template>
          <span :class="{ 'danger-text': expired }">{{ story }}</span>
        </p>
      </div>
      <p class="amount num">
        <strong>{{
          totals.dueCents > 0 ? formatShortCents(totals.dueCents) : totalsText(totals)
        }}</strong>
        <span v-if="outOf" class="muted small">{{ outOf }}</span>
      </p>
      <button
        v-if="menu.next"
        type="button"
        class="btn sm next"
        :disabled="busy"
        @click="emit('act', menu.next.key)"
      >
        {{ menu.next.label }}
      </button>
      <div class="more">
        <UiMenu
          :items="menu.others"
          icon="more"
          :aria-label="tr('Autres actions pour {name}', { name: sale.clientName })"
          align="end"
          button-class="btn ghost icon sm"
          :disabled="busy"
          @select="emit('act', $event as SaleAction)"
        />
      </div>
    </div>
  </li>
</template>

<style scoped>
/* La ligne s'adapte à la place qu'elle a, pas à l'écran : la liste à gauche en prend une partie */
li {
  container-type: inline-size;
}

li + li {
  border-top: 1px solid var(--line-soft);
}

.deal {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(84px, max-content) 164px auto;
  gap: 0 var(--s3);
  align-items: center;
  min-height: 66px;
  padding: 11px 0;
}

.who {
  overflow-wrap: anywhere;
}

.name {
  position: relative;
  font-weight: 600;
}

a.name:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Une longue liste de produits se coupe, la date reste entière */
.facts {
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.3em;
}

.amount {
  display: grid;
  justify-items: end;
  text-align: right;
}

.next {
  grid-column: 3;
}

.more {
  grid-column: 4;
}

@container (max-width: 500px) {
  .deal {
    grid-template-columns: minmax(0, 1fr) fit-content(45%) auto;
    gap: 10px var(--s2);
  }

  .more {
    grid-row: 1;
    grid-column: 3;
  }

  .next {
    grid-row: 2;
    grid-column: 1 / -1;
    justify-self: start;
  }
}

@media (max-width: 860px) {
  /* Le nom se touche au pouce, sans recouvrir le lien du devis juste dessous */
  a.name::after {
    content: '';
    position: absolute;
    inset: -11px -8px;
  }

  .facts .link {
    position: relative;
  }
}
</style>
