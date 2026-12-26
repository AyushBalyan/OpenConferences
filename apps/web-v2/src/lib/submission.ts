import type { z } from 'zod';
import type { paperSchema } from '@openconferences/schemas';

export type Paper = z.infer<typeof paperSchema>;
export type Authorship = NonNullable<Paper['authorships']>[number];

export const TITLE_MAX = 500;
export const ABSTRACT_MAX = 10_000;
export const KEYWORD_MAX = 100;
export const KEYWORDS_MAX = 20;
export const MEGABYTE = 1_048_576;
/** The product's ceiling for a manuscript. A conference may set less; the API then says so. */
export const PDF_MAX_BYTES = 50 * MEGABYTE;

export type PdfState =
  | { kind: 'none' }
  | { kind: 'checking'; filename: string }
  | { kind: 'ready'; filename: string; sizeBytes: number }
  | { kind: 'refused'; filename: string };

/** Where the paper's PDF stands, from what the API returned for the paper. */
export function pdfState(paper: Paper | null): PdfState {
  const version = paper?.latestVersion ?? paper?.currentVersion ?? null;
  const file = version?.fileAsset;
  if (!paper || !version || !file) return { kind: 'none' };
  if (file.scanStatus === 'INFECTED') return { kind: 'refused', filename: file.originalFilename };
  if (file.scanStatus === 'CLEAN' && paper.currentVersionId === version.id)
    return { kind: 'ready', filename: file.originalFilename, sizeBytes: Number(file.sizeBytes) };
  return { kind: 'checking', filename: file.originalFilename };
}

/** What still has to be done before the paper can be submitted, in the reader's words. */
export function missingForSubmit(input: {
  title: string;
  abstract: string;
  authors: ReadonlyArray<Pick<Authorship, 'isCorresponding' | 'affiliation'>>;
  pdf: PdfState;
}): string[] {
  const missing: string[] = [];
  if (!input.title.trim()) missing.push('Add a title');
  if (!input.abstract.trim()) missing.push('Add an abstract');
  if (input.authors.length === 0) missing.push('Add at least one author');
  else if (!input.authors.some((author) => author.isCorresponding))
    missing.push('Choose a corresponding author');
  if (input.authors.some((a) => !a.affiliation?.trim()))
    missing.push('Add an affiliation for every author');
  if (input.pdf.kind === 'none') missing.push('Add your PDF');
  if (input.pdf.kind === 'checking') missing.push('Wait for the PDF check to finish');
  if (input.pdf.kind === 'refused') missing.push('Upload a different PDF');
  return missing;
}

/** Why a chosen file cannot be uploaded, or null when it can. */
export function pdfProblem(file: { name: string; type: string; size: number }): string | null {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return 'Choose a PDF file. Other formats are not accepted.';
  if (file.size === 0) return 'That file is empty. Choose another.';
  if (file.size > PDF_MAX_BYTES) return 'That file is larger than 50 MB. Choose a smaller PDF.';
  return null;
}

/** Cleans one keyword as typed; returns null when there is nothing to add. */
export function cleanKeyword(raw: string, existing: ReadonlyArray<string>): string | null {
  const keyword = raw.trim().replace(/\s+/g, ' ').slice(0, KEYWORD_MAX);
  if (!keyword) return null;
  if (existing.length >= KEYWORDS_MAX) return null;
  if (existing.some((item) => item.toLowerCase() === keyword.toLowerCase())) return null;
  return keyword;
}

/** A file size as a person would say it: "2.4 MB", or "640 KB" under a megabyte. */
export function megabytes(bytes: number): string {
  if (bytes < MEGABYTE) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const value = bytes / MEGABYTE;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} MB`;
}

/** The new order of ids after moving one a step up or down; unchanged at either end. */
export function moved(ids: ReadonlyArray<string>, id: string, step: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
