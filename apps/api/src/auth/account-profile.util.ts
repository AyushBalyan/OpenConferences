import { withTenantContext } from '@openconferences/db';
import { MFA_REQUIRED_ROLES } from '../tenancy/role-hierarchy';

export function isPlaceholderDisplayName(name: string, email: string): boolean {
  const normalizedName = name.trim().toLowerCase();
  const localPart = email.split('@')[0]?.trim().toLowerCase() ?? '';
  return normalizedName.length > 0 && localPart.length > 0 && normalizedName === localPart;
}

export async function userHasCredentialPassword(userId: string): Promise<boolean> {
  const account = await withTenantContext({}, async (tx) =>
    tx.account.findFirst({
      where: {
        userId,
        providerId: 'credential',
        password: { not: null },
      },
      select: { id: true },
    }),
  );

  return account != null;
}

export function needsProfileSetup(input: {
  name: string;
  email: string;
  hasPassword: boolean;
}): boolean {
  return !input.hasPassword || isPlaceholderDisplayName(input.name, input.email);
}

/**
 * True when the person holds, anywhere, a role that must use the second
 * sign-in step. Such a person cannot switch sign-in codes off.
 */
export async function userMustUseSignInCodes(userId: string): Promise<boolean> {
  const grant = await withTenantContext({ userId }, async (tx) =>
    tx.roleGrant.findFirst({
      where: { role: { in: MFA_REQUIRED_ROLES }, membership: { userId } },
      select: { id: true },
    }),
  );
  return grant != null;
}
