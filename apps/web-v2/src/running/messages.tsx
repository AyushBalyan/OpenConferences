'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import type { messageRecipientSchema, notificationLogSchema } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  Message,
  Modal,
  PageHeader,
  SectionCard,
  SelectField,
  SidePanel,
  TextArea,
  TextField,
  ViewSwitch,
  type BadgeTone,
  type Column,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import { Outreach } from './outreach';
import styles from './running.module.css';
import { Templates } from './templates';

type View = 'write' | 'log' | 'templates' | 'outreach';
type Audience = 'AUTHORS' | 'REVIEWERS';
type Recipient = z.infer<typeof messageRecipientSchema>;
type Log = z.infer<typeof notificationLogSchema>;
type Status = Log['status'];
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  QUEUED: { label: 'Queued', tone: 'action' },
  SENT: { label: 'Sent', tone: 'good' },
  FAILED: { label: 'Failed', tone: 'late' },
  BOUNCED: { label: 'Bounced', tone: 'late' },
};

function people(count: number): string {
  return `${count} ${count === 1 ? 'person' : 'people'}`;
}

/** Write a message to the conference's authors or reviewers, read it, then send it. */
function Write({ conferenceId, onSent }: { conferenceId: string; onSent: (note: Note) => void }) {
  const [audience, setAudience] = useState<Audience>('AUTHORS');
  const [everyone, setEveryone] = useState(true);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // One id per message, so pressing Send again after a failure emails nobody twice.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.messaging.listMessageRecipients({
          params: { id: conferenceId },
          query: { audience },
        }),
        200,
        "We couldn't load who this would go to.",
      ).data,
    [conferenceId, audience],
    { remember: 'message-recipients' },
  );
  const all: ReadonlyArray<Recipient> = loaded.data ?? [];
  const chosen = everyone ? all : all.filter((person) => ticked.has(person.email));
  const ready = subject.trim() !== '' && body.trim() !== '' && chosen.length > 0;
  const who = audience === 'AUTHORS' ? 'authors' : 'reviewers';

  const send = async () => {
    if (busy || !ready) return;
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.messaging.sendMessage({
          params: { id: conferenceId },
          body: {
            audience,
            ...(everyone ? {} : { to: chosen.map((person) => person.email) }),
            subject: subject.trim(),
            body: body.trim(),
            requestId,
          },
        }),
        200,
        "We couldn't send the message. Nothing was sent; try again.",
      );
      setConfirming(false);
      setSubject('');
      setBody('');
      setTicked(new Set());
      setEveryone(true);
      setRequestId(crypto.randomUUID());
      onSent({
        tone: answer.queuedCount === answer.recipientCount ? 'good' : 'attention',
        text:
          answer.queuedCount === answer.recipientCount
            ? `Your message is on its way to ${people(answer.queuedCount)}. The email log shows each one.`
            : `Your message is on its way to ${answer.queuedCount} of ${people(answer.recipientCount)}. The others do not accept email from this conference.`,
      });
    } catch (error) {
      setProblem(problemText(error, "We couldn't send the message. Nothing was sent; try again."));
    }
    setBusy(false);
  };

  return (
    <SectionCard title="Send a message">
      <div className={flow.stack}>
        <SelectField
          label="To"
          hint={
            audience === 'AUTHORS'
              ? 'The corresponding author of each paper that was submitted and not withdrawn.'
              : 'Everyone who reviews for this conference.'
          }
          value={audience}
          onChange={(event) => {
            setAudience(event.target.value as Audience);
            setTicked(new Set());
            setEveryone(true);
          }}
        >
          <option value="AUTHORS">Authors</option>
          <option value="REVIEWERS">Reviewers</option>
        </SelectField>

        {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
        {loaded.state === 'ready' && all.length === 0 ? (
          <Message tone="attention">This conference has no {who} to write to yet.</Message>
        ) : null}
        {all.length > 0 ? (
          <fieldset className={styles.pick}>
            <legend className={flow.strong}>Who gets it</legend>
            <Choice
              type="radio"
              name="who"
              label={all.length === 1 ? `The one ${who.slice(0, -1)}` : `All ${all.length} ${who}`}
              checked={everyone}
              onChange={() => setEveryone(true)}
            />
            <Choice
              type="radio"
              name="who"
              label="Only the ones I choose"
              checked={!everyone}
              onChange={() => setEveryone(false)}
            />
            {!everyone ? (
              <div className={styles.pickList}>
                {all.map((person) => (
                  <Choice
                    key={person.email}
                    label={`${person.name} (${person.email})${
                      person.papers.length > 0 ? `: ${person.papers.join('; ')}` : ''
                    }`}
                    checked={ticked.has(person.email)}
                    onChange={(event) => {
                      const next = new Set(ticked);
                      if (event.target.checked) next.add(person.email);
                      else next.delete(person.email);
                      setTicked(next);
                    }}
                  />
                ))}
              </div>
            ) : null}
          </fieldset>
        ) : null}

        <TextField
          label="Subject"
          maxLength={200}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
        <TextArea
          label="Message"
          hint={
            'It opens with "Dear" and the person’s name, and closes with your name and the conference’s.'
          }
          rows={8}
          maxLength={10000}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <div>
          <Button
            kind="main"
            disabled={!ready}
            onClick={() => {
              setProblem(null);
              setConfirming(true);
            }}
          >
            Read it, then send
          </Button>
        </div>
      </div>

      {confirming ? (
        <Modal
          open
          kicker="Each person gets their own email"
          title={`Send this to ${people(chosen.length)}?`}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button kind="second" onClick={() => setConfirming(false)}>
                Keep editing
              </Button>
              <Button kind="main" busy={busy} onClick={() => void send()}>
                Send to {people(chosen.length)}
              </Button>
            </>
          }
        >
          <p className={flow.small}>
            To{' '}
            {everyone ? `all ${all.length} ${who}` : chosen.map((person) => person.name).join(', ')}
            . It cannot be taken back once sent.
          </p>
          <span className={flow.strong}>{subject.trim()}</span>
          <p className={styles.prose}>{body.trim()}</p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </SectionCard>
  );
}

/** Every email the conference has sent, newest first, with where each one stands. */
function EmailLog({
  conferenceId,
  timeZone,
  openId,
  onOpen,
  onDone,
}: {
  conferenceId: string;
  timeZone: string | null;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onDone: (note: Note) => void;
}) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [more, setMore] = useState<Log[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // What is typed is searched for a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const page = async (after?: string) =>
    expectStatus(
      await api.messaging.listNotificationLogs({
        params: { id: conferenceId },
        query: {
          limit: 50,
          ...(status ? { status } : {}),
          ...(search ? { search } : {}),
          ...(after ? { cursor: after } : {}),
        },
      }),
      200,
      "We couldn't load the email log.",
    );
  const loaded = useLoad(
    async () => {
      const first = await page();
      setMore([]);
      setCursor(first.nextCursor);
      return first.data;
    },
    [conferenceId, status, search],
    { remember: 'message-log' },
  );

  const rows = [...(loaded.data ?? []), ...more];
  const chosen = rows.find((row) => row.id === openId) ?? null;

  const showMore = async () => {
    if (busy || !cursor) return;
    setBusy(true);
    try {
      const next = await page(cursor);
      setMore([...more, ...next.data]);
      setCursor(next.nextCursor);
    } catch (error) {
      setProblem(problemText(error, "We couldn't load more of the email log."));
    }
    setBusy(false);
  };

  const again = async (log: Log) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.messaging.resendNotification({ params: { id: conferenceId, logId: log.id } }),
        200,
        "We couldn't send the email again.",
      );
      onDone({ tone: 'good', text: `The email to ${log.toEmail} is on its way again.` });
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, "We couldn't send the email again."));
    }
    setBusy(false);
  };

  const columns: Column<Log>[] = [
    {
      key: 'email',
      heading: 'Email',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.subject}</span>
          <span className={flow.small}>To {row.toEmail}</span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'State',
      cell: (row) => <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>,
    },
    {
      key: 'when',
      heading: 'Date',
      cell: (row) => (
        <span className={flow.small}>{formatDay(row.sentAt ?? row.queuedAt, timeZone)}</span>
      ),
    },
  ];

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <TextField
            label="Search by address or subject"
            type="search"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <SelectField
          label="State"
          value={status}
          onChange={(event) => setStatus(event.target.value as Status | '')}
        >
          <option value="">Any state</option>
          {(Object.keys(STATUS) as Status[]).map((key) => (
            <option key={key} value={key}>
              {STATUS[key].label}
            </option>
          ))}
        </SelectField>
        <Button kind="second" onClick={loaded.reload}>
          Check again
        </Button>
      </div>
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      {problem ? <Message tone="danger">{problem}</Message> : null}

      <div className={styles.split}>
        <div className={styles.list}>
          <DataList
            caption="Emails this conference has sent"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => onOpen(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            hasMore={Boolean(cursor)}
            onReachEnd={() => void showMore()}
            empty={
              <EmptyState
                illustration={search || status ? 'noResults' : 'allDone'}
                title={search || status ? 'No emails match' : 'No email sent yet'}
                text={
                  search || status
                    ? 'Try another address, subject or state.'
                    : 'Every email this conference sends is listed here.'
                }
              />
            }
          />
        </div>

        {chosen ? (
          <SidePanel
            key={chosen.id}
            kicker={`To ${chosen.toEmail}`}
            title={chosen.subject}
            onClose={() => onOpen(null)}
          >
            <div className={flow.stack}>
              <div>
                <Badge tone={STATUS[chosen.status].tone}>{STATUS[chosen.status].label}</Badge>
              </div>
              <p className={flow.small}>
                Queued {formatDay(chosen.queuedAt, timeZone)}
                {chosen.sentAt ? `, sent ${formatDay(chosen.sentAt, timeZone)}` : ''}. Kind of
                email: {chosen.templateKey}.
              </p>
              {chosen.error ? (
                <Message tone="danger">The mail service said: {chosen.error}</Message>
              ) : null}
              {chosen.status === 'FAILED' || chosen.status === 'BOUNCED' ? (
                <div>
                  <Button kind="main" busy={busy} onClick={() => void again(chosen)}>
                    Send again
                  </Button>
                </div>
              ) : null}
              {chosen.status === 'BOUNCED' ? (
                <p className={flow.small}>
                  A bounced email usually means the address is wrong. Check it before sending again.
                </p>
              ) : null}
            </div>
          </SidePanel>
        ) : null}
      </div>
    </>
  );
}

