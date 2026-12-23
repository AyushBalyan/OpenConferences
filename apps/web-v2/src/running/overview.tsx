'use client';

import x from './exceptions.module.css';
import { figureRows, reportCsv, financeRows } from '@/lib/reports';
import Link from 'next/link';
import { useState } from 'react';
import {
  Button,
  ButtonLink,
  Loading,
  Message,
  SectionCard,
  SegmentBar,
  SelectField,
  Stat,
} from '@/components';
import { Glyph } from '@/components/glyph';
import { ActivityChart } from './activity-chart';
import { ProgressCard, Ranking, Snapshot, Ring } from './metrics';
import s from './dashboard.module.css';
import f from './finance.module.css';
import { api, expectStatus } from '@/lib/browser-api';

import { phaseName, phaseStates } from '@/lib/phases';
import { money } from '@/lib/registration';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { RUNS_CONFERENCE, RUNS_REVIEWS } from '@/shell/nav';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

function Download({ name, rows }: { name: string; rows: () => Parameters<typeof reportCsv>[0] }) {
  return (
    <Button
      className={x.download}
      kind="second"
      onClick={() => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(
          new Blob([reportCsv(rows())], { type: 'text/csv;charset=utf-8' }),
        );
        link.download = name.toLowerCase() + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }}
    >
      <Glyph name="Submissions" size={16} /> Download CSV
    </Button>
  );
}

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
    <Link href={href} className={s.task}>
      <span className={s.quantity}>{count}</span>
      <span>
        <span className={flow.strong}>{label}</span>
        {detail ? <span className={styles.attentionDetail}>{detail}</span> : null}
      </span>
      <Glyph name="Arrow" size={16} />
    </Link>
  );
}

/**
 * Overview: where the conference is in its phases, what needs attention, and
 * the review figures. This is where everyone who runs reviews lands.
 */
