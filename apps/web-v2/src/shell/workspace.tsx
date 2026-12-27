'use client';
import { productName } from '@/lib/product';
import Link from 'next/link';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { Glyph } from '@/components/glyph';
import { useMe } from './session';
import { AccountMenu } from './top-bar';
import s from './shell.module.css';

// An explicit choice follows the person across pages in this tab. Until then,
// let each conference choose its own default.
export function useWorkspaceMode() {
  const [mode, setMode] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const value = sessionStorage.getItem('oc.workspace.mode');
      if (value === 'dark' || value === 'light') setMode(value === 'dark');
    } catch {
      /* Storage may be blocked. */
    }
  }, []);
  return [
    mode,
    (dark: boolean) => {
      setMode(dark);
      try {
        sessionStorage.setItem('oc.workspace.mode', dark ? 'dark' : 'light');
      } catch {
        /* The switch still works on this page. */
      }
    },
  ] as const;
}

let activeReveal: ViewTransition | undefined;

function revealMode(button: HTMLButtonElement, toggle: () => void) {
  if (
    !document.startViewTransition ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    toggle();
    return;
  }

  const switcher = button.querySelector('i') ?? button;
  const rect = switcher.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
  const root = document.documentElement;
  root.dataset.modeReveal = '';
  const transition = document.startViewTransition(() => flushSync(toggle));
  activeReveal = transition;
  void transition.ready.then(
    () => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 0.7, 0.24, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    },
    () => {
      /* An interrupted snapshot still applies the theme. */
    },
  );
  void transition.finished.then(() => {
    if (activeReveal !== transition) return;
    activeReveal = undefined;
    delete root.dataset.modeReveal;
  });
}

export function Workspace({
  personal = false,
  children,
  menu,
  links,
  current,
  conference,
  conferenceSlug,
  role,
  switcher,
  bell,
  dark,
  toggle,
}: {
  personal?: boolean;
  children: ReactNode;
  menu: ReactNode;
  links: { href: string; label: string }[];
  current: string;
  conference: string;
  conferenceSlug?: string;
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
  const menuButton = useRef<HTMLButtonElement>(null);
  const dismissMenu = () => {
    setExpanded(false);
    menuButton.current?.focus();
  };
  useEffect(() => {
    if (!expanded) return;
    const menu = document.getElementById('workspace-menu');
    const trigger = menuButton.current;
    menu?.querySelector<HTMLElement>('a[aria-current="page"],button[aria-current="page"]')?.focus();
    const cycle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !menu || !trigger || document.querySelector('dialog[open]'))
        return;
      const items = Array.from(
        menu.querySelectorAll<HTMLElement>(
          'a[href],button:enabled,select:enabled,input:enabled,[tabindex="0"]',
        ),
      ).filter((item) => item.getClientRects().length && item.tabIndex >= 0);
      const last = items.at(-1);
      if (!last) return;
      if (event.shiftKey && document.activeElement === trigger) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        trigger.focus();
      }
    };
    document.addEventListener('keydown', cycle);
    const desktop = window.matchMedia('(min-width: 801px)');
    const close = () => setExpanded(false);
    desktop.addEventListener('change', close);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', cycle);
      desktop.removeEventListener('change', close);
      document.body.style.overflow = overflow;
    };
  }, [expanded]);
  const search = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        expanded &&
        e.key === 'Escape' &&
        !document.querySelector('#workspace-menu [aria-expanded="true"]')
      )
        dismissMenu();
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('[data-scrim],dialog[open]') &&
        !expanded
      ) {
        e.preventDefault();
        search.current?.showModal();
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
    };
  }, [expanded]);
  useEffect(() => setExpanded(false), [current, conference]);
  const hour = now?.getHours() ?? 12;
  const results = links.filter((link) =>
    link.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className={s.workspace}>
      {!expanded && (
        <a className={s.skip} href="#workspace-main">
          Skip to content
        </a>
      )}
      {expanded && <div className={s.veil} aria-hidden="true" onClick={dismissMenu} />}
      <button
        ref={menuButton}
        className={s.mobile}
        aria-expanded={expanded}
        aria-controls="workspace-menu"
        onClick={() => setExpanded(!expanded)}
        aria-label={personal ? 'Workspace menu' : 'Conference menu'}
      >
        <Glyph name={expanded ? 'Close' : 'Menu'} />
      </button>
      <aside
        className={s.side}
        id="workspace-menu"
        aria-label={personal ? 'Workspace navigation' : 'Conference navigation'}
        data-expanded={expanded}
        onClick={(event) => {
          if ((event.target as Element).closest('a')) setExpanded(false);
        }}
      >
        <Link className={s.brand} href="/">
          <BrandMark dark={dark} />
          <strong>
            {conferenceSlug?.toUpperCase() || productName}
            <small>{role}</small>
          </strong>
        </Link>
        <Link
          className={s.shortcut}
          aria-current={personal && current === 'Home' ? 'page' : undefined}
          href="/"
        >
          <span>
            <Glyph name="Home" />
          </span>
          Home
          <Glyph name="Arrow" size={16} />
        </Link>
        {menu}
        <div className={s.bottom}>
          <button
            role="switch"
            aria-checked={dark}
            onClick={(event) => revealMode(event.currentTarget, toggle)}
          >
            <Glyph name="Moon" />
            Dark mode
            <i />
          </button>
          <AccountMenu />
        </div>
      </aside>
      <div className={s.content} inert={expanded}>
        <header className={s.utility}>
          <div className={s.compactGreeting}>
            <strong>{current}</strong>
            <small>
              {now?.toLocaleDateString('en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            </small>
          </div>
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
            aria-label={personal ? 'Search workspace' : 'Search conference pages'}
          >
            <Glyph name="Search" />
            <span>{personal ? 'Search workspace…' : 'Search conference pages…'}</span>
            <kbd>{now && !navigator.platform.includes('Mac') ? 'Ctrl K' : '⌘K'}</kbd>
          </button>
          {!personal &&
            (switcher || (
              <strong className={s.identity} title={conference}>
                {conference}
              </strong>
            ))}
          {bell}
        </header>
        <dialog
          aria-label="Find a page"
          className={s.jump}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const choices = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>('input, a'),
            );
            const index = choices.indexOf(event.target as HTMLElement);
            if (index < 0) return;
            event.preventDefault();
            choices[
              (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
            ]?.focus();
          }}
          ref={search}
          onClose={() => setQuery('')}
        >
          <form method="dialog">
            <input
              aria-label="Find a page"
              type="search"
              placeholder="Find a page"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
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
          <div className={s.resultCount} role="status">
            {results.length
              ? results.length + (results.length === 1 ? ' result' : ' results')
              : 'No matching pages'}
          </div>
          {results.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => search.current?.close()}>
              <Glyph name={link.label} />
              {link.label}
            </Link>
          ))}
        </dialog>
        <main id="workspace-main" tabIndex={-1} className={s.main}>
          {children}
        </main>
      </div>
    </div>
  );
}
