/**
 * Statistiques des appels : combien d'appels par jour et par personne, avec leur issue. Jours civils à
 * Paris. Un commercial ne voit que ses appels, l'admin voit ceux de tout le monde.
 */
import { CALL_OUTCOMES, type CallOutcome, tr } from '../../../sdk/shared.js';

export const STATS_PERIODS = ['today', '7d', '30d', 'all'] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

export const STATS_PERIOD_LABELS: Record<StatsPeriod, string> = {
  today: tr('Aujourd’hui'),
  '7d': tr('7 jours'),
  '30d': tr('30 jours'),
  all: tr('Tout'),
};

export interface CallCounts {
  total: number;
  byOutcome: Record<CallOutcome, number>;
  /** Prospects différents appelés */
  leads: number;
}

export interface CallStatsPerson {
  /** Identifiant du compte, ou `none` pour les appels notés avant les comptes */
  key: string;
  name: string;
  counts: CallCounts;
}

export interface CallStatsDay {
  /** Jour civil à Paris, AAAA-MM-JJ */
  day: string;
  counts: CallCounts;
  /** Appels du jour par personne (clé de `people`) */
  byPerson: Record<string, number>;
}

export interface CallStats {
  period: StatsPeriod;
  /** Premier et dernier jour de la période */
  from: string;
  to: string;
  totals: CallCounts;
  /** Du plus récent au plus ancien, jours sans appel compris */
  days: CallStatsDay[];
  /** Les personnes qui ont appelé sur la période, de la plus active à la moins active */
  people: CallStatsPerson[];
}

/** Un appel d'une personne : qui, quand, ce que ça a donné */
export interface PersonCall {
  id: number;
  at: string;
  outcome: CallOutcome;
  note: string | null;
  lead: { id: number; name: string | null; website: string | null; email: string | null };
  city: string | null;
  /** Faux quand le client est passé à quelqu'un d'autre : son commercial d'avant ne peut plus l'ouvrir */
  canOpen: boolean;
}

export interface PersonCalls {
  period: StatsPeriod;
  name: string;
  counts: CallCounts;
  /** Seulement les jours où la personne a appelé, du plus récent au plus ancien */
  days: { day: string; calls: PersonCall[] }[];
}

export function emptyCounts(): CallCounts {
  return {
    total: 0,
    leads: 0,
    byOutcome: Object.fromEntries(CALL_OUTCOMES.map((outcome) => [outcome, 0])) as Record<
      CallOutcome,
      number
    >,
  };
}
