import { describe, expect, it } from 'vitest';

import { quoted } from '../../../../sdk/ui';

import '../../../../testing/trade';

import type { DiscoveryCriterionResult, QualificationReason } from '../../shared/types';
import { alertsOf, plainText, shortCriterion, standingOf, verdictOf, whyRejected } from './verdict';

const RENT = 'Propose la location de salles ou des réservations au public';
const ACTIVE = 'Établissement en activité';
const ZONE = 'Correspond à la zone demandée (France entière)';

const unmet = (criterion: string): DiscoveryCriterionResult => ({
  criterion,
  verdict: 'no',
  evidence: 'Aucune offre de location trouvée.',
  sources: [],
});

const item = (
  status: 'qualifie' | 'a_verifier' | 'non_qualifie',
  reasons: QualificationReason[],
  criteria: DiscoveryCriterionResult[] = [],
) => ({ qualification: { status, reasons }, criteria });

describe('plainText', () => {
  it('drops parenthesised notes and clauses that quote a NAF code', () => {
    expect(
      plainText(
        'Club du 3ème âge (association, adresse « Mairie ») ; le code NAF « gestion de salles de spectacles » est administratif. Aucune offre de location ou de réservation publique trouvée.',
      ),
    ).toBe('Club du 3ème âge. Aucune offre de location ou de réservation publique trouvée.');
  });

  it('drops a whole sentence about the NAF code', () => {
    expect(
      plainText(
        "Il s'agit d'une association communale de chasse. Le code NAF 90.04Z (gestion de salles de spectacles) semble être une erreur de classement. Aucune offre de location trouvée.",
      ),
    ).toBe("Il s'agit d'une association communale de chasse. Aucune offre de location trouvée.");
  });

  it('cuts an unclosed parenthesis left by a truncated text', () => {
    expect(plainText('Ne loue pas (Club du 3ème âge ; le code NAF « ge…')).toBe('Ne loue pas.');
  });

  it('keeps the text without parentheses when nothing else is left', () => {
    expect(plainText('Code NAF 90.04Z')).toBe('Code NAF 90.04Z.');
    expect(plainText('')).toBe('');
    expect(plainText(null)).toBe('');
  });

  it('capitalises and adds a final period', () => {
    expect(plainText('  adresse à Aucamville  ')).toBe('Adresse à Aucamville.');
  });
});

describe('shortCriterion', () => {
  it('gives the short name of known criteria', () => {
    expect(shortCriterion(ACTIVE)).toBe('En activité');
    expect(shortCriterion(RENT)).toBe('Loue des salles ou prend des réservations');
    expect(shortCriterion(ZONE)).toBe('Dans la zone demandée');
  });

  it('keeps the part before a parenthesis', () => {
    expect(
      shortCriterion(
        'Ne propose pas de module de réservation en ligne sur son site (réservation par téléphone uniquement)',
      ),
    ).toBe('Ne propose pas de module de réservation en ligne sur son site');
  });

  it('cuts a long label at a comma', () => {
    expect(
      shortCriterion(
        'Propose la location de son espace pour des concerts, soirées, résidences, tournages ou événements privés',
      ),
    ).toBe('Propose la location de son espace pour des concerts');
  });

  it('leaves a short label untouched, and shows where a very long one is cut', () => {
    expect(shortCriterion('A une scène')).toBe('A une scène');
    expect(shortCriterion('mot '.repeat(30))).toMatch(/^(?:mot )+mot…$/);
  });
});

