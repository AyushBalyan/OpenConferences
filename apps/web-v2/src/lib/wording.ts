import type { EmailWordingInput } from '@openconferences/schemas';

/** An email's wording while it is being typed: paragraphs are one text, with an empty line between them. */
export interface WordingDraft {
  subject: string;
  headline: string;
  opening: string;
  closing: string;
  buttonLabel: string;
}

/** Paragraphs as the text of one box. */
export function joinParagraphs(paragraphs: ReadonlyArray<string>): string {
  return paragraphs.join('\n\n');
}

/** The text of a box as paragraphs: an empty line starts a new one. */
export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export function toDraft(wording: EmailWordingInput): WordingDraft {
  return {
    subject: wording.subject,
    headline: wording.parts.headline,
    opening: joinParagraphs(wording.parts.opening),
    closing: joinParagraphs(wording.parts.closing),
    buttonLabel: wording.parts.buttonLabel ?? '',
  };
}

export function fromDraft(draft: WordingDraft, hasButton: boolean): EmailWordingInput {
  return {
    subject: draft.subject.trim(),
    parts: {
      headline: draft.headline.trim(),
      opening: splitParagraphs(draft.opening),
      closing: splitParagraphs(draft.closing),
      buttonLabel: hasButton ? draft.buttonLabel.trim() || null : null,
    },
  };
}

export function sameDraft(a: WordingDraft, b: WordingDraft): boolean {
  return (
    a.subject === b.subject &&
    a.headline === b.headline &&
    a.opening === b.opening &&
    a.closing === b.closing &&
    a.buttonLabel === b.buttonLabel
  );
}

/** What stops the wording from being saved, in sentences. */
export function draftProblems(
  draft: WordingDraft,
  allowed: ReadonlyArray<string>,
  hasButton: boolean,
): string[] {
  const problems: string[] = [];
  if (!draft.subject.trim()) problems.push('The subject is empty.');
  if (!draft.headline.trim()) problems.push('The heading is empty.');
  if (splitParagraphs(draft.opening).length === 0) problems.push('The opening text is empty.');
  if (hasButton && !draft.buttonLabel.trim()) problems.push('The button has no text.');
  for (const [label, value, limit] of [
    ['Subject', draft.subject, 500],
    ['Heading', draft.headline, 200],
    ['Button text', draft.buttonLabel, 60],
  ] as const) {
    if (value.length > limit) problems.push(`${label} must be at most ${limit} characters.`);
  }
  for (const [label, text] of [
    ['Opening', draft.opening],
    ['Closing', draft.closing],
  ] as const) {
    const paragraphs = splitParagraphs(text);
    if (paragraphs.length > 12) problems.push(`${label} text can have up to 12 paragraphs.`);
    paragraphs.forEach((paragraph, i) => {
      if (paragraph.length > 4000)
        problems.push(`${label} paragraph ${i + 1} exceeds 4,000 characters.`);
    });
  }
  const used = new Set<string>();
  const all = [draft.subject, draft.headline, draft.opening, draft.closing, draft.buttonLabel];
  for (const match of all.join(' ').matchAll(/\{\{\s*(\w+)\s*\}\}/g)) used.add(match[1]!);
  const unknown = [...used].filter((name) => !allowed.includes(name));
  if (unknown.length > 0) {
    problems.push(
      `This email cannot fill in ${unknown.map((name) => `{{${name}}}`).join(', ')}. Check the spelling, or take ${unknown.length === 1 ? 'it' : 'them'} out.`,
    );
  }
  if (/\{\{|\}\}/.test(all.join(' ').replace(/\{\{\s*\w+\s*\}\}/g, '')))
    problems.push('A name in double braces is not closed, or is empty.');
  return problems;
}

/** "paperTitle" as "Paper title", for the buttons that insert a name. */
export function variableLabel(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The text with a name inserted where the cursor was. */
export function insertAt(text: string, start: number, end: number, name: string): string {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return `${text.slice(0, from)}{{${name}}}${text.slice(to)}`;
}
