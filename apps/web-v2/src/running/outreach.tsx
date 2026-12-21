'use client';

import { useState, type FormEvent } from 'react';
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
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { OUTREACH_FILE_MAX_BYTES, readOutreachList } from '@/lib/outreach-csv';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';
import work from './work-list.module.css';
import c from './communications.module.css';
import { RowAction } from './work-list';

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
  campaign,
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
  const params = { conferenceId, campaignId: campaign.id };
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [imported, setImported] = useState<Imported | null>(null);
  const [confirming, setConfirming] = useState(false);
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
        api.outreach.previewCampaign({ params, query: {} }),
        api.outreach.getSender({ params: { conferenceId } }),
      ]);
      preview = shown.status === 200 ? shown.body : null;
      sender = from.status === 200 ? from.body : null;
    }
    return { people, templates, preview, sender };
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

  const upload = (file: File) => {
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
    void run(async () => {
      const read = readOutreachList(await file.text());
      if ('problem' in read) {
        setProblem(read.problem);
        return null;
      }
      const answer = expectStatus(
        await api.outreach.importRecipients({ params, body: { rows: read.rows } }),
        200,
        "We couldn't read the list. Check the file and try again.",
      );
      setImported(answer);
      return {
        tone: answer.importedCount > 0 ? 'good' : 'attention',
        text: `${answer.importedCount} ${answer.importedCount === 1 ? 'person is' : 'people are'} on the list.${
          answer.invalidRows.length > 0
            ? ` ${answer.invalidRows.length} ${answer.invalidRows.length === 1 ? 'row was' : 'rows were'} left out; see why in the campaign.`
            : ''
        }`,
      };
    }, "We couldn't read the list. Check the file and try again.");
  };

  const choose = (templateId: string) =>
    run(async () => {
      expectStatus(
        await api.outreach.selectTemplate({ params, body: { templateId } }),
        200,
        "We couldn't set the wording. Try again.",
      );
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
      setConfirming(false);
      return {
        tone: 'good',
        text: `“${campaign.name}” is being sent to ${answer.campaign.recipientCount} ${answer.campaign.recipientCount === 1 ? 'person' : 'people'}. Its progress is shown in the list.`,
      };
    }, "We couldn't start sending. Reload and try again.");

  const people = loaded.data?.people ?? [];
  const templates = loaded.data?.templates ?? [];
  const preview = loaded.data?.preview ?? null;
  const sender = loaded.data?.sender ?? null;
  // The wording that matches the kind of campaign is offered first.
  const suggested = templates.find((item) => item.key === TEMPLATE_FOR[campaign.type]);

  return (
    <SidePanel
      kicker={TYPES.find((type) => type.key === campaign.type)?.label}
      title={campaign.name}
      onClose={onClose}
    >
      <div className={flow.stack}>
        <div className={flow.row}>
          <Badge tone={STATUS[campaign.status].tone}>{STATUS[campaign.status].label}</Badge>
          {campaign.sentAt ? <Badge>Sent {formatDay(campaign.sentAt, timeZone)}</Badge> : null}
        </div>
        {campaign.status !== 'DRAFT' && campaign.status !== 'READY' ? (
          <p className={flow.small}>
            {campaign.sentCount} sent, {campaign.failedCount} failed, {campaign.skippedCount} left
            out because the address does not accept email.
          </p>
        ) : null}
        {problem && !confirming ? <Message tone="danger">{problem}</Message> : null}
        {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}

        <SheetHeading>1. The people</SheetHeading>
        <p className={flow.small}>
          {campaign.recipientCount === 0
            ? 'Nobody is on the list yet.'
            : `${campaign.recipientCount} ${campaign.recipientCount === 1 ? 'person is' : 'people are'} on the list.`}
        </p>
        {editable ? (
          <>
            <FileDrop
              label={
                campaign.recipientCount > 0
                  ? 'Replace the list with another CSV file'
                  : 'Choose a CSV file'
              }
              hint="Four columns, with their names in the first row: name, email, topic and paper. Up to 500 people and 2 MB."
              accept=".csv,text/csv"
              onFile={upload}
            />
            {imported && imported.invalidRows.length > 0 ? (
              <Message tone="attention">
                Left out of the list:
                <ul className={flow.list}>
                  {imported.invalidRows.slice(0, 20).map((row) => (
                    <li key={`${row.rowNumber}-${row.reason}`}>
                      Row {row.rowNumber}
                      {row.email ? ` (${row.email})` : ''}: {row.reason}.
                    </li>
                  ))}
                </ul>
                {imported.invalidRows.length > 20
                  ? `And ${imported.invalidRows.length - 20} more.`
                  : null}
              </Message>
            ) : null}
          </>
        ) : null}
        {people.length > 0 ? (
          <details className={styles.history}>
            <summary>Show the list</summary>
            <ul className={styles.lines}>
              {people.map((person) => (
                <li key={person.id} className={styles.line}>
                  <span className={flow.small}>
                    {person.name} · {person.email} · {person.topic}
                    {person.status === 'PENDING'
                      ? ''
                      : ` · ${person.status.charAt(0)}${person.status.slice(1).toLowerCase()}`}
                    {person.error ? ` (${person.error})` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <SheetHeading>2. The wording</SheetHeading>
        {editable ? (
          <fieldset className={styles.pick}>
            <legend className={flow.small}>
              Each email is filled in with the person&apos;s name, topic and paper.
            </legend>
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
          <p className={flow.small}>{campaign.templateName ?? 'No wording was chosen.'}</p>
        )}

        {preview ? (
          <>
            <SheetHeading>3. How it reads</SheetHeading>
            <p className={flow.small}>
              As {preview.recipientName ?? 'the first person'} will get it, from {preview.fromName}{' '}
              ({preview.fromEmail}). Replies go to {preview.replyToEmail}.
            </p>
            <span className={flow.strong}>{preview.subject}</span>
            <p className={styles.prose}>{asText(preview.bodyHtml)}</p>
          </>
        ) : null}

        {sendable ? (
          <>
            <SheetHeading>4. Send</SheetHeading>
            {sender && !sender.configured ? (
              <Message tone="attention">
                No mail service is set up for outreach on this installation, so the emails are
                written to the log and not delivered.
              </Message>
            ) : null}
            <div>
              <Button
                kind="main"
                onClick={() => {
                  setProblem(null);
                  setSure(false);
                  setConfirming(true);
                }}
              >
                {campaign.status === 'FAILED' ? 'Try sending again' : 'Send the campaign'}
              </Button>
            </div>
          </>
        ) : editable ? (
          <p className={flow.small}>
            Add the people and choose the wording. Then you can read the email and send it.
          </p>
        ) : null}
      </div>

      {confirming ? (
        <Modal
          open
          warning
          kicker="This cannot be taken back"
          title={`Send “${campaign.name}” to ${campaign.recipientCount} ${campaign.recipientCount === 1 ? 'person' : 'people'}?`}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button kind="second" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button kind="main" busy={busy} disabled={!sure} onClick={() => void send()}>
                Send to {campaign.recipientCount}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            These people have not asked to hear from the conference. Send only to people you have a
            reason to write to.
          </p>
          <Choice
            label={`I have checked the list and the wording, and want this sent to ${campaign.recipientCount} ${campaign.recipientCount === 1 ? 'person' : 'people'}`}
            checked={sure}
            onChange={(event) => setSure(event.target.checked)}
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
            : `, ${row.sentCount} sent, ${row.failedCount} failed`}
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
      {adding ? (
        <SidePanel title="Start a campaign" onClose={() => setAdding(false)}>
          <form className={flow.stack} onSubmit={(event) => void create(event)}>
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
        <div>
          <Button
            kind="main"
            onClick={() => {
              setNote(null);
              setProblem(null);
              onOpen(null);
              setAdding(true);
            }}
          >
            Start a campaign
          </Button>
        </div>
      )}

      <div className={styles.split}>
        <div className={work.list + ' ' + c.list + ' ' + c.campaigns}>
          <DataList
            caption="Outreach campaigns"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => onOpen(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration="allDone"
                title="No campaign yet"
                text="A campaign sends one email to a list of people outside the conference, such as an invitation to submit."
              />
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
