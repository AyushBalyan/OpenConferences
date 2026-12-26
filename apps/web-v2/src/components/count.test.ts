import { describe, expect, it } from 'vitest';
import { countAt, settle } from './count';

describe('countAt', () => {
  it('starts every number at nothing', () => {
    expect(countAt('3 of 7', 0)).toBe('0 of 0');
  });

  it('scales every number on the way', () => {
    expect(countAt('40 of 80', 0.5)).toBe('20 of 40');
  });

  it('keeps decimals, thousands and everything that is not a number', () => {
    expect(countAt('€1,200.50 received', 0.5)).toBe('€600.25 received');
    expect(countAt('€47,602.46', 0)).toBe('€0.00');
    expect(countAt('33%', 0.5)).toBe('17%');
  });

  it('ends on exactly what was given', () => {
    expect(countAt('1.234,50 € · 3 of 7', 1)).toBe('1.234,50 € · 3 of 7');
  });
});

describe('settle', () => {
  it('runs from 0 to 1 and never past either end', () => {
    expect(settle(-1)).toBe(0);
    expect(settle(0)).toBe(0);
    expect(settle(1)).toBe(1);
    expect(settle(2)).toBe(1);
    expect(settle(0.5)).toBeGreaterThan(0.5);
  });
});
