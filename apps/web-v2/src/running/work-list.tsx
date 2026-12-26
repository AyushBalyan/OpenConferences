import { Glyph } from '@/components/glyph';
import s from './work-list.module.css';

export function SummaryCards({
  cards,
  loading,
}: {
  cards: ReadonlyArray<{
    label: string;
    icon: string;
    count: number;
    detail: string;
    active: boolean;
    select: () => void;
  }>;
  loading: boolean;
}) {
  return (
    <div className={s.summary}>
      {cards.map((card) => (
        <button type="button" key={card.label} aria-pressed={card.active} onClick={card.select}>
          <span>
            <Glyph name={card.icon} size={16} />
            {card.label}
          </span>
          <strong>{loading ? '—' : card.count}</strong>
          <small>{loading ? '—' : card.detail}</small>
        </button>
      ))}
    </div>
  );
}

export function ListSearch({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={s.search}>
      <Glyph name="Search" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        maxLength={200}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function Initials({ name }: { name: string }) {
  return (
    <span className={s.initials} aria-hidden="true">
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join('')}
    </span>
  );
}

export function RowAction({ label }: { label: string }) {
  return (
    <span className={s.action} aria-hidden="true">
      {label} <Glyph name="Arrow" size={15} />
    </span>
  );
}
