/**
 * The design tokens: every colour, size and corner the product may use.
 *
 * Screens use the names (as CSS custom properties such as `var(--ink)`), never
 * the values. The values were agreed on the design canvas; see
 * docs/redesign/DESIGN_SYSTEM.md before changing one.
 */

import { mix } from './colour';

export const STYLE_KEYS = ['blocks', 'ink', 'soft'] as const;
export type StyleKey = (typeof STYLE_KEYS)[number];

export const THEME_KEYS = [
  'classic',
  'lighter',
  'pastel',
  'dark',
  'paper',
  'slate',
  'forest',
  'sage',
  'sagenight',
] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

/** One value per colour role. The comments say what each role is used for. */
export interface ThemeColours {
  /** The background behind everything. */
  page: string;
  /** Cards, panels, modals and fields. */
  surface: string;
  /** Main text. */
  ink: string;
  /** Supporting text. */
  ink2: string;
  /** Hints and small labels. */
  ink3: string;
  /** Dividers and field borders. */
  line: string;
  /** Overview header and selected menu item. The one colour an organiser can replace. */
  accent: string;
  onAccent: string;
  /** Main buttons, links and selected chips. */
  action: string;
  onAction: string;
  /** Links and quiet buttons, on a surface. */
  actionText: string;
  /** Table headers, panel headers and selected rows. */
  actionTint: string;
  /** The one thing to look at: counts and the current queue. */
  attention: string;
  onAttention: string;
  /** Notes that ask for a decision. */
  attentionSoft: string;
  /** Submitted, paid, accepted. */
  goodText: string;
  goodTint: string;
  /** Overdue, declined, needs action. */
  lateText: string;
  lateTint: string;
  /** Buttons that remove or refuse. */
  danger: string;
  onDanger: string;
  /** Error messages. */
  dangerText: string;
  dangerTint: string;
  /** The small square beside each menu item. Decoration only, never text. */
  sectionSubmissions: string;
  sectionReviews: string;
  sectionDecisions: string;
  sectionRegistration: string;
}

export interface Theme {
  name: string;
  style: StyleKey;
  /** Whether the theme is dark, for the browser's own controls and scrollbars. */
  dark: boolean;
  colours: ThemeColours;
}

