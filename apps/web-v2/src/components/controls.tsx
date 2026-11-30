'use client';

import type { ReactNode } from 'react';
import { cx } from './buttons';
import styles from './ui.module.css';

export type BadgeTone = 'neutral' | 'good' | 'late' | 'danger' | 'action' | 'attention';

const BADGE_CLASS: Record<BadgeTone, string> = {
  neutral: styles.badgeNeutral!,
  good: styles.badgeGood!,
  late: styles.badgeLate!,
  danger: styles.badgeDanger!,
  action: styles.badgeAction!,
  attention: styles.badgeAttention!,
};

/** Says a state in words. The colour only supports the words. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={cx(styles.badge, BADGE_CLASS[tone])}>{children}</span>;
}

export interface Option<Key extends string> {
  key: Key;
  label: string;
  /** Shown after the label, for queue chips. */
  count?: number;
}

/** Chips that filter a list. Exactly one is current. */
export function QueueChips<Key extends string>({
  label,
  options,
  current,
  onChange,
}: {
  /** Read out by screen readers, such as "Filter papers". */
  label: string;
  options: ReadonlyArray<Option<Key>>;
  current: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <div role="group" aria-label={label} className={styles.chips}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={styles.chip}
          aria-pressed={option.key === current}
          onClick={() => onChange(option.key)}
        >
          {option.label}
          {option.count === undefined ? null : <span> {option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A choice between two or three views of the same thing. */
export function ViewSwitch<Key extends string>({
  label,
  options,
  current,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<Option<Key>>;
  current: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <div role="group" aria-label={label} className={styles.switch}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={styles.switchOption}
          aria-pressed={option.key === current}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Tabs for sections of one screen. The arrow keys move between them. */
export function Tabs<Key extends string>({
  label,
  options,
  current,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<Option<Key>>;
  current: Key;
  onChange: (key: Key) => void;
}) {
  const move = (step: number) => {
    const index = options.findIndex((option) => option.key === current);
    const next = options[(index + step + options.length) % options.length];
    if (next) onChange(next.key);
  };
  return (
    <div role="tablist" aria-label={label} className={styles.tabs}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="tab"
          className={styles.tab}
          aria-selected={option.key === current}
          tabIndex={option.key === current ? 0 : -1}
          onClick={() => onChange(option.key)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') move(1);
            if (event.key === 'ArrowLeft') move(-1);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
