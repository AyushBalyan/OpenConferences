'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import type {
  importOutreachRecipientsResponseSchema,
  outreachCampaignSchema,
  outreachPreviewSchema,
  outreachRecipientSchema,
  outreachSenderSchema,
  outreachTemplateSchema,
} from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  FileDrop,
  Message,
  Modal,
  SelectField,
  SidePanel,
  TextField,
  type BadgeTone,
  type Column,
  SheetHeading,
  Loading,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { OUTREACH_FILE_MAX_BYTES, readOutreachList } from '@/lib/outreach-csv';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';
import work from './work-list.module.css';
import c from './communications.module.css';
import { outreachRecipientInputSchema } from '@openconferences/schemas';
import { Glyph } from '@/components/glyph';
import s from './mail.module.css';
import { RowAction, SummaryCards, ListSearch } from './work-list';

type Campaign = z.infer<typeof outreachCampaignSchema>;
type Recipient = z.infer<typeof outreachRecipientSchema>;
type OutreachTemplate = z.infer<typeof outreachTemplateSchema>;
type Imported = z.infer<typeof importOutreachRecipientsResponseSchema>;
type Preview = z.infer<typeof outreachPreviewSchema>;
type Sender = z.infer<typeof outreachSenderSchema>;
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

const TYPES = [
  { key: 'TPC_INVITATION', label: 'Invitation to join the programme committee' },
  { key: 'PAPER_SUBMISSION_INVITATION', label: 'Invitation to submit a paper' },
  { key: 'GENERAL_OUTREACH', label: 'General news about the conference' },
] as const;
const STATUS: Record<Campaign['status'], { label: string; tone: BadgeTone }> = {
  DRAFT: { label: 'Being prepared', tone: 'neutral' },
  READY: { label: 'Ready to send', tone: 'action' },
  SENDING: { label: 'Sending', tone: 'action' },
  SENT: { label: 'Sent', tone: 'good' },
  PARTIAL: { label: 'Sent in part', tone: 'attention' },
  FAILED: { label: 'Failed', tone: 'late' },
};
const TEMPLATE_FOR: Record<Campaign['type'], string> = {
  TPC_INVITATION: 'tpc_invitation',
  PAPER_SUBMISSION_INVITATION: 'paper_submission_invitation',
  GENERAL_OUTREACH: 'general_conference_outreach',
};

