/**
 * Chercher de nouveaux clients. Le moteur est un module (« Trouver ») : le core ne connaît que cette porte, et chaque recherche
 * reste à la personne qui l'a lancée, avec le même budget et le même plafond que depuis son écran.
 */
import { z } from 'zod';

import { AppError } from '../lib/errors.js';
import { searchEngine } from '../modules/registry.js';
import { defineMethod, type CoreMethod } from './method.js';

export interface FoundSearch {
  id: number;
  title: string | null;
  request: string;
  running: boolean;
  /** Ce qui l'a arrêtée, en une phrase */
  problem: string | null;
  wanted: number;
  found: number;
  toDecide: number;
  kept: number;
  costUsd: number;
  createdAt: string;
}
export type FoundStatus = 'pending' | 'accepted' | 'rejected' | 'duplicate' | 'blocked';
export interface FoundCompany {
  id: number;
  searchId: number;
  name: string;
  website: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  kind: string | null;
  score: number | null;
  reason: string | null;
  status: FoundStatus;
  clientId: number | null;
}

/** Ce qu'un module moteur de recherche fournit (`search.engine`). Il vérifie les droits du compte en cours. */
export interface SearchEngine {
  list: () => FoundSearch[];
  results: (searchId: number) => FoundCompany[];
  /** Prépare la recherche et la lance ; rend son numéro */
  start: (request: string, count: number) => Promise<number>;
  stop: (searchId: number) => void;
  /** Chaque entreprise gardée devient un client */
  keep: (ids: readonly number[]) => { id: number; clientId: number }[];
  reject: (ids: readonly number[], why: string | null) => void;
}

const engine = (): SearchEngine => {
  const found = searchEngine();
  if (!found) throw new AppError('La recherche de clients est éteinte.', 409);
  return found;
};

const Id = z.number().int().positive();
const Ids = z.array(Id).min(1).max(100);
const SEARCH =
  '{ id: number; title: string | null; request: string; running: boolean; problem: string | null; wanted: number; found: number; toDecide: number; kept: number; costUsd: number; createdAt: string }';
const COMPANY_FOUND =
  '{ id: number /* le foundId du bloc found */; searchId: number; name: string; website: string | null; city: string | null; phone: string | null; email: string | null; kind: string | null; score: number | null /* sur 100 */; reason: string | null; status: "pending" | "accepted" | "rejected" | "duplicate" | "blocked"; clientId: number | null }';

export const search: CoreMethod[] = [
  defineMethod({
    name: 'search.list',
    about: 'Les recherches de nouveaux clients, la plus récente d’abord.',
    permission: 'search:read',
    input: z.object({ limit: z.number().int().min(1).max(200).default(50) }),
    returns: `(${SEARCH})[]`,
    run: ({ limit }) => engine().list().slice(0, limit),
  }),
  defineMethod({
    name: 'search.results',
    about: 'Les entreprises trouvées par une recherche, la meilleure d’abord.',
    permission: 'search:read',
    input: z.object({
      searchId: Id,
      status: z
        .enum(['pending', 'accepted', 'rejected', 'duplicate', 'blocked'])
        .optional()
        .describe('pending : à décider'),
    }),
    returns: `(${COMPANY_FOUND})[]`,
    run: ({ searchId, status }) =>
      engine()
        .results(searchId)
        .filter((company) => !status || company.status === status),
  }),
  defineMethod({
    name: 'search.start',
    about:
      'Lance une recherche de nouveaux clients. Elle dure plusieurs minutes et dépense de l’IA, jusqu’au plafond par recherche : find.finished dit quand elle a fini.',
    permission: 'search:run',
    input: z.object({
      request: z
        .string()
        .trim()
        .min(5)
        .max(2000)
        .describe('« Des boulangeries indépendantes à Lille »'),
      count: z.number().int().min(1).max(100).default(10),
    }),
    returns: 'number /* le numéro de la recherche */',
    run: ({ request, count }) => engine().start(request, count),
  }),
  defineMethod({
    name: 'search.stop',
    about: 'Arrête une recherche. Ce qu’elle a trouvé reste.',
    permission: 'search:run',
    input: z.object({ searchId: Id }),
    returns: 'void',
    run: ({ searchId }) => engine().stop(searchId),
  }),
  defineMethod({
    name: 'search.keep',
    about:
      'Garde des entreprises trouvées : chacune devient un client. Rend celles qui ont été gardées ; une déjà connue n’y est pas.',
    permission: 'search:run',
    input: z.object({ ids: Ids }),
    returns: '{ id: number; clientId: number }[]',
    run: ({ ids }) => engine().keep(ids),
  }),
  defineMethod({
    name: 'search.reject',
    about: 'Écarte des entreprises trouvées. La raison sert aux recherches d’après.',
    permission: 'search:run',
    input: z.object({ ids: Ids, why: z.string().trim().max(500).nullable().default(null) }),
    returns: 'void',
    run: ({ ids, why }) => engine().reject(ids, why),
  }),
];
