/** Ce qui se passe sans la page : l'IA lit le site d'un concurrent, et ce qu'on a noté suit une entreprise devenue cliente */
import { action, core, on } from 'decroche';

import { AI_FIELDS, NO_TEXT } from './competitors.js';
import {
  groundedSignals,
  keepSeen,
  keepWritten,
  PAGES,
  pagesText,
  pricedPages,
  PRICES_SCHEMA,
  PRICES_SYSTEM,
  proSite,
  sheetSchema,
  sheetSystem,
  SIGNALS_SCHEMA,
  signalsSystem,
} from './reading.js';

const list = (collection, where) => core.data.list({ collection, where, limit: 5000 });
const change = (id, data) => core.data.update({ collection: 'competitors', id, data });

/** En dessous, le site n'a presque rien à lire : son contenu s'affiche en JavaScript */
const MIN_TEXT = 300;

/** Son site, plus celui où il s'adresse aux entreprises quand il est à part : celui-là d'abord, c'est l'offre qui compte */
async function readSite(website) {
  const main = await core.web.read({ url: website, ...PAGES });
  const pro = proSite(main[0]);
  const others = pro ? await core.web.read({ url: pro, ...PAGES }).catch(() => []) : [];
  const pages = [...others, ...main].filter(({ text }) => text);
  if (pages.reduce((total, { text }) => total + text.length, 0) < MIN_TEXT)
    throw new Error(NO_TEXT);
  return pages;
}

async function findPrices({ name, website }, pages) {
  const priced = pricedPages(pages);
  if (!priced.length) return [];
  const { prices } = await core.ai.extract({
    system: PRICES_SYSTEM,
    prompt: `Concurrent : ${name} (${website})\n\n${pagesText(priced)}`,
    schema: PRICES_SCHEMA,
  });
  return keepWritten(prices, priced);
}
async function findSignals({ name, website }, locale) {
  const { data, urls } = await core.ai.search({
    system: signalsSystem(locale),
    prompt: `Cherche des signaux sur ce concurrent : ${name} (${website})`,
    schema: SIGNALS_SCHEMA,
    searches: 6,
  });
  return keepSeen(data.signals, urls);
}

/** Remplace les prix lus sur son site ; ceux qu'on a notés ne changent pas */
async function savePrices(competitorId, prices) {
  for (const { id, sourceUrl } of await list('prices', { competitorId }))
    if (sourceUrl) await core.data.remove({ collection: 'prices', id });
  const observedAt = new Date().toISOString();
  // Le plus récent se montre d'abord : à l'envers, les formules gardent leur ordre
  const items = prices.map((price) => ({ competitorId, observedAt, ...price })).reverse();
  if (items.length) await core.data.createMany({ collection: 'prices', items });
}

/**
 * `mode` : « fill » ne remplit que ce qui est vide, « replace » réécrit tout sauf les notes, « prices » relève seulement ses
 * prix. `startedAt` : si la fiche en attend une autre, son site a changé et cette lecture ne vaut plus.
 */
action('read', async ({ id, mode, startedAt, locale }) => {
  const now = async () => {
    const competitor = await core.data.get({ collection: 'competitors', id });
    return competitor.reading?.startedAt === startedAt ? competitor : null;
  };
  try {
    const competitor = await now();
    if (!competitor?.website) return;
    const pages = await readSite(competitor.website);
    if (mode === 'prices') {
      const prices = await findPrices(competitor, pages);
      if (!(await now())) return;
      await savePrices(id, prices);
      await change(id, { reading: null, failure: null });
      return;
    }
    // Sans les avis du web ni ses prix, la fiche garde son intérêt : on la remplit et on dit ce qui manque
    const [web, prices, kinds, settings, company] = await Promise.all([
      findSignals(competitor, locale).catch(noted('Avis sur le web')),
      findPrices(competitor, pages).catch(noted('Prix')),
      core.clients.kinds(),
      core.settings.get(),
      competitor.company
        ? null
        : core.companies
            .find({ name: competitor.name, website: competitor.website })
            .then((found) => found.company, noted('Registre')),
    ]);
    const sheet = await core.ai.extract({
      system: sheetSystem(locale, settings.instructions),
      business: true,
      prompt: [
        `Concurrent : ${competitor.name} (${competitor.website})`,
        pagesText(pages),
        `### Signaux trouvés ailleurs sur le web\n${
          web?.map(({ fact, url }) => `- ${fact} (${url})`).join('\n') || 'Aucun.'
        }`,
      ].join('\n\n'),
      schema: sheetSchema(kinds.map(({ key }) => key)),
    });
    const latest = await now();
    if (!latest) return;
    const texts = AI_FIELDS.flatMap((field) => {
      const text = sheet[field].trim();
      return text && (mode === 'replace' || !latest[field]?.trim()) ? [[field, text]] : [];
    });
    if (prices) await savePrices(id, prices);
    await change(id, {
      ...Object.fromEntries(texts),
      ...(sheet.kind && !latest.kind && { kind: sheet.kind }),
      ...(company && !latest.company && { company }),
      pages: pages.map(({ url }) => url),
      signals: groundedSignals(sheet.signals, pages, web ?? []),
      webFailed: !web,
      readAt: new Date().toISOString(),
      reading: null,
      failure: null,
    });
  } catch (error) {
    // Fiche supprimée pendant la lecture : plus rien à noter
    if (await now().catch(() => null)) await change(id, { reading: null, failure: error.message });
  }
  await core.events.emit({ name: 'read', data: { id } });
});
/** Une partie ratée ne perd pas le reste */
const noted = (what) => (error) => {
  globalThis.console.error(what, error);
  return null;
};

/** Sa fiche, ses prix, et le lien avec chaque client. Les clients restent. */
action('remove', async ({ id }) => {
  const me = await core.team.me();
  if (me?.role !== 'admin') throw new Error('Seul un administrateur peut faire ça.');
  for (const collection of ['clients', 'found', 'paid', 'prices'])
    for (const record of await list(collection, { competitorId: id }))
      await core.data.remove({ collection, id: record.id });
  await core.data.remove({ collection: 'competitors', id });
});

/** Noté pendant le tri d'une recherche : ça suit l'entreprise devenue cliente */
on('find.accepted', async ({ clientId, data }) => {
  if (!clientId) return;
  const linked = await core.data.list({ collection: 'clients', clientId });
  for (const { id, competitorId } of await list('found', { foundId: data.itemId })) {
    if (!linked.some((link) => link.competitorId === competitorId))
      await core.data.create({ collection: 'clients', data: { clientId, competitorId } });
    await core.data.remove({ collection: 'found', id });
  }
});
