import { describe, expect, it } from 'vitest';
import {
  cleanKeyword,
  megabytes,
  missingForSubmit,
  moved,
  PDF_MAX_BYTES,
  pdfProblem,
  pdfState,
  type Paper,
} from './submission';
import { formatDay, isSubmitToken, readSubmitLink, safeWebsite } from './submit-link';

const version = (scanStatus: 'PENDING_SCAN' | 'CLEAN' | 'INFECTED') => ({
  id: 'v1',
  fileAsset: { originalFilename: 'paper.pdf', sizeBytes: '2516582', scanStatus },
});
const paper = (overrides: Record<string, unknown>) =>
  ({ id: 'p1', currentVersionId: null, ...overrides }) as unknown as Paper;

describe('pdfState', () => {
  it('is none without a paper or a file', () => {
    expect(pdfState(null)).toEqual({ kind: 'none' });
    expect(pdfState(paper({}))).toEqual({ kind: 'none' });
  });

  it('is checking until the checked file is the current one', () => {
    expect(pdfState(paper({ latestVersion: version('PENDING_SCAN') })).kind).toBe('checking');
    expect(pdfState(paper({ latestVersion: version('CLEAN') })).kind).toBe('checking');
  });

  it('is ready once checked and current, with its size', () => {
    expect(pdfState(paper({ latestVersion: version('CLEAN'), currentVersionId: 'v1' }))).toEqual({
      kind: 'ready',
      filename: 'paper.pdf',
      sizeBytes: 2516582,
    });
  });

  it('is refused when the check fails', () => {
    expect(pdfState(paper({ latestVersion: version('INFECTED') })).kind).toBe('refused');
  });
});

describe('missingForSubmit', () => {
  const ready = { kind: 'ready', filename: 'a.pdf', sizeBytes: 1 } as const;
  const full = {
    title: 'A title',
    abstract: 'An abstract',
    authors: [{ affiliation: 'Delta University', isCorresponding: true }],
    pdf: ready,
  };

  it('is empty when everything is there', () => {
    expect(missingForSubmit(full)).toEqual([]);
  });

  it.each([true, false])(
    'requires affiliation for corresponding and other authors (%s)',
    (isCorresponding) => {
      expect(
        missingForSubmit({
          ...full,
          authors: [...full.authors, { isCorresponding, affiliation: ' ' }],
        }),
      ).toContain('Add an affiliation for every author');
    },
  );

  it('lists each missing thing in words', () => {
    expect(
      missingForSubmit({ title: ' ', abstract: '', authors: [], pdf: { kind: 'none' } }),
    ).toEqual(['Add a title', 'Add an abstract', 'Add at least one author', 'Add your PDF']);
  });

  it('asks for a corresponding author and waits for the check', () => {
    expect(
      missingForSubmit({
        ...full,
        authors: [{ affiliation: 'Delta University', isCorresponding: false }],
        pdf: { kind: 'checking', filename: 'a.pdf' },
      }),
    ).toEqual(['Choose a corresponding author', 'Wait for the PDF check to finish']);
  });
});

describe('files and keywords', () => {
  it('accepts a PDF and refuses anything else, empty or too large', () => {
    expect(pdfProblem({ name: 'a.pdf', type: 'application/pdf', size: 10 })).toBeNull();
    expect(pdfProblem({ name: 'a.PDF', type: '', size: 10 })).toBeNull();
    expect(pdfProblem({ name: 'a.docx', type: 'application/msword', size: 10 })).toMatch(/PDF/);
    expect(pdfProblem({ name: 'a.pdf', type: 'application/pdf', size: 0 })).toMatch(/empty/);
    expect(pdfProblem({ name: 'a.pdf', type: 'application/pdf', size: PDF_MAX_BYTES + 1 })).toMatch(
      /50 MB/,
    );
  });

  it('cleans a keyword and refuses repeats', () => {
    expect(cleanKeyword('  tide   gauges ', [])).toBe('tide gauges');
    expect(cleanKeyword('Tide Gauges', ['tide gauges'])).toBeNull();
    expect(cleanKeyword('   ', [])).toBeNull();
    expect(
      cleanKeyword(
        'one more',
        Array.from({ length: 20 }, (_, i) => `k${i}`),
      ),
    ).toBeNull();
  });

  it('writes sizes in megabytes', () => {
    expect(megabytes(300)).toBe('1 KB');
    expect(megabytes(655_360)).toBe('640 KB');
    expect(megabytes(2516582)).toBe('2.4 MB');
    expect(megabytes(31 * 1_048_576)).toBe('31 MB');
  });

  it('moves an author one step and stops at the ends', () => {
    expect(moved(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moved(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moved(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('submit link', () => {
  const token = '0b9f6a52-4c1e-4f0a-9d53-6a1b2c3d4e5f';
  const open = {
    state: 'OPEN',
    conferenceName: 'Example Conference',
    organizationName: 'Example Society',
    websiteUrl: 'https://conference.example',
    timeZone: 'UTC',
    submissionsOpenAt: '2027-01-01T00:00:00.000Z',
    submissionsCloseAt: '2027-09-30T23:59:00.000Z',
  };
  const answer = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('recognises a submit token', () => {
    expect(isSubmitToken(token)).toBe(true);
    expect(isSubmitToken('not-a-token')).toBe(false);
    expect(isSubmitToken(null)).toBe(false);
  });

  it('never asks the API about something that is not a token', async () => {
    let asked = false;
    const result = await readSubmitLink('nope', (async () => {
      asked = true;
      return new Response('{}');
    }) as unknown as typeof fetch);
    expect(result).toEqual({ ok: false, reason: 'invalid' });
    expect(asked).toBe(false);
  });

  it('returns the conference for a good link', async () => {
    expect(await readSubmitLink(token, answer(open))).toEqual({ ok: true, link: open });
  });

  it('treats an unknown link as invalid and a failure as unavailable', async () => {
    const unknown = { ...open, state: 'INVALID', conferenceName: null };
    expect(await readSubmitLink(token, answer(unknown))).toEqual({ ok: false, reason: 'invalid' });
    expect(await readSubmitLink(token, answer({}, 503))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(await readSubmitLink(token, answer({ unexpected: true }))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('writes a day in the conference time zone', () => {
    expect(formatDay('2027-09-30T23:30:00.000Z', 'UTC')).toBe('30 September 2027');
    expect(formatDay('2027-09-30T23:30:00.000Z', 'Asia/Tokyo')).toBe('1 October 2027');
    expect(formatDay('2027-09-30T23:30:00.000Z', 'Not/AZone')).toBe('30 September 2027');
    expect(formatDay(null, 'UTC')).toBeNull();
  });

  it('links only to web addresses', () => {
    expect(safeWebsite('https://www.conference.example/cfp')).toEqual({
      href: 'https://www.conference.example/cfp',
      label: 'conference.example',
    });
    expect(safeWebsite('javascript:alert(1)')).toBeNull();
    expect(safeWebsite('not a url')).toBeNull();
    expect(safeWebsite(null)).toBeNull();
  });
});
