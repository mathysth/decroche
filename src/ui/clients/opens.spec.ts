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

it('dit s’il a ouvert, peut-être, ou pas', () => {
  expect(opensText(last)).toBe('Pas encore ouvert');
  expect(opensText({ ...last, maybeOpenedAt: at })).toBe('Peut-être ouvert');
  expect(opensText({ ...last, openedAt: at, lastOpenedAt: at, opens: 3 })).toMatch(
    /^Ouvert 3 fois, /,
  );
});

it('résume tous ses e-mails', () => {
  expect(opensSummary({ sent: 3, opened: 0, maybe: 0, last })).toBe(
    '3 e-mails envoyés d’ici, jamais ouvert',
  );
  expect(opensSummary({ sent: 2, opened: 0, maybe: 1, last })).toBe(
    '2 e-mails envoyés d’ici, peut-être ouvert',
  );
  expect(opensSummary({ sent: 3, opened: 1, maybe: 1, last })).toBe(
    '3 e-mails envoyés d’ici, 1 ouvert',
  );
});
