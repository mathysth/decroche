/** Link to add to or remove from a lead or a candidate */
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
  if (!add) throw new BadRequestError('Invalid website address');
  return { add };
}

/** `other_websites` column after the change; rejects a link already on the record or one too many */
export function changedWebsites(
  main: string | null,
  others: readonly string[],
  change: WebsiteChange,
): string {
  if ('add' in change) {
    if (hasWebsite(main, others, change.add))
      throw new BadRequestError('This link is already on the profile.');
    if (others.length >= MAX_OTHER_WEBSITES)
      throw new BadRequestError(`At most ${MAX_OTHER_WEBSITES} links besides the main website.`);
  }
  return JSON.stringify(changeWebsites(main, others, change));
}
