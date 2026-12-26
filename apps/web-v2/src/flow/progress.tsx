import { Glyph } from '@/components/glyph';
import s from './participant.module.css';

type Step = { label: string; target: string; done: boolean };
export function FormProgress({ title, steps }: { title: string; steps: Step[] }) {
  const complete = steps.filter((step) => step.done).length;
  return (
    <nav aria-label={title} className={s.progress}>
      <div>
        <h2>{title}</h2>
        <strong>
          {complete} / {steps.length}
        </strong>
      </div>
      <div className={s.track} aria-hidden="true">
        <span style={{ width: (complete / steps.length) * 100 + '%' }} />
      </div>
      {steps.map((step, i) => (
        <button
          key={step.target}
          type="button"
          data-done={step.done}
          onClick={() => {
            const target = document.getElementById(step.target);
            target?.scrollIntoView({
              block: 'start',
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
            });
            target
              ?.querySelector<HTMLElement>(
                'input:not(:disabled),textarea,select:not(:disabled),button:not(:disabled)',
              )
              ?.focus({ preventScroll: true });
          }}
        >
          <span>{step.done ? <Glyph name="Decisions" size={18} /> : i + 1}</span>
          {step.label}
          <small>{step.done ? 'Complete' : 'Incomplete'}</small>
          <Glyph name="Next" size={15} />
        </button>
      ))}
    </nav>
  );
}
