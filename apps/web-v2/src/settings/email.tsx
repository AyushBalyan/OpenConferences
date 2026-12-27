'use client';

import { useState } from 'react';
import { contactEmailSchema } from '@openconferences/schemas';
import { Button, LockedSection, Message, TextField } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useConference, useRefreshConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';

export function EmailSettings() {
  const conference = useConference();
  const refresh = useRefreshConference();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'danger'; text: string } | null>(null);
  const saved = conference.contactEmail ?? '';
  const value = draft ?? saved;
  const email = value.trim();
  const valid = !email || contactEmailSchema.safeParse(email).success;

  async function save() {
    if (busy || !valid || saved === email) return;
    setBusy(true);
    setNote(null);
    try {
      expectStatus(
        await api.conferences.update({
          params: { id: conference.id },
          body: { contactEmail: email || null },
        }),
        200,
        "We couldn't save the contact email.",
      );
      setDraft(null);
      setNote({ tone: 'good', text: 'Conference email settings saved.' });
      refresh();
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't save the contact email.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {note && <Message tone={note.tone}>{note.text}</Message>}
      <LockedSection
        title="Contact and replies"
        editing={draft !== null}
        onEdit={() => {
          setNote(null);
          setDraft(saved);
        }}
      >
        <div className={flow.stack}>
          <p className={flow.small}>
            This address appears in the footer of conference emails and receives replies to
            submission receipts, invitations, reminders and decisions.
          </p>
          <TextField
            label="Conference contact email"
            type="email"
            value={value}
            disabled={busy}
            maxLength={254}
            hint="Leave blank to use the organisation’s contact email, then the platform contact if available."
            error={valid ? undefined : 'Enter a valid email address.'}
            onChange={(event) => setDraft(event.target.value)}
          />
          {draft !== null && (
            <div className={flow.row}>
              <Button
                kind="main"
                busy={busy}
                disabled={!valid || email === saved}
                onClick={() => void save()}
              >
                Save email settings
              </Button>
              <Button
                kind="quiet"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  setNote(null);
                }}
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      </LockedSection>
    </>
  );
}
