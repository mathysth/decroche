/**
 * Raisons de refus : ce que disent les prospects qui ne sont pas intéressés, gardé tel quel, reformulé par
 * l'IA en une phrase, classé par thèmes, synthétisé sur la page « Refus » et réutilisé pour les recontacter quand leur
 * objection a une réponse. Types et constantes partagés entre le serveur et l'interface.
 */
import { type AiProvider, type TextLanguage, tr } from '../../../sdk/shared.js';

/** D'où vient le refus : un appel du journal, une réponse négative par e-mail, ou une saisie à la main */
export const REFUSAL_SOURCES = ['call', 'email_reply', 'manual'] as const;
export type RefusalSource = (typeof REFUSAL_SOURCES)[number];

/** État de la reformulation par l'IA ; « error » garde la note brute et propose de relancer */
export const REFUSAL_AI_STATES = ['pending', 'running', 'done', 'error'] as const;
export type RefusalAiState = (typeof REFUSAL_AI_STATES)[number];

/** Thème actif, ou proposé par l'IA et en attente de ta décision (accepter, renommer, fusionner) */
export type RefusalThemeStatus = 'active' | 'pending';

/** Périodes de la page « Refus » */
export const REFUSAL_PERIODS = ['30d', '90d', 'all'] as const;
export type RefusalPeriod = (typeof REFUSAL_PERIODS)[number];

export const REFUSAL_PERIOD_LABELS: Record<RefusalPeriod, string> = {
  '30d': tr('30 jours'),
  '90d': tr('90 jours'),
  all: tr('Tout'),
};

/** Limites des textes modifiables à la main */
export const REFUSAL_SUMMARY_MAX = 300;
export const REFUSAL_QUOTE_MAX = 300;
export const THEME_LABEL_MAX = 80;
export const THEME_DESCRIPTION_MAX = 300;
export const THEME_SOLUTION_MAX = 1_000;

export interface RefusalTheme {
  id: number;
  slug: string;
  label: string;
  description: string;
  status: RefusalThemeStatus;
  solutionAvailable: boolean;
  solutionText: string | null;
  /** Date à laquelle la solution est disponible (ISO) */
  solutionAt: string | null;
  createdAt: string;
}

export interface RefusalReason {
  id: number;
  leadId: number;
  source: RefusalSource;
  callId: number | null;
  eventId: number | null;
  /** Note d'origine, gardée mot pour mot */
  originalNote: string;
  /** Une phrase claire, écrite par l'IA (ou retouchée à la main) */
  summary: string | null;
  /** Phrase exacte du prospect, recopiée de la note (jamais inventée) */
  quote: string | null;
  themeIds: number[];
  aiState: RefusalAiState;
  aiError: string | null;
  aiCostUsd: number;
  editedByHand: boolean;
  /** Date du refus (celle de l'appel ou de la réponse) */
  refusedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** Raisons d'un prospect et thèmes connus, pour la fiche */
export interface LeadRefusalsResponse {
  comments?: CommentReview[];
  reasons: RefusalReason[];
  themes: RefusalTheme[];
}

/** Une raison avec son prospect, pour la page « Refus » */
export interface RefusalRow extends RefusalReason {
  leadName: string | null;
  city: string | null;
  activity: string | null;
}

export interface RefusalThemeStat {
  themeId: number;
  count: number;
  /** Même durée juste avant la période (30 ou 90 jours ; 90 jours pour « Tout ») */
  previousCount: number;
  /** Nombre sur la dernière fenêtre de comparaison (égal à count sauf pour « Tout ») */
  recentCount: number;
}

export interface RefusalFilters {
  period: RefusalPeriod;
  activity: string | null;
  city: string | null;
  themeId: number | null;
}

/** Synthèse de l'IA sur un ensemble de raisons, gardée avec sa date */
export interface RefusalSynthesisContent {
  overview: string;
  /** reasonIds : raisons qui expriment l'objection (absent des synthèses faites avant) */
  objections: { title: string; detail: string; count: number; reasonIds?: number[] }[];
  sectorInsights: string[];
  productIdeas: { idea: string; why: string }[];
}

export interface RefusalSynthesis {
  id: number;
  filters: RefusalFilters;
  filterKey: string;
  reasonCount: number;
  content: RefusalSynthesisContent;
  costUsd: number;
  provider: AiProvider;
  model: string;
  createdAt: string;
}

/** Prospect à recontacter : son objection a maintenant une solution */
export interface RecontactCandidate {
  leadId: number;
  leadName: string | null;
  city: string | null;
  reasonId: number;
  themeId: number;
  summary: string | null;
  quote: string | null;
  refusedAt: string;
  email: string | null;
  /** Brouillon déjà rédigé, pas encore marqué envoyé */
  draft: RecontactMessage | null;
}

export interface RecontactMessage {
  id: number;
  leadId: number;
  reasonId: number;
  themeId: number;
  subject: string;
  body: string;
  language: TextLanguage;
  to: string | null;
  mailtoUrl: string | null;
  costUsd: number;
  createdAt: string;
  sentAt: string | null;
}

export interface RefusalsOverview {
  filters: RefusalFilters;
  themes: RefusalTheme[];
  stats: RefusalThemeStat[];
  /** Raisons qui passent les filtres, de la plus récente à la plus ancienne */
  rows: RefusalRow[];
  /** Clients qui ont dit non sans qu'on ait noté pourquoi */
  unexplained: number[];
  /** Total sans le filtre de thème (pour les parts) */
  totalInPeriod: number;
  cities: string[];
  /** Dernière synthèse faite avec ces filtres, puis la dernière tout court si elle diffère */
  synthesis: RefusalSynthesis | null;
  latestSynthesis: RefusalSynthesis | null;
  synthesisEstimateUsd: number;
  /** Raisons envoyées à la synthèse (les plus récentes, plafonnées) */
  synthesisReasonCount: number;
  backfill: { count: number; estimateUsd: number };
  /** Reformulations en attente ou en cours */
  queue: { pending: number; running: number };
  recontact: RecontactCandidate[];
  model: {
    reformulation: { provider: AiProvider; model: string };
    writing: { provider: AiProvider; model: string };
  };
}

/** Clé stable d'un ensemble de filtres (synthèse déjà faite ou non) */
export function refusalFilterKey(filters: RefusalFilters): string {
  return [
    filters.period,
    filters.activity ?? '-',
    (filters.city ?? '-').trim().toLowerCase(),
    filters.themeId ?? '-',
  ].join('|');
}

/** Début de la période (ISO), null pour « Tout » */
export function periodStart(period: RefusalPeriod, now = new Date()): string | null {
  if (period === 'all') return null;
  const days = period === '30d' ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

/** Une note d'appel ou de suivi, et sa reformulation */
export interface CommentReview {
  source: 'event' | 'call';
  id: number;
  included: boolean;
  refusal: boolean;
  summary: string | null;
  error: string | null;
  processing: boolean;
}
