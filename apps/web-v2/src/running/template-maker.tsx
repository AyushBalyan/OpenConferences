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
  toDraft,
  variableLabel,
  type WordingDraft,
} from '@/lib/wording';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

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
  const [preview, setPreview] = useState<EmailPreviewDto | null>(null);
  const [previewProblem, setPreviewProblem] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'save' | 'standard' | null>(null);
  // Where a name is inserted: the field that was last typed in, at its cursor.
  const cursor = useRef<{ field: Field; start: number; end: number }>({
    field: 'opening',
    start: Number.MAX_SAFE_INTEGER,
    end: Number.MAX_SAFE_INTEGER,
  });

  const loaded = useLoad(
    async (): Promise<EmailWordingDto> => {
      const wording = expectStatus(
        await api.messaging.getEmailWording({ params }),
        200,
        "We couldn't load this email.",
      );
      const start = toDraft(wording.own ?? wording.standard);
      setDraft(start);
      setSaved(start);
      return wording;
    },
    [conferenceId, emailKey],
    { remember: 'email-wording' },
  );
  const wording = loaded.data;
  const hasButton = wording?.fixed.hasButton ?? false;
  const allowed = wording?.variables ?? [];
  const problems = wording ? draftProblems(draft, allowed, hasButton) : [];
  const changed = !sameDraft(draft, saved);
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
  }, [body, conferenceId, emailKey]);

  type Box = HTMLInputElement | HTMLTextAreaElement;
  /** Remembers where the cursor is in a field, so a name can be put in there. */
  const remember = (field: Field, box: Box) => {
    cursor.current = {
      field,
      start: box.selectionStart ?? box.value.length,
      end: box.selectionEnd ?? box.value.length,
    };
  };
  /** What a field needs to be typed in and to have its cursor followed. */
  const bind = (field: Field) => ({
    value: draft[field],
    onChange: (event: { target: Box }) => {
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
    setDraft({ ...draft, [field]: next });
    const after = Math.min(start, draft[field].length) + name.length + 4;
    cursor.current = { field, start: after, end: after };
  };

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      setNote(await work());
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
  return (
    <>
      <div className={flow.spread}>
        <div>
          <Button kind="quiet" onClick={onBack}>
            Back to all emails
          </Button>
        </div>
        <Badge tone={hasOwn ? 'action' : 'neutral'}>
          {hasOwn ? 'Your own wording is in use' : 'The standard wording is in use'}
        </Badge>
      </div>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {wording.ownIsHtml ? (
        <Message tone="attention">
          Your organisation&apos;s wording for this email was written as HTML, which cannot be shown
          here. It stays in use until you save. What you see is the standard wording, to start from.
        </Message>
      ) : null}

      <div className={styles.maker}>
        <SectionCard title={emailName(wording.key)}>
          <div className={flow.stack}>
            <TextField label="Subject" maxLength={500} {...bind('subject')} />
            <TextField
              label="Heading"
              hint="The line in large letters at the top of the email."
              maxLength={200}
              {...bind('headline')}
            />
            <TextArea
              label="Opening text"
              hint="Leave an empty line between paragraphs."
              rows={8}
              {...bind('opening')}
            />
            {wording.fixed.details.length > 0 || wording.fixed.hasSteps ? (
              <p className={flow.small}>
                After this the product adds
                {wording.fixed.details.length > 0
                  ? ` a table with ${wording.fixed.details.join(', ').toLowerCase()}`
                  : ''}
                {wording.fixed.details.length > 0 && wording.fixed.hasSteps ? ' and' : ''}
                {wording.fixed.hasSteps ? ' the numbered steps' : ''}. They are not changed here.
              </p>
            ) : null}
            <TextArea
              label="Closing text (optional)"
              hint="Shown after the table, before the button."
              rows={5}
              {...bind('closing')}
            />
            {hasButton ? (
              <TextField
                label="Text on the button"
                hint="Where the button leads is set by the product."
                maxLength={60}
                {...bind('buttonLabel')}
              />
            ) : null}

            <fieldset className={styles.pick}>
              <legend className={flow.strong}>Put in a name</legend>
              <span className={flow.small}>
                Press one to put it where you were typing. It is replaced with the real value when
                the email is sent.
              </span>
              <div className={flow.row}>
                {allowed.map((name) => (
                  <Button key={name} kind="second" onClick={() => insert(name)}>
                    {variableLabel(name)}
                  </Button>
                ))}
              </div>
            </fieldset>

            {problems.length > 0 ? (
              <Message tone="attention">
                Before this can be saved:
                <ul className={flow.list}>
                  {problems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Message>
            ) : null}
            {problem && !asking ? <Message tone="danger">{problem}</Message> : null}
            <div className={flow.row}>
              <Button
                kind="main"
                disabled={(!changed && !wording.ownIsHtml) || problems.length > 0}
                onClick={() => {
                  setProblem(null);
                  setAsking('save');
                }}
              >
                Save as our wording
              </Button>
              <Button
                kind="quiet"
                disabled={sameDraft(draft, toDraft(wording.standard))}
                onClick={() => setDraft(toDraft(wording.standard))}
              >
                Start again from the standard text
              </Button>
              {hasOwn ? (
                <Button
                  kind="quiet"
                  onClick={() => {
                    setProblem(null);
                    setAsking('standard');
                  }}
                >
                  Go back to the standard wording
                </Button>
              ) : null}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="How it will read">
          <div className={flow.stack}>
            <p className={flow.small}>
              With sample values in square brackets where the real ones go. It follows what you
              type.
            </p>
            {previewProblem ? <Message tone="attention">{previewProblem}</Message> : null}
            {problems.length > 0 && preview ? (
              <p className={flow.small}>Showing the last version that could be drawn.</p>
            ) : null}
            {preview ? (
              <>
                <div>
                  <span className={flow.small}>Subject</span>
                  <p className={flow.strong}>{preview.subject}</p>
                </div>
                {/* Sandboxed: the email is shown, and nothing in it can run or load. */}
                <iframe
                  title="Preview of the email"
                  sandbox=""
                  srcDoc={preview.html}
                  className={styles.previewFrame}
                />
              </>
            ) : (
              <p className={flow.small}>The preview appears here.</p>
            )}
          </div>
        </SectionCard>
      </div>

      {asking ? (
        <Modal
          open
          warning
          kicker="For every conference of your organisation"
          title={
            asking === 'save'
              ? `Use this wording for “${emailName(wording.key)}”?`
              : `Go back to the standard wording for “${emailName(wording.key)}”?`
          }
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                onClick={() => void (asking === 'save' ? save() : backToStandard())}
              >
                {asking === 'save' ? 'Use this wording' : 'Use the standard wording'}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            {asking === 'save'
              ? 'From now on this email is sent with your wording, in this conference and in every other conference of your organisation. Emails already sent do not change.'
              : 'Your own wording is kept but no longer used. Emails already sent do not change.'}
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}
