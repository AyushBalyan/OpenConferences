import { expect, it } from 'vitest';
import { reportCsv } from './reports';
it('protects spreadsheet labels and keeps negative figures numeric', () => {
  expect(reportCsv([['Institution', '  =test,"name"', -5]])).toContain(
    `"Institution","'  =test,""name""",-5`,
  );
});
