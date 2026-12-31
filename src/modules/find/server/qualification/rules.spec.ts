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
  evidence: 'Vu sur le site',
  sources: ['https://a.fr'],
});
const MANDATORY = ['Établissement en activité', 'Location au public', 'Zone'];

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
    nafLabel: 'Enregistrement sonore et édition musicale',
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
  criteria: [yes('Au moins 2 salles')],
  fitScore: 80,
  entityType: 'studio',
  checks: goodChecks,
  googleMapsUrl: null,
  threshold: 60,
};

describe('qualify', () => {
  it('qualifie quand tout est rempli', () => {
    const result = qualify(base);
    expect(result.status).toBe('qualifie');
    expect(result.reasons.every((reason) => reason.tone === 'ok')).toBe(true);
  });

  it('non qualifié si un critère obligatoire est contredit', () => {
    const result = qualify({
      ...base,
      mandatory: [
        { ...yes(MANDATORY[0]!), verdict: 'no', evidence: 'Définitivement fermé' },
        ...base.mandatory.slice(1),
      ],
    });
    expect(result.status).toBe('non_qualifie');
    expect(result.reasons[0]).toEqual({
      tone: 'danger',
      text: 'Établissement en activité : non (Définitivement fermé)',
    });
  });

  it('non qualifié si un critère de la recherche est contredit', () => {
    const result = qualify({ ...base, criteria: [{ ...yes('Au moins 2 salles'), verdict: 'no' }] });
    expect(result.status).toBe('non_qualifie');
  });

  it('non qualifié si l’entreprise est fermée au registre', () => {
    const result = qualify({
      ...base,
      checks: { ...goodChecks, company: { ...goodChecks.company, status: 'closed' } },
    });
    expect(result.status).toBe('non_qualifie');
  });

  it('à confirmer, pas écarté, si seule une homonyme trouvée par nom et ville est fermée', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        company: { ...goodChecks.company, status: 'closed', method: 'name_city' },
      },
    });
    expect(result.status).toBe('a_verifier');
    expect(result.reasons.some((r) => r.text.startsWith('Entreprise homonyme fermée'))).toBe(true);
  });

  it('non qualifié si le site est injoignable sans autre preuve', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        website: { ...goodChecks.website, status: 'unreachable', detail: 'HTTP 404' },
        company: { ...goodChecks.company, status: 'not_found' },
        phone: { status: 'none', raw: null, e164: null, detail: null },
      },
    });
    expect(result.status).toBe('non_qualifie');
  });

  it('à vérifier si le site est injoignable mais le téléphone est bon', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        website: { ...goodChecks.website, status: 'unreachable', detail: 'HTTP 500' },
      },
    });
    expect(result.status).toBe('a_verifier');
  });

  it('à vérifier si un critère obligatoire est incertain', () => {
    const result = qualify({
      ...base,
      mandatory: [{ ...yes(MANDATORY[0]!), verdict: 'unclear' }, ...base.mandatory.slice(1)],
    });
    expect(result.status).toBe('a_verifier');
  });

  it('à vérifier pour un candidat vérifié avant les critères obligatoires', () => {
    expect(qualify({ ...base, mandatory: [] }).status).toBe('a_verifier');
  });

  it('à vérifier si le score est sous le seuil (réglable)', () => {
    expect(qualify({ ...base, fitScore: 55 }).status).toBe('a_verifier');
    expect(qualify({ ...base, fitScore: 55, threshold: 50 }).status).toBe('qualifie');
  });

  it('à vérifier si l’e-mail n’a pas de serveur de messagerie', () => {
    const result = qualify({
      ...base,
      checks: { ...goodChecks, email: { ...goodChecks.email, status: 'no_mx', mx: null } },
    });
    expect(result.status).toBe('a_verifier');
    expect(
      result.reasons.some((reason) => reason.text.includes('sans serveur de messagerie')),
    ).toBe(true);
  });

  it('à vérifier sans aucun contact valide', () => {
    const result = qualify({
      ...base,
      checks: {
        ...goodChecks,
        phone: { status: 'none', raw: null, e164: null, detail: null },
        email: { status: 'none', value: null, domain: null, mx: null, detail: null },
      },
    });
    expect(result.status).toBe('a_verifier');
  });

  it('reste qualifié avec un critère de la recherche incertain (le score le compte déjà)', () => {
    expect(
      qualify({ ...base, criteria: [{ ...yes('Au moins 2 salles'), verdict: 'unclear' }] }).status,
    ).toBe('qualifie');
  });

  it('non qualifié si hors cible', () => {
    expect(qualify({ ...base, entityType: 'other' }).status).toBe('non_qualifie');
  });

  it('à vérifier tant que les contrôles ne sont pas faits', () => {
    expect(qualify({ ...base, checks: null }).status).toBe('a_verifier');
  });
});

describe('checkPhoneNumber', () => {
  it('passe un numéro français national en E.164', () => {
    expect(checkPhoneNumber('04 72 10 20 30', 'FR')).toMatchObject({
      status: 'valid',
      e164: '+33472102030',
    });
    expect(checkPhoneNumber('+33 6 12 34 56 78', null)).toMatchObject({
      status: 'valid',
      e164: '+33612345678',
    });
  });

  it('lit la Suisse, la Belgique et l’Amérique du Nord', () => {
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

  it('refuse un numéro trop court, surtaxé ou à indicatif inconnu', () => {
    expect(checkPhoneNumber('04 72 10 20', 'FR').status).toBe('invalid');
    expect(checkPhoneNumber('+33 8 99 12 34 56', 'FR').status).toBe('invalid');
    expect(checkPhoneNumber('+1 800 555 0123', 'US').status).toBe('invalid');
    expect(checkPhoneNumber('appelez-nous', 'FR').status).toBe('invalid');
  });

  it('ne devine pas un numéro national d’un pays non pris en charge', () => {
    expect(checkPhoneNumber('030 1234567', 'DE')).toMatchObject({ status: 'invalid', e164: null });
    expect(checkPhoneNumber('+49 30 1234567', 'DE')).toMatchObject({
      status: 'valid',
      e164: '+49301234567',
    });
  });

  it('signale un indicatif d’un autre pays que l’établissement', () => {
    expect(checkPhoneNumber('+41 22 345 67 89', 'FR')).toMatchObject({
      status: 'valid',
      detail: 'Indicatif CH, établissement FR',
    });
  });

  it('vide → none', () => {
    expect(checkPhoneNumber('  ', 'FR').status).toBe('none');
  });
});

describe('emailSyntax', () => {
  it('accepte une adresse bien formée et donne son domaine', () => {
    expect(emailSyntax(' Contact@Studio-A.fr ')).toEqual({
      email: 'contact@studio-a.fr',
      domain: 'studio-a.fr',
    });
    expect(emailSyntax('mailto:info@a.co.uk?subject=x')).toEqual({
      email: 'info@a.co.uk',
      domain: 'a.co.uk',
    });
  });

  it('refuse une adresse mal formée', () => {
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
  it('donne le libellé des codes courants', () => {
    expect(nafLabel('59.20z')).toBe('Enregistrement sonore et édition musicale');
    expect(nafLabel('01.11Z')).toBeNull();
    expect(nafLabel(null)).toBeNull();
  });
});