export const THEMES: Record<ThemeKey, Theme> = {
  classic: {
    name: 'Classic',
    style: 'blocks',
    dark: false,
    colours: {
      page: '#F0EFF6',
      surface: '#FFFFFF',
      ink: '#1B1840',
      ink2: '#3A3760',
      ink3: '#55527A',
      line: '#C9C7DB',
      accent: '#2A2470',
      onAccent: '#FFFFFF',
      action: '#5A3BD1',
      onAction: '#FFFFFF',
      actionText: '#43299F',
      actionTint: '#E5DEFF',
      attention: '#FFC83D',
      onAttention: '#1B1840',
      attentionSoft: '#FFF3D1',
      goodText: '#12603F',
      goodTint: '#D5F2E1',
      lateText: '#8A3B08',
      lateTint: '#FFE3CF',
      danger: '#B3261E',
      onDanger: '#FFFFFF',
      dangerText: '#A3271C',
      dangerTint: '#FBE4E1',
      sectionSubmissions: '#2F7BEA',
      sectionReviews: '#6C4EE0',
      sectionDecisions: '#E0711F',
      sectionRegistration: '#1F9A66',
    },
  },
  lighter: {
    name: 'Lighter',
    style: 'blocks',
    dark: false,
    colours: {
      page: '#F7F6FB',
      surface: '#FFFFFF',
      ink: '#2A2758',
      ink2: '#4A4775',
      ink3: '#64618C',
      line: '#D8D6E6',
      accent: '#4A42B8',
      onAccent: '#FFFFFF',
      action: '#775CE6',
      onAction: '#FFFFFF',
      actionText: '#5B41C2',
      actionTint: '#F0EBFF',
      attention: '#FFD86E',
      onAttention: '#2A2758',
      attentionSoft: '#FFF8E3',
      goodText: '#1A7A51',
      goodTint: '#E6F7EE',
      lateText: '#A6500F',
      lateTint: '#FFEEE0',
      danger: '#C23B2E',
      onDanger: '#FFFFFF',
      dangerText: '#B03A2E',
      dangerTint: '#FDECEA',
      sectionSubmissions: '#5C9AF2',
      sectionReviews: '#8B73EE',
      sectionDecisions: '#F08F45',
      sectionRegistration: '#35B37E',
    },
  },
  pastel: {
    name: 'Pastel',
    style: 'blocks',
    dark: false,
    colours: {
      page: '#FBF6EF',
      surface: '#FFFFFF',
      ink: '#2B2940',
      ink2: '#47445F',
      ink3: '#5F5C78',
      line: '#CFCBDC',
      accent: '#D9D0FF',
      onAccent: '#2B2940',
      action: '#C9BEFF',
      onAction: '#2B2940',
      actionText: '#5946B0',
      actionTint: '#ECE6FF',
      attention: '#FFE08A',
      onAttention: '#2B2940',
      attentionSoft: '#FFF5DB',
      goodText: '#2B6E52',
      goodTint: '#DDF3E7',
      lateText: '#8F4A1E',
      lateTint: '#FFE8D9',
      danger: '#F2B8B1',
      onDanger: '#2B2940',
      dangerText: '#8F2F26',
      dangerTint: '#FBE3DF',
      sectionSubmissions: '#8DB8F5',
      sectionReviews: '#A596EE',
      sectionDecisions: '#F0A06A',
      sectionRegistration: '#6CCBA0',
    },
  },
  dark: {
    name: 'Dark',
    style: 'blocks',
    dark: true,
    colours: {
      page: '#12111C',
      surface: '#1D1C2B',
      ink: '#F2F1FA',
      ink2: '#CFCDE3',
      ink3: '#A9A6C4',
      line: '#45435E',
      accent: '#4A42B8',
      onAccent: '#FFFFFF',
      action: '#6548DB',
      onAction: '#FFFFFF',
      actionText: '#BDB0FF',
      actionTint: '#2B2654',
      attention: '#FFC83D',
      onAttention: '#1B1840',
      attentionSoft: '#3B3216',
      goodText: '#86DDB3',
      goodTint: '#16392B',
      lateText: '#FFB98A',
      lateTint: '#41271A',
      danger: '#C23B2E',
      onDanger: '#FFFFFF',
      dangerText: '#FFA79E',
      dangerTint: '#43201D',
      sectionSubmissions: '#5C9AF2',
      sectionReviews: '#8B73EE',
      sectionDecisions: '#F08F45',
      sectionRegistration: '#35B37E',
    },
  },
  paper: {
    name: 'Paper',
    style: 'ink',
    dark: false,
    colours: {
      page: '#F2F3F1',
      surface: '#FFFFFF',
      ink: '#1C2026',
      ink2: '#454B54',
      ink3: '#5A616B',
      line: '#D5D8D2',
      accent: '#C23B22',
      onAccent: '#FFFFFF',
      action: '#1C2026',
      onAction: '#FFFFFF',
      actionText: '#1C2026',
      actionTint: '#FAFAF8',
      attention: '#C23B22',
      onAttention: '#FFFFFF',
      attentionSoft: '#FBE3DC',
      goodText: '#1C2026',
      goodTint: '#FAFAF8',
      lateText: '#1C2026',
      lateTint: '#FBE3DC',
      danger: '#9E2A16',
      onDanger: '#FFFFFF',
      dangerText: '#9E2A16',
      dangerTint: '#FBE3DC',
      sectionSubmissions: '#7C858F',
      sectionReviews: '#7C858F',
      sectionDecisions: '#7C858F',
      sectionRegistration: '#7C858F',
    },
  },
  slate: {
    name: 'Slate',
    style: 'ink',
    dark: true,
    colours: {
      page: '#14171B',
      surface: '#1D2126',
      ink: '#ECEEF0',
      ink2: '#C3C8CE',
      ink3: '#9BA2AB',
      line: '#3A4048',
      accent: '#C23B22',
      onAccent: '#FFFFFF',
      action: '#ECEEF0',
      onAction: '#14171B',
      actionText: '#ECEEF0',
      actionTint: '#22272D',
      attention: '#C23B22',
      onAttention: '#FFFFFF',
      attentionSoft: '#382521',
      goodText: '#ECEEF0',
      goodTint: '#22272D',
      lateText: '#ECEEF0',
      lateTint: '#382521',
      danger: '#E5604A',
      onDanger: '#14171B',
      dangerText: '#FF9F8E',
      dangerTint: '#382521',
      sectionSubmissions: '#7C858F',
      sectionReviews: '#7C858F',
      sectionDecisions: '#7C858F',
      sectionRegistration: '#7C858F',
    },
  },
  forest: {
    name: 'Forest',
    style: 'ink',
    dark: false,
    colours: {
      page: '#F3F6F5',
      surface: '#FFFFFF',
      ink: '#18211F',
      ink2: '#3D4946',
      ink3: '#5C6764',
      line: '#D9DFDD',
      accent: '#0B3934',
      onAccent: '#FFFFFF',
      action: '#155D51',
      onAction: '#FFFFFF',
      actionText: '#155D51',
      actionTint: '#E6EFEC',
      attention: '#9A603D',
      onAttention: '#FFFFFF',
      attentionSoft: '#F6ECE4',
      goodText: '#155D51',
      goodTint: '#DDEEE9',
      lateText: '#7A4526',
      lateTint: '#F6E6DA',
      danger: '#A3312A',
      onDanger: '#FFFFFF',
      dangerText: '#962B24',
      dangerTint: '#F9E3E0',
      sectionSubmissions: '#316B84',
      sectionReviews: '#155D51',
      sectionDecisions: '#9A603D',
      sectionRegistration: '#5C6764',
    },
  },
  sage: {
    name: 'Sage',
    style: 'soft',
    dark: false,
    colours: {
      page: '#EEF0F3',
      surface: '#FBFCFD',
      ink: '#14181F',
      ink2: '#343B47',
      ink3: '#5B6370',
      line: '#DCE0E5',
      accent: '#17795A',
      onAccent: '#FFFFFF',
      action: '#17795A',
      onAction: '#FFFFFF',
      actionText: '#11664B',
      actionTint: '#E2EEEA',
      attention: '#E3A019',
      onAttention: '#14181F',
      attentionSoft: '#FBF1DA',
      goodText: '#136B42',
      goodTint: '#DDF0E5',
      lateText: '#8F5A06',
      lateTint: '#F9EBD0',
      danger: '#BD3226',
      onDanger: '#FFFFFF',
      dangerText: '#A82A1F',
      dangerTint: '#FADFDC',
      sectionSubmissions: '#3A6DD6',
      sectionReviews: '#2B9560',
      sectionDecisions: '#E8692C',
      sectionRegistration: '#18979C',
    },
  },
  sagenight: {
    name: 'Sage night',
    style: 'soft',
    dark: true,
    colours: {
      page: '#0F1114',
      surface: '#171A1F',
      ink: '#EEF0F3',
      ink2: '#C9CDD4',
      ink3: '#9AA1AD',
      line: '#2B3038',
      accent: '#45C48D',
      onAccent: '#06170F',
      action: '#45C48D',
      onAction: '#06170F',
      actionText: '#6FD6A7',
      actionTint: '#1B3329',
      attention: '#F2B84B',
      onAttention: '#14181F',
      attentionSoft: '#3A2F16',
      goodText: '#5FD39A',
      goodTint: '#173326',
      lateText: '#F2B84B',
      lateTint: '#3A2F16',
      danger: '#FF7B6E',
      onDanger: '#1A0B09',
      dangerText: '#FF9A8F',
      dangerTint: '#3F1F1C',
      sectionSubmissions: '#7AA2F2',
      sectionReviews: '#55C98D',
      sectionDecisions: '#FF8A4C',
      sectionRegistration: '#4CC6C9',
    },
  },
};

