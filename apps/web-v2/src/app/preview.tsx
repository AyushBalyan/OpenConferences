'use client';
import { useEffect, useRef, useState } from 'react';
import { Glyph } from '@/components/glyph';
import s from './landing.module.css';

import ui from './preview.module.css';
const metrics = [
  ['Submissions', '248', 'Submissions'],
  ['Reviews completed', '186', 'Reviews'],
  ['Acceptance rate', '42%', 'Decisions'],
  ['Registrations', '124', 'People'],
] as const;
const values = [8, 17, 13, 28, 21, 34, 52, 75];
function Trend() {
  const [week, setWeek] = useState(7);
  const points = values.map(
    (value, i) => [i * 100, 150 - (value * 134) / Math.max(...values)] as const,
  );
  const line = points
    .map(([x, y], i) =>
      i === 0 ? 'M0 ' + y : `C${x - 50} ${points[i - 1]![1]} ${x - 50} ${y} ${x} ${y}`,
    )
    .join(' ');
  return (
    <div className={s.trend}>
      <div>
        <strong>Submissions</strong>
        <output>
          Week {week + 1} · {values[week]}
        </output>
      </div>
      <div className={s.plot}>
        <svg viewBox="0 0 700 155" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--landing-area)" stopOpacity=".44" />
              <stop offset="1" stopColor="var(--landing-area)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[15, 60, 105, 150].map((y) => (
            <path key={y} d={'M0 ' + y + 'H700'} stroke="var(--line)" strokeDasharray="4 5" />
          ))}
          <path d={line + 'V155H0Z'} fill="url(#area)" />
          <path
            d={line}
            fill="none"
            stroke="var(--action)"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i style={{ left: (week / 7) * 100 + '%', top: (points[week]![1] / 155) * 100 + '%' }} />
        <input
          type="range"
          aria-label="Submissions by week"
          min="0"
          max="7"
          value={week}
          aria-valuetext={`Week ${week + 1}, ${values[week]}`}
          onChange={(e) => setWeek(Number(e.target.value))}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return;
            const rect = e.currentTarget.getBoundingClientRect();
            setWeek(
              Math.min(7, Math.max(0, Math.round((7 * (e.clientX - rect.left)) / rect.width))),
            );
          }}
        />
      </div>
      <div className={s.ticks}>
        {points.map(([x], i) => (
          <span key={x}>W{i + 1}</span>
        ))}
      </div>
    </div>
  );
}

const papers = [
  {
    id: 248,
    title: 'Mapping coastal change with satellite imagery',
    author: 'Nora Vega',
    status: 'In review',
    reviews: 2,
  },
  {
    id: 247,
    title: 'Forecasting floods in urban catchments',
    author: 'Elias Chen',
    status: 'Submitted',
    reviews: 0,
  },
  {
    id: 246,
    title: 'A shared vocabulary for sensor metadata',
    author: 'Maya Patel',
    status: 'Reviewed',
    reviews: 3,
  },
  {
    id: 245,
    title: 'Measuring drift in low-cost sensors',
    author: 'Luca Silva',
    status: 'In review',
    reviews: 1,
  },
] as const;

