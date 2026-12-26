import { All, Controller, HttpException, HttpStatus, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { getConfig } from '@openconferences/config/env';
import { invitationLinkProblem, type InvitationLinkProblem } from '../review/invitation-links';
import { AuthService } from './auth.service';
import { userMustUseSignInCodes } from './account-profile.util';
import { LockoutService } from './lockout.service';
import { AuditService } from '../audit/audit.service';
import { TurnstileService } from '../turnstile/turnstile.service';

@Controller('auth')
export class AuthController {
  private readonly nodeHandler: ReturnType<typeof toNodeHandler>;

  constructor(
    private readonly authService: AuthService,
    private readonly lockout: LockoutService,
    private readonly audit: AuditService,
    private readonly turnstile: TurnstileService,
  ) {
    this.nodeHandler = toNodeHandler(this.authService.auth);
  }

  @All('*path')
  async handleBetterAuth(@Req() req: Request, @Res() res: Response): Promise<void> {
    const isSignUp = req.path.endsWith('/sign-up/email') && req.method === 'POST';
    const isSignIn = req.path.endsWith('/sign-in/email') && req.method === 'POST';
    const isMagicLinkRequest = req.path.endsWith('/sign-in/magic-link') && req.method === 'POST';
    const isMfa = req.path.includes('two-factor') && req.method === 'POST';
    let email: string | undefined;

    if (isMagicLinkRequest) {
      throw new HttpException(
        {
          type: 'https://errors.openconf.dev/forbidden',
          title: 'Forbidden',
          status: HttpStatus.FORBIDDEN,
          detail: 'Magic link sign-in is not available',
          instance: req.url,
        },
        HttpStatus.FORBIDDEN,
      );
    }

    // The sign-in link in a reviewer invitation lives exactly as long as the
    // invitation (decision D20). Once the invitation has expired, been removed
    // or been declined, the link no longer signs anyone in.
    if (req.path.endsWith('/magic-link/verify') && req.method === 'GET') {
      const problem = await this.invitationProblemOf(req);
      if (problem) {
        const back = this.safeWebAddress(req.query.errorCallbackURL);
        if (back) {
          back.searchParams.set('error', problem);
          res.redirect(302, back.toString());
          return;
        }
        throw new HttpException(
          {
            type: 'https://errors.openconf.dev/gone',
            title: 'Gone',
            status: HttpStatus.GONE,
            detail: 'This invitation can no longer be used',
            code: problem,
            instance: req.path,
          },
          HttpStatus.GONE,
        );
      }
    }

    // Chairs, organisers and organisation admins must keep sign-in codes on
    // (decision D22), so switching them off is refused for those people.
    if (req.path.endsWith('/two-factor/disable') && req.method === 'POST') {
      const session = await this.authService.getSession(req.headers);
      if (session && (await userMustUseSignInCodes(session.user.id))) {
        throw new HttpException(
          {
            type: 'https://errors.openconf.dev/forbidden',
            title: 'Forbidden',
            status: HttpStatus.FORBIDDEN,
            detail:
              'Sign-in codes stay on while you are a chair, an organiser or an organisation admin',
            code: 'SIGN_IN_CODES_REQUIRED',
            instance: req.url,
          },
          HttpStatus.FORBIDDEN,
        );
      }
    }

    if ((isSignUp || isSignIn) && this.turnstile.isEnabled()) {
      const token = this.turnstile.extractToken(req);
      const valid = token ? await this.turnstile.verify(token, req.ip) : false;
      if (!valid) {
        throw new HttpException(
          {
            type: 'https://errors.openconf.dev/forbidden',
            title: 'Forbidden',
            status: HttpStatus.FORBIDDEN,
            detail: 'Human verification failed. Please try again.',
            instance: req.url,
          },
          HttpStatus.FORBIDDEN,
        );
      }
    }

    if (isSignIn && req.body && typeof req.body === 'object' && 'email' in req.body) {
      email = String((req.body as { email: string }).email).toLowerCase();
      if (await this.lockout.isLocked(email)) {
        const retryAfter = await this.lockout.remainingSeconds(email);
        res.setHeader('Retry-After', String(retryAfter > 0 ? retryAfter : 900));
        throw new HttpException(
          {
            type: 'https://errors.openconf.dev/too-many-requests',
            title: 'Too Many Requests',
            status: HttpStatus.TOO_MANY_REQUESTS,
            detail: 'Account temporarily locked due to too many failed attempts',
            instance: req.url,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    res.on('finish', () => {
      void this.handleAfterAuth(req, res, isSignIn, isMfa, email);
    });

    await this.nodeHandler(req, res);
  }

  /** An address may be redirected to only when it is on the web app's own origin. */
  private safeWebAddress(value: unknown): URL | null {
    if (typeof value !== 'string') return null;
    try {
      const url = new URL(value);
      return url.origin === new URL(getConfig().webUrl).origin ? url : null;
    } catch {
      return null;
    }
  }

  /** The reason the invitation named in a sign-in link's return address is unusable, if any. */
  private async invitationProblemOf(req: Request): Promise<InvitationLinkProblem | null> {
    const callback = this.safeWebAddress(req.query.callbackURL);
    const token = callback?.searchParams.get('invitationToken');
    if (!token) return null;
    return invitationLinkProblem(token);
  }

  private async handleAfterAuth(
    req: Request,
    res: Response,
    isSignIn: boolean,
    isMfa: boolean,
    email?: string,
  ): Promise<void> {
    if (isSignIn && email) {
      if (res.statusCode >= 400) {
        await this.lockout.recordFailure(email);
        await this.audit.log({
          action: 'auth.login_failed',
          entity: 'user',
          diff: { email },
        });
      } else {
        await this.lockout.reset(email);
      }
    }

    if (isMfa && res.statusCode < 400) {
      const session = await this.authService.getSession(req.headers);
      const userId = session?.user.id;
      if (userId) {
        if (req.path.includes('enable')) {
          await this.audit.log({
            actorUserId: userId,
            action: 'auth.mfa_enrolled',
            entity: 'user',
            entityId: userId,
          });
        }
        if (req.path.includes('verify')) {
          await this.audit.log({
            actorUserId: userId,
            action: 'auth.mfa_verified',
            entity: 'user',
            entityId: userId,
          });
        }
      }
    }
  }
}
