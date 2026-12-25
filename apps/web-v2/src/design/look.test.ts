import { describe, expect, it } from 'vitest';
import { APPEARANCE_THEMES, DEFAULT_APPEARANCE_THEME } from '@openconferences/schemas';
import { conferenceLook } from './look';
import { DEFAULT_THEME, THEME_KEYS, THEMES } from './themes';

describe('the look the server stores and the themes the app draws', () => {
  it('are the same list, with the same style and name for each', () => {
    expect([...THEME_KEYS].sort()).toEqual(Object.keys(APPEARANCE_THEMES).sort());
    for (const key of THEME_KEYS) {
      expect(THEMES[key].style, key).toBe(APPEARANCE_THEMES[key].style);
      expect(THEMES[key].name, key).toBe(APPEARANCE_THEMES[key].name);
    }
    expect(DEFAULT_THEME).toBe(DEFAULT_APPEARANCE_THEME);
  });
});

describe('conferenceLook', () => {
  it('uses the default theme when nothing is chosen', () => {
    expect(conferenceLook(undefined)).toEqual({ style: 'soft', theme: 'sage', brand: null });
    expect(conferenceLook({})).toEqual({ style: 'soft', theme: 'sage', brand: null });
  });

  it('keeps the conference colour in Sage night', () => {
    const look = conferenceLook({ theme: 'sagenight', brandColour: '#0F6E6E' });
    expect(THEMES[look.theme].dark).toBe(true);
    expect(look.brand?.accent).toBe('#0F6E6E');
  });

  it('takes the style from the theme', () => {
    expect(conferenceLook({ theme: 'slate' })).toMatchObject({ style: 'ink', theme: 'slate' });
  });

  it('falls back to the default for a theme it does not know', () => {
    expect(conferenceLook({ theme: 'neon' }).theme).toBe('sage');
  });

  it('fits a brand colour and ignores one that is not a colour', () => {
    expect(conferenceLook({ brandColour: '#0F6E6E' }).brand).toEqual({
      accent: '#0F6E6E',
      onAccent: '#FFFFFF',
      adjusted: false,
    });
    expect(conferenceLook({ theme: 'classic', brandColour: 'teal' }).brand).toBeNull();
  });
});
