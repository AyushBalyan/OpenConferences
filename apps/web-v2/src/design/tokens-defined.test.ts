import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenCss } from './themes';

const SRC = join(__dirname, '..');

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return stylesheets(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

describe('design tokens in stylesheets', () => {
  it('uses only tokens that exist', () => {
    // A token that does not exist is not an error in CSS: the rule is silently dropped.
    const defined = new Set(tokenCss().match(/--[a-z0-9-]+(?=\s*:)/g));
    const unknown: string[] = [];
    for (const file of stylesheets(SRC)) {
      for (const used of readFileSync(file, 'utf8').match(/var\(--[a-z0-9-]+/g) ?? []) {
        const name = used.slice(4);
        if (!defined.has(name)) unknown.push(`${file.slice(SRC.length + 1)}: ${name}`);
      }
    }
    expect([...new Set(unknown)]).toEqual([]);
  });
});
