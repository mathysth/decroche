import type { Locale } from '../../shared/base';
import { beforeEach, describe, expect, it } from 'vitest';

import { TRADE } from '../../testing/trade';

import type { Product } from '../../shared/sales';
import type { LeadSummary } from '../../shared/types';
import { lead } from '../lead-fixture';
import { setEnabledModules, setUiModules } from '../modules/registry';
import type { Step } from '../pipeline';
import { products } from '../products';
import { ask, matching, without, type AskContext } from './ask';
import { dateIn, plain } from './dates-in-text';

/** Un vendredi */
const NOW = new Date(2026, 11, 25, 12);
const day = (offset: number, hour = 10) => new Date(2026, 11, 25 + offset, hour).toISOString();

const STEPS: Step[] = [
  ['new', 'À contacter', ['a_appeler']],
  ['contacted', 'Contacté', ['rappeler', 'pas_de_reponse', 'lien_envoye']],
  ['interested', 'Intéressé', ['interesse']],
  ['won', 'Client converti', ['converti']],
  ['lost', 'Perdu', ['pas_interesse', 'ne_plus_contacter']],
].map(([key, label, statuses]) => ({
  key: key as string,
  label: label as string,
  statuses: statuses as string[],
  color: '',
  lost: key === 'lost',
}));

const mirabel = lead({
  id: 1,
  name: 'Villa Mirabel',
  city: 'Lyon 3e Arrondissement',
  website: 'https://villa-mirabel.fr',
  status: 'interesse',
  role: 'interesse',
  nextActionAt: day(-2),
  lastContactAt: day(-12),
  phone: '+33612345678',
  tagIds: [4],
});
const alma = lead({
  id: 2,
  name: 'Pavillon Alma',
  city: 'Paris',
  status: 'rappeler',
  role: 'rappeler',
  nextActionAt: day(1),
  lastContactAt: day(-1),
  lastNote: 'Préfère les appels le matin',
});
const vauban = lead({
  id: 3,
  name: 'Studio Vauban',
  city: 'Lyon',
  activity: 'studio',
  facts: { competitors: { ids: [7] } },
});
const leads: LeadSummary[] = [mirabel, alma, vauban];

/** Un filtre comme en apporte un module */
const CHEZ = {
  key: 'competitor',
  id: 'competitors:competitor',
  label: 'Déjà chez',
  options: () => [{ value: 7, label: 'Privateaser' }],
  values: (one: LeadSummary) => (one.facts.competitors?.ids ?? []) as number[],
  say: (name: string) => `Chez ${name}`,
};
setUiModules([{ id: 'competitors', filters: [CHEZ] }]);
setEnabledModules({
  enabled: ['competitors'],
  status: {},
  settings: {},
  categories: {},
  blocks: false,
  trade: TRADE,
});

const context = (locale: Locale = 'fr', extra: Partial<AskContext> = {}): AskContext => ({
  leads,
  steps: STEPS,
  statuses: [{ key: 'pas_de_reponse', label: 'Pas de réponse', role: 'pas_de_reponse' }],
  tags: [{ id: 4, label: 'Château' }],
  modules: [CHEZ],
  products: [],
  people: [{ id: 9, name: 'Camille' }],
  me: 1,
  locale,
  now: NOW,
  ...extra,
});
const labels = (query: string, locale?: Locale) =>
  ask(query, context(locale)).parts.map((part) => part.label);
const names = (query: string, locale?: Locale, found: number[] = []) =>
  matching(ask(query, context(locale)), leads, { now: NOW, found: new Set(found), query }).map(
    (item) => item.name,
  );

