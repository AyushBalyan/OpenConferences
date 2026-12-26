import type { ReactNode } from 'react';
import { Glyph } from './glyph';
import styles from './recovery.module.css';

export function Recovery({
  title,
  children,
  action,
  tone = 'info',
  icon = 'Clock',
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  tone?: 'info' | 'attention' | 'good' | 'danger';
  icon?: 'Reviews' | 'Registration' | 'Clock' | 'Decisions' | 'access' | 'retry';
}) {
  return (
    <div className={styles.panel} data-tone={tone}>
      <span className={styles.mark}>
        {icon === 'retry' || icon === 'access' ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d={
                icon === 'retry'
                  ? 'M4 10a8 8 0 1 1 1 7 M4 4v6h6'
                  : 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3'
              }
            />
          </svg>
        ) : (
          <Glyph name={icon} size={19} />
        )}
      </span>
      <div className={styles.copy} role={tone === 'danger' ? 'alert' : 'status'}>
        <strong>{title}</strong>
        <div>{children}</div>
      </div>
      {action}
    </div>
  );
}
