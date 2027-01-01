import { expect, it } from 'vitest';

import type { FoundList } from '../../../../shared/own-sources';
import {
  blankConfig,
  meaningsOf,
  previewOf,
  readAnswer,
  toggled,
  usedVariables,
} from './own-source';

const list: FoundList = {
  path: ['results'],
  count: 2,
  fields: [
    { path: ['id'], values: ['1', '2'] },
    { path: ['name'], values: ['Garage', 'Atelier'] },
    { path: ['link'], values: ['https://a.fr', null] },
  ],
  mapping: { name: ['name'], externalId: ['id'] },
};

it('keeps the earlier choices as long as the response contains them', () => {
  const before = { listPath: ['results'], mapping: { name: ['link'] } };
  expect(readAnswer([list], before)).toEqual(before);
  expect(readAnswer([list], { listPath: ['results'], mapping: { name: ['title'] } })).toEqual({
    listPath: ['results'],
    mapping: list.mapping,
  });
  expect(readAnswer([], before)).toBeNull();
});

it('picks with one click, removes with a second', () => {
  const chosen = toggled(list.mapping, 'website', ['link']);
  expect(meaningsOf(chosen, ['link'])).toEqual(['website']);
  const both = toggled(chosen, 'url', ['link']);
  expect(meaningsOf(both, ['link'])).toEqual(['website', 'url']);
  expect(toggled(chosen, 'website', ['link'])).toEqual(list.mapping);
});

it('shows the records as they will be kept', () => {
  expect(previewOf(list, { ...list.mapping, website: ['link'] }, 3)).toEqual({
    columns: ['name', 'website'],
    rows: [
      ['Garage', 'https://a.fr'],
      ['Atelier', null],
    ],
  });
});

it('only reads the content sent for POST', () => {
  const config = { ...blankConfig(), url: 'https://a.fr/{city}', body: '{"q":"{query}"}' };
  expect([...usedVariables(config)]).toEqual(['city']);
  expect([...usedVariables({ ...config, method: 'POST' })]).toEqual(['query', 'city']);
});
