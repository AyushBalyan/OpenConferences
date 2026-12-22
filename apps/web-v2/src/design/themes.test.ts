import { describe, expect, it } from 'vitest';
import { brandStyle, fitBrandColour } from './brand';
import { contrast, isHexColour, luminance, mix, READABLE_CONTRAST } from './colour';
import {
  cssName,
  FIRST_THEME_OF_STYLE,
  STYLE_KEYS,
  STYLES,
  TEXT_ON_BACKGROUND,
  THEME_KEYS,
  THEMES,
  tokenCss,
} from './themes';

describe('colour arithmetic', () => {
  it('measures contrast the way WCAG does', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBe(0);
  });

  it('mixes between two colours', () => {
    expect(mix('#000000', '#FFFFFF', 0)).toBe('#000000');
    expect(mix('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  });
});

describe('themes', () => {
  it('gives every role a hex value in every theme', () => {
    const roles = Object.keys(THEMES.classic.colours).sort();
    for (const key of THEME_KEYS) {
      expect(Object.keys(THEMES[key].colours).sort(), key).toEqual(roles);
      for (const [role, value] of Object.entries(THEMES[key].colours)) {
        expect(isHexColour(value), `${key}.${role}`).toBe(true);
      }
    }
  });

  it('marks a theme dark exactly when its page is dark', () => {
    for (const key of THEME_KEYS) {
      expect(luminance(THEMES[key].colours.page) < 0.2, key).toBe(THEMES[key].dark);
    }
  });

  it('starts each style on one of its own themes', () => {
    for (const style of STYLE_KEYS) {
      expect(THEMES[FIRST_THEME_OF_STYLE[style]].style).toBe(style);
    }
  });

  describe.each(THEME_KEYS)('%s', (key) => {
    it.each(TEXT_ON_BACKGROUND.map(([text, background]) => ({ text, background })))(
      'keeps $text readable on $background',
      ({ text, background }) => {
        const { colours } = THEMES[key];
        expect(contrast(colours[text], colours[background])).toBeGreaterThanOrEqual(
          READABLE_CONTRAST,
        );
      },
    );
  });
});

describe('token stylesheet', () => {
  const css = tokenCss();

  it('names roles in kebab case', () => {
    expect(cssName('ink2')).toBe('ink-2');
    expect(cssName('sectionReviews')).toBe('section-reviews');
    expect(cssName('onAccent')).toBe('on-accent');
  });

  it('defines every theme, style and scale', () => {
    for (const key of THEME_KEYS) {
      expect(css).toContain(`[data-theme='${key}']`);
      expect(css).toContain(`--page: ${THEMES[key].colours.page};`);
    }
    for (const key of STYLE_KEYS) {
      expect(css).toContain(`[data-style='${key}']`);
      expect(css).toContain(`--radius-card: ${STYLES[key].radiusCard};`);
    }
    expect(css).toContain('--space-1: 4px;');
    expect(css).toContain('--space-8: 48px;');
    expect(css).toContain('--text-xs: 0.75rem;');
    expect(css).toContain('--min-target: 44px;');
  });

  it.each(THEME_KEYS)('keeps labels readable on every pastel in %s', (key) => {
    const rule = css.split(`[data-theme='${key}'] {`)[1]!.split('}')[0]!;
    for (const name of ['mint', 'peach', 'powder', 'sand']) {
      const colour = rule.split('--' + name + ': ')[1]!.split(';')[0]!;
      expect(contrast(THEMES[key].colours.ink, colour)).toBeGreaterThanOrEqual(READABLE_CONTRAST);
    }
  });

  it('defines how things move', () => {
    expect(css).toContain('--ease: cubic-bezier(0.22, 1, 0.36, 1);');
    expect(css).toContain('--dur-quick: 160ms;');
    expect(css).toContain('--dur-enter: 450ms;');
    expect(css).toContain('--dur-grow: 800ms;');
  });

  it('gives every style a card shadow, and only Soft a real one', () => {
    expect(STYLES.blocks.cardShadow).toBe('none');
    expect(STYLES.ink.cardShadow).toBe('none');
    expect(STYLES.soft.cardShadow).toContain('var(--ink)');
  });

  it('tells the browser which themes are dark', () => {
    expect(css).toMatch(/\[data-theme='dark'\] \{\n {2}color-scheme: dark;/);
    expect(css).toMatch(/\[data-theme='classic'\] \{\n {2}color-scheme: light;/);
  });
});

describe('brand colour', () => {
  it('refuses anything that is not a six-digit hex colour', () => {
    expect(fitBrandColour('teal', 'classic')).toBeNull();
    expect(fitBrandColour('#0F6', 'classic')).toBeNull();
  });

  it('keeps a colour that already reads well', () => {
    expect(fitBrandColour('#0f6e6e', 'classic')).toEqual({
      accent: '#0F6E6E',
      onAccent: '#FFFFFF',
      adjusted: false,
    });
  });

  it.each(THEME_KEYS)('always ends with readable text in %s', (key) => {
    for (const brand of ['#FFFF00', '#808080', '#FF6600', '#00AAFF', '#FFFFFF', '#000000']) {
      const fitted = fitBrandColour(brand, key)!;
      expect(contrast(fitted.accent, fitted.onAccent), brand).toBeGreaterThanOrEqual(
        READABLE_CONTRAST,
      );
    }
  });

  it('replaces only the accent', () => {
    const fitted = fitBrandColour('#0F6E6E', 'paper')!;
    expect(brandStyle(fitted)).toEqual({ '--accent': '#0F6E6E', '--on-accent': '#FFFFFF' });
  });
});
