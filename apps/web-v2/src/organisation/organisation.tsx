'use client';

import { LoadFailure } from '@/components/load-failure';
import { useState } from 'react';
import type { z } from 'zod';
import type { organizationSchema } from '@openconferences/schemas';
import {
  Modal,
  Button,
  Message,
  PageHeader,
  SectionCard,
  SelectField,
  TextArea,
  TextField,
  Loading,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { SignedIn } from '@/shell/session';
import a from '@/shell/admin.module.css';
import { Glyph } from '@/components/glyph';
import shell from '@/shell/shell.module.css';
import { PersonalWorkspace } from '@/shell/personal';
import flow from '@/flow/flow.module.css';
import { myOrganisations } from './create-conference';

type Organisation = z.infer<typeof organizationSchema>;
type Note = { tone: 'good' | 'danger'; text: string } | null;

function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
}

/** The fields of one organisation. Remounted when another organisation is chosen. */
function ProfileForm({
  organisation,
  organisations,
  onSwitch,
  onSaved,
}: {
  organisation: Organisation;
  organisations: Organisation[];
  onSwitch: (id: string) => void;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState(organisation);
  const [draft, setDraft] = useState(organisation);
  const [pending, setPending] = useState('');
  const { name, timeZone, locale } = draft;
  const dirty = (Object.keys(draft) as (keyof Organisation)[]).some(
    (key) => (draft[key] ?? '') !== (saved[key] ?? ''),
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const zones = timeZones();

  const save = async () => {
    if (busy) return;
    setNote(null);
    setBusy(true);
    try {
      const result = expectStatus(
        await api.organizations.update({
          params: { id: organisation.id },
          body: {
            name: name.trim(),
            legalName: draft.legalName?.trim() || null,
            address: draft.address?.trim() || null,
            taxNumber: draft.taxNumber?.trim() || null,
            contactEmail: draft.contactEmail?.trim() || null,
            senderName: draft.senderName?.trim() || null,
            timeZone,
            locale: locale.trim(),
          },
        }),
        200,
        "We couldn't save the organisation. Only its admins can change it.",
      );
      setSaved(result);
      setDraft(result);
      setNote({ tone: 'good', text: 'The organisation is saved.' });
      onSaved();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(
          error,
          "We couldn't save the organisation. Only its admins can change it.",
        ),
      });
    }
    setBusy(false);
  };

  return (
    <>
      {pending ? (
        <Modal
          open
          warning
          title="Discard unsaved changes?"
          onClose={() => setPending('')}
          actions={
            <>
              <Button kind="second" onClick={() => setPending('')}>
                Keep editing
              </Button>
              <Button kind="main" onClick={() => onSwitch(pending)}>
                Discard and switch
              </Button>
            </>
          }
        >
          Switching to {organisations.find((item) => item.id === pending)?.name} will discard your
          changes to {saved.name}.
        </Modal>
      ) : null}
      <form
        className={a.stack}
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && name.trim() && locale.trim()) void save();
        }}
        onChange={() => setNote(null)}
      >
        <div className={a.tiles}>
          <div>
            <Glyph name="Organisation" size={24} />
            <div className={a.switcher}>
              {organisations.length > 1 ? (
                <SelectField
                  label="Organisation"
                  disabled={busy}
                  value={organisation.id}
                  onChange={(e) => (dirty ? setPending(e.target.value) : onSwitch(e.target.value))}
                >
                  {organisations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </SelectField>
              ) : (
                <span>
                  <small>Organisation</small>
                  <strong>{saved.name}</strong>
                </span>
              )}
            </div>
          </div>
          <a href="#regional">
            <Glyph name="Clock" size={20} />
            <span>
              <small>Time zone</small>
              <strong>{timeZone.replaceAll('_', ' ')}</strong>
            </span>
          </a>
          <a href="#billing">
            <Glyph name="Registration" size={20} />
            <span>
              <small>Invoice details</small>
              <strong>
                {[draft.legalName, draft.address, draft.taxNumber].filter((v) => v?.trim()).length}{' '}
                of 3 fields
              </strong>
            </span>
          </a>
        </div>
        <fieldset className={a.reset} disabled={busy}>
          <div className={a.layout}>
            <div className={a.stack}>
              <SectionCard title="Organisation profile">
                <div className={flow.stack}>
                  <TextField
                    label="Name"
                    hint="As people see it in the product and in emails."
                    maxLength={255}
                    value={name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  />
                  <TextField
                    label="Organisation email sender name (optional)"
                    hint="Conference emails use the conference name. Leave blank to use the platform name for other emails."
                    maxLength={120}
                    value={draft.senderName ?? ''}
                    onChange={(event) => setDraft({ ...draft, senderName: event.target.value })}
                  />
                  <TextField
                    label="Contact email (optional)"
                    hint="Shown at the foot of emails, for questions."
                    type="email"
                    maxLength={254}
                    value={draft.contactEmail ?? ''}
                    onChange={(event) => setDraft({ ...draft, contactEmail: event.target.value })}
                  />
                </div>
              </SectionCard>
              <SectionCard id="regional" title="Regional defaults">
                <div className={flow.stack}>
                  <SelectField
                    required
                    label="Time zone"
                    hint="Dates of a conference are shown in this zone unless the conference sets its own."
                    value={timeZone}
                    onChange={(event) => setDraft({ ...draft, timeZone: event.target.value })}
                  >
                    {[...new Set([timeZone, ...zones])].map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </SelectField>
                  <TextField
                    label="Language and region for dates and money"
                    hint="A code such as en-GB or de-DE."
                    maxLength={35}
                    value={locale}
                    onChange={(event) => setDraft({ ...draft, locale: event.target.value })}
                  />
                </div>
              </SectionCard>
            </div>
            <div className={a.stack}>
              <SectionCard id="billing" title="For invoices">
                <div className={flow.stack}>
                  <TextField
                    label="Legal name (optional)"
                    maxLength={255}
                    value={draft.legalName ?? ''}
                    onChange={(event) => setDraft({ ...draft, legalName: event.target.value })}
                  />
                  <TextArea
                    label="Address (optional)"
                    rows={3}
                    maxLength={1000}
                    value={draft.address ?? ''}
                    onChange={(event) => setDraft({ ...draft, address: event.target.value })}
                  />
                  <TextField
                    label="Tax number (optional)"
                    maxLength={64}
                    value={draft.taxNumber ?? ''}
                    onChange={(event) => setDraft({ ...draft, taxNumber: event.target.value })}
                  />
                  <div className={a.preview}>
                    <small className={a.caption}>Invoice preview</small>
                    <strong>{draft.legalName?.trim() || name}</strong>
                    {draft.address?.trim() ? '\n' + draft.address.trim() : ''}
                    {draft.taxNumber?.trim() ? '\nTax number · ' + draft.taxNumber.trim() : ''}
                  </div>
                </div>
              </SectionCard>
              <SectionCard title="Payment accounts">
                <p className={flow.small}>
                  Contact platform support to change the account that receives registration fees.
                </p>
              </SectionCard>
            </div>
          </div>
        </fieldset>
        <div className={a.bar}>
          {note ? (
            <Message tone={note.tone}>{note.text}</Message>
          ) : (
            <small>{dirty ? 'Unsaved changes' : 'These defaults apply across conferences.'}</small>
          )}
          {dirty ? (
            <Button
              kind="quiet"
              disabled={busy}
              onClick={() => {
                setDraft(saved);
                setNote(null);
              }}
            >
              Discard
            </Button>
          ) : null}
          <Button
            kind="main"
            type="submit"
            busy={busy}
            disabled={!dirty || !name.trim() || !locale.trim()}
          >
            Save the organisation
          </Button>
        </div>
      </form>
    </>
  );
}

function Page() {
  const loaded = useLoad(myOrganisations, [], { remember: 'organisations' });
  const [chosen, setChosen] = useState('');
  const organisations = loaded.data ?? [];
  const organisation = organisations.find((item) => item.id === chosen) ?? organisations[0] ?? null;

  return (
    <PersonalWorkspace admin={organisations.length > 0}>
      <div className={shell.column}>
        <PageHeader
          title="Organisation"
          lead="Manage shared defaults here. Change conference roles in People."
        />
        {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
        {loaded.state === 'loading' ? (
          <Loading label="Loading the organisation" shape="lines" count={4} />
        ) : null}
        {loaded.state === 'ready' && organisations.length === 0 ? (
          <Message tone="attention">You are not part of an organisation.</Message>
        ) : null}
        {organisation ? (
          <ProfileForm
            organisations={organisations}
            onSwitch={setChosen}
            key={organisation.id}
            organisation={organisation}
            onSaved={loaded.reload}
          />
        ) : null}
      </div>
    </PersonalWorkspace>
  );
}

/** The organisation's profile, for its admins. */
export function OrganisationPage() {
  return (
    <SignedIn>
      <Page />
    </SignedIn>
  );
}
