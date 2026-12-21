'use client';

import { useState, type FormEvent } from 'react';
import { INTEGRATION_SCOPES, type IntegrationScope } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  Message,
  Modal,
  SectionCard,
  SidePanel,
  TextField,
  type BadgeTone,
  type Column,
  SheetHeading,
} from '@/components';
import { expectStatus, problemText } from '@/lib/browser-api';
import {
  ACTIVE_KEY_LIMIT,
  SCOPE_WORDS,
  activeKeys,
  integrationsApi,
  keyState,
  withScope,
  withoutScope,
  type Integration,
  type IntegrationKey,
} from '@/lib/integrations';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import work from '@/running/work-list.module.css';
import { RowAction } from '@/running/work-list';
import styles from '@/running/running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Asking =
  { kind: 'remove' } | { kind: 'takeOver' } | { kind: 'revokeKey'; key: IntegrationKey } | null;

const STATUS: Record<Integration['status'], { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: 'Working', tone: 'good' },
  SUSPENDED: { label: 'Paused', tone: 'attention' },
  REVOKED: { label: 'Removed', tone: 'neutral' },
};
const KEY_STATE = { active: 'Working', expired: 'Expired', revoked: 'Revoked' } as const;

/** Tick boxes for permissions. Ticking one ticks what it needs; unticking one unticks what needed it. */
function Permissions({
  legend,
  offered,
  chosen,
  onChange,
}: {
  legend: string;
  offered: ReadonlyArray<IntegrationScope>;
  chosen: ReadonlyArray<IntegrationScope>;
  onChange: (next: IntegrationScope[]) => void;
}) {
  return (
    <fieldset className={styles.pick}>
      <legend className={flow.strong}>{legend}</legend>
      {offered.map((scope) => (
        <Choice
          key={scope}
          label={SCOPE_WORDS[scope]}
          checked={chosen.includes(scope)}
          onChange={(event) =>
            onChange(
              (event.target.checked
                ? withScope(chosen, scope)
                : withoutScope(chosen, scope)
              ).filter((item) => offered.includes(item)),
            )
          }
        />
      ))}
    </fieldset>
  );
}

