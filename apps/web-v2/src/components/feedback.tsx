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
  if (tone === 'attention') return null;
  return (
    <svg className={styles.messageIcon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      {tone === 'good' ? (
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
    <div className={styles.toasts} aria-live="polite">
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
    <div className={styles.empty}>
      <Illustration name={illustration} />
      <h2 className={styles.emptyTitle}>{title}</h2>
      <p className={styles.emptyText}>{text}</p>
      {children}
    </div>
  );
}

/** A grey bar that stands in for text while it loads. */
export function Skeleton({ width }: { width: string }) {
  return <span className={styles.skeleton} style={{ width }} aria-hidden="true" />;
}
