'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Button, cx } from './buttons';
import { Skeleton } from './feedback';
import styles from './ui.module.css';

export interface Column<Row> {
  key: string;
  heading: string;
  cell: (row: Row) => ReactNode;
}

/** How many rows a list shows at once. The rest are reached by scrolling inside its box. */
export const LIST_ROWS_SHOWN = 20;

/**
 * The one list every dense screen uses. A row can be selected to open its
 * details in a side panel. Its box grows up to twenty rows, so additional rows scroll inside the
 * box, under headings that stay in place, and a list that is fetched a page
 * at a time asks for the next page when its end comes into view. On a narrow
 * screen each record shows its own field labels.
 */
export function DataList<Row>({
  caption,
  columns,
  rows,
  rowKey,
  selectedKey,
  onSelect,
  loading = false,
  total,
  hasMore = false,
  onReachEnd,
  empty,
  failure,
}: {
  /** Read out by screen readers, such as "Papers that need reviewers". */
  caption: string;
  columns: ReadonlyArray<Column<Row>>;
  rows: ReadonlyArray<Row>;
  rowKey: (row: Row) => string;
  selectedKey?: string | null;
  onSelect?: (row: Row) => void;
  loading?: boolean;
  /** How many rows exist in all, when that is known. */
  total?: number;
  /** True while the server has rows that are not loaded yet. */
  hasMore?: boolean;
  /** Called when the end of the loaded rows scrolls into view, to load the next ones. */
  onReachEnd?: () => void;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  failure?: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const reach = useRef(onReachEnd);
  reach.current = onReachEnd;
  const wantsMore = !failure && hasMore && !loading && Boolean(onReachEnd);

  // The next rows are asked for when the end of the list comes into view.
  useEffect(() => {
    const mark = end.current;
    if (!wantsMore || !mark || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) reach.current?.();
      },
      { root: scroll.current, rootMargin: '200px' },
    );
    watcher.observe(mark);
    return () => watcher.disconnect();
  }, [wantsMore, rows.length]);

  const summary = (
    <span className={styles.fileInput} role="status" aria-atomic="true">
      {loading
        ? 'Loading ' + caption
        : caption + ': ' + rows.length + (total !== undefined ? ' of ' + total : '') + ' shown'}
    </span>
  );
  if (failure) return <>{failure}</>;
  if (!loading && rows.length === 0 && empty) {
    return (
      <div className={styles.listBox}>
        {summary}
        <div className={cx(styles.listScroll, styles.listEmpty)}>{empty}</div>
      </div>
    );
  }

  return (
    <div className={styles.listBox}>
      {summary}
      <div ref={scroll} className={styles.listScroll}>
        <table className={styles.list} aria-busy={loading || undefined}>
          <caption className={styles.fileInput}>{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  {column.heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = rowKey(row);
              return (
                <tr
                  key={key}
                  aria-selected={onSelect ? key === selectedKey : undefined}
                  onClick={
                    onSelect
                      ? (event) => {
                          if (
                            (event.target as Element).closest(
                              'a,button,input,select,textarea,label',
                            )
                          )
                            return;
                          event.currentTarget
                            .querySelector('button')
                            ?.focus({ preventScroll: true });
                          onSelect(row);
                        }
                      : undefined
                  }
                >
                  {columns.map((column, index) => (
                    <td key={column.key} data-label={column.heading}>
                      {index === 0 && onSelect ? (
                        <button
                          type="button"
                          className={styles.rowButton}
                          aria-expanded={
                            selectedKey === undefined ? undefined : key === selectedKey
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(row);
                          }}
                        >
                          {column.cell(row)}
                        </button>
                      ) : (
                        column.cell(row)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
            {loading
              ? [0, 1, 2, 3, 4, 5].map((line) => (
                  <tr aria-hidden="true" key={`loading-${line}`}>
                    {columns.map((column, index) => (
                      <td key={column.key} data-label={column.heading}>
                        {index === 0 ? (
                          <span className={styles.skeletonGroup}>
                            <Skeleton width={line % 2 === 0 ? '62%' : '48%'} />
                            <Skeleton width="28%" />
                          </span>
                        ) : (
                          <Skeleton width="70px" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              : null}
          </tbody>
        </table>
        <div ref={end} aria-hidden="true" />
      </div>
      {total !== undefined || hasMore ? (
        <div className={styles.listFoot}>
          <span>
            {total !== undefined
              ? `Showing ${rows.length} of ${total}`
              : `Showing the first ${rows.length}`}
          </span>
          {/* Scrolling to the end loads more by itself; the button does the same from the keyboard. */}
          {hasMore && onReachEnd ? (
            <Button kind="quiet" busy={loading} onClick={onReachEnd}>
              Show more
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
