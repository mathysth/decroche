/** Ce que les pages et server.js ont en commun : pas d'écran ici, pas de core */

/** Unité d'un prix relevé : abonnement, commission, ou montant par réservation */
export const UNITS = ['per_month', 'per_year', 'percent', 'per_booking'];

/** Ce que l'IA remplit en lisant le site ; les notes restent toujours à toi */
export const AI_FIELDS = ['pricing', 'features', 'strengths', 'weaknesses', 'pitch', 'reasons'];

const SITE = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(\/\S*)?$/i;
/** « privateaser.com » → « https://privateaser.com » ; vide sans adresse, null si ce n'en est pas une */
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

/** La même page, écrite autrement : sans « www. », sans ancre ni suivi, sans barre à la fin */
export const pageKey = (url) =>
  String(url ?? '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?/i, '')
    .replace(/#.*$/, '')
    .replace(/([?&])utm_[^&]*/g, '$1')
    .replace(/[?&]+$/, '')
    .replace(/\/$/, '')
    .toLowerCase();

/** Sans accent ni majuscule : pour comparer deux noms */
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
/** Une fourchette par unité, dans l'ordre des unités */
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
 * Un prix tapé dans un champ, prêt à garder ; null s'il manque quelque chose. `hundredths` : des centimes, ou des centièmes de %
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

/** Une lecture commencée il y a plus de dix minutes ne finira plus : le serveur a redémarré */
export const isReading = ({ reading }, now = Date.now()) =>
  !!reading && now - Date.parse(reading.startedAt) < 600_000;

/** Son site s'affiche en JavaScript : la lecture n'y trouve presque rien */
export const NO_TEXT = 'no-text';
