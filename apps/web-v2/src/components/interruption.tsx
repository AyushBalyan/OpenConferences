import type { ReactNode } from 'react';
import { ButtonLink } from './buttons';
import { Illustration } from './illustrations';
import s from './recovery.module.css';

/** A quiet campus scene reserved for full-page interruptions. */
export function Interruption({
  title,
  children,
  retry,
  label,
  restricted = false,
}: {
  title: string;
  children: ReactNode;
  retry?: ReactNode;
  label?: string;
  restricted?: boolean;
}) {
  return (
    <section className={s.interruption}>
      <div className={s.landscape} aria-hidden="true">
        <svg viewBox="0 0 600 160" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
          <circle cx="408" cy="49" r="30" fill="var(--sand)" />
          <path d="M0 85Q85 29 193 91T430 84T600 70V160H0Z" fill="var(--mint)" />
          <g
            stroke="var(--action-text)"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M138 60v72h80V60l-40-22z" fill="var(--surface)" />
            <path d="M132 61l46-28 46 28z" fill="var(--peach)" />
            <path
              d="M150 72v41m14-41v41m28-41v41m14-41v41M138 68h80M178 33V15l20 6-20 6"
              fill="var(--action)"
            />
            <path d="M350 35q6-2 10 5 1-8 9-10m-39 18q5-2 8 3 1-6 7-8" fill="none" />
            {[98, 118, 428, 460, 482].map((x, i) => (
              <g key={x} transform={`translate(${x},${i % 2 ? 48 : 65})`}>
                <ellipse cy="27" rx="11" ry="29" fill={i % 2 ? 'var(--mint)' : 'var(--action)'} />
                <path d="M0 33v44" />
              </g>
            ))}
            <path d="M-10 96Q170 130 307 112T610 103V170H-10Z" fill="var(--surface)" />
            <path
              d="M210 160q8-26 96-41-50 20-48 41M154 137h30m235-14h46m-25 6h36"
              stroke="var(--ink-3)"
              fill="none"
            />
          </g>
        </svg>
        {restricted || retry ? (
          <svg
            viewBox="0 0 100 96"
            height="96"
            aria-hidden="true"
            fill="var(--surface)"
            stroke="var(--action-text)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {restricted ? (
              <>
                <path d="M32 43V31a18 18 0 0 1 36 0v12h-8V31a10 10 0 0 0-20 0v12z" />
                <rect x="20" y="39" width="60" height="44" rx="10" fill="var(--sand)" />
                <circle cx="50" cy="57" r="4" fill="var(--action-text)" />
                <path d="M50 60v9" />
              </>
            ) : (
              <>
                <rect x="17" y="12" width="66" height="70" rx="10" />
                <path d="M17 30h66M27 21h2m8 0h2M36 52a15 15 0 1 1 1 12m-1-22v11h11" />
              </>
            )}
          </svg>
        ) : (
          <Illustration name="notFound" />
        )}
      </div>
      <div className={s.description}>
        <small>{label ?? (retry ? 'Page error' : '404 · Page not found')}</small>
        <h1>{title}</h1>
        <p role={retry ? 'alert' : undefined}>{children}</p>
        <div className={s.actions}>
          {retry}
          <ButtonLink kind={retry ? 'second' : 'main'} href="/">
            Go to Home
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
