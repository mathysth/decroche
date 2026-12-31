import { describe, expect, it } from 'vitest';

import { SEED_THEMES } from '../../../sdk/server.js';

import '../../../testing/trade.js';

import { refusalFilterKey, periodStart } from '../shared/refusals.js';
import {
  comparable,
  finalizeRecontact,
  normalizeRefusalOutput,
  normalizeSynthesis,
  recontactUserMessage,
  REFUSAL_REASON_SYSTEM,
  REFUSAL_SYNTHESIS_SYSTEM,
  refusalUserMessage,
  slugify,
  synthesisUserMessage,
  verbatimQuote,
  type RefusalOutput,
} from './logic.js';

const THEMES = SEED_THEMES.map(({ slug, label, description }) => ({ slug, label, description }));

const output = (fields: Partial<RefusalOutput>): RefusalOutput => ({
  summary: 'Utilise déjà Bookla et ne veut pas changer.',
  themes: ['already_equipped'],
  quote: '',
  newThemeLabel: '',
  newThemeDescription: '',
  ...fields,
});

describe('prompts des refus', () => {
  it('garde les prompts système sans donnée variable (cache)', () => {
    for (const system of [REFUSAL_REASON_SYSTEM, REFUSAL_SYNTHESIS_SYSTEM]) {
      expect(system).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      for (const theme of SEED_THEMES.filter((item) => item.slug !== 'other'))
        expect(system).not.toContain(theme.slug);
    }
  });

  it('met les thèmes, la source et la note dans le message de l’utilisateur', () => {
    const message = refusalUserMessage({
      note: '  On a déjà Bookla, ça marche bien  ',
      source: 'call',
      activity: 'studio',
      themes: THEMES,
    });
    expect(message).toContain('- already_equipped : Déjà équipé d’un autre outil.');
    expect(message).toContain('appel téléphonique');
    expect(message).toContain('studio de musique');
    expect(message).toContain('<note>\nOn a déjà Bookla, ça marche bien\n</note>');
  });

  it('écrit les raisons de la synthèse avec leurs thèmes et citations', () => {
    const message = synthesisUserMessage({
      filtersLabel: 'période : 90 jours',
      reasons: [
        {
          refusedAt: '2026-12-01T10:00:00.000Z',
          activity: 'venue',
          city: 'Lyon',
          summary: 'Trop petit.',
          themes: ['Trop petit, peu de volume'],
          quote: 'on loue deux fois par mois',
        },
      ],
    });
    expect(message).toContain('Nombre de raisons : 1');
    expect(message).toContain('1. 2026-12-01 · lieu · Lyon');
    expect(message).toContain('Citation : « on loue deux fois par mois »');
  });

  it('rappelle le refus et la solution dans le message de recontact', () => {
    const message = recontactUserMessage({
      language: 'en',
      record: null,
      leadName: 'Studio Nord',
      refusedAt: '2025-12-01T10:00:00.000Z',
      summary: 'Refuse le paiement en ligne.',
      quote: null,
      themeLabel: 'Paiement en ligne ou commission',
      solution: 'Le paiement sur place est maintenant possible.',
    });
    expect(message).toContain('Langue : en');
    expect(message).toContain('Date du refus : 2025-12-01');
    expect(message).toContain(
      '<solution>\nLe paiement sur place est maintenant possible.\n</solution>',
    );
  });
});

