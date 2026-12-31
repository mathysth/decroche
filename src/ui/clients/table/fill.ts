/**
 * Écrire dans le tableau : ce qu'on vend à un client, et les champs de ces produits. Ce qu'on tape s'affiche tout
 * de suite et s'enregistre derrière, pendant qu'on remplit le client suivant. Refusé par le serveur, le texte reste dans
 * la cellule avec la raison : rien n'est perdu.
 */
import { ref, shallowReactive } from 'vue';

import { tr } from '../../../shared/i18n';
import type { Product, SalesPlan } from '../../../shared/sales';
import type { LeadDetail, LeadSummary } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { toast } from '../../feedback';
import { leadName, leads, upsertLead } from '../../leads';
import { keepInView } from '../board/in-view';
import type { Filling } from './columns';

/* ---- Enregistrer ----------------------------------------------------------------------------------------------------- */
/** Un à la fois : chaque réponse contient tout le client, une ancienne ne doit pas effacer la suivante */
let queue: Promise<void> = Promise.resolve();
function enqueue(lead: LeadSummary, write: () => Promise<void>): void {
  keepInView(lead.id);
  queue = queue.then(write);
}
/** Relu au moment d'écrire : ce qu'on lui vend a pu changer pendant l'attente */
const planOf = (id: number): SalesPlan =>
  leads.value.find((lead) => lead.id === id)?.salesPlan ?? { productIds: [] };
/** `values` : seulement les champs qui changent, le serveur garde les autres */
async function save(id: number, plan: SalesPlan): Promise<void> {
  upsertLead(await api.put<LeadDetail>(`/leads/${id}/sales-plan`, plan));
}
/** La cellule est peut-être déjà loin : le refus se dit en bas de l'écran. Rend la raison, à écrire aussi dessous. */
function refuse(lead: LeadSummary, error: unknown): string {
  const reason =
    error instanceof ApiError ? error.message : tr('Le serveur ne répond pas. Réessaie.');
  toast(tr('Pas enregistré pour {name}. {reason}', { name: leadName(lead), reason }), 'danger');
  return reason;
}

/* ---- Ce qu'on lui vend ------------------------------------------------------------------------------------------------ */
/** Décoché, un produit part avec ce qu'on avait rempli pour lui : « Annuler » remet les deux */
export function setProduct(
  lead: LeadSummary,
  product: Product,
  sold: boolean,
  values: SalesPlan['values'] = {},
): void {
  enqueue(lead, async () => {
    const before = planOf(lead.id);
    const others = before.productIds.filter((id) => id !== product.id);
    try {
      await save(lead.id, { productIds: sold ? [...others, product.id] : others, values });
    } catch (error) {
      refuse(lead, error);
      return;
    }
    if (sold) return;
    const filled = Object.entries(before.values ?? {}).filter(([id]) =>
      product.fields.some((field) => field.id === id),
    );
    toast(
      tr('Tu ne proposes plus « {product} » à {name}', {
        product: product.name,
        name: leadName(lead),
      }),
      'ok',
      undefined,
      {
        label: tr('Annuler'),
        run: () => setProduct(lead, product, true, Object.fromEntries(filled)),
      },
    );
  });
}

/* ---- Un champ ----------------------------------------------------------------------------------------------------------- */
export const cellOf = (lead: LeadSummary, { field }: Filling) => `${lead.id}/${field.id}`;
/** Cellule où l'on écrit */
export const editing = ref('');

/** Tapé et pas encore enregistré ; `error` : pourquoi ça n'a pas marché */
interface Typed {
  value: string;
  error: string;
}
const typed = shallowReactive(new Map<string, Typed>());
export const typedIn = (cell: string) => typed.get(cell);
export function forgetTyped(cell: string): void {
  typed.delete(cell);
}

export function fill(lead: LeadSummary, filling: Filling, value: string): void {
  const { product, field } = filling;
  const cell = cellOf(lead, filling);
  const entry: Typed = { value, error: '' };
  typed.set(cell, entry);
  enqueue(lead, async () => {
    const { productIds } = planOf(lead.id);
    let error = '';
    try {
      // Ce produit a pu être décoché entre-temps : il n'y a plus rien à remplir
      if (productIds.includes(product.id))
        await save(lead.id, { productIds, values: { [field.id]: value } });
    } catch (reason) {
      error = refuse(lead, reason);
    }
    // On a retapé autre chose pendant l'enregistrement : la cellule attend le suivant
    if (typed.get(cell) !== entry) return;
    if (error) typed.set(cell, { value, error });
    else typed.delete(cell);
  });
}
