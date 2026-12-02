'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  DataList,
  Message,
  Modal,
  SidePanel,
  TextArea,
  TextField,
  type Column,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import {
  emailName,
  inUse,
  unknownVariables,
  wordings,
  type EmailWording,
  type Template,
} from '@/lib/templates';
import { useLoad } from '@/lib/use-load';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

/**
 * Email templates: the wording of each email the product sends. An organisation
 * can write its own wording for any of them, and go back to the standard one.
 */
export function Templates({ conferenceId }: { conferenceId: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'save' | 'standard' | null>(null);

  const loaded = useLoad(async () => {
    const rows: Template[] = [];
    let cursor: string | undefined;
    do {
      const page = expectStatus(
        await api.messaging.listNotificationTemplates({
          params: { id: conferenceId },
          query: { limit: 100, ...(cursor ? { cursor } : {}) },
        }),
        200,
        "We couldn't load the email templates.",
      );
      rows.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return wordings(rows);
  }, [conferenceId]);

  const all = loaded.data ?? [];
  const chosen = all.find((item) => item.key === openKey) ?? null;
  const current = chosen ? inUse(chosen) : null;
  // What an email can fill in is fixed by the product, not by what an organisation wrote.
  const allowed = chosen?.standard?.variables ?? current?.variables ?? [];
  const unknown = unknownVariables(`${subject} ${body}`, allowed);
  const changed = current ? subject !== current.subject || body !== current.bodyHtml : false;

  const open = (wording: EmailWording | null) => {
    const template = wording ? inUse(wording) : null;
    setOpenKey(wording?.key ?? null);
    setSubject(template?.subject ?? '');
    setBody(template?.bodyHtml ?? '');
    setProblem(null);
  };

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

  const save = () =>
    run(async () => {
      if (!chosen) return null;
      expectStatus(
        await api.messaging.createNotificationTemplate({
          params: { id: conferenceId },
          body: {
            key: chosen.key,
            subject: subject.trim(),
            bodyHtml: body,
            variables: [...allowed],
            isActive: true,
          },
        }),
        201,
        "We couldn't save the wording. Try again.",
      );
      return {
        tone: 'good',
        text: `Your wording for “${emailName(chosen.key)}” is saved and is used from now on.`,
      };
    }, "We couldn't save the wording. Try again.");

  const backToStandard = () =>
    run(async () => {
      if (!chosen?.own) return null;
      expectStatus(
        await api.messaging.updateNotificationTemplate({
          params: { id: conferenceId, templateId: chosen.own.id },
          body: { isActive: false },
        }),
        200,
        "We couldn't go back to the standard wording. Try again.",
      );
      setSubject(chosen.standard?.subject ?? '');
      setBody(chosen.standard?.bodyHtml ?? '');
      return {
        tone: 'good',
        text: `“${emailName(chosen.key)}” is sent with the standard wording again.`,
      };
    }, "We couldn't go back to the standard wording. Try again.");

  const columns: Column<EmailWording>[] = [
    {
      key: 'email',
      heading: 'Email',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{emailName(row.key)}</span>
          <span className={flow.small}>{inUse(row)?.subject ?? 'No wording'}</span>
        </span>
      ),
    },
    {
      key: 'whose',
      heading: 'Wording',
      cell: (row) => (row.own ? <Badge tone="action">Your own</Badge> : <Badge>Standard</Badge>),
    },
  ];

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      <p className={flow.small}>
        The wording of each email the product sends. Your own wording applies to every conference of
        your organisation.
      </p>
      <div className={styles.split}>
        <div className={styles.list}>
          <DataList
            caption="Email templates"
            columns={columns}
            rows={all}
            rowKey={(row) => row.key}
            selectedKey={openKey}
            onSelect={(row) => open(row.key === openKey ? null : row)}
            loading={loaded.state === 'loading'}
          />
        </div>
        {chosen && current ? (
          <SidePanel
            key={chosen.key}
            kicker={chosen.own ? 'Your own wording' : 'Standard wording'}
            title={emailName(chosen.key)}
            onClose={() => open(null)}
          >
            <div className={flow.stack}>
              <TextField
                label="Subject"
                maxLength={500}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
              <TextArea
                label="Body, as HTML"
                hint="Keep the {{names}} in double braces: each is replaced when the email is sent."
                rows={14}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
              <div>
                <span className={flow.small}>This email can fill in:</span>
                <div className={flow.row}>
                  {allowed.map((name) => (
                    <Badge key={name}>{`{{${name}}}`}</Badge>
                  ))}
                </div>
              </div>
              {unknown.length > 0 ? (
                <Message tone="attention">
                  This email cannot fill in {unknown.map((name) => `{{${name}}}`).join(', ')}. Check
                  the spelling, or take {unknown.length === 1 ? 'it' : 'them'} out.
                </Message>
              ) : null}
              {problem && !asking ? <Message tone="danger">{problem}</Message> : null}
              <div className={flow.row}>
                <Button
                  kind="main"
                  disabled={!changed || unknown.length > 0 || !subject.trim() || !body.trim()}
                  onClick={() => {
                    setProblem(null);
                    setAsking('save');
                  }}
                >
                  Save as our wording
                </Button>
                {chosen.own && chosen.standard ? (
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
          </SidePanel>
        ) : null}
      </div>

      {asking && chosen ? (
        <Modal
          open
          warning
          kicker="For every conference of your organisation"
          title={
            asking === 'save'
              ? `Use this wording for “${emailName(chosen.key)}”?`
              : `Go back to the standard wording for “${emailName(chosen.key)}”?`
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
