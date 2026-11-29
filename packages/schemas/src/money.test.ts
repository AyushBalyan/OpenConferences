import { describe, expect, it } from 'vitest';
import { formatMoney, majorAmount, minorUnitDigits } from './money.js';

describe('money', () => {
  it('knows how many decimal places a currency has', () => {
    expect(minorUnitDigits('USD')).toBe(2);
    expect(minorUnitDigits('INR')).toBe(2);
    expect(minorUnitDigits('JPY')).toBe(0);
    expect(minorUnitDigits('KWD')).toBe(3);
  });

  it('falls back to two places for a code it does not know', () => {
    expect(minorUnitDigits('not a currency')).toBe(2);
  });

  it('formats an amount exactly as emails did before', () => {
    expect(formatMoney(15000, 'USD')).toBe('150.00 USD');
    expect(formatMoney(1425000, 'INR')).toBe('14250.00 INR');
    expect(formatMoney(5, 'USD')).toBe('0.05 USD');
  });

  it('does not invent decimals for a currency without them', () => {
    expect(formatMoney(5000, 'JPY')).toBe('5000 JPY');
    expect(majorAmount(5000, 'JPY')).toBe(5000);
  });
});
