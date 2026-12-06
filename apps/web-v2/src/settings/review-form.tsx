'use client';

import { useState } from 'react';
import { Button, Choice, LockedSection, Message, TextField, Loading } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import {
  CRITERIA_LIMIT,
  formProblems,
  toCriteria,
  type CriterionDraft,
} from '@/lib/review-form-edit';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import styles from '@/running/running.module.css';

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

/** What reviewers are asked: the scored criteria, and which of the fixed parts are required. */
export function ReviewForm() {
  const conference = useConference();
  const conferenceId = conference.id;
  const [criteria, setCriteria] = useState<CriterionDraft[]>([]);
  const [required, setRequired] = useState<Record<Fixed, boolean>>({
    recommendation: true,
    confidence: false,
    commentsToAuthors: true,
    commentsToChairs: false,
  });
  const [confidence, setConfidence] = useState({ min: '1', max: '5' });
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  // The form is locked until a pencil is pressed, and locks again on Save or Cancel.
  const [editing, setEditing] = useState(false);

  const loaded = useLoad(
    async () => {
      const form = expectStatus(
        await api.review.getReviewForm({ params: { conferenceId } }),
        200,
        "We couldn't load the review form.",
      );
      const { definition } = form;
      setCriteria(
        definition.criteria.map((criterion) => ({
          id: criterion.key,
          key: criterion.key,
          label: criterion.label,
          min: String(criterion.min),
          max: String(criterion.max),
          required: criterion.required,
        })),
      );
      setRequired({
        recommendation: definition.recommendation.required,
        confidence: definition.confidence.required,
        commentsToAuthors: definition.commentsToAuthors.required,
        commentsToChairs: definition.commentsToChairs.required,
      });
      setConfidence({
        min: String(definition.confidence.min),
        max: String(definition.confidence.max),
      });
      setChanged(false);
      return form.version;
    },
    [conferenceId],
    { remember: 'settings-review-form' },
  );

  const edit = (id: string, change: Partial<CriterionDraft>) => {
    setCriteria(criteria.map((item) => (item.id === id ? { ...item, ...change } : item)));
    setChanged(true);
  };
  const move = (index: number, step: number) => {
    const next = [...criteria];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + step, 0, item);
    setCriteria(next);
    setChanged(true);
  };

  const problems = formProblems(criteria, confidence);

  const save = async () => {
    if (busy || problems.length > 0 || loaded.data === null) return;
    setNote(null);
    setBusy(true);
    try {
      const saved = expectStatus(
        await api.review.updateReviewForm({
          params: { conferenceId },
          body: {
            version: loaded.data,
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
        "We couldn't save the review form. Reload the page and try again.",
      );
      setNote({
        tone: 'good',
        text: `The review form is saved as version ${saved.version}. Reviews already sent in keep the form they were written with.`,
      });
      setEditing(false);
      loaded.reload();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(
          error,
          "We couldn't save the review form. Reload the page and try again.",
        ),
      });
    }
    setBusy(false);
  };

  if (loaded.state === 'failed') return <Message tone="danger">{loaded.problem}</Message>;
  if (loaded.state === 'loading') return <Loading label="Loading the review form" shape="form" />;

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <LockedSection title="Scored criteria" editing={editing} onEdit={() => setEditing(true)}>
        <div className={flow.stack}>
          <p className={flow.small}>
            Each criterion is a score between a lowest and a highest number. This is version{' '}
            {loaded.data} of the form. Saving a change makes a new version: reviews already sent in
            keep theirs, and a draft moves to the new one the next time it is saved.
          </p>
          {criteria.length === 0 ? (
            <p className={flow.small}>
              There are no scored criteria. Reviewers give only the parts below.
            </p>
          ) : null}
          {criteria.map((criterion, index) => {
            const name = criterion.label.trim() || `criterion ${index + 1}`;
            return (
              <fieldset key={criterion.id} className={styles.criterion}>
                <legend className={flow.strong}>Criterion {index + 1}</legend>
                <div className={styles.filters}>
                  <div className={styles.search}>
                    <TextField
                      label="Name"
                      maxLength={80}
                      value={criterion.label}
                      onChange={(event) => edit(criterion.id, { label: event.target.value })}
                    />
                  </div>
                  <TextField
                    label="Lowest score"
                    inputMode="numeric"
                    size={4}
                    value={criterion.min}
                    onChange={(event) => edit(criterion.id, { min: event.target.value })}
                  />
                  <TextField
                    label="Highest score"
                    inputMode="numeric"
                    size={4}
                    value={criterion.max}
                    onChange={(event) => edit(criterion.id, { max: event.target.value })}
                  />
                </div>
                <div className={flow.row}>
                  <Choice
                    label="Reviewers must give it"
                    checked={criterion.required}
                    onChange={(event) => edit(criterion.id, { required: event.target.checked })}
                  />
                  <Button
                    kind="quiet"
                    disabled={index === 0}
                    aria-label={`Move ${name} up`}
                    onClick={() => move(index, -1)}
                  >
                    Move up
                  </Button>
                  <Button
                    kind="quiet"
                    disabled={index === criteria.length - 1}
                    aria-label={`Move ${name} down`}
                    onClick={() => move(index, 1)}
                  >
                    Move down
                  </Button>
                  <Button
                    kind="quiet"
                    aria-label={`Remove ${name}`}
                    onClick={() => {
                      setCriteria(criteria.filter((item) => item.id !== criterion.id));
                      setChanged(true);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </fieldset>
            );
          })}
          <div>
            <Button
              kind="second"
              disabled={criteria.length >= CRITERIA_LIMIT}
              onClick={() => {
                setCriteria([
                  ...criteria,
                  {
                    id: crypto.randomUUID(),
                    key: null,
                    label: '',
                    min: '1',
                    max: '5',
                    required: true,
                  },
                ]);
                setChanged(true);
              }}
            >
              Add a criterion
            </Button>
          </div>
          {criteria.length >= CRITERIA_LIMIT ? (
            <p className={flow.small}>A form can have at most {CRITERIA_LIMIT} criteria.</p>
          ) : null}
        </div>
      </LockedSection>

      <LockedSection
        title="The other parts of a review"
        editing={editing}
        onEdit={() => setEditing(true)}
      >
        <div className={flow.stack}>
          <p className={flow.small}>
            Every review has these. You choose which ones a reviewer must fill in before sending.
          </p>
          {FIXED.map((part) => (
            <div key={part.key}>
              <Choice
                label={`${part.label} is required`}
                checked={required[part.key]}
                onChange={(event) => {
                  setRequired({ ...required, [part.key]: event.target.checked });
                  setChanged(true);
                }}
              />
              <span className={styles.load}>{part.what}</span>
            </div>
          ))}
          <div className={styles.filters}>
            <TextField
              label="Lowest confidence"
              inputMode="numeric"
              size={4}
              value={confidence.min}
              onChange={(event) => {
                setConfidence({ ...confidence, min: event.target.value });
                setChanged(true);
              }}
            />
            <TextField
              label="Highest confidence"
              inputMode="numeric"
              size={4}
              value={confidence.max}
              onChange={(event) => {
                setConfidence({ ...confidence, max: event.target.value });
                setChanged(true);
              }}
            />
          </div>
          {changed && problems.length > 0 ? (
            <Message tone="attention">
              Before this can be saved:
              <ul className={flow.list}>
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </Message>
          ) : null}
          {editing ? (
            <div className={flow.row}>
              <Button
                kind="main"
                busy={busy}
                disabled={!changed || problems.length > 0}
                onClick={() => void save()}
              >
                Save the review form
              </Button>
              <Button
                kind="quiet"
                onClick={() => {
                  // Back to the saved form.
                  loaded.reload();
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>
    </>
  );
}
