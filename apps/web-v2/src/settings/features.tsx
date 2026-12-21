'use client';

import { useState } from 'react';
import {
  CONFERENCE_MODULES,
  CONFERENCE_SETTINGS,
  type ConferenceModuleKey,
} from '@openconferences/schemas';
import { Button, Choice, LockedSection, Message, TextField, Loading } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { useConference, useRefreshConference } from '@/shell/conference-shell';
import s from './settings.module.css';
import flow from '@/flow/flow.module.css';
import styles from '@/running/running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

/** Bidding and conflict declaration have no screens in this product (decision D15). */
const NOT_OFFERED: ReadonlyArray<string> = ['reviewerBidding', 'conflictDeclaration'];

/** The numbers an organiser can set, in the order they are shown, with their limits. */
const NUMBERS = [
  { key: 'review.minimumReviews', label: 'Reviews a paper needs', min: 1, max: 20 },
  { key: 'review.assignmentWindowDays', label: 'Days to finish a review', min: 1, max: 90 },
  {
    key: 'submission.maxPapersPerCorrespondingAuthor',
    label: 'Papers per corresponding author',
    min: 1,
    max: 1000,
    emptyMeans: 'no limit',
  },
  {
    key: 'submission.manuscriptMaxMegabytes',
    label: 'Largest manuscript, in megabytes',
    min: 1,
    max: 50,
  },
  {
    key: 'reminders.leadDays',
    label: 'Days before a date that a reminder goes out',
    min: 1,
    max: 30,
  },
  {
    key: 'registration.graceDays',
    label: 'Extra days to pay after a student rate is refused',
    min: 0,
    max: 90,
    feature: 'registration',
  },
] as const;
type NumberKey = (typeof NUMBERS)[number]['key'];