describe('ask', () => {
  it('réunit une étape, un site et un rappel', () => {
    const asked = ask('intéressés avec un site à rappeler', context());
    expect(asked.filters).toMatchObject({
      statuses: ['interesse'],
      website: 'with',
      todos: ['callback'],
    });
    expect(asked.tests).toHaveLength(0);
    expect(names('intéressés avec un site à rappeler')).toEqual(['Villa Mirabel']);
  });

  it('comprend « pas intéressé » avant « intéressé », et « sans nouvelles » avant « nouvelles »', () => {
    expect(labels('pas intéressés')).toEqual(['Perdu']);
    expect(labels('sans nouvelles depuis deux semaines')).toEqual([
      'Sans nouvelles depuis 14 jours',
    ]);
    expect(names('sans nouvelles depuis 10 jours')).toEqual(['Villa Mirabel']);
  });

  it('trouve une ville avec ses arrondissements, une étiquette et un concurrent', () => {
    expect(names('lyon')).toEqual(['Villa Mirabel', 'Studio Vauban']);
    expect(names('châteaux')).toEqual(['Villa Mirabel']);
    expect(names('chez privateaser')).toEqual(['Studio Vauban']);
  });

  it('croise l’avis du client et le lien envoyé', () => {
    const asked = ask('intéressés lien envoyé', context());
    expect(asked.filters).toMatchObject({ statuses: ['interesse'], link: 'sent' });
    expect(asked.words).toEqual([]);
    expect(ask('lien pas encore envoyé', context()).filters).toMatchObject({ link: 'not_sent' });
    expect(ask('pas intéressés lien envoyé', context()).filters).toMatchObject({
      statuses: ['pas_interesse', 'ne_plus_contacter'],
      link: 'sent',
    });
  });

  it('ne perd jamais un client dont on tape le nom', () => {
    expect(names('pavillon alma')).toEqual(['Pavillon Alma']);
    expect(names('vauban studio')).toEqual(['Studio Vauban']);
    for (const number of ['06 12 34 56 78', '+33 6 12 34 56 78', '0033612345678', '0612', '345678'])
      expect(names(number)).toEqual(['Villa Mirabel']);
    // Le serveur cherche le numéro tel quel, pas ses morceaux
    expect(ask('+33 6 12 34 56 78', context()).words).toEqual(['+33 6 12 34 56 78']);
    expect(names('le matin')).toEqual(['Pavillon Alma']);
  });

  it('ajoute ce que le serveur a trouvé dans les fiches', () => {
    expect(names('verrière', 'fr', [3])).toEqual(['Studio Vauban']);
  });

  it('attend la fin du dernier mot avant de filtrer', () => {
    expect(names('lyon intér')).toEqual(['Villa Mirabel', 'Studio Vauban']);
  });

  it('se retire critère par critère', () => {
    const query = 'intéressés  à Lyon à rappeler';
    const [first] = ask(query, context()).parts;
    expect(first).toEqual({ label: 'Intéressé', words: 'interesses' });
    expect(without(query, 'interesses')).toBe('à Lyon à rappeler');
  });

  it.each([
    'sans site',
    'pas de site web',
    'pas encore de site',
    'qui n’ont pas de site internet',
    'sans leur propre site',
  ])('comprend « %s »', (query) => {
    expect(ask(query, context()).filters.website).toBe('without');
    expect(names(query)).toEqual(['Pavillon Alma', 'Studio Vauban']);
  });

  it('ne met pas dans « à faire » ceux qu’on n’a jamais appelés, comme l’onglet', () => {
    expect(names('à faire')).toEqual(['Villa Mirabel']);
  });

  it('comprend la même chose en anglais', () => {
    for (const query of ['no website', 'who don’t have a website', 'without their own site'])
      expect(ask(query, context('en')).filters.website).toBe('without');
    expect(ask('interested with a website to call back', context('en')).filters).toMatchObject({
      statuses: ['interesse'],
      website: 'with',
      todos: ['callback'],
    });
    expect(ask('no news for two weeks', context('en')).tests).toHaveLength(1);
  });
});

describe('produits', () => {
  const site = { id: 2, name: 'Site web', fields: [{ id: 'website-link', label: 'Lien du site' }] };
  const video = {
    id: 3,
    name: 'Vidéo de présentation',
    fields: [
      { id: 'link', label: 'Lien de la vidéo' },
      { id: 'day', label: 'Date du tournage' },
    ],
  };
  const sold = (id: number, productId: number, values?: Record<string, string>) =>
    lead({ id, name: `Halle ${id}`, salesPlan: { productIds: [productId], values } });
  const clients = [
    lead({ ...sold(5, 2, { 'website-link': 'https://halle-perrache.fr' }), city: 'Lyon' }),
    sold(6, 2),
    lead({ id: 7, name: 'Pavillon Alma', website: 'https://alma.fr' }),
    sold(8, 3, { link: 'https://video.fr/8', day: '12 janvier' }),
    sold(9, 3, { day: '14 janvier' }),
  ];
  const found = (query: string) =>
    matching(ask(query, context('fr', { products: [site, video] })), clients, {
      now: NOW,
      found: new Set(),
      query,
    }).map((item) => item.id);

  beforeEach(() => {
    products.value = [site, video] as Product[];
  });

  it.each([
    ['site web', [5, 6]],
    ['sites en ligne', [5]],
    ['site web déjà fait', [5]],
    ['sites que j’ai faits', [5]],
    ['sites up', [5]],
    ['sites à faire', [6]],
    ['site web pas encore en ligne', [6]],
    ['sans lien du site', [6]],
    ['site web sans lien du site', [6]],
    ['site web sans lien', [6]],
    ['sites sans leur lien du site', [6]],
    ['site web avec un lien du site', [5]],
    ['site web à Lyon, avec lien du site', [5]],
    ['sites en ligne à Lyon', [5]],
  ])('sépare les sites déjà faits de ceux qui restent à remplir : %s', (query, ids) => {
    expect(found(query)).toEqual(ids);
  });

  it.each([
    ['vidéos', [8, 9]],
    ['vidéos de présentation livrées', [8]],
    ['vidéos à finir', [9]],
    ['avec date du tournage sans lien de la vidéo', [9]],
  ])('comprend pareil un autre produit et tous ses champs : %s', (query, ids) => {
    expect(found(query)).toEqual(ids);
  });

  it('ne confond pas le site du client et le produit', () => {
    expect(found('avec un site web')).toEqual([7]);
    expect(found('sans site web')).toEqual([5, 6, 8, 9]);
  });
});

