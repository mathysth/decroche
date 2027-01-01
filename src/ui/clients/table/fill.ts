/**
 * Writing in the table: what we sell to a client, and those products' fields. What you type shows right away and is
 * saved behind the scenes, while you fill in the next client. Refused by the server, the text stays in the cell with
 * the reason: nothing is lost.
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

/* ---- Save ------------------------------------------------------------------------------------------------------------ */
/** One at a time: each response contains the whole client, an old one must not erase the next */
let queue: Promise<void> = Promise.resolve();
function enqueue(lead: LeadSummary, write: () => Promise<void>): void {
  keepInView(lead.id);
  queue = queue.then(write);
}
/** Reread at write time: what we sell them may have changed while waiting */
const planOf = (id: number): SalesPlan =>
  leads.value.find((lead) => lead.id === id)?.salesPlan ?? { productIds: [] };
/** `values`: only the fields that change, the server keeps the others */
async function save(id: number, plan: SalesPlan): Promise<void> {
  upsertLead(await api.put<LeadDetail>(`/leads/${id}/sales-plan`, plan));
}
/**
 * The cell may already be far away: the refusal is said at the bottom of the screen. Returns the reason, to be written
 * underneath too.
 */
function refuse(lead: LeadSummary, error: unknown): string {
  const reason =
    error instanceof ApiError ? error.message : tr('The server isn’t answering. Try again.');
  toast(tr('Not saved for {name}. {reason}', { name: leadName(lead), reason }), 'danger');
  return reason;
}

/* ---- What we sell them ------------------------------------------------------------------------------------------------ */
/** Unchecked, a product goes along with what had been filled in for it: “Undo” restores both */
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
      tr('You’re no longer selling “{product}” to {name}', {
        product: product.name,
        name: leadName(lead),
      }),
      'ok',
      undefined,
      {
        label: tr('Cancel'),
        run: () => setProduct(lead, product, true, Object.fromEntries(filled)),
      },
    );
  });
}

/* ---- A field ------------------------------------------------------------------------------------------------------------ */
export const cellOf = (lead: LeadSummary, { field }: Filling) => `${lead.id}/${field.id}`;
/** Cell being typed in */
export const editing = ref('');

/** Typed and not saved yet; `error`: why it didn't work */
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
      // This product may have been unchecked in the meantime: there's nothing left to fill in
      if (productIds.includes(product.id))
        await save(lead.id, { productIds, values: { [field.id]: value } });
    } catch (reason) {
      error = refuse(lead, reason);
    }
    // Something else was typed during the save: the cell waits for the next one
    if (typed.get(cell) !== entry) return;
    if (error) typed.set(cell, { value, error });
    else typed.delete(cell);
  });
}
