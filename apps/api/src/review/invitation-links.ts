import {
  declineInvitationToken,
  invitationLifecycle,
  invitationTokenHash,
  invitationTokenMatches,
  recoverInvitationToken,
  withTenantContext,
} from '@openconferences/db';
import { getConfig } from '@openconferences/config/env';
import type { Prisma } from '@openconferences/db';

/**
 * The longest any invitation can last, in days: the top of the range a
 * conference may choose (decision D20). The emailed sign-in link is given this
 * life, and `invitationLinkProblem` refuses it as soon as its own invitation
 * has expired, so the link never outlives or dies before its invitation.
 */
export const INVITATION_LIFETIME_MAX_DAYS = 30;

export type InvitationLinkProblem =
  'INVITATION_EXPIRED' | 'INVITATION_REVOKED' | 'INVITATION_DECLINED' | 'INVITATION_NOT_FOUND';

/**
 * Why the invitation behind a token can no longer be used, or null when it
 * can. An accepted invitation is not a problem: its owner may sign in again.
 */
export async function invitationLinkProblem(token: string): Promise<InvitationLinkProblem | null> {
  const row = await withTenantContext({}, async (tx) =>
    tx.reviewerInvitation.findFirst({
      where: { OR: [{ token }, { token: invitationTokenHash(token) }] },
      select: { token: true, status: true, expiresAt: true, revokedAt: true, sentAt: true },
    }),
  );
  if (!row || !invitationTokenMatches(row, token)) return 'INVITATION_NOT_FOUND';
  const state = invitationLifecycle(row);
  if (state === 'EXPIRED') return 'INVITATION_EXPIRED';
  if (state === 'REVOKED') return 'INVITATION_REVOKED';
  if (state === 'DECLINED') return 'INVITATION_DECLINED';
  return null;
}
export function reviewerInvitationUrl(token: string): string {
  // Email-bound invitation only; acceptance still requires signing in as the invited address.
  const url = new URL('/sign-in', getConfig().webUrl);
  url.searchParams.set('reviewerInvite', token);
  return url.toString();
}
export async function lockInvitationEmails(
  tx: Prisma.TransactionClient,
  conferenceId: string,
  emails: string[],
) {
  // A deterministic order also makes overlapping batches safe across different integrations.
  for (const email of [...new Set(emails)].sort())
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reviewer-invite:${conferenceId}:${email}`},0))::text`;
}

export function invitationLinks(row: {
  id: string;
  token: string;
  tokenCiphertext?: string | null;
}) {
  const token = recoverInvitationToken(row, getConfig().auth.secret);
  const decline = new URL('/reviewer-invite/decline', getConfig().webUrl);
  decline.hash = new URLSearchParams({
    token: declineInvitationToken(row, getConfig().auth.secret),
  }).toString();
  return { invitationUrl: reviewerInvitationUrl(token), declineUrl: decline.toString() };
}
