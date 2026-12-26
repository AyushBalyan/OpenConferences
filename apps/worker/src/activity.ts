import { withTenantContext, type Prisma } from '@openconferences/db';

export const operational = {
  deletedAt: null,
  status: { notIn: ['COMPLETED', 'ARCHIVED'] },
} satisfies Prisma.ConferenceWhereInput;

export async function isOperational(id?: string) {
  return withTenantContext({}, async (tx) =>
    Boolean(
      await tx.conference.findFirst({
        where: { ...operational, ...(id ? { id } : {}) },
        select: { id: true },
      }),
    ),
  );
}

// Replace just the subscriptions whose polling rate changes. In-flight jobs finish normally.
export function adaptivePolling(stop: (id: string) => Promise<void>) {
  const subscriptions = new Map<string, { id: string; idle: boolean }>();
  return async (name: string, idle: boolean, start: () => Promise<string>) => {
    const previous = subscriptions.get(name);
    if (previous?.idle === idle) return;
    const id = await start();
    subscriptions.set(name, { id, idle });
    if (previous) await stop(previous.id);
  };
}
