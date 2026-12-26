import { expect, it, vi } from 'vitest';
import { adaptivePolling, isOperational } from './activity.js';
const findFirst = vi.hoisted(() => vi.fn());
vi.mock('@openconferences/db', () => ({
  withTenantContext: (_: unknown, run: (tx: unknown) => unknown) =>
    run({ conference: { findFirst } }),
}));
it('stays idle while closed, then resumes on a new conference without duplicate workers', async () => {
  const stop = vi.fn().mockResolvedValue(undefined);
  const start = vi.fn().mockResolvedValueOnce('slow').mockResolvedValueOnce('fast');
  const subscribe = adaptivePolling(stop);
  for (const row of [null, null, { id: 'new' }, { id: 'new' }]) {
    findFirst.mockResolvedValueOnce(row);
    await subscribe('invitations', !(await isOperational()), start);
  }
  expect(findFirst).toHaveBeenCalledWith({
    where: { deletedAt: null, status: { notIn: ['COMPLETED', 'ARCHIVED'] } },
    select: { id: true },
  });
  expect(start).toHaveBeenCalledTimes(2);
  expect(stop.mock.calls).toEqual([['slow']]);
});
