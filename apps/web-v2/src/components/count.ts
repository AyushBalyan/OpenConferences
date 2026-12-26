/**
 * A figure on its way from nothing to its value: the text with every number in
 * it scaled by `progress` (0 to 1). "3 of 7" at a half is "2 of 4". Digits after
 * a decimal point and commas between thousands are kept as they were written.
 * At 1 the text is returned untouched, so whatever is finally shown is exactly
 * what was given.
 */
export function countAt(text: string, progress: number): string {
  if (progress >= 1) return text;
  const part = Math.max(0, progress);
  return text.replace(/\d[\d,]*(?:\.\d+)?/g, (written) => {
    const decimals = written.includes('.') ? written.length - written.indexOf('.') - 1 : 0;
    const value = Number(written.replace(/,/g, '')) * part;
    return value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: written.includes(','),
    });
  });
}

/** Fast at first, then settling: the curve the rest of the motion uses, near enough. */
export function settle(progress: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, progress)), 4);
}
