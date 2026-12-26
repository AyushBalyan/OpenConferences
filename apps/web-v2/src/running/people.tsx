'use client';

import { LoadFailure } from '@/components/load-failure';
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
  SidePanel,
  TagField,
  TextArea,
  TextField,
  ViewSwitch,
  type BadgeTone,
  type Column,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { rolesAsNouns } from '@/shell/nav';
import { useMe } from '@/shell/session';

import a from '@/shell/admin.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';
import work from './work-list.module.css';
import c from './communications.module.css';
import { Initials, SummaryCards, ListSearch, RowAction } from './work-list';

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
type RoleQueue = 'PENDING' | 'ALL' | 'ORGANIZER' | 'CHAIR' | 'REVIEWER' | 'AUTHOR';
const ROLE_QUEUES: Record<RoleQueue, string> = {
  ALL: 'Everyone',
  ORGANIZER: 'Organisers',
  CHAIR: 'Chairs',
  REVIEWER: 'Reviewers',
  AUTHOR: 'Authors',
  PENDING: 'Pending invitations',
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
    <SidePanel title="Invite a reviewer" onClose={onClose}>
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
    </SidePanel>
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
            query: { includeHistory: 'true', limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the invitations.",
        ),
      ),
    [conferenceId],
    { remember: 'people-invitations' },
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
        <span className={work.person}>
          <Initials name={row.name || row.email} />
          <span className={styles.cell}>
            <span className={flow.strong}>{row.name || row.email}</span>
            <span className={flow.small}>
              {row.name ? `${row.email} · ` : ''}
              {(row.researchFields ?? []).join(', ') || 'No research fields given'}
            </span>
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
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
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

      <SummaryCards
        loading={loaded.state === 'loading'}
        cards={(
          [
            ['ALL', 'Invitations', 'Messages', 'All reviewers invited'],
            ['WAITING', 'Pending', 'Clock', 'Waiting for a reply'],
            ['ACCEPTED', 'Accepted', 'Decisions', 'Joined the review team'],
            ['DECLINED', 'Declined', 'Reviews', 'Unable to review'],
          ] as const
        ).map(([key, label, icon, detail]) => ({
          label,
          icon,
          detail,
          count:
            key === 'ALL' ? all.length : all.filter((row) => invitationState(row) === key).length,
          active: queue === key,
          select: () => {
            setQueue(key);
            onOpen(null);
          },
        }))}
      />
      <div className={work.filters}>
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
      <div className={work.controls + ' ' + c.tools}>
        <ListSearch
          label="Search by name, email or research field"
          value={typed}
          onChange={setTyped}
        />{' '}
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
      {inviting ? (
        <Invite conferenceId={conferenceId} onDone={done} onClose={() => setInviting(false)} />
      ) : null}

      <div className={styles.split}>
        <div className={work.list + ' ' + c.list}>
          <DataList
            failure={loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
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
              <div className={a.scope}>
                <Initials name={chosen.name || chosen.email} />
                <span>
                  <small>Invited roles</small>
                  <strong>
                    {(chosen.roles?.length ? chosen.roles : ['REVIEWER'])
                      .map((role) => ROLE_WORDS[role] ?? role)
                      .join(' · ')}
                  </strong>
                </span>
              </div>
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

const STAFF_ROLES = [
  {
    key: 'ORGANIZER',
    label: 'Organiser',
    does: 'Sets the conference up, and sees registrations and payments.',
  },
  { key: 'CHAIR', label: 'Chair', does: 'Runs reviews and decisions.' },
  { key: 'REVIEWER', label: 'Reviewer', does: 'Reviews the papers assigned to them.' },
] as const;
type StaffRoleKey = (typeof STAFF_ROLES)[number]['key'];
const RANK: Record<string, number> = {
  AUTHOR: 1,
  REVIEWER: 2,
  CHAIR: 3,
  ORGANIZER: 4,
  ORG_ADMIN: 5,
  PLATFORM_ADMIN: 6,
};
/** A role can be given or taken away only by someone whose own role is above it. */
function mayGive(myRoles: ReadonlyArray<string>, role: string): boolean {
  return (RANK[role] ?? 99) < Math.max(0, ...myRoles.map((mine) => RANK[mine] ?? 0));
}
/** Chairs and organisers sign in with an emailed code each time. */
const NEEDS_CODES: ReadonlyArray<string> = ['ORGANIZER', 'CHAIR'];

/** Add a person by email. With an account they get the roles at once; without, an invitation. */
function AddPerson({
  conferenceId,
  myRoles,
  onDone,
  onClose,
}: {
  conferenceId: string;
  myRoles: ReadonlyArray<string>;
  onDone: (note: Note) => void;
  onClose: () => void;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roles, setRoles] = useState<Set<StaffRoleKey>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (roles.size === 0) {
      setProblem('Choose at least one role for them.');
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.conferences.addMember({
          params: { id: conferenceId },
          body: {
            email: email.trim(),
            roles: [...roles],
            ...(name.trim() ? { name: name.trim() } : {}),
          },
        }),
        201,
        "We couldn't add them. Check the address and try again.",
      );
      onDone({
        tone: 'good',
        text:
          answer.outcome === 'INVITED'
            ? `${answer.email} has no account yet, so we emailed them an invitation. They appear here once they accept.`
            : answer.addedRoles.length > 0
              ? `${answer.message}.`
              : `${answer.message}. Nothing was changed.`,
      });
    } catch (error) {
      setProblem(problemText(error, "We couldn't add them. Check the address and try again."));
      setBusy(false);
    }
  };

  return (
    <SidePanel title="Add a person" onClose={onClose}>
      <form className={flow.stack} onSubmit={(event) => void submit(event)}>
        <div className={a.scope}>
          <span>
            <strong>Conference access</strong>
            <small>
              Existing accounts get these roles immediately. New people receive an email invitation.
            </small>
          </span>
        </div>
        <TextField
          label="Their email"
          type="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Their name (optional)"
          hint="Used to greet them if they have no account yet."
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <fieldset className={styles.pick}>
          <legend className={flow.strong}>Roles</legend>
          {STAFF_ROLES.filter((role) => mayGive(myRoles, role.key)).map((role) => (
            <div className={a.role} key={role.key}>
              <Choice
                label={`${role.label}. ${role.does}`}
                checked={roles.has(role.key)}
                onChange={(event) => {
                  const next = new Set(roles);
                  if (event.target.checked) next.add(role.key);
                  else next.delete(role.key);
                  setRoles(next);
                }}
              />
            </div>
          ))}
        </fieldset>
        {[...roles].some((role) => NEEDS_CODES.includes(role)) ? (
          <Message tone="attention">
            Chairs and organisers sign in with a code we email them each time. This person will be
            asked to switch that on.
          </Message>
        ) : null}
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <div className={flow.row}>
          <Button kind="main" type="submit" busy={busy} disabled={!roles.size || !email.trim()}>
            Add them
          </Button>
          <Button kind="quiet" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </SidePanel>
  );
}

