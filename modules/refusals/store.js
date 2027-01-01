/** What the screens say and do in several places */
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

/* ---- Texts ------------------------------------------------------------------------------------------------------- */
/** The starting reasons are kept in English, as the AI reads them; a renamed reason keeps its name */
const STARTING = {
  'Already uses another tool': t('Already uses another tool'),
  'Doesn’t want online booking': t('Doesn’t want online booking'),
  'Online payment or commission': t('Online payment or commission'),
  'Price, budget': t('Price, budget'),
  'Too small, low volume': t('Too small, low volume'),
  'Habits: phone, word of mouth': t('Habits: phone, word of mouth'),
  'Not the decision-maker': t('Not the decision-maker'),
  'Closing or changing activity': t('Closing or changing activity'),
  'Not the right time': t('Not the right time'),
  Other: t('Other'),
};
export const labelOf = ({ label }) => STARTING[label] ?? label;
export const quoted = (text) => t('“{text}”', { text });
/** Their exact words, otherwise the sentence that sums up your note */
export const saidIn = ({ quote, summary, note }) => (quote ? quoted(quote) : (summary ?? note));
/** Why there is nothing to read */
export function emptyTitle(filters) {
  if (isEverything(filters)) return t('No one has said no yet');
  return filters.activity || filters.city || filters.reasonId
    ? t('No refusals match these filters')
    : t('No refusals in this period');
}

/* ---- Read and change --------------------------------------------------------------------------------------------- */
export const loadReasons = async () =>
  (await list('reasons')).map((reason) => ({ ...reason, name: labelOf(reason) }));

/** Everything a page shows, read again when the AI moves on. `more`: what this page reads on top. */
export function useRefusals(more) {
  const { data, error, reload } = useAsync(async () => {
    const [refusals, reasons, kinds, calls, others] = await Promise.all([
      loadRefusals(),
      loadReasons(),
      core.clients.kinds(),
      core.calls.list({ outcome: 'not_interested', limit: 5000 }),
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
/** “Lyon” and “lyon”: the same */
const citiesOf = (rows) =>
  [
    ...new Map(
      rows.flatMap(({ client: { city } }) => (city?.trim() ? [[comparable(city), city]] : [])),
    ).values(),
  ].sort((a, b) => a.localeCompare(b));

/** Does the action and says so; false if it failed */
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
/** Sorted by hand: a reading in progress no longer replaces it */
export const correct = (id, data) =>
  change('refusals', id, { ...data, startedAt: null, failure: null, edited: true });
export const startReading = ({ id }) => core.server.start({ name: 'read', input: { id } });
