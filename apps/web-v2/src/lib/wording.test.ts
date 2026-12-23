import { describe, expect, it } from 'vitest';
import {
  draftProblems,
  fromDraft,
  insertAt,
  splitParagraphs,
  toDraft,
  variableLabel,
  type WordingDraft,
} from './wording';

const draft = (over: Partial<WordingDraft> = {}): WordingDraft => ({
  subject: 'Thank you: {{paperTitle}}',
  headline: 'Thank you',
  opening: 'Dear {{reviewerName}},\n\nYour review is in.',
  closing: '',
  buttonLabel: 'Open your reviews',
  ...over,
});

describe('wording typed without HTML', () => {
  it('reads an empty line as a new paragraph and keeps single line breaks', () => {
    expect(splitParagraphs('One\ntwo\n\n \nThree\n')).toEqual(['One\ntwo', 'Three']);
  });

  it('goes to the server shape and back unchanged', () => {
    const wording = fromDraft(draft(), true);
    expect(wording.parts.opening).toEqual(['Dear {{reviewerName}},', 'Your review is in.']);
    expect(wording.parts.closing).toEqual([]);
    expect(toDraft(wording)).toEqual(draft());
    expect(fromDraft(draft(), false).parts.buttonLabel).toBeNull();
  });

  it('catches oversized paragraphs and fields after inserting variables', () => {
    const problems = draftProblems(
      draft({
        subject: 'a'.repeat(500) + '{{paperTitle}}',
        opening: 'a'.repeat(4001),
        closing: Array(13).fill('Thanks').join('\n\n'),
      }),
      ['paperTitle'],
      true,
    );
    expect(problems).toEqual([
      'Subject must be at most 500 characters.',
      'Opening paragraph 1 exceeds 4,000 characters.',
      'Closing text can have up to 12 paragraphs.',
    ]);
  });

  it('says what stops a save', () => {
    const allowed = ['paperTitle', 'reviewerName'];
    expect(draftProblems(draft(), allowed, true)).toEqual([]);
    expect(draftProblems(draft({ subject: ' ' }), allowed, true)).toContain(
      'The subject is empty.',
    );
    expect(draftProblems(draft({ opening: 'Dear {{reviewerNam}},' }), allowed, true)[0]).toContain(
      '{{reviewerNam}}',
    );
    expect(draftProblems(draft({ opening: 'Dear {{reviewerName},' }), allowed, true)[0]).toContain(
      'not closed',
    );
    expect(draftProblems(draft({ buttonLabel: '' }), allowed, true)).toContain(
      'The button has no text.',
    );
    expect(draftProblems(draft({ buttonLabel: '' }), allowed, false)).toEqual([]);
  });

  it('inserts a name where the cursor was, and labels names in words', () => {
    expect(insertAt('Dear ,', 5, 5, 'reviewerName')).toBe('Dear {{reviewerName}},');
    expect(insertAt('Dear X,', 5, 6, 'reviewerName')).toBe('Dear {{reviewerName}},');
    expect(variableLabel('paperTitle')).toBe('Paper title');
  });
});
