/** The body of a review save, as the API accepts it today. */
export type ReviewPayload = {
  scores: Record<string, number>;
  recommendation:
    | 'STRONG_ACCEPT'
    | 'ACCEPT'
    | 'WEAK_ACCEPT'
    | 'BORDERLINE'
    | 'WEAK_REJECT'
    | 'REJECT'
    | 'STRONG_REJECT';
  confidence: number;
  commentsToAuthors: string;
  commentsToChairs: string;
  version: number;
};

/**
 * A review with every part filled in: all three scores, a recommendation,
 * a confidence and both comments.
 *
 * Tests that submit a review should start from this, so they keep passing
 * once the server checks reviews against the conference's review form.
 */
export function completeReview(overrides: Partial<ReviewPayload> = {}): ReviewPayload {
  return {
    scores: { originality: 4, clarity: 4, significance: 4 },
    recommendation: 'ACCEPT',
    confidence: 4,
    commentsToAuthors: 'Clear contribution with sound evaluation.',
    commentsToChairs: 'No concerns.',
    version: 0,
    ...overrides,
  };
}
