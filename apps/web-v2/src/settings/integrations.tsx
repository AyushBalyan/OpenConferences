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
import s from './access.module.css';
import { Glyph } from '@/components/glyph';
import { RowAction, ListSearch, SummaryCards } from '@/running/work-list';
import styles from '@/running/running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Asking =
  | { kind: 'dismiss' }
  | { kind: 'remove' }
  | { kind: 'takeOver' }
  | { kind: 'revokeKey'; key: IntegrationKey }
  | null;

const STATUS: Record<Integration['status'], { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: 'Active', tone: 'good' },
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
  const groups = [
    { title: 'Papers and authors', prefixes: ['papers', 'authors'] },
    { title: 'Reviewers and assignments', prefixes: ['reviewers', 'assignments'] },
    { title: 'Invitations', prefixes: ['invitations'] },
    { title: 'Reporting and registration', prefixes: ['analytics', 'finance', 'registrations'] },
  ];
  return (
    <fieldset className={s.permissions}>
      <legend>{legend}</legend>
      <div className={s.info}>
        <strong role="status">
          {chosen.length} of {offered.length} permissions selected
        </strong>
        <p>
          Required permissions are selected together. Clearing one also clears permissions that
          depend on it.
        </p>
      </div>
      {groups.map((group) => {
        const items = offered.filter((scope) =>
          group.prefixes.some((prefix) => scope.startsWith(prefix + ':')),
        );
        return items.length ? (
          <section key={group.title}>
            <h4>{group.title}</h4>
            {items.map((scope) => (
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
          </section>
        ) : null;
      })}
    </fieldset>
  );
}

function OneTimeKey({ value, onDone }: { value: string; onDone: () => void }) {
  const [visible, setVisible] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopy('copied');
    } catch {
      setCopy('blocked');
    }
  };
  return (
    <div className={s.secret}>
      <strong>Copy the key now. It is shown only this once.</strong>
      <p>Store it securely before closing. You’ll need a new key if you lose it.</p>
      <input
        autoFocus
        readOnly
        autoComplete="off"
        spellCheck={false}
        type={visible ? 'text' : 'password'}
        value={value}
        aria-label="One-time key"
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className={flow.row}>
        <Button kind="main" onClick={() => void copyKey()}>
          {copy === 'copied' ? 'Copied' : 'Copy the key'}
        </Button>
        <Button kind="second" aria-pressed={visible} onClick={() => setVisible(!visible)}>
          {visible ? 'Hide key' : 'Show key'}
        </Button>
      </div>
      {copy === 'blocked' ? (
        <p role="alert">
          Clipboard unavailable. Choose Show key, then select and copy the key manually.
        </p>
      ) : null}
      <Button kind="second" onClick={onDone}>
        I have saved it
      </Button>
    </div>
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
  const [filter, setFilter] = useState<Integration['status'] | 'all'>('all');
  const [search, setSearch] = useState('');
  const [loadingLog, setLoadingLog] = useState(false);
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
  const groups = [
    { key: 'all', label: 'All integrations', detail: 'Across this conference', icon: 'Overview' },
    { key: 'ACTIVE', label: 'Active', detail: 'Enabled connections', icon: 'Decisions' },
    { key: 'SUSPENDED', label: 'Paused', detail: 'Access on hold', icon: 'Clock' },
    { key: 'REVOKED', label: 'Removed', detail: 'Access withdrawn', icon: 'Close' },
  ] as const;
  const cards = groups.map((group) => ({
    ...group,
    count: rows.filter((row) => group.key === 'all' || row.status === group.key).length,
    active: filter === group.key,
    select: () => setFilter(group.key),
  }));
  const visible = rows.filter(
    (row) =>
      (filter === 'all' || filter === row.status) &&
      [row.name, row.purpose, row.authorizerName].some((text) =>
        text?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const reset = () => {
    setFilter('all');
    setSearch('');
  };

  const chosen = rows.find((row) => row.id === openId) ?? null;
  const now = new Date();
  const params = chosen ? { conferenceId, integrationId: chosen.id } : null;

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setNote(null);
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
    setNote(null);
    setAsking(null);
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
      reset();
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
    if (!canIssue || !label.trim() || !daysOk || !keyScopes.length) return;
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

      setIssuing(false);
      return null;
    }, "We couldn't make the key. Try again.");
  };

  const showLog = async () => {
    if (!params || loadingLog) return;
    setLoadingLog(true);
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
    } finally {
      setLoadingLog(false);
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
            {row.purpose || `Authorised by ${row.authorizerName ?? 'a former member'}`}
          </span>
        </span>
      ),
    },
    {
      key: 'access',
      heading: 'Access',
      cell: (row) => (
        <span className={styles.cell}>
          <strong>
            {row.scopes.length} {row.scopes.length === 1 ? 'permission' : 'permissions'}
          </strong>
          <span className={flow.small}>
            {activeKeys(row, now)} valid {activeKeys(row, now) === 1 ? 'key' : 'keys'}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (row) => <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>,
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
  ];

  const daysOk = /^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 90;
  const live = chosen ? chosen.status !== 'REVOKED' : false;
  const canIssue = chosen?.status === 'ACTIVE' && activeKeys(chosen, now) < ACTIVE_KEY_LIMIT;

  if (loaded.state === 'failed' && !secret)
    return (
      <Message tone="danger">
        {loaded.problem} <Button onClick={loaded.reload}>Retry</Button>
      </Message>
    );
  const editingChanged =
    editing &&
    chosen &&
    (editing.length !== chosen.scopes.length ||
      editing.some((scope) => !chosen.scopes.includes(scope)));
  const closeSheet = () => {
    if (busy || loadingLog) return;
    if (secret) setAsking({ kind: 'dismiss' });
    else select(null);
  };
  const actions = live && !editing && !issuing && !secret;
  return (
    <div className={s.workspace}>
      <SummaryCards cards={cards} loading={loaded.state === 'loading'} />
      <div className={work.filters + ' ' + s.tools}>
        <ListSearch
          label="Search integrations"
          placeholder="Search bots, owners or purpose"
          value={search}
          onChange={setSearch}
        />
        <Button
          kind="main"
          onClick={() => {
            select(null);
            setAdding(true);
          }}
        >
          <Glyph name="Create a conference" />
          Connect a bot
        </Button>
      </div>
      {adding ? (
        <SidePanel
          title="Connect a bot"
          kicker="New integration"
          onClose={() => {
            if (!busy) setAdding(false);
          }}
          footer={
            <>
              <span>
                {scopes.length} {scopes.length === 1 ? 'permission' : 'permissions'} selected
              </span>
              <Button
                kind="main"
                type="submit"
                form="add-integration"
                busy={busy}
                disabled={!name.trim() || !scopes.length}
              >
                Add the integration
              </Button>
              <Button kind="quiet" disabled={busy} onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </>
          }
        >
          <form id="add-integration" className={s.sheet} onSubmit={create}>
            <TextField
              label="Name"
              placeholder="Programme bot"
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
          </form>
        </SidePanel>
      ) : null}
      <div className={work.list + ' ' + s.table}>
        <DataList
          caption="Integrations"
          columns={columns}
          rows={visible}
          rowKey={(row) => row.id}
          selectedKey={openId}
          onSelect={(row) => select(row.id)}
          loading={loaded.state === 'loading'}
          empty={
            rows.length ? (
              <div className={s.empty}>
                <strong>No matching integrations</strong>
                <Button onClick={reset}>Clear filters</Button>
              </div>
            ) : (
              <EmptyState
                illustration="allDone"
                title="No bot is connected"
                text="Connect a bot or app, choose its permissions and create an access key."
              />
            )
          }
        />
      </div>
      {chosen || secret ? (
        <SidePanel
          key={openId}
          kicker={
            secret
              ? 'One-time access key'
              : editing
                ? 'Edit permissions'
                : issuing
                  ? 'New access key'
                  : 'Integration details'
          }
          title={chosen?.name ?? 'Access key'}
          onClose={closeSheet}
          footer={
            editing ? (
              <>
                <Button
                  kind="main"
                  busy={busy}
                  disabled={!editing.length || !editingChanged}
                  onClick={() => void change({ scopes: editing }, 'The permissions are saved.')}
                >
                  Save permissions
                </Button>
                <Button
                  kind="quiet"
                  disabled={busy}
                  onClick={() => {
                    setEditing(null);
                    setProblem(null);
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : issuing ? (
              <>
                <Button
                  kind="main"
                  form="issue-key"
                  type="submit"
                  busy={busy}
                  disabled={!daysOk || !keyScopes.length || !label.trim() || !canIssue}
                >
                  Make the key
                </Button>
                <Button
                  kind="quiet"
                  disabled={busy}
                  onClick={() => {
                    setIssuing(false);
                    setProblem(null);
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : undefined
          }
        >
          {secret ? (
            <OneTimeKey
              value={secret}
              onDone={() => {
                setSecret(null);
                if (!chosen) select(null);
              }}
            />
          ) : chosen ? (
            <div className={s.sheet} key={editing ? 'edit' : issuing ? 'issue' : 'detail'}>
              {note && !editing && !issuing ? (
                <Message tone={note.tone}>{note.text}</Message>
              ) : null}
              {problem && !asking ? <Message tone="danger">{problem}</Message> : null}
              {editing ? (
                <>
                  <div className={s.warning}>
                    Removing access affects existing keys immediately. A key can only use
                    permissions granted both to it and to this integration.
                  </div>
                  <Permissions
                    legend="What it may do"
                    offered={INTEGRATION_SCOPES}
                    chosen={editing}
                    onChange={setEditing}
                  />
                </>
              ) : issuing ? (
                <form className={s.sheet} id="issue-key" onSubmit={issue}>
                  <TextField
                    label="Name of the key"
                    required
                    maxLength={100}
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                  />
                  <TextField
                    label="Days it works"
                    hint="Choose 1 to 90 days. You can revoke it earlier."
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
                </form>
              ) : (
                <>
                  <div className={s.info} data-muted={chosen.status !== 'ACTIVE'}>
                    <div className={s.meta}>
                      <strong>{chosen.authorizerName ?? 'Former organiser'}</strong>
                      <Badge tone={STATUS[chosen.status].tone}>{STATUS[chosen.status].label}</Badge>
                    </div>
                    {chosen.purpose ? <p>{chosen.purpose}</p> : null}
                    <p>
                      {!live
                        ? 'This connection has been removed. Its keys no longer work.'
                        : chosen.status === 'SUSPENDED'
                          ? 'Keys cannot be used while this integration is paused.'
                          : 'Access depends on this account retaining its organiser role and signing in with a code.'}
                    </p>
                  </div>
                  <div className={s.meta}>
                    <SheetHeading>Access keys</SheetHeading>
                    {actions ? (
                      <Button
                        kind="main"
                        disabled={!canIssue || busy}
                        onClick={() => {
                          setProblem(null);
                          setLabel('Bot key');
                          setDays('30');
                          setKeyScopes(
                            chosen.scopes.includes('papers:read') ? ['papers:read'] : [],
                          );
                          setIssuing(true);
                        }}
                      >
                        Make a key
                      </Button>
                    ) : null}
                  </div>
                  {live && !canIssue ? (
                    <p>
                      {chosen.status !== 'ACTIVE'
                        ? 'Resume the integration to make a key.'
                        : `All ${ACTIVE_KEY_LIMIT} key slots are in use. Revoke one before making another.`}
                    </p>
                  ) : null}
                  {!chosen.keys.length ? (
                    <p>No key has been made yet.</p>
                  ) : (
                    <ul className={s.keys}>
                      {chosen.keys.map((key) => {
                        const state = keyState(key, now);
                        const usable = state === 'active' && chosen.status === 'ACTIVE';
                        return (
                          <li key={key.id}>
                            <div className={s.meta}>
                              <strong>{key.label}</strong>
                              <Badge tone={usable ? 'good' : 'neutral'}>
                                {state === 'active' && !usable ? 'Inactive' : KEY_STATE[state]}
                              </Badge>
                            </div>
                            <p>
                              {state === 'active'
                                ? 'Expires'
                                : state === 'revoked'
                                  ? 'Revoked'
                                  : 'Expired'}{' '}
                              {formatDay(key.revokedAt ?? key.expiresAt, timeZone)} ·{' '}
                              {key.lastUsedAt
                                ? `Last used ${formatDay(key.lastUsedAt, timeZone)}`
                                : 'Never used'}
                            </p>
                            <div className={s.meta}>
                              <span>
                                {key.scopes.filter((scope) => chosen.scopes.includes(scope)).length}{' '}
                                matching permissions
                              </span>
                              {state === 'active' && live ? (
                                <Button
                                  kind="quiet"
                                  aria-label={`Revoke the key ${key.label}`}
                                  onClick={() => setAsking({ kind: 'revokeKey', key })}
                                >
                                  Revoke
                                </Button>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className={s.meta}>
                    <SheetHeading>Permissions</SheetHeading>
                    {actions ? (
                      <Button
                        kind="second"
                        disabled={busy}
                        onClick={() => {
                          setProblem(null);
                          setEditing(chosen.scopes);
                        }}
                      >
                        Change permissions
                      </Button>
                    ) : null}
                  </div>
                  <ul className={s.grants}>
                    {chosen.scopes.map((scope) => (
                      <li key={scope}>
                        <Glyph name="Decisions" size={16} />
                        {SCOPE_WORDS[scope]}
                      </li>
                    ))}
                  </ul>
                  <SheetHeading>Recent requests</SheetHeading>
                  {log === null ? (
                    <div>
                      <Button busy={loadingLog} onClick={() => void showLog()}>
                        Show the last 30 days
                      </Button>
                    </div>
                  ) : !log.length ? (
                    <p>No requests in the last 30 days.</p>
                  ) : (
                    <ul className={s.keys}>
                      {log.map((entry) => (
                        <li key={entry.id}>
                          <div className={s.meta}>
                            <strong>{entry.route}</strong>
                            <Badge>{entry.status}</Badge>
                          </div>
                          <p>
                            {formatDay(entry.observedAt, timeZone)}
                            {entry.resultCount === null ? '' : ` · ${entry.resultCount} rows`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {actions ? (
                    <div className={s.manage}>
                      <SheetHeading>Manage access</SheetHeading>
                      <div className={flow.row}>
                        <Button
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
                        <Button
                          disabled={busy}
                          kind="quiet"
                          onClick={() => setAsking({ kind: 'takeOver' })}
                        >
                          Run it under my account
                        </Button>
                        <Button
                          disabled={busy}
                          kind="quiet"
                          onClick={() => setAsking({ kind: 'remove' })}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </SidePanel>
      ) : null}
      {asking?.kind === 'dismiss' ? (
        <Modal
          open
          warning
          kicker="One-time key"
          title="Close without saving the key?"
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button onClick={() => setAsking(null)}>Keep it open</Button>
              <Button kind="danger" onClick={() => select(null)}>
                Close and hide key
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            This key will stay active, but you won’t be able to see it again.
          </p>
        </Modal>
      ) : asking && chosen ? (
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
          onClose={() => {
            if (!busy) setAsking(null);
          }}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                kind="danger"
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
    </div>
  );
}