function Submissions() {
  const [filter, setFilter] = useState('All papers');
  return (
    <div className={ui.panel}>
      <div className={ui.filters} role="group" aria-label="Filter sample papers">
        {['All papers', 'Submitted', 'In review', 'Reviewed'].map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={filter === label}
            onClick={() => setFilter(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className={ui.list}>
        {papers
          .filter((p) => filter === 'All papers' || filter === p.status)
          .map((p) => (
            <li key={p.id}>
              <span className={ui.file}>
                <Glyph name="Submissions" size={20} />
              </span>
              <div>
                <strong>{p.title}</strong>
                <small>
                  #{p.id} · {p.author}
                </small>
              </div>
              <span className={ui.count}>{p.reviews}/3 reviews</span>
              <span className={ui.status} data-stage={p.status}>
                {p.status}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

const reviewers = [
  { name: 'Aisha Khan', initials: 'AK', done: 6, total: 6 },
  { name: 'Ravi Mehta', initials: 'RM', done: 4, total: 5 },
  { name: 'Sofia Costa', initials: 'SC', done: 3, total: 6 },
  { name: 'Leo Park', initials: 'LP', done: 2, total: 5 },
];

function Reviews() {
  const [selected, setSelected] = useState<number | null>(null);
  const reviewer = selected === null ? null : reviewers[selected];
  const done = reviewer?.done ?? 186;
  const total = reviewer?.total ?? 310;
  const progress = Math.round((done / total) * 100);
  return (
    <div className={ui.split}>
      <div className={ui.completion} aria-live="polite">
        <strong>{reviewer?.name ?? 'Review completion'}</strong>
        <div className={ui.ring}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="51" />
            <circle
              cx="60"
              cy="60"
              r="51"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - progress}
            />
          </svg>
          <b>{progress}%</b>
        </div>
        <small>
          {done} of {total} reviews complete
        </small>
      </div>
      <div className={ui.panel}>
        <div className={ui.row}>
          <strong>Reviewer workload</strong>
          <button type="button" disabled={!reviewer} onClick={() => setSelected(null)}>
            All reviewers
          </button>
        </div>
        {reviewers.map((r, i) => (
          <button
            type="button"
            className={ui.reviewer}
            aria-pressed={selected === i}
            key={r.name}
            onClick={() => setSelected(selected === i ? null : i)}
          >
            <span className={ui.avatar}>{r.initials}</span>
            <span>{r.name}</span>
            <span className={ui.track}>
              <i style={{ width: (r.done / r.total) * 100 + '%' }} />
            </span>
            <span>
              {r.done}/{r.total}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const outcomes = {
  Accept:
    'We’re pleased to accept your paper for the conference. Please upload the final manuscript.',
  Revise:
    'Please revise your paper in response to the reviewers’ comments and submit an updated manuscript.',
  Decline:
    'After considering the reviews, we’re unable to include your paper in this year’s programme.',
};
function Decisions() {
  const [choice, setChoice] = useState<keyof typeof outcomes>('Accept');
  const paper = papers[2];
  return (
    <div className={ui.decision}>
      <div className={ui.row}>
        <small>Paper #{paper.id}</small>
        <span className={ui.status} data-stage="Reviewed">
          3 reviews complete
        </span>
      </div>
      <h3>{paper.title}</h3>
      <div className={ui.options} role="group" aria-label="Preview a decision">
        {(['Accept', 'Revise', 'Decline'] as const).map((option, i) => (
          <button
            key={option}
            type="button"
            onClick={() => setChoice(option)}
            aria-pressed={choice === option}
          >
            <Glyph name={['Decisions', 'My reviews', 'Close'][i]!} size={16} />
            {option}
          </button>
        ))}
      </div>
      <div className={ui.letter} aria-live="polite">
        <strong>
          <Glyph name="Messages" />
          Decision letter preview
        </strong>
        <p key={choice}>
          Dear {paper.author},<br />
          {outcomes[choice]}
        </p>
      </div>
    </div>
  );
}

function Overview() {
  return (
    <>
      <div className={s.metrics}>
        {metrics.map(([label, value, icon]) => (
          <div key={label}>
            <span>
              <Glyph name={icon} size={16} />
              {label}
            </span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <Trend />
    </>
  );
}

const views = [
  { label: 'Overview', Panel: Overview },
  { label: 'Submissions', Panel: Submissions },
  { label: 'Reviews', Panel: Reviews },
  { label: 'Decisions', Panel: Decisions },
] as const;

const INTERVAL = 6000;

export function Preview({ name }: { name: string }) {
  const [active, setActive] = useState(0);
  const view = views[active]!;
  const frame = useRef<HTMLElement>(null);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const setPreference = () => setPlaying(!motion.matches);
    setPreference();
    motion.addEventListener('change', setPreference);

    let inView = !('IntersectionObserver' in window);
    const update = () => setVisible(inView && !document.hidden);
    const observer = inView
      ? null
      : new IntersectionObserver(([entry]) => {
          inView = !!entry?.isIntersecting;
          update();
        });
    if (frame.current) observer?.observe(frame.current);
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      motion.removeEventListener('change', setPreference);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(
      () => setActive((index) => (index + 1) % views.length),
      INTERVAL,
    );
    return () => window.clearTimeout(timer);
  }, [playing, visible, active]);

  const pause = () => setPlaying(false);

  return (
    <section ref={frame} className={s.frame} id="demo" aria-label="Interactive conference demo">
      <div className={s.preview}>
        <div className={s.sidebar}>
          <strong>
            <span>
              <Glyph name="Logo" size={21} />
            </span>
            {name}
          </strong>
          <small>Conference</small>
          {views.map(({ label }, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={active === i}
              onFocus={pause}
              onClick={() => {
                pause();
                setActive(i);
              }}
            >
              <Glyph name={label} size={17} />
              {label}
              {playing && visible && active === i && (
                <i
                  aria-hidden="true"
                  className={ui.timer}
                  style={{ animationDuration: INTERVAL + 'ms' }}
                />
              )}
            </button>
          ))}
        </div>
        <div className={s.canvas}>
          <div className={s.title}>
            <h2 key={active} className={ui.heading} aria-live={playing ? 'off' : 'polite'}>
              {active === 0 ? 'Conference overview' : view.label}
            </h2>
            <div className={ui.playback}>
              <span>Sample data</span>
              <button
                type="button"
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                title={playing ? 'Pause preview' : 'Play preview'}
                onClick={() => setPlaying((value) => !value)}
              >
                <svg
                  viewBox="0 0 20 20"
                  width="16"
                  height="16"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d={playing ? 'M5 3h3.5v14H5zM11.5 3H15v14h-3.5z' : 'M5 2.5v15L17 10z'} />
                </svg>
              </button>
            </div>
          </div>
          <div className={ui.stage} key={view.label} onFocus={pause} onPointerDown={pause}>
            <view.Panel />
          </div>
        </div>
      </div>
    </section>
  );
}
