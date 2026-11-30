import { fitBrandColour, type FittedBrand } from './brand';
import { DEFAULT_THEME, THEMES, type StyleKey, type ThemeKey } from './themes';

export interface Look {
  style: StyleKey;
  theme: ThemeKey;
  /** The organiser's own colour, fitted so its text stays readable. */
  brand: FittedBrand | null;
}

/**
 * The look to give a conference's screens, from what the API returned for it.
 * Anything missing or unknown falls back to the default theme, so a bad value
 * can never leave a screen unstyled.
 */
export function conferenceLook(
  appearance: { theme?: string; brandColour?: string | null } | null | undefined,
): Look {
  const theme =
    appearance?.theme && appearance.theme in THEMES
      ? (appearance.theme as ThemeKey)
      : DEFAULT_THEME;
  return {
    style: THEMES[theme].style,
    theme,
    brand: appearance?.brandColour ? fitBrandColour(appearance.brandColour, theme) : null,
  };
}
