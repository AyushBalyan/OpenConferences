'use client';

import { useState } from 'react';
import {
  Button,
  IconButton,
  Choice,
  LockedSection,
  Message,
  TextField,
  Loading,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import {
  CRITERIA_LIMIT,
  formIssues,
  toCriteria,
  type CriterionDraft,
} from '@/lib/review-form-edit';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import type { ReviewFormDto } from '@openconferences/schemas';
import { Glyph } from '@/components/glyph';
import s from './editors.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Fixed = 'recommendation' | 'confidence' | 'commentsToAuthors' | 'commentsToChairs';

const FIXED: ReadonlyArray<{ key: Fixed; label: string; what: string }> = [
  {
    key: 'recommendation',
    label: 'Recommendation',
    what: 'From strong accept to strong reject.',
  },
  { key: 'confidence', label: 'Confidence', what: 'How sure the reviewer is of their review.' },
  {
    key: 'commentsToAuthors',
    label: 'Comments for the authors',
    what: 'The authors read these once the reviews are shared.',
  },
  {
    key: 'commentsToChairs',
    label: 'Comments for the committee',
    what: 'Only the people who run reviews read these.',
  },
];

function draftOf({ version, definition: d }: ReviewFormDto) {
  return {
    version,
    criteria: d.criteria.map((c): CriterionDraft => ({
      ...c,
      id: c.key,
      min: String(c.min),
      max: String(c.max),
    })),
    required: {
      recommendation: d.recommendation.required,
      confidence: d.confidence.required,
      commentsToAuthors: d.commentsToAuthors.required,
      commentsToChairs: d.commentsToChairs.required,
    },
    confidence: { min: String(d.confidence.min), max: String(d.confidence.max) },
  };
}

export function ReviewForm() {
  const { id: conferenceId } = useConference();
  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.review.getReviewForm({ params: { conferenceId } }),
        200,
        'We couldn’t load the review form.',
      ),
    [conferenceId],
    { remember: 'settings-review-form' },
  );
  const [draft, setDraft] = useState<ReturnType<typeof draftOf> | null>(null);
  const [saved, setSaved] = useState<ReviewFormDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [announcement, announce] = useState('');
  if (loaded.state === 'failed')
    return (
      <Message tone="danger">
        {loaded.problem} <Button onClick={loaded.reload}>Retry</Button>
      </Message>
    );
  if (loaded.state === 'loading') return <Loading label="Loading the review form" shape="form" />;
  const current = draftOf(saved && saved.version > loaded.data.version ? saved : loaded.data);
  const form = draft ?? current;
  const { criteria, confidence, required, version } = form;
  const editing = !!draft;
  const changed = editing && JSON.stringify(current) !== JSON.stringify(form);
  const stale = version !== current.version;
  const issues = formIssues(criteria, confidence);
  const start = () => {
    setDraft(current);
    setNote(null);
    announce('');
  };
  const update = (patch: Partial<typeof form>) => {
    setNote(null);
    setDraft({ ...form, ...patch });
  };
  const edit = (id: string, patch: Partial<CriterionDraft>) =>
    update({ criteria: criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const move = (index: number, step: number) => {
    const next = [...criteria];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + step, 0, item);
    update({ criteria: next });
    announce(
      `${item.label || 'Criterion'} moved to position ${index + step + 1} of ${next.length}.`,
    );
  };
  const save = async () => {
    if (!changed || busy || issues.length || stale) return;
    setBusy(true);
    try {
      const result = expectStatus(
        await api.review.updateReviewForm({
          params: { conferenceId },
          body: {
            version,
            definition: {
              criteria: toCriteria(criteria),
              recommendation: { required: required.recommendation },
              confidence: {
                required: required.confidence,
                min: Number(confidence.min),
                max: Number(confidence.max),
              },
              commentsToAuthors: { required: required.commentsToAuthors },
              commentsToChairs: { required: required.commentsToChairs },
            },
          },
        }),
        200,
        'We couldn’t save the review form. Try again.',
      );
      setSaved(result);
      setDraft(null);
      loaded.reload();
      setNote({ tone: 'good', text: `The review form is saved as version ${result.version}.` });
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, 'We couldn’t save the review form. Try again.'),
      });
    } finally {
      setBusy(false);
    }
  };
  const range = (
    item: { min: string; max: string },
    change: (patch: Partial<typeof confidence>) => void,
    unit: string,
    error?: string,
  ) => (
    <div className={s.range}>
      {(['min', 'max'] as const).map((bound) => (
        <TextField
          key={bound}
          label={`${bound === 'min' ? 'Lowest' : 'Highest'} ${unit}`}
          inputMode="numeric"
          size={4}
          value={item[bound]}
          error={bound === 'max' ? error : undefined}
          onChange={(e) => change({ [bound]: e.target.value })}
        />
      ))}
    </div>
  );
  const requiredCount =
    criteria.filter((c) => c.required).length + Object.values(required).filter(Boolean).length;
  return (
    <>
      {note && !editing ? <Message tone={note.tone}>{note.text}</Message> : null}
      <div className={s.layout}>
        <div className={s.main}>
          <LockedSection title="Scored criteria" editing={editing} onEdit={start}>
            <p className={s.hint}>
              Reviewers see these scores in order.{' '}
              {editing
                ? 'Use whole numbers from 0 to 10.'
                : 'Edit the form to change the order or scoring scales.'}
            </p>
            <span role="status" className={s.hidden}>
              {announcement}
            </span>
            {criteria.length === 0 ? (
              <p className={s.empty}>No scored criteria. Reviewers only see the questions below.</p>
            ) : null}
            <div>
              {criteria.map((c, i) => {
                const name = c.label.trim() || `criterion ${i + 1}`;
                const errors = issues.filter((issue) => issue.id === c.id);
                const position = <span className={s.number}>{String(i + 1).padStart(2, '0')}</span>;
                return (
                  <fieldset
                    key={c.id}
                    aria-label={`Criterion ${i + 1}`}
                    className={s.item}
                    disabled={busy}
                  >
                    {editing ? (
                      <>
                        <div className={s.row}>
                          {position}
                          <div className={s.position}>
                            <b>Criterion {i + 1}</b>
                          </div>
                          <div className={s.tools}>
                            {[-1, 1].map((step) => {
                              const label = `Move ${name} ${step === 1 ? 'down' : 'up'}`;
                              return (
                                <IconButton
                                  key={step}
                                  label={label}
                                  title={label}
                                  disabled={i + step < 0 || i + step >= criteria.length}
                                  onClick={() => move(i, step)}
                                >
                                  <span className={step === 1 ? s.down : s.up}>
                                    <Glyph name="Arrow" />
                                  </span>
                                </IconButton>
                              );
                            })}
                            <IconButton
                              label={`Remove ${name}`}
                              title="Remove criterion"
                              onClick={() => {
                                update({ criteria: criteria.filter((row) => row.id !== c.id) });
                                announce(`Removed ${name}.`);
                              }}
                            >
                              <Glyph name="Close" />
                            </IconButton>
                          </div>
                        </div>
                        <div className={s.fields}>
                          <TextField
                            id={`criterion-${c.id}`}
                            label="Name"
                            maxLength={80}
                            value={c.label}
                            error={errors.find((e) => e.field === 'name')?.message}
                            onChange={(e) => edit(c.id, { label: e.target.value })}
                          />
                          {range(
                            c,
                            (patch) => edit(c.id, patch),
                            'score',
                            errors.find((e) => e.field === 'range')?.message,
                          )}
                        </div>
                        <Choice
                          label="Required score"
                          checked={c.required}
                          onChange={(e) => edit(c.id, { required: e.target.checked })}
                        />
                      </>
                    ) : (
                      <div className={s.row}>
                        {position}
                        <div className={s.grow}>
                          <strong>{c.label}</strong>
                          <small>{c.required ? 'Required' : 'Optional'}</small>
                        </div>
                        <div
                          className={s.scale}
                          role="group"
                          aria-label={`Scores from ${c.min} to ${c.max}`}
                        >
                          {Array.from({ length: Number(c.max) - Number(c.min) + 1 }, (_, j) => (
                            <span key={j}>{Number(c.min) + j}</span>
                          ))}
                        </div>
                      </div>
                    )}
                  </fieldset>
                );
              })}
            </div>
            {editing ? (
              <div className={s.spread}>
                <Button
                  kind="second"
                  disabled={busy || criteria.length >= CRITERIA_LIMIT}
                  onClick={() => {
                    const id = crypto.randomUUID();
                    update({
                      criteria: [
                        ...criteria,
                        { id, key: null, label: '', min: '1', max: '5', required: true },
                      ],
                    });
                    requestAnimationFrame(() =>
                      document.getElementById(`criterion-${id}`)?.focus(),
                    );
                  }}
                >
                  <Glyph name="Create a conference" />
                  Add a criterion
                </Button>
                <small>
                  {criteria.length} of {CRITERIA_LIMIT} criteria
                </small>
              </div>
            ) : null}
          </LockedSection>
          <LockedSection title="Review questions" editing={editing} onEdit={start}>
            <div>
              {FIXED.map(({ key, label, what }) => (
                <div className={s.item} key={key}>
                  <div className={s.row}>
                    <div className={s.grow}>
                      <strong>
                        {label}
                        {key === 'confidence' && !editing
                          ? ` · ${confidence.min}–${confidence.max}`
                          : ''}
                      </strong>
                      <small>{what}</small>
                    </div>
                    {editing ? (
                      <Choice
                        label="Required"
                        aria-label={`${label} is required`}
                        disabled={busy}
                        checked={required[key]}
                        onChange={(e) =>
                          update({ required: { ...required, [key]: e.target.checked } })
                        }
                      />
                    ) : (
                      <span className={s.tag} data-required={required[key]}>
                        {required[key] ? 'Required' : 'Optional'}
                      </span>
                    )}
                  </div>
                  {key === 'confidence' && editing ? (
                    <fieldset className={s.plain} disabled={busy}>
                      {range(
                        confidence,
                        (patch) => update({ confidence: { ...confidence, ...patch } }),
                        'confidence',
                        issues.find((e) => e.id === null && e.field === 'range')?.message,
                      )}
                    </fieldset>
                  ) : null}
                </div>
              ))}
            </div>
          </LockedSection>
        </div>
        <div role="complementary" aria-label="Form version" className={s.rail}>
          <div className={s.summary}>
            <div className={s.spread}>
              <Glyph name="Reviews" size={22} />
              <span className={s.pill}>Version {version}</span>
            </div>
            <h2>{editing ? 'Editing review form' : 'Review form setup'}</h2>
            <p>
              {requiredCount} of {criteria.length + FIXED.length} answers required
            </p>
            <div className={s.meter} aria-hidden="true">
              {Array.from({ length: criteria.length + FIXED.length }, (_, index) => (
                <span key={index} data-on={index < requiredCount} />
              ))}
            </div>
            {!editing ? (
              <Button kind="main" onClick={start}>
                <Glyph name="My reviews" />
                Edit review form
              </Button>
            ) : null}
          </div>
          <div className={s.info}>
            <h3>When you save</h3>
            <p>
              New reviews use version {version + 1}. Drafts switch the next time reviewers save
              them.
            </p>
            <p>Submitted reviews keep their original form.</p>
          </div>
        </div>
      </div>
      {editing ? (
        <div className={s.bar}>
          <div className={s.grow} role="status">
            {stale
              ? 'Another organiser saved a newer version. Cancel to see it.'
              : note
                ? note.text
                : issues.length
                  ? `Check ${issues.length} ${issues.length === 1 ? 'field' : 'fields'} before saving.`
                  : changed
                    ? `Save as version ${version + 1}`
                    : 'No changes yet'}
          </div>
          <Button
            kind="quiet"
            disabled={busy}
            onClick={() => {
              setDraft(null);
              setNote(null);
              announce('');
              loaded.reload();
            }}
          >
            Cancel
          </Button>
          <Button
            kind="main"
            busy={busy}
            disabled={!changed || !!issues.length || stale}
            onClick={() => void save()}
          >
            Save the review form
          </Button>
        </div>
      ) : null}
    </>
  );
}
