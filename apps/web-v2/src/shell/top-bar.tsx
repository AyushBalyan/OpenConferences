'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useMe, useSignOut } from './session';
import shell from './shell.module.css';

/** The account menu: the person's name, which opens Profile and security and Sign out. */
export function AccountMenu() {
  const me = useMe();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !box.current?.contains(event.target as Node)
      ) {
        setOpen(false);
        if (event instanceof KeyboardEvent) trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div
      className={shell.account}
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={trigger}
        className={shell.accountButton}
        aria-expanded={open}
        aria-controls={id}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          setOpen(true);
          const last = event.key === 'ArrowUp';
          requestAnimationFrame(() => {
            const items = box.current?.querySelectorAll<HTMLElement>(
              'a,button:not([aria-controls])',
            );
            items?.item(last ? items.length - 1 : 0)?.focus();
          });
        }}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true" className={shell.initial}>
          {(me.name || me.email).slice(0, 1).toUpperCase()}
        </span>
        <span className={shell.accountName}>{me.name || me.email}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      <div id={id} className={shell.accountList} hidden={!open}>
        <p className={shell.accountEmail}>{me.email}</p>
        <Link href="/account" className={shell.accountItem} onClick={() => setOpen(false)}>
          Profile and security
        </Link>
        <button type="button" className={shell.accountItem} onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}

/** The bell that opens Updates, with the number not yet read. */
export function UpdatesBell({ href, unread }: { href: string; unread: number }) {
  const label = unread > 0 ? `Updates, ${unread} not read` : 'Updates';
  return (
    <Link href={href} className={shell.bell} aria-label={label} title="Updates">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M10 3a4.5 4.5 0 0 0-4.5 4.5c0 3.5-1.5 4.5-1.5 5.5h12c0-1-1.5-2-1.5-5.5A4.5 4.5 0 0 0 10 3Zm-1.7 13a1.8 1.8 0 0 0 3.400 0"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {unread > 0 ? (
        <span className={shell.bellCount} aria-hidden="true">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * The bar across the top of every signed-in screen: Home, the conference
 * switcher when inside a conference, the Updates bell, and the account menu.
 */
export function TopBar({
  onHome = false,
  switcher,
  bell,
}: {
  /** True on Home itself, so the link is marked as the current page. */
  onHome?: boolean;
  switcher?: ReactNode;
  bell?: ReactNode;
}) {
  return (
    <header className={shell.bar}>
      <div className={shell.barGroup}>
        <Link href="/" className={shell.home} aria-current={onHome ? 'page' : undefined}>
          Home
        </Link>
        {switcher}
      </div>
      <div className={shell.barGroup}>
        {bell}
        <AccountMenu />
      </div>
    </header>
  );
}
