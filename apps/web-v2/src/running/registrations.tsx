'use client';

import { LoadFailure, AccessNotice } from '@/components/load-failure';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  DataList,
  EmptyState,
  Message,
  Modal,
  PageHeader,
  QueueChips,
  SelectField,
  SidePanel,
  TextArea,
  TextField,
  ViewSwitch,
  type Column,
  SheetHeading,
  Loading,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { countryName, money } from '@/lib/registration';
import {
  REGISTRATION_ORDERS,
  REGISTRATION_STATUS,
  REGISTRATION_VIEWS,
  VERIFICATION_STATUS,
  deadlineNote,
  isUnpaid,
  needsReview,
  registrationsCsv,
  refundable,
  refundInput,
  type RegistrationOrder,
  type RegistrationRow,
  type RegistrationView,
  type Verification,
} from '@/lib/registrations';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { RUNS_CONFERENCE } from '@/shell/nav';
import { Glyph } from '@/components/glyph';
import { ListSearch, RowAction, SummaryCards } from './work-list';
import { Money } from './overview';
import work from './work-list.module.css';
import f from './finance.module.css';
import { workingZone, fromLocalInput, toLocalInput } from '@/lib/zoned';

import x from './exceptions.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

type View = 'list' | 'proof' | 'finance';
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Audience = '' | 'REGULAR' | 'STUDENT';

/** A payment's state in words. A checkout that was opened and left shows as started. */
const PAYMENT_WORDS: Record<string, string> = {
  CREATED: 'Started, not finished',
  CAPTURED: 'Paid',
  FAILED: 'Failed',
  REFUNDED: 'Refunded',
  PARTIALLY_REFUNDED: 'Partly refunded',
};

