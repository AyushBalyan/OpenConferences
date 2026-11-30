import { contrast, isHexColour, mix, READABLE_CONTRAST } from './colour';
import { cssName, THEMES, type ThemeKey } from './themes';

export interface FittedBrand {
  accent: string;
  onAccent: string;
  /** True when the colour had to be moved to keep its text readable. */
  adjusted: boolean;
}

/**
 * Fits an organiser's own colour into a theme. The colour replaces Accent and
 * nothing else. Text on it is white or the theme's dark ink, whichever reads
 * better; if neither is readable, the colour is moved a little at a time until
 * one is. Returns null when the value is not a six-digit hex colour.
 */
export function fitBrandColour(brand: string, theme: ThemeKey): FittedBrand | null {
  if (!isHexColour(brand)) return null;
  const { colours, dark } = THEMES[theme];
  const darkInk = dark ? colours.page : colours.ink;
  const useWhite = contrast(brand, '#FFFFFF') >= contrast(brand, darkInk);
  const onAccent = useWhite ? '#FFFFFF' : darkInk;
  const away = useWhite ? '#000000' : '#FFFFFF';

  let accent = brand.toUpperCase();
  let adjusted = false;
  for (let step = 0; step < 14 && contrast(accent, onAccent) < READABLE_CONTRAST; step++) {
    accent = mix(accent, away, 0.08);
    adjusted = true;
  }
  return { accent, onAccent, adjusted };
}

/** Inline custom properties that put a fitted brand colour over the theme's Accent. */
export function brandStyle(fitted: FittedBrand): Record<string, string> {
  return {
    [`--${cssName('accent')}`]: fitted.accent,
    [`--${cssName('onAccent')}`]: fitted.onAccent,
  };
}

/** Colours offered as examples wherever a brand colour is chosen. */
export const BRAND_SAMPLES = ['#0F6E6E', '#B3261E', '#D9730D'] as const;
