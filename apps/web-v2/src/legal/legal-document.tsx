import Link from 'next/link';
import type { ReactNode } from 'react';
import { PublicHeader, PublicFooter } from '@/app/public-navigation';
import { IllustratedLanding } from '@/app/illustrated-landing';
import { Contents } from './contents';
import s from './legal.module.css';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

function DocumentArt({ privacy }: { privacy: boolean }) {
  return (
    <svg
      className={s.art}
      aria-hidden="true"
      viewBox="0 0 310 170"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="242" cy="43" r="30" fill="var(--sand)" stroke="none" />
      <path d="M16 146Q80 97 165 129T298 146" fill="var(--mint)" stroke="none" />
      <path d="M31 146H283M53 155H112M228 155H260M43 54q9 -2 13 6q4 -9 13 -9M66 33q6 0 9 5q3 -7 10 -7" />
      <path
        d="M74 146Q25 126 38 90Q64 92 74 146Q53 65 83 69Q102 86 74 146M238 146Q208 84 230 88Q246 93 238 146Q258 82 274 103Q279 124 238 146"
        fill="var(--landing-area)"
      />
      <g transform="rotate(-9 150 90)">
        <rect x="96" y="23" width="100" height="117" rx="10" fill="var(--powder)" />
      </g>
      <rect x="111" y="13" width="105" height="133" rx="10" fill="var(--landing-page)" />
      <path d="M129 37h41" strokeWidth="6" />
      <path d="M129 56h69M129 68h58M129 80h69M129 92h32M129 104h25" />
      {privacy ? (
        <g>
          <path d="M184 103V87a19 19 0 0 1 38 0v16h-9V87a10 10 0 0 0-20 0v16Z" fill="var(--sand)" />
          <rect x="171" y="98" width="64" height="48" rx="10" fill="var(--mint)" />
          <circle cx="203" cy="119" r="4" fill="currentColor" />
          <path d="M203 119v10" strokeWidth="4" />
        </g>
      ) : (
        <g>
          <path d="M130 129q24 -25 14 -8t25 3" />
          <path d="M174 131l6 -21 61 -61q6 -5 12 1t1 12l-61 62Z" fill="var(--peach)" />
          <path d="M180 110l13 14M233 58l13 13M174 131l8 -3 -6 -6Z" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}
export function LegalDocument({
  kind,
  title,
  updated,
  lede,
  sections,
}: {
  kind: 'privacy' | 'terms';
  title: string;
  updated: string;
  lede: string;
  sections: LegalSection[];
}) {
  const privacy = kind === 'privacy';
  return (
    <IllustratedLanding>
      <PublicHeader home="/welcome" />
      <main className={s.document} id="public-main" tabIndex={-1}>
        <header className={s.intro} data-kind={kind}>
          <div>
            <p className={s.meta}>Last updated {updated}</p>
            <h1>{title}</h1>
            <p>{lede}</p>
          </div>
          <DocumentArt privacy={privacy} />
        </header>
        <div className={s.layout}>
          <Contents sections={sections.map(({ id, title }) => ({ id, title }))} />
          <article aria-label={title}>
            {sections.map(({ id, title, body }, index) => (
              <section key={id} id={id} tabIndex={-1} className={s.section}>
                <h2>
                  <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  {title}
                </h2>
                {body}
              </section>
            ))}
            <nav className={s.return} aria-label="Continue reading">
              <a href="#top">Back to top ↑</a>
              <Link href={privacy ? '/terms' : '/privacy'}>
                {privacy ? 'Terms of use' : 'Privacy policy'} →
              </Link>
            </nav>
          </article>
        </div>
      </main>
      <PublicFooter current={kind} />
    </IllustratedLanding>
  );
}
