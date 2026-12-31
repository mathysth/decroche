/** Les gestes sur une vente, les mêmes depuis Ventes et depuis la fiche d'un client */
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr } from '../../../shared/i18n';
import {
  isConcluded,
  type Sale,
  type SalePayment,
  type SaleQuote,
  type SaleStatus,
} from '../../../shared/sales';
import { api, errorMessage } from '../../api';
import { confirmAction, toast } from '../../feedback';
import { saleLinks } from '../../modules/registry';
import { localDay } from '../../sales';
import type { SaleAction } from './deals';

/** Ces trois gestes demandent une saisie : ils s'ouvrent dans SaleDialogs */
export type SaleDialogKind = 'edit' | 'payment' | 'quote';

export const quoteUrl = (quote: SaleQuote): string => `/api/sales/quotes/${quote.id}/pdf`;
export const quoteDownloadUrl = (quote: SaleQuote): string => `${quoteUrl(quote)}?download=1`;

export function notifySaleCreated(sale: Sale): void {
  const [quote] = sale.quotes;
  if (!quote) {
    toast(tr('Vente notée'));
    return;
  }
  toast(tr('Devis {number} créé', { number: quote.number }), 'ok', undefined, {
    label: tr('Télécharger le PDF'),
    run: () => {
      Object.assign(document.createElement('a'), {
        href: quoteDownloadUrl(quote),
        download: '',
      }).click();
    },
  });
}

function openQuote({ quotes: [quote] }: Sale): void {
  if (quote) window.open(quoteUrl(quote), '_blank', 'noopener');
}

function save(sale: Sale, change: Partial<Pick<Sale, 'status' | 'soldOn'>> = {}): Promise<Sale> {
  const { status, soldOn, depositPercent, lines, notes } = { ...sale, ...change };
  return api.put<Sale>(`/sales/${sale.id}`, { status, soldOn, depositPercent, lines, notes });
}

/** `changed` relit les ventes affichées */
export function useSaleActions(changed: () => unknown) {
  const router = useRouter();
  const route = useRoute();
  const dialog = ref<{ kind: SaleDialogKind; sale: Sale } | null>(null);
  /** Rien ne part tant que les ventes ne sont pas relues : une vente s'enregistre en entier, l'ancienne écraserait tout */
  const busy = ref(false);

  /** Fait le geste et le dit ; `undo` revient en arrière depuis le message */
  async function run(
    action: () => Promise<unknown>,
    done: string,
    undo?: () => Promise<unknown>,
  ): Promise<void> {
    busy.value = true;
    try {
      await action();
      await changed();
      toast(
        done,
        'ok',
        undefined,
        undo && { label: tr('Annuler'), run: () => void run(undo, tr('C’est annulé')) },
      );
    } catch (error) {
      toast(errorMessage(error), 'danger');
    } finally {
      busy.value = false;
    }
  }

  function setStatus(sale: Sale, status: SaleStatus, done: string): Promise<void> {
    const soldOn = isConcluded(status) ? (sale.soldOn ?? localDay()) : null;
    return run(
      () => save(sale, { status, soldOn }),
      done,
      () => save(sale),
    );
  }

  async function remove(sale: Sale): Promise<void> {
    const sure = await confirmAction({
      title: tr('Supprimer cette vente ?'),
      message: tr(
        'Ses paiements et les documents attachés à cette vente seront supprimés. Les devis et leurs PDF signés seront conservés.',
      ),
      confirmLabel: tr('Supprimer'),
      danger: true,
    });
    if (sure) await run(() => api.delete(`/sales/${sale.id}`), tr('Vente supprimée'));
  }

  function removePayment(sale: Sale, { id, ...payment }: SalePayment): Promise<void> {
    return run(
      () => api.delete(`/sales/${sale.id}/payments/${id}`),
      tr('Paiement supprimé'),
      () => api.post(`/sales/${sale.id}/payments`, payment),
    );
  }

  async function act(action: SaleAction, sale: Sale): Promise<void> {
    switch (action) {
      case 'accept': {
        const [quote] = sale.quotes;
        return quote
          ? run(
              () => api.post(`/sales/${sale.id}/accept-quote`, { quoteId: quote.id }),
              tr('Marqué accepté'),
              () => save(sale),
            )
          : setStatus(sale, 'sold', tr('Marqué accepté'));
      }
      case 'deliver':
        return setStatus(sale, 'delivered', tr('Marqué livré'));
      case 'lose':
        return setStatus(sale, 'lost', tr('Marqué perdu'));
      case 'remove':
        return remove(sale);
      case 'openQuote':
        return openQuote(sale);
      case 'edit':
      case 'payment':
      case 'quote':
        dialog.value = { kind: action as SaleDialogKind, sale };
        return;
      default: {
        const link = saleLinks(sale).find(({ key }) => key === action);
        const from = route.path.startsWith('/clients/') ? 'client' : 'deals';
        if (link) await router.push({ path: link.to, query: { from } });
      }
    }
  }

  async function refresh(): Promise<void> {
    busy.value = true;
    try {
      await changed();
    } finally {
      busy.value = false;
    }
  }

  /** Une fenêtre vient d'enregistrer `sale` */
  function dialogDone(kind: SaleDialogKind, sale: Sale): void {
    dialog.value = null;
    void refresh();
    if (kind === 'edit') toast(tr('Vente enregistrée'));
    else if (kind === 'quote') notifySaleCreated(sale);
    else if (kind === 'payment') {
      // Celui qu'on vient de noter a le plus grand numéro, quelle que soit sa date
      const id = Math.max(...sale.payments.map((payment) => payment.id));
      toast(tr('Paiement noté'), 'ok', undefined, {
        label: tr('Annuler'),
        run: () =>
          void run(() => api.delete(`/sales/${sale.id}/payments/${id}`), tr('C’est annulé')),
      });
    }
  }

  return { dialog, busy, act, removePayment, dialogDone };
}
