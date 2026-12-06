import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  FRESH_MS,
  KEEP_MS,
  currentGeneration,
  forgetEverything,
  recall,
  remember,
  sameData,
} from './remembered';

beforeEach(() => forgetEverything());

describe('what screens remember', () => {
  it('gives back what was kept, and says it is fresh for 30 seconds', () => {
    remember('overview:["c1"]', { papers: 3 }, currentGeneration(), 1_000);
    expect(recall('overview:["c1"]', 1_000 + FRESH_MS - 1)).toEqual({
      data: { papers: 3 },
      fresh: true,
    });
    expect(recall('overview:["c1"]', 1_000 + FRESH_MS)).toEqual({
      data: { papers: 3 },
      fresh: false,
    });
  });

  it('keeps each key apart', () => {
    remember('overview:["c1"]', 'one', currentGeneration());
    expect(recall('overview:["c2"]')).toBeNull();
    expect(recall('reviews:["c1"]')).toBeNull();
  });

  it('forgets after ten minutes', () => {
    remember('home:[]', 'old', currentGeneration(), 0);
    expect(recall('home:[]', KEEP_MS - 1)?.data).toBe('old');
    expect(recall('home:[]', KEEP_MS)).toBeNull();
  });

  it('forgets everything at once', () => {
    remember('a:[]', 1, currentGeneration());
    remember('b:[]', 2, currentGeneration());
    forgetEverything();
    expect(recall('a:[]')).toBeNull();
    expect(recall('b:[]')).toBeNull();
  });

  it('does not keep a load that was under way when everything was forgotten', () => {
    const startedIn = currentGeneration();
    forgetEverything(); // a save, while the load was still running
    remember('submissions:["c1"]', ['read before the save'], startedIn);
    expect(recall('submissions:["c1"]')).toBeNull();
  });

  it('replaces what was kept under the same key', () => {
    remember('a:[]', 'first', currentGeneration(), 0);
    remember('a:[]', 'second', currentGeneration(), 5);
    expect(recall('a:[]', 6)?.data).toBe('second');
  });

  it('holds a bounded number of loads, dropping the oldest', () => {
    for (let index = 0; index < 320; index += 1)
      remember(`k${index}:[]`, index, currentGeneration(), index);
    expect(recall('k0:[]', 400)).toBeNull();
    expect(recall('k319:[]', 400)?.data).toBe(319);
  });
});

describe('sameData', () => {
  it('says equal answers are the same, whatever object they arrive in', () => {
    expect(sameData({ a: [1, { b: 'x' }] }, { a: [1, { b: 'x' }] })).toBe(true);
    expect(sameData({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameData(null, null)).toBe(true);
    expect(sameData([], {})).toBe(false);
  });
});

describe('the names loads are remembered under', () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });
  }
  const uses = sources(join(__dirname, '..')).flatMap((path) =>
    [...readFileSync(path, 'utf8').matchAll(/remember: '([a-z-]+)'/g)].map((match) => ({
      name: match[1]!,
      path,
    })),
  );

  it('are each used by one load, so two screens never share an answer by accident', () => {
    // The organisation list is the one load that two screens share on purpose.
    const shared = new Set(['organisations']);
    const seen = new Map<string, string>();
    for (const use of uses) {
      if (shared.has(use.name)) continue;
      expect(seen.get(use.name), `"${use.name}" is used in two places`).toBeUndefined();
      seen.set(use.name, use.path);
    }
    expect(uses.length).toBeGreaterThan(20);
  });

  it('never include the session, money, or anything that is polled', () => {
    const never = ['session', 'profile', 'registration', 'payment', 'paper-page', 'integrations'];
    for (const use of uses)
      expect(
        never.some((word) => use.name.includes(word)),
        use.name,
      ).toBe(false);
    const session = readFileSync(join(__dirname, '..', 'shell', 'session.tsx'), 'utf8');
    expect(session).not.toMatch(/remember:/);
  });
});