/** The optional features of the conference, and the few numbers that steer it. */
export function Features() {
  const conference = useConference();
  const refresh = useRefreshConference();
  const id = conference.id;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [typed, setTyped] = useState<Partial<Record<NumberKey, string>>>({});
  // Each card is locked until its pencil is pressed.
  const [editing, setEditing] = useState<'features' | 'rules' | null>(null);

  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.conferences.getConfiguration({ params: { id } }),
        200,
        "We couldn't load the features.",
      ),
    [id],
    { remember: 'settings-features' },
  );
  // What the server answered to the last save is newer than what was loaded, so a
  // second change made straight after the first carries the right version.
  const [saved, setSaved] = useState<typeof loaded.data>(null);
  const config = saved ?? loaded.data;

  const send = async (
    name: string,
    body: {
      modules?: Partial<Record<ConferenceModuleKey, boolean>>;
      settings?: Record<string, unknown>;
    },
    done: string,
  ) => {
    if (busy || !config) return;
    setNote(null);
    setBusy(name);
    try {
      const answer = expectStatus(
        await api.conferences.updateConfiguration({
          params: { id },
          body: { version: config.version, ...body } as never,
        }),
        200,
        "We couldn't save that. Reload the page and try again.",
      );
      setSaved(answer);
      setNote({ tone: 'good', text: done });
      if (name === 'numbers') setEditing(null);
      // What was just saved is cleared; anything typed since then is kept.
      const sent = typed;
      setTyped((now) =>
        Object.fromEntries(
          Object.entries(now).filter(([key, text]) => sent[key as NumberKey] !== text),
        ),
      );
      // The menu and the dates follow the features.
      refresh();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't save that. Reload the page and try again."),
      });
    }
    setBusy(null);
  };

  if (loaded.state === 'failed') return <Message tone="danger">{loaded.problem}</Message>;
  if (!config) return <Loading label="Loading the features" shape="form" count={4} />;

  const offered = (Object.keys(CONFERENCE_MODULES) as ConferenceModuleKey[]).filter(
    (key) => !NOT_OFFERED.includes(key),
  );
  const numbers = NUMBERS.filter(
    (item) => !('feature' in item) || config.modules[item.feature] === true,
  );
  const value = (key: NumberKey): string => {
    const stored = (config.settings as Record<string, unknown>)[key];
    return typed[key] ?? (stored === null || stored === undefined ? '' : String(stored));
  };
  const problemWith = (item: (typeof NUMBERS)[number]): string | undefined => {
    const text = value(item.key).trim();
    if (text === '' && 'emptyMeans' in item) return undefined;
    const number = Number(text);
    return /^\d+$/.test(text) && number >= item.min && number <= item.max
      ? undefined
      : `Enter a whole number from ${item.min} to ${item.max}.`;
  };
  const changedNumbers = numbers.filter((item) => typed[item.key] !== undefined);
  const numbersOk = changedNumbers.every((item) => !problemWith(item));

  const saveNumbers = () => {
    const settings: Record<string, unknown> = {};
    for (const item of changedNumbers) {
      const text = value(item.key).trim();
      settings[item.key] = text === '' ? null : Number(text);
    }
    void send('numbers', { settings }, 'Saved.');
  };

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <LockedSection
        title="Features"
        editing={editing === 'features'}
        onEdit={() => setEditing('features')}
      >
        <div className={flow.stack}>
          <p className={flow.small}>
            A feature that is off has no menu item, no dates and no emails. Switching one off
            deletes nothing that was already collected.
          </p>
          <div className={s.enabled}>
            <strong>
              {offered.filter((key) => config.modules[key]).length} of {offered.length} enabled
            </strong>
            {editing === 'features' ? <span>Changes save immediately.</span> : null}
          </div>
          <div className={s.modules}>
            {offered.map((key) => {
              const feature = CONFERENCE_MODULES[key];
              const on = config.modules[key] === true;
              const needs =
                'requires' in feature ? (feature.requires as ConferenceModuleKey[]) : [];
              const missing = needs.filter((other) => config.modules[other] !== true);
              return (
                <div key={key} data-enabled={on}>
                  <Choice
                    label={feature.label}
                    checked={on}
                    disabled={busy !== null || (!on && missing.length > 0)}
                    onChange={() =>
                      void send(
                        key,
                        { modules: { [key]: !on } },
                        `${feature.label} is ${on ? 'off' : 'on'}.`,
                      )
                    }
                  />
                  <span className={styles.load}>
                    {feature.description}
                    {!on && missing.length > 0
                      ? ` Needs ${missing.map((other) => CONFERENCE_MODULES[other].label).join(' and ')} to be on first.`
                      : ''}
                  </span>
                </div>
              );
            })}
          </div>
          {editing === 'features' ? (
            <div>
              <Button kind="second" onClick={() => setEditing(null)}>
                Done
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>

      <LockedSection title="Rules" editing={editing === 'rules'} onEdit={() => setEditing('rules')}>
        <div className={flow.stack}>
          {numbers.map((item) => (
            <TextField
              key={item.key}
              label={item.label}
              hint={`${CONFERENCE_SETTINGS[item.key].description}${
                'emptyMeans' in item ? '' : ` From ${item.min} to ${item.max}.`
              }`}
              inputMode="numeric"
              value={value(item.key)}
              error={typed[item.key] !== undefined ? problemWith(item) : undefined}
              onChange={(event) => setTyped({ ...typed, [item.key]: event.target.value })}
            />
          ))}
          {config.modules.registration === true ? (
            <div>
              <Choice
                label="Withdraw an accepted paper that is not paid for by the payment date"
                checked={config.settings['registration.withdrawUnpaidPapers'] === true}
                disabled={busy !== null}
                onChange={() =>
                  void send(
                    'withdraw',
                    {
                      settings: {
                        'registration.withdrawUnpaidPapers':
                          config.settings['registration.withdrawUnpaidPapers'] !== true,
                      },
                    },
                    'Saved.',
                  )
                }
              />
              <span className={styles.load}>
                When this is off, the paper is only marked as unpaid.
              </span>
            </div>
          ) : null}
          {editing === 'rules' ? (
            <div className={flow.row}>
              <Button
                kind="main"
                busy={busy === 'numbers'}
                disabled={changedNumbers.length === 0 || !numbersOk}
                onClick={saveNumbers}
              >
                Save rules
              </Button>
              <Button
                kind="quiet"
                onClick={() => {
                  setTyped({});
                  setEditing(null);
                }}
              >
                {changedNumbers.length === 0 ? 'Done' : 'Cancel'}
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>
    </>
  );
}
