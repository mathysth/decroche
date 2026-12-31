/** Les appels, lus une fois pour les deux pages, et ce qu'on en dit */
import { computed, ref } from 'vue';
import { core, on, t, useAsync, usePlace } from 'decroche';

import { before, PERIODS } from './stats.js';

const MOST = 5000;
/** Tout l'historique : il faut la période d'avant pour comparer */
async function readAll() {
  const calls = [];
  for (;;) {
    const page = await core.calls.list({ limit: MOST, offset: calls.length });
    calls.push(...page);
    if (page.length < MOST) break;
  }
  // Un commercial compte les siens, pas ceux qu'un autre a passés à ses clients
  const me = await core.team.me();
  return me && me.role !== 'admin' ? calls.filter(({ userId }) => userId === me.id) : calls;
}
/** Gardés d'une page à l'autre */
let known = null;

export function useCalls() {
  const read = async () => (known = await readAll());
  const { data, error, reload } = useAsync(async () => known ?? (await read()), known);
  on('call.logged', async () => {
    known = null;
    await reload();
  });
  return { calls: data, error, reload };
}

const PERIOD_LABELS = {
  today: t('Aujourd’hui'),
  '7d': t('7 jours'),
  '30d': t('30 jours'),
  all: t('Tout'),
};
export const PERIOD_OPTIONS = PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }));

/** La période reste dans l'adresse, d'une page à l'autre */
export const queryOf = (period) => (period === '7d' ? '' : `?period=${period}`);
export function usePeriod() {
  const place = usePlace();
  return computed({
    get: () => PERIODS.find((known) => known === place.value.query.period) ?? '7d',
    set: (value) => core.ui.go({ to: `?period=${value}`, replace: true }),
  });
}

/** À Paris, pas là où est l'ordinateur : c'est le jour des appels */
export const parisToday = ref(
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()),
);

const WHEN = {
  today: t('aujourd’hui'),
  '7d': t('en 7 jours'),
  '30d': t('en 30 jours'),
  all: t('depuis le début'),
};
export const callsText = (count) => t('{count} {count:appel|appels}', { count });
export const clientsText = (count) =>
  t('{count} {count:client différent|clients différents}', { count });

/** Assez appelé, et est-ce que ça marche ? */
export function headline(period, { total, byOutcome }) {
  const count = byOutcome.interesse;
  const facts = { calls: callsText(total), when: WHEN[period], count };
  if (!count) return t('{calls} {when}, et personne d’intéressé.', facts);
  if (count === 1) return t('{calls} {when}, et un client intéressé.', facts);
  return t('{calls} {when}, et {count} fois un client intéressé.', facts);
}

export function beforeText(calls, period, day) {
  const total = before(calls, period, day);
  if (!total) return '';
  return period === 'today'
    ? t('Hier, c’était {calls}.', { calls: callsText(total) })
    : t('Les {days} jours d’avant, c’était {calls}.', {
        days: period === '7d' ? 7 : 30,
        calls: callsText(total),
      });
}

export const nameOf = ({ key, name }) =>
  name ?? (key === 'none' ? t('Sans compte') : t('Compte supprimé'));
