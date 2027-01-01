import { describe, expect, it } from 'vitest';

import '../../../../testing/trade.js';

import type { DiscoveryChecks, DiscoveryCriterionResult } from '../../shared/types.js';
import {
  checkPhoneNumber,
  emailSyntax,
  nafLabel,
  qualify,
  type QualificationInput,
} from './rules.js';

const yes = (criterion: string): DiscoveryCriterionResult => ({
  criterion,
  verdict: 'yes',
  evidence: 'Seen on the website',
  sources: ['https://a.fr'],
});
const MANDATORY = ['Business is operating', 'Rents to the public', 'Zone'];

const goodChecks: DiscoveryChecks = {
  website: {
    status: 'ok',
    url: 'https://a.fr',
    finalUrl: 'https://a.fr/',
    httpStatus: 200,
    detail: null,
  },
  company: {
    status: 'active',
    method: 'siret',
    siret: '73282932000074',
    siren: '732829320',
    officialName: 'STUDIO A',
    naf: '59.20Z',
    nafLabel: 'Sound recording and music publishing',
    address: 'Lyon',
    detail: null,
  },
  phone: { status: 'valid', raw: '04 72 00 00 00', e164: '+33472000000', detail: null },
  email: { status: 'valid', value: 'contact@a.fr', domain: 'a.fr', mx: 'mx.a.fr', detail: null },
  checkedAt: '2026-12-19T10:00:00.000Z',
};

const base: QualificationInput = {
  mandatoryLabels: MANDATORY,
  mandatory: MANDATORY.map(yes),
  criteria: [yes('At least 2 rooms')],
  fitScore: 80,
  entityType: 'studio',
  checks: goodChecks,
  googleMapsUrl: null,
  threshold: 60,
};

describe('qualify', () => {
  it('qualifies when everything is met', () => {
    const result = qualify(base);
    expect(result.status).toBe('qualified');
    expect(result.reasons.every((reason) => reason.tone === 'ok')).toBe(true);
  });

  it('not qualified if a mandatory criterion is contradicted', () => {
    const result = qualify({
      ...base,
      mandatory: [
        { ...yes(MANDATORY[0]!), verdict: 'no', evidence: 'Permanently closed' },
        ...base.mandatory.slice(1),
      ],
    });
    expect(result.status).toBe('not_qualified');
    expect(result.reasons[0]).toEqual({
      tone: 'danger',
      text: 'Business is operating: no (Permanently closed)',
    });
  });

  it('not qualified if a search criterion is contradicted', () => {
    const result = qualify({ ...base, criteria: [{ ...yes('At least 2 rooms'), verdict: 'no' }] });
    expect(result.status).toBe('not_qualified');
  });

  it('not qualified if the company is closed in the register', () => {
    const result = qualify({
      ...base,
      checks: { ...goodChecks, company: { ...goodChecks.company, status: 'closed' } },
    });
    expect(result.status).toBe('not_qualified');
  });

  it('to confirm, not rejected, if only a company with the same name, found by name and city, is closed', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        company: { ...goodChecks.company, status: 'closed', method: 'name_city' },
      },
    });
    expect(result.status).toBe('to_check');
    expect(result.reasons.some((r) => r.text.startsWith('Company with the same name closed'))).toBe(
      true,
    );
  });

  it('not qualified if the website is unreachable with no other evidence', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        website: { ...goodChecks.website, status: 'unreachable', detail: 'HTTP 404' },
        company: { ...goodChecks.company, status: 'not_found' },
        phone: { status: 'none', raw: null, e164: null, detail: null },
      },
    });
    expect(result.status).toBe('not_qualified');
  });

  it('to check if the website is unreachable but the phone number is good', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        website: { ...goodChecks.website, status: 'unreachable', detail: 'HTTP 500' },
      },
    });
    expect(result.status).toBe('to_check');
  });

  it('to check if a mandatory criterion is uncertain', () => {
    const result = qualify({
      ...base,
      mandatory: [{ ...yes(MANDATORY[0]!), verdict: 'unclear' }, ...base.mandatory.slice(1)],
    });
    expect(result.status).toBe('to_check');
  });

  it('to check for a candidate verified before mandatory criteria existed', () => {
    expect(qualify({ ...base, mandatory: [] }).status).toBe('to_check');
  });

  it('to check if the score is below the threshold (adjustable)', () => {
    expect(qualify({ ...base, fitScore: 55 }).status).toBe('to_check');
    expect(qualify({ ...base, fitScore: 55, threshold: 50 }).status).toBe('qualified');
  });

  it('to check if the email has no mail server', () => {
    const result = qualify({
      ...base,
      checks: { ...goodChecks, email: { ...goodChecks.email, status: 'no_mx', mx: null } },
    });
    expect(result.status).toBe('to_check');
    expect(result.reasons.some((reason) => reason.text.includes('with no mail server'))).toBe(true);
  });

  it('to check without any valid contact', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        phone: { status: 'none', raw: null, e164: null, detail: null },
        email: { status: 'none', value: null, domain: null, mx: null, detail: null },
      },
    });
    expect(result.status).toBe('to_check');
  });

  it('stays qualified with an uncertain search criterion (the score already counts it)', () => {
    expect(
      qualify({ ...base, criteria: [{ ...yes('At least 2 rooms'), verdict: 'unclear' }] }).status,
    ).toBe('qualified');
  });

  it('not qualified if off target', () => {
    expect(qualify({ ...base, entityType: 'other' }).status).toBe('not_qualified');
  });

  it('to check until the automatic checks are done', () => {
    expect(qualify({ ...base, checks: null }).status).toBe('to_check');
  });
});

