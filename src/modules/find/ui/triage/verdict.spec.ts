import { describe, expect, it } from 'vitest';

import { quoted } from '../../../../sdk/ui';

import '../../../../testing/trade';

import type { DiscoveryCriterionResult, QualificationReason } from '../../shared/types';
import { alertsOf, plainText, shortCriterion, standingOf, verdictOf, whyRejected } from './verdict';

const RENT = 'Offers room hire or bookings to the public';
const ACTIVE = 'Business is operating';
const ZONE = 'Matches the requested area (all of France)';

const unmet = (criterion: string): DiscoveryCriterionResult => ({
  criterion,
  verdict: 'no',
  evidence: 'No rental offer found.',
  sources: [],
});

const item = (
  status: 'qualified' | 'to_check' | 'not_qualified',
  reasons: QualificationReason[],
  criteria: DiscoveryCriterionResult[] = [],
) => ({ qualification: { status, reasons }, criteria });

describe('plainText', () => {
  it('drops parenthesised notes and clauses that quote a NAF code', () => {
    expect(
      plainText(
        'Seniors’ club (association, address “Town hall”); the NAF code “operation of arts venues” is administrative. No public rental or booking offer found.',
      ),
    ).toBe('Seniors’ club. No public rental or booking offer found.');
  });

  it('drops a whole sentence about the NAF code', () => {
    expect(
      plainText(
        'It is a local hunting association. NAF code 90.04Z (operation of arts venues) seems to be a classification error. No rental offer found.',
      ),
    ).toBe('It is a local hunting association. No rental offer found.');
  });

  it('cuts an unclosed parenthesis left by a truncated text', () => {
    expect(plainText('Doesn’t rent (Seniors’ club; the NAF code “op…')).toBe('Doesn’t rent.');
  });

  it('keeps the text without parentheses when nothing else is left', () => {
    expect(plainText('Code NAF 90.04Z')).toBe('Code NAF 90.04Z.');
    expect(plainText('')).toBe('');
    expect(plainText(null)).toBe('');
  });

  it('capitalises and adds a final period', () => {
    expect(plainText('  address in Aucamville  ')).toBe('Address in Aucamville.');
  });
});

describe('shortCriterion', () => {
  it('gives the short name of known criteria', () => {
    expect(shortCriterion(ACTIVE)).toBe('In business');
    expect(shortCriterion(RENT)).toBe('Rents out rooms or takes bookings');
    expect(shortCriterion(ZONE)).toBe('In the requested area');
  });

  it('keeps the part before a parenthesis', () => {
    expect(
      shortCriterion(
        'Doesn’t offer an online booking module on its website (booking by phone only)',
      ),
    ).toBe('Doesn’t offer an online booking module on its website');
  });

  it('cuts a long label at a comma', () => {
    expect(
      shortCriterion(
        'Offers to rent its space for concerts, parties, residencies, film shoots or private events',
      ),
    ).toBe('Offers to rent its space for concerts');
  });

  it('leaves a short label untouched, and shows where a very long one is cut', () => {
    expect(shortCriterion('Has a stage')).toBe('Has a stage');
    expect(shortCriterion('mot '.repeat(30))).toMatch(/^(?:mot )+mot…$/);
  });
});

