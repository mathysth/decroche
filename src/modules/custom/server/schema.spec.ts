/** Un modèle reçu et une proposition de l'IA : rien n'entre sans passer par le format d'un module */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-custom-draft-'));
});

import type { structuredCall } from '../../../sdk/server.js';
import { LIMITS } from '../shared/definition.js';
import { draftDefinition, fromDraft, type Draft } from './draft.js';
import { fromFile, parseDefinition, toFile } from './schema.js';

const MODULE = {
  name: 'Chantiers',
  singular: 'chantier',
  plural: 'chantiers',
  icon: 'home',
  category: 'follow',
  access: 'team',
  fields: [
    { type: 'text', label: 'Nom' },
    { type: 'choice', label: 'État', choices: [{ label: 'Prévu', color: 0 }] },
  ],
};
const file = (module: unknown) => ({ format: 'decroche-module', version: 1, module });

describe('un modèle partagé', () => {
  it('repart avec des identifiants neufs, sans ce qui a été retiré', () => {
    const saved = parseDefinition(
      {
        ...MODULE,
        fields: [
          ...MODULE.fields,
          { id: 'fgone0000', type: 'text', label: 'Retiré', removed: true },
        ],
      },
      'Non :',
    );
    const shared = toFile(saved);
    expect(JSON.stringify(shared)).not.toMatch(/"id"|Retiré/);
    const read = fromFile(JSON.parse(JSON.stringify(shared)));
    expect(read.fields.map(({ label }) => label)).toEqual(['Nom', 'État']);
    expect(read.fields[0]).toMatchObject({ id: 'title', required: true, listed: true });
    expect(read.fields[1]!.id).not.toBe(saved.fields[1]!.id);
  });

  it.each<[string, unknown]>([
    ['autre chose', [1, 2]],
    ['un autre format', { ...file(MODULE), format: 'x' }],
    ['une clé inconnue', file({ ...MODULE, script: 'x' })],
    ['une balise', file({ ...MODULE, name: '<img src=x onerror=1>' })],
    ['un texte retourné', file({ ...MODULE, plural: 'x\u202ey' })],
    ['un type inconnu', file({ ...MODULE, fields: [{ type: 'formula', label: 'x' }] })],
    ['un nom qui n’est pas un texte', file({ ...MODULE, fields: [{ type: 'date', label: 'x' }] })],
    ['aucun champ', file({ ...MODULE, fields: [] })],
    [
      'deux champs du même nom',
      file({ ...MODULE, fields: [...MODULE.fields, { type: 'text', label: 'etat' }] }),
    ],
    [
      'trop de champs',
      file({
        ...MODULE,
        fields: Array.from({ length: LIMITS.fields + 1 }, (_, i) => ({
          type: 'text',
          label: `Champ ${i}`,
        })),
      }),
    ],
    ['un fichier énorme', file({ x: 'a'.repeat(LIMITS.file) })],
  ])('refuse %s', (_, input) => {
    expect(() => fromFile(input)).toThrow();
  });
});

const DRAFT: Draft = {
  name: 'Visites',
  singular: 'visite',
  plural: 'visites',
  icon: 'calendar',
  category: 'follow',
  titleLabel: 'Lieu',
  fields: [
    { label: 'Date', type: 'date', help: null, required: true, listed: true, choices: null },
    {
      label: 'État',
      type: 'choice',
      help: 'Où ça en est',
      required: false,
      listed: true,
      choices: ['Prévue', 'Faite'],
    },
  ],
};

describe('une proposition de l’IA', () => {
  it('devient un module à corriger, sans rien envoyer de plus que la description', async () => {
    const call = vi.fn().mockResolvedValue({ data: DRAFT });
    const draft = await draftDefinition(
      'Les visites de mes chantiers',
      call as unknown as typeof structuredCall,
    );
    expect(call).toHaveBeenCalledOnce();
    expect(call.mock.calls[0]![0].user).toContain('Les visites de mes chantiers');
    expect(draft.fields.map(({ label, type }) => [label, type])).toEqual([
      ['Lieu', 'text'],
      ['Date', 'date'],
      ['État', 'choice'],
    ]);
    expect(draft.fields[2]!.choices!.map(({ label }) => label)).toEqual(['Prévue', 'Faite']);
  });

  it('est refusée comme le serait un fichier', () => {
    expect(() => fromDraft({ ...DRAFT, name: '<b>x</b>' })).toThrow(/pas utilisable/);
    expect(() => fromDraft({ ...DRAFT, fields: [DRAFT.fields[0]!, DRAFT.fields[0]!] })).toThrow();
  });
});