/** An email body as plain text, for reading before it is sent. */
function asText(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  for (const node of parsed.querySelectorAll('br')) node.replaceWith('\n');
  for (const node of parsed.querySelectorAll('p, tr, h1, h2, li')) node.append('\n');
  return (parsed.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** One campaign: its people, its wording, a preview, and sending. Each step can be come back to. */
function CampaignPanel({
  conferenceId,
  campaign: record,
  timeZone,
  onChanged,
  onClose,
}: {
  conferenceId: string;
  campaign: Campaign;
  timeZone: string | null;
  onChanged: (note: Note) => void;
  onClose: () => void;
}) {
  const [updated, setUpdated] = useState<Campaign | null>(null);
  const campaign = updated && updated.version > record.version ? updated : record;
  const [uploadKey, setUploadKey] = useState(0);
  const [replacement, setReplacement] = useState<File | null>(null);
  const [exceptions, setExceptions] = useState(false);
  const params = { conferenceId, campaignId: campaign.id };
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [imported, setImported] = useState<Imported | null>(null);
  const [confirmedVersion, setConfirmedVersion] = useState<number | null>(null);
  const confirming = confirmedVersion === campaign.version;
  const [sure, setSure] = useState(false);
  const editable = campaign.status === 'DRAFT' || campaign.status === 'READY';
  const sendable =
    (editable || campaign.status === 'FAILED') &&
    campaign.recipientCount > 0 &&
    campaign.templateId !== null;

  const loaded = useLoad(async () => {
    const people: Recipient[] = [];
    let cursor: string | undefined;
    do {
      const page = expectStatus(
        await api.outreach.listRecipients({
          params,
          query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
        }),
        200,
        "We couldn't load the people.",
      );
      people.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    const templates = expectStatus(
      await api.outreach.listTemplates({ params: { conferenceId } }),
      200,
      "We couldn't load the wordings.",
    ).data as OutreachTemplate[];
    let preview: Preview | null = null;
    let sender: Sender | null = null;
    if (campaign.templateId && campaign.recipientCount > 0) {
      const [shown, from] = await Promise.all([
        api.outreach.previewCampaign({ params, query: {} }).catch(() => null),
        api.outreach.getSender({ params: { conferenceId } }).catch(() => null),
      ]);
      preview = shown?.status === 200 ? shown.body : null;
      sender = from?.status === 200 ? from.body : null;
    }
    return {
      people,
      templates,
      preview,
      sender,
      version: campaign.version,
      status: campaign.status,
    };
  }, [conferenceId, campaign.id, campaign.version, campaign.status]);

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      onChanged(await work());
    } catch (error) {
      setProblem(problemText(error, fallback));
    }
    setBusy(false);
  };

  const upload = (file: File, confirmed = false) => {
    if (busy) return;
    setUploadKey((n) => n + 1);
    setProblem(null);
    if (!/\.csv$/i.test(file.name)) {
      setProblem(
        'Choose a CSV file. From a spreadsheet, use "Save as" or "Download as" CSV first.',
      );
      return;
    }
    if (file.size > OUTREACH_FILE_MAX_BYTES) {
      setProblem('That file is larger than 2 MB. Split the list into smaller files.');
      return;
    }
    if (campaign.recipientCount && !confirmed) {
      setReplacement(file);
      return;
    }
    setReplacement(null);
    void run(async () => {
      const read = readOutreachList(await file.text());
      if ('problem' in read) {
        setProblem(read.problem);
        return null;
      }
      if (
        campaign.recipientCount &&
        !read.rows.some((row) => outreachRecipientInputSchema.safeParse(row).success)
      ) {
        setProblem(
          'No valid recipients found. Your existing list is unchanged. Check all four columns and try again.',
        );
        return null;
      }
      const answer = expectStatus(
        await api.outreach.importRecipients({ params, body: { rows: read.rows } }),
        200,
        "We couldn't read the list. Check the file and try again.",
      );
      setImported(answer);
      setUpdated(answer.campaign);
      return {
        tone: answer.importedCount > 0 ? 'good' : 'attention',
        text: `${answer.importedCount} ${answer.importedCount === 1 ? 'person is' : 'people are'} on the list.${
          answer.invalidRows.length > 0
            ? ` ${answer.invalidRows.length} ${answer.invalidRows.length === 1 ? 'row was' : 'rows were'} left out.`
            : ''
        }`,
      };
    }, "We couldn't read the list. Check the file and try again.");
  };

  const choose = (templateId: string) =>
    run(async () => {
      const selected = expectStatus(
        await api.outreach.selectTemplate({ params, body: { templateId } }),
        200,
        "We couldn't set the wording. Try again.",
      );
      setUpdated(selected);
      return null;
    }, "We couldn't set the wording. Try again.");

  const send = () =>
    run(async () => {
      const answer = expectStatus(
        await api.outreach.sendCampaign({
          params,
          body: { confirm: true, version: campaign.version },
        }),
        200,
        "We couldn't start sending. Reload and try again.",
      );
      setUpdated(answer.campaign);
      setConfirmedVersion(null);
      return {
        tone: 'good',
        text: logOnly
          ? `“${campaign.name}” is queued for logging. No emails will be delivered.`
          : `“${campaign.name}” is being sent to ${answer.campaign.recipientCount} ${answer.campaign.recipientCount === 1 ? 'person' : 'people'}. Its progress is shown in the list.`,
      };
    }, "We couldn't start sending. Reload and try again.");

  const current =
    loaded.data?.version === campaign.version && loaded.data.status === campaign.status
      ? loaded.data
      : null;
  const people = current?.people ?? [];
  const templates = loaded.data?.templates ?? [];
  const preview = current?.preview;
  const sender = current?.sender;
  const suggested = templates.find((item) => item.key === TEMPLATE_FOR[campaign.type]);
  const logOnly = sender?.provider === 'log' || sender?.configured === false;
  const canConfirm = sendable && !!preview && !!sender && people.length === campaign.recipientCount;
  const attention = people.filter((p) =>
    ['SKIPPED', 'FAILED', 'BOUNCED', 'COMPLAINED', 'SUPPRESSED'].includes(p.status),
  );
  const count = campaign.recipientCount;
  const recipients = `${count} ${count === 1 ? 'person' : 'people'}`;
  const failed = campaign.status === 'FAILED';
  const remaining = Math.max(
    0,
    count - campaign.sentCount - campaign.failedCount - campaign.skippedCount,
  );
  return (
    <SidePanel
      kicker={TYPES.find((type) => type.key === campaign.type)?.label}
      title={campaign.name}
      onClose={onClose}
      footer={
        sendable ? (
          <>
            <span>
              {recipients} · {canConfirm ? 'Review before sending' : 'Waiting for preview'}
            </span>
            <Button
              kind="main"
              disabled={busy || !canConfirm}
              onClick={() => {
                setProblem(null);
                setSure(false);
                setConfirmedVersion(campaign.version);
              }}
            >
              {failed ? 'Try sending again' : 'Send the campaign'}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className={s.sheet}>
        <div className={s.delivery} data-alert={failed || campaign.status === 'PARTIAL'}>
          <div className={s.toolbar}>
            <strong>
              {count} {count === 1 ? 'recipient' : 'recipients'}
            </strong>
            <Badge tone={STATUS[campaign.status].tone}>{STATUS[campaign.status].label}</Badge>
          </div>
          {editable ? (
            <p>
              {!count
                ? 'Nobody is on the list yet.'
                : !campaign.templateId
                  ? 'Choose the wording to preview this campaign.'
                  : 'Check the list and preview before sending.'}
            </p>
          ) : (
            <>
              <div className={s.totals}>
                {[
                  [campaign.sentCount, 'Sent'],
                  [campaign.failedCount, 'Failed'],
                  [campaign.skippedCount, 'Skipped'],
                  [remaining, 'Pending'],
                ].map(([n, label]) => (
                  <div key={label}>
                    <b>{n}</b>
                    {label}
                  </div>
                ))}
              </div>
              {campaign.sentAt ? <p>Sent {formatDay(campaign.sentAt, timeZone)}</p> : null}
              {campaign.status === 'PARTIAL' ? (
                <p>
                  Some recipients missed this email. Check the list below before following up.
                  Sending again to everyone could create duplicates.
                </p>
              ) : failed ? (
                <p>Check the failed addresses and sender details before trying again.</p>
              ) : null}
            </>
          )}
        </div>
        {problem && !confirming ? <Message tone="danger">{problem}</Message> : null}
        {loaded.state === 'failed' ? (
          <Message tone="danger">
            {loaded.problem} <Button onClick={loaded.reload}>Retry</Button>
          </Message>
        ) : !current ? (
          <Loading label="Refreshing campaign" shape="lines" />
        ) : null}
        <div className={s.step}>
          <SheetHeading>{editable ? '1. Recipients' : 'Recipient details'}</SheetHeading>
          {editable ? (
            <>
              <fieldset className={s.drop} disabled={busy}>
                <FileDrop
                  key={uploadKey}
                  label={count ? 'Replace the list with another CSV file' : 'Choose a CSV file'}
                  hint="Include name, email, topic and paper. Up to 500 people and 2 MB."
                  accept=".csv,text/csv"
                  onFile={upload}
                />
              </fieldset>
              <a
                className={s.download}
                href="data:text/csv;charset=utf-8,name%2Cemail%2Ctopic%2Cpaper%0D%0A"
                download="outreach-recipients.csv"
              >
                Download CSV template
              </a>
              {imported?.invalidRows.length ? (
                <div className={s.invalid} role="status">
                  <strong>
                    {imported.invalidRows.length}{' '}
                    {imported.invalidRows.length === 1 ? 'row excluded' : 'rows excluded'}
                    {imported.duplicateCount
                      ? ` · ${imported.duplicateCount} duplicate addresses`
                      : ''}
                  </strong>
                  <p>Correct these rows and upload the full list again.</p>
                  <ul>
                    {imported.invalidRows.map((row) => (
                      <li key={row.rowNumber}>
                        <b>Row {row.rowNumber}</b> {row.email || row.name} · {row.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}
          {people.length ? (
            <details className={s.people} open={!editable && attention.length > 0}>
              <summary>Show the list · {people.length}</summary>
              {attention.length ? (
                <Choice
                  label={`Only show issues (${attention.length})`}
                  checked={exceptions}
                  onChange={(event) => setExceptions(event.target.checked)}
                />
              ) : null}
              <ul>
                {(exceptions && attention.length ? attention : people).map((person) => (
                  <li key={person.id}>
                    <div className={s.toolbar}>
                      <strong>{person.name}</strong>
                      <Badge>
                        {person.status.charAt(0)}
                        {person.status.slice(1).toLowerCase()}
                      </Badge>
                    </div>
                    <p>
                      {person.email} · {person.topic}
                    </p>
                    <p>{person.paper}</p>
                    {person.error ? <p className={s.reason}>{person.error}</p> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
        <div className={s.step}>
          <SheetHeading>{editable ? '2. The wording' : 'Campaign wording'}</SheetHeading>
          {editable ? (
            <fieldset className={s.options}>
              <legend>Each email uses the recipient’s name, topic and paper.</legend>
              {templates.map((template) => (
                <Choice
                  key={template.id}
                  type="radio"
                  name={`wording-${campaign.id}`}
                  label={`${template.name}${template.id === suggested?.id ? ' (fits this kind of campaign)' : ''}`}
                  checked={campaign.templateId === template.id}
                  disabled={busy}
                  onChange={() => void choose(template.id)}
                />
              ))}
            </fieldset>
          ) : (
            <p>{campaign.templateName ?? 'No wording selected'}</p>
          )}
        </div>
        {preview ? (
          <div className={s.step}>
            <SheetHeading>{editable ? '3. How it reads' : 'Sample email'}</SheetHeading>
            <div className={s.sample}>
              <p>As {preview.recipientName ?? 'the first person'} will get it</p>
              <h3>{preview.subject}</h3>
              <p>
                From {preview.fromName} ({preview.fromEmail})
              </p>
              <p>Replies go to {preview.replyToEmail}</p>
              <div className={s.body}>{asText(preview.bodyHtml)}</div>
            </div>
          </div>
        ) : null}
        {sendable && current && !canConfirm ? (
          <Message tone="attention">
            We couldn’t verify the recipient list, sender or preview.{' '}
            <Button onClick={loaded.reload}>Retry preview</Button>
          </Message>
        ) : null}
        {sendable && logOnly ? (
          <Message tone="attention">
            This installation logs outreach emails without delivering them.
          </Message>
        ) : null}
      </div>
      {replacement ? (
        <Modal
          open
          warning
          title="Replace the recipient list?"
          kicker={recipients}
          onClose={() => setReplacement(null)}
          actions={
            <>
              <Button onClick={() => setReplacement(null)}>Keep current list</Button>
              <Button kind="main" onClick={() => upload(replacement, true)}>
                Replace list
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Only valid rows in “{replacement.name}” will be kept. Include everyone you want to reach
            in this file.
          </p>
        </Modal>
      ) : null}
      {confirming && canConfirm && preview ? (
        <Modal
          open
          warning
          kicker="This cannot be taken back"
          title={`Send “${campaign.name}” to ${recipients}?`}
          onClose={() => {
            if (!busy) setConfirmedVersion(null);
          }}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setConfirmedVersion(null)}>
                Cancel
              </Button>
              <Button kind="main" busy={busy} disabled={!sure} onClick={() => void send()}>
                Send to {count}
              </Button>
            </>
          }
        >
          <div className={s.sample}>
            <b>Sample subject</b>
            <h3>{preview.subject}</h3>
            <p>
              From {preview.fromName} ({preview.fromEmail})
            </p>
            <p>Replies go to {preview.replyToEmail}</p>
            {imported?.invalidRows.length ? (
              <p>Excluded rows · {imported.invalidRows.length}</p>
            ) : null}
            {logOnly ? <p>Log only. No email will be delivered.</p> : null}
          </div>
          <p className={flow.text}>
            Send only to people you have a reason to contact about this conference.
          </p>
          <Choice
            label={`I have checked the list and the wording, and want this sent to ${recipients}`}
            checked={sure}
            onChange={(e) => setSure(e.target.checked)}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </SidePanel>
  );
}

/** Outreach: emails to lists of people outside the conference, one campaign at a time. */
export function Outreach({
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
  const [filter, setFilter] = useState('All campaigns');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<Campaign['type']>('PAPER_SUBMISSION_INVITATION');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const loaded = useLoad(
    async () => {
      const rows: Campaign[] = [];
      let cursor: string | undefined;
      do {
        const page = expectStatus(
          await api.outreach.listCampaigns({
            params: { conferenceId },
            query: { limit: 50, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the campaigns.",
        );
        rows.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return rows;
    },
    [conferenceId],
    { remember: 'outreach-campaigns' },
  );
  const rows = loaded.data ?? [];
  const chosen = rows.find((row) => row.id === openId) ?? null;

  const sending = rows.some((row) => row.status === 'SENDING');
  const reload = loaded.reload;
  useEffect(() => {
    if (!sending) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [sending, reload]);
  const groups: { label: string; icon: string; detail: string; statuses: Campaign['status'][] }[] =
    [
      { label: 'All campaigns', icon: 'Messages', detail: 'Across this conference', statuses: [] },
      {
        label: 'In preparation',
        icon: 'My reviews',
        detail: 'Drafts and ready to send',
        statuses: ['DRAFT', 'READY'],
      },
      {
        label: 'Sending and sent',
        icon: 'Decisions',
        detail: 'In progress or complete',
        statuses: ['SENDING', 'SENT'],
      },
      {
        label: 'Needs attention',
        icon: 'Clock',
        detail: 'Partial or failed sends',
        statuses: ['FAILED', 'PARTIAL'],
      },
    ];
  const matches = (row: Campaign, group: (typeof groups)[number]) =>
    !group.statuses.length || group.statuses.includes(row.status);
  const cards = groups.map((group) => ({
    ...group,
    count: rows.filter((row) => matches(row, group)).length,
    active: filter === group.label,
    select: () => {
      setFilter(group.label);
      onOpen(null);
    },
  }));
  const active = groups.find((group) => group.label === filter)!;
  const visible = rows.filter(
    (row) => matches(row, active) && row.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      const made = expectStatus(
        await api.outreach.createCampaign({
          params: { conferenceId },
          body: { name: name.trim(), type },
        }),
        201,
        "We couldn't start the campaign. Try again.",
      );
      setFilter('All campaigns');
      setSearch('');
      setAdding(false);
      setName('');
      setNote({ tone: 'good', text: `“${made.name}” is started. Add the people next.` });
      loaded.reload();
      onOpen(made.id);
    } catch (error) {
      setProblem(problemText(error, "We couldn't start the campaign. Try again."));
    }
    setBusy(false);
  };

  const columns: Column<Campaign>[] = [
    {
      key: 'name',
      heading: 'Campaign',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.name}</span>
          <span className={flow.small}>
            {TYPES.find((item) => item.key === row.type)?.label} · started{' '}
            {formatDay(row.createdAt, timeZone)}
          </span>
        </span>
      ),
    },
    {
      key: 'people',
      heading: 'People',
      cell: (row) => (
        <span className={flow.small}>
          {row.recipientCount}
          {row.status === 'DRAFT' || row.status === 'READY'
            ? ''
            : `, ${row.sentCount} sent, ${row.failedCount} failed, ${row.skippedCount} skipped`}
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (row) => <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>,
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Open" /> },
  ];

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      {loaded.state !== 'failed' ? (
        <SummaryCards cards={cards} loading={loaded.state === 'loading'} />
      ) : null}
      {adding ? (
        <SidePanel title="Start a campaign" onClose={() => setAdding(false)}>
          <form className={flow.stack} onSubmit={(event) => void create(event)}>
            <div className={s.delivery}>
              <strong>Prepare your campaign</strong>
              <p>
                Start a draft, add recipients from a CSV file and review a personalised email before
                sending.
              </p>
            </div>
            <TextField
              label="Name"
              hint="For yourselves. The people you write to do not see it."
              required
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <SelectField
              label="What it is"
              value={type}
              onChange={(event) => setType(event.target.value as Campaign['type'])}
            >
              {TYPES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </SelectField>
            {problem ? <Message tone="danger">{problem}</Message> : null}
            <div className={flow.row}>
              <Button kind="main" type="submit" busy={busy} disabled={!name.trim()}>
                Start the campaign
              </Button>
              <Button kind="quiet" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </SidePanel>
      ) : (
        <div className={work.filters + ' ' + c.tools}>
          <ListSearch label="Search campaigns" value={search} onChange={setSearch} />
          <Button
            kind="main"
            onClick={() => {
              setNote(null);
              setProblem(null);
              onOpen(null);
              setAdding(true);
            }}
          >
            <Glyph name="Create a conference" /> Start a campaign
          </Button>
        </div>
      )}

      <div className={styles.split}>
        <div className={work.list + ' ' + c.list + ' ' + c.campaigns}>
          <DataList
            caption="Outreach campaigns"
            columns={columns}
            rows={visible}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => onOpen(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            empty={
              rows.length ? (
                <div className={s.empty}>
                  No campaigns match these filters.{' '}
                  <Button
                    onClick={() => {
                      setFilter('All campaigns');
                      setSearch('');
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : loaded.state === 'failed' ? (
                <Button onClick={loaded.reload}>Retry</Button>
              ) : (
                <EmptyState
                  illustration="allDone"
                  title="No campaign yet"
                  text="A campaign sends one email to a list of people outside the conference, such as an invitation to submit."
                />
              )
            }
          />
        </div>
        {chosen ? (
          <CampaignPanel
            key={chosen.id}
            conferenceId={conferenceId}
            campaign={chosen}
            timeZone={timeZone}
            onChanged={(result) => {
              if (result) setNote(result);
              loaded.reload();
            }}
            onClose={() => onOpen(null)}
          />
        ) : null}
      </div>
    </>
  );
}
