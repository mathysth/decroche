import { expect, it } from 'vitest';

import { activeWork, beginActivity, trackActivity, watchActivity } from './activity.js';

it('says what is working, until each task ends', async () => {
  expect(activeWork()).toEqual([]);
  const first = beginActivity('envoi');
  const second = beginActivity('envoi');
  first();
  first();
  expect(activeWork()).toEqual(['envoi']);
  second();
  expect(activeWork()).toEqual([]);

  const failing = trackActivity('search', Promise.reject(new Error('panne')));
  expect(activeWork()).toEqual(['search']);
  await expect(failing).rejects.toThrow('panne');
  expect(activeWork()).toEqual([]);

  let busy = true;
  watchActivity('file', () => busy);
  expect(activeWork()).toEqual(['file']);
  busy = false;
  expect(activeWork()).toEqual([]);
});
