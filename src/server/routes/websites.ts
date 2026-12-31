/** Lien à ajouter ou à retirer d'un prospect ou d'un candidat */
import { z } from 'zod';

import { normalizeUrl } from '../../shared/normalize.js';
import {
  changeWebsites,
  hasWebsite,
  MAX_OTHER_WEBSITES,
  type WebsiteChange,
} from '../lib/websites.js';
import { BadRequestError, parseBody } from './http.js';

const Url = z.string().trim().min(1).max(2000);
const Body = z.union([z.object({ add: Url }).strict(), z.object({ remove: Url }).strict()]);

export function parseWebsiteChange(raw: unknown): WebsiteChange {
  const body = parseBody(Body, raw);
  if ('remove' in body) return body;
  const add = normalizeUrl(body.add);
  if (!add) throw new BadRequestError('Adresse du site invalide');
  return { add };
}

/** Colonne `other_websites` après le changement ; refuse un lien déjà sur la fiche ou un de trop */
export function changedWebsites(
  main: string | null,
  others: readonly string[],
  change: WebsiteChange,
): string {
  if ('add' in change) {
    if (hasWebsite(main, others, change.add))
      throw new BadRequestError('Ce lien est déjà sur la fiche.');
    if (others.length >= MAX_OTHER_WEBSITES)
      throw new BadRequestError(`${MAX_OTHER_WEBSITES} liens au plus en dehors du site principal.`);
  }
  return JSON.stringify(changeWebsites(main, others, change));
}
