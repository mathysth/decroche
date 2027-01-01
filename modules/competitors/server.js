/**
 * What happens without the page: the AI reads a competitor's website, and what we noted follows a company that
 * becomes a client
 */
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

/** Below this, the website has almost nothing to read: its content renders in JavaScript */
const MIN_TEXT = 300;

/** Its website, plus the one for companies when it is separate: that one first, the offer is what matters */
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
    prompt: `Competitor: ${name} (${website})\n\n${pagesText(priced)}`,
    schema: PRICES_SCHEMA,
  });
  return keepWritten(prices, priced);
}
async function findSignals({ name, website }, locale) {
  const { data, urls } = await core.ai.search({
    system: signalsSystem(locale),
    prompt: `Look for signals about this competitor: ${name} (${website})`,
    schema: SIGNALS_SCHEMA,
    searches: 6,
  });
  return keepSeen(data.signals, urls);
}

/** Replaces the prices read on its website; the ones we noted do not change */
async function savePrices(competitorId, prices) {
  for (const { id, sourceUrl } of await list('prices', { competitorId }))
    if (sourceUrl) await core.data.remove({ collection: 'prices', id });
  const observedAt = new Date().toISOString();
  // The newest shows first: reversed, the plans keep their order
  const items = prices.map((price) => ({ competitorId, observedAt, ...price })).reverse();
  if (items.length) await core.data.createMany({ collection: 'prices', items });
}

/**
 * `mode`: “fill” only fills what is empty, “replace” rewrites everything but the notes, “prices” only collects the
 * prices. `startedAt`: if the page is waiting for another reading, its website has changed and this one no longer
 * counts.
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
    // Without the web reviews or the prices, the page is still useful: we fill it in and say what
    // is missing
    const [web, prices, kinds, settings, company] = await Promise.all([
      findSignals(competitor, locale).catch(noted('Web reviews')),
      findPrices(competitor, pages).catch(noted('Prices')),
      core.clients.kinds(),
      core.settings.get(),
      competitor.company
        ? null
        : core.companies
            .find({ name: competitor.name, website: competitor.website })
            .then((found) => found.company, noted('Company register')),
    ]);
    const sheet = await core.ai.extract({
      system: sheetSystem(locale, settings.instructions),
      business: true,
      prompt: [
        `Competitor: ${competitor.name} (${competitor.website})`,
        pagesText(pages),
        `### Signals found elsewhere on the web\n${
          web?.map(({ fact, url }) => `- ${fact} (${url})`).join('\n') || 'None.'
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
    // Deleted during the reading: nothing left to note
    if (await now().catch(() => null)) await change(id, { reading: null, failure: error.message });
  }
  await core.events.emit({ name: 'read', data: { id } });
});
/** A part that fails does not lose the rest */
const noted = (what) => (error) => {
  globalThis.console.error(what, error);
  return null;
};

/** Its page, its prices, and the link with each client. The clients stay. */
action('remove', async ({ id }) => {
  const me = await core.team.me();
  if (me?.role !== 'admin') throw new Error('Only an administrator can do that.');
  for (const collection of ['clients', 'found', 'paid', 'prices'])
    for (const record of await list(collection, { competitorId: id }))
      await core.data.remove({ collection, id: record.id });
  await core.data.remove({ collection: 'competitors', id });
});

/** Noted while sorting a search: it follows the company that became a client */
on('find.accepted', async ({ clientId, data }) => {
  if (!clientId) return;
  const linked = await core.data.list({ collection: 'clients', clientId });
  for (const { id, competitorId } of await list('found', { foundId: data.itemId })) {
    if (!linked.some((link) => link.competitorId === competitorId))
      await core.data.create({ collection: 'clients', data: { clientId, competitorId } });
    await core.data.remove({ collection: 'found', id });
  }
});
