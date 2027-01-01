import { describe, expect, it } from 'vitest';

import { amountInputValue, displayToUsd, formatMoney, parseAmount, usdToDisplay } from './money.js';

const usd = { displayCurrency: 'USD', usdToEur: 0.9 } as const;
const eur = { displayCurrency: 'EUR', usdToEur: 0.9 } as const;
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('money', () => {
  it('shows dollars by default, euros with the rate', () => {
    expect(plain(formatMoney(4.2, usd))).toBe('4,20 $');
    expect(plain(formatMoney(10, eur))).toBe('9,00 €');
  });

  it('keeps three decimals below one cent', () => {
    expect(plain(formatMoney(0.004, usd))).toBe('0,004 $');
    expect(plain(formatMoney(0, usd))).toBe('0,00 $');
  });

  it('converts both ways', () => {
    expect(usdToDisplay(10, usd)).toBe(10);
    expect(usdToDisplay(10, eur)).toBeCloseTo(9, 10);
    expect(displayToUsd(9, eur)).toBeCloseTo(10, 10);
    expect(displayToUsd(9, usd)).toBe(9);
  });

  it('reads an amount typed with a comma, a dot, spaces or the symbol', () => {
    expect(parseAmount('7,5')).toBe(7.5);
    expect(parseAmount('7.5')).toBe(7.5);
    expect(parseAmount(' 1 000 € ')).toBe(1000);
    expect(parseAmount('12 $')).toBe(12);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1,2,3')).toBeNull();
    expect(parseAmount(3)).toBe(3);
  });

  it('prepares the value of an input field, rounded to the cent', () => {
    expect(amountInputValue(5, usd)).toBe('5');
    expect(amountInputValue(5, eur)).toBe('4,5');
    expect(amountInputValue(1 / 3, usd)).toBe('0,33');
  });
});
