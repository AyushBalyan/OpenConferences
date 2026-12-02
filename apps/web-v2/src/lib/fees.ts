/** Money typed by an organiser, such as "120" or "120.50", as minor units. Null when it is not an amount. */
export function toMinor(text: string): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** Minor units as the text of an amount field: 12000 becomes "120", 12050 becomes "120.50". */
export function fromMinor(minor: number | undefined | null): string {
  if (minor === undefined || minor === null) return '';
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

/** A stored name for a new track, made from what it is called: "Short papers" becomes "short-papers". */
export function slugFromName(name: string, taken: ReadonlySet<string>): string {
  let slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  if (!slug) slug = 'track';
  let unique = slug;
  for (let count = 2; taken.has(unique); count += 1) unique = `${slug}-${count}`;
  return unique;
}
