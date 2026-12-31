import { expect, it } from 'vitest';

import { allEmails, changeEmails } from './emails.js';

const sources = { main: 'a@alma.fr', record: ['A@alma.fr', 'b@alma.fr'], others: ['c@alma.fr'] };

it('lists every address once, the one we write to first', () => {
  expect(allEmails(sources)).toEqual(['a@alma.fr', 'b@alma.fr', 'c@alma.fr']);
});

it('adds an address without replacing the main one', () => {
  expect(allEmails(changeEmails(sources, { add: 'd@alma.fr' }))).toEqual([
    'a@alma.fr',
    'b@alma.fr',
    'c@alma.fr',
    'd@alma.fr',
  ]);
  expect(changeEmails({ main: null, record: [], others: [] }, { add: 'd@alma.fr' }).main).toBe(
    'd@alma.fr',
  );
});

it('removes an address from everywhere', () => {
  expect(allEmails(changeEmails(sources, { remove: 'a@alma.fr' }))).toEqual([
    'b@alma.fr',
    'c@alma.fr',
  ]);
});

it('changes the main address and keeps the previous one', () => {
  const changed = changeEmails(sources, { main: 'c@alma.fr' });
  expect(allEmails(changed)).toEqual(['c@alma.fr', 'a@alma.fr', 'b@alma.fr']);
});
