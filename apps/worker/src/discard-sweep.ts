import { operational } from './activity.js';
import type PgBoss from 'pg-boss';
import { getConfig } from '@openconferences/config/env';
import { generateId, withTenantContext } from '@openconferences/db';
import {
  isModuleOn,
  resolveConferenceSettings,
  type DiscardSweepJobPayload,
} from '@openconferences/schemas';
import { enqueueDirect } from './reminder-sweep.js';

const DAY_MS = 86_400_000;

type PaymentRow = { status: string; kind: string; amountMinor: number };

/** Money kept: captured payments less completed refunds. */
export function netPaidMinor(payments: readonly PaymentRow[]): number {
  let net = 0;
  for (const payment of payments) {
    if (payment.status === 'CAPTURED' && payment.kind !== 'REFUND') net += payment.amountMinor;
    if (
      payment.kind === 'REFUND' &&
      (payment.status === 'REFUNDED' || payment.status === 'PARTIALLY_REFUNDED')
    ) {
      net -= payment.amountMinor;
    }
  }
  return net;
}

/** Days after the deadline before an unpaid balance counts as overdue. */
export function graceDaysFor(settings: unknown, deploymentDefault: number): number {
  const resolved = resolveConferenceSettings(settings);
  return resolved.overridden.includes('registration.graceDays')
    ? resolved.settings['registration.graceDays']
    : deploymentDefault;
}

/**
 * The moment a registration becomes overdue, or null when it is paid. A
 * registration that owes a top-up has its own grace period; otherwise the
 * conference's grace days run from the deadline.
 */
export function overdueFrom(
  registration: {
    status: string;
    amountDueMinor: number;
    deadlineAt: Date;
    additionalGraceUntil: Date | null;
  },
  netMinor: number,
  graceDays: number,
): Date | null {
  if (registration.amountDueMinor > 0 && netMinor >= registration.amountDueMinor) return null;
  if (registration.status === 'ADDITIONAL_PAYMENT_REQUIRED' && registration.additionalGraceUntil) {
    return registration.additionalGraceUntil;
  }
  return new Date(registration.deadlineAt.getTime() + graceDays * DAY_MS);
}

/**
 * The one non-payment sweep. It runs every day, and only for conferences
 * that take registrations.
 *
 * A registration still unpaid after its deadline and grace period is marked
 * overdue. Only where the conference has switched on
 * `registration.withdrawUnpaidPapers` is the registration discarded, the paper
 * withdrawn and the author told. Payments are never touched.
 */
export async function processDiscardSweepJob(
  boss: PgBoss,
  payload: DiscardSweepJobPayload,
  now = new Date(),
): Promise<{ flagged: number; withdrawn: number }> {
  const config = getConfig();
  const conferences = await withTenantContext({}, (tx) =>
    tx.conference.findMany({
      where: {
        ...operational,
        modules: { has: 'registration' },
        ...(payload.conferenceId ? { id: payload.conferenceId } : {}),
      },
      select: { id: true, organizationId: true, name: true, settings: true, modules: true },
    }),
  );

  let flagged = 0;
  let withdrawn = 0;

  for (const conference of conferences) {
    if (!isModuleOn(conference.modules, 'registration')) continue;
    const settings = resolveConferenceSettings(conference.settings).settings;
    const withdraw = settings['registration.withdrawUnpaidPapers'];
    const graceDays = graceDaysFor(conference.settings, config.billing.additionalGraceDays);

    const registrations = await withTenantContext({}, (tx) =>
      tx.registration.findMany({
        where: {
          conferenceId: conference.id,
          status: { in: ['PENDING', 'AWAITING_VERIFICATION', 'ADDITIONAL_PAYMENT_REQUIRED'] },
          deadlineAt: { lt: now },
          ...(withdraw ? {} : { overdueAt: null }),
        },
        include: {
          payments: { select: { status: true, kind: true, amountMinor: true } },
          paper: {
            select: {
              title: true,
              authorships: {
                where: { isCorresponding: true },
                select: { email: true },
                take: 1,
              },
            },
          },
        },
      }),
    );

    for (const registration of registrations) {
      const from = overdueFrom(registration, netPaidMinor(registration.payments), graceDays);
      if (!from || from >= now) continue;

      if (!withdraw) {
        // Flag only. The version check keeps a payment that landed meanwhile safe.
        const { count } = await withTenantContext({}, (tx) =>
          tx.registration.updateMany({
            where: { id: registration.id, version: registration.version, overdueAt: null },
            data: { overdueAt: now },
          }),
        );
        flagged += count;
        continue;
      }

      const done = await withTenantContext({}, async (tx) => {
        const { count } = await tx.registration.updateMany({
          where: { id: registration.id, version: registration.version },
          data: {
            status: 'DISCARDED_NONPAYMENT',
            overdueAt: registration.overdueAt ?? now,
            version: { increment: 1 },
          },
        });
        if (count === 0) return false;
        await tx.paper.update({
          where: { id: registration.paperId },
          data: { status: 'WITHDRAWN_NONPAYMENT', version: { increment: 1 } },
        });
        await tx.auditLog.create({
          data: {
            id: generateId(),
            organizationId: registration.organizationId,
            conferenceId: registration.conferenceId,
            action: 'registration.discarded_nonpayment',
            entity: 'Registration',
            entityId: registration.id,
            diff: { paperId: registration.paperId },
          },
        });
        return true;
      });
      if (!done) continue;
      withdrawn += 1;

      const to = registration.paper.authorships[0]?.email;
      if (to) {
        const webUrl = config.webUrl.replace(/\/$/, '');
        await enqueueDirect(boss, {
          templateKey: 'registration.discarded',
          to,
          context: {
            paperTitle: registration.paper.title,
            conferenceName: conference.name,
            paperUrl: `${webUrl}/c/${conference.id}/papers/${registration.paperId}`,
          },
          organizationId: registration.organizationId,
          conferenceId: registration.conferenceId,
          idempotencyKey: `registration-discarded-${registration.id}`,
          relatedEntity: 'Registration',
          relatedEntityId: registration.id,
        });
      }
    }
  }

  return { flagged, withdrawn };
}
