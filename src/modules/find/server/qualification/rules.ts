/**
 * Automatic qualification of a search candidate, on top of the user's criteria: mandatory criteria, checks on the site,
 * the company and the contact details, score. Pure functions, tested in rules.spec.ts.
 *
 * - qualified: every mandatory criterion is “yes”, no criterion is contradicted, no blocking signal, score ≥ threshold;
 * - not_qualified: a criterion (mandatory or not) is contradicted, off target, company closed in the register, or site
 *   unreachable with no other proof that it exists;
 * - to_check: everything else (uncertainty, invalid contact, score under the threshold…).
 */

import { dropTrunkZero, nanpCountry, searchFit } from '../../../../sdk/server.js';
import type {
  DiscoveryChecks,
  DiscoveryCriterionResult,
  DiscoveryQualificationResult,
  EmailCheck,
  PhoneCheck,
  QualificationReason,
} from '../../shared/types.js';

// --- Phone -----------------------------------------------------------------------------------------------------------

/** Dialing code and national form (0 + digits) of the countries we prospect first */
const NATIONAL_FORMATS: Record<string, { code: string; national: RegExp }> = {
  FR: { code: '33', national: /^0([1-9]\d{8})$/ },
  CH: { code: '41', national: /^0([1-9]\d{8})$/ },
  BE: { code: '32', national: /^0([1-9]\d{7,8})$/ },
  LU: { code: '352', national: /^(\d{6,11})$/ },
};

/** Number of digits after the dialing code, per known code */
const SUBSCRIBER_LENGTH: Record<string, RegExp> = {
  '33': /^[1-9]\d{8}$/,
  '41': /^[1-9]\d{8}$/,
  '32': /^[1-9]\d{7,8}$/,
  '352': /^\d{6,11}$/,
};

const COUNTRY_OF_CODE: Record<string, string> = { '33': 'FR', '41': 'CH', '32': 'BE', '352': 'LU' };

/** Dialing code of an E.164 number among those we know (longest first) */
function callingCode(e164: string): string | null {
  const digits = e164.slice(1);
  for (const code of ['352', '33', '41', '32']) if (digits.startsWith(code)) return code;
  if (digits.startsWith('1')) return '1';
  return null;
}

/**
 * Phone number read in the candidate's country: converted to E.164, then judged plausible (length for the dialing code,
 * real North American area code). A national number from a country we cannot read is “invalid”: we never present it as
 * good.
 */
