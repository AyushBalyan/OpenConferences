import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const conference = join(__dirname, 'c', '[conferenceId]');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('screens inside a conference are static pages', () => {
  const layout = readFileSync(join(conference, 'layout.tsx'), 'utf8');

  it('the layout builds each address once and builds none ahead of time', () => {
    expect(layout).toMatch(/export const dynamic = 'force-static'/);
    expect(layout).toMatch(/export function generateStaticParams\(\)/);
  });

  it('an address that is not a conference id is not found, so it is never kept', () => {
    expect(layout).toMatch(/if \(!UUID\.test\(conferenceId\)\) notFound\(\)/);
  });

  it('no screen reads the request on the server, which would make it dynamic again', () => {
    for (const path of files(conference).filter((name) => /\.tsx?$/.test(name))) {
      const source = readFileSync(path, 'utf8');
      expect(source, path).not.toMatch(/\b(cookies|headers|draftMode)\(\)/);
      expect(source, path).not.toMatch(/searchParams\s*[:}]/);
      expect(source, path).not.toMatch(/export const dynamic = 'force-dynamic'/);
    }
  });

  it('has no loading boundary: one would keep a skeleton up for at least 300 ms', () => {
    expect(files(conference).filter((name) => /loading\.tsx$/.test(name))).toEqual([]);
  });
});
