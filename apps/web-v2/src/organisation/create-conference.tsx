'use client';

import { LoadFailure } from '@/components/load-failure';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  Loading,
  Button,
  ButtonLink,
  Message,
  PageHeader,
  SectionCard,
  SelectField,
  TextField,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { slugFromName } from '@/lib/fees';
import { useLoad } from '@/lib/use-load';
import { SignedIn } from '@/shell/session';
import shell from '@/shell/shell.module.css';
import { PersonalWorkspace } from '@/shell/personal';
import s from '@/shell/personal.module.css';
import { Initials } from '@/running/work-list';
import flow from '@/flow/flow.module.css';

async function myOrganisations() {
  const rows = [];
  let cursor: string | undefined;
  do {
    const page = expectStatus(
      await api.organizations.list({ query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) } }),
      200,
      "We couldn't load your organisations.",
    );
    rows.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

function Form() {
  const router = useRouter();
  const loaded = useLoad(myOrganisations, [], { remember: 'organisations' });
  const organisations = loaded.data ?? [];
  const [organisation, setOrganisation] = useState('');
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const organisationId = organisation || (organisations.length === 1 ? organisations[0]!.id : '');
  // The short name is made from the name until the person writes their own.
  const slug = short.trim() || slugFromName(name, new Set());
  const slugOk = /^[a-z0-9-]{1,64}$/.test(slug);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      const made = expectStatus(
        await api.conferences.create({
          body: { organizationId: organisationId, name: name.trim(), slug },
        }),
        201,
        "We couldn't create the conference. Try again.",
      );
      // Its dates are the first thing to set.
      router.push(`/c/${made.id}/settings`);
    } catch (error) {
      setProblem(problemText(error, "We couldn't create the conference. Try again."));
      setBusy(false);
    }
  };

  return (
    <PersonalWorkspace admin={organisations.length > 0}>
      <div className={shell.column}>
        <PageHeader
          title="Create a conference"
          lead="You’ll be the organiser. Submissions stay closed until you open them."
        />
        {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
        {loaded.state === 'loading' && (
          <Loading shape="lines" label="Loading organisations" count={4} />
        )}
        {loaded.state === 'ready' && !organisations.length && (
          <Message tone="attention">
            You need to be an organisation admin to create a conference.
          </Message>
        )}
        {organisations.length > 0 && (
          <div className={s.columns}>
            <SectionCard title="Conference details">
              <form className={flow.stack} onSubmit={(event) => void submit(event)}>
                {organisations.length > 1 ? (
                  <SelectField
                    label="Organisation"
                    hint="The organisation that runs the conference. You must be one of its admins."
                    required
                    value={organisation}
                    onChange={(event) => setOrganisation(event.target.value)}
                  >
                    <option value="">Choose an organisation</option>
                    {organisations.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </SelectField>
                ) : organisations.length === 1 ? (
                  <p className={flow.small}>It will be run by {organisations[0]!.name}.</p>
                ) : null}
                <TextField
                  label="Name of the conference"
                  hint="As authors and reviewers will see it, such as Symposium on Coastal Data 2027."
                  required
                  maxLength={255}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                <TextField
                  label="Short name"
                  hint="Used in paper numbers. Lower-case letters, digits and hyphens."
                  maxLength={64}
                  value={short || (name ? slug : '')}
                  error={
                    name.trim() && !slugOk
                      ? 'Use lower-case letters, digits and hyphens only.'
                      : undefined
                  }
                  onChange={(event) => setShort(event.target.value)}
                />
                {problem ? <Message tone="danger">{problem}</Message> : null}
                <div className={flow.row}>
                  <Button
                    kind="main"
                    type="submit"
                    busy={busy}
                    disabled={!organisationId || !name.trim() || !slugOk}
                  >
                    Create the conference
                  </Button>
                  <ButtonLink kind="quiet" href="/">
                    Cancel
                  </ButtonLink>
                </div>
              </form>
            </SectionCard>
            <aside className={s.preview}>
              <span>Conference preview</span>
              <Initials name={name.trim() || 'New conference'} />
              <h2>{name.trim() || 'New conference'}</h2>
              <p>{organisations.find((item) => item.id === organisationId)?.name}</p>
              {name.trim() && slugOk && (
                <p>
                  Short name · <strong>{slug}</strong>
                </p>
              )}
              <div>
                <strong>Next up</strong>
                <p>
                  Set the submission and review dates in Settings, then open submissions when you’re
                  ready.
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>
    </PersonalWorkspace>
  );
}

/** Create a conference, for an admin of an organisation. */
export function CreateConference() {
  return (
    <SignedIn>
      <Form />
    </SignedIn>
  );
}

export { myOrganisations };
