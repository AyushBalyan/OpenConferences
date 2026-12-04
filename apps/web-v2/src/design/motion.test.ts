import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function stylesheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return stylesheets(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

/** The text of a stylesheet with every reduced-motion block taken out. */
function outsideMotionBlocks(css: string): string {
  let out = '';
  let index = 0;
  for (;;) {
    const start = css.indexOf('@media (prefers-reduced-motion', index);
    if (start < 0) return out + css.slice(index);
    out += css.slice(index, start);
    let depth = 0;
    let end = css.indexOf('{', start);
    do {
      if (css[end] === '{') depth += 1;
      if (css[end] === '}') depth -= 1;
      end += 1;
    } while (depth > 0 && end < css.length);
    index = end;
  }
}

describe('motion is decoration', () => {
  const sheets = stylesheets(SRC).map((path) => ({
    path: relative(SRC, path),
    rest: outsideMotionBlocks(readFileSync(path, 'utf8')),
  }));

  it('finds stylesheets to check', () => {
    expect(sheets.length).toBeGreaterThan(3);
  });

  // The spinner is the one exception: it is switched off, not on, for reduced motion.
  it('moves things only for people who have not asked for less motion', () => {
    const found = sheets.flatMap(({ path, rest }) =>
      rest
        .split('\n')
        .filter((line) => /^\s*(transition|animation)(-[a-z]+)?:/.test(line))
        .filter((line) => !line.includes('spin'))
        .map((line) => `${path}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });
});