export function checkPhoneNumber(
  raw: string | null | undefined,
  country: string | null | undefined,
): PhoneCheck {
  const value = (raw ?? '').replace(/^tel:/i, '').trim();
  if (!value) return { status: 'none', raw: null, e164: null, detail: null };
  const invalid = (detail: string): PhoneCheck => ({
    status: 'invalid',
    raw: value,
    e164: null,
    detail,
  });
  if (/[a-z]/i.test(value.replace(/^\+/, ''))) return invalid('Contains letters');
  let digits = dropTrunkZero(value).replace(/[\s.()/-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  const upper = (country ?? 'FR').toUpperCase();

  let e164: string | null = null;
  if (digits.startsWith('+')) e164 = digits;
  else if (upper === 'CA' || upper === 'US') {
    const match = /^1?([2-9]\d{2}[2-9]\d{6})$/.exec(digits);
    if (match) e164 = `+1${match[1]}`;
  } else {
    const format = NATIONAL_FORMATS[upper];
    const match = format?.national.exec(digits);
    if (format && match) e164 = `+${format.code}${match[1]}`;
  }
  if (!e164 || !/^\+[1-9]\d{6,14}$/.test(e164)) {
    return invalid(
      NATIONAL_FORMATS[upper] || upper === 'CA' || upper === 'US'
        ? 'Number format can’t be read'
        : `National number from an unsupported country (${upper}): to check`,
    );
  }

  const code = callingCode(e164);
  if (code === '1') {
    const nanp = nanpCountry(e164);
    if (!nanp) return { ...invalid('Unknown or non-geographic North American area code'), e164 };
    if ((upper === 'CA' || upper === 'US') && nanp !== upper)
      return {
        status: 'valid',
        raw: value,
        e164,
        detail: `${nanp} number, business in ${upper}`,
      };
    return { status: 'valid', raw: value, e164, detail: null };
  }
  if (code) {
    const subscriber = e164.slice(1 + code.length);
    if (!SUBSCRIBER_LENGTH[code]!.test(subscriber))
      return { ...invalid('Wrong number of digits for this country'), e164 };
    if (code === '33' && /^8(9|36)/.test(subscriber))
      return { ...invalid('Premium-rate number'), e164 };
    const phoneCountry = COUNTRY_OF_CODE[code];
    if (country && phoneCountry && phoneCountry !== upper)
      return {
        status: 'valid',
        raw: value,
        e164,
        detail: `${phoneCountry} dialling code, business in ${upper}`,
      };
  }
  return { status: 'valid', raw: value, e164, detail: null };
}

// --- Email
// -------------------------------------------------------------------------------------------------------------

/** Syntax of an address (reasonable local part, domain with a dot and an alphabetic extension) */
export function emailSyntax(
  raw: string | null | undefined,
): { email: string; domain: string } | null {
  const value = (raw ?? '')
    .trim()
    .replace(/^mailto:/i, '')
    .split('?')[0]!
    .trim()
    .toLowerCase();
  const match =
    /^([a-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/.exec(
      value,
    );
  if (!match) return null;
  const local = match[1]!;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  return { email: value, domain: match[2]! };
}

/** Example or filler domains: never real mailboxes */
const PLACEHOLDER_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.fr',
  'domain.com',
  'email.com',
  'test.com',
]);

export function isPlaceholderDomain(domain: string): boolean {
  return PLACEHOLDER_DOMAINS.has(domain);
}

// --- Company
// -----------------------------------------------------------------------------------------------------------

/** Labels of the most common NAF codes among studios and venues */
const NAF_LABELS: Record<string, string> = {
  '59.20Z': 'Sound recording and music publishing',
  '59.11A': 'Production of films and television programmes',
  '59.11B': 'Production of corporate and advertising films',
  '59.12Z': 'Film and programme post-production',
  '90.01Z': 'Performing arts',
  '90.02Z': 'Support activities for performing arts',
  '90.03A': 'Visual arts creation',
  '90.03B': 'Other artistic creation',
  '90.04Z': 'Operation of arts venues',
  '56.30Z': 'Bars and pubs',
  '56.10A': 'Restauration traditionnelle',
  '93.29Z': 'Other leisure and recreation activities',
  '93.12Z': 'Sports clubs',
  '68.20A': 'Letting of housing',
  '68.20B': 'Letting of land and other property',
  '77.29Z': 'Rental and leasing of other personal and household goods',
  '77.39Z': 'Rental and leasing of other machinery and equipment',
  '82.30Z': 'Organisation of fairs, trade shows and conferences',
  '85.52Z': 'Enseignement culturel',
  '94.99Z': 'Other membership organisations (association)',
  '47.59B': 'Retail sale of other household equipment',
  '47.63Z': 'Retail sale of music and video recordings',
};

export function nafLabel(code: string | null | undefined): string | null {
  return code ? (NAF_LABELS[code.toUpperCase()] ?? null) : null;
}

// --- Qualification
// -----------------------------------------------------------------------------------------------------

export interface QualificationInput {
  /** Labels of the mandatory criteria, aligned with `mandatory` */
  mandatoryLabels: readonly string[];
  mandatory: readonly DiscoveryCriterionResult[];
  criteria: readonly DiscoveryCriterionResult[];
  fitScore: number | null;
  entityType: string | null;
  checks: DiscoveryChecks | null;
  googleMapsUrl: string | null;
  threshold: number;
}

const short = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function emailReason(email: EmailCheck): QualificationReason | null {
  switch (email.status) {
    case 'valid':
      return { tone: 'ok', text: `Valid email (server ${email.mx ?? 'for mail'} found)` };
    case 'no_mx':
      return {
        tone: 'warn',
        text: `Email with no mail server (${email.domain}): invalid`,
      };
    case 'invalid':
      return { tone: 'warn', text: `Invalid email: ${email.detail ?? email.value}` };
    case 'unknown':
      return { tone: 'warn', text: 'Email not confirmed (DNS didn’t answer in time)' };
    default:
      return null;
  }
}

/** Qualification and readable reasons, in order: blocking, then to check, then passed checks */
export function qualify(input: QualificationInput): DiscoveryQualificationResult {
  const danger: string[] = [];
  const warn: string[] = [];
  const ok: string[] = [];

  // Mandatory criteria
  input.mandatoryLabels.forEach((label, index) => {
    const result = input.mandatory[index];
    if (!result) warn.push(`Not verified: ${label}`);
    else if (result.verdict === 'no') danger.push(`${label}: no (${short(result.evidence)})`);
    else if (result.verdict === 'unclear') warn.push(`${label}: uncertain`);
  });
  const mandatoryOk =
    input.mandatoryLabels.length > 0 &&
    input.mandatoryLabels.every((_, index) => input.mandatory[index]?.verdict === 'yes');
  if (mandatoryOk) ok.push('Required criteria met');

  // User's criteria
  const contradicted = input.criteria.filter((criterion) => criterion.verdict === 'no');
  for (const criterion of contradicted)
    danger.push(`Criterion not met: ${short(criterion.criterion)}`);
  const unclear = input.criteria.filter((criterion) => criterion.verdict === 'unclear').length;
  if (unclear > 0) warn.push(`${unclear} uncertain ${unclear > 1 ? 'criteria' : 'criterion'}`);

  if (input.entityType === 'other') danger.push(searchFit().outOfScope);

  // Automatic checks
  const checks = input.checks;
  let blockingFlag = false;
  if (!checks) {
    warn.push('Automatic checks not done yet');
    blockingFlag = true;
  } else {
    const { website, company, phone, email } = checks;
    if (company.status === 'closed' && company.method === 'siret') {
      danger.push(
        `Company closed in the register${company.officialName ? ` (${company.officialName})` : ''}`,
      );
    } else if (company.status === 'closed') {
      // Found only by name and city: often a namesake, never a reason to discard
      warn.push(
        `Company with the same name closed in the register${company.officialName ? ` (${company.officialName})` : ''}: to confirm`,
      );
    } else if (company.status === 'active') {
      ok.push(`Company active in the register${company.naf ? ` (NAF ${company.naf})` : ''}`);
    }

    const otherProof =
      !!input.googleMapsUrl || phone.status === 'valid' || company.status === 'active';
    if (website.status === 'unreachable') {
      blockingFlag = true;
      if (otherProof) warn.push(`Website unreachable (${website.detail ?? 'error'})`);
      else
        danger.push(
          `Website unreachable (${website.detail ?? 'error'}) and no other evidence that it exists`,
        );
    } else if (website.status === 'ok') ok.push('Website works');
    else if (website.status === 'none') {
      warn.push('No website');
      if (!otherProof) blockingFlag = true;
    }

    if (phone.status === 'valid') ok.push(`Valid phone (${phone.e164})`);
    else if (phone.status === 'invalid') {
      blockingFlag = true;
      warn.push(`Invalid phone: ${phone.detail ?? phone.raw}`);
    }
    if (phone.status === 'valid' && phone.detail) warn.push(phone.detail);

    const emailText = emailReason(email);
    if (emailText) (emailText.tone === 'ok' ? ok : warn).push(emailText.text);
    if (email.status === 'invalid' || email.status === 'no_mx') blockingFlag = true;

    if (phone.status !== 'valid' && email.status !== 'valid') {
      blockingFlag = true;
      warn.push('No valid contact (no phone or email)');
    }
  }

  // Score
  const score = input.fitScore ?? 0;
  if (score < input.threshold) warn.push(`Score ${score} below the threshold (${input.threshold})`);
  else ok.push(`Score ${score} ≥ ${input.threshold}`);

  const hardWarnings = warn.filter((text) => !isSoftWarning(text));
  const status =
    danger.length > 0
      ? 'not_qualified'
      : mandatoryOk && !blockingFlag && score >= input.threshold && hardWarnings.length === 0
        ? 'qualified'
        : 'to_check';
  return {
    status,
    reasons: [
      ...danger.map((text) => ({ tone: 'danger' as const, text })),
      ...warn.map((text) => ({ tone: 'warn' as const, text })),
      ...ok.map((text) => ({ tone: 'ok' as const, text })),
    ],
  };
}

/**
 * Warnings that do not prevent “qualified”: uncertain user criteria (the score already counts them), no confirmed email
 * when the phone number is good, dialing code of a neighboring country.
 */
function isSoftWarning(text: string): boolean {
  return (
    /uncertain criteri(?:on|a)$/.test(text) ||
    text.startsWith('Email not confirmed') ||
    /^[A-Z]{2} (?:dialling code|number), /.test(text)
  );
}
