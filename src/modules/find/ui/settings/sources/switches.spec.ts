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

it('lets you turn a source off as long as another one remains', () => {
  const [claude, sirene] = switchesOf([entry('claude'), entry('sirene')], { enabled });
  expect(claude).toMatchObject({ on: true, last: false });
  expect(sirene).toMatchObject({ on: true, last: false });
});

it('blocks the last one in use, not counting one that is missing its key', () => {
  const entries = [entry('claude'), entry('osm'), entry('foursquare', 'FSQ_HF_TOKEN')];
  const [claude, osm, foursquare] = switchesOf(entries, { enabled });
  expect(claude).toMatchObject({ on: true, last: true });
  expect(osm).toMatchObject({ on: false, last: false });
  expect(foursquare).toMatchObject({ on: false, last: false, problem: 'Its key is missing' });
});

it('doesn’t count Google, which fills in details without finding anything', () => {
  const [claude, google] = switchesOf([entry('claude'), entry('google')], { enabled });
  expect(claude).toMatchObject({ on: true, last: true });
  expect(google).toMatchObject({ on: true, last: false });
});

it('counts an added source like the others, off until someone turns it on', () => {
  const [claude, own] = switchesOf([entry('claude'), entry('own-1')], {
    enabled: { ...enabled, 'own-1': true },
  });
  expect(claude).toMatchObject({ last: false });
  expect(own).toMatchObject({ on: true, last: false });
  expect(switchesOf([entry('claude'), entry('own-2')], { enabled })[1]?.on).toBe(false);
});

it('only flags a missing key if the source was being counted on', () => {
  const entries = [entry('claude', 'ANTHROPIC_API_KEY'), entry('osm', 'OSM_KEY')];
  const [claude, osm] = switchesOf(entries, { enabled });
  expect(claude?.broken).toBe(true);
  expect(osm?.broken).toBe(false);
});

it('says when no source is searching any more', () => {
  const broken = switchesOf([entry('claude', 'ANTHROPIC_API_KEY'), entry('google')], { enabled });
  expect(findsNothing(broken)).toBe(true);
  expect(findsNothing(switchesOf([entry('claude'), entry('google')], { enabled }))).toBe(false);
  expect(findsNothing([])).toBe(false);
});