/** The theme a conference starts on, and the first theme of each style (decision D9). */
export const DEFAULT_THEME: ThemeKey = 'classic';
export const FIRST_THEME_OF_STYLE: Record<StyleKey, ThemeKey> = {
  blocks: 'classic',
  ink: 'paper',
  soft: 'sage',
};

/** What differs between the two visual styles apart from colour. */
export interface StyleShape {
  name: string;
  fontBody: string;
  fontHeading: string;
  radiusCard: string;
  radiusControl: string;
  radiusField: string;
  radiusChip: string;
  /** Ink and line draws a line round cards; Colour blocks does not. */
  cardBorderWidth: string;
  weightStrong: string;
  weightMedium: string;
  /** Soft lifts its cards off the page with a shadow; the other two do not. */
  cardShadow: string;
}

export const STYLES: Record<StyleKey, StyleShape> = {
  blocks: {
    name: 'Colour blocks',
    fontBody: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
    fontHeading: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
    radiusCard: '22px',
    radiusControl: '999px',
    radiusField: '12px',
    radiusChip: '999px',
    cardBorderWidth: '0px',
    weightStrong: '800',
    weightMedium: '600',
    cardShadow: 'none',
  },
  ink: {
    name: 'Ink and line',
    fontBody: "'Inter Variable', Inter, system-ui, sans-serif",
    fontHeading:
      "'Space Grotesk Variable', 'Space Grotesk', 'Inter Variable', Inter, system-ui, sans-serif",
    radiusCard: '6px',
    radiusControl: '6px',
    radiusField: '4px',
    radiusChip: '3px',
    cardBorderWidth: '1px',
    weightStrong: '700',
    weightMedium: '500',
    cardShadow: 'none',
  },
  soft: {
    name: 'Soft',
    fontBody: "'Urbanist Variable', Urbanist, system-ui, sans-serif",
    fontHeading: "'Urbanist Variable', Urbanist, system-ui, sans-serif",
    radiusCard: '20px',
    radiusControl: '12px',
    radiusField: '12px',
    radiusChip: '999px',
    cardBorderWidth: '0px',
    weightStrong: '700',
    weightMedium: '600',
    // A hairline, a close shadow and a long soft one, all mixed from the theme's ink.
    cardShadow:
      'inset 0 0 0 1px color-mix(in srgb, var(--ink) 8%, transparent), 0 1px 2px color-mix(in srgb, var(--ink) 4%, transparent), 0 12px 30px -20px color-mix(in srgb, var(--ink) 28%, transparent)',
  },
};

