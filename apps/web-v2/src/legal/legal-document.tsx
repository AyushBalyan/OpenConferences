import Link from 'next/link';
import type { ReactNode } from 'react';
import { productName, supportEmail } from '@/lib/product';
import legal from './legal.module.css';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

/** The page Privacy and Terms share: a title, a list of contents, and numbered sections. */
export function LegalDocument({
  title,
  updated,
  lede,
  sections,
}: {
  title: string;
  updated: string;
  lede: string;
  sections: LegalSection[];
}) {
  return (
    <div className={legal.page} data-workspace="" data-theme="sage" data-style="soft">
      <header className={legal.bar}>
        <Link href="/" className={legal.name}>
          {productName}
        </Link>
        <nav aria-label="Account" className={legal.links}>
          <Link href="/account/sign-in">Sign in</Link>
          <Link href="/account/create">Create an account</Link>
        </nav>
      </header>
      <main className={legal.document}>
        <h1 className={legal.title}>{title}</h1>
        <p className={legal.meta}>Last updated {updated}</p>
        <p className={legal.lede}>{lede}</p>
        <nav aria-label="Contents" className={legal.contents}>
          <ol>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className={legal.section}>
            <h2>{section.title}</h2>
            {section.body}
          </section>
        ))}
      </main>
      <footer className={legal.foot}>
        <nav aria-label="Legal" className={legal.links}>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href={`mailto:${supportEmail}`}>Contact</a>
        </nav>
      </footer>
    </div>
  );
}
