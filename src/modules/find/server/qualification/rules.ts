/**
 * Qualification automatique d'un candidat de recherche, au-dessus des critères de l'utilisateur : critères
 * obligatoires, contrôles du site, de l'entreprise et des coordonnées, score. Fonctions pures, testées dans
 * rules.spec.ts.
 *
 * - qualifie : tous les critères obligatoires à « oui », aucun critère contredit, aucun signal bloquant, score ≥ seuil ;
 * - non_qualifie : un critère (obligatoire ou non) contredit, hors cible, entreprise fermée au registre, ou site
 *   injoignable sans aucune autre preuve d'existence ;
 * - a_verifier : tout le reste (incertitude, contact invalide, score sous le seuil…).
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

// --- Téléphone -------------------------------------------------------------------------------------------------------

/** Indicatif et forme nationale (0 + chiffres) des pays où l'on prospecte en priorité */
const NATIONAL_FORMATS: Record<string, { code: string; national: RegExp }> = {
  FR: { code: '33', national: /^0([1-9]\d{8})$/ },
  CH: { code: '41', national: /^0([1-9]\d{8})$/ },
  BE: { code: '32', national: /^0([1-9]\d{7,8})$/ },
  LU: { code: '352', national: /^(\d{6,11})$/ },
};

/** Nombre de chiffres après l'indicatif, par indicatif connu */
const SUBSCRIBER_LENGTH: Record<string, RegExp> = {
  '33': /^[1-9]\d{8}$/,
  '41': /^[1-9]\d{8}$/,
  '32': /^[1-9]\d{7,8}$/,
  '352': /^\d{6,11}$/,
};

const COUNTRY_OF_CODE: Record<string, string> = { '33': 'FR', '41': 'CH', '32': 'BE', '352': 'LU' };

/** Indicatif d'un numéro E.164 parmi ceux qu'on connaît (le plus long d'abord) */
function callingCode(e164: string): string | null {
  const digits = e164.slice(1);
  for (const code of ['352', '33', '41', '32']) if (digits.startsWith(code)) return code;
  if (digits.startsWith('1')) return '1';
  return null;
}

/**
 * Téléphone lu dans le pays du candidat : passé en E.164, puis jugé plausible (longueur selon l'indicatif, indicatif
 * régional nord-américain réel). Un numéro national d'un pays qu'on ne sait pas lire est « invalide » : on ne le
 * présente jamais comme bon.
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
  if (/[a-z]/i.test(value.replace(/^\+/, ''))) return invalid('Contient des lettres');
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
        ? 'Format de numéro illisible'
        : `Numéro national d’un pays non pris en charge (${upper}) : à vérifier`,
    );
  }

  const code = callingCode(e164);
  if (code === '1') {
    const nanp = nanpCountry(e164);
    if (!nanp) return { ...invalid('Indicatif nord-américain inconnu ou non géographique'), e164 };
    if ((upper === 'CA' || upper === 'US') && nanp !== upper)
      return {
        status: 'valid',
        raw: value,
        e164,
        detail: `Numéro ${nanp}, établissement ${upper}`,
      };
    return { status: 'valid', raw: value, e164, detail: null };
  }
  if (code) {
    const subscriber = e164.slice(1 + code.length);
    if (!SUBSCRIBER_LENGTH[code]!.test(subscriber))
      return { ...invalid('Nombre de chiffres incorrect pour ce pays'), e164 };
    if (code === '33' && /^8(9|36)/.test(subscriber)) return { ...invalid('Numéro surtaxé'), e164 };
    const phoneCountry = COUNTRY_OF_CODE[code];
    if (country && phoneCountry && phoneCountry !== upper)
      return {
        status: 'valid',
        raw: value,
        e164,
        detail: `Indicatif ${phoneCountry}, établissement ${upper}`,
      };
  }
  return { status: 'valid', raw: value, e164, detail: null };
}

// --- E-mail ------------------------------------------------------------------------------------------------------------

/** Syntaxe d'une adresse (partie locale raisonnable, domaine avec un point et une extension alphabétique) */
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

/** Domaines d'exemple ou de remplissage : jamais de vraies boîtes */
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

// --- Entreprise --------------------------------------------------------------------------------------------------------

/** Libellés des codes NAF les plus fréquents chez les studios et les lieux */
const NAF_LABELS: Record<string, string> = {
  '59.20Z': 'Enregistrement sonore et édition musicale',
  '59.11A': 'Production de films et programmes pour la télévision',
  '59.11B': 'Production de films institutionnels et publicitaires',
  '59.12Z': 'Post-production de films et de programmes',
  '90.01Z': 'Arts du spectacle vivant',
  '90.02Z': 'Activités de soutien au spectacle vivant',
  '90.03A': 'Création artistique relevant des arts plastiques',
  '90.03B': 'Autre création artistique',
  '90.04Z': 'Gestion de salles de spectacles',
  '56.30Z': 'Débits de boissons',
  '56.10A': 'Restauration traditionnelle',
  '93.29Z': 'Autres activités récréatives et de loisirs',
  '93.12Z': 'Activités de clubs de sports',
  '68.20A': 'Location de logements',
  '68.20B': 'Location de terrains et d’autres biens immobiliers',
  '77.29Z': 'Location et location-bail d’autres biens personnels et domestiques',
  '77.39Z': 'Location et location-bail d’autres machines et équipements',
  '82.30Z': 'Organisation de foires, salons et congrès',
  '85.52Z': 'Enseignement culturel',
  '94.99Z': 'Autres organisations fonctionnant par adhésion volontaire (association)',
  '47.59B': 'Commerce de détail d’autres équipements du foyer',
  '47.63Z': 'Commerce de détail d’enregistrements musicaux et vidéo',
};

