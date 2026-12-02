/** Domain event names — maps to notification template keys where applicable */
export const DomainEvents = {
  AUTH_EMAIL_VERIFY: 'notification.auth.email_verify',
  AUTH_PASSWORD_RESET: 'notification.auth.password_reset',
  AUTH_MFA_OTP: 'notification.auth.mfa_otp',
  PAPER_SUBMITTED: 'notification.paper.submitted',
  REVIEWER_INVITATION: 'notification.reviewer.invitation',
  REVIEWER_ASSIGNED: 'notification.reviewer.assigned',
  REVIEW_RELEASED: 'notification.review.released',
  DECISION_NOTIFIED: 'notification.decision.notified',
  PAYMENT_CAPTURED: 'notification.payment.captured',
  REGISTRATION_VERIFICATION_APPROVED: 'notification.registration.verification_approved',
  REGISTRATION_CLARIFICATION_REQUESTED: 'notification.registration.clarification_requested',
  REGISTRATION_ADDITIONAL_PAYMENT: 'notification.registration.additional_payment',
  REGISTRATION_DISCARDED: 'notification.registration.discarded',
} as const;

export type AuthEmailVerifyPayload = {
  to: string;
  otp: string;
  expiresMinutes: number;
  idempotencyKey: string;
};

export type AuthPasswordResetPayload = {
  to: string;
  resetUrl: string;
  idempotencyKey: string;
};

export type AuthMfaOtpPayload = {
  to: string;
  otp: string;
  expiresMinutes: number;
  idempotencyKey: string;
};

export type PaperWithdrawnPayload = {
  to: string;
  audience: 'author' | 'organizer';
  paperId: string;
  paperTitle: string;
  submissionNumber?: string | null;
  conferenceName: string;
  conferenceId: string;
  organizationId: string;
  reason: string;
  actorName?: string;
  refundNeeded?: boolean;
  idempotencyKey: string;
};

export type PaperSubmittedPayload = {
  to: string;
  paperId: string;
  paperTitle: string;
  conferenceName: string;
  conferenceId: string;
  organizationId: string;
  authorEmail?: string;
  authorName?: string;
  authorAffiliation?: string;
  authorList?: string;
  submissionNumber?: string | null;
  idempotencyKey: string;
};

export type ReviewerInvitationPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  conferenceName: string;
  /** The invited person's name, when they already have an account with one. */
  reviewerName?: string;
  /** For an invitation to help run the conference: the roles in words, such as "a chair". */
  roleWords?: string;
  /** Magic link URL (legacy field name retained for template compatibility). */
  declineUrl?: string;
  signupUrl: string;
  expiresAt: string;
  invitationId: string;
  idempotencyKey: string;
};

export type ReviewerAssignedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  reviewerName: string;
  conferenceName: string;
  paperTitle: string;
  roundNumber: number;
  dueAt: string;
  assignmentId: string;
  idempotencyKey: string;
};

/** One email to a reviewer who was given several papers at once. */
export type ReviewerAssignedBatchPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  reviewerName: string;
  conferenceName: string;
  papers: Array<{ title: string; submissionNumber: string | null; dueAt: string | null }>;
  idempotencyKey: string;
};

/** Tells a reviewer they were taken off a paper. */
export type ReviewerReleasedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  reviewerName: string;
  conferenceName: string;
  paperTitle: string;
  assignmentId: string;
  idempotencyKey: string;
};

export type ReviewThankYouPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  reviewerName: string;
  conferenceName: string;
  paperTitle: string;
  submissionNumber: string;
  reviewId: string;
  idempotencyKey: string;
};

export type ReviewReleasedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperTitle: string;
  paperId: string;
  roundId: string;
  idempotencyKey: string;
};

export type DecisionNotifiedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperTitle: string;
  conferenceName?: string;
  authorName?: string;
  submissionNumber?: string;
  registrationUrl?: string;
  /** Where the author can read the decision and any released reviews. */
  paperUrl?: string;
  outcomeLabel: string;
  rationaleBlock: string;
  acceptBlock: string;
  decisionId: string;
  idempotencyKey: string;
};

export type PaymentCapturedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperTitle: string;
  amountFormatted: string;
  transactionId: string;
  registrationUrl: string;
  paymentId: string;
  idempotencyKey: string;
};

export type RegistrationVerificationApprovedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperId: string;
  paperTitle: string;
  verificationId: string;
  idempotencyKey: string;
};

export type RegistrationClarificationPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperId: string;
  paperTitle: string;
  note: string;
  verificationId: string;
  idempotencyKey: string;
};

/** The student rate was refused and no further payment is being asked for by this email. */
export type RegistrationStudentRateRejectedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperId: string;
  paperTitle: string;
  reason: string;
  /** True when the payment already made covers the regular fee. */
  paidInFull: boolean;
  verificationId: string;
  idempotencyKey: string;
};

export type RegistrationAdditionalPaymentPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperId: string;
  paperTitle: string;
  /** Why the student rate was refused. */
  reason: string;
  /** The difference still owed, not the whole fee. */
  amountFormatted: string;
  /** ISO time the remaining amount must be paid by. */
  deadlineAt: string;
  registrationId: string;
  idempotencyKey: string;
};

export type RegistrationDiscardedPayload = {
  to: string;
  conferenceId: string;
  organizationId: string;
  paperId: string;
  paperTitle: string;
  registrationId: string;
  idempotencyKey: string;
};
