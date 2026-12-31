import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { insertLead } from '../../../sdk/server.js';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-competitors-'));
});

import {
  changeCompetitors,
  createCompetitor,
  deleteCompetitor,
  leadCompetitors,
  listCompetitors,
} from './store.js';

it('compte un prospect chez plusieurs concurrents et n’en retire qu’un à la fois', () => {
  const add = (name: string) => createCompetitor({ name, website: null, kind: null });
  const [first, second, third] = [add('Beta'), add('Alpha'), add('Gamma')];
  const leadId = insertLead({
    name: 'Lieu',
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
  });
  const names = () => leadCompetitors(leadId).map((c) => c.name);

  changeCompetitors('lead', leadId, { add: [first, second, third, first] });
  expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']);
  expect(listCompetitors(null).map((c) => c.clientCount)).toEqual([1, 1, 1]);

  changeCompetitors('lead', leadId, { remove: [first] });
  deleteCompetitor(third);
  expect(names()).toEqual(['Alpha']);
});
