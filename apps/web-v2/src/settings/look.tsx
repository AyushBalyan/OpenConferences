'use client';

import { LoadFailure } from '@/components/load-failure';
import { useState } from 'react';
import { DEFAULT_THEME } from '@/design/themes';
import { APPEARANCE_THEMES, type AppearanceTheme } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  LockedSection,
  Message,
  SectionCard,
  SegmentBar,
  Stat,
  TextField,
} from '@/components';
import { Glyph } from '@/components/glyph';
import s from './settings.module.css';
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
  const [theme, setTheme] = useState<AppearanceTheme>(current?.theme ?? DEFAULT_THEME);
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
    theme !== (current?.theme ?? DEFAULT_THEME) ||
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
      {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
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
                Your brand colour highlights the current page in the conference menu. If it would be
                hard to read, it is darkened or lightened just enough.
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
            text={`Sample overview in ${APPEARANCE_THEMES[theme].name}. Only you see these changes until you save.`}
          >
            <div
              className={styles.preview + ' ' + s.preview}
              data-workspace=""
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
                    setTheme(current?.theme ?? DEFAULT_THEME);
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
  'Overview',
  'Analytics',
  'Submissions',
  'Reviews',
  'Decisions',
  'Registration',
  'Messages',
  'People',
  'Settings',
];

// Use sample figures so the preview never loads conference reports.
function OverviewDemo({ name }: { name: string }) {
  return (
    <>
      <div className={styles.demoMenu}>
        {DEMO_MENU.map((label) => (
          <span
            key={label}
            className={styles.demoItem}
            data-current={label === 'Overview' ? '' : undefined}
          >
            <Glyph name={label} size={15} />
            {label}
          </span>
        ))}
      </div>
      <div className={styles.demoMain}>
        <strong>{name}</strong>
        <div className={flow.spread}>
          <h3>Conference overview</h3>
          <Button kind="main">Open submissions</Button>
        </div>
        <div className={s.demoChart}>
          <strong>Submissions</strong>
          <svg viewBox="0 0 400 110" aria-hidden="true">
            {[9, 21, 16, 32, 8, 11, 24, 23, 35, 12, 9, 38, 47, 31].map((height, i) => (
              <rect
                key={i}
                x={6 + i * 28}
                y={110 - height}
                width="17"
                height={height}
                rx="4"
                fill={i === 9 ? 'var(--plot-focus)' : 'var(--plot-bar)'}
              />
            ))}
            <path
              d="M14 59 Q65 53 98 46 T182 40 T266 28 Q300 28 321 20 T378 4"
              stroke="var(--action)"
              strokeWidth="2.5"
              fill="none"
            />
          </svg>
        </div>
        <SectionCard title="Reviews">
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
            <Button kind="second">Open reviews</Button>
            <Badge tone="late">4 overdue</Badge>
          </div>
        </SectionCard>
      </div>
    </>
  );
}
