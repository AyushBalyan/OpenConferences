import { z } from 'zod';

export * from './auth.js';
export * from './pagination.js';
export * from './analytics.js';
export * from './profile.js';
export * from './appearance.js';
export * from './settings/registry.js';
export * from './modules.js';
export * from './phases.js';
export * from './review-form.js';
export * from './money.js';
export * from './fee-local-price.js';
export * from './tenancy.js';
export * from './submission.js';
export * from './review.js';
export * from './billing.js';
export * from './messaging.js';
export * from './outreach.js';

export const problemEnvelopeSchema = z.object({
  type: z.string().url().or(z.string().startsWith('https://')),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: z.string().optional(),
  instance: z.string().optional(),
});

export type ProblemEnvelope = z.infer<typeof problemEnvelopeSchema>;

export const healthStatusSchema = z.enum(['ok', 'degraded', 'error']);

export const healthResponseSchema = z.object({
  status: healthStatusSchema,
  timestamp: z.string().datetime(),
  version: z.string().optional(),
  revision: z
    .string()
    .regex(/^[0-9a-f]{40}$/)
    .nullable()
    .optional(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const readinessCheckSchema = z.object({
  name: z.string(),
  status: healthStatusSchema,
  message: z.string().optional(),
});

export const readinessResponseSchema = z.object({
  status: healthStatusSchema,
  timestamp: z.string().datetime(),
  checks: z.array(readinessCheckSchema),
});

export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
export * from './reviewer-overview.js';

export * from './integrations.js';

export * from './conference-phase.js';
export * from './reviewer-operations.js';
