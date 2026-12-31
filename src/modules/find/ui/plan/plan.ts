/**
 * Le plan d'une recherche côté écran : limites du serveur, colonnes utiles pour un lieu, capacité et prix lus
 * dans ces colonnes. Pur, testé dans plan.spec.ts.
 */
import { EVERY_KIND, type SearchColumn, trade, trServer } from '../../../../sdk/ui';
import type { DiscoveryEnrichment, DiscoveryItem, DiscoveryPlan } from '../../shared/types';

/** Limites du serveur (server/search/logic.ts normalizePlan) */
export const MAX_CRITERIA = 8;
export const MAX_COLUMNS = 8;
export const MAX_QUERIES = 15;
export const MAX_TARGET = 100;
/** Toujours remplies : le serveur les remet si on les retire */
export const isRemovable = ({ key }: DiscoveryEnrichment): boolean =>
  key !== 'avis_google' && !trade().columns.some((column) => column.always && column.key === key);

const saysTheSame = ({ matches }: SearchColumn, { key, label }: DiscoveryEnrichment): boolean =>
  !!matches && new RegExp(matches, 'i').test(`${key} ${label}`);

/**
 * Ce que ton métier veut savoir de chaque établissement, et que le plan ne demande pas toujours (la capacité et le prix
 * d'un lieu) ; le même plan s'il n'y a rien à ajouter. En français : ces textes partent à l'IA et dans la base,
 * `trServer` les traduit à l'affichage.
 */
export function withUsualColumns(plan: DiscoveryPlan): DiscoveryPlan {
  const missing = trade()
    .columns.filter(
      (column) =>
        !column.always &&
        (plan.entityType === EVERY_KIND || (column.kinds?.includes(plan.entityType) ?? true)) &&
        !plan.enrichments.some((known) => known.key === column.key || saysTheSame(column, known)),
    )
    .map(({ key, label, description }) => ({ key, label, description }))
    .slice(0, Math.max(0, MAX_COLUMNS - plan.enrichments.length));
  return missing.length ? { ...plan, enrichments: [...plan.enrichments, ...missing] } : plan;
}

type Found = Pick<DiscoveryItem, 'enrichments'>;
const headColumns = (): SearchColumn[] => trade().columns.filter(({ matches }) => matches);
/** En tête de la carte d'un candidat : ce qui compte le plus dans ton métier, trouvé ou non */
export const headFacts = (item: Found, plan: DiscoveryPlan) =>
  headColumns().map((column) => ({
    key: column.key,
    label: trServer(column.label),
    value:
      plan.enrichments
        .filter((known) => saysTheSame(column, known))
        .map(({ key }) => item.enrichments[key]?.value?.trim())
        .find(Boolean) ?? null,
  }));
/** Colonnes qui ne sont pas déjà en tête de la carte */
export const otherColumns = (plan: DiscoveryPlan): DiscoveryEnrichment[] =>
  plan.enrichments.filter((column) => !headColumns().some((head) => saysTheSame(head, column)));

/** Ce qui part au serveur : sans les lignes laissées vides ; null tant qu'il n'y a aucun critère */
export function cleanPlan(plan: DiscoveryPlan): DiscoveryPlan | null {
  const kept = (values: string[]) => values.map((value) => value.trim()).filter(Boolean);
  const criteria = kept(plan.criteria);
  if (!criteria.length) return null;
  return {
    ...plan,
    criteria,
    searchQueries: kept(plan.searchQueries),
    enrichments: plan.enrichments.filter(({ label }) => label.trim()),
  };
}

/** Une demande en plus (« avec un parc ») devient un critère : c'est ce que la suite de la recherche vérifie */
export function withWish(plan: DiscoveryPlan, wish: string): DiscoveryPlan {
  const text = wish.trim();
  return text && !plan.criteria.includes(text)
    ? { ...plan, criteria: [...plan.criteria, text] }
    : plan;
}
