import Link from 'next/link';
import type { ReactNode } from 'react';
import { Glyph } from '@/components/glyph';
import { Campus } from '@/design/campus';
import { productName } from '@/lib/product';
import s from './account-entry.module.css';

export function AccountEntry({ children }: { children: ReactNode }) {
  return (
    <main className={s.page} data-workspace="" data-theme="sage" data-style="soft">
      <Link href="/welcome" className={s.brand}>
        <span>
          <Glyph name="Logo" size={26} />
        </span>
        {productName}
      </Link>
      <div className={s.scene}>
        <Campus planeClass={s.plane} />
      </div>
      <div className={s.content}>{children}</div>
      <footer className={s.footer}>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </main>
  );
}
