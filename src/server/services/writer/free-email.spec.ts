import { describe, expect, it } from 'vitest';

import type { Product } from '../../../shared/sales.js';
import { finalizeFreeEmail, freeEmailUserMessage, type FreeEmailRequest } from './free-email.js';

const website: Product = {
  id: 2,
  name: 'Site web',
  description: 'Un site à son nom',
  priceMinCents: 50_000,
  priceMaxCents: 150_000,
  billing: 'once',
  archived: false,
  fields: [{ id: 'website-link', label: 'Lien du site', type: 'link' }],
};
const request: FreeEmailRequest = {
  instruction: 'Vends-lui un site internet',
  draft: null,
  language: null,
  usualLanguage: 'fr',
  name: 'Studio Bleu',
  website: null,
  record: null,
  notes: null,
  history: [],
  salesPlan: null,
  products: [website],
  links: [],
  signature: 'Camille, Atelier Bleu',
};

describe('e-mail libre', () => {
  it('fonctionne sans fiche et transmet la consigne, le catalogue et la signature', () => {
    const message = freeEmailUserMessage(request);
    expect(message).toContain('<consigne>\nVends-lui un site internet\n</consigne>');
    expect(message).toContain('Pas de fiche');
    expect(message).toContain('Site web');
    expect(message).toContain('Signature : Camille, Atelier Bleu');
    expect(message).toContain('Repères de liens utilisables : aucun');
    expect(message).not.toContain('<brouillon>');
  });

  it('donne le site déjà préparé pour lui et le brouillon à reprendre', () => {
    const message = freeEmailUserMessage({
      ...request,
      salesPlan: { productIds: [2], values: { 'website-link': 'https://exemple.fr' } },
      draft: { subject: 'Votre site', body: 'Bonjour' },
    });
    expect(message).toContain('Lien du site : https://exemple.fr');
    expect(message).toContain('on compte le lui vendre');
    expect(message).toContain('Objet : Votre site\n\nBonjour');
  });

  it('dit à quoi sert chaque lien utilisable', () => {
    const message = freeEmailUserMessage({
      ...request,
      links: [{ token: '{{lien_du_plan}}', about: 'le plan déjà dessiné pour lui' }],
    });
    expect(message).toContain('- {{lien_du_plan}} : le plan déjà dessiné pour lui');
  });

  it('retire les repères sans lien derrière et n’en ajoute aucun', () => {
    const links = [{ token: '{{lien_du_plan}}', about: 'le plan' }];
    const body = 'Bonjour,\n\n{{lien_inconnu}}\n\n{{lien_du_plan}}\n\nCamille';
    expect(finalizeFreeEmail({ subject: ' Votre\nsite ', body }, links)).toEqual({
      subject: 'Votre site',
      body: 'Bonjour,\n\n{{lien_du_plan}}\n\nCamille',
    });
    expect(finalizeFreeEmail({ subject: 'S', body: 'Bonjour' }, links).body).toBe('Bonjour');
  });
});
