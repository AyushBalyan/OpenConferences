import { describe, expect, it } from 'vitest';
import {
  actionInWords,
  activeKeys,
  diffLines,
  keyState,
  withScope,
  withoutScope,
} from './integrations';

describe('permissions of an integration', () => {
  it('ticks what a permission depends on', () => {
    expect(withScope(['papers:read'], 'assignments:write')).toEqual([
      'papers:read',
      'reviewers:read',
      'assignments:read',
      'assignments:write',
    ]);
    expect(withScope([], 'authors:contacts:read')).toEqual([
      'papers:read',
      'authors:read',
      'authors:contacts:read',
    ]);
  });

  it('unticks everything that depended on a permission', () => {
    expect(
      withoutScope(
        ['papers:read', 'reviewers:read', 'assignments:read', 'assignments:write'],
        'assignments:read',
      ),
    ).toEqual(['papers:read', 'reviewers:read']);
    expect(
      withoutScope(['papers:read', 'authors:read', 'authors:contacts:read'], 'papers:read'),
    ).toEqual([]);
  });
});

describe('keys', () => {
  const now = new Date('2026-12-10T00:00:00.000Z');
  const key = (revokedAt: string | null, expiresAt: string) => ({ revokedAt, expiresAt });
  it('are active until they expire or are revoked', () => {
    expect(keyState(key(null, '2027-01-01T00:00:00.000Z'), now)).toBe('active');
    expect(keyState(key(null, '2026-12-01T00:00:00.000Z'), now)).toBe('expired');
    expect(keyState(key('2026-12-05T00:00:00.000Z', '2027-01-01T00:00:00.000Z'), now)).toBe(
      'revoked',
    );
    expect(
      activeKeys(
        {
          keys: [
            key(null, '2027-01-01T00:00:00.000Z'),
            key(null, '2026-12-01T00:00:00.000Z'),
          ] as never,
        },
        now,
      ),
    ).toBe(1);
  });
});

describe('the audit log', () => {
  it('reads an action and its details as words', () => {
    expect(actionInWords('integration.key_issued')).toBe('Integration key issued');
    expect(diffLines({ role: 'CHAIR', count: 2, to: null })).toEqual([
      'role: CHAIR',
      'count: 2',
      'to: nothing',
    ]);
    expect(diffLines(null)).toEqual([]);
  });
});

it('keeps the full change and masks nested credential values', () => {
  const note = 'A'.repeat(480);
  const [line] = diffLines({
    changes: {
      note,
      accessToken: 'test-value',
      items: [{ api_key: 'private-value' }],
      example: 'ocbot_v1.example.test',
    },
  });
  expect(line).toContain(note);
  expect(line).not.toMatch(/test-value|private-value|ocbot_v1/);
  expect(line?.match(/\[hidden\]/g)).toHaveLength(3);
});
