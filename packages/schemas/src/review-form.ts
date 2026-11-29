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
