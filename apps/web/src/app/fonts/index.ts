import localFont from 'next/font/local';
import './fallback.css';

// The web fonts, served from files kept in this folder so that a build never
// has to download them (see README.md beside this file).
//
// Each family is split into the same subset files Google Fonts serves. Every
// subset is its own `localFont` call because a call takes one `unicode-range`;
// giving them all the same `font-family` joins them back into one family. The
// browser then fetches a subset only when a page shows a character from it.
//
// The Latin subset of each family is the one the layout uses: it is preloaded
// and carries the CSS variable. The others are only declared here; nothing
// needs to import them.
//
// Order matters. A few characters (combining accents) are in more than one
// subset, and the browser takes them from the subset declared last. Latin comes
// last in each family, as it does in Google's own stylesheet, so those
// characters come from the file that is already loaded.
//
// Each family falls back to a system font resized to match it. Those
// "… Fallback" faces are written out in fallback.css, with the sizes the pages
// have always used, rather than left for `next/font/local` to work out.
//
// `next/font` reads these calls at compile time, so every value has to be
// written out in full: no shared constants and no loops.
//
// This relies on the webpack build, which both `next build` and `next dev` use
// here. Turbopack (tried with Next 15.5) ignores the `font-family` declaration
// and names each call after its constant, so the subsets would no longer join
// into one family and non-Latin text would drop to the fallback font. Check
// that before switching bundler.

