/** One row of an outreach list, as the server takes it. */
export interface OutreachRow {
  name: string;
  email: string;
  topic: string;
  paper: string;
  rowNumber: number;
}

export const OUTREACH_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const OUTREACH_ROWS_MAX = 500;

/** Splits CSV text into rows of cells. Quoted cells may hold commas, quotes and line breaks. */
export function parseCsv(text: string, keepBlankRows = false): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  // A file saved by a spreadsheet may start with an invisible byte-order mark.
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',' || char === ';' || char === '\t') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return keepBlankRows ? rows : rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

const HEADINGS: Record<keyof Omit<OutreachRow, 'rowNumber'>, string[]> = {
  name: ['name', 'full name'],
  email: ['email', 'e-mail', 'email address'],
  topic: ['topic', 'research topic', 'area'],
  paper: ['paper', 'paper title', 'papertitle', 'paper_title'],
};

/**
 * Reads an outreach list. The first row names the columns: name, email, topic
 * and paper, in any order. Returns the rows, or the sentence that says what is
 * wrong with the file.
 */
export function readOutreachList(text: string): { rows: OutreachRow[] } | { problem: string } {
  const lines = parseCsv(text, true);
  const headerIndex = lines.findIndex((row) => row.some((cell) => cell.trim()));
  if (headerIndex < 0 || headerIndex === lines.length - 1)
    return {
      problem: 'The file needs a first row with the column names, and at least one person.',
    };
  const head = lines[headerIndex]!.map((value) => value.trim().toLowerCase());
  const column = {} as Record<keyof typeof HEADINGS, number>;
  for (const key of Object.keys(HEADINGS) as (keyof typeof HEADINGS)[]) {
    column[key] = head.findIndex((value) => HEADINGS[key].includes(value));
    if (column[key] < 0)
      return {
        problem: `The file has no “${key}” column. It needs four columns: name, email, topic and paper.`,
      };
  }
  const people = lines
    .map((cells, index) => ({ cells, rowNumber: index + 1 }))
    .filter(
      ({ cells, rowNumber }) => rowNumber > headerIndex + 1 && cells.some((cell) => cell.trim()),
    );
  if (!people.length) return { problem: 'Add at least one person below the column names.' };
  if (people.length > OUTREACH_ROWS_MAX)
    return {
      problem: `The file has ${people.length} people. One campaign takes at most ${OUTREACH_ROWS_MAX}; split the list.`,
    };
  return {
    rows: people.map(({ cells, rowNumber }) => ({
      name: (cells[column.name] ?? '').trim(),
      email: (cells[column.email] ?? '').trim(),
      topic: (cells[column.topic] ?? '').trim(),
      paper: (cells[column.paper] ?? '').trim(),
      // The row as a spreadsheet numbers it, counting the heading row.
      rowNumber,
    })),
  };
}
