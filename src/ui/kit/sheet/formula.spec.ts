import { describe, expect, it } from 'vitest';

import {
  address,
  calculator,
  parseAddress,
  shiftFormula,
  typedNumber,
  type Cells,
} from './formula';

const sheet = (cells: Record<string, string | number>, comma = true) => {
  const all: Cells = Object.fromEntries(Object.entries(cells).map(([name, v]) => [name, { v }]));
  const read = calculator(all, comma);
  return (name: string) => read(name).error ?? read(name).value;
};
const compute = (formula: string, cells: Record<string, string | number> = {}, comma = true) =>
  sheet({ ...cells, Z9: formula }, comma)('Z9');

it('names and finds a cell', () => {
  expect(address(0, 0)).toBe('A1');
  expect(address(27, 9)).toBe('AB10');
  expect(parseAddress('$AB$10')).toEqual({ column: 27, row: 9 });
  expect(parseAddress('SOMME')).toBeNull();
});

it('reads numbers the way people write them', () => {
  expect(typedNumber('1 234,50')).toEqual({ value: 1234.5 });
  expect(typedNumber('12 %')).toEqual({ value: 0.12, format: 'percent' });
  expect(typedNumber('30 €')).toEqual({ value: 30, format: 'money' });
  expect(typedNumber('12 rue')).toBeNull();
});

describe('calculator', () => {
  const cells = { A1: 2, A2: '3', A3: 'x', B1: '=A1*2', B2: '=B1+A2' };
  it('respects operator precedence', () => {
    expect(compute('=1+2*3^2')).toBe(19);
    expect(compute('=(1+2)*3')).toBe(9);
    expect(compute('=10%*50')).toBe(5);
    expect(compute('="a"&1+1')).toBe('a2');
  });
  it('follows cells and ranges, in French and English', () => {
    expect(compute('=B2', cells)).toBe(7);
    expect(compute('=SOMME(A1:A3)', cells)).toBe(5);
    expect(compute('=sum(A1,A2)', cells)).toBe(5);
    expect(compute('=MOYENNE(A1:A2;B1)', cells)).toBe(3);
    expect(compute('=NB.SI(A1:B2;">3")', cells)).toBe(2);
    expect(compute('=SOMME.SI(A1:A2;">2";B1:B2)', cells)).toBe(7);
  });
  it('separates decimals from arguments depending on the language', () => {
    expect(compute('=1,5+1')).toBe(2.5);
    expect(compute('=SUM(1,5)', {}, false)).toBe(6);
  });
  it('only computes the branch taken', () => {
    expect(compute('=SI(A1=0;"vide";10/A1)', { A1: 0 })).toBe('vide');
    expect(compute('=SIERREUR(1/0;"-")')).toBe('-');
  });
  it('says what is wrong', () => {
    expect(compute('=1/0')).toBe('#DIV/0!');
    expect(compute('=A3+1', cells)).toBe('#VALUE!');
    expect(compute('=TRUC(1)')).toBe('#NAME?');
    expect(compute('=1+')).toBe('#ERROR!');
    expect(sheet({ A1: '=B1', B1: '=A1' })('A1')).toBe('#CYCLE!');
  });
});

it('shifts a copied formula', () => {
  expect(shiftFormula('=A1+$B$2*C$3', 1, 2)).toBe('=B3+$B$2*D$3');
  expect(shiftFormula('=A1', 0, -1)).toBe('=#REF!');
  expect(shiftFormula('="A1"&A1', 0, 1)).toBe('="A1"&A2');
});
