import type {
  ConferenceReviewFigures,
  ConferenceAnalyticsOverview,
} from '@openconferences/schemas';

type Row = [string, string, string | number];
export function reportCsv(rows: Row[]) {
  return [['Group', 'Metric', 'Value'], ...rows]
    .map((row) =>
      row
        .map((value) => {
          if (typeof value === 'number') return String(value);
          const safe = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}

export function figureRows(tab: string, figures: ConferenceReviewFigures): Row[] {
  const { submissions, reviews, decisions } = figures;
  const counts = (group: string, items: { name: string; count: number }[]) =>
    items.map(({ name, count }): Row => [group, name, count]);
  if (tab === 'Submissions')
    return [
      [tab, 'Total', submissions.total],
      ...submissions.byDay.map(({ date, count }): Row => ['Date (UTC)', date, count]),
      ...submissions.byStatus.map(({ status, count }): Row => ['Status', status, count]),
      ...counts('Institution', figures.institutions),
      ...counts('Corresponding author', figures.authors),
    ];
  if (tab === 'Reviews')
    return [
      [tab, 'Assigned', reviews.assigned],
      [tab, 'Papers needing reviewers', reviews.underCoveredPapers],
      [tab, 'Submitted', reviews.submitted],
      [tab, 'Overdue', reviews.overdue],
      [tab, 'Draft', reviews.draft],
      [tab, 'Not started', reviews.notStarted],
      ...counts('Outstanding by reviewer', reviews.reviewerLoad),
    ];
  return [
    [tab, 'Total', decisions.total],
    ...decisions.byOutcome.map(({ outcome, count }): Row => ['Outcome', outcome, count]),
  ];
}

export function financeRows(
  registrations: ConferenceAnalyticsOverview['registrations'],
  report: NonNullable<ConferenceAnalyticsOverview['currencyReports']>[number],
): Row[] {
  const { currency, revenueConversion: conversion } = report;
  const rows: Row[] = [
    ['Registrations', 'Total', registrations.total],
    ['Registrations', 'Paid', registrations.paid],
    ['Registrations', 'Unpaid', registrations.unpaid],
    ['Registrations', 'Overdue', registrations.overdue],
    ['Registrations', 'Due within seven days', registrations.atRisk],
    [currency, 'Net receipts', report.revenueMinor / 100],
    ['Excluded', 'Payments without exchange rate', report.excludedCurrencyPayments],
  ];
  if (conversion) {
    rows.push(
      [currency, 'Received', conversion.capturedMinor / 100],
      [currency, 'Refunded', conversion.refundedMinor / 100],
    );
    for (const line of conversion.byCurrency) {
      rows.push(
        ['Original net', line.currency, line.netMinor / 100],
        [
          'Net in ' + currency,
          line.currency,
          line.currency === currency
            ? line.netMinor / 100
            : line.convertedMinor === null
              ? 'Rate missing'
              : line.convertedMinor / 100,
        ],
      );
    }
  } else rows.push([currency, 'Breakdown', 'Unavailable']);
  for (const item of report.revenueByAudience)
    rows.push(['Audience · ' + currency, item.name, item.amountMinor / 100]);
  for (const item of report.revenueByTiming)
    rows.push(['Timing · ' + currency, item.name, item.amountMinor / 100]);
  return rows;
}
