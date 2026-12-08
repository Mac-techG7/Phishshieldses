import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq, isNull } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import {
  profiles,
  memberships,
  notificationPreferences,
  organisations,
  ceoAccessGrants,
  staffContacts,
  campaignRecipients,
  simulationEvents,
  learningFeedback,
} from '../db/schema.ts';
import { isSoleAdminEmail, resolveSoleAdminEmail } from '../domain/access.ts';

export function getSoleAdminEmail(): string {
  return resolveSoleAdminEmail(process.env.PLATFORM_ADMIN_EMAIL);
}

export function isRequestSoleAdmin(req: AuthRequest): boolean {
  return (
    Boolean(req.profile?.isPlatformAdmin) &&
    isSoleAdminEmail(req.user?.email, req.user?.email_verified, getSoleAdminEmail())
  );
}

export interface ProfileRecord {
  id: number;
  authUid: string;
  email: string;
  displayName: string;
  accountType: string;
  isPlatformAdmin: boolean;
  onboardingCompleted: boolean;
  themePref: string;
  status: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: ProfileRecord;
  orgRole?: string;
}

export async function getOrCreateProfile(
  uid: string,
  email: string,
  name?: string,
  emailVerified?: boolean
): Promise<ProfileRecord> {
  const normalizedEmail = email.trim().toLowerCase();
  const displayName =
    (name && name.trim()) ||
    normalizedEmail.split('@')[0]?.replace(/[._-]+/g, ' ') ||
    'PhishShield Learner';
  const isSoleOwner = isSoleAdminEmail(normalizedEmail, emailVerified, getSoleAdminEmail());

  try {
    const [row] = await db
      .insert(profiles)
      .values({
        authUid: uid,
        email: normalizedEmail,
        displayName,
        isPlatformAdmin: isSoleOwner,
      })
      .onConflictDoUpdate({
        target: profiles.authUid,
        set: {
          email: normalizedEmail,
          isPlatformAdmin: isSoleOwner,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .insert(notificationPreferences)
      .values({ profileId: row.id })
      .onConflictDoNothing({ target: notificationPreferences.profileId });

    // Seamlessly link any pre-signup staff directory entries & prior training history once verified
    if (emailVerified === true) {
      const matchedContacts = await db
        .update(staffContacts)
        .set({ linkedProfileId: row.id, updatedAt: new Date() })
        .where(and(eq(staffContacts.email, normalizedEmail), isNull(staffContacts.linkedProfileId)))
        .returning({ id: staffContacts.id });

      if (matchedContacts.length > 0) {
        for (const contact of matchedContacts) {
          await db
            .update(campaignRecipients)
            .set({ profileId: row.id })
            .where(
              and(
                eq(campaignRecipients.staffContactId, contact.id),
                isNull(campaignRecipients.profileId)
              )
            );
          await db
            .update(simulationEvents)
            .set({ profileId: row.id })
            .where(
              and(
                eq(simulationEvents.staffContactId, contact.id),
                isNull(simulationEvents.profileId)
              )
            );
          await db
            .update(learningFeedback)
            .set({ profileId: row.id })
            .where(
              and(
                eq(learningFeedback.staffContactId, contact.id),
                isNull(learningFeedback.profileId)
              )
            );
        }
      }
    }

    return row;
  } catch (error) {
    console.error('Profile sync failed:', error);
    throw new Error('Unable to load user profile.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      return res.status(401).json({ error: 'Verified email address is required.', code: 'EMAIL_REQUIRED' });
    }
    req.user = decoded;
    req.profile = await getOrCreateProfile(
      decoded.uid,
      decoded.email,
      decoded.name,
      Boolean(decoded.email_verified)
    );
    return next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    return res.status(401).json({ error: 'Invalid or expired session token.', code: 'INVALID_TOKEN' });
  }
};

export function requireOrgRole(allowedRoles: Array<'owner' | 'admin' | 'trainer' | 'learner'>) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
    }

    // Strict sole-admin protection: all admin/management organisation routes are locked to the owner account.
    if (!isRequestSoleAdmin(req)) {
      return res.status(403).json({
        error: 'Admin access is restricted to the site owner only.',
        code: 'FORBIDDEN',
      });
    }

    const orgId = Number(req.params.orgId);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return res.status(400).json({ error: 'Invalid organisation identifier.', code: 'BAD_ORG_ID' });
    }

    try {
      const [orgExists] = await db
        .select({ id: organisations.id })
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      if (!orgExists) {
        return res.status(404).json({ error: 'Organisation not found.', code: 'NOT_FOUND' });
      }

      const [membership] = await db
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.organisationId, orgId),
            eq(memberships.profileId, req.profile.id),
            eq(memberships.status, 'active')
          )
        );

      const effectiveRole = (membership?.role ?? 'owner') as
        | 'owner'
        | 'admin'
        | 'trainer'
        | 'learner';

      if (!allowedRoles.includes(effectiveRole) && !allowedRoles.includes('owner')) {
        return res.status(403).json({
          error: 'You do not have permission to access this organisation resource.',
          code: 'FORBIDDEN',
        });
      }

      req.orgRole = 'owner';
      return next();
    } catch (error) {
      console.error('Membership role check failed:', error);
      return res.status(500).json({ error: 'Permission check failed.', code: 'INTERNAL_ERROR' });
    }
  };
}

export const requirePlatformAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!isRequestSoleAdmin(req)) {
    return res.status(403).json({
      error: 'Admin access is restricted to the site owner only.',
      code: 'FORBIDDEN',
    });
  }
  return next();
};

/**
 * Allows ONLY:
 * 1) The verified sole site owner (favourazubuike405@gmail.com), OR
 * 2) A verified user holding an active CEO Staff Emails grant (activation code or $10/mo subscription)
 *    strictly scoped to the exact :orgId requested.
 */
export const requireStaffDirectoryAccess = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.profile || !req.user?.email_verified) {
    return res.status(401).json({ error: 'Verified sign-in is required.', code: 'UNAUTHORIZED' });
  }

  const orgId = Number(req.params.orgId);
  if (!Number.isInteger(orgId) || orgId <= 0) {
    return res.status(400).json({ error: 'Invalid company workspace identifier.', code: 'BAD_ORG_ID' });
  }

  try {
    const [org] = await db
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.id, orgId))
      .limit(1);

    if (!org) {
      return res.status(404).json({ error: 'Company workspace not found.', code: 'NOT_FOUND' });
    }

    if (isRequestSoleAdmin(req)) {
      req.orgRole = 'owner';
      return next();
    }

    const [grant] = await db
      .select({ id: ceoAccessGrants.id })
      .from(ceoAccessGrants)
      .where(
        and(
          eq(ceoAccessGrants.profileId, req.profile.id),
          eq(ceoAccessGrants.organisationId, orgId),
          eq(ceoAccessGrants.status, 'active')
        )
      )
      .limit(1);

    if (!grant) {
      return res.status(403).json({
        error: 'An active CEO subscription ($10/month) or activation code is required for this company workspace.',
        code: 'CEO_ACCESS_REQUIRED',
      });
    }

    req.orgRole = 'ceo_staff_manager';
    return next();
  } catch (error) {
    console.error('Staff directory access check failed:', error);
    return res.status(500).json({ error: 'Permission check failed.', code: 'INTERNAL_ERROR' });
  }
};