// Inter
export const interCyrillicExt = localFont({
  src: [{ path: './inter/inter-cyrillic-ext-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    {
      prop: 'unicode-range',
      value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const interCyrillic = localFont({
  src: [{ path: './inter/inter-cyrillic-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const interGreekExt = localFont({
  src: [{ path: './inter/inter-greek-ext-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    { prop: 'unicode-range', value: 'U+1F00-1FFF' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const interGreek = localFont({
  src: [{ path: './inter/inter-greek-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    {
      prop: 'unicode-range',
      value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const interVietnamese = localFont({
  src: [{ path: './inter/inter-vietnamese-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const interLatinExt = localFont({
  src: [{ path: './inter/inter-latin-ext-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const inter = localFont({
  src: [{ path: './inter/inter-latin-variable.woff2', weight: '100 900', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'Inter' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-inter',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'Inter Fallback'"],
});

// Literata
export const literataCyrillicExt = localFont({
  src: [
    { path: './literata/literata-cyrillic-ext-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-cyrillic-ext-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    {
      prop: 'unicode-range',
      value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literataCyrillic = localFont({
  src: [
    { path: './literata/literata-cyrillic-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-cyrillic-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literataGreekExt = localFont({
  src: [
    { path: './literata/literata-greek-ext-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-greek-ext-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    { prop: 'unicode-range', value: 'U+1F00-1FFF' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literataGreek = localFont({
  src: [
    { path: './literata/literata-greek-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-greek-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    {
      prop: 'unicode-range',
      value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literataVietnamese = localFont({
  src: [
    { path: './literata/literata-vietnamese-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-vietnamese-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literataLatinExt = localFont({
  src: [
    { path: './literata/literata-latin-ext-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-latin-ext-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const literata = localFont({
  src: [
    { path: './literata/literata-latin-variable.woff2', weight: '600', style: 'normal' },
    { path: './literata/literata-latin-variable.woff2', weight: '700', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Literata' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-literata',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'Literata Fallback'"],
});

// Manrope
export const manropeCyrillicExt = localFont({
  src: [
    { path: './manrope/manrope-cyrillic-ext-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-cyrillic-ext-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-cyrillic-ext-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    {
      prop: 'unicode-range',
      value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const manropeCyrillic = localFont({
  src: [
    { path: './manrope/manrope-cyrillic-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-cyrillic-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-cyrillic-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const manropeGreek = localFont({
  src: [
    { path: './manrope/manrope-greek-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-greek-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-greek-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    {
      prop: 'unicode-range',
      value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const manropeVietnamese = localFont({
  src: [
    { path: './manrope/manrope-vietnamese-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-vietnamese-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-vietnamese-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const manropeLatinExt = localFont({
  src: [
    { path: './manrope/manrope-latin-ext-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-latin-ext-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-latin-ext-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const manrope = localFont({
  src: [
    { path: './manrope/manrope-latin-variable.woff2', weight: '400', style: 'normal' },
    { path: './manrope/manrope-latin-variable.woff2', weight: '500', style: 'normal' },
    { path: './manrope/manrope-latin-variable.woff2', weight: '600', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Manrope' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-manrope',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'Manrope Fallback'"],
});

// IBM Plex Sans
export const ibmPlexSansCyrillicExt = localFont({
  src: [
    {
      path: './ibm-plex-sans/ibm-plex-sans-cyrillic-ext-500.woff2',
      weight: '500',
      style: 'normal',
    },
  ],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    {
      prop: 'unicode-range',
      value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const ibmPlexSansCyrillic = localFont({
  src: [
    { path: './ibm-plex-sans/ibm-plex-sans-cyrillic-500.woff2', weight: '500', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const ibmPlexSansGreek = localFont({
  src: [{ path: './ibm-plex-sans/ibm-plex-sans-greek-500.woff2', weight: '500', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    {
      prop: 'unicode-range',
      value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const ibmPlexSansVietnamese = localFont({
  src: [
    { path: './ibm-plex-sans/ibm-plex-sans-vietnamese-500.woff2', weight: '500', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const ibmPlexSansLatinExt = localFont({
  src: [
    { path: './ibm-plex-sans/ibm-plex-sans-latin-ext-500.woff2', weight: '500', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const ibmPlexSans = localFont({
  src: [{ path: './ibm-plex-sans/ibm-plex-sans-latin-500.woff2', weight: '500', style: 'normal' }],
  declarations: [
    { prop: 'font-family', value: 'IBM Plex Sans' },
    { prop: 'font-stretch', value: '100%' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'IBM Plex Sans Fallback'"],
});

// Atkinson Hyperlegible
export const atkinsonHyperlegibleLatinExt = localFont({
  src: [
    {
      path: './atkinson-hyperlegible/atkinson-hyperlegible-latin-ext-400.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './atkinson-hyperlegible/atkinson-hyperlegible-latin-ext-700.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  declarations: [
    { prop: 'font-family', value: 'Atkinson Hyperlegible' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const atkinsonHyperlegible = localFont({
  src: [
    {
      path: './atkinson-hyperlegible/atkinson-hyperlegible-latin-400.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './atkinson-hyperlegible/atkinson-hyperlegible-latin-700.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  declarations: [
    { prop: 'font-family', value: 'Atkinson Hyperlegible' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-atkinson',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'Atkinson Hyperlegible Fallback'"],
});

// Barlow Condensed
export const barlowCondensedVietnamese = localFont({
  src: [
    {
      path: './barlow-condensed/barlow-condensed-vietnamese-500.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-vietnamese-600.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-vietnamese-700.woff2',
      weight: '700',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-vietnamese-800.woff2',
      weight: '800',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-vietnamese-900.woff2',
      weight: '900',
      style: 'normal',
    },
  ],
  declarations: [
    { prop: 'font-family', value: 'Barlow Condensed' },
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const barlowCondensedLatinExt = localFont({
  src: [
    {
      path: './barlow-condensed/barlow-condensed-latin-ext-500.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-latin-ext-600.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-latin-ext-700.woff2',
      weight: '700',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-latin-ext-800.woff2',
      weight: '800',
      style: 'normal',
    },
    {
      path: './barlow-condensed/barlow-condensed-latin-ext-900.woff2',
      weight: '900',
      style: 'normal',
    },
  ],
  declarations: [
    { prop: 'font-family', value: 'Barlow Condensed' },
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

export const barlowCondensed = localFont({
  src: [
    { path: './barlow-condensed/barlow-condensed-latin-500.woff2', weight: '500', style: 'normal' },
    { path: './barlow-condensed/barlow-condensed-latin-600.woff2', weight: '600', style: 'normal' },
    { path: './barlow-condensed/barlow-condensed-latin-700.woff2', weight: '700', style: 'normal' },
    { path: './barlow-condensed/barlow-condensed-latin-800.woff2', weight: '800', style: 'normal' },
    { path: './barlow-condensed/barlow-condensed-latin-900.woff2', weight: '900', style: 'normal' },
  ],
  declarations: [
    { prop: 'font-family', value: 'Barlow Condensed' },
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-barlow-condensed',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ["'Barlow Condensed Fallback'"],
});
