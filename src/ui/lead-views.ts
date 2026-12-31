/**
 * Vues enregistrées de la page Clients : chargement, filtres d'une vue appliqués à un prospect, nombre de
 * prospects par vue.
 */
import { ref } from 'vue';

import { everOpened } from '../shared/email-tracking';
import { tr } from '../shared/i18n';
import type { SalesPlan } from '../shared/sales';
import { statusesOf } from '../shared/statuses';
import type { LeadSummary } from '../shared/types';
import {
  EMPTY_FILTERS,
  EVERY_FIELD,
  hasExclusions,
  readProductFieldKey,
  type Excluded,
  type LeadView,
  type ViewFilters,
  UNKNOWN_ACTIVITY,
} from '../shared/views';
import { api } from './api';
import { hostOf, sourceKind } from './leads';
import { moduleFilters } from './modules/registry';
import { products } from './products';
import { hasCallback, hasEmailTodo, inSegment } from './stages';

export const views = ref<LeadView[]>([]);
export const viewsLoaded = ref(false);

/** Une liste triée par un module éteint montrerait tout le monde : elle attend son retour */
export const isUsable = ({ filters }: LeadView): boolean =>
  Object.entries(filters.modules).every(
    ([id, values]) => !values.length || moduleFilters.value.some((filter) => filter.id === id),
  );

export async function loadViews(): Promise<void> {
  views.value = await api.get<LeadView[]>('/views');
  viewsLoaded.value = true;
}

export const activityOf = (lead: LeadSummary): string => lead.activity ?? UNKNOWN_ACTIVITY;
export const cityOf = (lead: LeadSummary): string => (lead.city ?? '').trim() || '—';
export const assignedOf = (lead: LeadSummary): string =>
  lead.assignedUserId === null ? 'none' : String(lead.assignedUserId);

/** Pages chez un réseau social ou un hébergeur : pas un site à lui */
const NOT_A_WEBSITE =
  /(^|\.)(facebook\.com|fb\.com|instagram\.com|linktr\.ee|linkedin\.com|tiktok\.com|youtube\.com|x\.com|twitter\.com|google\.com)$/;
/** A un site internet */
export function hasOwnWebsite(lead: Pick<LeadSummary, 'website'>): boolean {
  const host = hostOf(lead.website);
  return !!host && !NOT_A_WEBSITE.test(host.toLowerCase());
}

/** On lui vend ce produit, et ce champ est rempli (ou pas encore) */
export function hasProductField(plan: SalesPlan | null, key: string): boolean {
  const { productId, fieldId, filled } = readProductFieldKey(key);
  if (!plan?.productIds.includes(productId)) return false;
  const isFilled = (id: string) => !!plan.values?.[id]?.trim();
  if (fieldId !== EVERY_FIELD) return isFilled(fieldId) === filled;
  const fields = products.value.find((product) => product.id === productId)?.fields ?? [];
  return fields.every((field) => isFilled(field.id)) === filled;
}

/** « avec lien du site », « à compléter » : le champ garde son nom de la page Produits ; undefined s'il a été retiré */
export function productFieldState(
  fields: readonly { id: string; label: string }[],
  key: string,
): string | undefined {
  const { fieldId, filled } = readProductFieldKey(key);
  if (fieldId === EVERY_FIELD) return filled ? tr('tout rempli') : tr('à compléter');
  const label = fields.find((item) => item.id === fieldId)?.label;
  if (!label) return undefined;
  // « URL » reste « URL »
  const field = /^\p{Lu}(?!\p{Lu})/u.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
  return filled ? tr('avec {field}', { field }) : tr('sans {field}', { field });
}

/**
 * On lui vend l'un de ces produits ; pour un produit trié par ses champs, il les faut tous comme demandé, même si le
 * produit est aussi choisi en entier.
 */
function isSold(plan: SalesPlan | null, { products: whole, productFields }: ViewFilters): boolean {
  const productOf = (key: string) => readProductFieldKey(key).productId;
  const sorted = new Set(productFields.map(productOf));
  if (plan?.productIds.some((id) => whole.includes(id) && !sorted.has(id))) return true;
  return [...sorted].some((id) =>
    productFields.every((key) => productOf(key) !== id || hasProductField(plan, key)),
  );
}

