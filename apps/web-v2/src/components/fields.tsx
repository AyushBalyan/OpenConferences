'use client';

import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { CloseIcon, cx } from './buttons';
import styles from './ui.module.css';

interface FieldText {
  /** Sits above the field. */
  label: string;
  /** A short note on what to enter. */
  hint?: string;
  /** Says what to do to fix the value. Shown under the field it belongs to. */
  error?: string;
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function FieldShell({
  id,
  label,
  hint,
  error,
  children,
}: FieldText & { id: string; children: ReactNode }) {
  return (
    <div className={styles.fieldWrap}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {children}
      {hint ? (
        <span id={`${id}-hint`} className={styles.hint}>
          {hint}
        </span>
      ) : null}
      <span
        id={`${id}-error`}
        className={error ? styles.error : styles.fileInput}
        aria-live="polite"
        aria-atomic="true"
      >
        {error}
      </span>
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  ...rest
}: FieldText & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId();
  const id = rest.id ?? generated;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        type="text"
        {...rest}
        id={id}
        className={styles.field}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={
          [rest['aria-describedby'], describedBy(id, hint, error)].filter(Boolean).join(' ') ||
          undefined
        }
      />
    </FieldShell>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ...rest
}: FieldText & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const generated = useId();
  const id = rest.id ?? generated;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea
        rows={3}
        {...rest}
        id={id}
        className={cx(styles.field, styles.textarea)}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={
          [rest['aria-describedby'], describedBy(id, hint, error)].filter(Boolean).join(' ') ||
          undefined
        }
      />
    </FieldShell>
  );
}

export function SelectField({
  label,
  hint,
  error,
  children,
  ...rest
}: FieldText & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId();
  const id = rest.id ?? generated;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <select
        {...rest}
        id={id}
        className={styles.field}
        aria-invalid={error ? true : rest['aria-invalid']}
        aria-describedby={
          [rest['aria-describedby'], describedBy(id, hint, error)].filter(Boolean).join(' ') ||
          undefined
        }
      >
        {children}
      </select>
    </FieldShell>
  );
}

/** A checkbox or radio button with its label beside it. */
export function Choice({
  label,
  type = 'checkbox',
  ...rest
}: { label: string; type?: 'checkbox' | 'radio' } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
>) {
  return (
    <label className={styles.choice}>
      <input type={type} {...rest} />
      {label}
    </label>
  );
}

export interface OptionCard<Value extends string> {
  value: Value;
  label: string;
  /** One line saying what choosing it means. */
  text?: string;
}

/**
 * A choice of one from a few, each on its own card with a line saying what it
 * means. For a decision that deserves reading before it is made; a long or
 * plain list stays a SelectField.
 */
export function OptionCards<Value extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: ReadonlyArray<OptionCard<Value>>;
  value: Value | null;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.optionCards}>
      <legend className={styles.label}>{legend}</legend>
      <div className={styles.optionGrid}>
        {options.map((option) => {
          const labelId = `${name}-${option.value}-label`;
          const textId = `${name}-${option.value}-text`;
          return (
            <label
              key={option.value}
              className={styles.optionCard}
              data-checked={option.value === value ? '' : undefined}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={option.value === value}
                aria-labelledby={labelId}
                aria-describedby={option.text ? textId : undefined}
                onChange={() => onChange(option.value)}
              />
              <span>
                <span id={labelId} className={styles.optionLabel}>
                  {option.label}
                </span>
                {option.text ? (
                  <span id={textId} className={styles.optionText}>
                    {option.text}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A box to drop one file on, which also opens the file chooser when pressed. */
export function FileDrop({
  label,
  hint,
  accept,
  onFile,
}: {
  label: string;
  hint?: string;
  accept?: string;
  onFile: (file: File) => void;
}) {
  const [over, setOver] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const take = (file: File | undefined) => {
    if (!file) return;
    setName(file.name);
    onFile(file);
  };
  return (
    <label
      className={cx(styles.fileDrop, over && styles.fileDropOver)}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files[0]);
      }}
    >
      <input
        type="file"
        accept={accept}
        className={styles.fileInput}
        onChange={(event) => take(event.target.files?.[0])}
      />
      <span className={styles.label}>{name ?? label}</span>
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  );
}

/**
 * Short pieces of text added one at a time, such as keywords. Enter or a comma
 * adds what was typed; each one can be removed again.
 */
export function TagField({
  label,
  hint,
  tags,
  placeholder,
  onAdd,
  onRemove,
}: {
  label: string;
  hint?: string;
  tags: ReadonlyArray<string>;
  placeholder?: string;
  /** Called with what was typed. The owner decides whether it becomes a tag. */
  onAdd: (text: string) => void;
  onRemove: (tag: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const add = () => {
    if (text.trim()) onAdd(text);
    setText('');
  };
  return (
    <div className={styles.fieldWrap}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.tags}>
        {tags.map((tag) => (
          <span key={tag} className={styles.tag}>
            {tag}
            <button
              type="button"
              className={styles.tagRemove}
              aria-label={`Remove ${tag}`}
              onClick={() => onRemove(tag)}
            >
              <CloseIcon />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={text}
          placeholder={placeholder}
          className={cx(styles.field, styles.tagField)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => setText(event.target.value)}
          onBlur={add}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add();
            }
          }}
        />
      </div>
      {hint ? (
        <span id={`${id}-hint`} className={styles.hint}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/** How far something with a known size has got, such as an upload. */
export function ProgressBar({ label, value }: { label: string; value: number }) {
  const percent = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <progress className={styles.progress} max={100} value={percent} aria-label={label}>
      {percent}%
    </progress>
  );
}
