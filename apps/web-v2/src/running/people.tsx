'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { z } from 'zod';
import type { memberSchema, reviewerInvitationSchema } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  Message,
  Modal,
  PageHeader,
  QueueChips,
  SectionCard,
  SidePanel,
  TagField,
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
import styles from './running.module.css';

type View = 'invitations' | 'members';
type Invitation = z.infer<typeof reviewerInvitationSchema>;
type Member = z.infer<typeof memberSchema>;
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

type State = 'WAITING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REVOKED';
const STATES: Record<State, { label: string; tone: BadgeTone }> = {
  WAITING: { label: 'Waiting for an answer', tone: 'action' },
  ACCEPTED: { label: 'Accepted', tone: 'good' },
  DECLINED: { label: 'Declined', tone: 'late' },
  EXPIRED: { label: 'Expired', tone: 'attention' },
  REVOKED: { label: 'Withdrawn', tone: 'neutral' },
};

/** Where an invitation stands, in the five states the screen shows. */
export function invitationState(invitation: Invitation, now = new Date()): State {
  const stage = invitation.lifecycleStatus ?? invitation.status;
  if (stage === 'ACCEPTED' || stage === 'DECLINED' || stage === 'REVOKED' || stage === 'EXPIRED')
    return stage;
  if (invitation.revokedAt) return 'REVOKED';
  return new Date(invitation.expiresAt) <= now ? 'EXPIRED' : 'WAITING';
}

const ROLE_WORDS: Record<string, string> = {
  PLATFORM_ADMIN: 'Platform admin',
  ORG_ADMIN: 'Organisation admin',
  ORGANIZER: 'Organiser',
  CHAIR: 'Chair',
  REVIEWER: 'Reviewer',
  AUTHOR: 'Author',
};
type RoleQueue = 'ALL' | 'ORGANIZER' | 'CHAIR' | 'REVIEWER' | 'AUTHOR';
const ROLE_QUEUES: Record<RoleQueue, string> = {
  ALL: 'Everyone',
  ORGANIZER: 'Organisers',
  CHAIR: 'Chairs',
  REVIEWER: 'Reviewers',
  AUTHOR: 'Authors',
};