describe('verdictOf', () => {
  it('returns null before verification', () => {
    expect(verdictOf({ qualification: null, criteria: [] })).toBeNull();
  });

  it('gives the blocking reason first', () => {
    const blocked = item('non_qualifie', [
      { tone: 'warn', text: 'Pas de site' },
      { tone: 'danger', text: `${RENT} : non (Club du 3ème âge ; le code NAF « ge…)` },
      { tone: 'danger', text: 'Hors cible (ni studio ni lieu qui loue)' },
    ]);
    expect(verdictOf(blocked)).toEqual({
      tone: 'danger',
      text: 'Ne loue pas de salle au public',
      action: null,
    });
  });

  it('names a failed search criterion by its short label', () => {
    const criterion =
      'Propose la location de son espace pour des concerts, soirées, résidences, tournages ou événements privés';
    const summary = verdictOf(
      item(
        'non_qualifie',
        [
          {
            tone: 'danger',
            text: 'Critère non rempli : Propose la location de son espace pour des concerts, soirées, résiden…',
          },
        ],
        [unmet(criterion)],
      ),
    );
    expect(summary?.text).toBe(
      'Ne remplit pas ce critère : Propose la location de son espace pour des concerts',
    );
  });

  it('tells what to check, and keeps small doubts for later', () => {
    const summary = verdictOf(
      item('a_verifier', [
        { tone: 'warn', text: '1 critère incertain' },
        { tone: 'warn', text: 'Pas de site' },
      ]),
    );
    expect(summary).toMatchObject({ tone: 'warn', text: 'Pas de site web' });
    expect(summary?.action).toContain('Google Maps');
  });

  it('says when a candidate matches', () => {
    const matching = item('qualifie', [
      { tone: 'warn', text: 'E-mail non confirmé (DNS sans réponse à temps)' },
      { tone: 'ok', text: 'Téléphone valide (+33536495771)' },
    ]);
    expect(verdictOf(matching)).toEqual({
      tone: 'ok',
      text: 'Il correspond à ta demande',
      action: null,
    });
  });
});

describe('alertsOf', () => {
  it('skips the verdict, the criteria and the contacts, already on the card', () => {
    const alerts = alertsOf(
      item('non_qualifie', [
        { tone: 'danger', text: `${RENT} : non (preuve)` },
        { tone: 'danger', text: 'Critère non rempli : Accueille…' },
        { tone: 'danger', text: 'Hors cible (ni studio ni lieu qui loue)' },
        { tone: 'warn', text: `${ACTIVE} : incertain` },
        { tone: 'warn', text: '3 critères incertains' },
        { tone: 'warn', text: 'Pas de site' },
        { tone: 'warn', text: 'Téléphone invalide : Numéro surtaxé' },
        { tone: 'warn', text: 'Aucun contact valide (ni téléphone ni e-mail)' },
        { tone: 'ok', text: 'Entreprise active au registre (NAF 90.04Z)' },
      ]),
    );
    expect(alerts.map(({ text }) => text)).toEqual([
      'Hors cible : ni un studio, ni un lieu qui loue ses salles',
      'Pas de site web',
    ]);
  });
});

describe('whyRejected', () => {
  it('gives the chosen reason, your own words, or both', () => {
    expect(whyRejected({ code: 'out_of_area', note: null })).toBe('Hors zone');
    expect(whyRejected({ code: 'out_of_area', note: 'trop loin' })).toBe(
      `Hors zone, ${quoted('trop loin')}`,
    );
    expect(whyRejected({ code: 'other', note: 'trop loin' })).toBe(quoted('trop loin'));
    expect(whyRejected({ code: 'other', note: null })).toBe('Autre');
    expect(whyRejected({ code: null, note: null })).toBe('');
  });
});

describe('standingOf', () => {
  const base = { statusReason: null, rejectReason: null, verifyState: 'done' as const };

  it('says what was decided, and why', () => {
    const doubtful = item('a_verifier', [{ tone: 'warn', text: 'Pas de site' }]);
    expect(standingOf({ ...doubtful, ...base, status: 'pending' }, false)).toEqual({
      tone: 'warn',
      text: 'À vérifier',
      why: 'Pas de site web',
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
    ).toEqual({ tone: 'none', text: 'Écarté', why: 'Hors zone' });
    expect(
      standingOf(
        {
          ...doubtful,
          ...base,
          status: 'duplicate',
          statusReason: 'Déjà dans tes clients (n° 12, même site (alma.fr))',
        },
        false,
      ),
    ).toEqual({
      tone: 'none',
      text: 'Déjà connu',
      why: 'On l’a déjà parmi nos clients, avec le même site',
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
    expect(standingOf(waiting, true).text).toBe('Je le vérifie');
    expect(standingOf(waiting, false).text).toBe('Pas vérifié');
  });
});
