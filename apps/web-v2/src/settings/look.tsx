'use client';

import { useState } from 'react';
import { APPEARANCE_THEMES, type AppearanceTheme } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  LockedSection,
  Message,
  OverviewHeader,
  SectionCard,
  SegmentBar,
  Stat,
  TextField,
} from '@/components';
import { BRAND_SAMPLES, brandStyle } from '@/design/brand';
import { conferenceLook } from '@/design/look';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { useConference, useRefreshConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import styles from '@/running/running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

const STYLES = [
  { key: 'blocks', name: 'Colour blocks', what: 'Filled panels and strong colour.' },
  { key: 'ink', name: 'Ink and line', what: 'Fine lines on a quiet page.' },
  { key: 'soft', name: 'Soft', what: 'Rounded cards, gentle shadows and a calm green.' },
] as const;
const COLOUR = /^#[0-9a-fA-F]{6}$/;

/** How the conference looks to everyone inside it: a style, one of its themes, and a brand colour. */
export function LookSettings() {
  const conference = useConference();
  const refresh = useRefreshConference();
  const id = conference.id;
  const current = conference.appearance;
  const [theme, setTheme] = useState<AppearanceTheme>(current?.theme ?? 'classic');
  const [colour, setColour] = useState(current?.brandColour ?? '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  // Locked until a pencil is pressed; the preview stays readable either way.
  const [editing, setEditing] = useState(false);

  // Only the version is needed from here: it stops two people overwriting each other.
  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.conferences.getConfiguration({ params: { id } }),
        200,
        "We couldn't load the appearance.",
      ).version,
    [id],
    { remember: 'settings-look' },
  );

  // The version the server answered with after a save, which is newer than what was loaded.
  const [version, setVersion] = useState<number | null>(null);
  const typed = colour.trim();
  const colourOk = typed === '' || COLOUR.test(typed);
  const changed =
    theme !== (current?.theme ?? 'classic') ||
    typed.toUpperCase() !== (current?.brandColour ?? '').toUpperCase();
  const preview = conferenceLook({ theme, brandColour: colourOk && typed ? typed : null });

  const save = async () => {
    if (busy || !colourOk || loaded.data === null) return;
    setNote(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.conferences.updateConfiguration({
          params: { id },
          body: {
            version: version ?? loaded.data,
            settings: { 'appearance.theme': theme, 'appearance.brandColour': typed || null },
          },
        }),
        200,
        "We couldn't save the appearance. Reload the page and try again.",
      );
      setNote({
        tone: 'good',
        text: 'The appearance is saved. Everyone in the conference sees it.',
      });
      setVersion(answer.version);
      setEditing(false);
      refresh();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't save the appearance. Reload the page and try again."),
      });
    }
    setBusy(false);
  };

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      <div className={styles.appearance}>
        <div className={styles.appearanceChoices}>
          <LockedSection title="Style and theme" editing={editing} onEdit={() => setEditing(true)}>
            <div className={flow.stack}>
              <p className={flow.small}>
                Everyone sees the conference&apos;s screens this way. Their own account pages keep
                the product&apos;s look.
              </p>
              {STYLES.map((style) => (
                <fieldset key={style.key} className={styles.pick}>
                  <legend className={flow.strong}>{style.name}</legend>
                  <span className={flow.small}>{style.what}</span>
                  <div className={flow.row}>
                    {(Object.keys(APPEARANCE_THEMES) as AppearanceTheme[])
                      .filter((key) => APPEARANCE_THEMES[key].style === style.key)
                      .map((key) => (
                        <Choice
                          key={key}
                          type="radio"
                          name="theme"
                          label={APPEARANCE_THEMES[key].name}
                          checked={theme === key}
                          onChange={() => setTheme(key)}
                        />
                      ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </LockedSection>

          <LockedSection title="Brand colour" editing={editing} onEdit={() => setEditing(true)}>
            <div className={flow.stack}>
              <p className={flow.small}>
                Your own colour takes the place of the theme&apos;s accent, on buttons and links. If
                it would be hard to read, it is darkened or lightened just enough.
              </p>
              <TextField
                label="Colour (optional)"
                hint={`Six hex digits, such as ${BRAND_SAMPLES[0]}. Empty means the theme's own colour.`}
                maxLength={7}
                value={colour}
                error={colourOk ? undefined : `Use a colour like ${BRAND_SAMPLES[0]}.`}
                onChange={(event) => setColour(event.target.value)}
              />
              <div className={flow.row}>
                {BRAND_SAMPLES.map((sample) => (
                  <Button key={sample} kind="quiet" onClick={() => setColour(sample)}>
                    Try {sample}
                  </Button>
                ))}
                {typed ? (
                  <Button kind="quiet" onClick={() => setColour('')}>
                    Use the theme&apos;s colour
                  </Button>
                ) : null}
              </div>
            </div>
          </LockedSection>
        </div>

        <div className={styles.appearanceShow}>
          <SectionCard
            title="Preview"
            text={`The Overview in ${APPEARANCE_THEMES[theme].name}. It follows your choice before anything is saved.`}
          >
            <div
              className={styles.preview}
              data-style={preview.style}
              data-theme={preview.theme}
              style={preview.brand ? brandStyle(preview.brand) : undefined}
              role="img"
              aria-label={`Preview of ${APPEARANCE_THEMES[theme].name}`}
            >
              {/* A picture of a screen: nothing in it can be pressed or read out piece by piece. */}
              <div className={styles.demo} inert>
                <OverviewDemo name={conference.name} />
              </div>
            </div>
            {editing ? (
              <div className={flow.row}>
                <Button
                  kind="main"
                  busy={busy}
                  disabled={!changed || !colourOk || loaded.state !== 'ready'}
                  onClick={() => void save()}
                >
                  Save the appearance
                </Button>
                <Button
                  kind="quiet"
                  onClick={() => {
                    setTheme(current?.theme ?? 'classic');
                    setColour(current?.brandColour ?? '');
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : null}
          </SectionCard>
        </div>
      </div>
    </>
  );
}

const DEMO_MENU = [
  { label: 'Overview', mark: null },
  { label: 'Submissions', mark: 'submissions' },
  { label: 'Reviews', mark: 'reviews' },
  { label: 'Decisions', mark: 'decisions' },
  { label: 'Registration', mark: 'registration' },
] as const;

/**
 * A small Overview with invented figures, drawn with the real components, so a
 * theme can be judged on the screen people see most.
 */
function OverviewDemo({ name }: { name: string }) {
  return (
    <>
      <div className={styles.demoMenu}>
        {DEMO_MENU.map((item) => (
          <span
            key={item.label}
            className={styles.demoItem}
            data-current={item.mark === null ? '' : undefined}
          >
            {item.mark ? (
              <span
                className={styles.demoMark}
                style={{ background: `var(--section-${item.mark})` }}
              />
            ) : null}
            {item.label}
          </span>
        ))}
      </div>
      <div className={styles.demoMain}>
        <OverviewHeader kicker={name} title="Review" text="Review closes on 12 December.">
          <Badge tone="attention">12 papers need reviewers</Badge>
        </OverviewHeader>
        <SectionCard title="Reviews" mark="reviews" text="How far the reviewers are.">
          <Stat value="86 of 140" label="Reviews in" note="61% of the reviews assigned." />
          <SegmentBar
            label="Reviews by how far they are"
            parts={[
              { label: 'In', count: 86, tone: 'strong' },
              { label: 'Started, not sent', count: 18, tone: 'medium' },
              { label: 'Not started', count: 36, tone: 'light' },
            ]}
          />
          <div className={flow.row}>
            <Button kind="main">Main action</Button>
            <Button kind="second">Second action</Button>
            <Badge tone="good">Paid</Badge>
            <Badge tone="late">Overdue</Badge>
          </div>
        </SectionCard>
      </div>
    </>
  );
}
