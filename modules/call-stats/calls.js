/** The calls, read once for both pages, and what we say about them */
import { computed, ref } from 'vue';
import { core, on, t, useAsync, usePlace } from 'decroche';

import { before, PERIODS } from './stats.js';

const MOST = 5000;
/** The whole history: the previous period is needed to compare */
async function readAll() {
  const calls = [];
  for (;;) {
    const page = await core.calls.list({ limit: MOST, offset: calls.length });
    calls.push(...page);
    if (page.length < MOST) break;
  }
  // Salespeople count their own calls, not the ones someone else made to their clients
  const me = await core.team.me();
  return me && me.role !== 'admin' ? calls.filter(({ userId }) => userId === me.id) : calls;
}
/** Kept from one page to the next */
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
  today: t('Today'),
  '7d': t('7 days'),
  '30d': t('30 days'),
  all: t('All'),
};
export const PERIOD_OPTIONS = PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }));

/** The period stays in the address, from one page to the next */
export const queryOf = (period) => (period === '7d' ? '' : `?period=${period}`);
export function usePeriod() {
  const place = usePlace();
  return computed({
    get: () => PERIODS.find((known) => known === place.value.query.period) ?? '7d',
    set: (value) => core.ui.go({ to: `?period=${value}`, replace: true }),
  });
}

/** In Paris, not wherever the computer is: that is the day calls are counted on */
export const parisToday = ref(
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()),
);

const WHEN = {
  today: t('today'),
  '7d': t('in 7 days'),
  '30d': t('in 30 days'),
  all: t('since the start'),
};
export const callsText = (count) => t('{count} {count:call|calls}', { count });
export const clientsText = (count) =>
  t('{count} {count:different client|different clients}', { count });

/** Enough calls, and is it working? */
export function headline(period, { total, byOutcome }) {
  const count = byOutcome.interested;
  const facts = { calls: callsText(total), when: WHEN[period], count };
  if (!count) return t('{calls} {when}, and no one interested.', facts);
  if (count === 1) return t('{calls} {when}, and one interested client.', facts);
  return t('{calls} {when}, and {count} ended with an interested client.', facts);
}

export function beforeText(calls, period, day) {
  const total = before(calls, period, day);
  if (!total) return '';
  return period === 'today'
    ? t('Yesterday it was {calls}.', { calls: callsText(total) })
    : t('In the {days} days before, it was {calls}.', {
        days: period === '7d' ? 7 : 30,
        calls: callsText(total),
      });
}

export const nameOf = ({ key, name }) =>
  name ?? (key === 'none' ? t('No account') : t('Deleted account'));
