import { z } from 'zod';

/**
 * What a reviewer is asked, per conference.
 *
 * A form is stored as numbered versions. A version never changes once it
 * exists; a change is a new version, and each review records the version it
 * was written against.
 */

export const reviewCriterionSchema = z
  .object({
    /** The name the score is stored under. Never shown to anyone. */
    key: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[a-z][a-zA-Z0-9]*$/, 'Use letters and digits, starting with a lower-case letter'),
    label: z.string().min(1).max(80),
    min: z.number().int().min(0).max(10),
    max: z.number().int().min(1).max(10),
    required: z.boolean(),
  })
  .refine(
    (criterion) => criterion.min < criterion.max,
    'The lowest score must be below the highest',
  );

export type ReviewCriterion = z.infer<typeof reviewCriterionSchema>;

export const reviewFormDefinitionSchema = z.object({
  criteria: z
    .array(reviewCriterionSchema)
    .max(12)
    .refine(
      (criteria) => new Set(criteria.map((c) => c.key)).size === criteria.length,
      'Each criterion needs its own key',
    ),
  recommendation: z.object({ required: z.boolean() }),
  confidence: z.object({
    required: z.boolean(),
    min: z.number().int().min(0).max(10),
    max: z.number().int().min(1).max(10),
  }),
  commentsToAuthors: z.object({ required: z.boolean() }),
  commentsToChairs: z.object({ required: z.boolean() }),
});

export type ReviewFormDefinition = z.infer<typeof reviewFormDefinitionSchema>;

/**
 * The form every conference starts with, and the one in use before forms
 * could be changed. The database holds the same definition for conferences
 * created outside the API (app_standard_review_form); a test compares them.
 */
export const STANDARD_REVIEW_FORM: ReviewFormDefinition = {
  criteria: [
    { key: 'originality', label: 'Originality', min: 1, max: 5, required: true },
    { key: 'clarity', label: 'Clarity', min: 1, max: 5, required: true },
    { key: 'significance', label: 'Significance', min: 1, max: 5, required: true },
  ],
  recommendation: { required: true },
  confidence: { required: false, min: 1, max: 5 },
  commentsToAuthors: { required: true },
  commentsToChairs: { required: false },
};

export const reviewFormSchema = z.object({
  /** The version new reviews are written against. */
  version: z.number().int().positive(),
  definition: reviewFormDefinitionSchema,
  createdAt: z.string().datetime(),
});

export type ReviewFormDto = z.infer<typeof reviewFormSchema>;

/**
 * Reads a stored definition. One that no longer fits the schema falls back to
 * the standard form, so a reviewer never meets an error page because of it.
 */
export function parseReviewFormDefinition(stored: unknown): {
  definition: ReviewFormDefinition;
  valid: boolean;
} {
  const parsed = reviewFormDefinitionSchema.safeParse(stored);
  return parsed.success
    ? { definition: parsed.data, valid: true }
    : { definition: STANDARD_REVIEW_FORM, valid: false };
}

export const updateReviewFormSchema = z.object({
  /** The version the change was based on. A stale version is refused. */
  version: z.number().int().positive(),
  definition: reviewFormDefinitionSchema,
});

export type UpdateReviewFormInput = z.infer<typeof updateReviewFormSchema>;

type ReviewAnswers = {
  scores: unknown;
  recommendation: string | null;
  confidence: number | null;
  commentsToAuthors: string | null;
  commentsToChairs: string | null;
};

/**
 * Everything that stops a review being submitted under a form, in words a
 * reviewer can act on. Empty when the review is complete.
 */
export function reviewFormProblems(form: ReviewFormDefinition, review: ReviewAnswers): string[] {
  const problems: string[] = [];
  const scores =
    review.scores && typeof review.scores === 'object'
      ? (review.scores as Record<string, unknown>)
      : {};

  if (form.recommendation.required && !review.recommendation) {
    problems.push('Recommendation is required');
  }
  if (form.commentsToAuthors.required && !review.commentsToAuthors?.trim()) {
    problems.push('Comments to authors are required');
  }
  if (form.commentsToChairs.required && !review.commentsToChairs?.trim()) {
    problems.push('Comments to the organisers are required');
  }

  if (review.confidence == null) {
    if (form.confidence.required) problems.push('Confidence score is required');
  } else if (
    !Number.isInteger(review.confidence) ||
    review.confidence < form.confidence.min ||
    review.confidence > form.confidence.max
  ) {
    problems.push(
      `Confidence must be a whole number between ${form.confidence.min} and ${form.confidence.max}`,
    );
  }

  for (const criterion of form.criteria) {
    const value = scores[criterion.key];
    if (value == null) {
      if (criterion.required) problems.push(`Score for ${criterion.label} is required`);
      continue;
    }
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < criterion.min ||
      value > criterion.max
    ) {
      problems.push(
        `Score for ${criterion.label} must be a whole number between ${criterion.min} and ${criterion.max}`,
      );
    }
  }

  const known = new Set(form.criteria.map((criterion) => criterion.key));
  const unknown = Object.keys(scores).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    problems.push(`The review form has no criterion called ${unknown.join(', ')}`);
  }

  return problems;
}
