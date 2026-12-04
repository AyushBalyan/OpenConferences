import { z } from 'zod';

/**
 * How a conference looks in the new app (decision D9): one of two visual
 * styles, one of that style's themes, and optionally the organiser's own
 * brand colour. The colours themselves live in the web app's design tokens;
 * this file only names the choices so the server can store and check them.
 */
export const APPEARANCE_THEMES = {
  classic: { style: 'blocks', name: 'Classic' },
  lighter: { style: 'blocks', name: 'Lighter' },
  pastel: { style: 'blocks', name: 'Pastel' },
  dark: { style: 'blocks', name: 'Dark' },
  paper: { style: 'ink', name: 'Paper' },
  slate: { style: 'ink', name: 'Slate' },
  forest: { style: 'ink', name: 'Forest' },
  sage: { style: 'soft', name: 'Sage' },
  sagenight: { style: 'soft', name: 'Sage night' },
} as const;

export type AppearanceTheme = keyof typeof APPEARANCE_THEMES;
export type AppearanceStyle = (typeof APPEARANCE_THEMES)[AppearanceTheme]['style'];

export const APPEARANCE_THEME_KEYS = Object.keys(APPEARANCE_THEMES) as [
  AppearanceTheme,
  ...AppearanceTheme[],
];

/** The theme a conference has until its organiser chooses another. */
export const DEFAULT_APPEARANCE_THEME: AppearanceTheme = 'classic';

export const appearanceThemeSchema = z.enum(APPEARANCE_THEME_KEYS);

/** A brand colour is six hex digits, such as #0F6E6E. */
export const brandColourSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #0F6E6E');

export const appearanceSchema = z.object({
  style: z.enum(['blocks', 'ink', 'soft']),
  theme: appearanceThemeSchema,
  /** Replaces the accent colour only. Null means the theme's own accent. */
  brandColour: brandColourSchema.nullable(),
});

export type Appearance = z.infer<typeof appearanceSchema>;

/** The look of a conference from its two stored settings. */
export function appearanceOf(theme: AppearanceTheme, brandColour: string | null): Appearance {
  return {
    style: APPEARANCE_THEMES[theme].style,
    theme,
    brandColour: brandColour ? brandColour.toUpperCase() : null,
  };
}