/** Integrations: access keys for a bot or the phone app, each with only the permissions it needs. */
export function Integrations() {
  const conference = useConference();
  const conferenceId = conference.id;
  const timeZone = conference.timeZone ?? null;
  const [openId, setOpenId] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [scopes, setScopes] = useState<IntegrationScope[]>(['papers:read']);
  const [editing, setEditing] = useState<IntegrationScope[] | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [label, setLabel] = useState('Bot key');
  const [days, setDays] = useState('30');
  const [keyScopes, setKeyScopes] = useState<IntegrationScope[]>([]);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [log, setLog] = useState<
    | {
        id: string;
        route: string;
        status: number;
        resultCount: number | null;
        observedAt: string;
      }[]
    | null
  >(null);

  const loaded = useLoad(async () => {
    const rows: Integration[] = [];
    let cursor: string | undefined;
    do {
      const page = expectStatus(
        await integrationsApi.list({
          params: { conferenceId },
          query: { limit: 25, ...(cursor ? { cursor } : {}) },
        }),
        200,
        "We couldn't load the integrations.",
      );
      rows.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return rows;
  }, [conferenceId]);

  const rows = loaded.data ?? [];
  const chosen = rows.find((row) => row.id === openId) ?? null;
  const now = new Date();
  const params = chosen ? { conferenceId, integrationId: chosen.id } : null;

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      setNote(await work());
      setAsking(null);
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, fallback));
    }
    setBusy(false);
  };

  const select = (id: string | null) => {
    setOpenId(id);
    setSecret(null);
    setEditing(null);
    setIssuing(false);
    setLog(null);
    setProblem(null);
  };

  const create = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const made = expectStatus(
        await integrationsApi.create({
          params: { conferenceId },
          body: {
            name: name.trim(),
            scopes,
            ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
          },
        }),
        201,
        "We couldn't add the integration. Try again.",
      );
      setAdding(false);
      setName('');
      setPurpose('');
      setScopes(['papers:read']);
      select(made.id);
      return { tone: 'good', text: `“${made.name}” is added. Make a key to connect it.` };
    }, "We couldn't add the integration. Try again.");
  };

  const change = (
    body: { scopes?: IntegrationScope[]; status?: 'ACTIVE' | 'SUSPENDED' },
    done: string,
  ) =>
    run(async () => {
      if (!chosen || !params) return null;
      expectStatus(
        await integrationsApi.update({ params, body: { version: chosen.version, ...body } }),
        200,
        "We couldn't save that. It may have been changed by someone else; reload and try again.",
      );
      setEditing(null);
      return { tone: 'good', text: done };
    }, "We couldn't save that. It may have been changed by someone else; reload and try again.");

  const remove = () =>
    run(async () => {
      if (!chosen || !params) return null;
      expectStatus(
        await integrationsApi.revoke({ params, body: { version: chosen.version } }),
        200,
        "We couldn't remove it. Reload and try again.",
      );
      setSecret(null);
      return {
        tone: 'good',
        text: `“${chosen.name}” is removed, and all its keys have stopped working.`,
      };
    }, "We couldn't remove it. Reload and try again.");

  const takeOver = () =>
    run(async () => {
      if (!chosen || !params) return null;
      expectStatus(
        await integrationsApi.reauthorize({ params, body: { version: chosen.version } }),
        200,
        "We couldn't do that. Reload and try again.",
      );
      setSecret(null);
      return {
        tone: 'good',
        text: `“${chosen.name}” now runs under your account. Its old keys have stopped working; make a new one.`,
      };
    }, "We couldn't do that. Reload and try again.");

  const revokeKey = (key: IntegrationKey) =>
    run(async () => {
      if (!params) return null;
      expectStatus(
        await integrationsApi.revokeKey({ params: { ...params, keyId: key.id }, body: {} }),
        200,
        "We couldn't revoke the key. Try again.",
      );
      return { tone: 'good', text: `The key “${key.label}” no longer works.` };
    }, "We couldn't revoke the key. Try again.");

  const issue = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (!params) return null;
      const made = expectStatus(
        await integrationsApi.issueKey({
          params,
          body: {
            label: label.trim(),
            scopes: keyScopes,
            expiresInDays: Number(days),
            requestId: crypto.randomUUID(),
          },
        }),
        201,
        "We couldn't make the key. Try again.",
      );
      setSecret(made.token);
      setCopied(false);
      setIssuing(false);
      return null;
    }, "We couldn't make the key. Try again.");
  };

  const showLog = async () => {
    if (!params) return;
    setProblem(null);
    try {
      const page = expectStatus(
        await integrationsApi.access({ params, query: { limit: 25 } }),
        200,
        "We couldn't load what it has asked for.",
      );
      setLog(page.data);
    } catch (error) {
      setProblem(problemText(error, "We couldn't load what it has asked for."));
    }
  };

  const columns: Column<Integration>[] = [
    {
      key: 'name',
      heading: 'Integration',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.name}</span>
          <span className={flow.small}>
            {row.scopes.length} {row.scopes.length === 1 ? 'permission' : 'permissions'} ·{' '}
            {activeKeys(row, now)} working {activeKeys(row, now) === 1 ? 'key' : 'keys'}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Stands',
      cell: (row) => <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>,
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
  ];

  const daysOk = /^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 90;
  const live = chosen ? chosen.status !== 'REVOKED' : false;
  const canIssue = chosen?.status === 'ACTIVE' && activeKeys(chosen, now) < ACTIVE_KEY_LIMIT;

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}

      {adding ? (
        <SectionCard title="Connect a bot">
          <form className={flow.stack} onSubmit={create}>
            <TextField
              label="Name"
              hint="What it is, so others recognise it. For example: Programme bot."
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              label="What it is for (optional)"
              maxLength={500}
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
            />
            <Permissions
              legend="What it may do"
              offered={INTEGRATION_SCOPES}
              chosen={scopes}
              onChange={setScopes}
            />
            {problem ? <Message tone="danger">{problem}</Message> : null}
            <div className={flow.row}>
              <Button kind="main" type="submit" busy={busy} disabled={scopes.length === 0}>
                Add the integration
              </Button>
              <Button kind="quiet" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </SectionCard>
      ) : (
        <div>
          <Button
            kind="main"
            onClick={() => {
              setNote(null);
              setProblem(null);
              select(null);
              setAdding(true);
            }}
          >
            Connect a bot
          </Button>
        </div>
      )}

      <div className={styles.split}>
        <div className={work.list}>
          <DataList
            caption="Integrations"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => select(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration="allDone"
                title="No bot is connected"
                text="A bot or the phone app reads and updates the conference with an access key you make here."
              />
            }
          />
        </div>

        {chosen ? (
          <SidePanel
            key={chosen.id}
            kicker={chosen.purpose ?? undefined}
            title={chosen.name}
            onClose={() => select(null)}
          >
            <div className={flow.stack}>
              <div>
                <Badge tone={STATUS[chosen.status].tone}>{STATUS[chosen.status].label}</Badge>
              </div>
              <p className={flow.small}>
                Runs under the account of {chosen.authorizerName ?? 'someone who has left'}. It
                works only while that person is an organiser here and signs in with a code.
              </p>

              {secret ? (
                <Message tone="attention">
                  <span className={flow.strong}>Copy the key now. It is shown only this once.</span>
                  <span className={styles.prose}>{secret}</span>
                  <span className={flow.row}>
                    <Button
                      kind="second"
                      onClick={() => {
                        void navigator.clipboard?.writeText(secret);
                        setCopied(true);
                      }}
                    >
                      {copied ? 'Copied' : 'Copy the key'}
                    </Button>
                    <Button kind="quiet" onClick={() => setSecret(null)}>
                      I have saved it
                    </Button>
                  </span>
                </Message>
              ) : null}

              {editing ? (
                <>
                  <Permissions
                    legend="What it may do"
                    offered={INTEGRATION_SCOPES}
                    chosen={editing}
                    onChange={setEditing}
                  />
                  <p className={flow.small}>
                    Taking a permission away also takes it from the keys that exist. Adding one does
                    not add it to them; make a new key for that.
                  </p>
                  <div className={flow.row}>
                    <Button
                      kind="main"
                      busy={busy}
                      disabled={editing.length === 0}
                      onClick={() => void change({ scopes: editing }, 'The permissions are saved.')}
                    >
                      Save permissions
                    </Button>
                    <Button kind="quiet" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <SheetHeading>What it may do</SheetHeading>
                  <ul className={flow.list}>
                    {chosen.scopes.map((scope) => (
                      <li key={scope}>{SCOPE_WORDS[scope]}</li>
                    ))}
                  </ul>
                </>
              )}
              {problem && !asking ? <Message tone="danger">{problem}</Message> : null}

              {live && !editing ? (
                <div className={flow.row}>
                  <Button kind="second" onClick={() => setEditing(chosen.scopes)}>
                    Change permissions
                  </Button>
                  <Button
                    kind="second"
                    busy={busy}
                    onClick={() =>
                      void change(
                        { status: chosen.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' },
                        chosen.status === 'ACTIVE'
                          ? 'It is paused. Its keys do not work until you resume it.'
                          : 'It works again.',
                      )
                    }
                  >
                    {chosen.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                  </Button>
                  <Button kind="quiet" onClick={() => setAsking({ kind: 'takeOver' })}>
                    Run it under my account
                  </Button>
                  <Button kind="quiet" onClick={() => setAsking({ kind: 'remove' })}>
                    Remove
                  </Button>
                </div>
              ) : null}

              <SheetHeading>Keys</SheetHeading>
              {chosen.keys.length === 0 ? (
                <p className={flow.small}>No key has been made yet.</p>
              ) : (
                <ul className={styles.lines}>
                  {chosen.keys.map((key) => {
                    const state = keyState(key, now);
                    return (
                      <li key={key.id} className={styles.line}>
                        <div className={flow.spread}>
                          <span>
                            {key.label}
                            <span className={styles.load}>
                              {state === 'active' ? 'Works until' : 'Ran until'}{' '}
                              {formatDay(key.revokedAt ?? key.expiresAt, timeZone)} ·{' '}
                              {key.lastUsedAt
                                ? `last used ${formatDay(key.lastUsedAt, timeZone)}`
                                : 'never used'}
                            </span>
                          </span>
                          <span className={flow.row}>
                            <Badge tone={state === 'active' ? 'good' : 'neutral'}>
                              {KEY_STATE[state]}
                            </Badge>
                            {state === 'active' && live ? (
                              <Button
                                kind="quiet"
                                aria-label={`Revoke the key ${key.label}`}
                                onClick={() => setAsking({ kind: 'revokeKey', key })}
                              >
                                Revoke
                              </Button>
                            ) : null}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {issuing ? (
                <form className={flow.stack} onSubmit={issue}>
                  <TextField
                    label="Name of the key"
                    required
                    maxLength={100}
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                  />
                  <TextField
                    label="Days it works"
                    hint="From 1 to 90. After that, make a new key."
                    inputMode="numeric"
                    value={days}
                    error={daysOk ? undefined : 'Enter a whole number from 1 to 90.'}
                    onChange={(event) => setDays(event.target.value)}
                  />
                  <Permissions
                    legend="What this key may do"
                    offered={chosen.scopes}
                    chosen={keyScopes}
                    onChange={setKeyScopes}
                  />
                  <div className={flow.row}>
                    <Button
                      kind="main"
                      type="submit"
                      busy={busy}
                      disabled={!daysOk || keyScopes.length === 0 || !label.trim()}
                    >
                      Make the key
                    </Button>
                    <Button kind="quiet" onClick={() => setIssuing(false)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : live ? (
                <>
                  <div>
                    <Button
                      kind="second"
                      disabled={!canIssue}
                      onClick={() => {
                        setProblem(null);
                        setSecret(null);
                        setKeyScopes(chosen.scopes.includes('papers:read') ? ['papers:read'] : []);
                        setIssuing(true);
                      }}
                    >
                      Make a key
                    </Button>
                  </div>
                  {canIssue ? null : (
                    <p className={flow.small}>
                      {chosen.status !== 'ACTIVE'
                        ? 'Resume the integration to make a key.'
                        : `An integration holds at most ${ACTIVE_KEY_LIMIT} working keys. Revoke one to make another.`}
                    </p>
                  )}
                </>
              ) : null}

              <SheetHeading>What it has asked for</SheetHeading>
              {log === null ? (
                <div>
                  <Button kind="quiet" onClick={() => void showLog()}>
                    Show the last 30 days
                  </Button>
                </div>
              ) : log.length === 0 ? (
                <p className={flow.small}>It has not asked for anything in the last 30 days.</p>
              ) : (
                <ul className={styles.lines}>
                  {log.map((entry) => (
                    <li key={entry.id} className={styles.line}>
                      <span className={flow.small}>
                        {formatDay(entry.observedAt, timeZone)} · {entry.route} · answer{' '}
                        {entry.status}
                        {entry.resultCount === null ? '' : ` · ${entry.resultCount} rows`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SidePanel>
        ) : null}
      </div>

      {asking && chosen ? (
        <Modal
          open
          warning
          kicker={
            asking.kind === 'revokeKey'
              ? 'The bot using it loses access at once'
              : 'All its keys stop working'
          }
          title={
            asking.kind === 'remove'
              ? `Remove “${chosen.name}”?`
              : asking.kind === 'takeOver'
                ? `Run “${chosen.name}” under your account?`
                : `Revoke the key “${asking.key.label}”?`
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
                onClick={() =>
                  void (asking.kind === 'remove'
                    ? remove()
                    : asking.kind === 'takeOver'
                      ? takeOver()
                      : revokeKey(asking.key))
                }
              >
                {asking.kind === 'remove'
                  ? 'Remove the integration'
                  : asking.kind === 'takeOver'
                    ? 'Run it under my account'
                    : 'Revoke the key'}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            {asking.kind === 'remove'
              ? 'This cannot be undone. To connect the bot again you add a new integration.'
              : asking.kind === 'takeOver'
                ? 'Do this when the person who set it up has left. Every key it has stops working, and you make a new one.'
                : 'Make a new key first if the bot should keep working.'}
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}
