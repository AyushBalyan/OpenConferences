'use client';

import { Glyph } from './glyph';
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CloseIcon, cx, IconButton, PencilIcon } from './buttons';
import { Illustration, type IllustrationName } from './illustrations';
import styles from './ui.module.css';

/** The title of a screen, with one line under it and room for a control beside it. */
export function PageHeader({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div>
        <h1 className={styles.pageTitle}>{title}</h1>
        {lead ? <p className={styles.pageLead}>{lead}</p> : null}
      </div>
      {children}
    </header>
  );
}

/** A card with a title. Differs by style: Ink and line draws a line round it. */
const MARK: Record<string, string> = {
  submissions: styles.markSubmissions!,
  reviews: styles.markReviews!,
  decisions: styles.markDecisions!,
  registration: styles.markRegistration!,
};

export function SectionCard({
  id,
  title,
  text,
  mark,
  illustration,
  children,
}: {
  /** Lets a link, such as one in an email, land on this card. */
  id?: string;
  title?: string;
  /** One line under the title saying what the card shows. */
  text?: string;
  /** The coloured square of a part of the conference, as in the menu. */
  mark?: 'submissions' | 'reviews' | 'decisions' | 'registration';
  /** A small drawing in the corner. Decoration only. */
  illustration?: IllustrationName;
  children: ReactNode;
}) {
  const heading = title ? (
    <h2 className={styles.cardTitle}>
      {mark ? (
        <span className={styles.cardTitleRow}>
          <span className={cx(styles.cardMark, MARK[mark])} aria-hidden />
          {title}
        </span>
      ) : (
        title
      )}
    </h2>
  ) : null;
  return (
    <section id={id} className={styles.card}>
      <div className={styles.cardBody}>
        {text || illustration ? (
          <div className={styles.cardIntro}>
            <div>
              {heading}
              {text ? <p className={styles.cardIntroText}>{text}</p> : null}
            </div>
            {illustration ? <Illustration name={illustration} small /> : null}
          </div>
        ) : (
          heading
        )}
        {children}
      </div>
    </section>
  );
}

/**
 * A card whose fields are locked until its edit button is pressed, so a
 * setting is never changed by a stray click. While locked, everything inside
 * is disabled and reads as plain values; the owner shows Save and Cancel
 * while it is being edited, and locks it again afterwards.
 */
export function LockedSection({
  id,
  title,
  editing,
  onEdit,
  canEdit = true,
  children,
}: {
  id?: string;
  title: string;
  editing: boolean;
  onEdit: () => void;
  /** False when the person may look but not change, which hides the edit button. */
  canEdit?: boolean;
  children: ReactNode;
}) {
  const named = title.charAt(0).toLowerCase() + title.slice(1);
  return (
    <section id={id} className={styles.card}>
      <div className={styles.cardBody}>
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>{title}</h2>
          {canEdit && !editing ? (
            <IconButton label={`Edit ${named}`} onClick={onEdit}>
              <PencilIcon />
            </IconButton>
          ) : null}
        </div>
        <fieldset className={styles.lockBody} disabled={!editing}>
          {children}
        </fieldset>
      </div>
    </section>
  );
}