function Members({
  onInvitation,
  conferenceId,
  myRoles,
  myUserId,
  canChange,
  openId,
  onOpen,
}: {
  conferenceId: string;
  myRoles: ReadonlyArray<string>;
  onInvitation: (id: string) => void;
  myUserId: string;
  canChange: boolean;
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const [queue, setQueue] = useState<RoleQueue>('ALL');
  const [typed, setTyped] = useState('');
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<
    { kind: 'give'; role: StaffRoleKey } | { kind: 'remove' } | null
  >(null);

  const loaded = useLoad(
    async () => {
      const [members, invited] = await Promise.all([
        everyPage<Member>(async (cursor) =>
          expectStatus(
            await api.conferences.listMembers({
              params: { id: conferenceId },
              query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
            }),
            200,
            "We couldn't load the members.",
          ),
        ),
        // People who were invited and have not answered yet are shown too.
        everyPage<Invitation>(async (cursor) =>
          expectStatus(
            await api.review.listInvitations({
              params: { conferenceId },
              query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
            }),
            200,
            "We couldn't load the invitations.",
          ),
        ).catch(() => null),
      ]);
      return {
        members,
        invitationError: invited === null,
        invited: (invited ?? []).filter((row) => invitationState(row) === 'WAITING'),
      };
    },
    [conferenceId],
    { remember: 'people-members' },
  );

  type Row =
    | { key: string; kind: 'member'; member: Member; name: string; email: string; roles: string[] }
    | { key: string; kind: 'invited'; name: string; email: string; roles: string[] };
  const rows: Row[] = [
    ...(loaded.data?.members ?? []).map((member): Row => ({
      key: member.membershipId,
      kind: 'member',
      member,
      name: member.name,
      email: member.email,
      roles: member.roles,
    })),
    ...(loaded.data?.invited ?? []).map((invitation): Row => ({
      key: invitation.id,
      kind: 'invited',
      name: invitation.name || invitation.email,
      email: invitation.email,
      roles: invitation.roles?.length ? invitation.roles : ['REVIEWER'],
    })),
  ];
  const wanted = typed.trim().toLowerCase();
  const has = (row: Row, role: RoleQueue) =>
    role === 'PENDING' ? row.kind === 'invited' : role === 'ALL' || row.roles.includes(role);
  const shown = rows
    .filter(
      (row) =>
        has(row, queue) &&
        (!wanted ||
          row.name.toLowerCase().includes(wanted) ||
          row.email.toLowerCase().includes(wanted)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const chosen = rows.find((row) => row.key === openId && row.kind === 'member');
  const person = chosen?.kind === 'member' ? chosen.member : null;
  const wholeOrganisation = person?.scope === 'ORGANIZATION';

  const act = async (work: () => Promise<Note>) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      setNote(await work());
      setAsking(null);
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, "That didn't work. Reload the page and try again."));
    }
    setBusy(false);
  };
  const give = (member: Member, role: StaffRoleKey) =>
    act(async () => {
      expectStatus(
        await api.conferences.grantRole({
          params: { id: conferenceId },
          body: { userId: member.userId, role, scope: 'CONFERENCE' },
        }),
        201,
        "We couldn't give them the role.",
      );
      return { tone: 'good', text: `${member.name} is now ${rolesAsNouns([role])}.` };
    });
  const take = (member: Member, role: StaffRoleKey) =>
    act(async () => {
      expectStatus(
        await api.conferences.revokeRole({
          params: { id: conferenceId },
          body: { userId: member.userId, role, scope: 'CONFERENCE' },
        }),
        200,
        "We couldn't take the role away.",
      );
      return { tone: 'good', text: `${member.name} is no longer ${rolesAsNouns([role])}.` };
    });
  const remove = (member: Member) =>
    act(async () => {
      const answer = expectStatus(
        await api.conferences.removeMember({
          params: { id: conferenceId },
          body: { userId: member.userId },
        }),
        200,
        "We couldn't remove them.",
      );
      onOpen(null);
      return { tone: 'good', text: `${answer.message}.` };
    });

  const columns: Column<Row>[] = [
    {
      key: 'person',
      heading: 'Person',
      cell: (row) => (
        <span className={work.person}>
          <Initials name={row.name} />
          <span className={styles.cell}>
            <span className={flow.strong}>{row.name}</span>
            <span className={flow.small}>{row.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'roles',
      heading: 'Roles',
      cell: (row) => (
        <span className={flow.row}>
          {row.roles.map((role) => (
            <Badge key={role}>{ROLE_WORDS[role] ?? role}</Badge>
          ))}
          {row.kind === 'invited' ? <Badge tone="action">Invited, not answered yet</Badge> : null}
          {row.kind === 'member' && row.member.scope === 'ORGANIZATION' ? (
            <Badge tone="action">Whole organisation</Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'action',
      heading: '',
      cell: (row) =>
        row.kind === 'invited' ? (
          <RowAction label="View invitation" />
        ) : (
          <RowAction label={canChange ? 'Manage' : 'View roles'} />
        ),
    },
  ];

  return (
    <>
      {loaded.data?.invitationError ? (
        <div className={flow.row}>
          <Message tone="attention">
            Pending invitations could not be loaded. Counts include members only.
          </Message>
          <Button kind="quiet" onClick={loaded.reload}>
            Try again
          </Button>
        </div>
      ) : null}
      {note && !person ? <Message tone={note.tone}>{note.text}</Message> : null}
      <SummaryCards
        loading={loaded.state === 'loading'}
        cards={(
          [
            ['ALL', 'Everyone', 'People', 'Includes pending invitations'],
            ['REVIEWER', 'Reviewers', 'Reviews', 'Review team'],
            ['AUTHOR', 'Authors', 'Submissions', 'Submitting papers'],
            ['CHAIR', 'Chairs', 'Decisions', 'Review coordination'],
          ] as const
        ).map(([key, label, icon, detail]) => ({
          label,
          icon,
          detail,
          count: rows.filter((row) => has(row, key)).length,
          active: queue === key,
          select: () => {
            setQueue(key);
            onOpen(null);
          },
        }))}
      />
      <div className={work.filters}>
        <QueueChips
          label="Show members"
          options={(Object.keys(ROLE_QUEUES) as RoleQueue[]).map((key) => ({
            key,
            label: ROLE_QUEUES[key],
            count: rows.filter((row) => has(row, key)).length,
          }))}
          current={queue}
          onChange={(next) => {
            setQueue(next);
            onOpen(null);
          }}
        />
      </div>
      <div className={work.controls + ' ' + c.tools}>
        <ListSearch label="Search by name or email" value={typed} onChange={setTyped} />{' '}
        {canChange ? (
          <Button
            kind="main"
            onClick={() => {
              setNote(null);
              setAdding(true);
            }}
          >
            Add a person
          </Button>
        ) : (
          <p className={flow.small}>
            You can see who is in the conference. An organiser changes who has which role.
          </p>
        )}
      </div>
      {canChange && adding ? (
        <AddPerson
          conferenceId={conferenceId}
          myRoles={myRoles}
          onDone={(result) => {
            setNote(result);
            setAdding(false);
            loaded.reload();
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}

      <div className={styles.split}>
        <div className={work.list + ' ' + c.list}>
          <DataList
            failure={loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
            caption="Members of the conference"
            columns={columns}
            rows={shown}
            rowKey={(row) => row.key}
            selectedKey={openId}
            onSelect={(row) => {
              if (row.kind === 'invited') return onInvitation(row.key);
              setNote(null);
              setProblem(null);
              onOpen(row.key !== openId ? row.key : null);
            }}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration="noResults"
                title="Nobody matches"
                text="Try another name, email or role."
              />
            }
          />
        </div>

        {person ? (
          <SidePanel
            key={person.membershipId}
            kicker={person.email}
            title={person.name}
            onClose={() => onOpen(null)}
          >
            <div className={flow.stack}>
              <div className={a.scope}>
                <Initials name={person.name} />
                <span>
                  <small>{wholeOrganisation ? 'Whole organisation' : 'This conference'}</small>
                  <strong>
                    {person.roles.map((role) => ROLE_WORDS[role] ?? role).join(' · ')}
                  </strong>
                </span>
              </div>
              {note ? <Message tone={note.tone}>{note.text}</Message> : null}
              {wholeOrganisation ? (
                <p className={flow.small}>
                  This access applies across the organisation. Conference role changes cannot
                  override it.
                </p>
              ) : !canChange ? (
                <p className={flow.small}>An organiser can change these conference roles.</p>
              ) : (
                <>
                  <fieldset className={styles.pick}>
                    <legend className={flow.strong}>Roles in this conference</legend>
                    <p className={flow.small}>
                      Changes save immediately. Adding a chair or organiser requires confirmation.
                    </p>
                    {STAFF_ROLES.map((role) => {
                      const held = person.roles.includes(role.key);
                      const allowed = mayGive(myRoles, role.key) && person.userId !== myUserId;
                      return (
                        <div className={a.role} key={role.key}>
                          <Choice
                            label={role.label}
                            checked={held}
                            disabled={busy || !allowed}
                            onChange={() => {
                              setProblem(null);
                              if (held) void take(person, role.key);
                              else if (NEEDS_CODES.includes(role.key))
                                setAsking({ kind: 'give', role: role.key });
                              else void give(person, role.key);
                            }}
                          />
                          <span className={styles.load}>
                            {role.does}
                            {allowed
                              ? ''
                              : person.userId === myUserId
                                ? ' You cannot change your own roles.'
                                : ' Only someone with a higher role than this can change it.'}
                          </span>
                        </div>
                      );
                    })}
                  </fieldset>
                  <p className={flow.small}>
                    {person.roles.includes('AUTHOR')
                      ? 'They are also an author, which comes from submitting a paper.'
                      : 'Author is not a role you give: it comes from submitting a paper.'}
                  </p>
                  {problem && !asking ? <Message tone="danger">{problem}</Message> : null}
                  {person.userId !== myUserId &&
                  person.roles.some((role) => role !== 'AUTHOR') &&
                  person.roles.every((role) => role === 'AUTHOR' || mayGive(myRoles, role)) ? (
                    <div>
                      <Button
                        kind="quiet"
                        onClick={() => {
                          setProblem(null);
                          setAsking({ kind: 'remove' });
                        }}
                      >
                        Remove from conference
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </SidePanel>
        ) : null}
      </div>

      {asking?.kind === 'give' && person ? (
        <Modal
          open
          warning
          kicker="This role needs sign-in codes"
          title={`Make ${person.name} ${rolesAsNouns([asking.role])}?`}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button kind="main" busy={busy} onClick={() => void give(person, asking.role)}>
                Give the role
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Chairs and organisers sign in with a code we email them each time. {person.name} will be
            asked to switch that on before they can use the role.
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
      {asking?.kind === 'remove' && person ? (
        <Modal
          open
          warning
          kicker="They lose their roles here"
          title={`Remove ${person.name} from the conference?`}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setAsking(null)}>
                Keep them
              </Button>
              <Button kind="main" busy={busy} onClick={() => void remove(person)}>
                Remove from conference
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Their account stays, and so do the reviews they have sent in. If they are an author of a
            paper they stay as an author. They are not told.
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}

/** People: the reviewers who were invited, and everyone who is in the conference. */
export function People() {
  const conference = useConference();
  const me = useMe();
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
    <div className={work.page + ' ' + c.page}>
      <PageHeader title="People" lead={conference.name} />
      <div className={work.tabs}>
        <ViewSwitch
          label="View"
          options={[
            { key: 'invitations', label: 'Reviewer invitations' },
            { key: 'members', label: 'Members' },
          ]}
          current={view}
          onChange={(next) =>
            go({ view: next === 'invitations' ? null : next, invitation: null, member: null })
          }
        />
      </div>
      {view === 'invitations' ? (
        <Invitations
          conferenceId={conference.id}
          timeZone={conference.timeZone ?? null}
          openId={params.get('invitation')}
          onOpen={(id) => go({ invitation: id })}
        />
      ) : (
        <Members
          onInvitation={(id) => go({ view: null, member: null, invitation: id })}
          conferenceId={conference.id}
          myRoles={conference.myRoles}
          myUserId={me.id}
          canChange={canChange}
          openId={params.get('member')}
          onOpen={(id) => go({ member: id })}
        />
      )}
    </div>
  );
}
