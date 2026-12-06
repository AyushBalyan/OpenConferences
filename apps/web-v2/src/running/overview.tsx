'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Badge,
  BarList,
  ColumnChart,
  Illustration,
  Message,
  OverviewHeader,
  SectionCard,
  SegmentBar,
  SelectField,
  Stat,
  type ChartTone,
  Loading,
} from '@/components';
import { api, expectStatus } from '@/lib/browser-api';
import { percent, submissionColumns } from '@/lib/overview-charts';
import { phaseName, phaseStates } from '@/lib/phases';
import { money } from '@/lib/registration';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { RUNS_CONFERENCE } from '@/shell/nav';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

/** Decisions in the order they are drawn, from accepted to not accepted. */
const OUTCOMES: ReadonlyArray<{ outcome: string; label: string; tone: ChartTone }> = [
  { outcome: 'ACCEPT', label: 'Accepted', tone: 'strong' },
  { outcome: 'MINOR_REVISION', label: 'Minor revision', tone: 'medium' },
  { outcome: 'MAJOR_REVISION', label: 'Major revision', tone: 'light' },
  { outcome: 'REJECT', label: 'Not accepted', tone: 'muted' },
];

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

/**
 * Overview: where the conference is in its phases, what needs attention, and
 * the review figures. This is where everyone who runs reviews lands.
 */