/** The header of a conference's overview. Differs by style: a colour block, or a lined card. */
export function OverviewHeader({
  kicker,
  title,
  text,
  children,
}: {
  kicker: string;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.overview}>
      <div>
        <p className={styles.overviewText}>{kicker}</p>
        <h2 className={styles.overviewTitle}>{title}</h2>
        {text ? <p className={styles.overviewText}>{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** How long the sheet takes to leave, in milliseconds. Matches `sheetOut` in the stylesheet. */
const SHEET_LEAVES_MS = 200;

/**
 * Details of one row, as a sheet that slides in from the right over the page.
 * The page behind is dimmed; pressing the dimmed part, the close button or
 * Escape closes the sheet. Focus moves into it and goes back where it was.
 */
export function SidePanel({
  kicker,
  title,
  footer,
  onClose,
  children,
}: {
  kicker?: string;
  title: string;
  /** Stays at the bottom of the sheet while its contents scroll: what to do next. */
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  // The newest onClose, so the listeners below never hold on to an old one.
  const closeNow = useRef(onClose);
  closeNow.current = onClose;
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = () => {
    if (leave.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      closeNow.current();
      return;
    }
    // Slide out first, then tell the owner, who takes the sheet away.
    setLeaving(true);
    leave.current = setTimeout(() => {
      closeNow.current();
      // If the owner keeps the sheet after all, it comes back and can be closed again.
      leave.current = null;
      setLeaving(false);
    }, SHEET_LEAVES_MS);
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheet.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && sheet.current && !document.querySelector('dialog[open]')) {
        const items = Array.from(
          sheet.current.querySelectorAll<HTMLElement>(
            'a[href],button:enabled,input:enabled,textarea:enabled,select:enabled,[tabindex="0"]',
          ),
        ).filter((el) => el.getClientRects().length);
        const first = items[0],
          last = items[items.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === sheet.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
      // A modal opened from the sheet takes Escape for itself.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (leave.current) clearTimeout(leave.current);
      document.body.style.overflow = previousOverflow;
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <>
      <div
        className={cx(styles.scrim, leaving && styles.scrimLeaving)}
        data-scrim=""
        aria-hidden="true"
        onClick={close}
      />
      <div
        role="dialog"
        aria-modal="true"
        data-detail-sheet=""
        ref={sheet}
        tabIndex={-1}
        className={cx(styles.panel, styles.sheet, leaving && styles.sheetLeaving)}
        aria-labelledby={titleId}
      >
        <div className={styles.panelHead}>
          <div>
            {kicker ? <div className={styles.panelKicker}>{kicker}</div> : null}
            <h2 id={titleId} className={styles.panelTitle}>
              {title}
            </h2>
          </div>
          <IconButton label="Close details" onClick={close}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className={styles.panelBody}>{children}</div>
        {footer ? <div className={styles.sheetFoot}>{footer}</div> : null}
      </div>
    </>
  );
}

/**
 * The title of one part of a sheet. It opens the part: a line and some room
 * are drawn above it, so the parts of a long sheet can be told apart at a glance.
 */
export function SheetHeading({ children }: { children: ReactNode }) {
  return <h3 className={styles.sheetHeading}>{children}</h3>;
}

/**
 * A modal, only for warnings and final confirmations (decision D21). Built on
 * the browser's own dialog, which keeps the keyboard inside it and closes on Escape.
 */
export function Modal({
  open,
  warning = false,
  kicker,
  title,
  onClose,
  actions,
  children,
}: {
  open: boolean;
  /** A warning uses the late colour in its header. */
  warning?: boolean;
  kicker?: string;
  title: string;
  onClose: () => void;
  /** The buttons, with the one that goes ahead last. */
  actions: ReactNode;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={styles.modal}
      aria-labelledby={titleId}
      aria-describedby={typeof children === 'string' ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={cx(styles.panelHead, warning && styles.panelHeadWarning)}>
        <span className={styles.modalMark} aria-hidden="true">
          {warning ? (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 4v.1" />
            </svg>
          ) : (
            <Glyph name="Decisions" size={22} />
          )}
        </span>
        <div>
          {kicker ? <div className={styles.panelKicker}>{kicker}</div> : null}
          <h2 id={titleId} className={styles.panelTitle}>
            {title}
          </h2>
        </div>
        <IconButton label="Close dialog" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </div>
      {children ? (
        <div id={descriptionId} className={styles.panelBody}>
          {children}
        </div>
      ) : null}
      <div className={styles.modalActions}>{actions}</div>
    </dialog>
  );
}

export interface NavEntry {
  href: string;
  label: string;
  /** One of the four section colours, for the small square. */
  section?: 'submissions' | 'reviews' | 'decisions' | 'registration';
  /** Shown as a badge, such as the number of papers needing reviewers. */
  count?: number;
}

/** The menu inside a conference. The current item is marked for screen readers too. */
export function NavMenu({
  label,
  entries,
  currentHref,
  onNavigate,
}: {
  label: string;
  entries: ReadonlyArray<NavEntry>;
  currentHref: string;
  /** Called with an entry's address the moment it is pressed, before its screen has loaded. */
  onNavigate?: (href: string) => void;
}) {
  // One highlight for the whole menu, which slides to the current item
  // instead of jumping. Until it has been measured, the item colours itself.
  const nav = useRef<HTMLElement>(null);
  const [glide, setGlide] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const item = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const measure = () => {
      setGlide(item?.offsetHeight ? { top: item.offsetTop, height: item.offsetHeight } : null);
    };
    measure();
    if (!item || !nav.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav.current);
    return () => observer.disconnect();
  }, [currentHref, entries]);

  return (
    <nav aria-label={label} className={styles.nav} ref={nav} data-glide={glide ? 'on' : undefined}>
      {glide ? (
        <span
          className={styles.navGlider}
          aria-hidden="true"
          style={{ transform: `translateY(${glide.top}px)`, height: glide.height }}
        />
      ) : null}
      {entries.map((entry) => (
        <Link
          key={entry.href}
          href={entry.href}
          className={styles.navItem}
          aria-current={entry.href === currentHref ? 'page' : undefined}
          onNavigate={onNavigate ? () => onNavigate(entry.href) : undefined}
        >
          <Glyph name={entry.label} />
          <span className={styles.navLabel}>{entry.label}</span>
          {entry.count === undefined ? null : (
            <span className={cx(styles.badge, styles.badgeAttention)}>{entry.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
