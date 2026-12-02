import { describe, expect, it } from 'vitest';
import { fromMinor, slugFromName, toMinor } from './fees';

describe('fees typed by an organiser', () => {
  it('reads amounts with or without cents, and refuses anything else', () => {
    expect(toMinor('120')).toBe(12000);
    expect(toMinor(' 120.5 ')).toBe(12050);
    expect(toMinor('99,99')).toBe(9999);
    expect(toMinor('0')).toBe(0);
    expect(toMinor('')).toBeNull();
    expect(toMinor('12.345')).toBeNull();
    expect(toMinor('-5')).toBeNull();
    expect(toMinor('abc')).toBeNull();
  });

  it('shows stored amounts the way they are typed', () => {
    expect(fromMinor(12000)).toBe('120');
    expect(fromMinor(12050)).toBe('120.50');
    expect(fromMinor(undefined)).toBe('');
  });
});

describe('a new track', () => {
  it('gets a stored name from what it is called', () => {
    expect(slugFromName('Short papers', new Set())).toBe('short-papers');
    expect(slugFromName('Données & méthodes', new Set())).toBe('donnees-methodes');
    expect(slugFromName('Main', new Set(['main']))).toBe('main-2');
    expect(slugFromName('!!!', new Set())).toBe('track');
  });
});
