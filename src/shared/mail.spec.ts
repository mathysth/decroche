import { expect, it } from 'vitest';

import { personalAddress } from './mail.js';

const at = (address: string) => ({ name: '', address });

it.each([
  ['lea@alma.fr', 'lea@alma.fr', 'lea@alma.fr'],
  // A website form writes from “no-reply” and gives the person's address to reply to
  ['no-reply@formulaire.fr', 'lea@alma.fr', 'lea@alma.fr'],
  ['notifications@service.fr', 'notifications@service.fr', null],
  ['nepasrepondre@banque.fr', '', null],
  ['notification.paris@alma.fr', '', null],
  ['norah@alma.fr', '', 'norah@alma.fr'],
])('from %s, reply to %s', (from, replyTo, expected) => {
  expect(personalAddress({ from: at(from), replyTo: at(replyTo) })).toBe(expected);
});
