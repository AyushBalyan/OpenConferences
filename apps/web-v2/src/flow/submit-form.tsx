'use client';

import { FormProgress } from './progress';
import { Initials } from '@/running/work-list';
import work from '@/running/work-list.module.css';
import ui from './participant.module.css';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  FileDrop,
  IconButton,
  Message,
  PageHeader,
  ProgressBar,
  SectionCard,
  SelectField,
  TagField,
  TextArea,
  TextField,
  Loading,
} from '@/components';
import { api, ApiProblem, expectStatus, problemText } from '@/lib/browser-api';
import {
  ABSTRACT_MAX,
  cleanKeyword,
  megabytes,
  missingForSubmit,
  moved,
  pdfProblem,
  pdfState,
  TITLE_MAX,
  type Authorship,
  type Paper,
} from '@/lib/submission';
import { formatDeadline } from '@/lib/submit-link';
import { loadTracks } from '@/lib/tracks';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { useMe } from '@/shell/session';
import { Glyph } from '@/components/glyph';

import { uploadPaperPdf } from '@/lib/upload';
import flow from './flow.module.css';

const SAVE_AFTER_MS = 800;
const TRACK_REQUIRED = 'Choose a track before uploading your PDF.';
const CHECK_EVERY_MS = 1500;
const CHECK_FOR_MS = 90_000;

type Saved = 'idle' | 'saving' | 'saved' | 'failed';

