/** What the pages and server.js share: no screen here, no core */

/** Unit of a price: subscription, commission, or amount per booking */
export const UNITS = ['per_month', 'per_year', 'percent', 'per_booking'];

/** What the AI fills in by reading the website; the notes always stay yours */
export const AI_FIELDS = ['pricing', 'features', 'strengths', 'weaknesses', 'pitch', 'reasons'];

const SITE = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(\/\S*)?$/i;
/** “privateaser.com” → “https://privateaser.com”; empty without an address, null if it is not one */
export function siteUrl(text) {
  const site = String(text ?? '').trim();
  if (!site) return '';
  if (site.length > 500 || !SITE.test(site)) return null;
  return /^https?:\/\//i.test(site) ? site : `https://${site}`;
}
export const hostOf = (url) =>
  SITE.exec(String(url ?? ''))?.[1]
    ?.replace(/^www\./i, '')
    .toLowerCase() ?? '';

/** The same page, written differently: without “www.”, anchor, tracking or trailing slash */
export const pageKey = (url) =>
  String(url ?? '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?/i, '')
    .replace(/#.*$/, '')
    .replace(/([?&])utm_[^&]*/g, '$1')
    .replace(/[?&]+$/, '')
    .replace(/\/$/, '')
    .toLowerCase();

/** Without accents or capitals, to compare two names */
export const plain = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
/** One range per unit, in the order of the units */
export const rangesOf = (prices) =>
  UNITS.flatMap((unit) => {
    const amounts = prices.filter((price) => price.unit === unit).map(({ amount }) => amount);
    return amounts.length
      ? [
          {
            unit,
            count: amounts.length,
            min: Math.min(...amounts),
            median: median(amounts),
            max: Math.max(...amounts),
          },
        ]
      : [];
  });

/**
 * A price typed in a field, ready to keep; null if something is missing. `hundredths`: cents, or hundredths of a
 * percent
 */
export function readPrice(hundredths, { competitorId, unit, plan }) {
  const max = unit === 'percent' ? 100 : 1_000_000;
  if (!UNITS.includes(unit) || !Number.isInteger(hundredths)) return null;
  if (hundredths < 0 || hundredths > max * 100) return null;
  return {
    competitorId,
    amount: hundredths / 100,
    unit,
    plan: plan.trim().slice(0, 120) || null,
    observedAt: new Date().toISOString(),
    sourceUrl: null,
  };
}

/** A reading started more than ten minutes ago will never finish: the server restarted */
export const isReading = ({ reading }, now = Date.now()) =>
  !!reading && now - Date.parse(reading.startedAt) < 600_000;

/** The website renders in JavaScript: the reading finds almost nothing there */
export const NO_TEXT = 'no-text';
