/**
 * Verdict on a candidate in simple words: one sentence, and what to check when a doubt remains. Computed from the
 * server's reasons (services/qualification/rules.ts qualify), in their order: blocking, to check, then checks passed.
 * Pure functions, tested in verdict.spec.ts.
 */
import {
  capitalize,
  currentLocale,
  knownFits,
  quoted,
  searchFit,
  tr,
  trServer,
} from '../../../../sdk/ui';
import type { DiscoveryItem, QualificationReason, RejectReasonInput } from '../../shared/types';
import { rejectLabel } from './reject-reason';
import type { Tone } from './checks';
import { knownAs } from './known';

export interface VerdictLine {
  tone: QualificationReason['tone'];
  /** Short sentence, without a final period (“Doesn't rent out rooms to the public”) */
  text: string;
  /** What to do to clear up the doubt, with its period */
  action: string | null;
}
type Wording = Omit<VerdictLine, 'tone'>;

/** Criteria verified for every search (DISCOVERY_MANDATORY_CRITERIA), recognised by the start of their label */
const MANDATORY = [
  {
    prefix: 'Business is operating',
    short: tr('In business'),
    no: tr('Seems closed or inactive'),
    unclear: tr('Not sure they are still open'),
    check: tr('Check that they are still open (reviews, calendar or recent posts).'),
  },
  {
    prefix: 'Matches the requested area',
    short: tr('In the requested area'),
    no: tr('Outside the requested area'),
    unclear: tr('Not sure they are in the area'),
    check: tr('Check their address: it must be in the requested area.'),
  },
];
/** Between the two, the trade criterion, written by a module */
const mandatoryOf = (text: string) =>
  MANDATORY.find(({ prefix }) => text.startsWith(prefix)) ??
  knownFits()
    .filter(({ label }) => text.startsWith(label.slice(0, 60)))
    .map((fit) => ({
      short: trServer(fit.short),
      no: trServer(fit.no),
      unclear: trServer(fit.unclear),
      check: trServer(fit.check),
    }))[0];

/* ---- Text cleanup ------------------------------------------------------------------------------------------------ */

/** Technical fragment: NAF or APE code, SIREN, SIRET (removed from the displayed sentence) */
const TECHNICAL = /\b(?:NAF|APE|SIREN|SIRET)\b/i;

const withPeriod = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

const trimEnd = (text: string) => text.replace(/[,;:\s]+$/, '');

/**
 * AI text made readable: without notes in parentheses, without sentences or sentence fragments (separated by “;”) that
 * quote a code (NAF, SIRET…), spacing tidied, capital at the start and final period. Returns the text without
 * parentheses if nothing else is left.
 */
export function plainText(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw.replace(/\s+/g, ' ').trim();
  // Nested parentheses: removed from the inside out
  for (let guard = 0; guard < 5 && /\([^()]*\)/.test(text); guard++)
    text = text.replace(/\s*\([^()]*\)/g, '');
  // Parenthesis opened and never closed (text truncated by the server): cut before it
  const withoutParens = text.replace(/\s*\([^)]*$/, '').trim();

  const sentences = withoutParens
    .split(/(?<=[.!?])\s+/)
    .map((sentence) =>
      sentence
        .split(/\s*;\s*/)
        .filter((clause) => clause && !TECHNICAL.test(clause))
        .join('; ')
        .trim(),
    )
    .filter((sentence) => sentence.replace(/[.!?…\s]/g, '').length > 0)
    .map((sentence) => withPeriod(capitalize(trimEnd(sentence.replace(/\s+([,.!?])/g, '$1')))));
  const result = sentences.join(' ').trim();
  if (result) return result;
  return withoutParens ? withPeriod(capitalize(withoutParens)) : '';
}

/**
 * Short label of a criterion: the short name of the criteria verified everywhere, otherwise the first part (before “(”
 * or “:”, then before a comma if still long).
 */
