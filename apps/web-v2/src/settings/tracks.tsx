'use client';

import { useState, type FormEvent } from 'react';
import type { z } from 'zod';
import type { trackSchema } from '@openconferences/schemas';
import {
  Button,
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
import styles from '@/running/running.module.css';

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

  const run = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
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
    if (!editing) return;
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
    if (!removing) return;
    void run(async () => {
      expectStatus(
        await api.conferences.deleteTrack({ params: { id, trackId: removing.id } }),
        204,
        "We couldn't remove the track. Try again.",
      );
      return { tone: 'good', text: `“${removing.name}” is removed.` };
    }, "We couldn't remove the track. Try again.");
  };

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      <LockedSection title="Tracks" editing={unlocked} onEdit={() => setUnlocked(true)}>
        <div className={flow.stack}>
          <p className={flow.small}>
            {several
              ? 'Authors choose one of these when they submit.'
              : 'Every paper goes into the one track. To let authors choose between several, switch on Multiple tracks under Features.'}
          </p>
          {loaded.state === 'loading' ? <Loading label="Loading the tracks" shape="lines" /> : null}
          <ul className={styles.lines}>
            {tracks.map((track) =>
              editing?.id === track.id ? (
                <li key={track.id} className={styles.line}>
                  <div className={flow.stack}>
                    <TextField
                      label="Name"
                      maxLength={255}
                      value={editing.name}
                      onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                    />
                    <TextArea
                      label="What it is for (optional)"
                      rows={2}
                      maxLength={2000}
                      value={editing.description ?? ''}
                      onChange={(event) =>
                        setEditing({ ...editing, description: event.target.value })
                      }
                    />
                    {problem && !removing ? <Message tone="danger">{problem}</Message> : null}
                    <div className={flow.row}>
                      <Button
                        kind="main"
                        busy={busy}
                        disabled={!editing.name.trim()}
                        onClick={saveEdit}
                      >
                        Save track
                      </Button>
                      <Button kind="quiet" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                </li>
              ) : (
                <li key={track.id} className={styles.line}>
                  <div className={flow.spread}>
                    <div>
                      <span className={flow.strong}>{track.name}</span>
                      {track.description ? (
                        <span className={styles.load}>{track.description}</span>
                      ) : null}
                    </div>
                    <div className={flow.row}>
                      <Button
                        kind="quiet"
                        aria-label={`Change ${track.name}`}
                        onClick={() => {
                          setProblem(null);
                          setEditing(track);
                        }}
                      >
                        Change
                      </Button>
                      {tracks.length > 1 ? (
                        <Button
                          kind="quiet"
                          aria-label={`Remove ${track.name}`}
                          onClick={() => {
                            setProblem(null);
                            setRemoving(track);
                          }}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ),
            )}
          </ul>
          {tracks.length === 1 ? (
            <p className={flow.small}>A conference keeps at least one track.</p>
          ) : null}
          {unlocked ? (
            <div>
              <Button
                kind="second"
                onClick={() => {
                  setEditing(null);
                  setUnlocked(false);
                }}
              >
                Done
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>

      {several && unlocked ? (
        <SectionCard title="Add a track">
          <form className={flow.stack} onSubmit={add}>
            <TextField
              label="Name"
              required
              maxLength={255}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <TextArea
              label="What it is for (optional)"
              rows={2}
              maxLength={2000}
              value={about}
              onChange={(event) => setAbout(event.target.value)}
            />
            {problem && !editing && !removing ? <Message tone="danger">{problem}</Message> : null}
            <div>
              <Button kind="main" type="submit" busy={busy} disabled={!name.trim()}>
                Add track
              </Button>
            </div>
          </form>
        </SectionCard>
      ) : null}

      {removing ? (
        <Modal
          open
          warning
          kicker="Authors can no longer choose it"
          title={`Remove “${removing.name}”?`}
          onClose={() => setRemoving(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setRemoving(null)}>
                Keep it
              </Button>
              <Button kind="main" busy={busy} onClick={remove}>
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
