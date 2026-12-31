import { expect, it } from 'vitest';

import type { DiscoverySourceId, SourceOverviewEntry } from '../../../shared/types';
import { findsNothing, switchesOf } from './switches';

const entry = (
  source: DiscoverySourceId,
  missingEnv: string | null = null,
): SourceOverviewEntry => ({
  source,
  name: source,
  type: 'builtin',
  finds: source !== 'google',
  state: missingEnv ? 'missing_key' : 'connected',
  stateDetail: null,
  missingEnv,
  enabledByDefault: true,
  candidates: 0,
  accepted: 0,
  records: null,
  lastUsedAt: null,
});
const enabled = {
  claude: true,
  sirene: true,
  osm: false,
  overture: false,
  foursquare: true,
  google: true,
};

it('laisse couper une source tant qu’il en reste une autre', () => {
  const [claude, sirene] = switchesOf([entry('claude'), entry('sirene')], { enabled });
  expect(claude).toMatchObject({ on: true, last: false });
  expect(sirene).toMatchObject({ on: true, last: false });
});

it('bloque la dernière en service, sans compter celle à qui il manque sa clé', () => {
  const entries = [entry('claude'), entry('osm'), entry('foursquare', 'FSQ_HF_TOKEN')];
  const [claude, osm, foursquare] = switchesOf(entries, { enabled });
  expect(claude).toMatchObject({ on: true, last: true });
  expect(osm).toMatchObject({ on: false, last: false });
  expect(foursquare).toMatchObject({ on: false, last: false, problem: 'Il manque sa clé' });
});

it('ne compte pas Google, qui complète sans rien trouver', () => {
  const [claude, google] = switchesOf([entry('claude'), entry('google')], { enabled });
  expect(claude).toMatchObject({ on: true, last: true });
  expect(google).toMatchObject({ on: true, last: false });
});

it('compte une source ajoutée comme les autres, éteinte tant que personne ne l’allume', () => {
  const [claude, own] = switchesOf([entry('claude'), entry('own-1')], {
    enabled: { ...enabled, 'own-1': true },
  });
  expect(claude).toMatchObject({ last: false });
  expect(own).toMatchObject({ on: true, last: false });
  expect(switchesOf([entry('claude'), entry('own-2')], { enabled })[1]?.on).toBe(false);
});

it('ne signale une clé manquante que si on comptait sur la source', () => {
  const entries = [entry('claude', 'ANTHROPIC_API_KEY'), entry('osm', 'OSM_KEY')];
  const [claude, osm] = switchesOf(entries, { enabled });
  expect(claude?.broken).toBe(true);
  expect(osm?.broken).toBe(false);
});

it('dit quand plus aucune source ne cherche', () => {
  const broken = switchesOf([entry('claude', 'ANTHROPIC_API_KEY'), entry('google')], { enabled });
  expect(findsNothing(broken)).toBe(true);
  expect(findsNothing(switchesOf([entry('claude'), entry('google')], { enabled }))).toBe(false);
  expect(findsNothing([])).toBe(false);
});
