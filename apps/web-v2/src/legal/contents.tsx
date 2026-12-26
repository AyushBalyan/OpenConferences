'use client';
import { useEffect, useRef, useState } from 'react';
import s from './legal.module.css';

export function Contents({ sections }: { sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState(0);
  const panel = useRef<HTMLDetailsElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const mobile = matchMedia('(max-width: 820px)');
    const resize = () => {
      if (panel.current) panel.current.open = !mobile.matches;
    };
    const blocks = sections.map(({ id }) => document.getElementById(id));
    const update = () => {
      let current = 0;
      blocks.forEach((node, i) => {
        if (node && node.getBoundingClientRect().top <= 105) current = i;
      });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2)
        current = blocks.length - 1;
      setActive(current);
    };
    resize();
    update();
    mobile.addEventListener('change', resize);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      mobile.removeEventListener('change', resize);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [sections]);
  useEffect(() => {
    const box = list.current;
    const item = box?.children[active];
    if (!box || !item || box.contains(document.activeElement)) return;
    const bounds = box.getBoundingClientRect(),
      row = item.getBoundingClientRect();
    if (row.top < bounds.top) box.scrollTop += row.top - bounds.top;
    if (row.bottom > bounds.bottom) box.scrollTop += row.bottom - bounds.bottom;
  }, [active]);
  return (
    <nav
      aria-label="Contents"
      className={s.contents}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel.current?.open) {
          panel.current.open = false;
          panel.current.querySelector('summary')?.focus();
        }
      }}
    >
      <details ref={panel}>
        <summary>
          Contents{' '}
          <span>
            {active + 1} / {sections.length}
          </span>
        </summary>
        <ol ref={list}>
          {sections.map(({ id, title }, i) => (
            <li key={id}>
              <a
                aria-current={active === i ? 'location' : undefined}
                href={'#' + id}
                onClick={() => {
                  if (panel.current && matchMedia('(max-width: 820px)').matches)
                    panel.current.open = false;
                }}
              >
                <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                {title}
              </a>
            </li>
          ))}
        </ol>
      </details>
    </nav>
  );
}