export function Overview() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const base = `/c/${conference.id}`;
  const loaded = useLoad(
    async () => {
      const params = { conferenceId: conference.id };
      const [phases, workspace, figures] = await Promise.all([
        api.conferences.getPhases({ params: { id: conference.id } }),
        // The counts only: the ledger itself is read by Reviews and Decisions.
        api.review.getCoordinationSummary({ params }),
        api.analytics.getReviewFigures({ params }),
      ]);
      return {
        phases: expectStatus(phases, 200, "We couldn't load the conference's dates.").phases,
        summary: expectStatus(workspace, 200, "We couldn't load the reviews.").summary,
        figures: expectStatus(figures, 200, "We couldn't load the figures."),
      };
    },
    [conference.id],
    { remember: 'overview' },
  );

  if (loaded.state === 'failed') return <Message tone="danger">{loaded.problem}</Message>;
  if (loaded.state === 'loading') {
    return (
      <div className={shell.column}>
        <Loading label="Loading the overview" shape="overview" />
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
  const submitted = submissionColumns(submissions.byDay);
  const outcomeCount = (outcome: string) =>
    decisions.byOutcome.find((item) => item.outcome === outcome)?.count ?? 0;
  const knownOutcomes = OUTCOMES.reduce((sum, item) => sum + outcomeCount(item.outcome), 0);
  const leftOut = submissions.excluded.draft + submissions.excluded.withdrawn;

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

      <SectionCard
        title="Needs attention"
        text="What is waiting for somebody. Each one opens the place where it is dealt with."
        illustration={attention.length === 0 ? 'allDone' : undefined}
      >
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

      <div className={styles.overviewGrid}>
        <SectionCard
          title="Submissions"
          text={
            submitted.by === 'week'
              ? 'Papers that came in, week by week.'
              : 'Papers that came in, day by day.'
          }
          mark="submissions"
          illustration="paperSubmitted"
        >
          <Stat
            value={submissions.total}
            label="Papers submitted"
            note={
              leftOut > 0
                ? `Not counted: ${submissions.excluded.draft} in draft, ${submissions.excluded.withdrawn} withdrawn.`
                : undefined
            }
          />
          {submitted.columns.length === 1 ? (
            <p className={flow.small}>All of them came in on {submitted.columns[0]?.label}.</p>
          ) : submitted.columns.length > 1 ? (
            <ColumnChart
              label={`Papers submitted by ${submitted.by}`}
              columns={submitted.columns}
              unit={['paper', 'papers']}
            />
          ) : (
            <p className={flow.small}>No paper has been submitted yet.</p>
          )}
        </SectionCard>

        <SectionCard
          title="Reviews"
          text="How far the reviewers are with the papers they were given."
          mark="reviews"
          illustration="reviewSubmitted"
        >
          <div className={styles.statRow}>
            <Stat
              value={`${reviews.submitted} of ${reviews.assigned}`}
              label="Reviews in"
              note={
                reviews.assigned > 0
                  ? `${percent(reviews.submitted, reviews.assigned)} of the reviews assigned.`
                  : 'No review has been assigned yet.'
              }
            />
            {reviews.overdue > 0 ? (
              <Link href={`${base}/reviews?queue=OVERDUE`} className={styles.statLink}>
                <Badge tone="late">{reviews.overdue} overdue</Badge>
              </Link>
            ) : null}
          </div>
          {reviews.assigned > 0 ? (
            <SegmentBar
              label="Reviews by how far they are"
              parts={[
                { label: 'In', count: reviews.submitted, tone: 'strong' },
                { label: 'Started, not sent', count: reviews.draft, tone: 'medium' },
                { label: 'Not started', count: reviews.notStarted, tone: 'light' },
                ...(reviews.closedIncomplete > 0
                  ? [
                      {
                        label: 'Closed unfinished',
                        count: reviews.closedIncomplete,
                        tone: 'muted' as const,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
          {reviews.reviewerLoad.length > 0 ? (
            <div className={styles.sub}>
              <h3 className={styles.subTitle}>Reviewers with the most papers</h3>
              <BarList
                label="Reviewers with the most papers"
                rows={reviews.reviewerLoad
                  .slice(0, 5)
                  .map((row) => ({ label: row.name, count: row.count }))}
              />
            </div>
          ) : null}
        </SectionCard>

        <SectionCard
          title="Decisions"
          text="What has been decided so far, by outcome."
          mark="decisions"
          illustration="decisionsSent"
        >
          <div className={styles.statRow}>
            <Stat
              value={`${decisions.total} of ${submissions.total}`}
              label="Papers decided"
              note={
                submissions.total > 0
                  ? `${percent(decisions.total, submissions.total)} of the papers submitted.`
                  : undefined
              }
            />
            {decisions.total > 0 ? (
              <Stat
                value={`${Math.round(decisions.acceptRate * 100)}%`}
                label="Accepted"
                note="Of the papers decided."
              />
            ) : null}
          </div>
          {decisions.total > 0 ? (
            <SegmentBar
              label="Decisions by outcome"
              parts={[
                ...OUTCOMES.map((item) => ({
                  label: item.label,
                  count: outcomeCount(item.outcome),
                  tone: item.tone,
                })),
                ...(decisions.total > knownOutcomes
                  ? [
                      {
                        label: 'Other',
                        count: decisions.total - knownOutcomes,
                        tone: 'muted' as const,
                      },
                    ]
                  : []),
              ]}
            />
          ) : (
            <p className={flow.small}>No decision has been recorded yet.</p>
          )}
        </SectionCard>

        {conference.modules.registration === true &&
        conference.myRoles.some((role) =>
          (RUNS_CONFERENCE as ReadonlyArray<string>).includes(role),
        ) ? (
          <Money conferenceId={conference.id} base={base} />
        ) : null}
      </div>
      <p className={flow.small}>
        Reviews and decisions count the newest review cycle of each paper. Drafts and withdrawn
        papers are left out.
      </p>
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
    { remember: 'overview-analytics' },
  );
  if (loaded.state === 'loading') {
    return <Loading label="Loading the registration figures" shape="card" count={4} />;
  }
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

  const otherRegistrations = registrations.total - registrations.paid - registrations.unpaid;
  return (
    <SectionCard
      title="Registration and money"
      text="Who has paid, and what has been received."
      mark="registration"
      illustration="paymentReceived"
    >
      <div className={styles.statRow}>
        <Stat
          value={money(report.revenueMinor, report.currency)}
          label="Net receipts"
          note={
            conversion
              ? `${money(conversion.capturedMinor, report.currency)} received, ${money(conversion.refundedMinor, report.currency)} refunded.`
              : undefined
          }
        />
        <Stat
          value={`${registrations.paid} of ${registrations.total}`}
          label="Registrations paid"
          note={
            overview.unpaidAccepted > 0
              ? `${overview.unpaidAccepted} accepted ${overview.unpaidAccepted === 1 ? 'paper has' : 'papers have'} not paid.`
              : undefined
          }
        />
      </div>
      {registrations.total > 0 ? (
        <SegmentBar
          label="Registrations by payment"
          parts={[
            { label: 'Paid', count: registrations.paid, tone: 'strong' },
            { label: 'Not paid yet', count: registrations.unpaid, tone: 'light' },
            ...(otherRegistrations > 0
              ? [{ label: 'Other', count: otherRegistrations, tone: 'muted' as const }]
              : []),
          ]}
        />
      ) : (
        <p className={flow.small}>Nobody has registered yet.</p>
      )}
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
