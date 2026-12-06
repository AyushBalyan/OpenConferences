'use client';

import { useState } from 'react';
import type { z } from 'zod';
import type { organizationSchema } from '@openconferences/schemas';
import {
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
import shell from '@/shell/shell.module.css';
import { TopBar } from '@/shell/top-bar';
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
  onSaved,
}: {
  organisation: Organisation;
  onSaved: () => void;
}) {
  const [name, setName] = useState(organisation.name);
  const [legalName, setLegalName] = useState(organisation.legalName ?? '');
  const [address, setAddress] = useState(organisation.address ?? '');
  const [taxNumber, setTaxNumber] = useState(organisation.taxNumber ?? '');
  const [contactEmail, setContactEmail] = useState(organisation.contactEmail ?? '');
  const [senderName, setSenderName] = useState(organisation.senderName ?? '');
  const [timeZone, setTimeZone] = useState(organisation.timeZone);
  const [locale, setLocale] = useState(organisation.locale);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const zones = timeZones();

  const save = async () => {
    if (busy) return;
    setNote(null);
    setBusy(true);
    try {
      expectStatus(
        await api.organizations.update({
          params: { id: organisation.id },
          body: {
            name: name.trim(),
            legalName: legalName.trim() || null,
            address: address.trim() || null,
            taxNumber: taxNumber.trim() || null,
            contactEmail: contactEmail.trim() || null,
            senderName: senderName.trim() || null,
            timeZone,
            locale: locale.trim(),
          },
        }),
        200,
        "We couldn't save the organisation. Only its admins can change it.",
      );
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
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <SectionCard title="Profile">
        <div className={flow.stack}>
          <TextField
            label="Name"
            hint="As people see it in the product and in emails."
            maxLength={255}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextField
            label="Name emails are sent from (optional)"
            hint="Empty means the organisation's name."
            maxLength={120}
            value={senderName}
            onChange={(event) => setSenderName(event.target.value)}
          />
          <TextField
            label="Contact email (optional)"
            hint="Shown at the foot of emails, for questions."
            type="email"
            maxLength={254}
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
          />
          <SelectField
            label="Time zone"
            hint="Dates of a conference are shown in this zone unless the conference sets its own."
            value={timeZone}
            onChange={(event) => setTimeZone(event.target.value)}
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
            onChange={(event) => setLocale(event.target.value)}
          />
        </div>
      </SectionCard>
      <SectionCard title="For invoices">
        <div className={flow.stack}>
          <TextField
            label="Legal name (optional)"
            maxLength={255}
            value={legalName}
            onChange={(event) => setLegalName(event.target.value)}
          />
          <TextArea
            label="Address (optional)"
            rows={3}
            maxLength={1000}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
          <TextField
            label="Tax number (optional)"
            maxLength={64}
            value={taxNumber}
            onChange={(event) => setTaxNumber(event.target.value)}
          />
          <div>
            <Button
              kind="main"
              busy={busy}
              disabled={!name.trim() || !locale.trim()}
              onClick={() => void save()}
            >
              Save the organisation
            </Button>
          </div>
        </div>
      </SectionCard>
      <SectionCard title="Payment accounts">
        <p className={flow.small}>
          The account that receives registration fees is set up by the people who run the product
          for now. Connecting your own account from here comes later.
        </p>
      </SectionCard>
    </>
  );
}

function Page() {
  const loaded = useLoad(myOrganisations, [], { remember: 'organisations' });
  const [chosen, setChosen] = useState('');
  const organisations = loaded.data ?? [];
  const organisation = organisations.find((item) => item.id === chosen) ?? organisations[0] ?? null;

  return (
    <div className={shell.frame}>
      <TopBar />
      <main className={shell.main}>
        <div className={`${shell.column} ${shell.narrow}`}>
          <PageHeader
            title="Organisation"
            lead="What every conference of the organisation starts from. Only its admins can change it."
          />
          {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
          {loaded.state === 'loading' ? (
            <Loading label="Loading the organisation" shape="lines" count={4} />
          ) : null}
          {loaded.state === 'ready' && organisations.length === 0 ? (
            <Message tone="attention">You are not part of an organisation.</Message>
          ) : null}
          {organisations.length > 1 ? (
            <SelectField
              label="Organisation"
              value={organisation?.id ?? ''}
              onChange={(event) => setChosen(event.target.value)}
            >
              {organisations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          ) : null}
          {organisation ? (
            <ProfileForm
              key={organisation.id}
              organisation={organisation}
              onSaved={loaded.reload}
            />
          ) : null}
        </div>
      </main>
    </div>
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
