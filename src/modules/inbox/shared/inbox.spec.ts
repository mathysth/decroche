import { expect, it } from 'vitest';

import { personalAddress } from './inbox.js';

const at = (address: string) => ({ name: '', address });

it.each([
  ['lea@alma.fr', 'lea@alma.fr', 'lea@alma.fr'],
  // Un formulaire de site écrit de « no-reply » et donne l'adresse de la personne où répondre
  ['no-reply@formulaire.fr', 'lea@alma.fr', 'lea@alma.fr'],
  ['notifications@service.fr', 'notifications@service.fr', null],
  ['nepasrepondre@banque.fr', '', null],
  ['notification.paris@alma.fr', '', null],
  ['norah@alma.fr', '', 'norah@alma.fr'],
])('de %s, répondre à %s', (from, replyTo, expected) => {
  expect(personalAddress({ from: at(from), replyTo: at(replyTo) })).toBe(expected);
});