export function Overview({ analytics = false }: { analytics?: boolean }) {
  const conference = useConference();
  if (!conference.myRoles.some((role) => (RUNS_REVIEWS as readonly string[]).includes(role)))
    return <Message tone="danger">This view is for the conference committee.</Message>;
  return <Dashboard key={conference.id} analytics={analytics} />;
}
function Dashboard({ analytics }: { analytics: boolean }) {
  const [tab, setTab] = useState('Submissions');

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

  if (loaded.state === 'failed')
    return (
      <Message tone="danger">
        {loaded.problem}{' '}
        <Button kind="quiet" onClick={loaded.reload}>
          Try again
        </Button>
      </Message>
    );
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

  const { submissions, reviews } = figures;
  const finance =
    conference.modules.registration === true &&
    conference.myRoles.some((role) => (RUNS_CONFERENCE as readonly string[]).includes(role));
  const tabs = ['Submissions', 'Reviews', 'Decisions', ...(finance ? ['Registration'] : [])];
  const title = current.length
    ? current.map((phase) => phaseName(phase.kind)).join(' and ')
    : next
      ? 'Between phases'
      : phases.length
        ? 'All phases are over'
        : 'No dates set';
  const deadline = current[0]?.closesAt
    ? ' · Closes ' + formatDay(current[0].closesAt, timeZone)
    : next?.opensAt
      ? ' · ' + phaseName(next.kind) + ' opens ' + formatDay(next.opensAt, timeZone)
      : '';
  const activity = <ActivityChart data={submissions.byDay} />;
  const review = <ProgressCard figures={figures} base={base} kind="reviews" />;
  const decision = <ProgressCard figures={figures} base={base} kind="decisions" />;
  const workload = <Ranking title="Outstanding papers by reviewer" items={reviews.reviewerLoad} />;
  const financeCard = finance ? (
    <Money conferenceId={conference.id} base={base} expanded={analytics} />
  ) : null;
  return (
    <div className={s.dashboard}>
      <header className={s.heading}>
        <div>
          <h1>{analytics ? 'Analytics' : 'Conference overview'}</h1>
          <p>{analytics ? conference.name : title + deadline}</p>
        </div>
        <div className={s.actions}>
          {analytics ? (
            <ButtonLink href={base} kind="second">
              <Glyph name="Overview" />
              Overview
            </ButtonLink>
          ) : (
            <ButtonLink href={base + '/analytics'} kind="second">
              <Glyph name="Analytics" />
              Analytics
            </ButtonLink>
          )}
          <ButtonLink
            kind="main"
            href={
              base +
              (analytics && tab === 'Decisions'
                ? '/decisions'
                : analytics && tab === 'Registration'
                  ? '/registration'
                  : analytics && tab === 'Reviews'
                    ? '/reviews'
                    : '/submissions')
            }
          >
            <Glyph name={analytics ? tab : 'Submissions'} />
            Open {(analytics ? tab : 'Submissions').toLowerCase()}
          </ButtonLink>
        </div>
      </header>
      {analytics ? (
        <div className={s.tabs} role="group" aria-label="Analytics view">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {analytics ? (
        <div className={s.stack} key={tab}>
          {tab !== 'Registration' ? (
            <div className={x.summary}>
              <div>
                <strong>
                  {tab === 'Submissions'
                    ? submissions.total + ' submitted papers'
                    : tab === 'Reviews'
                      ? reviews.underCoveredPapers +
                        (reviews.underCoveredPapers === 1
                          ? ' paper needs reviewers'
                          : ' papers need reviewers')
                      : figures.decisions.total + ' recorded decisions'}
                </strong>
                <small>
                  Full conference · All dates · Updated {formatDay(figures.computedAt, timeZone)}
                </small>
              </div>
              <Download name={tab} rows={() => figureRows(tab, figures)} />
            </div>
          ) : null}
          {tab === 'Submissions' ? (
            <>
              {activity}
              <div className={s.grid}>
                <Ranking title="Institutions by paper count" items={figures.institutions} />
                <Ranking title="Corresponding authors" items={figures.authors} />
              </div>
            </>
          ) : null}
          {tab === 'Reviews' ? (
            <div className={s.grid}>
              {review}
              {workload}
            </div>
          ) : null}
          {tab === 'Decisions' ? (
            <div className={s.grid}>
              {decision}
              <Ranking
                title="Decision outcomes"
                items={figures.decisions.byOutcome
                  .map((item) => ({ name: words(item.outcome), count: item.count }))
                  .sort((a, b) => b.count - a.count)}
              />
            </div>
          ) : null}
          {tab === 'Registration' ? financeCard : null}
        </div>
      ) : (
        <>
          <Snapshot figures={figures} />
          {activity}
          <div className={s.grid}>
            <section className={s.card}>
              <h2>Needs attention</h2>
              {attention.length === 0 ? (
                <p>Nothing is waiting on you right now.</p>
              ) : (
                attention.map((item) => <Attention key={item.href} {...item} />)
              )}
            </section>
            <section className={s.card} id="dates">
              <h2>Conference phases</h2>
              {phases.length ? (
                <ol className={s.phases} aria-label="The conference's phases">
                  {phases.map((phase, index) => (
                    <li
                      key={phase.kind}
                      aria-current={states[index] === 'now' ? 'step' : undefined}
                      data-state={states[index]}
                    >
                      <strong>{phaseName(phase.kind)}</strong>
                      <span>
                        {states[index] === 'done'
                          ? 'Closed ' + formatDay(phase.closesAt, timeZone)
                          : states[index] === 'later' && phase.opensAt
                            ? 'Opens ' + formatDay(phase.opensAt, timeZone)
                            : phase.closesAt
                              ? 'Until ' + formatDay(phase.closesAt, timeZone)
                              : 'No closing date'}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>This conference has no dates yet. An organiser sets them under Settings.</p>
              )}
            </section>
            {review}
            {decision}
          </div>
          {financeCard}
        </>
      )}
      <footer>
        Figures as of {formatDay(figures.computedAt, timeZone)}. Reviews and decisions count the
        latest cycle of each paper. Drafts and withdrawn papers are excluded.
      </footer>
    </div>
  );
}
function words(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll('_', ' ').toLowerCase();
}
/**
 * Registrations and money, for the people who run the conference. A chair
 * never sees this (decision D22), and it exists only while registration is on.
 */
export function Money({
  conferenceId,
  base,
  expanded,
}: {
  conferenceId: string;
  base: string;
  expanded: boolean;
}) {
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
        <Message tone="danger">
          {loaded.problem}{' '}
          <Button kind="quiet" onClick={loaded.reload}>
            Try again
          </Button>
        </Message>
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
    <div className={f.report}>
      <section className={s.card}>
        <div className={s.between + ' ' + f.reportHead}>
          <h2>Registration and money</h2>{' '}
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
          {expanded ? (
            <Download
              name={'registration-' + report.currency}
              rows={() => financeRows(registrations, report)}
            />
          ) : null}
          {!expanded ? (
            <Link href={base + '/registration'} aria-label="Registration">
              <Glyph name="Arrow" />
            </Link>
          ) : null}
        </div>
        {report.excludedCurrencyPayments > 0 || (!conversion && expanded) ? (
          <div className={x.alert}>
            <div>
              <strong>
                {report.excludedCurrencyPayments > 0
                  ? 'Partial totals in ' + report.currency
                  : 'Breakdown unavailable'}
              </strong>
              <small>
                {report.excludedCurrencyPayments > 0
                  ? `${report.excludedCurrencyPayments} ${report.excludedCurrencyPayments === 1 ? 'payment' : 'payments'} excluded because an exchange rate is missing. `
                  : ''}
                {!conversion ? 'Received and refunded amounts are unavailable.' : ''}
              </small>
            </div>
            <Button kind="quiet" onClick={loaded.reload}>
              Refresh figures
            </Button>
          </div>
        ) : null}
        <div className={expanded ? f.figures : styles.statRow}>
          <div>
            <Stat
              value={money(report.revenueMinor, report.currency)}
              label="Net receipts"
              note={
                expanded
                  ? report.currency
                  : conversion
                    ? `${money(conversion.capturedMinor, report.currency)} received, ${money(conversion.refundedMinor, report.currency)} refunded.`
                    : undefined
              }
            />
          </div>
          {expanded && conversion ? (
            <>
              <div>
                <Stat label="Received" value={money(conversion.capturedMinor, report.currency)} />
              </div>
              <div>
                <Stat label="Refunded" value={money(conversion.refundedMinor, report.currency)} />
              </div>
            </>
          ) : null}
          <div className={f.paid}>
            {expanded ? (
              <Ring
                label="Registrations paid"
                value={registrations.paid}
                total={registrations.total}
              />
            ) : null}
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
        {follow.length > 0 ? (
          <div className={styles.attentionList}>
            {follow.map((item) => (
              <Attention key={item.href} {...item} />
            ))}
          </div>
        ) : null}
        {conversion && (conversion.byCurrency.length > 1 || report.excludedCurrencyPayments > 0) ? (
          <ul className={x.history}>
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
        <p className={flow.small}>
          Net receipts are what was received less what was refunded, and include money from papers
          withdrawn later. <Link href={`${base}/registration`}>Open Registration</Link>
        </p>
      </section>
      {expanded ? (
        <div className={s.grid}>
          {[
            { title: 'Net receipts by audience', items: report.revenueByAudience },
            { title: 'Net receipts by timing', items: report.revenueByTiming },
          ].map((group) => (
            <Ranking
              key={group.title}
              title={group.title}
              items={group.items.map((item) => ({
                name: words(item.name),
                count: item.amountMinor,
              }))}
              unit=""
              format={(value) => money(value, report.currency)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