/** Everything about one registration, with what an organiser may do to it. */
function RegistrationPanel({
  conferenceId,
  row,
  timeZone,
  onDone,
  onClose,
}: {
  conferenceId: string;
  row: RegistrationRow;
  timeZone: string | null;
  onDone: (note: Note) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [payBy, setPayBy] = useState('');
  const [early, setEarly] = useState('');

  const detail = useLoad(
    async () =>
      expectStatus(
        await api.billing.getRegistration({ params: { conferenceId, paperId: row.paperId } }),
        200,
        "We couldn't load this registration.",
      ),
    [conferenceId, row.paperId, row.version],
  );
  const { captured, returned, reserved, available: paid } = refundable(detail.data?.payments ?? []);
  const zone = workingZone(timeZone);
  const today = toLocalInput(new Date().toISOString(), zone).slice(0, 10);
  const endOfDay = (day: string) => {
    const date = fromLocalInput(day + 'T23:59', zone);
    return date ? new Date(Date.parse(date) + 59000).toISOString() : '';
  };
  const [outcome, setOutcome] = useState<Note>(null);
  const [refundRequested, setRefundRequested] = useState<number | null>(null);

  const status = REGISTRATION_STATUS[row.status];
  const date = deadlineNote(row, new Date());
  const params = { conferenceId, registrationId: row.id };

  const act = async (work: () => Promise<Note>, fallback: string) => {
    if (busy) return;
    setProblem(null);
    setOutcome(null);
    setBusy(true);
    try {
      const note = await work();
      setOutcome(note);
      setRefunding(false);
      if (note) onDone(note);
    } catch (error) {
      setProblem(problemText(error, fallback));
    }
    setBusy(false);
  };

  const refundMinor = refundInput(amount);
  const refundOk = refundMinor > 0 && refundMinor <= paid && refundRequested !== row.version;
  const refund = () =>
    act(async () => {
      expectStatus(
        await api.billing.refundRegistration({
          params,
          body: { amountMinor: refundMinor, reason: reason.trim(), version: row.version },
        }),
        200,
        'Refund not confirmed. Check the payment history before retrying with the same amount and reason.',
      );
      setRefundRequested(row.version);
      detail.reload();
      setAmount('');
      setReason('');
      return {
        tone: 'good',
        text: `A refund of ${money(refundMinor, row.currency)} is asked for. The payment provider completes it, which can take a few days.`,
      };
    }, 'Refund not confirmed. Check the payment history before retrying with the same amount and reason.');

  const moveDate = () =>
    act(async () => {
      expectStatus(
        await api.billing.extendRegistrationDeadline({
          params,
          body: { deadlineAt: endOfDay(payBy), version: row.version },
        }),
        200,
        "We couldn't change the date. Reload and try again.",
      );
      setPayBy('');
      return { tone: 'good', text: 'The payment date for this paper is changed.' };
    }, "We couldn't change the date. Reload and try again.");

  const earlyPrice = (until: string | null) =>
    act(async () => {
      const answer = expectStatus(
        await api.billing.extendEarlyBird({
          params: { conferenceId },
          body: { registrationIds: [row.id], earlyBirdEndsAt: until },
        }),
        200,
        "We couldn't change the early price. Try again.",
      );
      setEarly('');
      const skipped = answer.skipped[0];
      return skipped
        ? { tone: 'attention', text: `Nothing was changed: ${skipped.reason}.` }
        : {
            tone: 'good',
            text: until
              ? 'This paper keeps the early price until the date you chose.'
              : 'This paper no longer has its own early price date.',
          };
    }, "We couldn't change the early price. Try again.");

  const invoice = () =>
    act(async () => {
      const file = expectStatus(
        await api.billing.getInvoice({ params: { conferenceId, paperId: row.paperId } }),
        200,
        'The invoice is not ready yet. Try again in a moment.',
      );
      if (!file.downloadUrl) throw new Error('Invoice unavailable');
      window.location.assign(file.downloadUrl);
      return null;
    }, 'The invoice is not ready yet. Try again in a moment.');

  return (
    <SidePanel
      kicker={row.submissionNumber ?? undefined}
      title={row.paperTitle ?? 'A paper'}
      onClose={onClose}
    >
      <div className={flow.stack}>
        {outcome ? <Message tone={outcome.tone}>{outcome.text}</Message> : null}
        <div className={f.balance}>
          <div className={flow.spread}>
            <span>
              <Glyph name="Registration" />{' '}
              {row.audience === 'STUDENT' ? 'Student rate' : 'Regular rate'}
            </span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <strong>
            {row.amountDueMinor === 0 && isUnpaid(row)
              ? 'Fee not set yet'
              : money(row.amountDueMinor, row.currency)}
          </strong>
          <div className={flow.row}>
            {isUnpaid(row) ? 'Pay by ' + formatDay(row.deadlineAt, timeZone) : 'Registration fee'}
            {row.registeredAt ? ' · Paid ' + formatDay(row.registeredAt, timeZone) : ''}
            {date ? <Badge tone={date.tone}>{date.text}</Badge> : null}
          </div>
        </div>
        <div>
          <ButtonLink kind="quiet" href={`/c/${conferenceId}/papers/${row.paperId}`}>
            Open the paper page
          </ButtonLink>
        </div>

        <SheetHeading>Billing details</SheetHeading>
        {row.billingName ? (
          <p className={styles.prose}>
            {[
              row.billingName,
              row.billingAffiliation,
              row.billingAddress,
              row.billingCountry ? countryName(row.billingCountry) : null,
              row.billingEmail,
              row.billingTaxId ? `Tax number ${row.billingTaxId}` : null,
            ]
              .filter(Boolean)
              .join('\n')}
          </p>
        ) : (
          <p className={flow.small}>The author has not given billing details yet.</p>
        )}

        <SheetHeading>Payments</SheetHeading>
        {detail.state === 'loading' ? (
          <Loading label="Loading the payments" shape="lines" count={2} />
        ) : null}
        {detail.state === 'failed' ? (
          <Message tone="danger">
            {detail.problem}{' '}
            <Button kind="quiet" onClick={detail.reload}>
              Try again
            </Button>
          </Message>
        ) : null}
        {detail.data ? (
          (detail.data.payments ?? []).length === 0 ? (
            <p className={flow.small}>No payment has been made.</p>
          ) : (
            <ul className={f.ledger}>
              {(detail.data.payments ?? []).map((payment) => (
                <li key={payment.id} className={f.entry}>
                  <div className={flow.spread}>
                    <span>
                      {payment.kind === 'REFUND' ? 'Refund of ' : ''}
                      {money(payment.amountMinor, payment.currency)}
                      <span className={styles.load}>
                        {formatDay(payment.createdAt, timeZone)} · {payment.provider}
                      </span>
                    </span>
                    <Badge
                      tone={
                        payment.status === 'CAPTURED' || payment.status === 'REFUNDED'
                          ? 'good'
                          : payment.status === 'FAILED'
                            ? 'late'
                            : 'neutral'
                      }
                    >
                      {PAYMENT_WORDS[payment.status] ??
                        payment.status.charAt(0) +
                          payment.status.slice(1).toLowerCase().replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {captured > 0 ? (
          <div className={x.summary}>
            <div>
              <small>Received</small>
              <strong>{money(captured, row.currency)}</strong>
            </div>
            <div>
              <small>Returned</small>
              <strong>{money(returned, row.currency)}</strong>
            </div>
            <div>
              <small>Refundable</small>
              <strong>{money(paid, row.currency)}</strong>
            </div>
          </div>
        ) : null}
        {reserved > 0 ? (
          <div className={x.alert}>
            <div>
              <strong>{money(reserved, row.currency)} pending</strong>
              <small>Reserved for refunds until the payment provider confirms.</small>
            </div>
            <Button kind="quiet" onClick={detail.reload}>
              Refresh payments
            </Button>
          </div>
        ) : null}
        {detail.data && !detail.data.invoice && row.status === 'PAID' ? (
          <div className={x.alert}>
            <div>
              <strong>Invoice unavailable</strong>
              <small>Payment is recorded. Check again for the invoice.</small>
            </div>
            <Button kind="second" onClick={detail.reload}>
              Check invoice
            </Button>
          </div>
        ) : null}
        {detail.data?.invoice ? (
          <div>
            <Button kind="second" busy={busy} onClick={() => void invoice()}>
              Download the invoice
            </Button>
            <span className={styles.load}>Invoice {detail.data.invoice.number}</span>
          </div>
        ) : null}
        {problem && !refunding ? <Message tone="danger">{problem}</Message> : null}

        {isUnpaid(row) ? (
          <>
            <SheetHeading>Give more time to pay</SheetHeading>
            <div className={x.summary}>
              <div>
                <small>Current deadline</small>
                <strong>{formatDay(row.deadlineAt, timeZone) ?? 'No deadline'}</strong>
              </div>
              <div>
                <small>Proposed deadline</small>
                <strong>{payBy ? formatDay(endOfDay(payBy), zone) : 'Choose a date'}</strong>
              </div>
            </div>
            <TextField
              label="New payment date"
              hint={`Only this paper · Ends at 23:59 in ${zone}.`}
              type="date"
              min={today}
              value={payBy}
              onChange={(event) => setPayBy(event.target.value)}
            />
            <div>
              <Button
                kind="second"
                busy={busy}
                disabled={!payBy || payBy < today || !endOfDay(payBy)}
                onClick={() => void moveDate()}
              >
                Change the payment date
              </Button>
            </div>
          </>
        ) : null}

        {row.status === 'PENDING' ? (
          <>
            <SheetHeading>Early price for this paper</SheetHeading>
            <p className={flow.small}>
              {row.earlyBirdExtendedUntil
                ? `This paper keeps the early price until ${formatDay(row.earlyBirdExtendedUntil, timeZone)}.`
                : 'Let this paper pay the early price after the early price has ended for everyone else. The payment date does not change.'}
            </p>
            <TextField
              label="Early price until"
              hint={`Only the price changes · Ends at 23:59 in ${zone}.`}
              type="date"
              min={today}
              value={early}
              onChange={(event) => setEarly(event.target.value)}
            />
            <div className={flow.row}>
              <Button
                kind="second"
                busy={busy}
                disabled={!early || early < today || !endOfDay(early)}
                onClick={() => void earlyPrice(endOfDay(early))}
              >
                Keep the early price
              </Button>
              {row.earlyBirdExtendedUntil ? (
                <Button kind="quiet" onClick={() => void earlyPrice(null)}>
                  Remove it
                </Button>
              ) : null}
            </div>
          </>
        ) : null}

        {paid > 0 && refundRequested !== row.version ? (
          <>
            <SheetHeading>Refund</SheetHeading>
            <p className={flow.small}>
              {money(paid, row.currency)} has been paid and not refunded. Pending refunds are
              already deducted from this limit.
            </p>
            <div>
              <Button
                kind="second"
                onClick={() => {
                  setProblem(null);
                  setAmount((paid / 100).toFixed(2));
                  setRefunding(true);
                }}
              >
                Refund a payment
              </Button>
            </div>
          </>
        ) : null}
      </div>

      {refunding ? (
        <Modal
          open
          warning
          kicker="Money goes back to the payer"
          title="Refund this registration?"
          onClose={() => {
            if (!busy) setRefunding(false);
          }}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setRefunding(false)}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                disabled={!refundOk || !reason.trim()}
                onClick={() => void refund()}
              >
                Refund {refundOk ? money(refundMinor, row.currency) : ''}
              </Button>
            </>
          }
        >
          <div className={flow.stack}>
            <div className={x.alert}>
              <div>
                <small>Original payment method · {row.submissionNumber}</small>
                <span>{row.billingName ?? row.submissionNumber ?? 'Registration'}</span>
                <strong>{money(paid, row.currency)} available</strong>
                {refundOk ? (
                  <span>After refund · {money(paid - refundMinor, row.currency)} available</span>
                ) : null}
              </div>
              <div>
                <small>Return to payer</small>
                <strong>{refundOk ? money(refundMinor, row.currency) : '—'}</strong>
              </div>
            </div>
            <TextField
              label={`Amount in ${row.currency}`}
              hint={`Up to ${money(paid, row.currency)}.`}
              inputMode="decimal"
              value={amount}
              error={
                amount && !refundOk
                  ? `Enter an amount up to ${money(paid, row.currency)} with at most two decimal places.`
                  : undefined
              }
              onChange={(event) => setAmount(event.target.value)}
            />
            <TextArea
              label="Why are you refunding it?"
              hint="Kept with the refund. It is not sent to the author."
              maxLength={1000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <p className={flow.small}>
              The payment provider sends the money back, which can take a few days. A refund cannot
              be taken back.
            </p>
            {problem ? <Message tone="danger">{problem}</Message> : null}
          </div>
        </Modal>
      ) : null}
    </SidePanel>
  );
}

function List({
  conferenceId,
  timeZone,
  openId,
  go,
  params,
}: {
  conferenceId: string;
  timeZone: string | null;
  openId: string | null;
  go: (changes: Record<string, string | null>) => void;
  params: URLSearchParams;
}) {
  const viewKey = (params.get('show') ?? 'all') as RegistrationView;
  const view = REGISTRATION_VIEWS.find((item) => item.key === viewKey) ?? REGISTRATION_VIEWS[0];
  const audience = (
    ['REGULAR', 'STUDENT'].includes(params.get('rate') ?? '') ? params.get('rate') : ''
  ) as Audience;
  const order = (
    REGISTRATION_ORDERS.some((item) => item.key === params.get('order'))
      ? params.get('order')
      : 'opened:desc'
  ) as RegistrationOrder;
  const [typed, setTyped] = useState(params.get('q') ?? '');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [more, setMore] = useState<RegistrationRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  // What is typed is searched for a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const [sort, direction] = order.split(':') as [
    'opened' | 'paper' | 'registered' | 'amount' | 'deadline',
    'asc' | 'desc',
  ];
  const page = async (after?: string, limit = 50) =>
    expectStatus(
      await api.billing.listRegistrations({
        params: { conferenceId },
        query: {
          limit,
          sort,
          direction,
          ...(view.status ? { status: view.status } : {}),
          ...(audience ? { audience } : {}),
          ...(search ? { search } : {}),
          ...(after ? { cursor: after } : {}),
        },
      }),
      200,
      "We couldn't load the registrations.",
    );
  const loaded = useLoad(async () => {
    const first = await page();
    setMore([]);
    setCursor(first.nextCursor);
    return first;
  }, [conferenceId, view.key, audience, order, search]);

  const rows = [...(loaded.data?.data ?? []), ...more];
  const summary = loaded.data?.summary;
  const chosen = rows.find((row) => row.id === openId) ?? null;
  const filtered = Boolean(view.status || audience || search);

  const showMore = async () => {
    if (busy || !cursor) return;
    setBusy(true);
    try {
      const next = await page(cursor);
      setMore([...more, ...next.data]);
      setCursor(next.nextCursor);
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't load more.") });
    }
    setBusy(false);
  };

  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const all: RegistrationRow[] = [];
      let after: string | undefined;
      do {
        const next = await page(after, 100);
        all.push(...next.data);
        after = next.nextCursor ?? undefined;
      } while (after);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([registrationsCsv(all)], { type: 'text/csv' }));
      link.download = view.status ? `registrations-${view.key}.csv` : 'registrations.csv';
      link.click();
      URL.revokeObjectURL(link.href);
      setNote({
        tone: 'good',
        text: `Exported ${all.length} ${all.length === 1 ? 'registration' : 'registrations'}.`,
      });
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't make the export.") });
    }
    setBusy(false);
  };

  const columns: Column<RegistrationRow>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.paperTitle ?? 'A paper'}</span>
          <span className={flow.small}>
            {row.submissionNumber ?? 'No number'} ·{' '}
            {row.billingName
              ? `${row.billingName}${row.billingEmail ? ` · ${row.billingEmail}` : ''}`
              : 'No billing contact yet'}
          </span>
        </span>
      ),
    },
    {
      key: 'amount',
      heading: 'Amount',
      cell: (row) => (
        <span className={styles.cell}>
          <span>
            {row.amountDueMinor === 0 && isUnpaid(row)
              ? 'Fee not set yet'
              : money(row.amountDueMinor, row.currency)}
          </span>
          <span className={flow.small}>{row.audience === 'STUDENT' ? 'Student' : 'Regular'}</span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (row) => (
        <Badge tone={REGISTRATION_STATUS[row.status].tone}>
          {REGISTRATION_STATUS[row.status].label}
        </Badge>
      ),
    },
    {
      key: 'date',
      heading: 'Payment date',
      cell: (row) => {
        const state = deadlineNote(row, new Date());
        return (
          <span className={styles.cell}>
            <span className={flow.small}>
              {isUnpaid(row)
                ? 'Due ' + formatDay(row.deadlineAt, timeZone)
                : row.registeredAt
                  ? 'Paid ' + formatDay(row.registeredAt, timeZone)
                  : '—'}
            </span>
            {state ? <Badge tone={state.tone}>{state.text}</Badge> : null}
          </span>
        );
      },
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
  ];

  return (
    <>
      {!chosen && note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <SummaryCards
        loading={!summary}
        cards={(
          [
            ['all', 'Registrations', 'Registration', 'All payment statuses'],
            ['paid', 'Paid', 'Decisions', 'Payment complete'],
            ['unpaid', 'Unpaid', 'Clock', (summary?.atRisk ?? 0) + ' due in the next 7 days'],
            ['overdue', 'Overdue', 'Calendar', 'Past the payment date'],
          ] as const
        ).map(([key, label, icon, detail]) => ({
          label,
          icon,
          detail,
          count: summary?.[key === 'all' ? 'total' : key] ?? 0,
          active: view.key === key,
          select: () => go({ show: key === 'all' ? null : key, open: null }),
        }))}
      />
      <div className={work.filters}>
        <QueueChips
          label="Show registrations"
          options={REGISTRATION_VIEWS.map((item) => ({
            key: item.key,
            label: item.label,
            count: summary ? summary[item.count] : undefined,
          }))}
          current={view.key}
          onChange={(next) => go({ show: next === 'all' ? null : next, open: null })}
        />
      </div>
      <div className={work.controls + ' ' + f.controls}>
        <ListSearch
          label="Search by paper, number, billing name or email"
          placeholder="Search papers or billing contacts"
          value={typed}
          onChange={setTyped}
        />
        <SelectField
          label="Rate"
          value={audience}
          onChange={(event) => go({ rate: event.target.value || null, open: null })}
        >
          <option value="">Any rate</option>
          <option value="REGULAR">Regular</option>
          <option value="STUDENT">Student</option>
        </SelectField>
        <SelectField
          label="Order"
          value={order}
          onChange={(event) =>
            go({ order: event.target.value === 'opened:desc' ? null : event.target.value })
          }
        >
          {REGISTRATION_ORDERS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <Button
          kind="second"
          busy={busy}
          disabled={rows.length === 0}
          onClick={() => void download()}
        >
          <Glyph name="Submissions" size={16} /> Export as CSV
        </Button>
      </div>

      <div className={styles.split}>
        <div className={work.list + ' ' + f.list}>
          <DataList
            failure={loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
            caption="Registrations"
            hasMore={Boolean(cursor)}
            onReachEnd={() => void showMore()}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => {
              setNote(null);
              go({ open: row.id === openId ? null : row.id });
            }}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration={filtered ? 'noResults' : 'allDone'}
                title={filtered ? 'No registrations match' : 'No registrations yet'}
                text={
                  filtered
                    ? 'Try another view, rate or search.'
                    : 'A registration opens for each paper when it is accepted.'
                }
              />
            }
          />
        </div>
        {chosen ? (
          <RegistrationPanel
            key={chosen.id}
            conferenceId={conferenceId}
            row={chosen}
            timeZone={timeZone}
            onDone={(result) => {
              setNote(result);
              loaded.reload();
            }}
            onClose={() => go({ open: null })}
          />
        ) : null}
      </div>
    </>
  );
}

/** Student proof: each document is looked at, then approved, refused, or sent back with a question. */
function Proof({
  conferenceId,
  timeZone,
  openId,
  go,
}: {
  conferenceId: string;
  timeZone: string | null;
  openId: string | null;
  go: (changes: Record<string, string | null>) => void;
}) {
  const [all, setAll] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refusing, setRefusing] = useState(false);

  const loaded = useLoad(async () => {
    const rows: Verification[] = [];
    let cursor: string | undefined;
    do {
      const page = expectStatus(
        await api.billing.listStudentVerifications({
          params: { conferenceId },
          query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
        }),
        200,
        "We couldn't load the student proof.",
      );
      rows.push(...page.data);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return rows;
  }, [conferenceId]);

  // While a file is still being checked, look again every few seconds.
  const scanning = (loaded.data ?? []).some((row) => row.scanStatus === 'PENDING_SCAN');
  const reload = useRef(loaded.reload);
  reload.current = loaded.reload;
  useEffect(() => {
    if (!scanning) return;
    const timer = setInterval(() => reload.current(), 5000);
    return () => clearInterval(timer);
  }, [scanning]);

  const rows = loaded.data ?? [];
  const waiting = rows.filter(needsReview);
  const shown = all ? rows : waiting;
  const chosen = rows.find((row) => row.id === openId) ?? null;
  const clean = chosen?.scanStatus === 'CLEAN';

  const open = async (row: Verification, disposition: 'inline' | 'attachment') => {
    setProblem(null);
    // The tab is opened during the click, so the browser does not block it.
    const tab = disposition === 'inline' ? window.open('', '_blank') : null;
    try {
      const file = expectStatus(
        await api.billing.downloadStudentVerification({
          params: { conferenceId, verificationId: row.id },
          query: { disposition },
        }),
        200,
        "We couldn't open the document.",
      );
      if (tab) {
        tab.opener = null;
        tab.location.href = file.downloadUrl;
      } else window.location.assign(file.downloadUrl);
    } catch (error) {
      tab?.close();
      setProblem(problemText(error, "We couldn't open the document."));
    }
  };

  const decide = async (row: Verification, action: 'APPROVE' | 'CLARIFY' | 'REJECT') => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.billing.reviewStudentVerification({
          params: { conferenceId, verificationId: row.id },
          body: { action, ...(text.trim() ? { note: text.trim() } : {}) },
        }),
        200,
        "We couldn't save that. Reload the list and try again.",
      );
      setText('');
      setRefusing(false);
      go({ open: null });
      setNote({
        tone: 'good',
        text:
          action === 'APPROVE'
            ? 'The student rate is approved.'
            : action === 'CLARIFY'
              ? 'The author is asked for more.'
              : 'The student rate is refused, and the author is told why.',
      });
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, "We couldn't save that. Reload the list and try again."));
    }
    setBusy(false);
  };

  const columns: Column<Verification>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.paperTitle ?? 'A paper'}</span>
          <span className={flow.small}>
            {row.submissionNumber ?? 'No number'} · sent {formatDay(row.submittedAt, timeZone)}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (row) => (
        <Badge tone={VERIFICATION_STATUS[row.status].tone}>
          {VERIFICATION_STATUS[row.status].label}
        </Badge>
      ),
    },
    {
      key: 'file',
      heading: 'Document',
      cell: (row) =>
        row.scanStatus === 'CLEAN' ? (
          <span className={flow.small}>{row.originalFilename ?? 'A file'}</span>
        ) : row.scanStatus === 'INFECTED' ? (
          <Badge tone="late">Unsafe file</Badge>
        ) : (
          <Badge>Being checked</Badge>
        ),
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Review" /> },
  ];

  return (
    <>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <SummaryCards
        loading={loaded.state === 'loading'}
        cards={[
          {
            label: 'Awaiting review',
            icon: 'Clock',
            count: waiting.length,
            detail: waiting.filter((row) => row.scanStatus === 'CLEAN').length + ' ready to open',
            active: !all,
            select: () => {
              setAll(false);
              go({ open: null });
            },
          },
          {
            label: 'All documents',
            icon: 'Submissions',
            count: rows.length,
            detail: rows.filter((row) => row.status === 'APPROVED').length + ' approved',
            active: all,
            select: () => {
              setAll(true);
              go({ open: null });
            },
          },
        ]}
      />
      <div className={work.filters}>
        <QueueChips
          label="Show documents"
          options={[
            { key: 'waiting' as const, label: 'Needs a look', count: waiting.length },
            { key: 'all' as const, label: 'All', count: rows.length },
          ]}
          current={all ? 'all' : 'waiting'}
          onChange={(next) => {
            setAll(next === 'all');
            go({ open: null });
          }}
        />
      </div>

      <div className={styles.split}>
        <div className={work.list + ' ' + f.list}>
          <DataList
            failure={loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
            caption="Student proof"
            columns={columns}
            rows={shown}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => {
              setText('');
              setProblem(null);
              go({ open: row.id === openId ? null : row.id });
            }}
            loading={loaded.state === 'loading'}
            empty={
              <EmptyState
                illustration="allDone"
                title={rows.length === 0 ? 'No student proof yet' : 'Nothing needs a look'}
                text={
                  rows.length === 0
                    ? 'A document appears here when an author registers at the student rate.'
                    : 'Every document has been decided. Choose All to see them.'
                }
              />
            }
          />
        </div>
        {chosen ? (
          <SidePanel
            key={chosen.id}
            kicker={chosen.submissionNumber ?? undefined}
            title={chosen.paperTitle ?? 'A paper'}
            onClose={() => go({ open: null })}
          >
            <div className={flow.stack}>
              <div className={clean ? x.strip : x.alert}>
                <div>
                  <small>Student proof · {formatDay(chosen.submittedAt, timeZone)}</small>
                  <strong>{chosen.originalFilename ?? 'Student document'}</strong>
                  <small>
                    {clean
                      ? 'Safety check passed'
                      : chosen.scanStatus === 'INFECTED'
                        ? 'Unsafe document'
                        : 'Safety check pending'}
                  </small>
                </div>
                <Badge tone={VERIFICATION_STATUS[chosen.status].tone}>
                  {VERIFICATION_STATUS[chosen.status].label}
                </Badge>
              </div>
              {chosen.scanStatus === 'INFECTED' ? (
                <Message tone="danger">
                  This file failed its safety check and cannot be opened. Ask the author for another
                  one.
                </Message>
              ) : !clean ? (
                <p className={flow.small}>The file is still being checked. This takes a moment.</p>
              ) : null}
              <div className={flow.row}>
                <Button kind="second" disabled={!clean} onClick={() => void open(chosen, 'inline')}>
                  Open the document
                </Button>
                <Button
                  kind="quiet"
                  disabled={!clean}
                  onClick={() => void open(chosen, 'attachment')}
                >
                  Download it
                </Button>
                {chosen.paperId ? (
                  <ButtonLink kind="quiet" href={`/c/${conferenceId}/papers/${chosen.paperId}`}>
                    Open the paper page
                  </ButtonLink>
                ) : null}
              </div>
              {chosen.note ? (
                <div>
                  <span className={flow.small}>
                    {needsReview(chosen) ? 'Your earlier note to the author' : 'Note to the author'}
                  </span>
                  <p className={styles.prose}>{chosen.note}</p>
                </div>
              ) : needsReview(chosen) ? null : (
                <p className={flow.small}>No note was sent to the author.</p>
              )}

              {needsReview(chosen) ? (
                <>
                  <div className={x.summary}>
                    <div>
                      <small>Sent to the author</small>
                      <strong>Student rate review</strong>
                      <small>
                        Approval keeps the student rate. Ask for more to request a replacement, or
                        refuse to apply the regular rate.
                      </small>
                    </div>
                  </div>
                  <TextArea
                    label="Note to the author"
                    hint="Optional when you approve. Needed to ask for more or to refuse."
                    rows={3}
                    maxLength={2000}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                  {problem && !refusing ? <Message tone="danger">{problem}</Message> : null}
                  <div className={flow.row}>
                    <Button
                      kind="main"
                      busy={busy}
                      disabled={!clean}
                      onClick={() => void decide(chosen, 'APPROVE')}
                    >
                      Approve
                    </Button>
                    <Button
                      kind="second"
                      disabled={busy || !text.trim()}
                      onClick={() => void decide(chosen, 'CLARIFY')}
                    >
                      Ask for more
                    </Button>
                    <Button
                      kind="quiet"
                      disabled={busy || !text.trim()}
                      onClick={() => {
                        setProblem(null);
                        setRefusing(true);
                      }}
                    >
                      Refuse
                    </Button>
                  </div>
                  {!clean ? (
                    <p className={flow.small}>
                      You can approve once the file has passed its check.
                    </p>
                  ) : null}
                </>
              ) : problem ? (
                <Message tone="danger">{problem}</Message>
              ) : null}
            </div>
          </SidePanel>
        ) : null}
      </div>

      {refusing && chosen ? (
        <Modal
          open
          warning
          kicker="The author pays the regular rate"
          title="Refuse the student rate?"
          onClose={() => {
            if (!busy) setRefusing(false);
          }}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setRefusing(false)}>
                Cancel
              </Button>
              <Button kind="main" busy={busy} onClick={() => void decide(chosen, 'REJECT')}>
                Refuse the student rate
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            For “{chosen.paperTitle}”. If they have already paid the student rate they are asked for
            the difference. They are sent this reason:
          </p>
          <div className={x.alert}>
            <div>
              <small>Reason sent to the author</small>
              <p className={styles.prose}>{text.trim()}</p>
            </div>
          </div>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </>
  );
}

