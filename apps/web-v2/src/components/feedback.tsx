import type { ReactNode } from 'react';
import { cx } from './buttons';
import { Illustration, type IllustrationName } from './illustrations';
import styles from './ui.module.css';

export type MessageTone = 'good' | 'danger' | 'attention';

const MESSAGE_CLASS: Record<MessageTone, string> = {
  good: styles.messageGood!,
  danger: styles.messageDanger!,
  attention: styles.messageAttention!,
};

function ToneIcon({ tone }: { tone: MessageTone }) {
  return (
    <svg className={styles.messageIcon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {tone === 'attention' ? (
        <path d="M8 7v5M8 4v.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      ) : tone === 'good' ? (
        <path
          d="M3 8.5l3.2 3.2L13 5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path d="M8 4v5M8 12v.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

/**
 * A message in the page. Good confirms something done, danger says what went
 * wrong and what to do, and attention asks for a decision.
 */
export function Message({ tone, children }: { tone: MessageTone; children: ReactNode }) {
  return (
    <div
      className={cx(styles.message, MESSAGE_CLASS[tone])}
      aria-atomic="true"
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <ToneIcon tone={tone} />
      <div>{children}</div>
    </div>
  );
}

export interface Toast {
  id: string;
  tone: 'good' | 'danger';
  text: string;
}

/** Short messages that appear in the corner after an action, newest last. */
export function Toasts({ toasts }: { toasts: ReadonlyArray<Toast> }) {
  return (
    <div className={styles.toasts}>
      {toasts.map((toast) => (
        <Message key={toast.id} tone={toast.tone}>
          {toast.text}
        </Message>
      ))}
    </div>
  );
}

/** What a screen shows when it has nothing yet: names the space and offers the next step. */
export function EmptyState({
  illustration,
  title,
  text,
  children,
}: {
  illustration: IllustrationName;
  title: string;
  text: string;
  /** The next step, usually one main button. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.empty} data-scene={illustration}>
      <div className={styles.emptyArt} aria-hidden="true">
        <Illustration name={illustration} />
      </div>
      <h2 className={styles.emptyTitle}>{title}</h2>
      <p className={styles.emptyText}>{text}</p>
      {children ? <div className={styles.emptyActions}>{children}</div> : null}
    </div>
  );
}

/** A grey bar that stands in for text while it loads. */
export function Skeleton({
  width,
  size = 'text',
}: {
  width: string;
  /** A line of text, a heading, a figure, or a whole field or bar. */
  size?: 'text' | 'title' | 'figure' | 'field';
}) {
  return (
    <span
      className={cx(styles.skeleton, size !== 'text' && SKELETON_SIZE[size])}
      style={{ width }}
      aria-hidden="true"
    />
  );
}

const SKELETON_SIZE = {
  title: styles.skeletonTitle,
  figure: styles.skeletonFigure,
  field: styles.skeletonField,
} as const;

const LINE_WIDTHS = ['92%', '78%', '85%', '60%', '70%', '88%'] as const;

function SkeletonLines({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_unused, index) => (
        <Skeleton key={index} width={LINE_WIDTHS[index % LINE_WIDTHS.length]!} />
      ))}
    </>
  );
}

function SkeletonCard({ children }: { children: ReactNode }) {
  return <div className={styles.skeletonCard}>{children}</div>;
}

export type LoadingShape = 'lines' | 'card' | 'cards' | 'form' | 'page' | 'overview' | 'queue';

/**
 * What a screen, or a part of one, shows while it loads: grey shapes laid out
 * like what is coming, so the page does not jump when it arrives. The label is
 * what a screen reader hears; the shapes themselves are not read out.
 *
 * - `lines`: a few lines, inside a card or a sheet that is already there
 * - `card`: one card with a heading and lines
 * - `cards`: several cards side by side
 * - `form`: a card with a heading and fields
 * - `page`: a title, then a card and a form, for a whole screen
 * - `overview`: snapshot and chart
 * - `queue`: summary, filters and rows
 */
export function Loading({
  label,
  shape = 'card',
  count = 3,
}: {
  label: string;
  shape?: LoadingShape;
  /** How many lines, fields or cards to draw. */
  count?: number;
}) {
  const card = (
    <SkeletonCard>
      <Skeleton width="40%" size="title" />
      <SkeletonLines count={count} />
    </SkeletonCard>
  );
  const form = (
    <SkeletonCard>
      <Skeleton width="35%" size="title" />
      {Array.from({ length: count }, (_unused, index) => (
        <span key={index} className={styles.skeletonGroup}>
          <Skeleton width="22%" />
          <Skeleton width="100%" size="field" />
        </span>
      ))}
    </SkeletonCard>
  );
  const heading = (
    <div className={styles.skeletonGroup}>
      <Skeleton width="min(60%, 270px)" size="figure" />
      <Skeleton width="min(76%, 390px)" />
    </div>
  );
  const summaries = (
    <div className={styles.skeletonStats}>
      {[0, 1, 2, 3].map((index) => (
        <SkeletonCard key={index}>
          <Skeleton width="54%" />
          <Skeleton width="32%" size="figure" />
          <Skeleton width="78%" />
        </SkeletonCard>
      ))}
    </div>
  );
  return (
    <div
      className={cx(styles.loading, shape === 'lines' && styles.loadingLines)}
      role="status"
      aria-label={label}
      data-shape={shape}
    >
      {shape === 'lines' ? <SkeletonLines count={count} /> : null}
      {shape === 'card' ? card : null}
      {shape === 'form' ? form : null}
      {shape === 'cards' ? (
        <div className={styles.skeletonGrid}>
          {Array.from({ length: count }, (_unused, index) => (
            <SkeletonCard key={index}>
              <Skeleton width="55%" size="title" />
              <SkeletonLines count={3} />
            </SkeletonCard>
          ))}
        </div>
      ) : null}
      {shape === 'page' ? (
        <>
          {heading}
          {card}
          {form}
        </>
      ) : null}
      {shape === 'overview' || shape === 'queue' ? (
        <>
          {heading}
          {summaries}
          {shape === 'overview' ? (
            <SkeletonCard>
              <Skeleton width="32%" size="title" />
              <div className={styles.chartGhost} aria-hidden="true">
                {[23, 36, 32, 48, 61, 55, 48, 69, 56, 79, 65, 86].map((height, index) => (
                  <i key={index} style={{ height: height + '%' }} />
                ))}
              </div>
            </SkeletonCard>
          ) : (
            <>
              <div className={styles.ghostRow}>
                <Skeleton width="43%" size="field" />
                <Skeleton width="25%" size="field" />
              </div>
              <SkeletonCard>
                {Array.from({ length: count }, (_, index) => (
                  <div className={styles.ghostRow} key={index}>
                    <Skeleton width={index % 2 ? '39%' : '50%'} />
                    <Skeleton width="15%" />
                    <Skeleton width="11%" />
                  </div>
                ))}
              </SkeletonCard>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
