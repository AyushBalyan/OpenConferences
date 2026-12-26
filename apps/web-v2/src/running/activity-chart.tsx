'use client';
import { useId, useMemo, useState, type CSSProperties } from 'react';
import { Glyph } from '@/components/glyph';
import {
  periods,
  defaultUnit,
  trendPath,
  type Unit,
  type Period,
  type DailyCount,
} from '@/lib/periods';
import s from './dashboard.module.css';

const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: '2-digit',
  timeZone: 'UTC',
});
const dateLabel = (p: Period, unit: Unit) =>
  unit === 'Months' ? month.format(p.start) : short.format(p.start);
function fullLabel(p: Period, unit: Unit) {
  return (
    (unit === 'Weeks' ? 'Week of ' : '') +
    new Intl.DateTimeFormat('en-GB', {
      day: unit === 'Months' ? undefined : 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(p.start)
  );
}
const X = 800;
const LIMIT = 14;
const fmt = (n: number) => n.toLocaleString('en-GB');

export function ActivityChart({ data }: { data: DailyCount[] }) {
  const [unit, setUnit] = useState(() => defaultUnit(data));
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const id = useId().replace(/:/g, '');
  const rows = useMemo(() => periods(data, unit), [data, unit]);
  const start = Math.max(0, rows.length - LIMIT - offset);
  const visible = rows.slice(start, start + LIMIT);
  const n = visible.length;
  const index = Math.min(n - 1, hover ?? selected ?? n - 1);
  const focus = visible[index];
  const prev = rows[start + index - 1];
  const max = Math.max(1, ...visible.map((p) => p.count));
  const total = visible.at(-1)?.total ?? 0;
  const scale = Math.max(1, total);
  const step = X / Math.max(n, 1);
  const points = visible.map((p, i) => ({ x: step * (i + 0.5), y: 153 - (121 * p.total) / scale }));
  const point = points[index];
  const curve = trendPath(points);
  const change = (u: Unit, skip = 0) => {
    setUnit(u);
    setOffset(skip);
    setHover(null);
    setSelected(null);
  };
  const pick = (i: number) => {
    setSelected(Math.max(0, Math.min(n - 1, i)));
    setHover(null);
  };
  const nearest = (el: HTMLElement, x: number) => {
    const box = el.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor(((x - box.left) * n) / box.width)));
  };
  const recent = rows
    .slice(Math.max(0, start + index - 2), start + index + 1)
    .reverse()
    .map((p) => ({ label: dateLabel(p, unit), count: p.count }));
  const busiest =
    focus?.days
      .slice()
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map((d) => ({ label: short.format(new Date(d.date)), count: d.count })) ?? [];
  const breakdown = unit === 'Days' ? recent : busiest;
  const peak = Math.max(1, ...breakdown.map((d) => d.count));
  const delta = focus && prev ? focus.count - prev.count : null;

  return (
    <section className={s.activity} aria-label="Submission activity">
      <header className={s.chartHeader}>
        <div>
          <h2>Submissions</h2>
          <p>Submitted papers by creation date, in UTC.</p>
        </div>
        <div className={s.keys}>
          <span>
            <i />
            New papers
          </span>
          <span>
            <i />
            Running total
          </span>
        </div>
        <div className={s.switch} role="group" aria-label="Group by">
          {(['Days', 'Weeks', 'Months'] as Unit[]).map((u) => (
            <button type="button" key={u} aria-pressed={unit === u} onClick={() => change(u)}>
              {u}
            </button>
          ))}
        </div>
      </header>
      {!focus || !point ? (
        <p className={s.empty}>Activity will appear here when papers arrive.</p>
      ) : (
        <div className={s.chartBody}>
          <div className={s.graph}>
            <div className={s.axis} aria-hidden="true">
              <span>{fmt(total)}</span>
              <span>0</span>
              <span>{fmt(max)}</span>
              <span>0</span>
            </div>
            <div
              className={s.plot}
              role="slider"
              aria-label="Explore submission periods"
              tabIndex={0}
              aria-valuemin={1}
              aria-valuemax={n}
              aria-valuenow={index + 1}
              aria-valuetext={
                fullLabel(focus, unit) +
                ', ' +
                focus.count +
                ' new papers, ' +
                focus.total +
                ' cumulative'
              }
              onKeyDown={(e) => {
                const keys: Record<string, number> = {
                  ArrowRight: index + 1,
                  ArrowUp: index + 1,
                  ArrowLeft: index - 1,
                  ArrowDown: index - 1,
                  Home: 0,
                  End: n - 1,
                };
                if (Object.hasOwn(keys, e.key)) {
                  e.preventDefault();
                  pick(keys[e.key]!);
                }
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse') setHover(nearest(e.currentTarget, e.clientX));
              }}
              onPointerLeave={() => setHover(null)}
              onClick={(e) => pick(nearest(e.currentTarget, e.clientX))}
            >
              <svg
                viewBox="0 0 800 300"
                preserveAspectRatio="none"
                aria-hidden="true"
                key={unit + start}
              >
                <defs>
                  <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor="var(--plot-green)" stopOpacity=".22" />
                    <stop offset="1" stopColor="var(--plot-green)" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                <rect
                  x={point.x - Math.min(step * 0.46, 32)}
                  y="8"
                  width={Math.min(step * 0.92, 64)}
                  height="287"
                  rx="12"
                  className={s.band}
                />
                <path d="M0 153H800M0 291H800" className={s.rule} />
                <path
                  d={curve + ' L' + points[n - 1]!.x + ' 153 L' + points[0]!.x + ' 153 Z'}
                  fill={'url(#' + id + ')'}
                  className={s.area}
                />
                <path
                  d={curve}
                  pathLength={1}
                  className={s.curve}
                  vectorEffect="non-scaling-stroke"
                />
                {visible.map((p, i) => {
                  const h = (105 * p.count) / max;
                  const width = Math.min(34, step * 0.52);
                  return (
                    <rect
                      className={s.column}
                      key={p.start}
                      x={points[i]!.x - width / 2}
                      y={291 - h}
                      width={width}
                      height={h}
                      rx={Math.min(8, h / 2)}
                      data-selected={index === i}
                      style={{ animationDelay: 120 + 28 * i + 'ms' }}
                    />
                  );
                })}
              </svg>
              <i
                className={s.point}
                style={{ left: (point.x / X) * 100 + '%', top: point.y / 3 + '%' }}
              />
              <div
                className={s.tip}
                style={{
                  left: 'clamp(38px,' + (point.x / X) * 100 + '%,calc(100% - 38px))',
                  top: point.y / 3 + '%',
                }}
              >
                <strong>{fmt(focus.total)}</strong>total
              </div>
              <div className={s.dates}>
                {visible.map((p, i) => (
                  <span
                    key={p.start}
                    data-active={index === i}
                    data-sparse={n > 7 && Math.abs(index - i) < 2 && index !== i}
                    data-hide={n > 7 && index !== i && i % 3 !== 0}
                  >
                    <b>{dateLabel(p, unit)}</b>
                  </span>
                ))}
              </div>
            </div>
            <div className={s.paging}>
              <button
                disabled={!start}
                aria-label="Earlier periods"
                onClick={() => change(unit, Math.min(rows.length - LIMIT, offset + LIMIT))}
              >
                <Glyph name="Previous" size={15} />
              </button>
              <span>
                {dateLabel(visible[0]!, unit)}
                {unit !== 'Months' &&
                new Date(visible[0]!.start).getUTCFullYear() !==
                  new Date(visible[n - 1]!.start).getUTCFullYear()
                  ? ' ' + new Date(visible[0]!.start).getUTCFullYear()
                  : ''}
                {n > 1 ? ' – ' + dateLabel(visible[n - 1]!, unit) : ''}
                {unit !== 'Months' ? ' ' + new Date(visible[n - 1]!.start).getUTCFullYear() : ''}
              </span>
              <button
                disabled={offset === 0}
                aria-label="Later periods"
                onClick={() => change(unit, Math.max(0, offset - LIMIT))}
              >
                <Glyph name="Next" size={15} />
              </button>
            </div>
          </div>
          <div className={s.inspect}>
            <div className={s.between}>
              <span className={s.tag}>
                {start + index === rows.length - 1 ? 'Latest' : unit.slice(0, -1)}
              </span>
              <div className={s.pair}>
                <button
                  aria-label="Previous period"
                  disabled={index === 0}
                  onClick={() => pick(index - 1)}
                >
                  <Glyph name="Previous" size={15} />
                </button>
                <button
                  aria-label="Next period"
                  disabled={index === n - 1}
                  onClick={() => pick(index + 1)}
                >
                  <Glyph name="Next" size={15} />
                </button>
              </div>
            </div>
            <h3>{fullLabel(focus, unit)}</h3>
            <dl>
              <div>
                <dt>New</dt>
                <dd>{fmt(focus.count)}</dd>
              </div>
              <div>
                <dt>Change</dt>
                <dd>{delta === null ? '—' : (delta > 0 ? '+' : '') + fmt(delta)}</dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd>{fmt(focus.total)}</dd>
              </div>
            </dl>
            <p>{unit === 'Days' ? 'Recent days' : 'Busiest days'}</p>
            {breakdown.length ? (
              breakdown.map((d, i) => (
                <div key={d.label} className={s.mini}>
                  <span>
                    <Glyph name="Calendar" size={15} />
                  </span>
                  <div>
                    <div className={s.between}>
                      {d.label}
                      <strong>{fmt(d.count)}</strong>
                    </div>
                    <div className={s.track}>
                      <i
                        style={
                          {
                            width: (d.count / peak) * 100 + '%',
                            background: [
                              'var(--plot-teal)',
                              'var(--plot-green)',
                              'var(--plot-gold)',
                            ][i],
                          } as CSSProperties
                        }
                      />
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p>No new papers this period.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
