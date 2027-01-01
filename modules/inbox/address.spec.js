import { expect, it } from 'vitest';

import { pathOf, readPlace, replySubject } from './address.js';

it.each([
  [[], { view: 'inbox', writing: false, box: null, uid: null }],
  [['2', '145'], { view: 'inbox', writing: false, box: 2, uid: 145 }],
  [['sent', '2', '145'], { view: 'sent', writing: false, box: 2, uid: 145 }],
  [['unsent'], { view: 'unsent', writing: false, box: null, uid: null }],
  [['new'], { view: 'inbox', writing: true, box: null, uid: null }],
])('reads %j', (rest, expected) => {
  expect(readPlace(rest)).toEqual(expected);
});

it('finds the same address again', () => {
  expect(pathOf('inbox', 2, 145)).toBe('2/145');
  expect(pathOf('sent', 2, 145)).toBe('sent/2/145');
  expect(pathOf('inbox')).toBe('');
});

it('keeps a single “Re:”', () => {
  expect(replySubject('RE: re : Quote')).toBe('Re: Quote');
  expect(replySubject('')).toBe('Re:');
});
