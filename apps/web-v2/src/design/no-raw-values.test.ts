import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const DESIGN = fileURLToPath(new URL('.', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return `${path}/`.startsWith(DESIGN) ? [] : files(path);
    return /\.(css|ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

// A hex colour, or a colour function with literal numbers in it.
const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\(\s*[\d.]/;
const RAW_FONT = /font-family:\s*(?!\s|var\(|inherit|ui-monospace)/;

describe('design tokens are the only source of values', () => {
  const sources = files(SRC).map((path) => ({
    path: relative(SRC, path),
    lines: readFileSync(path, 'utf8').split('\n'),
  }));

  it('finds source files to check', () => {
    expect(sources.length).toBeGreaterThan(5);
  });

  it('has no colour written outside src/design', () => {
    const found = sources.flatMap(({ path, lines }) =>
      lines.flatMap((line, index) => (RAW_COLOUR.test(line) ? [`${path}:${index + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });

  it('has no font named outside src/design', () => {
    const found = sources.flatMap(({ path, lines }) =>
      lines.flatMap((line, index) => (RAW_FONT.test(line) ? [`${path}:${index + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
