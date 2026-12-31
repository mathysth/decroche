/** Événements, services et crochets entre de faux modules */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-links-'));
});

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
  hooks: { 'giver.lines': (lines, { name }) => [...lines, `vu par ${name}`] },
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

it('prévient les autres modules une fois l’action finie', async () => {
  emit('giver.done', { data: { count: 3 } });
  expect(heard).not.toHaveBeenCalled();
  await delivered();
  expect(heard).toHaveBeenCalledWith(3);
});

it('n’annonce rien si l’action est annulée, ni si le module est éteint', async () => {
  expect(() =>
    transaction(() => {
      emit('giver.done', { data: { count: 1 } });
      throw new Error('annulé');
    }),
  ).toThrow('annulé');
  setModuleEnabled('giver', false, silent);
  emit('giver.done', { data: { count: 2 } });
  await delivered();
  expect(heard).not.toHaveBeenCalled();
});

it('refuse un événement que le manifeste ne déclare pas', () => {
  expect(() => emit('giver.forgotten', { data: {} })).toThrow(/manifeste/);
});

it('prête une fonction tant que son module est allumé', () => {
  expect(service('giver.double')?.(4)).toBe(8);
  setModuleEnabled('giver', false, silent);
  expect(service('giver.double')).toBeNull();
});

it('complète une valeur, sans s’arrêter au module en panne', () => {
  expect(runHook('giver.lines', ['début'], { name: 'taker' })).toEqual(['début', 'vu par taker']);
});

it('exige le nom du module devant ce qu’il donne', () => {
  expect(linkProblem('giver', ['giver.done', 'giver.two_words'])).toBeNull();
  expect(linkProblem('giver', ['other.done'])).toMatch(/giver\./);
  expect(linkProblem('giver', ['done'])).toMatch(/giver\./);
});
