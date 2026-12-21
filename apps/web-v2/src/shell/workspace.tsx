'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Glyph } from '@/components/glyph';
import { useMe } from './session';
import { AccountMenu } from './top-bar';
import s from './shell.module.css';

export function Workspace({
  children,
  menu,
  links,
  current,
  conference,
  role,
  switcher,
  bell,
  dark,
  toggle,
}: {
  children: ReactNode;
  menu: ReactNode;
  links: { href: string; label: string }[];
  current: string;
  conference: string;
  role: string;
  switcher: ReactNode;
  bell: ReactNode;
  dark: boolean;
  toggle: () => void;
}) {
  const me = useMe();
  const [now, setNow] = useState<Date>();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const search = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 60000);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('[data-scrim]')
      ) {
        e.preventDefault();
        search.current?.showModal();
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      clearInterval(timer);
      document.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => setExpanded(false), [current, conference]);
  const hour = now?.getHours() ?? 12;
  const results = links.filter((link) =>
    link.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className={s.workspace}>
      <button
        className={s.mobile}
        aria-expanded={expanded}
        aria-controls="workspace-menu"
        onClick={() => setExpanded(!expanded)}
        aria-label="Conference menu"
      >
        <Glyph name={expanded ? 'Close' : 'Menu'} />
      </button>
      <aside
        className={s.side}
        id="workspace-menu"
        data-expanded={expanded}
        onClick={(event) => {
          if ((event.target as Element).closest('a')) setExpanded(false);
        }}
      >
        <Link className={s.brand} href="/">
          <span>
            <Glyph name="Logo" size={25} />
          </span>
          <strong>
            OpenConferences<small>{role}</small>
          </strong>
        </Link>
        <Link className={s.shortcut} href="/">
          <span>
            <Glyph name="Home" />
          </span>
          Home
          <Glyph name="Arrow" size={16} />
        </Link>
        {menu}
        <div className={s.bottom}>
          <button role="switch" aria-checked={dark} onClick={toggle}>
            <Glyph name="Moon" />
            Dark mode
            <i />
          </button>
          <AccountMenu />
        </div>
      </aside>
      <div className={s.content}>
        <header className={s.utility}>
          <div className={s.greeting}>
            <strong>
              Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}
              {me.name ? ', ' + me.name.split(' ')[0] : ''}
            </strong>
            <small>
              {now?.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}{' '}
              · {current}
            </small>
          </div>
          <button
            className={s.find}
            onClick={() => {
              setExpanded(false);
              search.current?.showModal();
            }}
            aria-label="Search conference pages"
          >
            <Glyph name="Search" />
            <span>Search conference pages…</span>
            <kbd>{now && !navigator.platform.includes('Mac') ? 'Ctrl K' : '⌘K'}</kbd>
          </button>
          {switcher || (
            <strong className={s.identity} title={conference}>
              {conference}
            </strong>
          )}
          {bell}
        </header>
        <dialog className={s.jump} ref={search} onClose={() => setQuery('')}>
          <form method="dialog">
            <input
              aria-label="Find a page"
              type="search"
              placeholder="Find a page"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  search.current?.close();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  search.current?.querySelector('a')?.click();
                }
              }}
            />
            <button aria-label="Close search">
              <Glyph name="Close" />
            </button>
          </form>
          {results.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => search.current?.close()}>
              <Glyph name={link.label} />
              {link.label}
            </Link>
          ))}
          {!results.length && <p>No matching pages</p>}
        </dialog>
        <main className={s.main}>{children}</main>
      </div>
    </div>
  );
}
