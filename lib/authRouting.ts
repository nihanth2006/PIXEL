import { ManufacturerApplicationStatus, PlatformRole } from '@/types';

export interface WorkspaceOption {
  role: PlatformRole;
  title: string;
  subtitle: string;
  badge: string;
  route: string;
  icon:
    | 'cart-outline'
    | 'cube-outline'
    | 'flask-outline'
    | 'shield-checkmark-outline'
    | 'key-outline';
}

export function routeForAuthorizedRole(
  role: PlatformRole,
  manufacturerStatus?: ManufacturerApplicationStatus | null
): string {
  switch (role) {
    case 'customer':
      return '/customer/(tabs)';
    case 'supplier':
      return '/supplier/(tabs)';
    case 'manufacturer':
      return manufacturerStatus === 'Approved'
        ? '/manufacturer/(tabs)'
        : '/manufacturer/onboarding-status';
    case 'manufacturer_verification_admin':
    case 'verification_admin':
    case 'super_admin':
      return '/manufacturer/admin-approvals';
  }
}

export function buildWorkspaceOptions(
  authorizedRoles: PlatformRole[],
  manufacturerStatus?: ManufacturerApplicationStatus | null
): WorkspaceOption[] {
  const unique = Array.from(new Set(authorizedRoles));
  return unique.map((role) => {
    switch (role) {
      case 'super_admin':
        return {
          role,
          title: 'Super Admin & Verification Queue',
          subtitle: 'Platform governance, administrator invites & manufacturer approvals',
          badge: 'SUPER ADMIN',
          route: '/manufacturer/admin-approvals',
          icon: 'key-outline',
        };
      case 'manufacturer_verification_admin':
      case 'verification_admin':
        return {
          role,
          title: 'Verification Administrator',
          subtitle: 'Inspect KYC, FSSAI certificates & approve manufacturers',
          badge: 'VERIFICATION ADMIN',
          route: '/manufacturer/admin-approvals',
          icon: 'shield-checkmark-outline',
        };
      case 'manufacturer':
        return {
          role,
          title: 'Manufacturer Workspace',
          subtitle:
            manufacturerStatus === 'Approved'
              ? 'Plant production, batch control & procurement'
              : `Application status: ${manufacturerStatus ?? 'Draft'}`,
          badge: manufacturerStatus === 'Approved' ? 'APPROVED' : (manufacturerStatus ?? 'PENDING').toUpperCase(),
          route: routeForAuthorizedRole('manufacturer', manufacturerStatus),
          icon: 'flask-outline',
        };
      case 'supplier':
        return {
          role,
          title: 'FPO / Supplier Workspace',
          subtitle: 'Ingredient lots, RFQs, orders & dispatches',
          badge: 'SUPPLIER',
          route: '/supplier/(tabs)',
          icon: 'cube-outline',
        };
      case 'customer':
      default:
        return {
          role: 'customer',
          title: 'Customer Pantry Store',
          subtitle: 'Shop pickles, track deliveries & taste matches',
          badge: 'CUSTOMER',
          route: '/customer/(tabs)',
          icon: 'cart-outline',
        };
    }
  });
}

export function resolvePostLoginNavigation(params: {
  authorizedRoles: PlatformRole[];
  manufacturerStatus?: ManufacturerApplicationStatus | null;
}): {
  primaryRole: PlatformRole;
  route: string;
  requiresWorkspaceSelection: boolean;
} {
  const uniqueRoles = Array.from(new Set(params.authorizedRoles));
  const roles: PlatformRole[] = uniqueRoles.length > 0 ? uniqueRoles : ['customer'];

  // Collapse super_admin + verification_admin variants into one admin workspace entry
  const distinctWorkspaces = roles.filter(
    (r, _, arr) =>
      !(
        (r === 'manufacturer_verification_admin' || r === 'verification_admin') &&
        arr.includes('super_admin')
      )
  );

  const primaryRole = distinctWorkspaces[0] ?? 'customer';
  if (distinctWorkspaces.length > 1) {
    return {
      primaryRole,
      route: '/auth/workspace-select',
      requiresWorkspaceSelection: true,
    };
  }

  return {
    primaryRole,
    route: routeForAuthorizedRole(primaryRole, params.manufacturerStatus),
    requiresWorkspaceSelection: false,
  };
}