/** Messages: write to authors or reviewers, and see every email the conference has sent. */
export function Messages() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const base = `/c/${conference.id}/messages`;
  // Templates and outreach are for the people who run the conference; a chair writes and reads the log.
  const runs = conference.myRoles.some((role) =>
    ['ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN'].includes(role),
  );
  const views: { key: View; label: string }[] = [
    { key: 'write', label: 'Send a message' },
    { key: 'log', label: 'Email log' },
    ...(runs ? [{ key: 'templates' as const, label: 'Email templates' }] : []),
    ...(runs && conference.modules.outreach === true
      ? [{ key: 'outreach' as const, label: 'Outreach' }]
      : []),
  ];
  const wanted = params.get('view');
  const view: View = views.some((item) => item.key === wanted) ? (wanted as View) : 'write';
  const [note, setNote] = useState<Note>(null);

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `${base}?${query}` : base, { scroll: false });
  };

  return (
    <div className={shell.column}>
      <PageHeader
        title="Messages"
        lead="Write to the conference's authors or reviewers, and see every email it has sent."
      />
      <ViewSwitch
        label="View"
        options={views}
        current={view}
        onChange={(next) => {
          setNote(null);
          go({ view: next === 'write' ? null : next, email: null, campaign: null, template: null });
        }}
      />
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {view === 'write' ? <Write conferenceId={conference.id} onSent={setNote} /> : null}
      {view === 'log' ? (
        <EmailLog
          conferenceId={conference.id}
          timeZone={conference.timeZone ?? null}
          openId={params.get('email')}
          onOpen={(id) => go({ email: id })}
          onDone={setNote}
        />
      ) : null}
      {view === 'templates' ? (
        <Templates
          conferenceId={conference.id}
          openKey={params.get('template')}
          onOpen={(key) => go({ template: key })}
        />
      ) : null}
      {view === 'outreach' ? (
        <Outreach
          conferenceId={conference.id}
          timeZone={conference.timeZone ?? null}
          openId={params.get('campaign')}
          onOpen={(id) => go({ campaign: id })}
        />
      ) : null}
    </div>
  );
}
