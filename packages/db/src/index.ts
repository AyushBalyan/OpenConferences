import { PrismaClient, Prisma } from '@prisma/client';
import { currentRequestMetrics } from './request-metrics.js';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  dbRoleAsserted?: boolean;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    // SQL parameters may contain API credential digests. Never log queries.
    log: [],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export type TenantContext = {
  userId?: string;
  organizationId?: string;
  conferenceId?: string;
};

type TransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

async function applyTenantGucs(tx: TransactionClient, ctx: TenantContext): Promise<void> {
  // Transaction-local context only — no app.bypass_rls escape hatch.
  // Policies bind membership plus optional/required route tenant IDs.
  const statements: Prisma.Sql[] = [
    ctx.userId
      ? Prisma.sql`SELECT set_config('app.current_user_id', ${ctx.userId}, true)`
      : Prisma.sql`SELECT set_config('app.current_user_id', '', true)`,
    ctx.organizationId
      ? Prisma.sql`SELECT set_config('app.current_org_id', ${ctx.organizationId}, true)`
      : Prisma.sql`SELECT set_config('app.current_org_id', '', true)`,
    ctx.conferenceId
      ? Prisma.sql`SELECT set_config('app.current_conference_id', ${ctx.conferenceId}, true)`
      : Prisma.sql`SELECT set_config('app.current_conference_id', '', true)`,
  ];

  for (const statement of statements) {
    await tx.$executeRaw(statement);
  }
}

/**
 * Reject production/runtime connections that still use a BYPASSRLS or superuser role.
 * Migrations/seed may use the owner role intentionally (skip via SKIP_DB_ROLE_CHECK=true).
 */
export async function assertSafeDatabaseRole(client: PrismaClient = prisma): Promise<void> {
  if (process.env.SKIP_DB_ROLE_CHECK === 'true') {
    return;
  }
  if (process.env.NODE_ENV !== 'production' && process.env.ENFORCE_DB_ROLE_CHECK !== 'true') {
    return;
  }
  if (globalForPrisma.dbRoleAsserted) {
    return;
  }

  const rows = await client.$queryRaw<
    Array<{ current_user: string; rolsuper: boolean; rolbypassrls: boolean }>
  >`
    SELECT
      current_user,
      r.rolsuper,
      r.rolbypassrls
    FROM pg_roles r
    WHERE r.rolname = current_user
  `;

  const row = rows[0];
  if (!row) {
    throw new Error('Unable to resolve current database role');
  }
  if (row.rolsuper || row.rolbypassrls) {
    throw new Error(
      `Unsafe database role "${row.current_user}" (super=${row.rolsuper}, bypassrls=${row.rolbypassrls}). ` +
        'Use openconferences_api / openconferences_worker (NOBYPASSRLS) for API/worker runtime.',
    );
  }

  globalForPrisma.dbRoleAsserted = true;
}

/**
 * Run callback inside a transaction with tenant GUCs set (§18.4).
 * All tenant-scoped reads/writes should use this helper.
 */
export async function withTenantContext<T>(
  ctx: TenantContext,
  fn: (tx: TransactionClient) => Promise<T>,
  options?: {
    isolationLevel?: Prisma.TransactionIsolationLevel;
    timeout?: number;
    readOnly?: boolean;
  },
): Promise<T> {
  // Timings for the request's Server-Timing header. Nothing about the queries is recorded.
  const metrics = currentRequestMetrics();
  const asked = metrics ? performance.now() : 0;
  let began = 0;
  try {
    return await prisma.$transaction(async (tx) => {
      if (metrics) {
        began = performance.now();
        metrics.transactions += 1;
        metrics.waitMs += began - asked;
      }
      if (options?.readOnly) {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '3s'`;
      }
      await applyTenantGucs(tx, ctx);
      return fn(tx);
    }, options);
  } finally {
    if (metrics && began) metrics.dbMs += performance.now() - began;
  }
}

export { PrismaClient, Prisma };
export { currentRequestMetrics, runWithRequestMetrics } from './request-metrics.js';
export type { RequestMetrics } from './request-metrics.js';
export { generateId } from './id.js';
export { conferenceCodePrefix, generateSubmissionNumber } from './submission-number.js';
export { rollupOutreachCampaignCounts } from './outreach-rollup.js';
export { syncPlatformNotificationTemplates } from './sync-notification-templates.js';
export { PLATFORM_NOTIFICATION_TEMPLATES } from './notification-templates.js';
export {
  emailValue,
  escapeEmailHtml,
  formatEmailDate,
  nameWithoutTitle,
  renderEmailTemplate,
} from './email-render.js';
export type { EmailRenderMode } from './email-render.js';
export type { PlatformNotificationTemplate } from './notification-templates.js';
export { syncPlatformOutreachTemplates } from './sync-outreach-templates.js';
export { PLATFORM_OUTREACH_TEMPLATES } from './outreach-templates.js';
export type { PlatformOutreachTemplate } from './outreach-templates.js';
export { applyScanResult, applyScanResultInTransaction } from './scan.js';
export { mailDisclaimer, withMailDisclaimer } from './mail-disclaimer.js';
export type { ApplyScanResultInput } from './scan.js';
export type {
  RoleKind,
  MembershipScope,
  ConferenceStatus,
  BlindingMode,
  PaperStatus,
  VersionKind,
  FileScanStatus,
  BidValue,
  CoiType,
  CoiSource,
  ReviewVisibility,
  InvitationStatus,
  AssignmentStatus,
  Recommendation,
  Organization,
  Conference,
  Track,
  Membership,
  Paper,
  Authorship,
  PaperVersion,
  FileAsset,
  ReviewRound,
  ReviewerInvitation,
  Bid,
  ConflictOfInterest,
  ReviewerAssignment,
  Review,
  Rebuttal,
  Decision,
  DecisionOutcome,
  FeeAudience,
  FeeTiming,
  PaymentStatus,
  PaymentKind,
  RegistrationStatus,
  VerificationStatus,
  Registration,
  Payment,
  Invoice,
  StudentVerification,
  InvoiceCounter,
  NotificationStatus,
  NotificationTemplate,
  NotificationLog,
  EmailSuppression,
  OutreachCampaignType,
  OutreachCampaignStatus,
  OutreachRecipientStatus,
  OutreachTemplate,
  OutreachCampaign,
  OutreachRecipient,
  OutreachWebhookEvent,
} from '@prisma/client';
export {
  prismaQueueAdapter,
  validateDigestTargets,
  renderReviewerDigest,
} from './reviewer-digest.js';

export { pruneIntegrationAccessLogs } from './integration-retention.js';
export { drawRegistrationInvoice, registrationInvoiceDetails } from './invoice-layout.js';
export type { RegistrationInvoiceDetails, InvoiceCanvas } from './invoice-layout.js';

export {
  reserveRegistrationInvoiceNumber,
  invoiceConferencePrefix,
  invoiceIssueDate,
} from './invoice-number.js';
export {
  sealInvitationMail,
  openInvitationMail,
  isProtectedInvitationMail,
  INVITATION_BATCH_JOB,
  invitationTokenHash,
  invitationTokenMatches,
  sealInvitationData,
  openInvitationData,
  newInvitationSecret,
  recoverInvitationToken,
  declineInvitationToken,
  validDeclineToken,
  invitationLifecycle,
  recordInvitationChange,
} from './reviewer-invitations.js';
export { processInvitationBatchChunk } from './reviewer-invitation-batches.js';
export type { InvitationBatchResult } from './reviewer-invitation-batches.js';
