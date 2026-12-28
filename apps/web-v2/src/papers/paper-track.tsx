import { useEffect, useRef, useState } from 'react';
import { Button, Message, PencilIcon, SelectField } from '@/components';
import { api, ApiProblem, expectStatus, problemText } from '@/lib/browser-api';
import type { Paper } from '@/lib/submission';
import { loadTracks } from '@/lib/tracks';
import { useLoad } from '@/lib/use-load';
import flow from '@/flow/flow.module.css';

export function PaperTrack({
  paper,
  reload,
  onChanged,
}: {
  paper: Paper;
  onChanged: (change: Pick<Paper, 'version' | 'trackId'>) => void;
  reload: () => Promise<void>;
}) {
  const { conferenceId, id: paperId, trackId, version } = paper;
  const tracks = useLoad(() => loadTracks(conferenceId), [conferenceId]);
  const [draft, setDraft] = useState<{ trackId: string; version: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const editing = draft !== null;
  const restore = useRef(false);
  useEffect(() => {
    if (editing) {
      restore.current = true;
      region.current?.querySelector('select')?.focus();
    } else if (restore.current) {
      restore.current = false;
      region.current?.querySelector('button')?.focus();
    }
  }, [editing]);

  if (!tracks.data)
    return tracks.problem ? (
      <Message tone="danger">
        {tracks.problem} <Button onClick={tracks.reload}>Retry loading tracks</Button>
      </Message>
    ) : (
      <p role="status" className={flow.small}>
        Loading track…
      </p>
    );

  const current = tracks.data.find((t) => t.id === trackId);
  const selected = tracks.data.find((t) => t.id === draft?.trackId);
  const canChange = tracks.data.some((t) => t.id !== trackId);

  const save = async () => {
    if (!draft || !selected || selected.id === trackId || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const change = expectStatus(
        await api.submission.changePaperTrack({ params: { conferenceId, paperId }, body: draft }),
        200,
        "We couldn't change the track.",
      );
      onChanged(change);
      setSaved(true);
      setDraft(null);
    } catch (error) {
      if (error instanceof ApiProblem && (error.status === 409 || error.status === 404)) {
        tracks.reload();
        await reload();
        setDraft(null);
      }
      setProblem(problemText(error, "We couldn't change the track. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={flow.box} ref={region} role="group" aria-label="Paper track">
      {draft ? (
        <>
          <SelectField
            label="Track"
            value={draft.trackId}
            disabled={busy}
            onChange={(event) => {
              setProblem('');
              setDraft({ ...draft, trackId: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !busy) {
                setDraft(null);
                setProblem('');
              }
            }}
          >
            {!current && (
              <option value="" disabled>
                Choose a track
              </option>
            )}
            {tracks.data.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </SelectField>
          {selected?.description && <p className={flow.text}>{selected.description}</p>}
          <p className={flow.small}>
            Existing reviewer assignments and reviews stay with the paper.
          </p>
          <div className={flow.row}>
            <Button
              kind="main"
              busy={busy}
              disabled={!selected || selected.id === trackId}
              onClick={() => void save()}
            >
              Save track
            </Button>
            <Button
              kind="quiet"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setProblem('');
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className={flow.spread}>
          <div className={flow.grow}>
            <p className={flow.kicker}>Track</p>
            <strong>{current?.name ?? 'Previous track removed'}</strong>
          </div>
          {canChange ? (
            <Button
              kind="quiet"
              aria-label="Edit track"
              onClick={() => {
                setSaved(false);
                setProblem('');
                setDraft({ trackId: current?.id ?? '', version });
              }}
            >
              <PencilIcon /> Edit
            </Button>
          ) : (
            <span className={flow.small}>No other active tracks</span>
          )}
        </div>
      )}
      {saved && <Message tone="good">Track updated.</Message>}
      {problem && <Message tone="danger">{problem}</Message>}
    </div>
  );
}
