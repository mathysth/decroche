/** What the pages read and change, in several places */
import { core, locale, t } from 'decroche';

import { AI_FIELDS, plain, siteUrl } from './competitors.js';

export const list = (collection, options) =>
  core.data.list({ collection, limit: 5000, ...options });
export const loadCompetitors = () => list('competitors', { sort: 'name' });
export const pricesOf = (prices, id) => prices.filter(({ competitorId }) => competitorId === id);
/** Newest first */
export const newestFirst = (prices) =>
  [...prices].sort((a, b) => b.observedAt.localeCompare(a.observedAt) || b.id - a.id);

/**
 * Starts the AI reading of its website and returns the page waiting for it. The time noted first works as a number:
 * an older reading stops when it sees it.
 */
export async function startReading({ id }, mode) {
  const startedAt = new Date().toISOString();
  const save = (data) => core.data.update({ collection: 'competitors', id, data });
  const waiting = await save({ reading: { startedAt, mode }, failure: null });
  try {
    await core.server.start({ name: 'read', input: { id, mode, startedAt, locale } });
  } catch (error) {
    await save({ reading: null });
    throw error;
  }
  return waiting;
}

/** Adds a competitor, or corrects this one. With a new website, the AI fills in what is empty. */
export async function saveCompetitor(previous, { name, website, kind }) {
  const site = siteUrl(website);
  if (site === null) throw new Error(t('This website address is not valid'));
  const data = { name: name.trim(), website: site || null, kind };
  const twin = (await loadCompetitors()).find(
    (other) => other.id !== previous?.id && plain(other.name) === plain(data.name),
  );
  if (twin) throw new Error(t('{name} is already in your list.', { name: twin.name }));
  const saved = previous
    ? await core.data.update({ collection: 'competitors', id: previous.id, data })
    : await core.data.create({ collection: 'competitors', data });
  return saved.website && saved.website !== previous?.website ? startReading(saved, 'fill') : saved;
}
export const isFilled = (competitor) => AI_FIELDS.some((field) => competitor[field]?.trim());
