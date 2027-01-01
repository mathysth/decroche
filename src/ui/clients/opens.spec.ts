import { expect, it } from 'vitest';

import type { EmailOpens } from '../../shared/email-tracking';
import { opensSummary, opensText } from './opens';

const last: EmailOpens = {
  sentAt: '2026-12-20T10:00:00.000Z',
  openedAt: null,
  lastOpenedAt: null,
  opens: 0,
  maybeOpenedAt: null,
};
const at = '2026-12-20T11:00:00.000Z';

it('says whether they opened it, maybe, or not', () => {
  expect(opensText(last)).toBe('Not opened yet');
  expect(opensText({ ...last, maybeOpenedAt: at })).toBe('Maybe opened');
  expect(opensText({ ...last, openedAt: at, lastOpenedAt: at, opens: 3 })).toMatch(
    /^Opened 3 times, /,
  );
});

it('sums up all their emails', () => {
  expect(opensSummary({ sent: 3, opened: 0, maybe: 0, last })).toBe(
    '3 emails sent from here, never opened',
  );
  expect(opensSummary({ sent: 2, opened: 0, maybe: 1, last })).toBe(
    '2 emails sent from here, maybe opened',
  );
  expect(opensSummary({ sent: 3, opened: 1, maybe: 1, last })).toBe(
    '3 emails sent from here, 1 opened',
  );
});
