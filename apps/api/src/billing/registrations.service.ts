import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  Logger,
} from '@nestjs/common';
import type { ConferenceRecord, Prisma, Registration, RoleKind } from '@openconferences/db';
import {
  generateId,
  withTenantContext,
  conferencePhasesSelect,
  phaseClosesAt,
} from '@openconferences/db';
import type {
  CreateRegistrationInput,
  BillingFeeSchedule,
  ExtendEarlyBirdInput,
  ExtendEarlyBirdResponse,
  RegistrationListSort,
  RegistrationDetailDto,
} from '@openconferences/schemas';
import {
  paginateItems,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';
import { isModuleOn, registrationSetupProblems } from '@openconferences/schemas';
import { assertScope } from '../common/scope/assert-scope';
import { AuditService } from '../audit/audit.service';
import { ConferenceService } from '../tenancy/conference.service';
import { requireModule } from '../tenancy/conference-modules';
import { canRunConference } from '../tenancy/role-hierarchy';
import { PapersService } from '../submission/papers.service';
import { mapRegistration } from './billing.mapper';
import {
  earlyRateHasEnded,
  effectiveEarlyBirdEndsAt,
  getEarlyBirdEndsAt,
  parseFeeSchedule,
  resolveMatrixAmount,
  quoteRegistration,
  resolveTiming,
} from './fee-resolver';
import { lockRegistrationForUpdate } from './paid-state';

type RegistrationListSortOptions = {
  sort?: RegistrationListSort;
  direction?: 'asc' | 'desc';
};

type RegistrationListFilterOptions = {
  status?: Registration['status'] | 'at-risk' | 'overdue' | 'unpaid' | 'paid';
  audience?: Registration['audience'];
  search?: string;
};

/**
 * Registrations that still owe money. AWAITING_VERIFICATION is left out: it is
 * only reached once the student-rate payment has been captured.
 */
const UNPAID_STATUSES: Registration['status'][] = ['PENDING', 'ADDITIONAL_PAYMENT_REQUIRED'];
const AT_RISK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  async resolveBillingAffiliation(
    userId: string,
    registration: Registration,
  ): Promise<string | null> {
    if (registration.billingAffiliation?.trim()) return registration.billingAffiliation.trim();
    const payerId = registration.userId ?? userId;
    return withTenantContext({ userId, conferenceId: registration.conferenceId }, async (tx) => {
      const linked = await tx.authorship.findFirst({
        where: { paperId: registration.paperId, userId: payerId },
        orderBy: { order: 'asc' },
      });
      if (linked) return linked.affiliation?.trim() || null;
      const payer = await tx.user.findUnique({ where: { id: payerId }, select: { email: true } });
      if (!payer) return null;
      const legacy = await tx.authorship.findFirst({
        where: {
          paperId: registration.paperId,
          userId: null,
          email: { equals: payer.email, mode: 'insensitive' },
        },
        orderBy: { order: 'asc' },
      });
      return legacy?.affiliation?.trim() || null;
    });
  }
  constructor(
    private readonly conferences: ConferenceService,
    private readonly papers: PapersService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Opens a registration for each accepted paper, if this conference takes
   * registrations. Decisions call this and nothing else: with the module off
   * it does nothing, and a conference that is not set up yet is skipped with a
   * warning, so recording a decision never fails because of fees.
   */
  async openAfterAcceptance(
    conference: Pick<
      ConferenceRecord,
      'id' | 'organizationId' | 'modules' | 'feeSchedule' | 'phases'
    >,
    paperIds: string[],
    actorUserId?: string,
  ): Promise<{ opened: number; skipped: string[] }> {
    if (paperIds.length === 0 || !isModuleOn(conference.modules, 'registration')) {
      return { opened: 0, skipped: [] };
    }
    const problems = registrationSetupProblems({
      feeSchedule: conference.feeSchedule,
      deadline: phaseClosesAt(conference, 'REGISTRATION'),
    });
    if (problems.length > 0) {
      this.logger.warn(
        `Registration not opened for ${paperIds.length} accepted paper(s) in conference ` +
          `${conference.id}: ${problems.join('; ')}`,
      );
      return { opened: 0, skipped: problems };
    }
    for (const paperId of paperIds) {
      await this.openRegistration(conference.organizationId, conference.id, paperId, actorUserId);
    }
    return { opened: paperIds.length, skipped: [] };
  }

  async openRegistration(
    organizationId: string,
    conferenceId: string,
    paperId: string,
    actorUserId?: string,
  ): Promise<Registration> {
    const context = { userId: actorUserId, organizationId, conferenceId };
    const conference = await withTenantContext(context, async (tx) =>
      tx.conference.findFirst({
        where: { id: conferenceId },
        select: { feeSchedule: true, phases: conferencePhasesSelect },
      }),
    );

    if (!conference) {
      throw new NotFoundException('Conference not found');
    }

    const feeSchedule = parseFeeSchedule(conference.feeSchedule);
    const deadlineAt = phaseClosesAt(conference, 'REGISTRATION');
    if (!deadlineAt) throw new Error('Registration deadline is not configured');

    const existing = await withTenantContext(context, async (tx) =>
      tx.registration.findUnique({
        where: { conferenceId_paperId: { conferenceId, paperId } },
      }),
    );

    if (existing) {
      if (existing.status === 'CANCELLED') {
        // Preserve captures and locked quotes; never silently reopen a paid cancellation.
        const payments = await withTenantContext(context, (tx) =>
          tx.payment.count({
            where: {
              registrationId: existing.id,
              status: { in: ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'] },
            },
          }),
        );
        if (payments || existing.lockedTiming) {
          throw new ConflictException(
            'Cancelled checkout requires organizer reconciliation before acceptance can be released',
          );
        }
        await withTenantContext(context, (tx) =>
          tx.registration.updateMany({
            where: { id: existing.id, status: 'CANCELLED', version: existing.version },
            data: {
              status: 'PENDING',
              windowOpensAt: new Date(),
              deadlineAt,
              version: { increment: 1 },
            },
          }),
        );
        return this.loadRegistration(actorUserId!, conferenceId, paperId);
      }
      return existing;
    }

    const registration = await withTenantContext(context, async (tx) =>
      tx.registration.create({
        data: {
          id: generateId(),
          organizationId,
          conferenceId,
          paperId,
          audience: 'REGULAR',
          amountDueMinor: 0,
          currency: feeSchedule.currency,
          status: 'PENDING',
          windowOpensAt: new Date(),
          deadlineAt,
        },
      }),
    );

    await this.audit.log({
      actorUserId,
      organizationId,
      conferenceId,
      action: 'registration.opened',
      entity: 'Registration',
      entityId: registration.id,
      diff: { paperId },
    });

    return registration;
  }

  async getRegistration(
    userId: string,
    conferenceId: string,
    paperId: string,
    roles: RoleKind[],
  ): Promise<RegistrationDetailDto> {
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    requireModule(conference, 'registration');
    await this.papers.loadPaper(userId, conferenceId, paperId, roles);

    const feeSchedule = parseFeeSchedule(conference.feeSchedule);
    // An early rate fixed by an unfinished checkout ends with the early-bird date.
    const registration = await this.releaseEndedEarlyRate(
      await this.loadRegistration(userId, conferenceId, paperId),
      feeSchedule,
    );
    let paymentQuote = null;
    let paymentQuoteError: string | null = null;
    if (registration.status === 'PENDING' && !registration.lockedTiming) {
      try {
        paymentQuote = await this.quoteForPayment(userId, registration, feeSchedule);
      } catch (error) {
        paymentQuoteError =
          error instanceof Error ? error.message : 'Unable to calculate registration fee';
      }
    }

    const [payments, verifications, invoice] = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const paymentRows = await tx.payment.findMany({
          where: { registrationId: registration.id },
          orderBy: { createdAt: 'asc' },
        });

        const verificationRows = await tx.studentVerification.findMany({
          include: { fileAsset: true },
          where: { registrationId: registration.id },
          orderBy: { createdAt: 'desc' },
          take: 1,
        });

        const captured = paymentRows.find((p) => p.status === 'CAPTURED' && p.kind !== 'REFUND');
        const invoiceRow = captured
          ? await tx.invoice.findUnique({ where: { paymentId: captured.id } })
          : null;

        return [paymentRows, verificationRows, invoiceRow] as const;
      },
    );

    return {
      ...mapRegistration(registration),
      billingAffiliation: await this.resolveBillingAffiliation(userId, registration),
      paymentQuote,
      paymentQuoteError,
      payments: payments.map((p) => ({
        id: p.id,
        organizationId: p.organizationId,
        registrationId: p.registrationId,
        provider: p.provider,
        providerOrderId: p.providerOrderId,
        providerPaymentId: p.providerPaymentId,
        status: p.status,
        amountMinor: p.amountMinor,
        currency: p.currency,
        kind: p.kind,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      latestVerification: verifications[0]
        ? {
            id: verifications[0].id,
            scanStatus: verifications[0].fileAsset.scanStatus,
            organizationId: verifications[0].organizationId,
            registrationId: verifications[0].registrationId,
            fileAssetId: verifications[0].fileAssetId,
            reviewedById: verifications[0].reviewedById,
            status: verifications[0].status,
            note: verifications[0].note,
            submittedAt: verifications[0].submittedAt.toISOString(),
            reviewedAt: verifications[0].reviewedAt?.toISOString() ?? null,
            createdAt: verifications[0].createdAt.toISOString(),
            updatedAt: verifications[0].updatedAt.toISOString(),
          }
        : null,
      invoice: invoice
        ? {
            id: invoice.id,
            paymentId: invoice.paymentId,
            number: invoice.number,
            issuedAt: invoice.issuedAt.toISOString(),
          }
        : null,
      feeSchedule,
      earlyBirdEndsAt:
        effectiveEarlyBirdEndsAt(
          getEarlyBirdEndsAt(feeSchedule, null),
          registration.earlyBirdExtendedUntil,
        )?.toISOString() ?? null,
    };
  }

  async createRegistration(
    userId: string,
    conferenceId: string,
    paperId: string,
    input: CreateRegistrationInput,
    roles: RoleKind[],
  ) {
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    requireModule(conference, 'registration');
    if (input.audience === 'STUDENT') requireModule(conference, 'studentRate');
    const paper = await this.papers.loadPaper(userId, conferenceId, paperId, roles);

    await this.assertPaperAccepted(paper.id, conferenceId, userId);

    const registration = await this.loadRegistration(userId, conferenceId, paperId);

    const billingFields = [
      'billingAffiliation',
      'billingName',
      'billingEmail',
      'billingAddress',
      'billingTaxId',
    ] as const;
    // Legacy checkouts may fill missing invoice details, but cannot overwrite
    // the saved snapshot or change the category/country that determined the fee.
    const missingBillingOnly = (row: Registration) =>
      ['PENDING', 'ADDITIONAL_PAYMENT_REQUIRED'].includes(row.status) &&
      (!row.userId || row.userId === userId) &&
      billingFields.some((field) => !row[field]?.trim() && Boolean(input[field]?.trim())) &&
      billingFields.every(
        (field) =>
          input[field] === undefined ||
          !row[field]?.trim() ||
          input[field]?.trim() === row[field]?.trim(),
      ) &&
      input.audience === row.audience &&
      (!input.billingCountry || input.billingCountry === row.billingCountry);
    if (
      (registration.status !== 'PENDING' || registration.lockedTiming) &&
      !missingBillingOnly(registration)
    ) {
      throw new ConflictException('Registration details cannot be changed after checkout begins');
    }

    const billingAffiliation =
      input.billingAffiliation ?? (await this.resolveBillingAffiliation(userId, registration));
    if (!billingAffiliation)
      throw new UnprocessableEntityException(
        'Enter your affiliation for the invoice before payment.',
      );

    const updated = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const current = await lockRegistrationForUpdate(tx, registration.id);

        if (!current) {
          throw new NotFoundException('Registration not found');
        }
        const lockedDetails = current.status !== 'PENDING' || Boolean(current.lockedTiming);
        if (lockedDetails && !missingBillingOnly(current)) {
          throw new ConflictException(
            'Registration details cannot be changed after checkout begins',
          );
        }

        return tx.registration.update({
          where: { id: current.id },
          data: {
            ...(!lockedDetails
              ? {
                  audience: input.audience,
                  ...(input.billingCountry ? { billingCountry: input.billingCountry } : {}),
                }
              : {}),
            billingAffiliation:
              lockedDetails && current.billingAffiliation?.trim()
                ? current.billingAffiliation
                : billingAffiliation,
            ...(input.billingName !== undefined ? { billingName: input.billingName } : {}),
            ...(input.billingEmail !== undefined
              ? { billingEmail: input.billingEmail || null }
              : {}),
            ...(input.billingAddress !== undefined ? { billingAddress: input.billingAddress } : {}),
            ...(input.billingTaxId !== undefined
              ? { billingTaxId: input.billingTaxId || null }
              : {}),
            version: { increment: 1 },
          },
        });
      },
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'registration.audience_selected',
      entity: 'Registration',
      entityId: updated.id,
      diff: { audience: input.audience },
    });

    return mapRegistration(updated);
  }

  async listRegistrations(
    userId: string,
    conferenceId: string,
    roles: RoleKind[],
    options: CursorPaginationOptions &
      RegistrationListFilterOptions &
      RegistrationListSortOptions = {},
    /** A reader that may not change anything, such as an integration key, sets this. */
    readOnly = false,
  ) {
    if (!canRunConference(roles)) {
      throw new ForbiddenException('Insufficient permissions to list registrations');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    requireModule(conference, 'registration');
    const limit = resolveLimit(options.limit);
    const now = new Date();

    // Early rates whose date has passed are ended before the list is read, so
    // an organiser never sees an early amount that can no longer be paid.
    if (!readOnly) {
      const feeSchedule = parseFeeSchedule(conference.feeSchedule);
      const heldEarly = await withTenantContext(
        { userId, conferenceId, organizationId: conference.organizationId },
        async (tx) =>
          tx.registration.findMany({
            where: { conferenceId, status: 'PENDING', lockedTiming: 'EARLY' },
          }),
      );
      for (const held of heldEarly) await this.releaseEndedEarlyRate(held, feeSchedule, now);
    }

    const { rows, summary } = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        // The order is resolved on ids first, then one page of rows is loaded. A plain
        // database cursor loses rows when the sorted column is empty for some of them.
        const ordered = await tx.registration.findMany({
          where: {
            conferenceId,
            ...this.buildRegistrationListFilters(options, now),
          },
          select: { id: true },
          orderBy: this.registrationListOrder(options),
        });
        const start = options.cursor
          ? ordered.findIndex((row) => row.id === options.cursor) + 1
          : 0;
        const pageIds = ordered.slice(start, start + limit + 1).map((row) => row.id);
        const loaded = await tx.registration.findMany({
          where: { id: { in: pageIds }, conferenceId },
          include: {
            paper: { select: { title: true, submittedAt: true, submissionNumber: true } },
          },
        });
        const byId = new Map(loaded.map((row) => [row.id, row]));
        const rows = pageIds.flatMap((id) => byId.get(id) ?? []);
        // Counts describe the whole conference, so they are only needed once per list.
        if (options.cursor) return { rows, summary: undefined };
        const count = (status?: RegistrationListFilterOptions['status']) =>
          tx.registration.count({
            where: { conferenceId, ...this.buildRegistrationListFilters({ status }, now) },
          });
        const [total, paid, awaitingVerification, unpaid, overdue, atRisk] = await Promise.all([
          count(),
          count('paid'),
          count('AWAITING_VERIFICATION'),
          count('unpaid'),
          count('overdue'),
          count('at-risk'),
        ]);
        return { rows, summary: { total, paid, awaitingVerification, unpaid, overdue, atRisk } };
      },
    );

    const page = paginateItems(rows, limit, (row) => row.id);

    return {
      data: page.data.map((row) => ({
        ...mapRegistration(row),
        paperTitle: row.paper.title,
        paperSubmittedAt: row.paper.submittedAt?.toISOString() ?? null,
        submissionNumber: row.paper.submissionNumber,
      })),
      nextCursor: page.nextCursor,
      ...(summary
        ? {
            summary,
            earlyBirdEndsAt:
              this.conferenceEarlyBirdEndsAt(conference.feeSchedule)?.toISOString() ?? null,
          }
        : {}),
    };
  }

  async loadRegistrationForPayment(
    userId: string,
    conferenceId: string,
    paperId: string,
    roles: RoleKind[],
  ): Promise<Registration> {
    const paper = await this.papers.loadPaper(userId, conferenceId, paperId, roles);
    if (
      paper.submittedById !== userId &&
      !paper.authorships.some((author) => author.userId === userId)
    ) {
      throw new ForbiddenException('Only a paper author can pay for registration');
    }
    await this.assertPaperAccepted(paperId, conferenceId, userId);
    return this.loadRegistration(userId, conferenceId, paperId);
  }

  /**
   * Ends an early rate that was fixed on an unpaid registration once its
   * early-bird date has passed. Opening a checkout before the date fixes the
   * early amount; without this, that amount would stay payable until the
   * payment deadline. The unfinished checkout is dropped and the price is
   * worked out afresh the next time payment is started, at the regular rate.
   *
   * A registration with money already received is left alone here: a payment
   * that completes after the date is handled when it is recorded.
   */
  async releaseEndedEarlyRate(
    registration: Registration,
    feeSchedule: BillingFeeSchedule,
    now: Date = new Date(),
  ): Promise<Registration> {
    const ended = (row: Registration) =>
      row.status === 'PENDING' &&
      row.lockedTiming === 'EARLY' &&
      earlyRateHasEnded(feeSchedule, row.earlyBirdExtendedUntil, now);
    if (!ended(registration)) return registration;

    const released = await withTenantContext(
      {
        userId: registration.userId ?? undefined,
        conferenceId: registration.conferenceId,
        organizationId: registration.organizationId,
      },
      async (tx) => {
        const current = await lockRegistrationForUpdate(tx, registration.id);
        if (!current || !ended(current)) return null;
        const received = await tx.payment.count({
          where: {
            registrationId: current.id,
            status: { in: ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'] },
          },
        });
        if (received) return null;
        await tx.payment.updateMany({
          where: { registrationId: current.id, status: 'CREATED' },
          data: { status: 'FAILED' },
        });
        return tx.registration.update({
          where: { id: current.id },
          data: {
            lockedTiming: null,
            amountDueMinor: 0,
            regularAmountDueMinor: null,
            isAdditionalPaper: false,
            version: { increment: 1 },
          },
        });
      },
    );
    if (!released) return this.loadRegistrationById(registration);

    await this.audit.log({
      actorUserId: null,
      organizationId: released.organizationId,
      conferenceId: released.conferenceId,
      action: 'registration.early_rate_ended',
      entity: 'Registration',
      entityId: released.id,
      diff: { earlyBirdExtendedUntil: released.earlyBirdExtendedUntil?.toISOString() ?? null },
    });
    return released;
  }

  /** The registration as it is now, after another request may have changed it. */
  private async loadRegistrationById(registration: Registration): Promise<Registration> {
    const current = await withTenantContext(
      {
        userId: registration.userId ?? undefined,
        conferenceId: registration.conferenceId,
        organizationId: registration.organizationId,
      },
      async (tx) => tx.registration.findUnique({ where: { id: registration.id } }),
    );
    return current ?? registration;
  }

  async quoteForPayment(
    userId: string,
    registration: Registration,
    feeSchedule: BillingFeeSchedule,
    /** The moment the price is for. A payment recorded later is priced at when it was made. */
    at: Date = new Date(),
  ) {
    const bases = await withTenantContext(
      { userId, conferenceId: registration.conferenceId },
      async (tx) =>
        tx.registration.findMany({
          where: {
            conferenceId: registration.conferenceId,
            userId,
            id: { not: registration.id },
            isAdditionalPaper: false,
            status: { in: ['PAID', 'AWAITING_VERIFICATION'] },
          },
          include: { payments: true },
        }),
    );
    // Require actual captured funds, not merely an organizer-set status.
    const hasPaidBasePaper = bases.some((base) => {
      const net = base.payments.reduce((sum, payment) => {
        if (
          payment.kind === 'REFUND' &&
          ['REFUNDED', 'PARTIALLY_REFUNDED'].includes(payment.status)
        )
          return sum - payment.amountMinor;
        if (payment.kind !== 'REFUND' && payment.status === 'CAPTURED')
          return sum + payment.amountMinor;
        return sum;
      }, 0);
      return base.amountDueMinor > 0 && net >= base.amountDueMinor;
    });
    return quoteRegistration(
      feeSchedule,
      registration.audience,
      registration.billingCountry,
      hasPaidBasePaper,
      at,
      registration.earlyBirdExtendedUntil,
    );
  }

  async loadRegistration(
    userId: string,
    conferenceId: string,
    paperId: string,
  ): Promise<Registration> {
    const registration = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.registration.findFirst({
        where: { paperId, conferenceId },
      }),
    );

    if (!registration) {
      throw new NotFoundException('Registration not found');
    }

    assertScope(registration, { conferenceId });
    return registration;
  }

  resolveAmountDue(
    feeSchedule: BillingFeeSchedule,
    audience: Registration['audience'],
    lockedTiming: Registration['lockedTiming'],
    capturedAt: Date,
    conferenceRegistrationDueAt: Date | null,
    earlyBirdExtendedUntil: Date | null = null,
  ): { amountDueMinor: number; lockedTiming: Registration['lockedTiming'] } {
    const earlyBirdEndsAt = effectiveEarlyBirdEndsAt(
      getEarlyBirdEndsAt(feeSchedule, conferenceRegistrationDueAt),
      earlyBirdExtendedUntil,
    );
    const timing = lockedTiming ?? resolveTiming(capturedAt, earlyBirdEndsAt);

    return {
      lockedTiming: timing,
      amountDueMinor: resolveMatrixAmount(feeSchedule, audience, timing!),
    };
  }

  async extendDeadline(
    userId: string,
    conferenceId: string,
    registrationId: string,
    deadlineAt: string,
    version: number,
    roles: RoleKind[],
  ) {
    if (!canRunConference(roles)) {
      throw new ForbiddenException('Insufficient permissions to extend deadline');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    requireModule(conference, 'registration');

    const updated = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const registration = await tx.registration.findFirst({
          where: { id: registrationId, conferenceId },
        });

        if (!registration) {
          throw new NotFoundException('Registration not found');
        }

        if (registration.version !== version) {
          throw new ConflictException('Registration was modified by another request');
        }

        return tx.registration.update({
          where: { id: registrationId },
          data: {
            deadlineAt: new Date(deadlineAt),
            additionalGraceUntil: null,
            version: { increment: 1 },
          },
        });
      },
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'registration.deadline_extended',
      entity: 'Registration',
      entityId: registrationId,
      diff: { deadlineAt },
    });

    return {
      registration: mapRegistration(updated),
      message: 'Registration deadline extended',
    };
  }

  /** Rows with no value for the sorted column always come last; ties fall back to newest. */
  private registrationListOrder(
    options: RegistrationListSortOptions,
  ): Prisma.RegistrationOrderByWithRelationInput[] {
    const sort = options.sort ?? 'opened';
    const direction = options.direction ?? (sort === 'paper' ? 'asc' : 'desc');
    const nullable = { sort: direction, nulls: 'last' as const };
    const primary: Record<RegistrationListSort, Prisma.RegistrationOrderByWithRelationInput> = {
      opened: { createdAt: direction },
      paper: { paper: { title: direction } },
      submitted: { paper: { submittedAt: nullable } },
      registered: { registeredAt: nullable },
      amount: { amountDueMinor: direction },
      deadline: { deadlineAt: direction },
    };
    return [
      primary[sort],
      ...(sort === 'opened' ? [] : [{ createdAt: 'desc' as const }]),
      { id: 'asc' },
    ];
  }

  /** The list must still load for a conference whose fees are not set up yet. */
  private conferenceEarlyBirdEndsAt(rawFeeSchedule: unknown): Date | null {
    try {
      return getEarlyBirdEndsAt(parseFeeSchedule(rawFeeSchedule), null);
    } catch {
      return null;
    }
  }

  /**
   * Give selected papers their own early-bird cut-off, for papers accepted after
   * the conference's had passed. Only registrations that have not been paid can
   * change; the rest are reported back untouched.
   */
  async extendEarlyBird(
    userId: string,
    conferenceId: string,
    input: ExtendEarlyBirdInput,
    roles: RoleKind[],
  ): Promise<ExtendEarlyBirdResponse> {
    if (!canRunConference(roles)) {
      throw new ForbiddenException('Insufficient permissions to extend the early-bird rate');
    }
    const until = input.earlyBirdEndsAt ? new Date(input.earlyBirdEndsAt) : null;
    if (until && until <= new Date()) {
      throw new BadRequestException('Choose an early-bird date in the future');
    }
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    requireModule(conference, 'registration');
    const registrationIds = [...new Set(input.registrationIds)];

    const result = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const updated: Registration[] = [];
        const skipped: ExtendEarlyBirdResponse['skipped'] = [];
        for (const registrationId of registrationIds) {
          const current = await lockRegistrationForUpdate(tx, registrationId);
          if (!current || current.conferenceId !== conferenceId) {
            skipped.push({ registrationId, reason: 'Registration not found' });
            continue;
          }
          if (current.status !== 'PENDING') {
            skipped.push({ registrationId, reason: 'Already paid or no longer payable' });
            continue;
          }
          const captured = await tx.payment.count({
            where: {
              registrationId,
              status: { in: ['CAPTURED', 'REFUNDED', 'PARTIALLY_REFUNDED'] },
            },
          });
          if (captured) {
            skipped.push({ registrationId, reason: 'A payment has already been received' });
            continue;
          }
          // An author who opened checkout after the cut-off had the regular fee
          // fixed. Drop that unpaid checkout so the next one is priced afresh.
          const repriced = Boolean(until) && current.lockedTiming === 'REGULAR';
          if (repriced) {
            await tx.payment.updateMany({
              where: { registrationId, status: 'CREATED' },
              data: { status: 'FAILED' },
            });
          }
          updated.push(
            await tx.registration.update({
              where: { id: registrationId },
              data: {
                earlyBirdExtendedUntil: until,
                ...(repriced
                  ? {
                      lockedTiming: null,
                      amountDueMinor: 0,
                      regularAmountDueMinor: null,
                      isAdditionalPaper: false,
                    }
                  : {}),
                version: { increment: 1 },
              },
            }),
          );
        }
        return { updated, skipped };
      },
      { timeout: 30000 },
    );

    for (const registration of result.updated) {
      await this.audit.log({
        actorUserId: userId,
        organizationId: conference.organizationId,
        conferenceId,
        action: until ? 'registration.early_bird_extended' : 'registration.early_bird_reset',
        entity: 'Registration',
        entityId: registration.id,
        diff: { earlyBirdExtendedUntil: until?.toISOString() ?? null },
      });
    }

    return { updated: result.updated.map((row) => row.id), skipped: result.skipped };
  }

  /**
   * The grouped statuses use the same definitions as conference analytics, so a
   * count on the analytics page opens a list of the same length.
   */
  private buildRegistrationListFilters(
    options: RegistrationListFilterOptions,
    now: Date,
  ): Prisma.RegistrationWhereInput {
    const filters: Prisma.RegistrationWhereInput = {};

    if (options.audience) {
      filters.audience = options.audience;
    }

    if (options.status === 'paid') {
      filters.status = 'PAID';
    } else if (options.status === 'unpaid') {
      filters.status = { in: UNPAID_STATUSES };
    } else if (options.status === 'overdue') {
      filters.status = { in: UNPAID_STATUSES };
      filters.deadlineAt = { lt: now };
    } else if (options.status === 'at-risk') {
      filters.status = { in: UNPAID_STATUSES };
      filters.deadlineAt = { gte: now, lte: new Date(now.getTime() + AT_RISK_WINDOW_MS) };
    } else if (options.status) {
      filters.status = options.status;
    }

    const search = options.search?.trim();
    if (search) {
      // Prisma passes the term into ILIKE as-is, so its wildcards are escaped to match literally.
      const contains = {
        contains: search.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive' as const,
      };
      filters.OR = [
        { paper: { title: contains } },
        { paper: { submissionNumber: contains } },
        { billingName: contains },
        { billingEmail: contains },
      ];
    }

    return filters;
  }

  private async assertPaperAccepted(paperId: string, conferenceId: string, userId: string) {
    const [decision, paper] = await withTenantContext({ userId, conferenceId }, async (tx) =>
      Promise.all([
        tx.decision.findFirst({
          where: { paperId, conferenceId },
          orderBy: [{ round: { roundNumber: 'desc' } }, { createdAt: 'desc' }],
        }),
        tx.paper.findFirst({ where: { id: paperId, conferenceId }, select: { status: true } }),
      ]),
    );

    if (
      decision?.outcome !== 'ACCEPT' ||
      !decision.notifiedAt ||
      !paper ||
      !['DECISION_MADE', 'CAMERA_READY'].includes(paper.status)
    ) {
      throw new UnprocessableEntityException('Registration is only available for accepted papers');
    }
  }
}