/** Registration: who has registered and paid, and the student proof to look at. */
export function Registrations() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const base = `/c/${conference.id}/registration`;
  const timeZone = conference.timeZone ?? null;
  const studentRate = conference.modules.studentRate === true;
  if (
    !conference.modules.registration ||
    !conference.myRoles.some((role) => (RUNS_CONFERENCE as readonly string[]).includes(role))
  )
    return (
      <AccessNotice>
        Registration management is unavailable for this conference or role.
      </AccessNotice>
    );
  const view: View =
    params.get('view') === 'finance'
      ? 'finance'
      : studentRate && params.get('view') === 'proof'
        ? 'proof'
        : 'list';

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `${base}?${query}` : base, { scroll: false });
  };

  return (
    <div className={work.page}>
      <PageHeader title="Registration" lead={conference.name}>
        <ButtonLink kind="second" href={`/c/${conference.id}/settings?section=fees`}>
          <Glyph name="Settings" size={16} /> Manage fees
        </ButtonLink>
      </PageHeader>
      <div className={work.tabs}>
        <ViewSwitch
          label="View"
          options={[
            { key: 'list', label: 'Registrations' },
            ...(studentRate ? [{ key: 'proof' as const, label: 'Student proof' }] : []),
            { key: 'finance', label: 'Finance' },
          ]}
          current={view}
          onChange={(next) =>
            router.replace(next === 'list' ? base : base + '?view=' + next, { scroll: false })
          }
        />
      </div>
      {view === 'finance' ? (
        <Money conferenceId={conference.id} base={`/c/${conference.id}`} expanded />
      ) : view === 'list' ? (
        <List
          conferenceId={conference.id}
          timeZone={timeZone}
          openId={params.get('open')}
          go={go}
          params={new URLSearchParams(params.toString())}
        />
      ) : (
        <Proof
          conferenceId={conference.id}
          timeZone={timeZone}
          openId={params.get('open')}
          go={go}
        />
      )}
    </div>
  );
}
