/**
 * Concurrents : une fiche par concurrent, complétée au fil des appels. Les prospects qui sont chez lui sont
 * ses clients ; ce qu'ils disent payer (prix rarement publics) donne une fourchette par unité de prix.
 */
import { type CompanyInfo, EVERY_KIND, leadKinds, tr } from '../../../sdk/shared.js';

/** Type de clients visé (shared/trade.ts), ou `both` : tous */
export type CompetitorKind = string;
export const competitorKinds = (): string[] =>
  leadKinds().length > 1 ? [...leadKinds().map(({ id }) => id), EVERY_KIND] : [];

/** Unité d'un prix relevé : abonnement mensuel ou annuel, commission, ou montant par réservation */
export const PRICE_UNITS = ['per_month', 'per_year', 'percent', 'per_booking'] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];
export const PRICE_UNIT_LABELS: Record<PriceUnit, string> = {
  per_month: tr('par mois'),
  per_year: tr('par an'),
  percent: tr('% de commission'),
  per_booking: tr('par réservation'),
};

/** Champs texte de la fiche, modifiables un par un */
export const COMPETITOR_TEXT_FIELDS = [
  'pricing',
  'features',
  'strengths',
  'weaknesses',
  'pitch',
  'reasons',
  'notes',
] as const;
export type CompetitorTextField = (typeof COMPETITOR_TEXT_FIELDS)[number];

/** Champs que l'IA remplit en lisant le site ; les notes restent toujours à toi */
export const COMPETITOR_AI_FIELDS = [
  'pricing',
  'features',
  'strengths',
  'weaknesses',
  'pitch',
  'reasons',
] as const satisfies readonly CompetitorTextField[];
/** Fait qui explique pourquoi un établissement choisit ce concurrent, avec la page où il a été lu */
export interface CompetitorSignal {
  fact: string;
  url: string;
  /** Vrai quand la page est à lui : c'est sa propre communication */
  own: boolean;
}

/** Lecture du site du concurrent par l'IA */
export interface CompetitorAnalysis {
  running: boolean;
  /** Dernière lecture réussie et pages lues */
  at: string | null;
  pages: string[];
  signals: CompetitorSignal[];
  /** La recherche d'avis sur le web a échoué : la fiche ne repose que sur son site */
  webFailed: boolean;
  error: string | null;
}

export interface PriceRange {
  unit: PriceUnit;
  count: number;
  min: number;
  median: number;
  max: number;
}

export interface CompetitorSummary {
  id: number;
  name: string;
  website: string | null;
  kind: CompetitorKind | null;
  clientCount: number;
  priceCount: number;
  /** Prix payés, notés pendant les appels ou à la main */
  ranges: PriceRange[];
  /** Prix affichés sur son site */
  publicRanges: PriceRange[];
  updatedAt: string;
}

export interface CompetitorPrice {
  id: number;
  amount: number;
  unit: PriceUnit;
  plan: string | null;
  note: string | null;
  observedAt: string;
  leadId: number | null;
  leadName: string | null;
  userName: string | null;
  /** Page de son site où l'IA l'a lu ; null pour un prix noté par quelqu'un */
  sourceUrl: string | null;
}

/** Prix noté sur la fiche d'un prospect */
export type LeadCompetitorPrice = Pick<
  CompetitorPrice,
  'id' | 'amount' | 'unit' | 'plan' | 'note' | 'observedAt'
> & { competitorId: number };

export interface CompetitorClient {
  id: number;
  name: string | null;
  website: string | null;
  city: string | null;
  status: string;
  lastCallAt: string | null;
}

export interface CompetitorDetail
  extends CompetitorSummary, Record<CompetitorTextField, string | null> {
  clients: CompetitorClient[];
  prices: CompetitorPrice[];
  analysis: CompetitorAnalysis;
  /** Son entreprise ; null tant qu'elle n'est pas trouvée ou choisie */
  company: CompanyInfo | null;
}

/** Médiane d'une liste triée ou non */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Fourchettes par unité, dans l'ordre des unités */
export function priceRanges(prices: readonly { amount: number; unit: PriceUnit }[]): PriceRange[] {
  return PRICE_UNITS.flatMap((unit) => {
    const values = prices.filter((price) => price.unit === unit).map((price) => price.amount);
    if (!values.length) return [];
    return [
      {
        unit,
        count: values.length,
        min: Math.min(...values),
        median: median(values),
        max: Math.max(...values),
      },
    ];
  });
}
