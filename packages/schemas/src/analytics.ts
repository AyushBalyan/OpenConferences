import { z } from 'zod';
import { paperStatusSchema } from './submission.js';
import { decisionOutcomeSchema } from './review.js';
import { registrationStatusSchema } from './billing.js';

export const analyticsNamedCountSchema = z.object({
  name: z.string(),
  id: z.string().optional(),
  count: z.number().int().nonnegative(),
});

export const analyticsAmountSchema = z.object({
  name: z.string(),
  amountMinor: z.number().int(),
});

export const analyticsSubmissionsSchema = z.object({
  total: z.number().int().nonnegative(),
  excluded: z
    .object({ draft: z.number().int().nonnegative(), withdrawn: z.number().int().nonnegative() })
    .default({ draft: 0, withdrawn: 0 }),
  byStatus: z.array(
    z.object({
      status: paperStatusSchema,
      count: z.number().int().nonnegative(),
    }),
  ),
  byDay: z.array(
    z.object({
      date: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
});

export const analyticsReviewsSchema = z.object({
  assigned: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  notStarted: z.number().int().nonnegative(),
  draft: z.number().int().nonnegative(),
  submitted: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  closedIncomplete: z.number().int().nonnegative().default(0),
  inconsistent: z.number().int().nonnegative().default(0),
  underCoveredPapers: z.number().int().nonnegative(),
  reviewerLoad: z.array(analyticsNamedCountSchema),
});

export const analyticsDecisionsSchema = z.object({
  total: z.number().int().nonnegative(),
  acceptRate: z.number().min(0).max(1),
  byOutcome: z.array(
    z.object({
      outcome: decisionOutcomeSchema,
      count: z.number().int().nonnegative(),
    }),
  ),
});

export const analyticsRegistrationsSchema = z.object({
  total: z.number().int().nonnegative(),
  paid: z.number().int().nonnegative(),
  unpaid: z.number().int().nonnegative(),
  atRisk: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative().default(0),
  byStatus: z.array(
    z.object({
      status: registrationStatusSchema,
      count: z.number().int().nonnegative(),
    }),
  ),
});

export const analyticsRevenueReportSchema = z.object({
  revenueMinor: z.number().int(),
  revenueConversion: z
    .object({
      inrPerUsd: z.number().positive().nullable(),
      capturedMinor: z.number().int().nonnegative(),
      refundedMinor: z.number().int().nonnegative(),
      byCurrency: z.array(
        z.object({
          currency: z.string().length(3),
          capturedMinor: z.number().int().nonnegative(),
          refundedMinor: z.number().int().nonnegative(),
          netMinor: z.number().int(),
          convertedMinor: z.number().int().nullable(),
          paymentCount: z.number().int().nonnegative(),
        }),
      ),
    })
    .optional(),
  excludedCurrencyPayments: z.number().int().nonnegative().default(0),
  revenueByTiming: z.array(analyticsAmountSchema),
  revenueByAudience: z.array(analyticsAmountSchema),
  currency: z.string().length(3),
});

export const conferenceAnalyticsOverviewSchema = z.object({
  conferenceId: z.string().uuid(),
  submissions: analyticsSubmissionsSchema,
  reviews: analyticsReviewsSchema,
  decisions: analyticsDecisionsSchema,
  registrations: analyticsRegistrationsSchema,
  ...analyticsRevenueReportSchema.shape,
  currencyReports: z.array(analyticsRevenueReportSchema).optional(),
  unpaidAccepted: z.number().int().nonnegative(),
  authors: z.array(analyticsNamedCountSchema),
  institutions: z.array(analyticsNamedCountSchema),
  currency: z.string().length(3),
  computedAt: z.string().datetime(),
});

export type ConferenceAnalyticsOverview = z.infer<typeof conferenceAnalyticsOverviewSchema>;

/**
 * The figures about papers, reviews and decisions, without registrations or
 * money. This is what a chair sees (decision D22).
 */
export const conferenceReviewFiguresSchema = conferenceAnalyticsOverviewSchema.pick({
  conferenceId: true,
  submissions: true,
  reviews: true,
  decisions: true,
  authors: true,
  institutions: true,
  computedAt: true,
});

export type ConferenceReviewFigures = z.infer<typeof conferenceReviewFiguresSchema>;
