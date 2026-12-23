'use client';

import { useEffect, useRef, useState } from 'react';
import type { EmailPreviewDto, EmailWordingDto } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Message,
  Modal,
  SectionCard,
  TextArea,
  TextField,
  Loading,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { emailName } from '@/lib/templates';
import { useLoad } from '@/lib/use-load';
import {
  draftProblems,
  fromDraft,
  insertAt,
  sameDraft,
  splitParagraphs,
  toDraft,
  variableLabel,
  type WordingDraft,
} from '@/lib/wording';
import flow from '@/flow/flow.module.css';
import { Glyph } from '@/components/glyph';
import s from './mail.module.css';

type Field = keyof WordingDraft;
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

const EMPTY: WordingDraft = {
  subject: '',
  headline: '',
  opening: '',
  closing: '',
  buttonLabel: '',
};

/**
 * The template maker: one email, reworded as plain text. The organiser types
 * the subject and the paragraphs, puts in names such as the paper's title from
 * buttons, and sees the finished email beside the text as they type. No HTML
 * is shown or needed; the product lays the email out.
 */
export function TemplateMaker({
  conferenceId,
  emailKey,
  ownId,
  onBack,
  onChanged,
}: {
  conferenceId: string;
  emailKey: string;
  /** The organisation's own wording in use, if any, for going back to the standard one. */
  ownId: string | null;
  onBack: () => void;
  onChanged: () => void;
}) {
  const params = { id: conferenceId, key: emailKey };
  const [draft, setDraft] = useState<WordingDraft>(EMPTY);
  const [saved, setSaved] = useState<WordingDraft>(EMPTY);
  const [active, setActive] = useState<Field>('opening');
  const [drawn, setDrawn] = useState('');
  const [attempt, retry] = useState(0);
  const [replaced, setReplaced] = useState(false);
  const [preview, setPreview] = useState<EmailPreviewDto | null>(null);
  const [previewProblem, setPreviewProblem] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'save' | 'standard' | 'reset' | 'leave' | null>(null);
  // Where a name is inserted: the field that was last typed in, at its cursor.
  const cursor = useRef<{ field: Field; start: number; end: number }>({
    field: 'opening',
    start: Number.MAX_SAFE_INTEGER,
    end: Number.MAX_SAFE_INTEGER,
  });

  const loaded = useLoad(async (): Promise<EmailWordingDto> => {
    const wording = expectStatus(
      await api.messaging.getEmailWording({ params }),
      200,
      "We couldn't load this email.",
    );
    const start = toDraft(wording.own ?? wording.standard);
    setDraft(start);
    setSaved(start);
    return wording;
  }, [conferenceId, emailKey]);
  const wording = loaded.data;
  const hasButton = wording?.fixed.hasButton ?? false;
  const allowed = wording?.variables ?? [];
  const problems = wording ? draftProblems(draft, allowed, hasButton) : [];
  const changed = !sameDraft(draft, saved);
  const html = wording?.ownIsHtml && !replaced;
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);
  // The preview follows the typing, a moment after it stops. What to draw is
  // the wording as text, so the drawing runs again exactly when the text changes.
  const drawable = wording && problems.length === 0;
  const body = drawable ? JSON.stringify(fromDraft(draft, hasButton)) : null;
  useEffect(() => {
    if (!body) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api.messaging
        .previewEmailWording({
          params: { id: conferenceId, key: emailKey },
          body: JSON.parse(body) as ReturnType<typeof fromDraft>,
        })
        .then((answer) => {
          if (cancelled) return;
          if (answer.status === 200) {
            setPreview(answer.body);
            setDrawn(body);
            setPreviewProblem(null);
          } else setPreviewProblem("We couldn't draw the preview. Your text is not lost.");
        })
        .catch(() => {
          if (!cancelled) setPreviewProblem("We couldn't draw the preview. Your text is not lost.");
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [body, conferenceId, emailKey, attempt]);

  type Box = HTMLInputElement | HTMLTextAreaElement;
  /** Remembers where the cursor is in a field, so a name can be put in there. */
  const remember = (field: Field, box: Box) => {
    setActive(field);
    cursor.current = {
      field,
      start: box.selectionStart ?? box.value.length,
      end: box.selectionEnd ?? box.value.length,
    };
  };
  /** What a field needs to be typed in and to have its cursor followed. */
  const bind = (field: Field) => ({
    id: `wording-${field}`,
    value: draft[field],
    onChange: (event: { target: Box }) => {
      setNote(null);
      setDraft({ ...draft, [field]: event.target.value });
      remember(field, event.target);
    },
    // The cursor also moves without typing: by clicking, by the arrow keys, by selecting.
    onClick: (event: { currentTarget: Box }) => remember(field, event.currentTarget),
    onKeyUp: (event: { currentTarget: Box }) => remember(field, event.currentTarget),
    onSelect: (event: { currentTarget: Box }) => remember(field, event.currentTarget),
    onFocus: (event: { currentTarget: Box }) => remember(field, event.currentTarget),
  });
  const insert = (name: string) => {
    const { field, start, end } = cursor.current;
    const next = insertAt(draft[field], start, end, name);
    setNote(null);
    setDraft({ ...draft, [field]: next });
    const after = Math.min(start, draft[field].length) + name.length + 4;
    cursor.current = { field, start: after, end: after };
    requestAnimationFrame(() => {
      const input = document.getElementById(`wording-${field}`);
      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
        input.focus();
        input.setSelectionRange(after, after);
      }
    });
  };

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      setNote(await work());
      setReplaced(true);
      setAsking(null);
      onChanged();
    } catch (error) {
      setProblem(problemText(error, fallback));
    }
    setBusy(false);
  };

  const save = () =>
    run(async () => {
      expectStatus(
        await api.messaging.saveEmailWording({ params, body: fromDraft(draft, hasButton) }),
        200,
        "We couldn't save the wording. Try again.",
      );
      setSaved(draft);
      return { tone: 'good', text: 'Your wording is saved and is used from now on.' };
    }, "We couldn't save the wording. Try again.");

  const backToStandard = () =>
    run(async () => {
      if (!ownId || !wording) return null;
      expectStatus(
        await api.messaging.updateNotificationTemplate({
          params: { id: conferenceId, templateId: ownId },
          body: { isActive: false },
        }),
        200,
        "We couldn't go back to the standard wording. Try again.",
      );
      const standard = toDraft(wording.standard);
      setDraft(standard);
      setSaved(standard);
      return { tone: 'good', text: 'This email is sent with the standard wording again.' };
    }, "We couldn't go back to the standard wording. Try again.");

  if (loaded.state === 'failed') {
    return (
      <>
        <Message tone="danger">{loaded.problem}</Message>
        <div>
          <Button kind="second" onClick={onBack}>
            Back to all emails
          </Button>
        </div>
      </>
    );
  }
  if (!wording) return <Loading label="Loading this email" shape="cards" count={2} />;

  const hasOwn = Boolean(ownId);
  const standard = toDraft(wording.standard);
  const labels: Record<Field, string> = {
    subject: 'subject',
    headline: 'heading',
    opening: 'opening text',
    closing: 'closing text',
    buttonLabel: 'button text',
  };
  const previewState = problems.length
    ? 'Check wording'
    : previewProblem
      ? 'Unavailable'
      : body === drawn
        ? 'Up to date'
        : 'Updating…';
  const close = () => {
    if (!busy) {
      setProblem(null);
      setAsking(null);
    }
  };
  const reset = () => {
    setDraft(standard);
    setNote(null);
    close();
  };
  const paragraphs = (field: 'opening' | 'closing') =>
    `${splitParagraphs(draft[field]).length} of 12 paragraphs · ${draft[field].length.toLocaleString()} characters`;
  return (
    <div className={s.workspace}>
      <div className={s.toolbar}>
        <Button kind="quiet" onClick={() => (changed ? setAsking('leave') : onBack())}>
          <Glyph name="Previous" />
          Back to all emails
        </Button>
        <Badge tone={hasOwn ? 'action' : 'neutral'}>
          {hasOwn ? 'Your own wording is in use' : 'The standard wording is in use'}
        </Badge>
      </div>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {html ? (
        <Message tone="attention">
          Your organisation uses custom HTML for this email. Editing starts from the standard text.
          Saving replaces the HTML across your organisation.
        </Message>
      ) : null}
      <div className={s.workspaceGrid}>
        <SectionCard title={emailName(wording.key)}>
          <div className={s.fields} id="wording-fields">
            <a className={s.jump} href="#wording-preview">
              Jump to preview
            </a>
            {allowed.length ? (
              <div className={s.tokens}>
                <strong>Insert into {labels[active]}</strong>
                <p>
                  Place the cursor in a field, then choose a detail. Each recipient gets their own
                  values.
                </p>
                <div className={s.row}>
                  {allowed.map((name) => (
                    <Button
                      key={name}
                      kind="second"
                      title={`{{${name}}}`}
                      onClick={() => insert(name)}
                    >
                      <Glyph name="Create a conference" size={14} />
                      {variableLabel(name)}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            <TextField label="Subject" maxLength={500} {...bind('subject')} />
            <TextField label="Heading" maxLength={200} {...bind('headline')} />
            <TextArea
              label="Opening text"
              hint={paragraphs('opening') + ' · Leave a blank line between paragraphs.'}
              rows={8}
              {...bind('opening')}
            />
            {wording.fixed.details.length || wording.fixed.hasSteps ? (
              <div className={s.fixed}>
                <b>Included automatically</b>
                <p>
                  {[
                    ...wording.fixed.details,
                    ...(wording.fixed.hasSteps ? ['Numbered steps'] : []),
                  ].join(' · ')}
                </p>
              </div>
            ) : null}
            <TextArea
              label="Closing text (optional)"
              hint={paragraphs('closing')}
              rows={5}
              {...bind('closing')}
            />
            {hasButton ? (
              <TextField
                label="Text on the button"
                hint="The destination stays the same."
                maxLength={60}
                {...bind('buttonLabel')}
              />
            ) : null}
            <div className={s.restore}>
              <strong>Standard wording</strong>
              <p>Reset the fields here to compare the original email before saving.</p>
              <Button
                kind="second"
                disabled={sameDraft(draft, standard)}
                onClick={() => (changed ? setAsking('reset') : reset())}
              >
                Reset draft
              </Button>
              {hasOwn ? (
                <Button kind="quiet" onClick={() => setAsking('standard')}>
                  Go back to the standard wording
                </Button>
              ) : null}
            </div>
          </div>
        </SectionCard>
        <div className={s.preview} id="wording-preview" tabIndex={-1}>
          <div className={s.previewHead}>
            <div className={s.toolbar}>
              <h2>Live preview</h2>
              <Badge tone={problems.length || previewProblem ? 'attention' : 'good'}>
                {previewState}
              </Badge>
            </div>
            <p>
              Square brackets show sample values.
              {preview && (previewProblem || problems.length)
                ? ' Showing the last valid preview.'
                : ''}
            </p>
            {preview ? <strong>{preview.subject}</strong> : null}
          </div>
          {previewProblem ? (
            <Message tone="attention">
              {previewProblem}{' '}
              <Button
                onClick={() => {
                  setPreviewProblem(null);
                  retry((n) => n + 1);
                }}
              >
                Retry preview
              </Button>
            </Message>
          ) : null}
          {preview ? (
            <iframe title="Preview of the email" sandbox="" srcDoc={preview.html} />
          ) : (
            <p className={s.fixed}>
              {problems.length ? 'Fix the wording to see the preview.' : 'Preparing your email…'}
            </p>
          )}
        </div>
      </div>
      <div className={s.bar}>
        {problems.length ? (
          <div className={s.errors} role="alert">
            {problems.map((item) => (
              <div key={item}>{item}</div>
            ))}
          </div>
        ) : (
          <span role="status">
            {changed ? 'Unsaved changes' : 'No changes'} · Applies across your organisation
          </span>
        )}
        <div className={s.row}>
          <a className={s.jump} href="#wording-fields">
            Back to editor
          </a>
          {changed ? (
            <Button
              kind="quiet"
              onClick={() => {
                setDraft(saved);
                setNote(null);
              }}
            >
              Undo edits
            </Button>
          ) : null}
          <Button
            kind="main"
            disabled={(!changed && !html) || !!problems.length}
            onClick={() => setAsking('save')}
          >
            Save as our wording
          </Button>
        </div>
      </div>
      {asking ? (
        <Modal
          open
          warning
          kicker={
            asking === 'leave' || asking === 'reset'
              ? 'Unsaved changes'
              : 'For every conference of your organisation'
          }
          title={
            asking === 'save'
              ? `Use this wording for “${emailName(wording.key)}”?`
              : asking === 'standard'
                ? `Go back to the standard wording for “${emailName(wording.key)}”?`
                : asking === 'reset'
                  ? 'Replace your draft?'
                  : 'Discard your edits?'
          }
          onClose={close}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={close}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                onClick={() => {
                  if (asking === 'leave') onBack();
                  else if (asking === 'reset') reset();
                  else void (asking === 'save' ? save() : backToStandard());
                }}
              >
                {asking === 'save'
                  ? 'Use this wording'
                  : asking === 'standard'
                    ? 'Use the standard wording'
                    : asking === 'reset'
                      ? 'Replace draft'
                      : 'Discard edits'}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            {asking === 'save'
              ? 'Future emails will use this wording in this conference and every other conference of your organisation. Emails already sent stay unchanged.'
              : asking === 'standard'
                ? 'All conferences in your organisation will use the standard email again. This discards unsaved edits and deactivates your custom wording.'
                : asking === 'reset'
                  ? 'The standard text will replace unsaved edits here. Your live email stays the same until you save.'
                  : 'Your changes will be lost when you return to the email list.'}
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </div>
  );
}
