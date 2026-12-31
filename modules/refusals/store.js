/** Ce que les écrans disent et font à plusieurs endroits */
import { computed } from 'vue';
import { core, on, t, useAsync, usePlace } from 'decroche';

import { change, counted, list, loadRefusals, withClients } from './data.js';
import {
  callsToRead,
  comparable,
  filtersOf,
  isEverything,
  isToRead,
  matching,
  queryOf,
} from './refusals.js';

/* ---- Textes --------------------------------------------------------------------------------------------------------------- */
/** Les raisons de départ sont gardées en français, comme l'IA les lit ; une raison renommée garde son nom */
const STARTING = {
  'Déjà équipé d’un autre outil': t('Déjà équipé d’un autre outil'),
  'Ne veut pas de réservation en ligne': t('Ne veut pas de réservation en ligne'),
  'Paiement en ligne ou commission': t('Paiement en ligne ou commission'),
  'Prix, budget': t('Prix, budget'),
  'Trop petit, peu de volume': t('Trop petit, peu de volume'),
  'Habitudes : téléphone, bouche-à-oreille': t('Habitudes : téléphone, bouche-à-oreille'),
  'Pas le décideur': t('Pas le décideur'),
  'Fermeture ou changement d’activité': t('Fermeture ou changement d’activité'),
  'Pas le moment': t('Pas le moment'),
  Autre: t('Autre'),
};
export const labelOf = ({ label }) => STARTING[label] ?? label;
export const quoted = (text) => t('« {text} »', { text });
/** Ses mots exacts, sinon la phrase qui résume ta note */
export const saidIn = ({ quote, summary, note }) => (quote ? quoted(quote) : (summary ?? note));
/** Pourquoi il n'y a rien à lire */
export function emptyTitle(filters) {
  if (isEverything(filters)) return t('Personne ne t’a encore dit non');
  return filters.activity || filters.city || filters.reasonId
    ? t('Aucun refus avec ces filtres')
    : t('Aucun refus sur cette période');
}

/* ---- Lire et changer --------------------------------------------------------------------------------------------------------- */
export const loadReasons = async () =>
  (await list('reasons')).map((reason) => ({ ...reason, name: labelOf(reason) }));

/** Tout ce qu'une page montre, relu quand l'IA avance. `more` : ce que celle-ci lit en plus. */
export function useRefusals(more) {
  const { data, error, reload } = useAsync(async () => {
    const [refusals, reasons, kinds, calls, others] = await Promise.all([
      loadRefusals(),
      loadReasons(),
      core.clients.kinds(),
      core.calls.list({ outcome: 'pas_interesse', limit: 5000 }),
      more(),
    ]);
    const rows = await withClients(counted(refusals));
    return {
      rows,
      reasons,
      kinds,
      toRead: rows.filter((row) => isToRead(row)).length + callsToRead(calls, refusals).length,
      cities: citiesOf(rows),
      ...others,
    };
  });
  on('refusals.changed', reload);
  const place = usePlace();
  const filters = computed(() => filtersOf(place.value.query));
  const setFilters = (next) => core.ui.go({ to: queryOf(next), replace: true });
  const shown = computed(() => matching(data.value.rows, filters.value));
  return { data, error, reload, filters, setFilters, shown };
}
/** « Lyon » et « lyon » : la même */
const citiesOf = (rows) =>
  [
    ...new Map(
      rows.flatMap(({ client: { city } }) => (city?.trim() ? [[comparable(city), city]] : [])),
    ).values(),
  ].sort((a, b) => a.localeCompare(b));

/** Fait le geste et le dit ; faux s'il a échoué */
export async function attempt(run, done) {
  try {
    await run();
    if (done) core.ui.toast({ text: done });
    return true;
  } catch (error) {
    core.ui.toast({ text: error.message, tone: 'danger' });
    return false;
  }
}
/** Rangé à la main : une lecture en cours ne le remplace plus */
export const correct = (id, data) =>
  change('refusals', id, { ...data, startedAt: null, failure: null, edited: true });
export const startReading = ({ id }) => core.server.start({ name: 'read', input: { id } });
