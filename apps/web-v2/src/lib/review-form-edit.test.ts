import { describe, expect, it } from 'vitest';
import { formProblems, keyFromLabel, toCriteria, type CriterionDraft } from './review-form-edit';

const draft = (over: Partial<CriterionDraft>): CriterionDraft => ({
  id: 'a',
  key: null,
  label: 'Originality',
  min: '1',
  max: '5',
  required: true,
  ...over,
});

describe('editing the review form', () => {
  it('makes a stored name from a label, and never one that is taken', () => {
    expect(keyFromLabel('Technical depth', new Set())).toBe('technicalDepth');
    expect(keyFromLabel('Clarity', new Set(['clarity']))).toBe('clarity2');
    expect(keyFromLabel('3D methods & results', new Set())).toBe('c3dMethodsResults');
    expect(keyFromLabel('Élan', new Set())).toMatch(/^[a-z][a-zA-Z0-9]*$/);
  });

  it('keeps the key of a criterion that exists and names the new ones', () => {
    const stored = toCriteria([
      draft({ key: 'originality', label: 'Novelty ' }),
      draft({ id: 'b', label: 'Originality', min: '0', max: '10', required: false }),
    ]);
    expect(stored).toEqual([
      { key: 'originality', label: 'Novelty', min: 1, max: 5, required: true },
      { key: 'originality2', label: 'Originality', min: 0, max: 10, required: false },
    ]);
  });

  it('says what stops a save', () => {
    const fine = { min: '1', max: '5' };
    expect(formProblems([draft({})], fine)).toEqual([]);
    expect(formProblems([draft({ label: ' ' })], fine)).toEqual(['Criterion 1 needs a name.']);
    expect(formProblems([draft({ min: '5', max: '5' })], fine)[0]).toContain(
      'the lowest score must be below the highest',
    );
    expect(formProblems([draft({ max: '11' })], fine)[0]).toContain('from 0 to 10');
    expect(formProblems([draft({}), draft({ id: 'b', label: 'originality' })], fine)[0]).toContain(
      'Two criteria',
    );
    expect(formProblems([], { min: '3', max: '2' })[0]).toContain('Confidence');
  });
});
