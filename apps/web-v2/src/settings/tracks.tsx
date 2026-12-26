'use client';

import { useState, type FormEvent } from 'react';
import type { z } from 'zod';
import type { trackSchema } from '@openconferences/schemas';
import {
  Button,
  ButtonLink,
  IconButton,
  PencilIcon,
  LockedSection,
  Message,
  Modal,
  SectionCard,
  TextArea,
  TextField,
  Loading,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { slugFromName } from '@/lib/fees';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import { Glyph } from '@/components/glyph';
import s from './editors.module.css';

type Track = z.infer<typeof trackSchema>;
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

/** The tracks authors choose from when they submit. */
export function Tracks() {
  const conference = useConference();
  const id = conference.id;
  const several = conference.modules.multipleTracks === true;
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  const [editing, setEditing] = useState<Track | null>(null);
  const [removing, setRemoving] = useState<Track | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  // Locked until the pencil is pressed. Changing, removing and adding all need it.
  const [unlocked, setUnlocked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const loaded = useLoad(
    async () => {
      const tracks: Track[] = [];
      let cursor: string | undefined;
      do {
        const page = expectStatus(
          await api.conferences.listTracks({
            params: { id },
            query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the tracks.",
        );
        tracks.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return tracks;
    },
    [id],
    { remember: 'settings-tracks' },
  );
  const tracks = loaded.data ?? [];
  const original = tracks.find((t) => t.id === editing?.id);
  const changed =
    editing &&
    (editing.name.trim() !== original?.name ||
      (editing.description?.trim() || '') !== (original?.description ?? ''));
  const duplicate = (value: string, except?: string) =>
    tracks.some(
      (t) => t.id !== except && t.name.trim().toLowerCase() === value.trim().toLowerCase(),
    )
      ? 'Choose a different name so authors can tell the tracks apart.'
      : undefined;
  const nameError = duplicate(name);
  const editError =
    editing && original?.name !== editing.name ? duplicate(editing.name, editing.id) : undefined;
  const reset = () => {
    setProblem(null);
    setNote(null);
  };

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setNote(null);
    setProblem(null);
    setBusy(true);
    try {
      setNote(await work());
      setEditing(null);
      setRemoving(null);
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, fallback));
    }
    setBusy(false);
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!several || !name.trim() || nameError || editing) return;
    void run(async () => {
      const made = expectStatus(
        await api.conferences.createTrack({
          params: { id },
          body: {
            name: name.trim(),
            slug: slugFromName(name, new Set(tracks.map((track) => track.slug))),
            ...(about.trim() ? { description: about.trim() } : {}),
          },
        }),
        201,
        "We couldn't add the track. Try again.",
      );
      setName('');
      setAbout('');
      return {
        tone: 'good',
        text: `“${made.name}” is added. Authors can choose it when they submit.`,
      };
    }, "We couldn't add the track. Try again.");
  };

  const saveEdit = () => {
    if (!editing || !changed || !editing.name.trim() || editError) return;
    void run(async () => {
      expectStatus(
        await api.conferences.updateTrack({
          params: { id, trackId: editing.id },
          body: { name: editing.name.trim(), description: editing.description?.trim() || null },
        }),
        200,
        "We couldn't save the track. Try again.",
      );
      return { tone: 'good', text: 'The track is saved.' };
    }, "We couldn't save the track. Try again.");
  };

  const remove = () => {
    if (!removing || tracks.length <= 1) return;
    void run(async () => {
      expectStatus(
        await api.conferences.deleteTrack({ params: { id, trackId: removing.id } }),
        204,
        "We couldn't remove the track. Try again.",
      );
      return { tone: 'good', text: `“${removing.name}” is removed.` };
    }, "We couldn't remove the track. Try again.");
  };

  if (loaded.state === 'loading') return <Loading label="Loading the tracks" shape="lines" />;
  if (loaded.state === 'failed')
    return (
      <Message tone="danger">
        {loaded.problem} <Button onClick={loaded.reload}>Retry</Button>
      </Message>
    );
  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <div className={s.layout}>
        <div className={s.main}>
          <LockedSection
            title="Tracks"
            editing={unlocked}
            onEdit={() => {
              reset();
              setUnlocked(true);
            }}
          >
            <p className={s.hint}>
              {several
                ? 'Authors select a track when they submit their paper.'
                : 'Every submission goes to the same track.'}
            </p>
            {tracks.length === 0 ? <p className={s.empty}>No tracks are available yet.</p> : null}
            <ul className={s.list}>
              {tracks.map((track, i) => (
                <li className={s.item} key={track.id}>
                  {editing?.id === track.id ? (
                    <form
                      className={s.editor}
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveEdit();
                      }}
                    >
                      <div>
                        <strong>Edit track</strong>
                        <small>
                          Renaming updates the label for existing papers. Their track assignment
                          stays the same.
                        </small>
                      </div>
                      <TextField
                        autoFocus
                        label="Name"
                        maxLength={255}
                        value={editing.name}
                        disabled={busy}
                        error={editError}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      />
                      <TextArea
                        label="What it is for (optional)"
                        rows={3}
                        maxLength={2000}
                        value={editing.description ?? ''}
                        disabled={busy}
                        onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                      />
                      {problem ? <Message tone="danger">{problem}</Message> : null}
                      <div className={flow.row}>
                        <Button
                          kind="main"
                          type="submit"
                          busy={busy}
                          disabled={!editing.name.trim() || !changed || !!editError}
                        >
                          Save track
                        </Button>
                        <Button
                          kind="quiet"
                          disabled={busy}
                          onClick={() => {
                            reset();
                            setEditing(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className={s.row}>
                      <span className={s.number}>{String(i + 1).padStart(2, '0')}</span>
                      <div className={s.grow}>
                        <strong>{track.name}</strong>
                        {track.description ? <small>{track.description}</small> : null}
                      </div>
                      {unlocked ? (
                        <div className={s.tools}>
                          <IconButton
                            label={`Change ${track.name}`}
                            title="Edit track"
                            disabled={busy || !!editing}
                            onClick={() => {
                              reset();
                              setEditing(track);
                            }}
                          >
                            <PencilIcon />
                          </IconButton>
                          {tracks.length > 1 ? (
                            <Button
                              kind="quiet"
                              aria-label={`Remove ${track.name}`}
                              disabled={busy || !!editing}
                              onClick={() => {
                                reset();
                                setRemoving(track);
                              }}
                            >
                              Remove
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {tracks.length === 1 ? (
              <div className={s.rule}>
                <Glyph name="Decisions" />
                <span>A conference keeps at least one track.</span>
              </div>
            ) : null}
            {unlocked && !editing ? (
              <div>
                <Button
                  kind="second"
                  disabled={busy}
                  onClick={() => {
                    reset();
                    setUnlocked(false);
                  }}
                >
                  Done
                </Button>
              </div>
            ) : null}
          </LockedSection>
        </div>
        <div role="complementary" aria-label="Track settings" className={s.rail}>
          <div className={s.summary}>
            <div className={s.spread}>
              <Glyph name="My papers" size={22} />
              <span className={s.pill}>
                {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
              </span>
            </div>
            <h2>{several ? 'Author selection' : 'Single track'}</h2>
            <p>
              {several
                ? 'Add tracks for different topics or paper types. Each paper belongs to one track.'
                : 'Turn on Multiple tracks in Features to let authors choose where to submit.'}
            </p>
            {!unlocked ? (
              <Button
                kind="main"
                onClick={() => {
                  reset();
                  setUnlocked(true);
                }}
              >
                <Glyph name="My reviews" />
                Manage tracks
              </Button>
            ) : null}
            {!several && !editing ? (
              <ButtonLink href={`/c/${id}/settings?section=features`}>
                Open Features <Glyph name="Arrow" />
              </ButtonLink>
            ) : null}
          </div>
          {several && unlocked && !editing ? (
            <SectionCard title="Add a track">
              <form className={flow.stack} onSubmit={add}>
                <TextField
                  label="Name"
                  required
                  maxLength={255}
                  placeholder="Short papers"
                  disabled={busy}
                  value={name}
                  error={nameError}
                  onChange={(e) => setName(e.target.value)}
                />
                <TextArea
                  label="What it is for (optional)"
                  rows={3}
                  maxLength={2000}
                  disabled={busy}
                  value={about}
                  onChange={(e) => setAbout(e.target.value)}
                />
                {problem && !removing ? <Message tone="danger">{problem}</Message> : null}
                <div>
                  <Button
                    kind="main"
                    type="submit"
                    busy={busy && !removing}
                    disabled={!name.trim() || !!nameError}
                  >
                    <Glyph name="Create a conference" />
                    Add track
                  </Button>
                </div>
              </form>
            </SectionCard>
          ) : null}
        </div>
      </div>
      {removing ? (
        <Modal
          open
          warning
          kicker="Authors can no longer choose it"
          title={`Remove “${removing.name}”?`}
          onClose={() => {
            if (!busy) {
              setRemoving(null);
              setProblem(null);
            }
          }}
          actions={
            <>
              <Button
                kind="second"
                disabled={busy}
                onClick={() => {
                  setRemoving(null);
                  setProblem(null);
                }}
              >
                Keep it
              </Button>
              <Button kind="danger" disabled={tracks.length <= 1} busy={busy} onClick={remove}>
                Remove the track
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            Papers already submitted to this track keep it and are not changed. Check under
            Submissions that none of them still needs this track before you remove it.
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}
