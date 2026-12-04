import type { ReactNode } from 'react';
import styles from './ui.module.css';

/**
 * The sixteen illustrations. Each is a few simple shapes whose colours come
 * from the design tokens: filled in Colour blocks, outlined in Ink and line.
 * The classes are in ui.module.css.
 */
const s = styles;

const DRAWINGS = {
  overview: {
    label: 'A sun over three rising bars',
    shapes: (
      <>
        <circle cx="88" cy="26" r="16" className={s.ilSun} />
        <rect x="14" y="54" width="22" height="34" rx="5" className={s.ilCool} />
        <rect x="42" y="38" width="22" height="50" rx="5" className={s.ilPrimary} />
        <rect x="70" y="62" width="22" height="26" rx="5" className={s.ilGood} />
      </>
    ),
  },
  noPapers: {
    label: 'A sheet of paper with a plus',
    shapes: (
      <>
        <rect x="26" y="10" width="52" height="76" rx="8" className={s.ilTint} />
        <path d="M38 30h28M38 44h28M38 58h16" strokeWidth="4" className={s.ilRule} />
        <circle cx="84" cy="68" r="16" className={s.ilCool} />
        <path d="M84 60v16M76 68h16" strokeWidth="3.5" className={s.ilOn} />
      </>
    ),
  },
  noReviewers: {
    label: 'A person with a plus',
    shapes: (
      <>
        <circle cx="46" cy="30" r="15" className={s.ilPrimary} />
        <path d="M16 88c0-20 13-32 30-32s30 12 30 32z" className={s.ilPrimary} />
        <circle cx="88" cy="52" r="16" className={s.ilSun} />
        <path d="M88 44v16M80 52h16" strokeWidth="3.5" className={s.ilOnSun} />
      </>
    ),
  },
  noReviews: {
    label: 'A clipboard with a tick',
    shapes: (
      <>
        <rect x="30" y="16" width="60" height="72" rx="8" className={s.ilTint} />
        <rect x="46" y="8" width="28" height="16" rx="6" className={s.ilPrimary} />
        <path d="m44 56 11 11 21-24" strokeWidth="6" className={s.ilMark} />
      </>
    ),
  },
  noDecisions: {
    label: 'Two cards, one ticked and one crossed',
    shapes: (
      <>
        <rect x="12" y="22" width="44" height="56" rx="8" className={s.ilGood} />
        <path d="m24 52 8 8 14-16" strokeWidth="5" className={s.ilOn} />
        <rect x="64" y="22" width="44" height="56" rx="8" className={s.ilWarm} />
        <path d="m76 40 20 20M96 40 76 60" strokeWidth="5" className={s.ilOn} />
      </>
    ),
  },
  noRegistrations: {
    label: 'A ticket',
    shapes: (
      <>
        <path
          d="M14 30a8 8 0 0 1 8-8h76a8 8 0 0 1 8 8v8a10 10 0 0 0 0 20v8a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8v-8a10 10 0 0 0 0-20z"
          className={s.ilGood}
        />
        <path d="M78 30v36" strokeWidth="3" strokeDasharray="2 8" className={s.ilOn} />
        <path d="M30 42h30M30 54h20" strokeWidth="4" className={s.ilOn} />
      </>
    ),
  },
  noMessages: {
    label: 'An envelope',
    shapes: (
      <>
        <rect x="16" y="22" width="88" height="58" rx="10" className={s.ilTint} />
        <path d="m22 30 38 28 38-28" strokeWidth="5" className={s.ilMark} />
      </>
    ),
  },
  noResults: {
    label: 'A magnifying glass',
    shapes: (
      <>
        <circle cx="52" cy="42" r="26" className={s.ilTint} />
        <circle cx="52" cy="42" r="26" strokeWidth="6" className={s.ilMark} />
        <path d="m72 62 22 22" strokeWidth="9" className={s.ilMark} />
        <circle cx="44" cy="34" r="6" className={s.ilSun} />
      </>
    ),
  },
  allDone: {
    label: 'A large tick with two sparks',
    shapes: (
      <>
        <circle cx="56" cy="50" r="34" className={s.ilGood} />
        <path d="m40 50 12 12 22-26" strokeWidth="7" className={s.ilOn} />
        <circle cx="100" cy="20" r="7" className={s.ilSun} />
        <circle cx="106" cy="68" r="5" className={s.ilWarm} />
      </>
    ),
  },
  startConference: {
    label: 'A calendar',
    shapes: (
      <>
        <rect x="20" y="18" width="80" height="68" rx="10" className={s.ilTint} />
        <path d="M20 28a10 10 0 0 1 10-10h60a10 10 0 0 1 10 10v10H20z" className={s.ilPrimary} />
        <path d="M40 10v14M80 10v14" strokeWidth="5" className={s.ilMark} />
        <rect x="34" y="50" width="16" height="14" rx="4" className={s.ilSun} />
        <path d="M60 57h14" strokeWidth="8" className={s.ilRule} />
      </>
    ),
  },
  invited: {
    label: 'An envelope with a person',
    shapes: (
      <>
        <rect x="10" y="30" width="74" height="52" rx="10" className={s.ilTint} />
        <path d="m16 38 31 22 31-22" strokeWidth="5" className={s.ilMark} />
        <circle cx="92" cy="26" r="11" className={s.ilSun} />
        <path d="M72 62c0-12 9-20 20-20s20 8 20 20z" className={s.ilSun} />
      </>
    ),
  },
  paperSubmitted: {
    label: 'A paper plane',
    shapes: (
      <>
        <path d="M12 46 106 12 78 86 56 56z" className={s.ilCool} />
        <path d="M56 56 106 12" strokeWidth="4" className={s.ilOn} />
        <path d="M20 76h18M14 88h10" strokeWidth="4" className={s.ilRule} />
      </>
    ),
  },
  reviewSubmitted: {
    label: 'A page with a tick badge',
    shapes: (
      <>
        <rect x="22" y="10" width="56" height="76" rx="8" className={s.ilPrimary} />
        <path d="M34 30h32M34 44h32M34 58h18" strokeWidth="4" className={s.ilOn} />
        <circle cx="84" cy="66" r="17" className={s.ilGood} />
        <path d="m76 66 6 6 11-13" strokeWidth="4.5" className={s.ilOn} />
      </>
    ),
  },
  paymentReceived: {
    label: 'A payment card with a tick',
    shapes: (
      <>
        <rect x="10" y="22" width="84" height="54" rx="10" className={s.ilGood} />
        <path d="M12 40h80" strokeWidth="8" strokeLinecap="butt" className={s.ilOn} />
        <path d="M22 60h24" strokeWidth="4" className={s.ilOn} />
        <circle cx="94" cy="70" r="16" className={s.ilSun} />
        <path d="m86 70 6 6 10-12" strokeWidth="4.5" className={s.ilOnSun} />
      </>
    ),
  },
  decisionsSent: {
    label: 'Two envelopes on their way',
    shapes: (
      <>
        <rect x="34" y="14" width="66" height="44" rx="8" className={s.ilWarm} />
        <path d="m40 22 27 18 27-18" strokeWidth="4" className={s.ilOn} />
        <rect x="14" y="40" width="66" height="44" rx="8" className={s.ilPrimary} />
        <path d="m20 48 27 18 27-18" strokeWidth="4" className={s.ilOn} />
        <path d="M90 74h18m-7-7 7 7-7 7" strokeWidth="4" className={s.ilMark} />
      </>
    ),
  },
  notFound: {
    label: 'A signpost pointing two ways',
    shapes: (
      <>
        <path d="M60 8v80" strokeWidth="6" className={s.ilMark} />
        <path d="M60 16h36l10 11-10 11H60z" className={s.ilSun} />
        <path d="M60 46H26L16 57l10 11h34z" className={s.ilPrimary} />
        <path d="M44 88h32" strokeWidth="5" className={s.ilRule} />
      </>
    ),
  },
} satisfies Record<string, { label: string; shapes: ReactNode }>;

export type IllustrationName = keyof typeof DRAWINGS;

export const ILLUSTRATION_NAMES = Object.keys(DRAWINGS) as IllustrationName[];

export function Illustration({
  name,
  decorative = true,
  small = false,
}: {
  name: IllustrationName;
  /** Two thirds of the size, for the corner of a card. */
  small?: boolean;
  /** An illustration beside text that says the same thing is hidden from screen readers. */
  decorative?: boolean;
}) {
  const drawing = DRAWINGS[name];
  return (
    <svg
      className={small ? `${styles.illustration} ${styles.illustrationSmall}` : styles.illustration}
      width={small ? 80 : 120}
      height={small ? 64 : 96}
      viewBox="0 0 120 96"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': drawing.label })}
    >
      {drawing.shapes}
    </svg>
  );
}