export function shortCriterion(label: string): string {
  const mandatory = mandatoryOf(label);
  if (mandatory) return mandatory.short;
  const full = label.replace(/\s+/g, ' ').trim();
  let short = full.split(/\s*[(:]/)[0]?.trim() || full;
  if (short.length > 64) {
    const comma = short.indexOf(', ', 24);
    if (comma > 0) short = short.slice(0, comma);
  }
  if (short.length <= 72) return trimEnd(short);
  const cut = short.lastIndexOf(' ', 64);
  return `${trimEnd(short.slice(0, cut > 24 ? cut : 64))}…`;
}

/** A label reused in the middle of a sentence: “Hors zone” → “hors zone” */
export const inside = (label: string): string =>
  label.charAt(0).toLocaleLowerCase(currentLocale()) + label.slice(1);

/** Why it was rejected: the chosen reason, or your words if they say it all; empty without a reason */
export function whyRejected({ code, note }: RejectReasonInput): string {
  const label = code && !(code === 'other' && note) ? rejectLabel(code) : '';
  return [label, note && quoted(note)].filter(Boolean).join(', ');
}

/* ---- Verdict ----------------------------------------------------------------------------------------------------- */

type Judged = Pick<DiscoveryItem, 'qualification' | 'criteria'>;

/** Server reason, translated if it is known */
const serverText = (text: string) => trServer(plainText(text).replace(/\.$/, ''));

function dangerWording(text: string, item: Judged): Wording {
  const mandatory = mandatoryOf(text);
  if (mandatory) return { text: mandatory.no, action: null };
  if (text.startsWith('Criterion not met: ')) {
    // The server truncates a long criterion: recover the real one
    const start = text.slice('Criterion not met: '.length).replace(/…$/, '').trim();
    const full = item.criteria.find(({ criterion }) => criterion.startsWith(start))?.criterion;
    return {
      text: tr('Doesn’t meet this criterion: {criterion}', {
        criterion: shortCriterion(full ?? start),
      }),
      action: null,
    };
  }
  if (text.startsWith('Off target'))
    return { text: trServer(searchFit().outOfScope), action: null };
  if (text.startsWith('Company closed in the register'))
    return { text: tr('Closed in the company register'), action: null };
  if (text.startsWith('Website unreachable'))
    return { text: tr('Website unreachable and no other evidence that it exists'), action: null };
  return { text: serverText(text), action: null };
}

function warnWording(text: string): Wording {
  const mandatory = mandatoryOf(text);
  if (mandatory) return { text: mandatory.unclear, action: mandatory.check };
  if (text.startsWith('Not verified:'))
    return {
      text: tr('Not checked yet: {text}', {
        text: shortCriterion(text.slice('Not verified:'.length)),
      }),
      action: tr('Check what I found and decide.'),
    };
  if (text.startsWith('Company with the same name closed'))
    return {
      text: tr('A company with the same name is closed in the register'),
      action: tr('Check that it isn’t theirs (SIRET in the website’s legal notice).'),
    };
  if (text.startsWith('Website unreachable'))
    return {
      text: tr('Their website doesn’t respond'),
      action: tr('Check that they still exist (Google Maps listing, social media, phone).'),
    };
  if (text === 'No website')
    return {
      text: tr('No website'),
      action: tr('Find evidence that they exist: Google Maps listing or social media.'),
    };
  if (text.startsWith('Invalid phone'))
    return {
      text: tr('Invalid phone number'),
      action: tr('Find a valid number before calling.'),
    };
  if (/^(?:invalid )?email/i.test(text))
    return {
      text: serverText(text),
      action: tr('Find another email address, or call.'),
    };
  if (text.startsWith('No valid contact'))
    return {
      text: tr('No valid phone or email'),
      action: tr('Find a way to contact them.'),
    };
  if (/^Score \d+ below the threshold/.test(text))
    return {
      text: tr('Only a fair match for the search'),
      action: tr('Read the criteria below and decide.'),
    };
  if (text.startsWith('Automatic checks'))
    return {
      text: serverText(text),
      action: tr('Check them again further down, it’s free.'),
    };
  return { text: serverText(text), action: tr('Check what I found and decide.') };
}

const lineOf = ({ tone, text }: QualificationReason, item: Judged): VerdictLine => ({
  tone,
  ...(tone === 'danger' ? dangerWording(text, item) : warnWording(text)),
});

/** Doubts that don't prevent suiting (same rule as rules.ts isSoftWarning) */
const isSoft = ({ text }: QualificationReason) =>
  /uncertain criteri(?:on|a)$/.test(text) ||
  /^(?:Email not confirmed|[A-Z]{2} (?:dialling code|number), )/.test(text);

/** Already said lower on the card: each criterion with its evidence, each contact with its validity */
const isShownBelow = ({ text }: QualificationReason) =>
  !!mandatoryOf(text) ||
  /uncertain criteri(?:on|a)$/.test(text) ||
  /^(?:Criterion not met|Not verified|(?:Invalid|Valid) (?:phone|email)|[A-Z]{2} (?:dialling code|number), |Email|No valid contact)/.test(
    text,
  );

/** Main reason: the first blocking one, otherwise the first real doubt */
function mainReason({ qualification }: Judged): QualificationReason | undefined {
  const reasons = qualification?.reasons ?? [];
  if (qualification?.status === 'not_qualified')
    return reasons.find(({ tone }) => tone === 'danger');
  const doubts = reasons.filter(({ tone }) => tone === 'warn');
  return doubts.find((reason) => !isSoft(reason)) ?? doubts[0];
}

/** The verdict in one sentence; null until verification is done */
export function verdictOf(item: Judged): VerdictLine | null {
  const status = item.qualification?.status;
  if (!status) return null;
  if (status === 'qualified')
    return { tone: 'ok', text: tr('They match your request'), action: null };
  const main = mainReason(item);
  if (main) return lineOf(main, item);
  return status === 'not_qualified'
    ? { tone: 'danger', text: tr('A clear reason to reject them'), action: null }
    : {
        tone: 'warn',
        text: tr('A doubt to settle'),
        action: tr('Check what I found and decide.'),
      };
}

/** The other warnings to know before deciding, without repeating the verdict or what the card shows further down */
export function alertsOf(item: Judged): VerdictLine[] {
  const { qualification } = item;
  const main = qualification?.status === 'qualified' ? undefined : mainReason(item);
  return (qualification?.reasons ?? [])
    .filter((reason) => reason !== main && reason.tone !== 'ok' && !isShownBelow(reason))
    .map((reason) => lineOf(reason, item));
}

/* ---- In the table ------------------------------------------------------------------------------------------------- */

export interface Standing {
  tone: Tone;
  text: string;
  /** Why, in smaller text */
  why: string | null;
}
const FITS = {
  qualified: { tone: 'ok', text: tr('Matches') },
  to_check: { tone: 'warn', text: tr('To check') },
  not_qualified: { tone: 'danger', text: tr('Doesn’t fit') },
} as const;

/** Where a candidate stands, in two words */
export function standingOf(
  item: Judged & Pick<DiscoveryItem, 'status' | 'statusReason' | 'rejectReason' | 'verifyState'>,
  active: boolean,
): Standing {
  if (item.status === 'accepted') return { tone: 'ok', text: tr('You kept it'), why: null };
  if (item.status === 'rejected')
    return {
      tone: 'none',
      text: tr('You rejected it'),
      why: (item.rejectReason && whyRejected(item.rejectReason)) || null,
    };
  const known = knownAs(item);
  if (known) return { tone: 'none', text: tr('Known already'), why: known.text };
  if (item.qualification) {
    const { status } = item.qualification;
    return { ...FITS[status], why: status === 'qualified' ? null : verdictOf(item)!.text };
  }
  return active && item.verifyState !== 'error'
    ? { tone: 'none', text: tr('Checking'), why: null }
    : { tone: 'warn', text: tr('Not checked yet'), why: null };
}