describe('nettoyage de la reformulation', () => {
  const note = 'Il m’a dit « on prend tout par téléphone, nos clients sont des habitués »';

  it('garde une citation présente mot pour mot dans la note', () => {
    expect(verbatimQuote('« on prend tout par téléphone »', note)).toBe(
      'on prend tout par téléphone',
    );
    expect(verbatimQuote('nos clients sont des habitués', note)).toBe(
      'nos clients sont des habitués',
    );
  });

  it('refuse une citation inventée ou reformulée', () => {
    expect(verbatimQuote('nous réservons uniquement par téléphone', note)).toBeNull();
    expect(verbatimQuote('', note)).toBeNull();
  });

  it('compare sans tenir compte des apostrophes ni des espaces', () => {
    expect(comparable("Il m'a  dit")).toBe(comparable('Il m’a dit'));
  });

  it('retire les thèmes inconnus et met « Autre » quand il ne reste rien', () => {
    const result = normalizeRefusalOutput(output({ themes: ['inconnu'] }), note, THEMES);
    expect(result.themeSlugs).toEqual(['other']);
  });

  it('accepte un thème donné par son nom et enlève « Autre » à côté d’un vrai thème', () => {
    const result = normalizeRefusalOutput(
      output({ themes: ['Prix, budget', 'other', 'price'] }),
      note,
      THEMES,
    );
    expect(result.themeSlugs).toEqual(['price']);
  });

  it('rattache un nouveau thème au thème existant du même nom', () => {
    const result = normalizeRefusalOutput(
      output({ themes: [], newThemeLabel: 'Pas le moment', newThemeDescription: 'x' }),
      note,
      THEMES,
    );
    expect(result.newTheme).toBeNull();
    expect(result.themeSlugs).toEqual(['bad_timing']);
  });

  it('propose un vrai nouveau thème sans « Autre »', () => {
    const result = normalizeRefusalOutput(
      output({
        themes: ['other'],
        newThemeLabel: 'Gestion par la mairie',
        newThemeDescription: 'La salle est gérée par la commune.',
      }),
      note,
      THEMES,
    );
    expect(result.newTheme).toEqual({
      label: 'Gestion par la mairie',
      description: 'La salle est gérée par la commune.',
    });
    expect(result.themeSlugs).toEqual([]);
  });

  it('garde la note sur une ligne quand la phrase est vide', () => {
    const result = normalizeRefusalOutput(output({ summary: '  ' }), 'pas\nintéressé', THEMES);
    expect(result.summary).toBe('pas intéressé');
  });

  it('fabrique un identifiant sans accent', () => {
    expect(slugify('Déjà équipé d’un outil !')).toBe('deja_equipe_d_un_outil');
    expect(slugify('***')).toBe('theme');
  });
});

describe('synthèse et recontact', () => {
  it('borne les comptes et retire les entrées vides', () => {
    const content = normalizeSynthesis(
      {
        overview: ' Peu de refus. ',
        objections: [
          { title: 'Prix', detail: 'Trop cher', reasons: [1, 2, 2, 99], count: 40 },
          { title: 'Délais', detail: 'Pas le temps', reasons: [], count: 40 },
          { title: ' ', detail: 'vide', reasons: [], count: 1 },
        ],
        sectorInsights: ['Habitués', ''],
        productIdeas: [{ idea: 'Offre sans abonnement', why: 'Petits volumes' }],
      },
      Array.from({ length: 12 }, (_, index) => 101 + index),
    );
    expect(content.overview).toBe('Peu de refus.');
    // Numéros traduits en identifiants (doublon et numéro hors liste écartés) ; sans numéros, compte borné
    expect(content.objections).toEqual([
      { title: 'Prix', detail: 'Trop cher', count: 2, reasonIds: [101, 102] },
      { title: 'Délais', detail: 'Pas le temps', count: 12, reasonIds: [] },
    ]);
    expect(content.sectorInsights).toEqual(['Habitués']);
  });

  it('met l’objet sur une ligne', () => {
    expect(finalizeRecontact({ subject: 'Bonjour\n  Studio', body: ' Corps \r\n' })).toEqual({
      subject: 'Bonjour Studio',
      body: 'Corps',
    });
  });

  it('donne une clé stable aux filtres et un début de période', () => {
    expect(refusalFilterKey({ period: '30d', activity: null, city: ' Lyon ', themeId: 3 })).toBe(
      '30d|-|lyon|3',
    );
    const now = new Date('2026-12-31T00:00:00.000Z');
    expect(periodStart('30d', now)).toBe('2026-12-01T00:00:00.000Z');
    expect(periodStart('all', now)).toBeNull();
  });
});
