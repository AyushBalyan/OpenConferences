import { Inject, Injectable, ConflictException, UnauthorizedException } from '@nestjs/common';
import type { IncomingHttpHeaders } from 'node:http';
import type Redis from 'ioredis';
import { fromNodeHeaders } from 'better-auth/node';
import { getConfig } from '@openconferences/config/env';
import { REDIS_CLIENT } from '../redis/redis.module';
import { AuditService } from '../audit/audit.service';
import { NotificationPublisher } from '../messaging/notification.publisher';
import {
  createAuthInstance,
  type AuthInstance,
  type ReviewerInvitationMagicLinkMetadata,
} from './auth.config';
import type { AuthSession, AuthUser } from './auth.types';
import { withTenantContext } from '@openconferences/db';
import {
  needsProfileSetup,
  userHasCredentialPassword,
  userMustUseSignInCodes,
} from './account-profile.util';

export type SignInMagicLinkInput = {
  email: string;
  name?: string;
  callbackURL?: string;
  errorCallbackURL?: string;
  metadata?: ReviewerInvitationMagicLinkMetadata;
};

@Injectable()
export class AuthService {
  readonly auth: AuthInstance;

  constructor(
    @Inject(REDIS_CLIENT) redis: Redis,
    notifications: NotificationPublisher,
    audit: AuditService,
  ) {
    this.auth = createAuthInstance({ redis, notifications, audit });
  }

  private internalAuthHeaders(): Headers {
    const config = getConfig();
    const authHost = new URL(config.auth.url).host;

    return fromNodeHeaders({
      host: authHost,
      origin: config.webUrl,
      'user-agent': 'OpenConferences/Internal',
    });
  }

  async signInMagicLink(input: SignInMagicLinkInput): Promise<void> {
    await this.auth.api.signInMagicLink({
      body: input,
      headers: this.internalAuthHeaders(),
    });
  }

  sessionHeaders(headers: IncomingHttpHeaders): Headers {
    return fromNodeHeaders(headers);
  }

  async getAccountProfile(user: AuthUser) {
    const hasPassword = await userHasCredentialPassword(user.id);
    const [record, signInCodesRequired] = await Promise.all([
      withTenantContext({ userId: user.id }, (tx) =>
        tx.user.findUnique({
          where: { id: user.id },
          select: { name: true, affiliation: true, researchFields: true },
        }),
      ),
      userMustUseSignInCodes(user.id),
    ]);

    return {
      hasPassword,
      needsProfileSetup: needsProfileSetup({
        name: user.name,
        email: user.email,
        hasPassword,
      }),
      // Read from the database, so a change made a moment ago is already there.
      name: record?.name ?? user.name,
      affiliation: record?.affiliation ?? null,
      researchFields: record?.researchFields ?? [],
      signInCodesRequired,
    };
  }

  /** Changes what a person may change about themselves. Fields left out stay as they are. */
  async updateProfile(
    headers: IncomingHttpHeaders,
    userId: string,
    input: { name?: string; affiliation?: string | null; researchFields?: string[] },
  ): Promise<void> {
    if (input.name !== undefined) {
      // Through the sign-in service, so the name in the session changes too.
      await this.auth.api.updateUser({
        body: { name: input.name },
        headers: this.sessionHeaders(headers),
      });
    }
    if (input.affiliation !== undefined || input.researchFields !== undefined) {
      await withTenantContext({ userId }, (tx) =>
        tx.user.update({
          where: { id: userId },
          data: {
            ...(input.affiliation !== undefined
              ? { affiliation: input.affiliation?.trim() ? input.affiliation.trim() : null }
              : {}),
            ...(input.researchFields !== undefined ? { researchFields: input.researchFields } : {}),
          },
        }),
      );
    }
  }

  /** Gives a first password to an account that has none, such as one made from an invitation. */
  async setFirstPassword(headers: IncomingHttpHeaders, userId: string, password: string) {
    if (await userHasCredentialPassword(userId)) {
      throw new ConflictException('This account already has a password');
    }
    await this.auth.api.setPassword({
      body: { newPassword: password },
      headers: this.sessionHeaders(headers),
    });
  }

  async setupAccount(
    headers: IncomingHttpHeaders,
    input: { name: string; newPassword: string },
  ): Promise<void> {
    const session = await this.getSession(headers);
    if (!session) {
      throw new UnauthorizedException('Authentication required');
    }

    const hasPassword = await userHasCredentialPassword(session.user.id);
    if (hasPassword) {
      throw new ConflictException('Account already has a password');
    }

    const requestHeaders = this.sessionHeaders(headers);

    await this.auth.api.updateUser({
      body: { name: input.name.trim() },
      headers: requestHeaders,
    });

    await this.auth.api.setPassword({
      body: { newPassword: input.newPassword },
      headers: requestHeaders,
    });
  }

  async getSession(headers: IncomingHttpHeaders): Promise<AuthSession | null> {
    const session = await this.auth.api.getSession({
      headers: fromNodeHeaders(headers),
    });

    if (!session) {
      return null;
    }

    return {
      user: this.toAuthUser(session.user),
      session: {
        id: session.session.id,
        token: session.session.token,
        expiresAt: session.session.expiresAt,
      },
    };
  }

  toAuthUser(user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
    image?: string | null;
    twoFactorEnabled?: boolean | null;
    createdAt: Date;
  }): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      image: user.image ?? null,
      twoFactorEnabled: user.twoFactorEnabled ?? null,
      createdAt: user.createdAt,
    };
  }
}
