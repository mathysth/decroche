import { describe, expect, it } from 'vitest';

import { labelStep, linePaths, niceTicks } from './scale';

describe('niceTicks', () => {
  it('contient les valeurs et zéro, avec des nombres ronds', () => {
    expect(niceTicks(0, 87)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(-30, 60)).toEqual([-50, -25, 0, 25, 50, 75]);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
  });
  it('garde des décimales justes', () => {
    expect(niceTicks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
});

it('saute des étiquettes quand la place manque', () => {
  expect(labelStep(12, 1200, 50)).toBe(1);
  expect(labelStep(12, 300, 50)).toBe(3);
});

it('coupe la ligne là où une valeur manque', () => {
  expect(linePaths([{ x: 0, y: 1 }, { x: 1, y: 2 }, null, { x: 3, y: 4 }])).toEqual([
    'M0,1L1,2',
    'M3,4',
  ]);
});
