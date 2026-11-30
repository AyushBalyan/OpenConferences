import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './ui.module.css';

export type ButtonKind = 'main' | 'second' | 'quiet' | 'danger';

const KIND_CLASS: Record<ButtonKind, string> = {
  main: styles.buttonMain!,
  second: styles.buttonSecond!,
  quiet: styles.buttonQuiet!,
  danger: styles.buttonDanger!,
};

export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

function Spinner() {
  return (
    <svg className={styles.spinner} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2a6 6 0 1 0 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** One main action per screen; the rest are second or quiet. */
  kind?: ButtonKind;
  /** Shows a spinner and stops further presses while work is under way. */
  busy?: boolean;
  children: ReactNode;
}

export function Button({
  kind = 'second',
  busy = false,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : rest.onClick}
      className={cx(styles.button, KIND_CLASS[kind], className)}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** A link that looks like a button, for moving to another screen. */
export function ButtonLink({
  kind = 'second',
  href,
  children,
}: {
  kind?: ButtonKind;
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={cx(styles.button, KIND_CLASS[kind])}>
      {children}
    </Link>
  );
}

/** A button that shows only an icon. The label is read out by screen readers. */
export function IconButton({
  label,
  children,
  ...rest
}: { label: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} aria-label={label} className={styles.iconButton}>
      {children}
    </button>
  );
}

export function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