function Arrow({ up }: { up: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={up ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The submission form: one page with three parts and a submit bar. The paper
 * is saved once its required details are complete and whenever they change.
 */
export function SubmitForm({ conferenceId }: { conferenceId: string }) {
  const router = useRouter();
  const paperIdInAddress = useSearchParams().get('paper');

  const conference = useConference();
  const me = useMe();
  const closes = formatDeadline(conference.cfpClosesAt, conference.timeZone ?? null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [loading, setLoading] = useState(Boolean(paperIdInAddress));
  const [loadProblem, setLoadProblem] = useState<string | null>(null);

  const multiple = conference.modules.multipleTracks === true;
  const tracks = useLoad(
    async () => (multiple ? loadTracks(conferenceId) : []),
    [conferenceId, multiple],
    "We couldn't load the conference tracks.",
  );
  const [choice, setChoice] = useState('');
  const available = tracks.data ?? [];
  // Never silently move an existing draft if its track was removed.
  const selected = choice
    ? available.find((track) => track.id === choice)
    : available.length === 1
      ? available[0]
      : undefined;
  const trackId = multiple ? selected?.id : undefined;
  const needsTrack = multiple && !trackId;
  const draftRequirements = needsTrack
    ? 'a track, a title and an abstract'
    : 'a title and abstract';

  const [title, setTitle] = useState('');
  const [abstract, setAbstract] = useState('');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [saved, setSaved] = useState<Saved>('idle');
  const [problem, setProblem] = useState<string | null>(null);

  const [coName, setCoName] = useState('');
  const [coEmail, setCoEmail] = useState('');
  const [coAffiliation, setCoAffiliation] = useState('');
  const [authorBusy, setAuthorBusy] = useState(false);
  const [authorProblem, setAuthorProblem] = useState<string | null>(null);

  const [upload, setUpload] = useState<number | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [checkingSince, setCheckingSince] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The latest paper, for the saves that run after a pause in typing.
  const paperRef = useRef<Paper | null>(null);
  paperRef.current = paper;
  const saving = useRef<Promise<Paper | null> | null>(null);

  const params = useCallback((paperId: string) => ({ conferenceId, paperId }), [conferenceId]);

  const reload = useCallback(
    async (paperId: string): Promise<Paper> => {
      const fresh = expectStatus(
        await api.submission.getPaper({ params: params(paperId) }),
        200,
        "We couldn't load your paper.",
      );
      setPaper(fresh);
      return fresh;
    },
    [params],
  );

  // The shell already loaded the conference. A first save only changes the URL.
  // Fetching that draft again could overwrite edits made during the save.
  useEffect(() => {
    if (!paperIdInAddress || paperRef.current?.id === paperIdInAddress) return;
    let cancelled = false;
    (async () => {
      try {
        const draft = await reload(paperIdInAddress);
        if (cancelled) return;
        if (draft.status !== 'DRAFT') {
          router.replace(`/c/${conferenceId}/papers/${draft.id}`);
          return;
        }
        setChoice(draft.trackId);
        setTitle(draft.title);
        setAbstract(draft.abstract);
        setKeywords(draft.keywords);
        setSaved('saved');
      } catch (error) {
        if (!cancelled) setLoadProblem(problemText(error, "We couldn't open the submission form."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conferenceId, paperIdInAddress, reload, router]);

  /** Creates the draft, or saves what changed. One save runs at a time. */
  const save = useCallback(
    async (next: {
      title: string;
      abstract: string;
      keywords: string[];
    }): Promise<Paper | null> => {
      if (saving.current) await saving.current;
      const current = paperRef.current;
      if (needsTrack || !next.title.trim() || !next.abstract.trim()) return null;
      if (
        current &&
        (!trackId || current.trackId === trackId) &&
        current.title === next.title.trim() &&
        current.abstract === next.abstract.trim() &&
        current.keywords.join('\n') === next.keywords.join('\n')
      ) {
        setSaved('saved');
        return current;
      }

      const run = (async (): Promise<Paper | null> => {
        setSaved('saving');
        setProblem(null);
        try {
          const body = {
            ...(trackId ? { trackId } : {}),
            title: next.title.trim(),
            abstract: next.abstract.trim(),
            keywords: next.keywords,
          };
          let result: Paper;
          if (current) {
            result = expectStatus(
              await api.submission.updatePaper({
                params: params(current.id),
                body: { ...body, version: current.version },
              }),
              200,
              "We couldn't save your draft.",
            );
          } else {
            result = expectStatus(
              await api.submission.createPaper({
                params: { conferenceId },
                body,
              }),
              201,
              "We couldn't save your draft.",
            );

            router.replace(`/c/${conferenceId}/submit?paper=${result.id}`, { scroll: false });
          }
          // Saving returns the paper without its file; keep what is already known.
          const merged: Paper = {
            ...result,
            authorships: result.authorships ?? current?.authorships,
            currentVersion: result.currentVersion ?? current?.currentVersion,
            latestVersion: result.latestVersion ?? current?.latestVersion,
          };
          setPaper(merged);
          paperRef.current = merged;
          setSaved('saved');
          return merged;
        } catch (error) {
          setSaved('failed');
          setProblem(
            error instanceof ApiProblem && error.code === 'CORRESPONDING_PAPER_LIMIT'
              ? 'You have reached the number of papers one corresponding author may submit to this conference.'
              : problemText(error, "We couldn't save your draft. Check your connection."),
          );
          // An older draft must never be submitted after a failed save.
          return null;
        }
      })();
      saving.current = run;
      const done = await run;
      saving.current = null;
      return done;
    },
    [conferenceId, params, router, needsTrack, trackId],
  );

  // Save a short while after the author stops typing.
  useEffect(() => {
    if (loading) return;
    const timer = window.setTimeout(() => void save({ title, abstract, keywords }), SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [title, abstract, keywords, loading, save]);

  // While the PDF is being checked, ask again until it is ready or refused.
  const pdf = pdfState(paper);
  useEffect(() => {
    if (pdf.kind !== 'checking' || !paper) return;
    const started = checkingSince ?? Date.now();
    if (checkingSince === null) setCheckingSince(started);
    if (Date.now() - started > CHECK_FOR_MS) return;
    const timer = window.setTimeout(
      () => void reload(paper.id).catch(() => undefined),
      CHECK_EVERY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [pdf.kind, paper, checkingSince, reload]);
  useEffect(() => {
    if (pdf.kind !== 'checking') setCheckingSince(null);
  }, [pdf.kind]);

  const authors: Authorship[] = [...(paper?.authorships ?? [])].sort((a, b) => a.order - b.order);

  const withAuthors = async (work: (current: Paper) => Promise<void>, fallback: string) => {
    if (!paper || authorBusy) return;
    setAuthorBusy(true);
    setAuthorProblem(null);
    try {
      await work(paper);
    } catch (error) {
      setAuthorProblem(problemText(error, fallback));
    } finally {
      // Always show what the server now holds, even after a failure part-way.
      await reload(paper.id).catch(() => undefined);
      setAuthorBusy(false);
    }
  };

  const addAuthor = (event: FormEvent) => {
    event.preventDefault();
    if (!coAffiliation.trim()) {
      setAuthorProblem('Enter the co-author’s affiliation.');
      return;
    }
    if (!coName.trim() || !/^\S+@\S+\.\S+$/.test(coEmail.trim())) {
      setAuthorProblem("Enter the co-author's name and a whole email address.");
      return;
    }
    void withAuthors(async (current) => {
      expectStatus(
        await api.submission.addAuthorship({
          params: params(current.id),
          body: {
            fullName: coName.trim(),
            email: coEmail.trim(),
            affiliation: coAffiliation.trim(),
            isCorresponding: false,
          },
        }),
        201,
        "We couldn't add that author.",
      );
      setCoName('');
      setCoEmail('');
      setCoAffiliation('');
    }, "We couldn't add that author.");
  };

  const removeAuthor = (author: Authorship) =>
    withAuthors(async (current) => {
      expectStatus(
        await api.submission.removeAuthorship({
          params: { ...params(current.id), authorshipId: author.id },
        }),
        204,
        "We couldn't remove that author.",
      );
    }, "We couldn't remove that author.");

  const reorder = (current: Paper, ids: string[]) =>
    api.submission
      .reorderAuthorships({ params: params(current.id), body: { authorshipIds: ids } })
      .then((result) => expectStatus(result, 200, "We couldn't change the order."));

  const moveAuthor = (author: Authorship, step: -1 | 1) =>
    withAuthors(async (current) => {
      await reorder(
        current,
        moved(
          authors.map((item) => item.id),
          author.id,
          step,
        ),
      );
    }, "We couldn't change the order.");

  const makeCorresponding = (author: Authorship) =>
    withAuthors(async (current) => {
      expectStatus(
        await api.submission.setCorrespondingAuthor({
          params: { ...params(current.id), authorshipId: author.id },
        }),
        200,
        "We couldn't change the corresponding author.",
      );
    }, "We couldn't change the corresponding author.");

  const uploadFile = async (file: File) => {
    setFileProblem(null);
    const refused = pdfProblem(file);
    if (refused) {
      setFileProblem(refused);
      return;
    }
    const draft = await save({ title, abstract, keywords });
    if (!draft) {
      if (needsTrack) setFileProblem(TRACK_REQUIRED);
      else if (!title.trim() || !abstract.trim())
        setFileProblem('Add a title and an abstract first, so the draft can be saved.');
      return;
    }
    setUpload(0);
    try {
      await uploadPaperPdf({
        conferenceId,
        paperId: draft.id,
        kind: 'SUBMISSION',
        file,
        onProgress: setUpload,
      });
      await reload(draft.id);
    } catch (error) {
      setFileProblem(
        problemText(error, "The upload didn't finish. Check your connection and try again."),
      );
    } finally {
      setUpload(null);
    }
  };

  const missing = missingForSubmit({ title, abstract, authors, pdf });

  if (needsTrack) {
    const unavailable =
      tracks.state === 'loading' ? 'Wait for conference tracks' : 'Reload conference tracks';
    missing.unshift(available.length ? 'Choose a track' : unavailable);
  }
  if (upload !== null) missing.push('Wait for the upload to finish');
  if (authorBusy) missing.push('Wait for the author changes to finish');
  const dirty =
    paper &&
    (needsTrack ||
      (trackId && paper.trackId !== trackId) ||
      paper.title !== title.trim() ||
      paper.abstract !== abstract.trim() ||
      paper.keywords.join('\n') !== keywords.join('\n'));
  const submit = async () => {
    if (submitting || missing.length) return;
    setSubmitting(true);
    setProblem(null);
    try {
      const draft = await save({ title, abstract, keywords });
      if (!draft) {
        setSubmitting(false);
        return;
      }
      expectStatus(
        await api.submission.submitPaper({ params: params(draft.id) }),
        200,
        "We couldn't submit the paper.",
      );
      router.push(`/c/${conferenceId}/papers/${draft.id}/submitted`);
    } catch (error) {
      setProblem(problemText(error, "We couldn't submit the paper. Try again."));
      setSubmitting(false);
    }
  };

  if (conference.status === 'COMPLETED' || conference.status === 'ARCHIVED')
    return (
      <SectionCard title="Submissions closed">
        <p className={flow.text}>This conference has ended. You can still view submitted papers.</p>
      </SectionCard>
    );
  if (loading) {
    return <Loading label="Opening the submission form" shape="form" count={5} />;
  }
  if (loadProblem) return <Message tone="danger">{loadProblem}</Message>;

  return (
    <div className={work.page + ' ' + ui.page}>
      <PageHeader
        title="Submit a paper"
        lead={closes ? `${conference.name} · Submissions close ${closes}` : conference.name}
      >
        <span role="status">
          {saved === 'idle' ? <Badge>New draft</Badge> : null}
          {saved === 'saving' ? <Badge>Saving…</Badge> : null}
          {saved === 'saved' ? (
            dirty ? (
              <Badge tone="attention">Not saved yet</Badge>
            ) : (
              <Badge tone="good">Draft saved</Badge>
            )
          ) : null}
          {saved === 'failed' ? <Badge tone="danger">Not saved</Badge> : null}
        </span>
      </PageHeader>

      <div className={ui.columns}>
        <div className={ui.form}>
          <SectionCard id="paper-info" title="1. Your paper">
            <div className={ui.draftNote}>
              <Glyph name="My papers" size={21} />
              <div>
                <strong>{paper ? 'Draft in My papers' : `Start with ${draftRequirements}`}</strong>
                <p>
                  {paper
                    ? 'Changes save automatically. Only “Submit paper” sends your work to the conference.'
                    : `We’ll save your draft automatically once these details are complete. You’ll be listed as the corresponding author (${me.email}).`}
                </p>
              </div>
            </div>
            {multiple &&
              (tracks.state === 'loading' ? (
                <p className={flow.small} role="status">
                  Loading conference tracks…
                </p>
              ) : tracks.state === 'failed' || !available.length ? (
                <div className={flow.stack}>
                  <Message tone="danger">
                    {tracks.problem ??
                      'No tracks are available. Contact the conference organisers.'}{' '}
                    Your draft cannot be saved until a track is available.
                  </Message>
                  <Button kind="second" onClick={tracks.reload}>
                    Retry loading tracks
                  </Button>
                </div>
              ) : (
                <SelectField
                  label="Track"
                  required
                  disabled={submitting}
                  value={trackId ?? ''}
                  hint={selected?.description || 'Choose the track that best matches your paper.'}
                  error={
                    choice && !selected
                      ? 'This track is no longer available. Choose another track.'
                      : undefined
                  }
                  onChange={(event) => {
                    setChoice(event.target.value);
                    if (fileProblem === TRACK_REQUIRED) setFileProblem(null);
                  }}
                >
                  <option value="" disabled>
                    Choose a track
                  </option>
                  {available.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.name}
                    </option>
                  ))}
                </SelectField>
              ))}
            <TextField
              label="Title"
              placeholder="Paper title"
              value={title}
              maxLength={TITLE_MAX}
              onChange={(event) => setTitle(event.target.value)}
            />
            <TextArea
              label="Abstract"
              placeholder="Summarise the research question, methods and findings"
              rows={5}
              value={abstract}
              maxLength={ABSTRACT_MAX}
              hint={`Plain text. ${abstract.length.toLocaleString('en-GB')} of ${ABSTRACT_MAX.toLocaleString('en-GB')} characters.`}
              onChange={(event) => setAbstract(event.target.value)}
            />
            <TagField
              label="Keywords"
              tags={keywords}
              placeholder="Add a keyword"
              hint="Press Enter after each one. They help the organisers find reviewers."
              onAdd={(text) => {
                const keyword = cleanKeyword(text, keywords);
                if (keyword) setKeywords([...keywords, keyword]);
              }}
              onRemove={(tag) => setKeywords(keywords.filter((item) => item !== tag))}
            />
          </SectionCard>

          <SectionCard id="paper-authors" title="2. Authors">
            {paper ? (
              <>
                <div>
                  {authors.map((author, index) => (
                    <div key={author.id} className={flow.author}>
                      <Initials name={author.fullName} />
                      <div className={flow.grow}>
                        <span className={flow.strong}>
                          {index + 1}. {author.fullName}
                        </span>
                        {author.userId === paper.submittedById ? ' · you' : ''}
                        <p className={flow.small}>
                          {author.email}
                          {author.affiliation ? ` · ${author.affiliation}` : ''}
                        </p>
                      </div>
                      {!author.affiliation?.trim() && (
                        <form
                          className={flow.fields}
                          onSubmit={(event) => {
                            event.preventDefault();
                            const affiliation = String(
                              new FormData(event.currentTarget).get('affiliation') ?? '',
                            ).trim();
                            if (!affiliation) return setAuthorProblem('Enter an affiliation.');
                            void withAuthors(async (current) => {
                              expectStatus(
                                await api.submission.updateAuthorship({
                                  params: { ...params(current.id), authorshipId: author.id },
                                  body: { affiliation },
                                }),
                                200,
                                'Could not save the affiliation.',
                              );
                            }, 'Could not save the affiliation.');
                          }}
                        >
                          <TextField
                            name="affiliation"
                            label={`Affiliation for ${author.fullName}`}
                            required
                            maxLength={500}
                          />
                          <Button type="submit" disabled={authorBusy}>
                            Save affiliation
                          </Button>
                        </form>
                      )}
                      {author.isCorresponding ? (
                        <Badge tone="attention">Corresponding author</Badge>
                      ) : (
                        <Button
                          kind="quiet"
                          disabled={authorBusy}
                          onClick={() => void makeCorresponding(author)}
                        >
                          Make corresponding
                        </Button>
                      )}
                      {index > 0 ? (
                        <IconButton
                          label={`Move ${author.fullName} up`}
                          disabled={authorBusy}
                          onClick={() => void moveAuthor(author, -1)}
                        >
                          <Arrow up />
                        </IconButton>
                      ) : null}
                      {index < authors.length - 1 ? (
                        <IconButton
                          label={`Move ${author.fullName} down`}
                          disabled={authorBusy}
                          onClick={() => void moveAuthor(author, 1)}
                        >
                          <Arrow up={false} />
                        </IconButton>
                      ) : null}
                      {authors.length > 1 && !author.isCorresponding ? (
                        <Button
                          kind="quiet"
                          disabled={authorBusy}
                          aria-label={`Remove ${author.fullName}`}
                          onClick={() => void removeAuthor(author)}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
                <form className={flow.box + ' ' + ui.coauthor} onSubmit={addAuthor} noValidate>
                  <span className={flow.strong}>Add a co-author</span>
                  <div className={flow.fields}>
                    <TextField
                      label="Name"
                      value={coName}
                      onChange={(event) => setCoName(event.target.value)}
                    />
                    <TextField
                      label="Email"
                      type="email"
                      value={coEmail}
                      onChange={(event) => setCoEmail(event.target.value)}
                    />
                    <TextField
                      label="Affiliation"
                      required
                      maxLength={500}
                      value={coAffiliation}
                      onChange={(event) => setCoAffiliation(event.target.value)}
                    />
                  </div>
                  <div>
                    <Button type="submit" busy={authorBusy}>
                      Add author
                    </Button>
                  </div>
                </form>
                {authorProblem ? <Message tone="danger">{authorProblem}</Message> : null}
                <p className={flow.small}>
                  The corresponding author gets every email about this paper. Co-authors don&apos;t
                  need an account.
                </p>
              </>
            ) : (
              <p className={flow.text}>
                Add {draftRequirements} first. You are then listed as the corresponding author and
                can add co-authors.
              </p>
            )}
          </SectionCard>

          <SectionCard id="paper-pdf" title="3. Your PDF">
            {process.env.NEXT_PUBLIC_TEMPLATE_SLUGS?.split(',').includes(conference.slug) && (
              <div className={flow.row}>
                <span className={flow.small}>Manuscript templates</span>
                <a download href={`/${conference.slug}-latex-template.zip`}>
                  LaTeX template
                </a>
                <a download href={`/${conference.slug}-word-template.zip`}>
                  Word template
                </a>
              </div>
            )}
            {upload !== null ? (
              <div className={flow.stack} role="status">
                <span className={flow.strong}>Uploading… {Math.round(upload * 100)}%</span>
                <ProgressBar label="Upload progress" value={upload} />
              </div>
            ) : pdf.kind === 'ready' ? (
              <div className={flow.file}>
                <div className={flow.grow}>
                  <p className={flow.fileName}>
                    {pdf.filename} · {megabytes(pdf.sizeBytes)}
                  </p>
                  <p className={flow.small}>Uploaded and checked. Ready to submit.</p>
                </div>
              </div>
            ) : pdf.kind === 'checking' ? (
              <Message tone="attention">Checking {pdf.filename}. This takes a few seconds.</Message>
            ) : pdf.kind === 'refused' ? (
              <Message tone="danger">
                {pdf.filename} did not pass our safety check. Upload a different file.
              </Message>
            ) : null}
            {upload === null && pdf.kind !== 'checking' ? (
              <FileDrop
                key={pdf.kind === 'ready' ? pdf.filename : pdf.kind}
                label={
                  pdf.kind === 'ready'
                    ? 'Replace it: drop another PDF here, or choose a file'
                    : 'Drop your PDF here, or choose a file'
                }
                hint="PDF, up to 50 MB"
                accept="application/pdf,.pdf"
                onFile={(file) => void uploadFile(file)}
              />
            ) : null}
            {fileProblem ? <Message tone="danger">{fileProblem}</Message> : null}
          </SectionCard>
        </div>
        <div className={ui.rail}>
          <FormProgress
            title="Submission progress"
            steps={[
              {
                label: 'Paper details',
                target: 'paper-info',
                done: Boolean(!needsTrack && title.trim() && abstract.trim()),
              },
              {
                label: 'Authors',
                target: 'paper-authors',
                done:
                  authors.some((author) => author.isCorresponding) &&
                  authors.every((author) => author.affiliation?.trim()),
              },
              {
                label: 'Manuscript PDF',
                target: 'paper-pdf',
                done: pdf.kind === 'ready' && upload === null,
              },
            ]}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
          <div className={ui.submit}>
            <div className={flow.grow}>
              <span className={flow.strong}>
                {saved === 'failed'
                  ? 'Save failed'
                  : missing.length === 0
                    ? 'Ready to submit'
                    : 'Before you can submit'}
              </span>
              {saved === 'failed' && missing.length === 0 ? (
                <p className={flow.text}>
                  Your latest changes have not been saved. Try saving again before submitting.
                </p>
              ) : missing.length === 0 ? (
                <p className={flow.text}>
                  You can&apos;t edit the paper after submitting. You can withdraw it.
                </p>
              ) : (
                <ul className={flow.list}>
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className={flow.row}>
              {saved === 'failed' ? (
                <Button
                  kind="second"
                  disabled={needsTrack || !title.trim() || !abstract.trim()}
                  onClick={() => void save({ title, abstract, keywords })}
                >
                  Retry save
                </Button>
              ) : null}
              <Button
                kind="main"
                busy={submitting}
                disabled={missing.length > 0 || saved === 'failed'}
                aria-describedby={missing.length > 0 ? 'submit-why' : undefined}
                onClick={() => void submit()}
              >
                Submit paper
              </Button>
            </div>
          </div>
          {missing.length > 0 ? (
            <p id="submit-why" className={flow.small}>
              {paper
                ? 'You can reopen your saved draft from My papers.'
                : `Draft saving starts once you enter ${draftRequirements}.`}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
