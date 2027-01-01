import { describe, expect, it } from 'vitest';

import type { Product } from '../../../shared/sales.js';
import { finalizeFreeEmail, freeEmailUserMessage, type FreeEmailRequest } from './free-email.js';

const website: Product = {
  id: 2,
  name: 'Site web',
  description: 'A website of their own',
  priceMinCents: 50_000,
  priceMaxCents: 150_000,
  billing: 'once',
  archived: false,
  fields: [{ id: 'website-link', label: 'Website link', type: 'link' }],
};
const request: FreeEmailRequest = {
  instruction: 'Sell them a website',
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
  it('works without a record and passes on the instruction, the catalogue and the signature', () => {
    const message = freeEmailUserMessage(request);
    expect(message).toContain('<instruction>\nSell them a website\n</instruction>');
    expect(message).toContain('No record');
    expect(message).toContain('Site web');
    expect(message).toContain('Signature: Camille, Atelier Bleu');
    expect(message).toContain('Link placeholders you can use: none');
    expect(message).not.toContain('<brouillon>');
  });

  it('gives the website already prepared for them and the draft to rework', () => {
    const message = freeEmailUserMessage({
      ...request,
      salesPlan: { productIds: [2], values: { 'website-link': 'https://exemple.fr' } },
      draft: { subject: 'Your website', body: 'Hello' },
    });
    expect(message).toContain('Website link: https://exemple.fr');
    expect(message).toContain('we plan to sell it to them');
    expect(message).toContain('Subject: Your website\n\nHello');
  });

  it('says what each usable link is for', () => {
    const message = freeEmailUserMessage({
      ...request,
      links: [{ token: '{{plan_link}}', about: 'the plan already drawn for them' }],
    });
    expect(message).toContain('- {{plan_link}}: the plan already drawn for them');
  });

  it('removes placeholders with no link behind them and adds none', () => {
    const links = [{ token: '{{plan_link}}', about: 'the plan' }];
    const body = 'Hello,\n\n{{unknown_link}}\n\n{{plan_link}}\n\nCamille';
    expect(finalizeFreeEmail({ subject: ' Your\nwebsite ', body }, links)).toEqual({
      subject: 'Your website',
      body: 'Hello,\n\n{{plan_link}}\n\nCamille',
    });
    expect(finalizeFreeEmail({ subject: 'S', body: 'Hello' }, links).body).toBe('Hello');
  });
});