/**
 * How things move, in every style: one easing curve and three lengths. Motion
 * is only ever applied inside `prefers-reduced-motion: no-preference`.
 */
export const MOTION = {
  ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** Hover, press and focus. */
  durQuick: '160ms',
  /** Something arriving on the page. */
  durEnter: '450ms',
  /** A bar or column growing to its value. */
  durGrow: '800ms',
} as const;

/** The veil over the page behind a sheet. Dark in every theme, light or dark. */
export const SCRIM = 'rgb(0 0 0 / 0.4)';

/** The one scale for every gap and padding, in pixels. */
export const SPACE = [4, 8, 12, 16, 20, 24, 32, 48] as const;

/** Text sizes in pixels. Nothing is smaller than 12. */
export const TEXT_SIZES = { xs: 12, sm: 13, md: 14, lg: 15, xl: 18, '2xl': 22, '3xl': 30 } as const;

/** Anything that can be pressed is at least this tall, in pixels. */
export const MIN_TARGET = 44;

/**
 * Every pair of roles where text of the first sits on the second. Each must be
 * readable in every theme; the test in themes.test.ts checks them.
 */
export const TEXT_ON_BACKGROUND: ReadonlyArray<readonly [keyof ThemeColours, keyof ThemeColours]> =
  [
    ['ink', 'page'],
    ['ink', 'surface'],
    ['ink2', 'page'],
    ['ink2', 'surface'],
    ['ink3', 'page'],
    ['ink3', 'surface'],
    ['onAccent', 'accent'],
    ['onAction', 'action'],
    ['actionText', 'surface'],
    ['actionText', 'actionTint'],
    ['ink', 'actionTint'],
    ['onAttention', 'attention'],
    ['ink', 'attentionSoft'],
    ['ink2', 'attentionSoft'],
    ['goodText', 'goodTint'],
    ['lateText', 'lateTint'],
    ['onDanger', 'danger'],
    ['dangerText', 'dangerTint'],
    ['dangerText', 'surface'],
  ];

