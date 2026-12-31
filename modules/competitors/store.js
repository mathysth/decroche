/** Ce que les pages lisent et changent, à plusieurs endroits */
import { core, locale, t } from 'decroche';

import { AI_FIELDS, plain, siteUrl } from './competitors.js';

export const list = (collection, options) =>
  core.data.list({ collection, limit: 5000, ...options });
export const loadCompetitors = () => list('competitors', { sort: 'name' });
export const pricesOf = (prices, id) => prices.filter(({ competitorId }) => competitorId === id);
/** Le relevé le plus récent d'abord */
export const newestFirst = (prices) =>
  [...prices].sort((a, b) => b.observedAt.localeCompare(a.observedAt) || b.id - a.id);

/**
 * Lance la lecture de son site par l'IA et rend la fiche qui l'attend. L'heure notée d'abord sert de numéro : une lecture plus
 * ancienne s'arrête en la voyant.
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

/** Ajoute un concurrent, ou corrige celui-là. Avec un nouveau site, l'IA remplit ce qui est vide. */
export async function saveCompetitor(previous, { name, website, kind }) {
  const site = siteUrl(website);
  if (site === null) throw new Error(t('Adresse du site invalide'));
  const data = { name: name.trim(), website: site || null, kind };
  const twin = (await loadCompetitors()).find(
    (other) => other.id !== previous?.id && plain(other.name) === plain(data.name),
  );
  if (twin) throw new Error(t('{name} est déjà dans ta liste.', { name: twin.name }));
  const saved = previous
    ? await core.data.update({ collection: 'competitors', id: previous.id, data })
    : await core.data.create({ collection: 'competitors', data });
  return saved.website && saved.website !== previous?.website ? startReading(saved, 'fill') : saved;
}
export const isFilled = (competitor) => AI_FIELDS.some((field) => competitor[field]?.trim());
