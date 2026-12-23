import { describe, expect, it } from 'vitest';
import { parseCsv, readOutreachList } from './outreach-csv';

describe('an outreach list', () => {
  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n"two\nlines",x,y\n\n')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['two\nlines', 'x', 'y'],
    ]);
  });

  it('finds the four columns in any order, and numbers rows as a spreadsheet does', () => {
    const read = readOutreachList(
      'Email;Name;Paper Title;Topic\n ada@example.org ;Ada Lovelace;Notes;Engines\n',
    );
    expect(read).toEqual({
      rows: [
        {
          name: 'Ada Lovelace',
          email: 'ada@example.org',
          topic: 'Engines',
          paper: 'Notes',
          rowNumber: 2,
        },
      ],
    });
  });

  it('preserves spreadsheet row numbers across blank rows', () => {
    const result = readOutreachList('name,email,topic,paper\n\nAda,,Water,Flow');
    expect('rows' in result && result.rows[0]?.rowNumber).toBe(3);
    expect(readOutreachList('name,email,topic,paper\n,,,')).toHaveProperty('problem');
  });
  it('says what is wrong with a file', () => {
    expect(readOutreachList('name,email\n')).toHaveProperty('problem');
    const missing = readOutreachList('name,email,topic\nA,a@example.org,T\n');
    expect('problem' in missing && missing.problem).toContain('“paper” column');
    const many = `name,email,topic,paper\n${'A,a@example.org,T,P\n'.repeat(501)}`;
    expect('problem' in readOutreachList(many) && true).toBe(true);
  });
});
