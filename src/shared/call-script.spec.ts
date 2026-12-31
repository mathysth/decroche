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

describe('script d’appel structuré', () => {
  it('coupe une phrase par ligne sans couper M. ni les questions françaises', () => {
    expect(splitSentences('Bonjour M. Dupont. Ça va ? Oui.')).toEqual([
      'Bonjour M. Dupont.',
      'Ça va ?',
      'Oui.',
    ]);
  });

  it('écrit les parties avec un titre, une phrase par ligne, l’ouverture en variantes', () => {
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

  it('relit ce qu’il a écrit', () => {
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

  it('laisse un ancien script sans titres tel quel', () => {
    expect(
      parseCallScript('Bonjour.\n\nObjections probables\n- « Trop cher »\n  → Sans abonnement.'),
    ).toBeNull();
  });

  it('garde une partie ajoutée à la main et le texte avant le premier titre', () => {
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
