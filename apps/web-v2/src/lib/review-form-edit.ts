import type { ReviewFormDefinition } from '@openconferences/schemas';

export const CRITERIA_LIMIT = 12;

/** A criterion while it is being edited. One that is new has no key yet. */
export interface CriterionDraft {
  id: string;
  key: string | null;
  label: string;
  min: string;
  max: string;
  required: boolean;
}

/** A stored name for a new criterion, made from its label: "Technical depth" becomes "technicalDepth". */
export function keyFromLabel(label: string, taken: ReadonlySet<string>): string {
  const words = label
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let key = words
    .map((word, index) =>
      index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('')
    .slice(0, 36);
  if (!/^[a-z]/.test(key)) key = `c${key}`;
  let unique = key;
  for (let count = 2; taken.has(unique); count += 1) unique = `${key}${count}`;
  return unique;
}

function scale(min: string, max: string, name: string): string | null {
  if (!/^\d+$/.test(min.trim()) || !/^\d+$/.test(max.trim()))
    return `${name}: enter whole numbers for the lowest and highest score.`;
  const low = Number(min);
  const high = Number(max);
  if (low > 10 || high > 10 || high < 1) return `${name}: scores run from 0 to 10.`;
  if (low >= high) return `${name}: the lowest score must be below the highest.`;
  return null;
}

/** What stops the form from being saved, in sentences. Empty when it can be saved. */
export function formIssues(
  criteria: ReadonlyArray<CriterionDraft>,
  confidence: { min: string; max: string },
) {
  const problems: { id: string | null; field: 'name' | 'range'; message: string }[] = [];
  const seen = new Set<string>();
  criteria.forEach((criterion, index) => {
    const name = criterion.label.trim() || `Criterion ${index + 1}`;
    if (!criterion.label.trim())
      problems.push({
        id: criterion.id,
        field: 'name',
        message: `Criterion ${index + 1} needs a name.`,
      });
    else if (criterion.label.trim().length > 80)
      problems.push({
        id: criterion.id,
        field: 'name',
        message: `${name}: use at most 80 letters.`,
      });
    const lower = criterion.label.trim().toLowerCase();
    if (lower && seen.has(lower))
      problems.push({
        id: criterion.id,
        field: 'name',
        message: `Two criteria are called “${name}”.`,
      });
    seen.add(lower);
    const wrong = scale(criterion.min, criterion.max, name);
    if (wrong) problems.push({ id: criterion.id, field: 'range', message: wrong });
  });
  if (criteria.length > CRITERIA_LIMIT)
    problems.push({
      id: null,
      field: 'name',
      message: `A form can have at most ${CRITERIA_LIMIT} criteria.`,
    });
  const wrong = scale(confidence.min, confidence.max, 'Confidence');
  if (wrong) problems.push({ id: null, field: 'range', message: wrong });
  return problems;
}

export function formProblems(
  criteria: ReadonlyArray<CriterionDraft>,
  confidence: { min: string; max: string },
) {
  return formIssues(criteria, confidence).map((issue) => issue.message);
}

/** The criteria as they are stored. A criterion that exists keeps its key, so its scores stay readable. */
export function toCriteria(
  drafts: ReadonlyArray<CriterionDraft>,
): ReviewFormDefinition['criteria'] {
  const taken = new Set(drafts.map((draft) => draft.key).filter((key): key is string => !!key));
  return drafts.map((draft) => {
    const key = draft.key ?? keyFromLabel(draft.label, taken);
    taken.add(key);
    return {
      key,
      label: draft.label.trim(),
      min: Number(draft.min),
      max: Number(draft.max),
      required: draft.required,
    };
  });
}
