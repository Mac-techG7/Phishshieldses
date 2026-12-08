export const DEFAULT_SOLE_ADMIN_EMAIL = 'favourazubuike405@gmail.com';

export type MembershipRole = 'owner' | 'admin' | 'trainer' | 'learner';

export function resolveSoleAdminEmail(configuredValue?: string | null): string {
  const cleaned = (configuredValue ?? '').trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : DEFAULT_SOLE_ADMIN_EMAIL;
}

export function isSoleAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  soleAdminEmail: string = DEFAULT_SOLE_ADMIN_EMAIL
): boolean {
  if (emailVerified !== true) return false;
  if (typeof email !== 'string') return false;
  const normalizedCaller = email.trim().toLowerCase();
  const normalizedOwner = soleAdminEmail.trim().toLowerCase();
  if (!normalizedCaller || !normalizedOwner) return false;
  return normalizedCaller === normalizedOwner;
}

export function normalizeRoleForSoleAdmin(
  requestedRole: MembershipRole,
  targetEmail: string | null | undefined,
  soleAdminEmail: string = DEFAULT_SOLE_ADMIN_EMAIL
): MembershipRole {
  const normalizedTarget = (targetEmail ?? '').trim().toLowerCase();
  const normalizedOwner = soleAdminEmail.trim().toLowerCase();
  if (normalizedTarget && normalizedTarget === normalizedOwner) {
    return requestedRole;
  }
  return 'learner';
}

export function isSafeInternalRedirect(target: string | null | undefined): target is string {
  if (typeof target !== 'string') return false;
  const trimmed = target.trim();
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.includes('\\') || trimmed.includes('\r') || trimmed.includes('\n')) return false;
  return (
    trimmed === '/learn' ||
    trimmed.startsWith('/learn/') ||
    trimmed === '/admin' ||
    trimmed.startsWith('/admin/') ||
    trimmed === '/ceo' ||
    trimmed.startsWith('/ceo/') ||
    trimmed === '/platform'
  );
}
