/** Turning on, turning off, keeping data: the real registry with fake modules */

import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { beforeAll, expect, it, vi } from 'vitest';

import { db } from '../db/index.js';
import { insertLead } from '../db/leads.js';
import { leadBlocks, listModules, setModuleEnabled } from './manage.js';
import { setRegisteredModules } from './registered.js';
import { activeModules, activeTrade } from './registry.js';
import type { ServerModule } from './types.js';

const manifest = (id: string) => ({ id, name: id, description: id, version: '1.0.0' });
const start = vi.fn();
const baseNotes = sqliteTable('base_notes', { text: text().notNull() });
const base: ServerModule = {
  manifest: {
    ...manifest('base'),
    leadKinds: [{ id: 'garage', label: 'Garage', plural: 'Garages', about: 'repairs cars' }],
  },
  migrations: [
    'CREATE TABLE base_notes (text TEXT NOT NULL)',
    "INSERT INTO base_notes VALUES ('kept')",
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
const notes = () => db().select().from(baseNotes).all().length;
const silent = () => undefined;

// Before the first read of the database: their tables are created when it opens
beforeAll(() => setRegisteredModules([base, extra, broken]));

it('turns nothing on unless asked', () => {
  expect(active()).toEqual([]);
  expect(activeTrade().kinds).toEqual([]);
});

it('also turns on what a module needs', () => {
  setModuleEnabled('extra', true, silent);
  expect(active()).toEqual(['base', 'extra']);
  expect(start).toHaveBeenCalledTimes(1);
  expect(activeTrade().kinds.map(({ id }) => id)).toEqual(['garage']);
});

it('refuses to turn off a module another one needs', () => {
  expect(() => setModuleEnabled('base', false, silent)).toThrow(/needs this module/);
  expect(active()).toEqual(['base', 'extra']);
  expect(listModules().find(({ id }) => id === 'base')?.requiredBy).toEqual(['extra']);
});

it('keeps the other blocks when a module is failing', async () => {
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

it('turns off without erasing anything, and doesn’t replay its tables when turned back on', () => {
  setModuleEnabled('extra', false, silent);
  setModuleEnabled('base', false, silent);
  expect(active()).toEqual(['broken']);
  expect(notes()).toBe(1);
  setModuleEnabled('base', true, silent);
  expect(notes()).toBe(1);
});
