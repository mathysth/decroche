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
    prefix: 'Établissement en activité',
    short: tr('En activité'),
    no: tr('Semble fermé ou inactif'),
    unclear: tr('Pas sûr qu’il soit encore ouvert'),
    check: tr('Vérifie qu’il est toujours ouvert (avis, agenda ou publications récentes).'),
  },
  {
    prefix: 'Correspond à la zone',
    short: tr('Dans la zone demandée'),
    no: tr('Hors de la zone demandée'),
    unclear: tr('Pas sûr qu’il soit dans la zone'),
    check: tr('Vérifie son adresse : elle doit être dans la zone demandée.'),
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
        .join(' ; ')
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
  if (text.startsWith('Critère non rempli : ')) {
    // The server truncates a long criterion: recover the real one
    const start = text.slice('Critère non rempli : '.length).replace(/…$/, '').trim();
    const full = item.criteria.find(({ criterion }) => criterion.startsWith(start))?.criterion;
    return {
      text: tr('Ne remplit pas ce critère : {criterion}', {
        criterion: shortCriterion(full ?? start),
      }),
      action: null,
    };
  }
  if (text.startsWith('Hors cible'))
    return { text: trServer(searchFit().outOfScope), action: null };
  if (text.startsWith('Entreprise fermée au registre'))
    return { text: tr('Fermé au registre des entreprises'), action: null };
  if (text.startsWith('Site injoignable'))
    return { text: tr('Site injoignable et aucune autre preuve qu’il existe'), action: null };
  return { text: serverText(text), action: null };
}

function warnWording(text: string): Wording {
  const mandatory = mandatoryOf(text);
  if (mandatory) return { text: mandatory.unclear, action: mandatory.check };
  if (text.startsWith('Non vérifié : '))
    return {
      text: tr('Pas encore vérifié : {text}', {
        text: shortCriterion(text.slice('Non vérifié : '.length)),
      }),
      action: tr('Relis ce que j’ai trouvé et tranche.'),
    };
  if (text.startsWith('Entreprise homonyme fermée'))
    return {
      text: tr('Une entreprise du même nom est fermée au registre'),
      action: tr('Vérifie que ce n’est pas la sienne (SIRET dans les mentions légales du site).'),
    };
  if (text.startsWith('Site injoignable'))
    return {
      text: tr('Son site ne répond pas'),
      action: tr('Vérifie qu’il existe encore (fiche Google Maps, réseaux sociaux, téléphone).'),
    };
  if (text === 'Pas de site')
    return {
      text: tr('Pas de site web'),
      action: tr('Trouve une preuve qu’il existe : fiche Google Maps ou réseaux sociaux.'),
    };
  if (text.startsWith('Téléphone invalide'))
    return {
      text: tr('Numéro de téléphone invalide'),
      action: tr('Trouve un numéro valide avant d’appeler.'),
    };
  if (text.startsWith('E-mail'))
    return {
      text: serverText(text),
      action: tr('Trouve une autre adresse e-mail ou appelle.'),
    };
  if (text.startsWith('Aucun contact valide'))
    return {
      text: tr('Ni téléphone ni e-mail valide'),
      action: tr('Trouve un moyen de le contacter.'),
    };
  if (/^Score \d+ sous le seuil/.test(text))
    return {
      text: tr('Correspond moyennement à la recherche'),
      action: tr('Relis les critères ci-dessous et tranche.'),
    };
  if (text.startsWith('Contrôles automatiques'))
    return {
      text: serverText(text),
      action: tr('Recontrôle-le plus bas, c’est gratuit.'),
    };
  return { text: serverText(text), action: tr('Relis ce que j’ai trouvé et tranche.') };
}

const lineOf = ({ tone, text }: QualificationReason, item: Judged): VerdictLine => ({
  tone,
  ...(tone === 'danger' ? dangerWording(text, item) : warnWording(text)),
});

/** Doubts that don't prevent suiting (same rule as rules.ts isSoftWarning) */
const isSoft = ({ text }: QualificationReason) =>
  /critères? incertains?$/.test(text) || /^(?:E-mail non confirmé|Indicatif |Numéro )/.test(text);

/** Already said lower on the card: each criterion with its evidence, each contact with its validity */
const isShownBelow = ({ text }: QualificationReason) =>
  !!mandatoryOf(text) ||
  /critères? incertains?$/.test(text) ||
  /^(?:Critère non rempli|Non vérifié|Téléphone|Numéro |Indicatif |E-mail|Aucun contact)/.test(
    text,
  );

/** Main reason: the first blocking one, otherwise the first real doubt */
function mainReason({ qualification }: Judged): QualificationReason | undefined {
  const reasons = qualification?.reasons ?? [];
  if (qualification?.status === 'non_qualifie')
    return reasons.find(({ tone }) => tone === 'danger');
  const doubts = reasons.filter(({ tone }) => tone === 'warn');
  return doubts.find((reason) => !isSoft(reason)) ?? doubts[0];
}

/** The verdict in one sentence; null until verification is done */
export function verdictOf(item: Judged): VerdictLine | null {
  const status = item.qualification?.status;
  if (!status) return null;
  if (status === 'qualifie')
    return { tone: 'ok', text: tr('Il correspond à ta demande'), action: null };
  const main = mainReason(item);
  if (main) return lineOf(main, item);
  return status === 'non_qualifie'
    ? { tone: 'danger', text: tr('Une raison claire de l’écarter'), action: null }
    : {
        tone: 'warn',
        text: tr('Un doute à trancher'),
        action: tr('Relis ce que j’ai trouvé et tranche.'),
      };
}

/** The other warnings to know before deciding, without repeating the verdict or what the card shows further down */
export function alertsOf(item: Judged): VerdictLine[] {
  const { qualification } = item;
  const main = qualification?.status === 'qualifie' ? undefined : mainReason(item);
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
  qualifie: { tone: 'ok', text: tr('Correspond') },
  a_verifier: { tone: 'warn', text: tr('À vérifier') },
  non_qualifie: { tone: 'danger', text: tr('Ne convient pas') },
} as const;

/** Where a candidate stands, in two words */
export function standingOf(
  item: Judged & Pick<DiscoveryItem, 'status' | 'statusReason' | 'rejectReason' | 'verifyState'>,
  active: boolean,
): Standing {
  if (item.status === 'accepted') return { tone: 'ok', text: tr('Gardé'), why: null };
  if (item.status === 'rejected')
    return {
      tone: 'none',
      text: tr('Écarté'),
      why: (item.rejectReason && whyRejected(item.rejectReason)) || null,
    };
  const known = knownAs(item);
  if (known) return { tone: 'none', text: tr('Déjà connu'), why: known.text };
  if (item.qualification) {
    const { status } = item.qualification;
    return { ...FITS[status], why: status === 'qualifie' ? null : verdictOf(item)!.text };
  }
  return active && item.verifyState !== 'error'
    ? { tone: 'none', text: tr('Je le vérifie'), why: null }
    : { tone: 'warn', text: tr('Pas vérifié'), why: null };
}
