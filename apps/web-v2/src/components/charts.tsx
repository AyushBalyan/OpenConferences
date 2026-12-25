'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { cx } from './buttons';
import { countAt, settle } from './count';
import styles from './ui.module.css';

/**
 * How a part of a chart is filled. The first three are one colour from full
 * to light, for parts that follow one another; `muted` is for what is left
 * over, and `alert` and `attention` for the part somebody should look at.
 * Every part is also named in words beside the chart, never by colour alone.
 */
export type ChartTone = 'strong' | 'medium' | 'light' | 'muted' | 'alert' | 'attention';

const FILL: Record<ChartTone, string> = {
  strong: styles.fillStrong!,
  medium: styles.fillMedium!,
  light: styles.fillLight!,
  muted: styles.fillMuted!,
  alert: styles.fillAlert!,
  attention: styles.fillAttention!,
};

export interface ChartPart {
  label: string;
  count: number;
  tone: ChartTone;
}

function share(count: number, total: number): string {
  if (total <= 0) return '0%';
  const percent = (count / total) * 100;
  return percent > 0 && percent < 1 ? 'under 1%' : `${Math.round(percent)}%`;
}

/**
 * One bar split into its parts, with each part named and counted underneath.
 * For a whole and what it is made of: reviews by state, decisions by outcome.
 */
export function SegmentBar({ label, parts }: { label: string; parts: ChartPart[] }) {
  const shown = parts.filter((part) => part.count > 0);
  const total = shown.reduce((sum, part) => sum + part.count, 0);
  const summary = shown
    .map((part) => `${part.label}: ${part.count} (${share(part.count, total)})`)
    .join(', ');
  return (
    <div className={styles.chart}>
      <div
        className={styles.segments}
        role="img"
        aria-label={`${label}. ${summary || 'Nothing yet'}.`}
      >
        {shown.length === 0 ? <span className={cx(styles.segment, styles.segmentEmpty)} /> : null}
        {shown.map((part) => (
          <span
            key={part.label}
            className={cx(styles.segment, FILL[part.tone])}
            style={{ flexGrow: part.count }}
            title={`${part.label}: ${part.count} (${share(part.count, total)})`}
          />
        ))}
      </div>
      <ul className={styles.legend}>
        {parts.map((part) => (
          <li key={part.label} className={styles.legendItem}>
            <span className={cx(styles.swatch, FILL[part.tone])} aria-hidden />
            <span className={styles.legendLabel}>{part.label}</span>
            <span className={styles.legendValue}>{part.count}</span>
            <span className={styles.legendShare}>{share(part.count, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface ChartColumn {
  /** What the column stands for, such as a day or a week. */
  label: string;
  count: number;
}

/**
 * Columns over time, one per day or week. The tallest is named in words, and
 * the first and last are dated, so the picture can be read without hovering.
 */
export function ColumnChart({
  label,
  columns,
  unit,
}: {
  label: string;
  columns: ChartColumn[];
  /** What is counted, in the singular and the plural: ["paper", "papers"]. */
  unit: readonly [string, string];
}) {
  const top = columns.reduce((max, column) => Math.max(max, column.count), 0);
  const peak = columns.find((column) => column.count === top);
  const words = (count: number) => `${count} ${count === 1 ? unit[0] : unit[1]}`;
  if (columns.length === 0 || top === 0) return null;
  return (
    <figure className={styles.chart}>
      <div
        className={styles.columns}
        role="img"
        aria-label={`${label}. Most: ${words(top)}, ${peak?.label}.`}
      >
        {columns.map((column, index) => (
          <span
            key={`${column.label}-${index}`}
            className={styles.columnSlot}
            title={`${column.label}: ${words(column.count)}`}
          >
            <span
              className={cx(
                styles.column,
                column.count === top ? styles.fillStrong : styles.fillMedium,
              )}
              style={{ height: `${(column.count / top) * 100}%` }}
            />
          </span>
        ))}
      </div>
      <figcaption className={styles.columnsFoot}>
        <span>{columns[0]?.label}</span>
        <span>
          Most: {words(top)}, {peak?.label}
        </span>
        <span>{columns[columns.length - 1]?.label}</span>
      </figcaption>
    </figure>
  );
}

/** Named rows, each with a bar as long as its count. For who or what has most. */
export function BarList({ label, rows }: { label: string; rows: ChartColumn[] }) {
  const top = rows.reduce((max, row) => Math.max(max, row.count), 0);
  if (rows.length === 0) return null;
  return (
    <ol className={styles.barList} aria-label={label}>
      {rows.map((row, index) => (
        <li key={`${row.label}-${index}`} className={styles.barRow}>
          <span className={styles.barName}>{row.label}</span>
          <span className={styles.barTrack} aria-hidden>
            <span
              className={cx(styles.barFill, styles.fillMedium)}
              style={{ width: top > 0 ? `${(row.count / top) * 100}%` : '0%' }}
            />
          </span>
          <span className={styles.legendValue}>{row.count}</span>
        </li>
      ))}
    </ol>
  );
}

const COUNT_MS = 800;

/**
 * A figure that counts up to its value when it arrives. People who have asked
 * their device for less motion, and anything read before the page is live,
 * get the value straight away.
 */
function Counted({ text }: { text: string }) {
  const [shown, setShown] = useState(text);
  // Before the first paint, so the finished value never flashes ahead of the count.
  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(text);
      return;
    }
    setShown(countAt(text, 0));
  }, [text]);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) {
      setShown(text);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const progress = (now - started) / COUNT_MS;
      setShown(countAt(text, settle(progress)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const finish = () => {
      if (!motion.matches) return;
      cancelAnimationFrame(frame);
      setShown(text);
    };
    motion.addEventListener('change', finish);
    return () => {
      motion.removeEventListener('change', finish);
      cancelAnimationFrame(frame);
    };
  }, [text]);
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className={styles.fileInput}>{text}</span>
    </>
  );
}

/** One figure that matters, large, with what it counts and a line of context. */
export function Stat({
  value,
  label,
  note,
}: {
  value: ReactNode;
  label: string;
  note?: ReactNode;
}) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>
        {typeof value === 'string' || typeof value === 'number' ? (
          <Counted text={String(value)} />
        ) : (
          value
        )}
      </span>
      {note ? <span className={styles.statNote}>{note}</span> : null}
    </div>
  );
}
