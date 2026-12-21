'use client';

import { useState } from 'react';
import { BILLING_COUNTRIES } from '@openconferences/schemas';
import { Button, LockedSection, Message, SelectField, TextField } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { fromMinor, toMinor } from '@/lib/fees';
import { countryName, money } from '@/lib/registration';
import { useConference, useRefreshConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import f from '@/running/finance.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

/** Every currency the browser knows, so no list of currencies is kept here. */
function currencies(): string[] {
  try {
    return Intl.supportedValuesOf('currency');
  } catch {
    return [];
  }
}
const CURRENCIES = currencies();
/** What the API sends for a conference that has no currency yet. */
const NO_CURRENCY = 'XXX';
const CELLS = [
  { audience: 'REGULAR', timing: 'EARLY', label: 'Regular, early price' },
  { audience: 'REGULAR', timing: 'REGULAR', label: 'Regular, after the early price ends' },
  { audience: 'STUDENT', timing: 'EARLY', label: 'Student, early price' },
  { audience: 'STUDENT', timing: 'REGULAR', label: 'Student, after the early price ends' },
] as const;
type CellKey = `${(typeof CELLS)[number]['audience']}:${(typeof CELLS)[number]['timing']}`;

/** What it costs to register an accepted paper. */
export function Fees() {
  const conference = useConference();
  const refresh = useRefreshConference();
  const stored = conference.feeSchedule;
  const studentRate = conference.modules.studentRate === true;

  const [currency, setCurrency] = useState(stored.currency === NO_CURRENCY ? '' : stored.currency);
  const [amounts, setAmounts] = useState<Record<CellKey, string>>(
    () =>
      Object.fromEntries(
        CELLS.map((cell) => [
          `${cell.audience}:${cell.timing}`,
          fromMinor(stored.matrix?.[cell.audience]?.[cell.timing]),
        ]),
      ) as Record<CellKey, string>,
  );
  const [extra, setExtra] = useState(fromMinor(stored.additionalPaperMinor));
  const [local, setLocal] = useState({
    country: stored.localPrice?.country ?? '',
    currency: stored.localPrice?.currency ?? '',
    rate: stored.localPrice ? String(stored.localPrice.rate) : '',
  });
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  // Locked until a pencil is pressed, and locked again on Save or Cancel.
  const [editing, setEditing] = useState(false);

  /** Back to what is saved, and locked. */
  const reset = () => {
    setCurrency(stored.currency === NO_CURRENCY ? '' : stored.currency);
    setAmounts(
      Object.fromEntries(
        CELLS.map((cell) => [
          `${cell.audience}:${cell.timing}`,
          fromMinor(stored.matrix?.[cell.audience]?.[cell.timing]),
        ]),
      ) as Record<CellKey, string>,
    );
    setExtra(fromMinor(stored.additionalPaperMinor));
    setLocal({
      country: stored.localPrice?.country ?? '',
      currency: stored.localPrice?.currency ?? '',
      rate: stored.localPrice ? String(stored.localPrice.rate) : '',
    });
    setChanged(false);
    setEditing(false);
  };

  const cells = CELLS.filter((cell) => studentRate || cell.audience === 'REGULAR');
  const touch = () => setChanged(true);

  const problems: string[] = [];
  if (!/^[A-Z]{3}$/.test(currency)) problems.push('Choose the currency.');
  for (const cell of cells) {
    if (toMinor(amounts[`${cell.audience}:${cell.timing}`]) === null)
      problems.push(`${cell.label}: enter an amount, such as 120 or 120.50.`);
  }
  const extraMinor = extra.trim() === '' ? null : toMinor(extra);
  if (extra.trim() !== '' && (extraMinor === null || extraMinor <= 0))
    problems.push('Each further paper: enter an amount above zero, or leave it empty.');
  const usesLocal = Boolean(local.country || local.currency || local.rate.trim());
  const rate = Number(local.rate);
  if (usesLocal) {
    if (!local.country) problems.push('Local price: choose the country.');
    if (!/^[A-Z]{3}$/.test(local.currency)) problems.push('Local price: choose its currency.');
    if (!(rate > 0 && rate <= 100000))
      problems.push('Local price: enter how much of the local currency one unit is worth.');
    if (local.currency && local.currency === currency)
      problems.push('Local price: its currency must differ from the main currency.');
  }

  const save = async () => {
    if (busy || problems.length > 0) return;
    setNote(null);
    setBusy(true);
    try {
      // The route replaces the whole fee schedule, so everything stored is sent back with the changes.
      const matrix: Record<string, Record<string, number>> = {
        REGULAR: { ...stored.matrix?.REGULAR },
        STUDENT: { ...stored.matrix?.STUDENT },
      };
      for (const cell of cells)
        matrix[cell.audience]![cell.timing] = toMinor(amounts[`${cell.audience}:${cell.timing}`])!;
      const kept = { ...stored };
      delete kept.additionalPaperMinor;
      delete kept.localPrice;
      expectStatus(
        await api.conferences.updateSettings({
          params: { id: conference.id },
          body: {
            feeSchedule: {
              ...kept,
              currency,
              matrix,
              ...(extraMinor ? { additionalPaperMinor: extraMinor } : {}),
              ...(usesLocal
                ? { localPrice: { country: local.country, currency: local.currency, rate } }
                : {}),
            },
          },
        }),
        200,
        "We couldn't save the fees. Try again.",
      );
      setNote({
        tone: 'good',
        text: 'The fees are saved. A registration that was already paid keeps the price it paid.',
      });
      setChanged(false);
      setEditing(false);
      refresh();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't save the fees. Try again."),
      });
    }
    setBusy(false);
  };

  return (
    <div className={f.fees}>
      <div className={f.prices}>
        <div className={flow.spread}>
          <strong>{changed ? 'Unsaved fee preview' : 'Current fees'}</strong>
          <span>{currency || 'Choose a currency'}</span>
        </div>
        <div>
          {cells.map((cell) => {
            const key: CellKey = `${cell.audience}:${cell.timing}`;
            const amount = toMinor(amounts[key]);
            return (
              <div key={key}>
                <span>
                  {cell.audience === 'REGULAR' ? 'Regular' : 'Student'} ·{' '}
                  {cell.timing === 'EARLY' ? 'Early' : 'Standard'}
                </span>
                <strong>{amount !== null && currency ? money(amount, currency) : '—'}</strong>
              </div>
            );
          })}
        </div>
      </div>
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {conference.modules.registration === true ? null : (
        <Message tone="attention">
          Registration and payment is switched off, so nobody is charged yet. Set the fees here, and
          the registration date under Dates and phases, then switch it on under Features.
        </Message>
      )}
      <LockedSection title="Registration fees" editing={editing} onEdit={() => setEditing(true)}>
        <div className={flow.stack}>
          <p className={flow.small}>
            The fee to register one accepted paper. The early price runs until the date set under
            Dates and phases.
          </p>
          <SelectField
            label="Currency"
            value={currency}
            onChange={(event) => {
              setCurrency(event.target.value);
              touch();
            }}
          >
            <option value="">Choose a currency</option>
            {[...new Set([...CURRENCIES, ...(currency ? [currency] : [])])].map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </SelectField>
          <div className={f.fields}>
            {cells.map((cell) => {
              const key: CellKey = `${cell.audience}:${cell.timing}`;
              return (
                <TextField
                  key={key}
                  label={cell.label}
                  inputMode="decimal"
                  value={amounts[key]}
                  onChange={(event) => {
                    setAmounts({ ...amounts, [key]: event.target.value });
                    touch();
                  }}
                />
              );
            })}
          </div>
          {studentRate ? null : (
            <p className={flow.small}>
              There is one rate for everyone. A lower student fee appears here when Student rate is
              switched on under Features.
            </p>
          )}
          <TextField
            label="Each further paper by the same author (optional)"
            hint="What a second and later accepted paper costs. Empty means the same fee as the first."
            inputMode="decimal"
            value={extra}
            onChange={(event) => {
              setExtra(event.target.value);
              touch();
            }}
          />
        </div>
      </LockedSection>

      <LockedSection
        title="A local price for one country (optional)"
        editing={editing}
        onEdit={() => setEditing(true)}
      >
        <div className={flow.stack}>
          <p className={flow.small}>
            People billed in this country pay in its currency, at the rate you set. Everyone else
            pays in the main currency. Each payment keeps the price it was made at.
          </p>
          <div className={f.fields}>
            <SelectField
              label="Country"
              value={local.country}
              onChange={(event) => {
                setLocal({ ...local, country: event.target.value });
                touch();
              }}
            >
              <option value="">No local price</option>
              {BILLING_COUNTRIES.map((code) => (
                <option key={code} value={code}>
                  {countryName(code)}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Its currency"
              value={local.currency}
              onChange={(event) => {
                setLocal({ ...local, currency: event.target.value });
                touch();
              }}
            >
              <option value="">Choose a currency</option>
              {[...new Set([...CURRENCIES, ...(local.currency ? [local.currency] : [])])].map(
                (code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ),
              )}
            </SelectField>
            <TextField
              label={`One ${currency || 'unit'} in that currency`}
              inputMode="decimal"
              value={local.rate}
              onChange={(event) => {
                setLocal({ ...local, rate: event.target.value });
                touch();
              }}
            />
          </div>
          {usesLocal ? (
            <div>
              <Button
                kind="quiet"
                onClick={() => {
                  setLocal({ country: '', currency: '', rate: '' });
                  touch();
                }}
              >
                Remove the local price
              </Button>
            </div>
          ) : null}
          {changed && problems.length > 0 ? (
            <Message tone="attention">
              Before this can be saved:
              <ul className={flow.list}>
                {problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </Message>
          ) : null}
          {editing ? (
            <div className={flow.row}>
              <Button
                kind="main"
                busy={busy}
                disabled={!changed || problems.length > 0}
                onClick={() => void save()}
              >
                Save fees
              </Button>
              <Button kind="quiet" onClick={reset}>
                Cancel
              </Button>
            </div>
          ) : null}
        </div>
      </LockedSection>
    </div>
  );
}
