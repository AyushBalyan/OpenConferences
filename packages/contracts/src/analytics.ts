import { initContract } from '@ts-rest/core';
import {
  conferenceAnalyticsOverviewSchema,
  conferenceReviewFiguresSchema,
  problemEnvelopeSchema,
} from '@openconferences/schemas';
import { z } from 'zod';

const c = initContract();

const conferenceParams = z.object({
  conferenceId: z.string().uuid(),
});

export const analyticsContract = c.router({
  getOverview: {
    method: 'GET',
    path: '/conferences/:conferenceId/analytics/overview',
    pathParams: conferenceParams,
    responses: {
      200: conferenceAnalyticsOverviewSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Organizer analytics funnel and revenue overview',
  },
  getReviewFigures: {
    method: 'GET',
    path: '/conferences/:conferenceId/analytics/reviews',
    pathParams: conferenceParams,
    responses: {
      200: conferenceReviewFiguresSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Figures about papers, reviews and decisions, for everyone who runs reviews',
  },
});

export type AnalyticsContract = typeof analyticsContract;