/** A-t-il au moins une des valeurs à écarter ? Chacune se lit comme le filtre du même nom. */
function isExcluded(lead: LeadSummary, excluded: Excluded, now: Date): boolean {
  if (!hasExclusions(excluded)) return false;
  const has = (only: Partial<ViewFilters>) => matchesView(lead, { ...EMPTY_FILTERS, ...only }, now);
  const { segments, todos, opened, productFields, modules, ...lists } = excluded;
  return (
    Object.entries(lists).some(([key, values]) => values.length > 0 && has({ [key]: values })) ||
    Object.entries(modules).some(
      ([id, values]) =>
        values.length > 0 &&
        moduleFilters.value.some((filter) => filter.id === id) &&
        has({ modules: { [id]: values } }),
    ) ||
    segments.some((segment) => has({ segment })) ||
    todos.some((todo) => has({ todos: [todo] })) ||
    opened.some((state) => has({ opened: state })) ||
    productFields.some((key) => has({ productFields: [key] }))
  );
}

/** Le prospect entre-t-il dans les filtres de la vue ? (un filtre vide ne filtre pas) */
export function matchesView(lead: LeadSummary, filters: ViewFilters, now = new Date()): boolean {
  if (filters.segment && !inSegment(lead, filters.segment, now)) return false;
  if (filters.todos.includes('callback') && !hasCallback(lead, now)) return false;
  if (filters.todos.includes('email') && !hasEmailTodo(lead, now)) return false;
  if (filters.todos.includes('meeting') && !lead.meetings.length) return false;
  if (filters.link && !!lead.linkSentAt !== (filters.link === 'sent')) return false;
  if (filters.opened && (!lead.sentEmails || everOpened(lead.sentEmails) !== filters.opened))
    return false;
  if (filters.website && hasOwnWebsite(lead) !== (filters.website === 'with')) return false;
  if (filters.statuses.length && !statusesOf(lead).some((key) => filters.statuses.includes(key)))
    return false;
  if (filters.activities.length && !filters.activities.includes(activityOf(lead))) return false;
  if (filters.sources.length && !filters.sources.includes(sourceKind(lead.source))) return false;
  if (filters.cities.length && !filters.cities.includes(cityOf(lead))) return false;
  if (filters.assignees.length && !filters.assignees.includes(assignedOf(lead))) return false;
  if (filters.tags.length && !lead.tagIds.some((tag) => filters.tags.includes(tag))) return false;
  for (const { id, values } of moduleFilters.value) {
    const chosen = filters.modules[id];
    if (chosen?.length && !values(lead).some((value) => chosen.includes(value))) return false;
  }
  if (filters.products.length + filters.productFields.length && !isSold(lead.salesPlan, filters))
    return false;
  return !isExcluded(lead, filters.excluded, now);
}

export function countForView(
  list: LeadSummary[],
  { filters, ai }: Pick<LeadView, 'filters' | 'ai'>,
  now = new Date(),
): number {
  const chosen = ai?.mode === 'records' ? new Set(ai.matches.map(({ id }) => id)) : null;
  let count = 0;
  for (const lead of list)
    if ((!chosen || chosen.has(lead.id)) && matchesView(lead, filters, now)) count += 1;
  return count;
}

const sortedValues = (values: readonly (string | number)[]) => values.map(String).sort();
const sortedModules = (modules: ViewFilters['modules']) =>
  Object.entries(modules)
    .filter(([, values]) => values.length)
    .map(([key, values]) => [key, sortedValues(values)] as const)
    .sort(([a], [b]) => a.localeCompare(b));

/** Mêmes filtres (l'ordre des valeurs choisies ne compte pas) */
export function sameFilters(a: ViewFilters, b: ViewFilters): boolean {
  const norm = (f: ViewFilters) =>
    JSON.stringify({
      segment: f.segment,
      statuses: [...f.statuses].sort(),
      activities: [...f.activities].sort(),
      sources: [...f.sources].sort(),
      cities: [...f.cities].sort(),
      assignees: [...f.assignees].sort(),
      tags: [...f.tags].sort((x, y) => x - y),
      modules: sortedModules(f.modules),
      products: [...f.products].sort((x, y) => x - y),
      productFields: [...f.productFields].sort(),
      todos: [...f.todos].sort(),
      website: f.website,
      link: f.link,
      opened: f.opened,
      excluded: Object.entries(f.excluded)
        .map(([key, values]) => [
          key,
          Array.isArray(values) ? sortedValues(values) : sortedModules(values),
        ])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
      sort: f.sort,
    });
  return norm(a) === norm(b);
}
