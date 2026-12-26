'use client';

import { LoadFailure } from '@/components/load-failure';
import { useState, type FormEvent } from 'react';
import { CONFERENCE_PHASES, type ConferencePhaseKind } from '@openconferences/schemas';
import {
  Badge,
  Button,
  LockedSection,
  Message,
  Modal,
  SectionCard,
  SelectField,
  TextField,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { fromLocalInput, toLocalInput, workingZone } from '@/lib/zoned';
import { useConference, useRefreshConference } from '@/shell/conference-shell';
import s from './settings.module.css';
import flow from '@/flow/flow.module.css';
import styles from '@/running/running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Dates = Partial<Record<ConferencePhaseKind, { opensAt: string; closesAt: string }>>;

const STATUS_WORDS: Record<string, string> = {
  DRAFT: 'Not open yet',
  CFP_OPEN: 'Open for submissions',
  CFP_CLOSED: 'Submissions closed',
  REVIEWING: 'In review',
  DECISIONS: 'Deciding',
  FINALIZATION: 'Final versions',
  COMPLETED: 'Finished',
  ARCHIVED: 'Archived',
};
const BLINDING = [
  { key: 'DOUBLE', label: 'Double blind: reviewers and authors do not see each other’s names' },
  { key: 'SINGLE', label: 'Single blind: reviewers see the authors’ names' },
  { key: 'OPEN', label: 'Open: both see each other’s names' },
] as const;

/** Opening and closing submissions, the dates of each phase, and how reviews are blinded. */
export function Dates() {
  const conference = useConference();
  const refresh = useRefreshConference();
  const zone = workingZone(conference.timeZone);
  const id = conference.id;

  const [dates, setDates] = useState<Dates>({});
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [finish, setFinish] = useState<'COMPLETED' | 'ARCHIVED' | null>(null);
  const [closing, setClosing] = useState(false);
  const [rotating, setRotating] = useState(false);
  // Each card is locked until its pencil is pressed, and locks again on Save or Cancel.
  const [editing, setEditing] = useState<'dates' | 'reviewing' | null>(null);
  const [blinding, setBlinding] = useState(conference.blindingMode);
  const [lifetime, setLifetime] = useState(String(conference.invitationLifetimeDays ?? 14));

  const loaded = useLoad(
    async () => {
      const [phases, link] = await Promise.all([
        api.conferences.getPhases({ params: { id } }),
        api.conferences
          .getAuthorJoinLink({ params: { id } })
          .then((answer) => (answer.status === 200 ? answer.body : null))
          .catch(() => null),
      ]);
      const body = expectStatus(phases, 200, "We couldn't load the dates.");
      const next: Dates = {};
      for (const phase of body.phases)
        next[phase.kind] = {
          opensAt: toLocalInput(phase.opensAt, zone),
          closesAt: toLocalInput(phase.closesAt, zone),
        };
      setDates(next);
      setChanged(false);
      return { version: body.version, link };
    },
    [id, zone],
    { remember: 'settings-dates' },
  );

  // Only the phases this conference uses: one that belongs to a feature shows while it is on.
  const kinds = (Object.keys(CONFERENCE_PHASES) as ConferencePhaseKind[]).filter((kind) => {
    const feature = CONFERENCE_PHASES[kind].module;
    // Bidding has no screens in this product (decision D15).
    return kind !== 'BIDDING' && (!feature || conference.modules[feature] === true);
  });

  const run = async (name: string, work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setNote(null);
    setBusy(name);
    try {
      setNote(await work());
      refresh();
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, fallback) });
    }
    setBusy(null);
  };

  const saveDates = (event: FormEvent) => {
    event.preventDefault();
    void run(
      'dates',
      async () => {
        expectStatus(
          await api.conferences.setPhases({
            params: { id },
            body: {
              version: loaded.data?.version ?? 0,
              phases: kinds.map((kind) => ({
                kind,
                ...(CONFERENCE_PHASES[kind].hasOpening
                  ? { opensAt: fromLocalInput(dates[kind]?.opensAt ?? '', zone) }
                  : {}),
                closesAt: fromLocalInput(dates[kind]?.closesAt ?? '', zone),
              })),
            },
          }),
          200,
          "We couldn't save the dates. Reload the page and try again.",
        );
        loaded.reload();
        setEditing(null);
        return { tone: 'good', text: 'The dates are saved.' };
      },
      "We couldn't save the dates. Reload the page and try again.",
    );
  };

  const moveTo = (status: 'CFP_OPEN' | 'CFP_CLOSED' | 'COMPLETED' | 'ARCHIVED', done: string) =>
    run(
      'status',
      async () => {
        expectStatus(
          await api.conferences.transitionStatus({ params: { id }, body: { status } }),
          200,
          "We couldn't change that. Check the submission dates and try again.",
        );
        setClosing(false);
        setFinish(null);
        return { tone: 'good', text: done };
      },
      "We couldn't change that. Check the submission dates and try again.",
    );

  const saveReviewing = () =>
    run(
      'reviewing',
      async () => {
        expectStatus(
          await api.conferences.updateSettings({
            params: { id },
            // Only these two: the route replaces whatever it is sent.
            body: { blindingMode: blinding, invitationLifetimeDays: Number(lifetime) },
          }),
          200,
          "We couldn't save that. Try again.",
        );
        setEditing(null);
        return { tone: 'good', text: 'Saved.' };
      },
      "We couldn't save that. Try again.",
    );

  const rotate = () =>
    run(
      'link',
      async () => {
        expectStatus(
          await api.conferences.rotateAuthorJoinLink({ params: { id } }),
          200,
          "We couldn't make a new link. Try again.",
        );
        setRotating(false);
        loaded.reload();
        return { tone: 'good', text: 'There is a new submit link. The old one no longer works.' };
      },
      "We couldn't make a new link. Try again.",
    );

  const set = (kind: ConferencePhaseKind, field: 'opensAt' | 'closesAt', value: string) => {
    setDates({ ...dates, [kind]: { opensAt: '', closesAt: '', ...dates[kind], [field]: value } });
    setChanged(true);
  };

  const status = conference.status;
  const closed = status === 'ARCHIVED' || status === 'COMPLETED';
  const archive = finish === 'ARCHIVED';
  const lifecycle = (
    <SectionCard title="Conference lifecycle">
      <div className={flow.stack}>
        <div className={flow.row}>
          <Badge tone={closed ? 'neutral' : 'good'}>{STATUS_WORDS[status]}</Badge>
        </div>
        <p className={flow.text}>
          {closed
            ? 'Records and payment recovery remain available. This conference cannot reopen.'
            : 'When all work is finished, mark the conference as complete. Archive it when you only need the records.'}
        </p>
        {status !== 'ARCHIVED' && (
          <div className={flow.row}>
            {!closed && (
              <Button disabled={!!busy || !!editing} onClick={() => setFinish('COMPLETED')}>
                Mark as complete
              </Button>
            )}
            <Button
              kind="second"
              disabled={!!busy || !!editing}
              onClick={() => setFinish('ARCHIVED')}
            >
              Archive conference
            </Button>
          </div>
        )}
        {finish && (
          <Modal
            open
            warning
            kicker="This cannot be undone"
            title={archive ? 'Archive conference?' : 'Mark conference as complete?'}
            onClose={() => {
              if (!busy) setFinish(null);
            }}
            actions={
              <>
                <Button kind="second" disabled={!!busy} onClick={() => setFinish(null)}>
                  Cancel
                </Button>
                <Button
                  kind="main"
                  busy={busy === 'status'}
                  onClick={() =>
                    void moveTo(finish, archive ? 'Conference archived.' : 'Conference completed.')
                  }
                >
                  {archive ? 'Archive conference' : 'Mark as complete'}
                </Button>
              </>
            }
          >
            <p className={flow.text}>
              “{conference.name}” cannot reopen. Submissions, reviews, registrations and reminders
              stop. Pending reviewer invitations are revoked. Records and payment recovery remain
              available.
            </p>
            {note?.tone === 'danger' && <Message tone="danger">{note.text}</Message>}
          </Modal>
        )}
      </div>
    </SectionCard>
  );
  if (closed) return lifecycle;
  const link =
    loaded.data?.link && typeof window !== 'undefined'
      ? `${window.location.origin}/submit/${loaded.data.link.token}`
      : null;
  const lifetimeOk = /^\d+$/.test(lifetime) && Number(lifetime) >= 1 && Number(lifetime) <= 30;

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}

      <div className={s.submission}>
        <SectionCard title="Submissions">
          <div className={flow.stack}>
            <div className={flow.row}>
              <Badge tone={status === 'CFP_OPEN' ? 'good' : 'neutral'}>
                {STATUS_WORDS[status] ?? status}
              </Badge>
            </div>
            {status === 'DRAFT' || status === 'CFP_CLOSED' ? (
              <>
                <p className={flow.small}>
                  {status === 'DRAFT'
                    ? 'Authors cannot submit yet. Set the submission dates below, then open submissions.'
                    : 'Authors can no longer submit. To take more papers, move the closing date below into the future and open submissions again.'}
                </p>
                <div>
                  <Button
                    kind="main"
                    busy={busy === 'status'}
                    onClick={() => void moveTo('CFP_OPEN', 'Submissions are open.')}
                  >
                    {status === 'DRAFT' ? 'Open submissions' : 'Open submissions again'}
                  </Button>
                </div>
              </>
            ) : status === 'CFP_OPEN' ? (
              <>
                <p className={flow.small}>
                  Authors can submit until the closing date below. You can also close submissions
                  now.
                </p>
                <div>
                  <Button kind="second" onClick={() => setClosing(true)}>
                    Close submissions now
                  </Button>
                </div>
              </>
            ) : (
              <p className={flow.small}>
                Submissions closed earlier, and the conference has moved on.
              </p>
            )}
          </div>
        </SectionCard>
        {link ? (
          <SectionCard title="The submit link">
            <p className={flow.small}>
              Put this on the conference&apos;s website. Authors start a submission from it.
            </p>
            <p className={s.link}>{link}</p>
            <div className={flow.row}>
              <Button kind="second" onClick={() => void navigator.clipboard?.writeText(link)}>
                Copy the link
              </Button>
              <Button kind="quiet" onClick={() => setRotating(true)}>
                Make a new link
              </Button>
            </div>
          </SectionCard>
        ) : null}
      </div>

      <LockedSection title="Dates" editing={editing === 'dates'} onEdit={() => setEditing('dates')}>
        <form className={flow.stack} onSubmit={saveDates}>
          <p className={flow.small}>
            Times are in {zone === 'UTC' ? 'UTC' : zone}, the conference&apos;s time zone. A phase
            that belongs to a feature shows here while that feature is on.
          </p>
          {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
          <div className={s.schedule}>
            {kinds.map((kind) => {
              const phase = CONFERENCE_PHASES[kind];
              return (
                <fieldset key={kind} className={s.phase} data-range={phase.hasOpening}>
                  <legend className={styles.phaseTitle}>{phase.label}</legend>
                  <div className={s.phaseFields}>
                    {phase.hasOpening ? (
                      <TextField
                        label={`${phase.label} opens`}
                        type="datetime-local"
                        value={dates[kind]?.opensAt ?? ''}
                        onChange={(event) => set(kind, 'opensAt', event.target.value)}
                      />
                    ) : null}
                    <TextField
                      label={phase.hasOpening ? `${phase.label} closes` : phase.closes}
                      hint={phase.hasOpening ? phase.closes : undefined}
                      type="datetime-local"
                      value={dates[kind]?.closesAt ?? ''}
                      onChange={(event) => set(kind, 'closesAt', event.target.value)}
                    />
                  </div>
                </fieldset>
              );
            })}
          </div>
          <p className={flow.small}>
            A reviewer who was already given a paper keeps the date they were given.
          </p>
          {editing === 'dates' ? (
            <div className={flow.row}>
              <Button
                kind="main"
                type="submit"
                busy={busy === 'dates'}
                disabled={!changed || loaded.state !== 'ready'}
              >
                Save dates
              </Button>
              <Button
                kind="quiet"
                onClick={() => {
                  // Back to what is saved.
                  loaded.reload();
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
            </div>
          ) : null}
        </form>
      </LockedSection>

      <LockedSection
        title="Reviewing"
        editing={editing === 'reviewing'}
        onEdit={() => setEditing('reviewing')}
      >
        <div className={flow.stack}>
          <SelectField
            label="Who sees whose name"
            value={blinding}
            onChange={(event) => setBlinding(event.target.value as typeof blinding)}
          >
            {BLINDING.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Days a reviewer invitation stays open"
            hint="From 1 to 30. An invitation that is not answered in this time expires."
            inputMode="numeric"
            value={lifetime}
            error={lifetimeOk ? undefined : 'Enter a whole number from 1 to 30.'}
            onChange={(event) => setLifetime(event.target.value)}
          />
          {editing === 'reviewing' ? (
            <div className={flow.row}>
              <Button
                kind="main"
                busy={busy === 'reviewing'}
                disabled={
                  !lifetimeOk ||
                  (blinding === conference.blindingMode &&
                    Number(lifetime) === (conference.invitationLifetimeDays ?? 14))
                }
                onClick={() => void saveReviewing()}
              >
                Save
              </Button>
              <Button
                kind="quiet"
                onClick={() => {
                  setBlinding(conference.blindingMode);
                  setLifetime(String(conference.invitationLifetimeDays ?? 14));
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>

      {lifecycle}
      {closing ? (
        <Modal
          open
          warning
          kicker="Authors can no longer submit"
          title="Close submissions now?"
          onClose={() => setClosing(false)}
          actions={
            <>
              <Button kind="second" onClick={() => setClosing(false)}>
                Keep them open
              </Button>
              <Button
                kind="main"
                busy={busy === 'status'}
                onClick={() => void moveTo('CFP_CLOSED', 'Submissions are closed.')}
              >
                Close submissions
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Papers that were started and not submitted stay as drafts. You can open submissions
            again while the closing date is in the future.
          </p>
        </Modal>
      ) : null}
      {rotating ? (
        <Modal
          open
          warning
          kicker="The old link stops working"
          title="Make a new submit link?"
          onClose={() => setRotating(false)}
          actions={
            <>
              <Button kind="second" onClick={() => setRotating(false)}>
                Keep this link
              </Button>
              <Button kind="main" busy={busy === 'link'} onClick={() => void rotate()}>
                Make a new link
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Anyone who follows the link you have shared, on a website or in an email, will be told
            it matches no conference. Do this only if the old link must stop working.
          </p>
        </Modal>
      ) : null}
    </>
  );
}
