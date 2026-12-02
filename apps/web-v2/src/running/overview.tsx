'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Badge,
  Illustration,
  Message,
  OverviewHeader,
  SectionCard,
  SelectField,
} from '@/components';
import { api, expectStatus } from '@/lib/browser-api';
import { phaseName, phaseStates } from '@/lib/phases';
import { money } from '@/lib/registration';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { RUNS_CONFERENCE } from '@/shell/nav';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

const OUTCOME_WORDS: Record<string, string> = {
  ACCEPT: 'Accepted',
  REJECT: 'Not accepted',
  MINOR_REVISION: 'Minor revision',
  MAJOR_REVISION: 'Major revision',
};

/** One thing that needs somebody's attention, as a link to where it is handled. */
function Attention({
  count,
  label,
  href,
  detail,
}: {
  count: number;
  label: string;
  href: string;
  detail?: string;
}) {
  return (
    <Link href={href} className={styles.attention}>
      <span className={styles.attentionCount}>{count}</span>
      <span>
        <span className={flow.strong}>{label}</span>
        {detail ? <span className={styles.attentionDetail}>{detail}</span> : null}
      </span>
    </Link>
  );
}

function Figure({ value, label }: { value: string | number; label: string }) {
  return (
    <div className={flow.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * Overview: where the conference is in its phases, what needs attention, and
 * the review figures. This is where everyone who runs reviews lands.
 */
export function Overview() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const base = `/c/${conference.id}`;
  const loaded = useLoad(async () => {
    const params = { conferenceId: conference.id };
    const [phases, workspace, figures] = await Promise.all([
      api.conferences.getPhases({ params: { id: conference.id } }),
      api.review.getCoordination({ params, query: { limit: 1 } }),
      api.analytics.getReviewFigures({ params }),
    ]);
    return {
      phases: expectStatus(phases, 200, "We couldn't load the conference's dates.").phases,
      summary: expectStatus(workspace, 200, "We couldn't load the reviews.").summary,
      figures: expectStatus(figures, 200, "We couldn't load the figures."),
    };
  }, [conference.id]);

  if (loaded.state === 'failed') return <Message tone="danger">{loaded.problem}</Message>;
  if (loaded.state === 'loading') {
    return (
      <div className={shell.column}>
        <SectionCard>
          <p className={shell.text} role="status">
            Loading the overview…
          </p>
        </SectionCard>
      </div>
    );
  }

  const { phases, summary, figures } = loaded.data;
  const states = phaseStates(phases, new Date());
  const current = phases.filter((_phase, index) => states[index] === 'now');
  const next = phases.find((_phase, index) => states[index] === 'later');
  const attention = [
    {
      count: summary.needsReviewers,
      label: summary.needsReviewers === 1 ? 'paper needs reviewers' : 'papers need reviewers',
      href: `${base}/reviews?queue=NEEDS_REVIEWERS`,
    },
    {
      count: summary.overdueReviews,
      label: summary.overdueReviews === 1 ? 'review is overdue' : 'reviews are overdue',
      href: `${base}/reviews?queue=OVERDUE`,
      detail: `on ${summary.overduePapers} ${summary.overduePapers === 1 ? 'paper' : 'papers'}`,
    },
    {
      count: summary.declinedPapers ?? 0,
      label:
        (summary.declinedPapers ?? 0) === 1
          ? 'paper was declined by a reviewer'
          : 'papers were declined by a reviewer',
      href: `${base}/reviews?queue=DECLINED`,
    },
    {
      count: summary.readyForDecision,
      label:
        summary.readyForDecision === 1 ? 'paper is ready to decide' : 'papers are ready to decide',
      href: `${base}/reviews?queue=READY_TO_DECIDE`,
    },
    {
      count: summary.pendingInvitations ?? 0,
      label:
        (summary.pendingInvitations ?? 0) === 1
          ? 'reviewer invitation is waiting for an answer'
          : 'reviewer invitations are waiting for an answer',
      href: `${base}/people`,
    },
  ].filter((item) => item.count > 0);

  const { submissions, reviews, decisions } = figures;
  const inFlight = reviews.assigned - reviews.submitted;

  return (
    <div className={shell.column}>
      <OverviewHeader
        kicker={conference.name}
        title={
          current.length > 0
            ? current.map((phase) => phaseName(phase.kind)).join(' and ')
            : next
              ? 'Between phases'
              : 'All phases are over'
        }
        text={
          current[0]?.closesAt
            ? `${phaseName(current[0].kind)} close${current.length > 1 ? '' : 's'} on ${formatDay(current[0].closesAt, timeZone)}.`
            : next?.opensAt
              ? `${phaseName(next.kind)} opens on ${formatDay(next.opensAt, timeZone)}.`
              : undefined
        }
      >
        <Illustration name="overview" />
      </OverviewHeader>

      {phases.length > 0 ? (
        <ol className={flow.steps} aria-label="The conference's phases">
          {phases.map((phase, index) => (
            <li
              key={phase.kind}
              className={`${flow.step} ${states[index] === 'done' ? flow.stepDone : states[index] === 'now' ? flow.stepNow : ''}`}
              aria-current={states[index] === 'now' ? 'step' : undefined}
            >
              <span className={flow.strong}>{phaseName(phase.kind)}</span>
              <span>
                {states[index] === 'done'
                  ? `Closed ${formatDay(phase.closesAt, timeZone) ?? ''}`
                  : phase.closesAt
                    ? `Until ${formatDay(phase.closesAt, timeZone)}`
                    : 'No closing date'}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <Message tone="attention">
          This conference has no dates yet. An organiser sets them under Settings.
        </Message>
      )}

      <SectionCard title="Needs attention">
        {attention.length === 0 ? (
          <p className={shell.text}>Nothing is waiting on you right now.</p>
        ) : (
          <div className={styles.attentionList}>
            {attention.map((item) => (
              <Attention key={item.href + item.label} {...item} />
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Review figures">
        <dl className={flow.facts}>
          <Figure value={submissions.total} label="Papers submitted" />
          <Figure value={reviews.assigned} label="Reviews assigned" />
          <Figure value={reviews.submitted} label="Reviews in" />
          <Figure value={inFlight > 0 ? inFlight : 0} label="Still to come" />
          <Figure value={reviews.overdue} label="Overdue" />
          <Figure value={decisions.total} label="Papers decided" />
        </dl>
        {decisions.total > 0 ? (
          <div className={flow.row}>
            {decisions.byOutcome
              .filter((item) => item.count > 0)
              .map((item) => (
                <Badge key={item.outcome}>
                  {OUTCOME_WORDS[item.outcome] ?? item.outcome}: {item.count}
                </Badge>
              ))}
          </div>
        ) : null}
        <p className={flow.small}>
          Counts the newest review cycle of each paper. Drafts and withdrawn papers are left out.
        </p>
      </SectionCard>
      {conference.modules.registration === true &&
      conference.myRoles.some((role) =>
        (RUNS_CONFERENCE as ReadonlyArray<string>).includes(role),
      ) ? (
        <Money conferenceId={conference.id} base={base} />
      ) : null}
    </div>
  );
}

/**
 * Registrations and money, for the people who run the conference. A chair
 * never sees this (decision D22), and it exists only while registration is on.
 */
function Money({ conferenceId, base }: { conferenceId: string; base: string }) {
  const [reportIn, setReportIn] = useState('');
  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.analytics.getOverview({ params: { conferenceId } }),
        200,
        "We couldn't load the registration figures.",
      ),
    [conferenceId],
  );
  if (loaded.state === 'loading') return null;
  if (loaded.state === 'failed') {
    return (
      <SectionCard title="Registration and money">
        <Message tone="danger">{loaded.problem}</Message>
      </SectionCard>
    );
  }
  const overview = loaded.data;
  const reports = overview.currencyReports ?? [];
  const report = reports.find((item) => item.currency === reportIn) ?? overview;
  const conversion = report.revenueConversion;
  const { registrations } = overview;
  const follow = [
    { count: registrations.unpaid, label: 'unpaid', href: `${base}/registration?show=unpaid` },
    {
      count: registrations.overdue,
      label: 'past the payment date',
      href: `${base}/registration?show=overdue`,
    },
    {
      count: registrations.atRisk,
      label: 'due in the next 7 days',
      href: `${base}/registration?show=at-risk`,
    },
  ].filter((item) => item.count > 0);

  return (
    <SectionCard title="Registration and money">
      <dl className={flow.facts}>
        <Figure value={registrations.total} label="Registrations" />
        <Figure value={registrations.paid} label="Paid" />
        <Figure value={overview.unpaidAccepted} label="Accepted papers not paid" />
        <Figure value={money(report.revenueMinor, report.currency)} label="Net receipts" />
        {conversion ? (
          <>
            <Figure value={money(conversion.capturedMinor, report.currency)} label="Received" />
            <Figure value={money(conversion.refundedMinor, report.currency)} label="Refunded" />
          </>
        ) : null}
      </dl>
      {reports.length > 1 ? (
        <SelectField
          label="Show money in"
          value={report.currency}
          onChange={(event) => setReportIn(event.target.value)}
        >
          {reports.map((item) => (
            <option key={item.currency} value={item.currency}>
              {item.currency}
            </option>
          ))}
        </SelectField>
      ) : null}
      {follow.length > 0 ? (
        <div className={styles.attentionList}>
          {follow.map((item) => (
            <Attention key={item.href} {...item} />
          ))}
        </div>
      ) : null}
      {conversion && conversion.byCurrency.length > 1 ? (
        <ul className={flow.list}>
          {conversion.byCurrency.map((line) => (
            <li key={line.currency}>
              Paid in {line.currency}: {money(line.netMinor, line.currency)} net from{' '}
              {line.paymentCount} {line.paymentCount === 1 ? 'payment' : 'payments'}
              {line.currency === report.currency
                ? ''
                : line.convertedMinor === null
                  ? ', no exchange rate set'
                  : `, counted as ${money(line.convertedMinor, report.currency)}`}
              .
            </li>
          ))}
        </ul>
      ) : null}
      {report.excludedCurrencyPayments > 0 ? (
        <Message tone="attention">
          {report.excludedCurrencyPayments}{' '}
          {report.excludedCurrencyPayments === 1 ? 'payment is' : 'payments are'} left out of the
          totals because no exchange rate is set for that currency.
        </Message>
      ) : null}
      <p className={flow.small}>
        Net receipts are what was received less what was refunded, and include money from papers
        withdrawn later. <Link href={`${base}/registration`}>Open Registration</Link>
      </p>
    </SectionCard>
  );
}
