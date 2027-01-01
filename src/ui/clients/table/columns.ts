/**
 * The table columns. Each field of each product is one: adding a field in Settings → Products is enough to read it and
 * fill it in here, client by client. Nothing is written for any particular product.
 */
import { z } from 'zod';

import { tr } from '../../../shared/i18n';
import type { Product, ProductField } from '../../../shared/sales';
import type { LeadSummary } from '../../../shared/types';
import {
  EVERY_FIELD,
  productFieldKey,
  readProductFieldKey,
  type ViewFilters,
} from '../../../shared/views';
import { kindLabel } from '../../../shared/trade';
import { moduleColumns } from '../../modules/registry';
import type { LeadColumn } from '../../modules/types';

/** A field to fill in, and the product that asks for it */
export interface Filling {
  product: Product;
  field: ProductField;
}
export interface Column {
  key: string;
  label: string;
  /** In pixels. Fixed, nothing moves when more rows arrive. The starting ones fit on a 1440 screen. */
  width: number;
  /** There as long as nothing was chosen; the others are added with “Columns” */
  usual: boolean;
  sort?: NonNullable<ViewFilters['sort']>['key'];
  /** A product's field: it is filled in within the cell */
  filling?: Filling;
}

const keyOf = (field: ProductField) => `field/${field.id}`;

/** All possible columns, in display order */
export function allColumns(
  products: readonly Product[],
  isAdmin: boolean,
  modules: readonly LeadColumn[] = [],
  /** A module scores the clients */
  scored = true,
): Column[] {
  return [
    { key: 'name', label: tr('Nom'), width: 296, usual: true, sort: 'name' },
    { key: 'step', label: tr('Étape'), width: 122, usual: true, sort: 'status' },
    { key: 'link', label: tr('Lien envoyé'), width: 112, usual: true },
    // Nothing in the catalog: nothing to sell them
    ...(products.length
      ? [{ key: 'plan', label: tr('À lui vendre'), width: 180, usual: false }]
      : []),
    ...products.flatMap((product) =>
      product.fields.map((field) => ({
        key: keyOf(field),
        label: field.label,
        width: 200,
        usual: false,
        filling: { product, field },
      })),
    ),
    { key: 'next', label: tr('À faire'), width: 186, usual: true, sort: 'next' },
    { key: 'website', label: tr('Site'), width: 152, usual: true },
    { key: 'city', label: tr('Ville'), width: 132, usual: true, sort: 'city' },
    ...(scored
      ? [{ key: 'score', label: tr('Score'), width: 78, usual: true, sort: 'score' as const }]
      : []),
    ...modules.map(({ key, label, width, usual = false, sort }) => ({
      key,
      label,
      width,
      usual,
      ...(sort ? { sort: key } : {}),
    })),
    { key: 'lastCall', label: tr('Dernier appel'), width: 132, usual: true, sort: 'lastCall' },
    { key: 'activity', label: tr('Type'), width: 96, usual: false, sort: 'activity' },
    { key: 'phone', label: tr('Téléphone'), width: 142, usual: false },
    { key: 'email', label: tr('E-mail'), width: 220, usual: false },
    { key: 'tags', label: tr('Étiquettes'), width: 180, usual: false },
    ...(isAdmin ? [{ key: 'owner', label: tr('Suivi par'), width: 132, usual: false }] : []),
  ];
}

/** The search is about a product: its fields show up on their own */
export function askedColumns(
  wanted: Pick<ViewFilters, 'products' | 'productFields'>,
  products: readonly Product[],
): string[] {
  const ids = [
    ...wanted.products,
    ...wanted.productFields.map((key) => readProductFieldKey(key).productId),
  ];
  return products.filter(({ id }) => ids.includes(id)).flatMap(({ fields }) => fields.map(keyOf));
}

/* ---- Shown or hidden ------------------------------------------------------------------------------------------------- */
/** What was chosen with “Columns”: shown (true) or hidden. A missing column follows `usual` and the search. */
export type Choices = Record<string, boolean>;
const ChoicesSchema = z.record(z.string(), z.boolean());

/** Rereads what the device kept. An unknown column stays there: its product is deleted, or not loaded yet. */
export function readChoices(text: string | null): Choices {
  try {
    return ChoicesSchema.parse(JSON.parse(text ?? '{}'));
  } catch {
    return {};
  }
}

const isNormal = ({ key, usual }: Column, asked: readonly string[]) => usual || asked.includes(key);
export const isShown = (column: Column, choices: Choices, asked: readonly string[]): boolean =>
  choices[column.key] ?? isNormal(column, asked);

/** Back to what it would be without a choice, a column is no longer one: it follows the search again */
export function choose(
  column: Column,
  shown: boolean,
  choices: Choices,
  asked: readonly string[],
): Choices {
  const next = { ...choices, [column.key]: shown };
  if (shown === isNormal(column, asked)) delete next[column.key];
  return next;
}

export function shownColumns(
  columns: readonly Column[],
  choices: Choices,
  asked: readonly string[],
): Column[] {
  const shown = columns.filter((column) => isShown(column, choices, asked));
  const isAlone = ({ label }: Column) => shown.filter((other) => other.label === label).length < 2;
  // Two products often have a field with the same name (“Link”): the product's own goes first
  return shown.map((column) =>
    !column.filling || isAlone(column)
      ? column
      : {
          ...column,
          label: tr('{product} : {field}', {
            product: column.filling.product.name,
            field: column.label,
          }),
        },
  );
}

/* ---- What a cell says ------------------------------------------------------------------------------------------------ */
/** A field's value; empty: to fill in; null: we don't sell them this product */
export function fieldValue(lead: LeadSummary, { product, field }: Filling): string | null {
  const plan = lead.salesPlan;
  if (!plan?.productIds.includes(product.id)) return null;
  return plan.values?.[field.id]?.trim() ?? '';
}

/** Cells that are only text */
export function textOf(key: string, lead: LeadSummary): string {
  switch (key) {
    case 'city':
      return lead.city ?? '';
    case 'score':
      return String(lead.fitScore ?? '');
    case 'activity':
      return lead.activity ? kindLabel(lead.activity) : '';
    case 'owner':
      return lead.assignedUserName ?? '';
    default:
      return moduleColumns.value.find((column) => column.key === key)?.text(lead) ?? '';
  }
}

/* ---- Filter from a field's header -------------------------------------------------------------------------------------- */
/** Keep only the clients where this field is filled in, or to fill in; chosen a second time, the filter goes away */
export function filterByField(
  { products, productFields }: Pick<ViewFilters, 'products' | 'productFields'>,
  { product, field }: Filling,
  filled: boolean,
): Pick<ViewFilters, 'products' | 'productFields'> {
  const wanted = productFieldKey({ productId: product.id, fieldId: field.id, filled });
  // A field is filled in or it isn't: the new choice replaces the other, and “all filled in”
  const rest = productFields.filter((key) => {
    const { productId, fieldId } = readProductFieldKey(key);
    return productId !== product.id || ![field.id, EVERY_FIELD].includes(fieldId);
  });
  if (productFields.includes(wanted)) return { products, productFields: rest };
  return {
    products: products.filter((id) => id !== product.id),
    productFields: [...rest, wanted],
  };
}