async function everyPage<Row>(
  load: (cursor?: string) => Promise<{ data: Row[]; nextCursor: string | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  let cursor: string | undefined;
  do {
    const page = await load(cursor);
    rows.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return rows;
}

/** The form for inviting one reviewer. What is known about them helps when papers are assigned. */
function Invite({
  conferenceId,
  onDone,
  onClose,
}: {
  conferenceId: string;
  onDone: (note: Note, link?: string) => void;
  onClose: () => void;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [fields, setFields] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [byEmail, setByEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      const made = expectStatus(
        await api.review.issueInvitation({
          params: { conferenceId },
          body: {
            email: email.trim(),
            delivery: byEmail ? 'EMAIL' : 'LINK_ONLY',
            ...(name.trim() ? { name: name.trim() } : {}),
            ...(affiliation.trim() ? { affiliation: affiliation.trim() } : {}),
            ...(fields.length > 0 ? { researchFields: fields } : {}),
            ...(note.trim() ? { roleNote: note.trim() } : {}),
          },
        }),
        201,
        "We couldn't make the invitation. Check the address and try again.",
      );
      onDone(
        {
          tone: 'good',
          text: byEmail
            ? `The invitation is on its way to ${made.email}.`
            : `The invitation for ${made.email} is ready. Nothing was emailed; send them the link below yourself.`,
        },
        byEmail ? undefined : made.invitationUrl,
      );
    } catch (error) {
      setProblem(
        problemText(error, "We couldn't make the invitation. Check the address and try again."),
      );
      setBusy(false);
    }
  };

  return (
    <SectionCard title="Invite a reviewer">
      <form className={flow.stack} onSubmit={(event) => void submit(event)}>
        <TextField
          label="Email"
          type="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Name (optional)"
          hint="The invitation greets them by it."
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Affiliation (optional)"
          maxLength={300}
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
        <TagField
          label="Research fields (optional)"
          hint="Type a field and press Enter. They are shown when you choose reviewers for a paper."
          placeholder="For example: remote sensing"
          tags={fields}
          onAdd={(field) => {
            const clean = field.trim().slice(0, 100);
            const known = fields.some((item) => item.toLowerCase() === clean.toLowerCase());
            if (clean && !known && fields.length < 30) setFields([...fields, clean]);
          }}
          onRemove={(field) => setFields(fields.filter((item) => item !== field))}
        />
        <TextArea
          label="Note for yourselves (optional)"
          hint="Kept with the invitation. It is not sent to them."
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <fieldset className={styles.pick}>
          <legend className={flow.strong}>How they get it</legend>
          <Choice
            type="radio"
            name="delivery"
            label="Email the invitation to them"
            checked={byEmail}
            onChange={() => setByEmail(true)}
          />
          <Choice
            type="radio"
            name="delivery"
            label="Only make a link, which I will send myself"
            checked={!byEmail}
            onChange={() => setByEmail(false)}
          />
        </fieldset>
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <div className={flow.row}>
          <Button kind="main" type="submit" busy={busy}>
            {byEmail ? 'Send invitation' : 'Make the link'}
          </Button>
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function Invitations({
  conferenceId,
  timeZone,
  openId,
  onOpen,
}: {
  conferenceId: string;
  timeZone: string | null;
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const [queue, setQueue] = useState<State | 'ALL'>('ALL');
  const [typed, setTyped] = useState('');
  const [inviting, setInviting] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [link, setLink] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const loaded = useLoad(
    () =>
      everyPage<Invitation>(async (cursor) =>
        expectStatus(
          await api.review.listInvitations({
            params: { conferenceId },
            query: { includeHistory: 'true', limit: 100, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the invitations.",
        ),
      ),
    [conferenceId],
  );
  const all = loaded.data ?? [];
  const wanted = typed.trim().toLowerCase();
  const shown = all.filter(
    (row) =>
      (queue === 'ALL' || invitationState(row) === queue) &&
      (!wanted ||
        row.email.toLowerCase().includes(wanted) ||
        (row.name ?? '').toLowerCase().includes(wanted) ||
        (row.researchFields ?? []).some((field) => field.toLowerCase().includes(wanted))),
  );
  const chosen = all.find((row) => row.id === openId) ?? null;
  const chosenState = chosen ? invitationState(chosen) : null;

  const done = (result: Note, made?: string) => {
    setNote(result);
    setLink(made ?? null);
    setInviting(false);
    loaded.reload();
  };

  const act = async (work: () => Promise<Note | { note: Note; link: string }>) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      const result = await work();
      if (result && 'note' in result) done(result.note, result.link);
      else done(result);
      setRevoking(false);
    } catch (error) {
      setProblem(problemText(error, "That didn't work. Reload the page and try again."));
    }
    setBusy(false);
  };

  const params = (invitation: Invitation) => ({ conferenceId, invitationId: invitation.id });
  const sendAgain = (invitation: Invitation) =>
    act(async () => {
      expectStatus(
        await api.review.resendInvitation({ params: params(invitation) }),
        200,
        "We couldn't send the invitation again.",
      );
      return { tone: 'good', text: `The invitation is on its way to ${invitation.email} again.` };
    });
  const showLink = (invitation: Invitation) =>
    act(async () => {
      const made = expectStatus(
        await api.review.invitationLink({ params: params(invitation) }),
        200,
        "We couldn't get the link.",
      );
      return {
        note: {
          tone: 'good',
          text: `This is the invitation link for ${invitation.email}. Anyone who has it can accept as them.`,
        },
        link: made.invitationUrl,
      };
    });
  const revoke = (invitation: Invitation) =>
    act(async () => {
      expectStatus(
        await api.review.revokeInvitation({ params: params(invitation) }),
        204,
        "We couldn't withdraw the invitation.",
      );
      return { tone: 'good', text: `The invitation to ${invitation.email} is withdrawn.` };
    });
  const inviteAgain = (invitation: Invitation) =>
    act(async () => {
      expectStatus(
        await api.review.invitationOperation({
          params: params(invitation),
          body: {
            requestId: crypto.randomUUID(),
            version: invitation.version ?? 0,
            action: 'REINVITE',
          },
        }),
        200,
        "We couldn't invite them again.",
      );
      return { tone: 'good', text: `A new invitation is on its way to ${invitation.email}.` };
    });

  const columns: Column<Invitation>[] = [
    {
      key: 'person',
      heading: 'Person',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.name || row.email}</span>
          <span className={flow.small}>
            {row.name ? `${row.email} · ` : ''}
            {(row.researchFields ?? []).join(', ') || 'No research fields given'}
          </span>
        </span>
      ),
    },
    {
      key: 'state',
      heading: 'Invitation',
      cell: (row) => {
        const state = STATES[invitationState(row)];
        return <Badge tone={state.tone}>{state.label}</Badge>;
      },
    },
    {
      key: 'date',
      heading: 'Invited',
      cell: (row) => (
        <span className={flow.small}>{formatDay(row.sentAt ?? row.createdAt, timeZone)}</span>
      ),
    },
  ];

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {link ? (
        <Message tone="attention">
          <span className={styles.prose}>{link}</span>{' '}
          <Button kind="quiet" onClick={() => void navigator.clipboard?.writeText(link)}>
            Copy the link
          </Button>
        </Message>
      ) : null}
      {problem && !revoking ? <Message tone="danger">{problem}</Message> : null}

      {inviting ? (
        <Invite conferenceId={conferenceId} onDone={done} onClose={() => setInviting(false)} />
      ) : (
        <div>
          <Button
            kind="main"
            onClick={() => {
              setNote(null);
              setLink(null);
              setInviting(true);
            }}
          >
            Invite a reviewer
          </Button>
        </div>
      )}

      <div className={styles.toolbar}>
        <QueueChips
          label="Show invitations"
          options={[
            { key: 'ALL' as const, label: 'All', count: all.length },
            ...(Object.keys(STATES) as State[]).map((key) => ({
              key,
              label: STATES[key].label,
              count: all.filter((row) => invitationState(row) === key).length,
            })),
          ]}
          current={queue}
          onChange={(next) => {
            setQueue(next);
            onOpen(null);
          }}
        />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <TextField
            label="Search by name, email or research field"
            type="search"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}

      <div className={styles.split}>
        <div className={styles.list}>
          <DataList
            caption="Reviewer invitations"
            columns={columns}
            rows={shown}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => onOpen(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration={all.length === 0 ? 'noReviewers' : 'noResults'}
                title={all.length === 0 ? 'Nobody invited yet' : 'No invitations match'}
                text={
                  all.length === 0
                    ? 'Invite the people you would like to review for this conference.'
                    : 'Try another search, or another state.'
                }
              />
            }
          />
        </div>

        {chosen && chosenState ? (
          <SidePanel
            key={chosen.id}
            kicker={chosen.email}
            title={chosen.name || chosen.email}
            onClose={() => onOpen(null)}
          >
            <div className={flow.stack}>
              <div>
                <Badge tone={STATES[chosenState].tone}>{STATES[chosenState].label}</Badge>
              </div>
              <p className={flow.small}>
                Invited {formatDay(chosen.sentAt ?? chosen.createdAt, timeZone)}.{' '}
                {chosenState === 'WAITING'
                  ? `The link works until ${formatDay(chosen.expiresAt, timeZone)}.`
                  : chosenState === 'ACCEPTED' && chosen.acceptedAt
                    ? `Accepted ${formatDay(chosen.acceptedAt, timeZone)}.`
                    : chosenState === 'DECLINED' && chosen.declinedAt
                      ? `Declined ${formatDay(chosen.declinedAt, timeZone)}.`
                      : chosenState === 'EXPIRED'
                        ? `The link stopped working ${formatDay(chosen.expiresAt, timeZone)}.`
                        : ''}
              </p>
              {chosen.affiliation ? <p className={flow.small}>{chosen.affiliation}</p> : null}
              {(chosen.researchFields ?? []).length > 0 ? (
                <div className={flow.row}>
                  {(chosen.researchFields ?? []).map((field) => (
                    <Badge key={field}>{field}</Badge>
                  ))}
                </div>
              ) : null}
              {chosen.roleNote ? (
                <div>
                  <span className={flow.small}>Note for yourselves</span>
                  <p className={styles.prose}>{chosen.roleNote}</p>
                </div>
              ) : null}

              {chosenState === 'WAITING' ? (
                <div className={flow.row}>
                  <Button kind="second" busy={busy} onClick={() => void sendAgain(chosen)}>
                    Send again
                  </Button>
                  <Button kind="second" onClick={() => void showLink(chosen)}>
                    Show the link
                  </Button>
                  <Button
                    kind="quiet"
                    onClick={() => {
                      setProblem(null);
                      setRevoking(true);
                    }}
                  >
                    Withdraw
                  </Button>
                </div>
              ) : chosenState === 'ACCEPTED' ? (
                <p className={flow.small}>
                  They review for this conference now. Give them papers under Reviews.
                </p>
              ) : (
                <div>
                  <Button kind="second" busy={busy} onClick={() => void inviteAgain(chosen)}>
                    Invite again
                  </Button>
                </div>
              )}
            </div>
          </SidePanel>
        ) : null}
      </div>

      {revoking && chosen ? (
        <Modal
          open
          warning
          kicker="Their link stops working"
          title={`Withdraw the invitation to ${chosen.name || chosen.email}?`}
          onClose={() => setRevoking(false)}
          actions={
            <>
              <Button kind="second" onClick={() => setRevoking(false)}>
                Keep it
              </Button>
              <Button kind="main" busy={busy} onClick={() => void revoke(chosen)}>
                Withdraw the invitation
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            They are not told. You can invite them again later, which sends a new link.
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}

function Members({ conferenceId, canChange }: { conferenceId: string; canChange: boolean }) {
  const [queue, setQueue] = useState<RoleQueue>('ALL');
  const [typed, setTyped] = useState('');
  const loaded = useLoad(
    () =>
      everyPage<Member>(async (cursor) =>
        expectStatus(
          await api.conferences.listMembers({
            params: { id: conferenceId },
            query: { limit: 100, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the members.",
        ),
      ),
    [conferenceId],
  );
  const all = loaded.data ?? [];
  const wanted = typed.trim().toLowerCase();
  const has = (member: Member, role: RoleQueue) =>
    role === 'ALL' || (member.roles as string[]).includes(role);
  const shown = all
    .filter(
      (member) =>
        has(member, queue) &&
        (!wanted ||
          member.name.toLowerCase().includes(wanted) ||
          member.email.toLowerCase().includes(wanted)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const columns: Column<Member>[] = [
    {
      key: 'person',
      heading: 'Person',
      cell: (member) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{member.name}</span>
          <span className={flow.small}>{member.email}</span>
        </span>
      ),
    },
    {
      key: 'roles',
      heading: 'Roles',
      cell: (member) => (
        <span className={flow.row}>
          {member.roles.map((role) => (
            <Badge key={role}>{ROLE_WORDS[role] ?? role}</Badge>
          ))}
          {member.scope === 'ORGANIZATION' ? <Badge tone="action">Whole organisation</Badge> : null}
        </span>
      ),
    },
  ];

  return (
    <>
      {canChange ? null : (
        <p className={flow.small}>
          You can see who is in the conference. An organiser changes who has which role.
        </p>
      )}
      <div className={styles.toolbar}>
        <QueueChips
          label="Show members"
          options={(Object.keys(ROLE_QUEUES) as RoleQueue[]).map((key) => ({
            key,
            label: ROLE_QUEUES[key],
            count: all.filter((member) => has(member, key)).length,
          }))}
          current={queue}
          onChange={setQueue}
        />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.search}>
          <TextField
            label="Search by name or email"
            type="search"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      <DataList
        caption="Members of the conference"
        columns={columns}
        rows={shown}
        rowKey={(member) => member.membershipId}
        loading={loaded.state === 'loading'}
        empty={
          <EmptyState
            illustration="noResults"
            title="Nobody matches"
            text="Try another name, email or role."
          />
        }
      />
    </>
  );
}

/** People: the reviewers who were invited, and everyone who is in the conference. */
export function People() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const base = `/c/${conference.id}/people`;
  const view: View = params.get('view') === 'members' ? 'members' : 'invitations';
  const canChange = conference.myRoles.some((role) =>
    ['ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN'].includes(role),
  );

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
        title="People"
        lead="Invite reviewers, follow their answers, and see everyone who is in the conference."
      />
      <ViewSwitch
        label="View"
        options={[
          { key: 'invitations', label: 'Reviewer invitations' },
          { key: 'members', label: 'Members' },
        ]}
        current={view}
        onChange={(next) => go({ view: next === 'invitations' ? null : next, invitation: null })}
      />
      {view === 'invitations' ? (
        <Invitations
          conferenceId={conference.id}
          timeZone={conference.timeZone ?? null}
          openId={params.get('invitation')}
          onOpen={(id) => go({ invitation: id })}
        />
      ) : (
        <Members conferenceId={conference.id} canChange={canChange} />
      )}
    </div>
  );
}