export function nafLabel(code: string | null | undefined): string | null {
  return code ? (NAF_LABELS[code.toUpperCase()] ?? null) : null;
}

// --- Qualification -----------------------------------------------------------------------------------------------------

export interface QualificationInput {
  /** Libellés des critères obligatoires, alignés sur `mandatory` */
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
      return { tone: 'ok', text: `E-mail valide (serveur ${email.mx ?? 'de messagerie'} trouvé)` };
    case 'no_mx':
      return {
        tone: 'warn',
        text: `E-mail sans serveur de messagerie (${email.domain}) : invalide`,
      };
    case 'invalid':
      return { tone: 'warn', text: `E-mail invalide : ${email.detail ?? email.value}` };
    case 'unknown':
      return { tone: 'warn', text: 'E-mail non confirmé (DNS sans réponse à temps)' };
    default:
      return null;
  }
}

/** Qualification et raisons lisibles, dans l'ordre : bloquants, puis à vérifier, puis contrôles passés */
export function qualify(input: QualificationInput): DiscoveryQualificationResult {
  const danger: string[] = [];
  const warn: string[] = [];
  const ok: string[] = [];

  // Critères obligatoires
  input.mandatoryLabels.forEach((label, index) => {
    const result = input.mandatory[index];
    if (!result) warn.push(`Non vérifié : ${label}`);
    else if (result.verdict === 'no') danger.push(`${label} : non (${short(result.evidence)})`);
    else if (result.verdict === 'unclear') warn.push(`${label} : incertain`);
  });
  const mandatoryOk =
    input.mandatoryLabels.length > 0 &&
    input.mandatoryLabels.every((_, index) => input.mandatory[index]?.verdict === 'yes');
  if (mandatoryOk) ok.push('Critères obligatoires remplis');

  // Critères de l'utilisateur
  const contradicted = input.criteria.filter((criterion) => criterion.verdict === 'no');
  for (const criterion of contradicted)
    danger.push(`Critère non rempli : ${short(criterion.criterion)}`);
  const unclear = input.criteria.filter((criterion) => criterion.verdict === 'unclear').length;
  if (unclear > 0)
    warn.push(`${unclear} critère${unclear > 1 ? 's' : ''} incertain${unclear > 1 ? 's' : ''}`);

  if (input.entityType === 'other') danger.push(searchFit().outOfScope);

  // Contrôles automatiques
  const checks = input.checks;
  let blockingFlag = false;
  if (!checks) {
    warn.push('Contrôles automatiques pas encore faits');
    blockingFlag = true;
  } else {
    const { website, company, phone, email } = checks;
    if (company.status === 'closed' && company.method === 'siret') {
      danger.push(
        `Entreprise fermée au registre${company.officialName ? ` (${company.officialName})` : ''}`,
      );
    } else if (company.status === 'closed') {
      // Trouvée seulement par nom et ville : souvent une homonyme, jamais une raison d'écarter
      warn.push(
        `Entreprise homonyme fermée au registre${company.officialName ? ` (${company.officialName})` : ''} : à confirmer`,
      );
    } else if (company.status === 'active') {
      ok.push(`Entreprise active au registre${company.naf ? ` (NAF ${company.naf})` : ''}`);
    }

    const otherProof =
      !!input.googleMapsUrl || phone.status === 'valid' || company.status === 'active';
    if (website.status === 'unreachable') {
      blockingFlag = true;
      if (otherProof) warn.push(`Site injoignable (${website.detail ?? 'erreur'})`);
      else
        danger.push(
          `Site injoignable (${website.detail ?? 'erreur'}) et aucune autre preuve d’existence`,
        );
    } else if (website.status === 'ok') ok.push('Site joignable');
    else if (website.status === 'none') {
      warn.push('Pas de site');
      if (!otherProof) blockingFlag = true;
    }

    if (phone.status === 'valid') ok.push(`Téléphone valide (${phone.e164})`);
    else if (phone.status === 'invalid') {
      blockingFlag = true;
      warn.push(`Téléphone invalide : ${phone.detail ?? phone.raw}`);
    }
    if (phone.status === 'valid' && phone.detail) warn.push(phone.detail);

    const emailText = emailReason(email);
    if (emailText) (emailText.tone === 'ok' ? ok : warn).push(emailText.text);
    if (email.status === 'invalid' || email.status === 'no_mx') blockingFlag = true;

    if (phone.status !== 'valid' && email.status !== 'valid') {
      blockingFlag = true;
      warn.push('Aucun contact valide (ni téléphone ni e-mail)');
    }
  }

  // Score
  const score = input.fitScore ?? 0;
  if (score < input.threshold) warn.push(`Score ${score} sous le seuil (${input.threshold})`);
  else ok.push(`Score ${score} ≥ ${input.threshold}`);

  const hardWarnings = warn.filter((text) => !isSoftWarning(text));
  const status =
    danger.length > 0
      ? 'non_qualifie'
      : mandatoryOk && !blockingFlag && score >= input.threshold && hardWarnings.length === 0
        ? 'qualifie'
        : 'a_verifier';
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
 * Avertissements qui n'empêchent pas « qualifié » : critères de l'utilisateur incertains (le score les compte déjà),
 * pas d'e-mail confirmé quand le téléphone est bon, indicatif d'un pays voisin.
 */
function isSoftWarning(text: string): boolean {
  return (
    /critères? incertains?$/.test(text) ||
    text.startsWith('E-mail non confirmé') ||
    text.startsWith('Indicatif ') ||
    text.startsWith('Numéro ')
  );
}
