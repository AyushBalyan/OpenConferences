import { describe, expect, it } from 'vitest';
import { matchesWords } from './review-panels';

describe('matchesWords', () => {
  const person = ['Rosa Pereira', 'reviewer3@example.org', 'tide gauges', 'sediment'];

  it('finds everyone when nothing is typed', () => {
    expect(matchesWords('', person)).toBe(true);
    expect(matchesWords('   ', person)).toBe(true);
  });

  it('looks in the name, the email and the fields, whatever the case', () => {
    expect(matchesWords('rosa', person)).toBe(true);
    expect(matchesWords('REVIEWER3', person)).toBe(true);
    expect(matchesWords('Tide', person)).toBe(true);
  });

  it('wants every word typed, in any order', () => {
    expect(matchesWords('pereira rosa', person)).toBe(true);
    expect(matchesWords('rosa rivers', person)).toBe(false);
  });
});
