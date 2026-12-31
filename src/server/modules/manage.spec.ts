/** Allumer, éteindre, garder les données : le vrai registre avec de faux modules */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-modules-'));
});

import { db } from '../db/index.js';
import { insertLead } from '../db/leads.js';
import { leadBlocks, listModules, setModuleEnabled } from './manage.js';
import { setRegisteredModules } from './registered.js';
import { activeModules, activeTrade } from './registry.js';
import type { ServerModule } from './types.js';

const manifest = (id: string) => ({ id, name: id, description: id, version: '1.0.0' });
const start = vi.fn();
const base: ServerModule = {
  manifest: {
    ...manifest('base'),
    leadKinds: [{ id: 'garage', label: 'Garage', plural: 'Garages', about: 'répare des voitures' }],
  },
  migrations: [
    'CREATE TABLE base_notes (text TEXT NOT NULL)',
    "INSERT INTO base_notes VALUES ('gardée')",
  ],
  start,
};
const extra: ServerModule = {
  manifest: { ...manifest('extra'), requires: ['base'] },
  lead: { blocks: () => [{ id: 'a', title: 'Bloc', items: [] }] },
};
const broken: ServerModule = {
  manifest: manifest('broken'),
  lead: {
    blocks: () => {
      throw new Error('en panne');
    },
  },
};

const active = () => activeModules().map(({ manifest: { id } }) => id);
const notes = () => db().prepare('SELECT text FROM base_notes').all().length;
const silent = () => undefined;

// Avant la première lecture de la base : leurs tables sont créées à l'ouverture
beforeAll(() => setRegisteredModules([base, extra, broken]));

it('n’allume rien sans qu’on le demande', () => {
  expect(active()).toEqual([]);
  expect(activeTrade().kinds).toEqual([]);
});

it('allume aussi ce dont un module a besoin', () => {
  setModuleEnabled('extra', true, silent);
  expect(active()).toEqual(['base', 'extra']);
  expect(start).toHaveBeenCalledTimes(1);
  expect(activeTrade().kinds.map(({ id }) => id)).toEqual(['garage']);
});

it('refuse d’éteindre un module dont un autre a besoin', () => {
  expect(() => setModuleEnabled('base', false, silent)).toThrow(/a besoin de ce module/);
  expect(active()).toEqual(['base', 'extra']);
  expect(listModules().find(({ id }) => id === 'base')?.requiredBy).toEqual(['extra']);
});

it('garde les autres blocs quand un module est en panne', async () => {
  setModuleEnabled('broken', true, silent);
  const id = insertLead({
    name: 'Garage du Port',
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
  });
  const { blocks, errors } = await leadBlocks(id);
  expect(blocks.map(({ moduleId }) => moduleId)).toEqual(['extra']);
  expect(errors).toEqual([{ moduleId: 'broken', name: 'broken', message: 'en panne' }]);
});

it('éteint sans rien effacer, et ne rejoue pas ses tables en se rallumant', () => {
  setModuleEnabled('extra', false, silent);
  setModuleEnabled('base', false, silent);
  expect(active()).toEqual(['broken']);
  expect(notes()).toBe(1);
  setModuleEnabled('base', true, silent);
  expect(notes()).toBe(1);
});