/** `sectionReviews` becomes `section-reviews`, `ink2` becomes `ink-2`. */
export function cssName(role: string): string {
  return role.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase();
}

function block(selector: string, declarations: Record<string, string>): string {
  const lines = Object.entries(declarations).map(([name, value]) => `  --${name}: ${value};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

/**
 * The stylesheet that defines every token as a CSS custom property. The scales
 * sit on `:root`, each style on `[data-style]` and each theme on `[data-theme]`.
 */
export function tokenCss(): string {
  const scales: Record<string, string> = { 'min-target': `${MIN_TARGET}px` };
  SPACE.forEach((px, index) => {
    scales[`space-${index + 1}`] = `${px}px`;
  });
  for (const [name, px] of Object.entries(TEXT_SIZES)) scales[`text-${name}`] = `${px / 16}rem`;
  for (const [name, value] of Object.entries(MOTION)) scales[cssName(name)] = value;
  scales.scrim = SCRIM;
  Object.assign(scales, {
    'plot-blue': 'light-dark(#50627A, #ACBFD9)',
    'plot-teal': 'light-dark(#138A90, #4DD3CC)',
    'plot-orange': 'light-dark(#E65C28, #FF9264)',
    'plot-gold': 'light-dark(#B97E0C, #E6B854)',
    'plot-green': 'light-dark(#177554, #45C988)',
    'plot-bar': 'light-dark(#B9C5D5, #525F72)',
    'plot-focus': 'light-dark(#25364E, #E0ECFF)',
  });
  scales['paper-scrim'] = 'rgb(0 0 0 / 0.34)';
  scales.workspace = STYLES.soft.fontBody;
  Object.assign(scales, {
    'landing-page': '#FAFBF6',
    'landing-ink': '#142B24',
    'landing-body': '#455951',
    'landing-action': '#166849',
    'landing-hover': '#105238',
    'landing-line': '#D6E0D9',
    'landing-shadow': '0 22px 75px -22px #16493333, 0 1px 3px #13322115',
    'landing-button-shadow': '0 3px 6px #0E382411, inset 0 1px #FFFFFF24',
    'landing-area': '#59BE8D',
  });
  const pastels = { peach: '#FADDCD', powder: '#D9E1EE', mint: '#D8EFDD', sand: '#EEE7CA' };

  const styles = STYLE_KEYS.map((key) => {
    const declarations = Object.fromEntries(
      Object.entries(STYLES[key])
        .filter(([role]) => role !== 'name')
        .map(([role, value]) => [cssName(role), value]),
    );
    return block(`[data-style='${key}']`, declarations);
  });

  const themes = THEME_KEYS.map((key) => {
    const theme = THEMES[key];
    const declarations: Record<string, string> = {
      'color-scheme': theme.dark ? 'dark' : 'light',
    };
    for (const [role, value] of Object.entries(theme.colours)) declarations[cssName(role)] = value;
    // Resolve the tint at the theme boundary so nested previews inherit their own palette.
    for (const [name, colour] of Object.entries(pastels)) {
      declarations[name] = theme.dark ? mix(theme.colours.surface, colour, 0.16) : colour;
    }
    return block(`[data-theme='${key}']`, declarations).replace('--color-scheme:', 'color-scheme:');
  });

  const workspace = block(
    "[data-workspace][data-theme='classic'],[data-workspace][data-theme='sage']",
    {
      'radius-control': STYLES.soft.radiusControl,
      'radius-card': STYLES.soft.radiusCard,
      'card-shadow': STYLES.soft.cardShadow,
      page: '#ECEDF1',
      surface: '#FAFBFD',
      ink: '#11161A',
      'ink-2': '#414A55',
      'ink-3': '#545E68',
      line: '#D7DBDF',
      action: '#1C7851',
      'on-action': '#FFFFFF',
      'action-text': '#13613F',
      'action-tint': '#D5E6DE',
      accent: '#1C7851',
      'on-accent': '#FFFFFF',
    },
  );
  return [block(':root', scales), ...styles, ...themes, workspace].join('\n\n');
}
