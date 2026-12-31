/**
 * Les colonnes du tableau. Chaque champ de chaque produit en est une : ajouter un champ dans Réglages → Produits
 * suffit pour le lire et le remplir ici, client par client. Rien n'est écrit pour un produit en particulier.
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

/** Un champ à remplir, et le produit qui le demande */
export interface Filling {
  product: Product;
  field: ProductField;
}
export interface Column {
  key: string;
  label: string;
  /** En pixels. Fixe, rien ne bouge quand la suite arrive. Celles de départ tiennent sur un écran de 1440. */
  width: number;
  /** Là tant qu'on n'a rien choisi ; les autres s'ajoutent avec « Colonnes » */
  usual: boolean;
  sort?: NonNullable<ViewFilters['sort']>['key'];
  /** Le champ d'un produit : il se remplit dans la cellule */
  filling?: Filling;
}

const keyOf = (field: ProductField) => `field/${field.id}`;

/** Toutes les colonnes possibles, dans l'ordre où elles s'affichent */
export function allColumns(
  products: readonly Product[],
  isAdmin: boolean,
  modules: readonly LeadColumn[] = [],
  /** Un module note les clients */
  scored = true,
): Column[] {
  return [
    { key: 'name', label: tr('Nom'), width: 296, usual: true, sort: 'name' },
    { key: 'step', label: tr('Étape'), width: 122, usual: true, sort: 'status' },
    { key: 'link', label: tr('Lien envoyé'), width: 112, usual: true },
    // Rien au catalogue : rien à lui vendre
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

/** La recherche porte sur un produit : ses champs se montrent tout seuls */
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

/* ---- Montrées ou cachées --------------------------------------------------------------------------------------------- */
/** Ce qu'on a choisi avec « Colonnes » : montrée (vrai) ou cachée. Une colonne absente suit `usual` et la recherche. */
export type Choices = Record<string, boolean>;
const ChoicesSchema = z.record(z.string(), z.boolean());

/** Relit ce que l'appareil a gardé. Une colonne inconnue y reste : son produit est supprimé, ou pas encore chargé. */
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

/** Revenue à ce qu'elle serait sans choix, une colonne n'en est plus un : elle suit de nouveau la recherche */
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
  // Deux produits ont souvent un champ du même nom (« Lien ») : celui du produit passe devant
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

/* ---- Ce que dit une cellule ------------------------------------------------------------------------------------------ */
/** La valeur d'un champ ; vide : à remplir ; null : on ne lui vend pas ce produit */
export function fieldValue(lead: LeadSummary, { product, field }: Filling): string | null {
  const plan = lead.salesPlan;
  if (!plan?.productIds.includes(product.id)) return null;
  return plan.values?.[field.id]?.trim() ?? '';
}

/** Les cellules qui ne sont que du texte */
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

/* ---- Filtrer depuis l'en-tête d'un champ ------------------------------------------------------------------------------- */
/** Ne garder que les clients où ce champ est rempli, ou à remplir ; choisi une deuxième fois, le filtre part */
export function filterByField(
  { products, productFields }: Pick<ViewFilters, 'products' | 'productFields'>,
  { product, field }: Filling,
  filled: boolean,
): Pick<ViewFilters, 'products' | 'productFields'> {
  const wanted = productFieldKey({ productId: product.id, fieldId: field.id, filled });
  // Un champ est rempli ou ne l'est pas : le nouveau choix remplace l'autre, et « tout rempli »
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