describe('ordres', () => {
  it('prévoit un appel ou un e-mail à la date dite', () => {
    const [order] = ask('rappeler Alma lundi à 14 h 30', context()).orders;
    expect(order).toMatchObject({ kind: 'call', lead: { id: 2 } });
    expect(order?.kind === 'call' && order.at).toEqual(new Date(2026, 11, 28, 14, 30));
    expect(ask('écrire à Vauban demain', context()).orders[0]).toMatchObject({
      kind: 'email',
      at: new Date(2026, 11, 26, 10),
    });
    expect(ask('call Alma back tomorrow at 3pm', context('en')).orders[0]).toMatchObject({
      kind: 'call',
      at: new Date(2026, 11, 26, 15),
    });
  });

  it('change d’étape avec un nom et une étape, sauf s’il y est déjà', () => {
    expect(ask('alma intéressé', context()).orders[0]).toMatchObject({
      kind: 'step',
      lead: { id: 2 },
      step: { key: 'interested' },
    });
    expect(ask('mirabel intéressé', context()).orders).toEqual([]);
  });

  it('ne prend pas une recherche pour un ordre', () => {
    expect(ask('intéressés à rappeler demain', context()).orders).toEqual([]);
    expect(ask('lyon intéressé', context()).orders).toEqual([]);
  });
});

describe('dateIn', () => {
  const at = (text: string, locale: Locale = 'fr') => dateIn(plain(text), locale, NOW).at;
  it('lit les dates de tous les jours', () => {
    expect(at('après-demain à 9h')).toEqual(new Date(2026, 11, 27, 9));
    expect(at('dans deux semaines')).toEqual(new Date(2027, 0, 8, 10));
    // Dit un vendredi, « vendredi » est celui d'après
    expect(at('vendredi matin')).toEqual(new Date(2027, 0, 1, 10));
    // Déjà passé aujourd'hui : demain
    expect(at('à 9 h')).toEqual(new Date(2026, 11, 26, 9));
    expect(at('next week', 'en')).toEqual(new Date(2027, 0, 1, 10));
    expect(at('Alma')).toBeNull();
  });

  it('lit un jour du mois', () => {
    expect(at('le 3 janvier à 14 h 30')).toEqual(new Date(2027, 0, 3, 14, 30));
    expect(at('lundi 4 janvier')).toEqual(new Date(2027, 0, 4, 10));
    expect(at('le 3')).toEqual(new Date(2027, 0, 3, 10));
    expect(at('3/01')).toEqual(new Date(2027, 0, 3, 10));
    expect(at('le 31/02')).toBeNull();
    // Une heure, pas un jour du mois
    expect(at('lundi 14 h')).toEqual(new Date(2026, 11, 28, 14));
    expect(at('January 3 at 3pm', 'en')).toEqual(new Date(2027, 0, 3, 15));
  });

  it('ne propose jamais une heure passée', () => {
    expect(at('aujourd’hui')).toEqual(new Date(2026, 11, 25, 13));
    expect(at('ce soir')).toEqual(new Date(2026, 11, 25, 18));
    expect(at('dans 2 h')).toEqual(new Date(2026, 11, 25, 14));
    expect(at('dans une demi-heure')).toEqual(new Date(2026, 11, 25, 12, 30));
    expect(at('in 45 minutes', 'en')).toEqual(new Date(2026, 11, 25, 12, 45));
  });
});