describe('verdictOf', () => {
  it('returns null before verification', () => {
    expect(verdictOf({ qualification: null, criteria: [] })).toBeNull();
  });

  it('gives the blocking reason first', () => {
    const blocked = item('not_qualified', [
      { tone: 'warn', text: 'No website' },
      { tone: 'danger', text: `${RENT}: no (Seniors’ club; the NAF code “op…)` },
      { tone: 'danger', text: 'Off target (neither a studio nor a venue for hire)' },
    ]);
    expect(verdictOf(blocked)).toEqual({
      tone: 'danger',
      text: 'Doesn’t rent rooms to the public',
      action: null,
    });
  });

  it('names a failed search criterion by its short label', () => {
    const criterion =
      'Offers to rent its space for concerts, parties, residencies, film shoots or private events';
    const summary = verdictOf(
      item(
        'not_qualified',
        [
          {
            tone: 'danger',
            text: 'Criterion not met: Offers to rent its space for concerts, parties, residen…',
          },
        ],
        [unmet(criterion)],
      ),
    );
    expect(summary?.text).toBe(
      'Doesn’t meet this criterion: Offers to rent its space for concerts',
    );
  });

  it('tells what to check, and keeps small doubts for later', () => {
    const summary = verdictOf(
      item('to_check', [
        { tone: 'warn', text: '1 uncertain criterion' },
        { tone: 'warn', text: 'No website' },
      ]),
    );
    expect(summary).toMatchObject({ tone: 'warn', text: 'No website' });
    expect(summary?.action).toContain('Google Maps');
  });

  it('says when a candidate matches', () => {
    const matching = item('qualified', [
      { tone: 'warn', text: 'Email not confirmed (DNS didn’t answer in time)' },
      { tone: 'ok', text: 'Valid phone (+33536495771)' },
    ]);
    expect(verdictOf(matching)).toEqual({
      tone: 'ok',
      text: 'They match your request',
      action: null,
    });
  });
});

describe('alertsOf', () => {
  it('skips the verdict, the criteria and the contacts, already on the card', () => {
    const alerts = alertsOf(
      item('not_qualified', [
        { tone: 'danger', text: `${RENT}: no (evidence)` },
        { tone: 'danger', text: 'Criterion not met: Accueille…' },
        { tone: 'danger', text: 'Off target (neither a studio nor a venue for hire)' },
        { tone: 'warn', text: `${ACTIVE}: uncertain` },
        { tone: 'warn', text: '3 uncertain criteria' },
        { tone: 'warn', text: 'No website' },
        { tone: 'warn', text: 'Invalid phone: Premium-rate number' },
        { tone: 'warn', text: 'No valid contact (no phone or email)' },
        { tone: 'ok', text: 'Company active in the register (NAF 90.04Z)' },
      ]),
    );
    expect(alerts.map(({ text }) => text)).toEqual([
      'Off target: neither a studio nor a venue that rents out its rooms',
      'No website',
    ]);
  });
});

describe('whyRejected', () => {
  it('gives the chosen reason, your own words, or both', () => {
    expect(whyRejected({ code: 'out_of_area', note: null })).toBe('Outside the area');
    expect(whyRejected({ code: 'out_of_area', note: 'too far' })).toBe(
      `Outside the area, ${quoted('too far')}`,
    );
    expect(whyRejected({ code: 'other', note: 'too far' })).toBe(quoted('too far'));
    expect(whyRejected({ code: 'other', note: null })).toBe('Other');
    expect(whyRejected({ code: null, note: null })).toBe('');
  });
});

describe('standingOf', () => {
  const base = { statusReason: null, rejectReason: null, verifyState: 'done' as const };

  it('says what was decided, and why', () => {
    const doubtful = item('to_check', [{ tone: 'warn', text: 'No website' }]);
    expect(standingOf({ ...doubtful, ...base, status: 'pending' }, false)).toEqual({
      tone: 'warn',
      text: 'To check',
      why: 'No website',
    });
    expect(
      standingOf(
        {
          ...doubtful,
          ...base,
          status: 'rejected',
          rejectReason: { code: 'out_of_area', note: null },
        },
        false,
      ),
    ).toEqual({ tone: 'none', text: 'You rejected it', why: 'Outside the area' });
    expect(
      standingOf(
        {
          ...doubtful,
          ...base,
          status: 'duplicate',
          statusReason: 'Already in your clients (no. 12, same website (alma.fr))',
        },
        false,
      ),
    ).toEqual({
      tone: 'none',
      text: 'Known already',
      why: 'Already one of our clients, with the same website',
    });
  });

  it('knows a check still going from one that was cut', () => {
    const waiting = {
      ...base,
      qualification: null,
      criteria: [],
      status: 'pending' as const,
      verifyState: 'queued' as const,
    };
    expect(standingOf(waiting, true).text).toBe('Checking');
    expect(standingOf(waiting, false).text).toBe('Not checked yet');
  });
});