describe('checkPhoneNumber', () => {
  it('turns a French national number into E.164', () => {
    expect(checkPhoneNumber('04 72 10 20 30', 'FR')).toMatchObject({
      status: 'valid',
      e164: '+33472102030',
    });
    expect(checkPhoneNumber('+33 6 12 34 56 78', null)).toMatchObject({
      status: 'valid',
      e164: '+33612345678',
    });
  });

  it('reads Switzerland, Belgium and North America', () => {
    expect(checkPhoneNumber('022 345 67 89', 'CH')).toMatchObject({
      status: 'valid',
      e164: '+41223456789',
    });
    expect(checkPhoneNumber('02 123 45 67', 'BE')).toMatchObject({
      status: 'valid',
      e164: '+3221234567',
    });
    expect(checkPhoneNumber('(514) 555-0123', 'CA')).toMatchObject({
      status: 'valid',
      e164: '+15145550123',
    });
  });

  it('refuses a number that is too short, premium-rate or has an unknown dialling code', () => {
    expect(checkPhoneNumber('04 72 10 20', 'FR').status).toBe('invalid');
    expect(checkPhoneNumber('+33 8 99 12 34 56', 'FR').status).toBe('invalid');
    expect(checkPhoneNumber('+1 800 555 0123', 'US').status).toBe('invalid');
    expect(checkPhoneNumber('appelez-nous', 'FR').status).toBe('invalid');
  });

  it('does not guess a national number from an unsupported country', () => {
    expect(checkPhoneNumber('030 1234567', 'DE')).toMatchObject({ status: 'invalid', e164: null });
    expect(checkPhoneNumber('+49 30 1234567', 'DE')).toMatchObject({
      status: 'valid',
      e164: '+49301234567',
    });
  });

  it('flags a dialling code from a country other than the business’s', () => {
    expect(checkPhoneNumber('+41 22 345 67 89', 'FR')).toMatchObject({
      status: 'valid',
      detail: 'CH dialling code, business in FR',
    });
  });

  it('empty → none', () => {
    expect(checkPhoneNumber('  ', 'FR').status).toBe('none');
  });
});

describe('emailSyntax', () => {
  it('accepts a well-formed address and gives its domain', () => {
    expect(emailSyntax(' Contact@Studio-A.fr ')).toEqual({
      email: 'contact@studio-a.fr',
      domain: 'studio-a.fr',
    });
    expect(emailSyntax('mailto:info@a.co.uk?subject=x')).toEqual({
      email: 'info@a.co.uk',
      domain: 'a.co.uk',
    });
  });

  it('refuses a malformed address', () => {
    for (const bad of [
      'contact@',
      'contact@studio',
      'a..b@studio.fr',
      '.a@studio.fr',
      'a b@studio.fr',
      'contact@-x.fr',
    ]) {
      expect(emailSyntax(bad)).toBeNull();
    }
  });
});

describe('nafLabel', () => {
  it('gives the label of common codes', () => {
    expect(nafLabel('59.20z')).toBe('Sound recording and music publishing');
    expect(nafLabel('01.11Z')).toBeNull();
    expect(nafLabel(null)).toBeNull();
  });
});
