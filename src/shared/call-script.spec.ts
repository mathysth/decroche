import { describe, expect, it } from 'vitest';

import { formatCallScript, parseCallScript, splitSentences } from './call-script.js';

const output = {
  opener: [
    'Bonjour, c’est Jeanne d’Atelier Nord.  Je vous appelle pour vos réservations.',
    'Variante B.',
  ],
  reason: [
    'J’ai vu votre salle A à Lyon. Beaucoup de studios prennent encore les créneaux par SMS.',
  ],
  discovery: ['Comment gérez-vous les réservations aujourd’hui ?'],
  value: ['Vos clients réservent la nuit.'],
  objections: [
    { objection: '« Pas le temps »', answer: ['Je comprends. Trente secondes ?'] },
    { objection: 'C’est combien ?', answer: ['Il existe une formule sans abonnement.'] },
  ],
  close: ['Je vous envoie le lien par e-mail.'],
};

describe('structured call script', () => {
  it('splits one sentence per line without cutting M. or French questions', () => {
    expect(splitSentences('Bonjour M. Dupont. Ça va ? Oui.')).toEqual([
      'Bonjour M. Dupont.',
      'Ça va ?',
      'Oui.',
    ]);
  });

  it('writes the sections with a title, one sentence per line, the opener as variants', () => {
    const text = formatCallScript(output, 'fr');
    expect(text).toContain(
      '## Ouverture\nBonjour, c’est Jeanne d’Atelier Nord. Je vous appelle pour vos réservations.\nVariante B.',
    );
    expect(text).toContain(
      '## Raison de l’appel\nJ’ai vu votre salle A à Lyon.\nBeaucoup de studios prennent encore les créneaux par SMS.',
    );
    expect(text).toContain(
      '## Objections\n• « Pas le temps »\n→ Je comprends.\n→ Trente secondes ?',
    );
    expect(formatCallScript(output, 'en')).toContain('## Close\nJe vous envoie');
  });

  it('reads back what it wrote', () => {
    const sections = parseCallScript(formatCallScript(output, 'fr'));
    expect(sections?.map((section) => section.id)).toEqual([
      'opener',
      'reason',
      'discovery',
      'value',
      'objections',
      'close',
    ]);
    expect(sections?.[0]?.lines).toHaveLength(2);
    expect(sections?.[4]?.objections).toEqual([
      { objection: 'Pas le temps', answer: ['Je comprends.', 'Trente secondes ?'] },
      { objection: 'C’est combien ?', answer: ['Il existe une formule sans abonnement.'] },
    ]);
  });

  it('leaves an old script without titles as is', () => {
    expect(
      parseCallScript('Bonjour.\n\nObjections probables\n- « Trop cher »\n  → Sans abonnement.'),
    ).toBeNull();
  });

  it('keeps a section added by hand and the text before the first title', () => {
    const sections = parseCallScript(
      'Note perso.\n## Ouverture\nBonjour.\n## À retenir\n- Le gérant s’appelle Paul',
    );
    expect(sections?.map((section) => [section.id, section.title])).toEqual([
      [null, ''],
      ['opener', 'Ouverture'],
      [null, 'À retenir'],
    ]);
    expect(sections?.[2]?.lines).toEqual(['Le gérant s’appelle Paul']);
  });
});
