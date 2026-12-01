import { z } from 'zod';
import { conferenceStatusSchema, roleKindSchema } from './tenancy.js';
import { paperStatusSchema } from './submission.js';
import { assignmentStatusSchema } from './review.js';

export const signUpSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  email: z.string().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

export type SignInInput = z.input<typeof signInSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Reset token is required'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  email: z.string().email('Invalid email address'),
  otp: z.string().min(6, 'Code must be 6 digits').max(8, 'Code must be at most 8 characters'),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;

export const mfaEnrollSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

export type MfaEnrollInput = z.infer<typeof mfaEnrollSchema>;

export const mfaVerifySchema = z.object({
  code: z.string().min(6, 'Code must be 6 digits').max(8, 'Code must be at most 8 characters'),
  trustDevice: z.boolean().optional(),
});

export type MfaVerifyInput = z.input<typeof mfaVerifySchema>;

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  emailVerified: z.boolean(),
  image: z.string().nullable().optional(),
  twoFactorEnabled: z.boolean().nullable().optional(),
  createdAt: z.string().datetime(),
  hasPassword: z.boolean(),
  needsProfileSetup: z.boolean(),
  /** Where the person works or studies. Always sent; older fixtures may omit it. */
  affiliation: z.string().nullable().optional(),
  /** What the person works on, in their own words. */
  researchFields: z.array(z.string()).optional(),
  /**
   * True when the person holds a role that must use sign-in codes (chair,
   * organiser, organisation admin), so codes cannot be switched off.
   */
  signInCodesRequired: z.boolean().optional(),
});

export const RESEARCH_FIELDS_MAX = 30;
export const RESEARCH_FIELD_MAX_LENGTH = 100;

/** Tidies research fields as typed: trimmed, single-spaced, no repeats whatever the case. */
export function cleanResearchFields(fields: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of fields) {
    const field = raw.trim().replace(/\s+/g, ' ');
    const key = field.toLowerCase();
    if (!field || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(field);
  }
  return cleaned;
}

/** What a person may change about themselves. Anything left out stays as it is. */
export const updateMyProfileSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(255),
    affiliation: z.string().trim().max(500).nullable(),
    researchFields: z
      .array(z.string().trim().min(1).max(RESEARCH_FIELD_MAX_LENGTH))
      .max(RESEARCH_FIELDS_MAX)
      .transform(cleanResearchFields),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change' });

export type UpdateMyProfileInput = z.infer<typeof updateMyProfileSchema>;

/** A first password, for someone who joined from an invitation and has none. */
export const setFirstPasswordSchema = z.object({
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export type SetFirstPasswordInput = z.infer<typeof setFirstPasswordSchema>;

export const accountSetupSchema = z
  .object({
    name: z.string().min(1, 'Name is required').max(255),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type AccountSetupInput = z.infer<typeof accountSetupSchema>;

export type UserProfile = z.infer<typeof userProfileSchema>;

export const meDashboardPaperSchema = z.object({
  submittedAt: z.string().datetime().nullable().optional(),
  id: z.string().uuid(),
  conferenceId: z.string().uuid(),
  conferenceName: z.string(),
  conferenceSlug: z.string(),
  title: z.string(),
  submissionNumber: z.string().nullable().optional(),
  status: paperStatusSchema,
  updatedAt: z.string().datetime(),
});

export const meDashboardAssignmentSchema = z.object({
  paperSubmittedAt: z.string().datetime().nullable().optional(),
  id: z.string().uuid(),
  conferenceId: z.string().uuid(),
  conferenceName: z.string(),
  conferenceSlug: z.string(),
  paperId: z.string().uuid(),
  paperTitle: z.string(),
  status: assignmentStatusSchema,
  dueAt: z.string().datetime().nullable(),
  roundNumber: z.number().int(),
});

export const meDashboardConferenceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  status: conferenceStatusSchema,
  myRoles: z.array(roleKindSchema),
});

/** @deprecated Use meDashboardConferenceSchema */
export const meDashboardOrganizerConferenceSchema = meDashboardConferenceSchema;

export const meDashboardSchema = z.object({
  authoredPapers: z.array(meDashboardPaperSchema),
  reviewerAssignments: z.array(meDashboardAssignmentSchema),
  authorConferences: z.array(meDashboardConferenceSchema),
  reviewerConferences: z.array(meDashboardConferenceSchema),
  organizerConferences: z.array(meDashboardConferenceSchema),
  /** True when the user has ORG_ADMIN or PLATFORM_ADMIN on any membership (incl. org-scoped). */
  canCreateConference: z.boolean(),
});

export type MeDashboard = z.infer<typeof meDashboardSchema>;

export const sessionUserSchema = z.object({
  user: userProfileSchema,
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

export const genericAuthMessageSchema = z.object({
  message: z.string(),
});

export type GenericAuthMessage = z.infer<typeof genericAuthMessageSchema>;

export const mfaEnrollResponseSchema = z.object({
  totpURI: z.string(),
  backupCodes: z.array(z.string()),
});

export type MfaEnrollResponse = z.infer<typeof mfaEnrollResponseSchema>;
