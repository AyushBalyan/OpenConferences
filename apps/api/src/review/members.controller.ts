import { Controller, UseGuards } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { conferencesContract } from '@openconferences/contracts';
import type { RoleKind } from '@openconferences/db';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireMfa } from '../common/decorators/require-mfa.decorator';
import { RequireRole } from '../common/decorators/require-role.decorator';
import { RoleGrants } from '../common/decorators/role-grants.decorator';
import { AuthGuard } from '../common/guards/auth.guard';
import { MembershipGuard } from '../common/guards/membership.guard';
import { MembersService } from './members.service';

/**
 * Adding and removing members. The routes belong to the conference's
 * contract; they are handled here because adding someone without an account
 * issues an invitation.
 */
@Controller()
@UseGuards(AuthGuard, MembershipGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @TsRestHandler(conferencesContract.addMember)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  @RequireMfa()
  addMember(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(conferencesContract.addMember, async ({ params, body }) => ({
      status: 201 as const,
      body: await this.members.add(user.id, params.id, body, roles),
    }));
  }

  @TsRestHandler(conferencesContract.removeMember)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  @RequireMfa()
  removeMember(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(conferencesContract.removeMember, async ({ params, body }) => ({
      status: 200 as const,
      body: await this.members.remove(user.id, params.id, body, roles),
    }));
  }
}
