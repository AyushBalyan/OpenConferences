import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { getConfig } from '@openconferences/config/env';
import { generateId, prisma } from '@openconferences/db';

const TEST_PASSWORD = 'TestPassword123!';

export type SessionUser = { userId: string; cookie: string };

export type CreateUserOptions = {
  /** Defaults to true. Pass false to test the unverified-address paths. */
  emailVerified?: boolean;
  /**
   * Marks the account as having email codes on, which privileged routes
   * require. It is set after signing in, so the sign-in itself needs no code.
   */
  twoFactorEnabled?: boolean;
};

/** Creates a user with a password, signs in through the real endpoint and
 * returns the session cookie to send with later requests. */
export async function createUserWithSession(
  app: INestApplication,
  email: string,
  name: string,
  options: CreateUserOptions = {},
): Promise<SessionUser> {
  const { hashPassword } = await import('better-auth/crypto');
  const userId = generateId();
  const passwordHash = await hashPassword(TEST_PASSWORD);

  await prisma.user.create({
    data: {
      id: userId,
      email,
      name,
      emailVerified: options.emailVerified ?? true,
      accounts: {
        create: {
          id: generateId(),
          accountId: userId,
          providerId: 'credential',
          password: passwordHash,
        },
      },
    },
  });

  const signIn = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .set('Origin', getConfig().api.corsOrigins[0] ?? 'http://localhost:3000')
    .send({ email, password: TEST_PASSWORD });

  if (signIn.status !== 200) {
    throw new Error(`Sign-in failed for ${email}: ${signIn.status} ${JSON.stringify(signIn.body)}`);
  }

  if (options.twoFactorEnabled) {
    await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
  }

  return { userId, cookie: cookieHeader(signIn.headers['set-cookie']) };
}

/** Turns a Set-Cookie response header into the value of a Cookie request header. */
export function cookieHeader(setCookie: string | string[] | undefined): string {
  if (!setCookie) return '';
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
  return cookies
    .map((cookie) => cookie?.split(';')[0])
    .filter(Boolean)
    .join('; ');
}
