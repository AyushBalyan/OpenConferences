'use client';

import type { ReactNode } from 'react';
import { Button } from './buttons';
import { Skeleton } from './feedback';
import styles from './ui.module.css';

export interface Column<Row> {
  key: string;
  heading: string;
  cell: (row: Row) => ReactNode;
}

/**
 * The one list every dense screen uses. A row can be selected to open its
 * details in a side panel. On a narrow screen the list scrolls sideways inside
 * its box.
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
  onShowMore,
  empty,
}: {
  /** Read out by screen readers, such as "Papers that need reviewers". */
  caption: string;
  columns: ReadonlyArray<Column<Row>>;
  rows: ReadonlyArray<Row>;
  rowKey: (row: Row) => string;
  selectedKey?: string | null;
  onSelect?: (row: Row) => void;
  loading?: boolean;
  /** How many rows exist in all, when more can be shown. */
  total?: number;
  onShowMore?: () => void;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
}) {
  if (!loading && rows.length === 0 && empty) return <div className={styles.listBox}>{empty}</div>;

  return (
    <div className={styles.listBox}>
      <div className={styles.listScroll}>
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
                  onClick={onSelect ? () => onSelect(row) : undefined}
                >
                  {columns.map((column, index) => (
                    <td key={column.key}>
                      {index === 0 && onSelect ? (
                        <button
                          type="button"
                          className={styles.rowButton}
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
              ? [0, 1, 2].map((line) => (
                  <tr key={`loading-${line}`}>
                    {columns.map((column, index) => (
                      <td key={column.key}>
                        <Skeleton width={index === 0 ? '60%' : '70px'} />
                      </td>
                    ))}
                  </tr>
                ))
              : null}
          </tbody>
        </table>
      </div>
      {total !== undefined ? (
        <div className={styles.listFoot}>
          <span>
            Showing {rows.length} of {total}
          </span>
          {onShowMore && rows.length < total ? (
            <Button kind="quiet" onClick={onShowMore}>
              Show more
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
