/**
 * Money is stored in minor units (cents, paise) as whole numbers. These are
 * the only functions that turn it into something a person reads.
 */

/** How many decimal places a currency has: 2 for most, 0 for yen, 3 for dinars. */
export function minorUnitDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** An amount in minor units as a plain decimal number of the currency. */
export function majorAmount(amountMinor: number, currency: string): number {
  return amountMinor / 10 ** minorUnitDigits(currency);
}

/** The amount with its decimals, then the currency code. Used in emails and logs, where no locale is known. */
export function formatMoney(amountMinor: number, currency: string): string {
  return `${majorAmount(amountMinor, currency).toFixed(minorUnitDigits(currency))} ${currency}`;
}
