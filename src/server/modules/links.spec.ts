/** Events, services and hooks between fake modules */

import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { linkProblem } from '../../shared/module-links.js';
import { transaction } from '../db/index.js';
import { startModules } from './events.js';
import { emit, runHook, service } from './links.js';
import { setModuleEnabled } from './manage.js';
import { setRegisteredModules } from './registered.js';
import type { ServerModule } from './types.js';

declare global {
  interface DecrocheEvents {
    'giver.done': { count: number };
    'giver.forgotten': Record<string, never>;
  }
  interface DecrocheServices {
    'giver.double': (value: number) => number;
  }
  interface DecrocheHooks {
    'giver.lines': { value: string[]; context: { name: string } };
  }
}

const heard = vi.fn();
const manifest = (id: string) => ({ id, name: id, description: id, version: '1.0.0' });
const giver: ServerModule = {
  manifest: { ...manifest('giver'), events: [{ name: 'giver.done', about: 'Fini.' }] },
  services: { 'giver.double': (value) => value * 2 },
};
const broken: ServerModule = {
  manifest: manifest('broken'),
  hooks: {
    'giver.lines': () => {
      throw new Error('en panne');
    },
  },
};
const taker: ServerModule = {
  manifest: { ...manifest('taker'), uses: ['giver'] },
  on: { 'giver.done': ({ data }) => heard(data.count) },
  hooks: { 'giver.lines': (lines, { name }) => [...lines, `seen by ${name}`] },
};
const silent = () => undefined;
const delivered = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeAll(() => {
  setRegisteredModules([giver, broken, taker]);
  startModules(silent);
});
beforeEach(() => {
  heard.mockClear();
  for (const id of ['giver', 'broken', 'taker']) setModuleEnabled(id, true, silent);
});

it('tells the other modules once the action is done', async () => {
  emit('giver.done', { data: { count: 3 } });
  expect(heard).not.toHaveBeenCalled();
  await delivered();
  expect(heard).toHaveBeenCalledWith(3);
});

it('announces nothing if the action is cancelled, or if the module is off', async () => {
  expect(() =>
    transaction(() => {
      emit('giver.done', { data: { count: 1 } });
      throw new Error('cancelled');
    }),
  ).toThrow('cancelled');
  setModuleEnabled('giver', false, silent);
  emit('giver.done', { data: { count: 2 } });
  await delivered();
  expect(heard).not.toHaveBeenCalled();
});

it('refuses an event the manifest doesn’t declare', () => {
  expect(() => emit('giver.forgotten', { data: {} })).toThrow(/manifeste/);
});

it('lends a function as long as its module is on', () => {
  expect(service('giver.double')?.(4)).toBe(8);
  setModuleEnabled('giver', false, silent);
  expect(service('giver.double')).toBeNull();
});

it('completes a value, without stopping at the failing module', () => {
  expect(runHook('giver.lines', ['start'], { name: 'taker' })).toEqual(['start', 'seen by taker']);
});

it('requires the module name in front of what it provides', () => {
  expect(linkProblem('giver', ['giver.done', 'giver.two_words'])).toBeNull();
  expect(linkProblem('giver', ['other.done'])).toMatch(/giver\./);
  expect(linkProblem('giver', ['done'])).toMatch(/giver\./);
});
