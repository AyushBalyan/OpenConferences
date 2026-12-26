import { Controller, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { authContract } from '@openconferences/contracts';
import { AuthGuard } from '../common/guards/auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from './auth.types';
import { AuthService } from './auth.service';
import { MeDashboardService } from './me-dashboard.service';

@Controller()
export class MeController {
  constructor(
    private readonly authService: AuthService,
    private readonly meDashboard: MeDashboardService,
  ) {}

  @TsRestHandler(authContract.me)
  @UseGuards(AuthGuard)
  getMe(@CurrentUser() user: AuthUser | undefined) {
    return tsRestHandler(authContract.me, async () => {
      if (!user) {
        throw new UnauthorizedException('Authentication required');
      }

      return { status: 200 as const, body: await this.profileOf(user) };
    });
  }

  private async profileOf(user: AuthUser) {
    const account = await this.authService.getAccountProfile(user);
    return {
      id: user.id,
      email: user.email,
      name: account.name,
      emailVerified: user.emailVerified,
      image: user.image ?? null,
      twoFactorEnabled: user.twoFactorEnabled ?? null,
      createdAt: user.createdAt.toISOString(),
      hasPassword: account.hasPassword,
      needsProfileSetup: account.needsProfileSetup,
      affiliation: account.affiliation,
      researchFields: account.researchFields,
      signInCodesRequired: account.signInCodesRequired,
    };
  }

  @TsRestHandler(authContract.updateMe)
  @UseGuards(AuthGuard)
  updateMe(@Req() req: Request, @CurrentUser() user: AuthUser | undefined) {
    return tsRestHandler(authContract.updateMe, async ({ body }) => {
      if (!user) {
        throw new UnauthorizedException('Authentication required');
      }
      await this.authService.updateProfile(req.headers, user.id, body);
      return { status: 200 as const, body: await this.profileOf(user) };
    });
  }

  @TsRestHandler(authContract.setFirstPassword)
  @UseGuards(AuthGuard)
  setFirstPassword(@Req() req: Request, @CurrentUser() user: AuthUser | undefined) {
    return tsRestHandler(authContract.setFirstPassword, async ({ body }) => {
      if (!user) {
        throw new UnauthorizedException('Authentication required');
      }
      await this.authService.setFirstPassword(req.headers, user.id, body.password);
      return { status: 200 as const, body: { message: 'Password set' } };
    });
  }

  @TsRestHandler(authContract.setupAccount)
  @UseGuards(AuthGuard)
  setupAccount(@Req() req: Request, @CurrentUser() user: AuthUser | undefined) {
    return tsRestHandler(authContract.setupAccount, async ({ body }) => {
      if (!user) {
        throw new UnauthorizedException('Authentication required');
      }

      await this.authService.setupAccount(req.headers, {
        name: body.name,
        newPassword: body.password,
      });

      return {
        status: 200 as const,
        body: { message: 'Account profile updated' },
      };
    });
  }

  @TsRestHandler(authContract.dashboard)
  @UseGuards(AuthGuard)
  getDashboard(@CurrentUser() user: AuthUser | undefined) {
    return tsRestHandler(authContract.dashboard, async () => {
      if (!user) {
        throw new UnauthorizedException('Authentication required');
      }

      const dashboard = await this.meDashboard.getDashboard(user.id);
      return { status: 200 as const, body: dashboard };
    });
  }
}
