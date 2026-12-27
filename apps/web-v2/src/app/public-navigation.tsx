import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { Glyph } from '@/components/glyph';
import { productName, supportEmail } from '@/lib/product';
import { FooterFoliage } from '@/design/conference-keynote';
import keynote from '@/design/conference-keynote.module.css';
import s from './landing.module.css';

function Brand({ home }: { home: string }) {
  return (
    <a className={s.brand} href={home || '#top'}>
      <BrandMark />
      {productName}
    </a>
  );
}

export function PublicHeader({ home = '' }: { home?: string }) {
  return (
    <>
      <a className={s.skip} href="#public-main">
        Skip to content
      </a>
      <header className={s.header}>
        <Brand home={home} />
        <nav aria-label="Explore">
          <a href={home + '#demo'}>Product</a>
          <a href={home + '#process'}>How it works</a>
          <a href={home + '#roles'}>Who it’s for</a>
          <a href={home + '#faq'}>FAQ</a>
        </nav>
        <div className={s.actions}>
          <Link href="/account/sign-in">Sign in</Link>
          <Link className={s.primary} href="/account/create">
            Get started <Glyph name="Arrow" size={17} />
          </Link>
        </div>
      </header>
    </>
  );
}
export function PublicFooter({ current }: { current?: 'privacy' | 'terms' }) {
  return (
    <footer className={keynote.base}>
      <FooterFoliage />
      <div className={s.footer}>
        <Brand home={current ? '/welcome' : ''} />
        <Link aria-current={current === 'privacy' ? 'page' : undefined} href="/privacy">
          Privacy
        </Link>
        <Link aria-current={current === 'terms' ? 'page' : undefined} href="/terms">
          Terms
        </Link>
        <a href={`mailto:${supportEmail}`}>Contact</a>
        <Link href="/account/sign-in">Sign in</Link>
      </div>
      <FooterFoliage />
    </footer>
  );
}
