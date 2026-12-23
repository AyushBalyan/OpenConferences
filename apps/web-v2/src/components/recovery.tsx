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
  tone?: 'info' | 'attention' | 'good';
  icon?: 'Reviews' | 'Registration' | 'Clock' | 'Decisions';
}) {
  return (
    <div className={styles.panel} data-tone={tone}>
      <span className={styles.mark}>
        <Glyph name={icon} size={19} />
      </span>
      <div className={styles.copy} role="status">
        <strong>{title}</strong>
        <div>{children}</div>
      </div>
      {action}
    </div>
  );
}
