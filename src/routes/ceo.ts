import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  ceoAccessGrants,
  ceoActivationCodes,
  dataRetentionPolicies,
  memberships,
  organisations,
  profiles,
  staffContacts,
  suppressionRecords,
} from '../db/schema.ts';
import {
  isRequestSoleAdmin,
  requireAuth,
  requirePlatformAdmin,
  requireStaffDirectoryAccess,
  type AuthRequest,
} from '../middleware/auth.ts';
import { generateOpaqueToken, hashToken, sanitizeCsvCell } from '../domain/rules.ts';
import {
  cleanSafeText,
  maskActivationCode,
  normalizeActivationCode,
  parseBulkPasteStaff,
  parseCsvStaff,
  parseSingleStaffEntry,
} from '../domain/staffImport.ts';
import {
  CEO_MONTHLY_PRICE_USD,
  createCeoCheckoutSession,
  isStripeConfigured,
  retrieveCheckoutSession,
} from '../services/stripe.ts';
import { isResendConfigured } from '../services/resend.ts';
import { recordAuditLog } from '../services/audit.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const ceoRouter = Router();
ceoRouter.use(requireAuth);

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateReadableActivationCode(): string {
  const bytes = crypto.randomBytes(8);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return `PS-CEO-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function resolveBaseUrl(req: AuthRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured.startsWith('http')) return configured;
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function createIsolatedCeoWorkspace(params: {
  profileId: number;
  email: string;
  companyName: string;
  primaryDomain?: string;
}): Promise<{ id: number; name: string; primaryDomain: string }> {
  const cleanName = cleanSafeText(params.companyName, 100) || 'My Company';
  const rawDomain = (params.primaryDomain || params.email.split('@')[1] || 'company.example')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .trim();
  const domain = rawDomain.length >= 3 ? rawDomain.slice(0, 120) : 'company.example';
  const baseSlug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'company';
  const slug = `${baseSlug}-${crypto.randomInt(1000, 9999)}`;

  const [org] = await db
    .insert(organisations)
    .values({
      name: cleanName,
      slug,
      primaryDomain: domain,
      createdByProfileId: params.profileId,
    })
    .returning({
      id: organisations.id,
      name: organisations.name,
      primaryDomain: organisations.primaryDomain,
    });

  await db
    .insert(dataRetentionPolicies)
    .values({ organisationId: org.id })
    .onConflictDoNothing({ target: dataRetentionPolicies.organisationId });

  return org;
}

// ---------------------------------------------------------------------------
// 1. CEO Access Status, Code Redemption & $10/mo Stripe Subscription
// ---------------------------------------------------------------------------

ceoRouter.get('/ceo/status', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const isOwner = isRequestSoleAdmin(req);

    if (isOwner) {
      const allOrgs = await db
        .select({
          id: organisations.id,
          name: organisations.name,
          primaryDomain: organisations.primaryDomain,
          status: organisations.status,
        })
        .from(organisations)
        .orderBy(desc(organisations.createdAt));

      return res.json({
        hasAccess: true,
        isOwner: true,
        priceMonthlyUsd: CEO_MONTHLY_PRICE_USD,
        stripeConfigured: isStripeConfigured(),
        resendConfigured: isResendConfigured(),
        workspaces: allOrgs.map((o) => ({
          organisationId: o.id,
          organisationName: o.name,
          primaryDomain: o.primaryDomain,
          grantSource: 'owner',
          grantedAt: null,
        })),
      });
    }

    const grants = await db
      .select({
        grantId: ceoAccessGrants.id,
        organisationId: ceoAccessGrants.organisationId,
        organisationName: organisations.name,
        primaryDomain: organisations.primaryDomain,
        grantSource: ceoAccessGrants.grantSource,
        grantedAt: ceoAccessGrants.grantedAt,
      })
      .from(ceoAccessGrants)
      .innerJoin(organisations, eq(ceoAccessGrants.organisationId, organisations.id))
      .where(and(eq(ceoAccessGrants.profileId, profile.id), eq(ceoAccessGrants.status, 'active')))
      .orderBy(desc(ceoAccessGrants.grantedAt));

    return res.json({
      hasAccess: grants.length > 0,
      isOwner: false,
      priceMonthlyUsd: CEO_MONTHLY_PRICE_USD,
      stripeConfigured: isStripeConfigured(),
      resendConfigured: isResendConfigured(),
      workspaces: grants,
    });
  } catch (error) {
    console.error('CEO status error:', error);
    return res.status(500).json({ error: 'Unable to check CEO access status.' });
  }
});

const redeemCodeSchema = z.object({
  code: z.string().min(6).max(64),
  companyName: z.string().min(2).max(100).optional(),
  primaryDomain: z.string().min(3).max(120).optional(),
});

// Strict rate limit to block brute-force activation code guessing
ceoRouter.post(
  '/ceo/redeem-code',
  rateLimit(10, 15 * 60_000),
  async (req: AuthRequest, res: Response) => {
    if (!req.user?.email_verified) {
      return res.status(401).json({ error: 'Please sign in with a verified Google email.' });
    }

    const parsed = redeemCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid activation code.' });
    }

    const normalized = normalizeActivationCode(parsed.data.code);
    const codeHash = hashToken(normalized);
    const profile = req.profile!;

    try {
      const [candidate] = await db
        .select()
        .from(ceoActivationCodes)
        .where(eq(ceoActivationCodes.codeHash, codeHash))
        .limit(1);

      if (!candidate || candidate.status !== 'active') {
        return res.status(400).json({
          error: 'That activation code is not valid or has been revoked. Check the code and try again.',
        });
      }

      if (candidate.expiresAt && candidate.expiresAt.getTime() < Date.now()) {
        return res.status(400).json({ error: 'That activation code has expired.' });
      }

      if (candidate.usedCount >= candidate.maxUses) {
        return res.status(400).json({ error: 'That activation code has already been used.' });
      }

      // If the code isn't tied to an existing company, require a company name before claiming a use
      if (!candidate.organisationId && (!parsed.data.companyName || parsed.data.companyName.trim().length < 2)) {
        return res.status(400).json({
          error: 'Please enter your company or school name along with your activation code.',
          code: 'COMPANY_NAME_REQUIRED',
        });
      }

      // If the user already has active CEO access for that assigned org, don't burn an extra use
      if (candidate.organisationId) {
        const [existingGrant] = await db
          .select({ id: ceoAccessGrants.id })
          .from(ceoAccessGrants)
          .where(
            and(
              eq(ceoAccessGrants.profileId, profile.id),
              eq(ceoAccessGrants.organisationId, candidate.organisationId),
              eq(ceoAccessGrants.status, 'active')
            )
          )
          .limit(1);
        if (existingGrant) {
          return res.json({
            unlocked: true,
            organisationId: candidate.organisationId,
            message: 'Your CEO Staff Emails access is already active for this company.',
          });
        }
      }

      // Atomic conditional increment prevents concurrent double-redemption race conditions
      const [claimed] = await db
        .update(ceoActivationCodes)
        .set({ usedCount: sql`${ceoActivationCodes.usedCount} + 1` })
        .where(
          and(
            eq(ceoActivationCodes.id, candidate.id),
            eq(ceoActivationCodes.status, 'active'),
            sql`${ceoActivationCodes.usedCount} < ${ceoActivationCodes.maxUses}`
          )
        )
        .returning();

      if (!claimed) {
        return res.status(400).json({ error: 'That activation code has just reached its usage limit.' });
      }

      let targetOrgId = claimed.organisationId;
      let targetOrgName = '';

      if (targetOrgId) {
        const [orgRow] = await db
          .select({ id: organisations.id, name: organisations.name })
          .from(organisations)
          .where(eq(organisations.id, targetOrgId))
          .limit(1);
        targetOrgName = orgRow?.name ?? 'Assigned Workspace';
      } else {
        const created = await createIsolatedCeoWorkspace({
          profileId: profile.id,
          email: profile.email,
          companyName: parsed.data.companyName!.trim(),
          primaryDomain: parsed.data.primaryDomain?.trim(),
        });
        targetOrgId = created.id;
        targetOrgName = created.name;
      }

      await db
        .insert(ceoAccessGrants)
        .values({
          profileId: profile.id,
          organisationId: targetOrgId,
          grantSource: 'activation_code',
          activationCodeId: claimed.id,
          status: 'active',
        })
        .onConflictDoUpdate({
          target: [ceoAccessGrants.profileId, ceoAccessGrants.organisationId],
          set: {
            grantSource: 'activation_code',
            activationCodeId: claimed.id,
            status: 'active',
            revokedAt: null,
            updatedAt: new Date(),
          },
        });

      await recordAuditLog({
        organisationId: targetOrgId,
        actorProfileId: profile.id,
        action: 'ceo.activation_code_redeemed',
        targetType: 'ceo_activation_code',
        targetId: String(claimed.id),
        summary: `${profile.email} unlocked CEO Staff Emails for "${targetOrgName}" using code ${claimed.codeHint}.`,
      });

      return res.status(201).json({
        unlocked: true,
        organisationId: targetOrgId,
        organisationName: targetOrgName,
        message: `Access unlocked! You can now add and manage staff emails for ${targetOrgName}.`,
      });
    } catch (error) {
      console.error('Redeem activation code error:', error);
      return res.status(500).json({ error: 'Unable to check activation code right now.' });
    }
  }
);

const checkoutSchema = z.object({
  companyName: z.string().min(2).max(100),
  primaryDomain: z.string().min(3).max(120).optional(),
});

ceoRouter.post('/ceo/checkout', async (req: AuthRequest, res: Response) => {
  if (!req.user?.email_verified) {
    return res.status(401).json({ error: 'Please sign in with a verified Google email.' });
  }
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter your company or school name to continue.' });
  }

  const profile = req.profile!;
  const cleanName = cleanSafeText(parsed.data.companyName, 100);
  const cleanDomain = (parsed.data.primaryDomain || profile.email.split('@')[1] || 'company.example')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .trim();

  const result = await createCeoCheckoutSession({
    baseUrl: resolveBaseUrl(req),
    profileId: profile.id,
    email: profile.email,
    companyName: cleanName,
    primaryDomain: cleanDomain,
  });

  if (!result.ok) {
    return res.status(result.status).json({
      error: result.error,
      stripeConfigured: isStripeConfigured(),
    });
  }

  return res.json({
    sessionId: result.sessionId,
    checkoutUrl: result.checkoutUrl,
  });
});

const confirmCheckoutSchema = z.object({
  sessionId: z.string().min(10).max(200),
});

ceoRouter.post('/ceo/checkout/confirm', async (req: AuthRequest, res: Response) => {
  if (!req.user?.email_verified) {
    return res.status(401).json({ error: 'Verified sign-in is required.' });
  }
  const parsed = confirmCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid payment session reference.' });
  }

  const profile = req.profile!;
  const sessionId = parsed.data.sessionId.trim();

  try {
    // Idempotent check if already fulfilled (e.g. by webhook or page reload)
    const [existing] = await db
      .select({
        organisationId: ceoAccessGrants.organisationId,
        profileId: ceoAccessGrants.profileId,
      })
      .from(ceoAccessGrants)
      .where(eq(ceoAccessGrants.stripeCheckoutSessionId, sessionId))
      .limit(1);

    if (existing) {
      if (existing.profileId !== profile.id) {
        return res.status(403).json({ error: 'This payment session belongs to a different account.' });
      }
      return res.json({ unlocked: true, organisationId: existing.organisationId });
    }

    const verified = await retrieveCheckoutSession(sessionId);
    if (!verified.ok) {
      return res.status(400).json({ error: verified.error });
    }

    const session = verified.session;
    if (session.metadata?.profileId !== String(profile.id)) {
      return res.status(403).json({ error: 'Payment session does not match your signed-in account.' });
    }
    if (session.payment_status !== 'paid') {
      return res.status(402).json({ error: 'Payment has not completed yet. Please finish checkout first.' });
    }

    const companyName = session.metadata?.companyName || `${profile.displayName}'s Company`;
    const primaryDomain = session.metadata?.primaryDomain || profile.email.split('@')[1];
    const org = await createIsolatedCeoWorkspace({
      profileId: profile.id,
      email: profile.email,
      companyName,
      primaryDomain,
    });

    await db
      .insert(ceoAccessGrants)
      .values({
        profileId: profile.id,
        organisationId: org.id,
        grantSource: 'stripe_subscription',
        stripeCustomerId: typeof session.customer === 'string' ? session.customer : null,
        stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : null,
        stripeCheckoutSessionId: session.id,
        status: 'active',
      })
      .onConflictDoNothing({ target: ceoAccessGrants.stripeCheckoutSessionId });

    await recordAuditLog({
      organisationId: org.id,
      actorProfileId: profile.id,
      action: 'ceo.subscription_activated',
      targetType: 'organisation',
      targetId: String(org.id),
      summary: `${profile.email} activated $10/month CEO Staff Emails for "${org.name}".`,
    });

    return res.status(201).json({
      unlocked: true,
      organisationId: org.id,
      organisationName: org.name,
    });
  } catch (error) {
    console.error('Confirm checkout error:', error);
    return res.status(500).json({ error: 'Unable to confirm payment right now.' });
  }
});

// ---------------------------------------------------------------------------
// 2. Company Staff Emails Directory (Owner OR Verified Active CEO for :orgId)
// ---------------------------------------------------------------------------

ceoRouter.get(
  '/ceo/orgs/:orgId/staff',
  requireStaffDirectoryAccess,
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const [org] = await db
        .select({
          id: organisations.id,
          name: organisations.name,
          primaryDomain: organisations.primaryDomain,
        })
        .from(organisations)
        .where(eq(organisations.id, orgId))
        .limit(1);

      const contacts = await db
        .select({
          id: staffContacts.id,
          email: staffContacts.email,
          fullName: staffContacts.fullName,
          department: staffContacts.department,
          status: staffContacts.status,
          source: staffContacts.source,
          permissionSignerName: staffContacts.permissionSignerName,
          permissionConfirmedAt: staffContacts.permissionConfirmedAt,
          linkedProfileId: staffContacts.linkedProfileId,
          optedOutAt: staffContacts.optedOutAt,
          createdAt: staffContacts.createdAt,
        })
        .from(staffContacts)
        .where(eq(staffContacts.organisationId, orgId))
        .orderBy(desc(staffContacts.createdAt));

      const suppressions = await db
        .select({ email: suppressionRecords.email })
        .from(suppressionRecords)
        .where(
          or(
            eq(suppressionRecords.organisationId, orgId),
            sql`${suppressionRecords.organisationId} is null`
          )
        );
      const suppressedSet = new Set(suppressions.map((s) => s.email.toLowerCase()));

      const [memberCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(and(eq(memberships.organisationId, orgId), eq(memberships.status, 'active')));

      const enriched = contacts.map((c) => {
        const effectiveStatus =
          c.status === 'opted_out' || suppressedSet.has(c.email.toLowerCase())
            ? 'opted_out'
            : c.status;
        return {
          ...c,
          status: effectiveStatus,
          signedUp: Boolean(c.linkedProfileId),
        };
      });

      const departments = Array.from(new Set(enriched.map((c) => c.department))).sort();
      const summary = {
        total: enriched.length,
        readyForEmail: enriched.filter((c) => c.status === 'active').length,
        signedUp: enriched.filter((c) => c.signedUp).length,
        optedOut: enriched.filter((c) => c.status === 'opted_out').length,
        paused: enriched.filter((c) => c.status === 'paused').length,
        workspaceMembers: Number(memberCountRow?.count ?? 0),
      };

      return res.json({
        organisation: org,
        resendConfigured: isResendConfigured(),
        summary,
        departments,
        contacts: enriched,
      });
    } catch (error) {
      console.error('List staff contacts error:', error);
      return res.status(500).json({ error: 'Unable to load staff email directory.' });
    }
  }
);

const importStaffSchema = z.object({
  mode: z.enum(['manual', 'bulk_paste', 'csv']),
  permissionConfirmed: z.literal(true),
  signerName: z.string().min(2).max(80),
  defaultDepartment: z.string().min(1).max(60).optional(),
  email: z.string().optional(),
  fullName: z.string().max(80).optional(),
  rawText: z.string().max(250_000).optional(),
});

ceoRouter.post(
  '/ceo/orgs/:orgId/staff/import',
  requireStaffDirectoryAccess,
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsedBody = importStaffSchema.safeParse(req.body);
    if (!parsedBody.success) {
      return res.status(400).json({
        error: 'Please enter your name and tick the written company permission box before adding staff emails.',
      });
    }

    const { mode, signerName, defaultDepartment, email, fullName, rawText } = parsedBody.data;
    const cleanDept = cleanSafeText(defaultDepartment, 60) || 'General';
    const cleanSigner = cleanSafeText(signerName, 80);

    const parsed =
      mode === 'manual'
        ? parseSingleStaffEntry({ email: email ?? '', fullName, department: cleanDept })
        : mode === 'csv'
          ? parseCsvStaff(rawText ?? '', cleanDept)
          : parseBulkPasteStaff(rawText ?? '', cleanDept);

    if (parsed.valid.length === 0) {
      return res.status(400).json({
        error:
          parsed.invalid[0]?.reason ||
          'No valid email addresses were found. Check the format and try again.',
        invalid: parsed.invalid.slice(0, 20),
      });
    }

    try {
      const emails = parsed.valid.map((r) => r.email);

      const existingRows = await db
        .select({ email: staffContacts.email })
        .from(staffContacts)
        .where(and(eq(staffContacts.organisationId, orgId), inArray(staffContacts.email, emails)));
      const existingSet = new Set(existingRows.map((r) => r.email.toLowerCase()));

      const matchedProfiles = await db
        .select({ id: profiles.id, email: profiles.email })
        .from(profiles)
        .where(inArray(profiles.email, emails));
      const profileByEmail = new Map(matchedProfiles.map((p) => [p.email.toLowerCase(), p.id]));

      const suppressedRows = await db
        .select({ email: suppressionRecords.email })
        .from(suppressionRecords)
        .where(
          and(
            inArray(suppressionRecords.email, emails),
            or(
              eq(suppressionRecords.organisationId, orgId),
              sql`${suppressionRecords.organisationId} is null`
            )
          )
        );
      const suppressedSet = new Set(suppressedRows.map((s) => s.email.toLowerCase()));

      const toInsert = parsed.valid.filter((r) => !existingSet.has(r.email));
      const skippedExisting = parsed.valid.length - toInsert.length;
      const now = new Date();

      if (toInsert.length > 0) {
        await db
          .insert(staffContacts)
          .values(
            toInsert.map((row) => ({
              organisationId: orgId,
              email: row.email,
              fullName: row.fullName,
              department: row.department,
              status: suppressedSet.has(row.email) ? 'opted_out' : 'active',
              source: mode,
              optOutToken: generateOpaqueToken(20),
              permissionConfirmedAt: now,
              permissionConfirmedByProfileId: req.profile!.id,
              permissionSignerName: cleanSigner,
              linkedProfileId: profileByEmail.get(row.email) ?? null,
              addedByProfileId: req.profile!.id,
              optedOutAt: suppressedSet.has(row.email) ? now : null,
            }))
          )
          .onConflictDoNothing({
            target: [staffContacts.organisationId, staffContacts.email],
          });
      }

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'staff_contacts.imported',
        targetType: 'organisation',
        targetId: String(orgId),
        summary: `${cleanSigner} added ${toInsert.length} staff email(s) via ${mode} with written company permission confirmed (${skippedExisting} already existed, ${parsed.invalid.length} invalid).`,
      });

      return res.status(201).json({
        added: toInsert.length,
        skippedExisting,
        duplicatesInInput: parsed.duplicates.length,
        invalidCount: parsed.invalid.length,
        invalidSample: parsed.invalid.slice(0, 10),
        truncated: parsed.truncated,
      });
    } catch (error) {
      console.error('Import staff contacts error:', error);
      return res.status(500).json({ error: 'Unable to save staff emails right now.' });
    }
  }
);

const updateStaffSchema = z.object({
  fullName: z.string().max(80).nullable().optional(),
  department: z.string().min(1).max(60).optional(),
  status: z.enum(['active', 'paused']).optional(),
});

ceoRouter.patch(
  '/ceo/orgs/:orgId/staff/:contactId',
  requireStaffDirectoryAccess,
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const contactId = Number(req.params.contactId);
    if (!Number.isInteger(contactId) || contactId <= 0) {
      return res.status(400).json({ error: 'Invalid staff entry identifier.' });
    }
    const parsed = updateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid update values.' });
    }

    try {
      const [existing] = await db
        .select()
        .from(staffContacts)
        .where(and(eq(staffContacts.id, contactId), eq(staffContacts.organisationId, orgId)))
        .limit(1);

      if (!existing) {
        return res.status(404).json({ error: 'Staff email entry not found.' });
      }

      if (existing.status === 'opted_out' && parsed.data.status === 'active') {
        return res.status(409).json({
          error: 'This worker opted out using their opt-out link and cannot be turned back on.',
        });
      }

      const [updated] = await db
        .update(staffContacts)
        .set({
          ...(parsed.data.fullName !== undefined
            ? { fullName: cleanSafeText(parsed.data.fullName, 80) || null }
            : {}),
          ...(parsed.data.department !== undefined
            ? { department: cleanSafeText(parsed.data.department, 60) || 'General' }
            : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(staffContacts.id, contactId), eq(staffContacts.organisationId, orgId)))
        .returning();

      return res.json({ contact: updated });
    } catch (error) {
      console.error('Update staff contact error:', error);
      return res.status(500).json({ error: 'Unable to update staff entry.' });
    }
  }
);

ceoRouter.delete(
  '/ceo/orgs/:orgId/staff/:contactId',
  requireStaffDirectoryAccess,
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const contactId = Number(req.params.contactId);
    if (!Number.isInteger(contactId) || contactId <= 0) {
      return res.status(400).json({ error: 'Invalid staff entry identifier.' });
    }
    try {
      const [removed] = await db
        .delete(staffContacts)
        .where(and(eq(staffContacts.id, contactId), eq(staffContacts.organisationId, orgId)))
        .returning({ id: staffContacts.id, email: staffContacts.email });

      if (!removed) {
        return res.status(404).json({ error: 'Staff email entry not found.' });
      }

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'staff_contacts.removed',
        targetType: 'staff_contact',
        targetId: String(removed.id),
        summary: `Removed ${removed.email} from company staff email directory.`,
      });

      return res.json({ deleted: true });
    } catch (error) {
      console.error('Delete staff contact error:', error);
      return res.status(500).json({ error: 'Unable to remove staff entry.' });
    }
  }
);

ceoRouter.get(
  '/ceo/orgs/:orgId/staff/export',
  requireStaffDirectoryAccess,
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select({
          fullName: staffContacts.fullName,
          email: staffContacts.email,
          department: staffContacts.department,
          status: staffContacts.status,
          linkedProfileId: staffContacts.linkedProfileId,
          createdAt: staffContacts.createdAt,
        })
        .from(staffContacts)
        .where(eq(staffContacts.organisationId, orgId))
        .orderBy(desc(staffContacts.createdAt));

      const lines = [
        'Name,Email,Department,Status,Signed Up,Added Date',
        ...rows.map((r) =>
          [
            sanitizeCsvCell(r.fullName ?? ''),
            sanitizeCsvCell(r.email),
            sanitizeCsvCell(r.department),
            sanitizeCsvCell(r.status),
            sanitizeCsvCell(r.linkedProfileId ? 'Yes' : 'Not yet'),
            sanitizeCsvCell(r.createdAt.toISOString().slice(0, 10)),
          ].join(',')
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="phishshield-staff-emails-${orgId}.csv"`);
      return res.send(lines.join('\n'));
    } catch (error) {
      console.error('Export staff CSV error:', error);
      return res.status(500).json({ error: 'Unable to export CSV.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 3. Site Owner Only — Generate/Revoke Activation Codes & Manage CEO Grants
// ---------------------------------------------------------------------------

ceoRouter.get('/platform/ceo-access', requirePlatformAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const codes = await db
      .select({
        id: ceoActivationCodes.id,
        codeHint: ceoActivationCodes.codeHint,
        label: ceoActivationCodes.label,
        organisationId: ceoActivationCodes.organisationId,
        organisationName: organisations.name,
        maxUses: ceoActivationCodes.maxUses,
        usedCount: ceoActivationCodes.usedCount,
        status: ceoActivationCodes.status,
        expiresAt: ceoActivationCodes.expiresAt,
        createdAt: ceoActivationCodes.createdAt,
      })
      .from(ceoActivationCodes)
      .leftJoin(organisations, eq(ceoActivationCodes.organisationId, organisations.id))
      .orderBy(desc(ceoActivationCodes.createdAt))
      .limit(100);

    const grants = await db
      .select({
        id: ceoAccessGrants.id,
        profileId: ceoAccessGrants.profileId,
        displayName: profiles.displayName,
        email: profiles.email,
        organisationId: ceoAccessGrants.organisationId,
        organisationName: organisations.name,
        grantSource: ceoAccessGrants.grantSource,
        status: ceoAccessGrants.status,
        grantedAt: ceoAccessGrants.grantedAt,
        revokedAt: ceoAccessGrants.revokedAt,
      })
      .from(ceoAccessGrants)
      .innerJoin(profiles, eq(ceoAccessGrants.profileId, profiles.id))
      .innerJoin(organisations, eq(ceoAccessGrants.organisationId, organisations.id))
      .orderBy(desc(ceoAccessGrants.grantedAt))
      .limit(100);

    return res.json({
      stripeConfigured: isStripeConfigured(),
      priceMonthlyUsd: CEO_MONTHLY_PRICE_USD,
      codes,
      grants,
    });
  } catch (error) {
    console.error('Platform CEO access list error:', error);
    return res.status(500).json({ error: 'Unable to load activation codes.' });
  }
});

const createCodeSchema = z.object({
  label: z.string().min(2).max(80).default('Trusted CEO Access'),
  maxUses: z.number().int().min(1).max(100).default(1),
  organisationId: z.number().int().positive().nullable().optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

ceoRouter.post(
  '/platform/activation-codes',
  requirePlatformAdmin,
  async (req: AuthRequest, res: Response) => {
    const parsed = createCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide a clear label and valid number of uses (1–100).' });
    }

    try {
      const rawCode = generateReadableActivationCode();
      const codeHash = hashToken(normalizeActivationCode(rawCode));
      const codeHint = maskActivationCode(rawCode);
      const expiresAt = parsed.data.expiresInDays
        ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000)
        : null;

      let assignedOrgId: number | null = parsed.data.organisationId ?? null;
      if (assignedOrgId !== null) {
        const [exists] = await db
          .select({ id: organisations.id })
          .from(organisations)
          .where(eq(organisations.id, assignedOrgId))
          .limit(1);
        if (!exists) {
          return res.status(404).json({ error: 'Selected organisation workspace was not found.' });
        }
      }

      const [created] = await db
        .insert(ceoActivationCodes)
        .values({
          codeHash,
          codeHint,
          label: cleanSafeText(parsed.data.label, 80) || 'Trusted CEO Access',
          organisationId: assignedOrgId,
          maxUses: parsed.data.maxUses,
          expiresAt,
          createdByProfileId: req.profile!.id,
        })
        .returning();

      await recordAuditLog({
        organisationId: assignedOrgId,
        actorProfileId: req.profile!.id,
        action: 'ceo.activation_code_created',
        targetType: 'ceo_activation_code',
        targetId: String(created.id),
        summary: `Generated activation code ${codeHint} ("${created.label}", max uses: ${created.maxUses}).`,
      });

      // Return raw code ONCE so the owner can copy & share it safely
      return res.status(201).json({
        rawCode,
        code: {
          id: created.id,
          codeHint: created.codeHint,
          label: created.label,
          organisationId: created.organisationId,
          maxUses: created.maxUses,
          usedCount: created.usedCount,
          status: created.status,
          expiresAt: created.expiresAt,
          createdAt: created.createdAt,
        },
      });
    } catch (error) {
      console.error('Create activation code error:', error);
      return res.status(500).json({ error: 'Unable to generate activation code.' });
    }
  }
);

ceoRouter.post(
  '/platform/activation-codes/:codeId/revoke',
  requirePlatformAdmin,
  async (req: AuthRequest, res: Response) => {
    const codeId = Number(req.params.codeId);
    if (!Number.isInteger(codeId) || codeId <= 0) {
      return res.status(400).json({ error: 'Invalid code identifier.' });
    }
    try {
      const [updated] = await db
        .update(ceoActivationCodes)
        .set({ status: 'revoked', revokedAt: new Date() })
        .where(eq(ceoActivationCodes.id, codeId))
        .returning({ id: ceoActivationCodes.id, codeHint: ceoActivationCodes.codeHint });

      if (!updated) return res.status(404).json({ error: 'Activation code not found.' });

      await recordAuditLog({
        actorProfileId: req.profile!.id,
        action: 'ceo.activation_code_revoked',
        targetType: 'ceo_activation_code',
        targetId: String(updated.id),
        summary: `Revoked activation code ${updated.codeHint}.`,
      });

      return res.json({ revoked: true });
    } catch (error) {
      console.error('Revoke activation code error:', error);
      return res.status(500).json({ error: 'Unable to revoke activation code.' });
    }
  }
);

ceoRouter.post(
  '/platform/ceo-grants/:grantId/revoke',
  requirePlatformAdmin,
  async (req: AuthRequest, res: Response) => {
    const grantId = Number(req.params.grantId);
    if (!Number.isInteger(grantId) || grantId <= 0) {
      return res.status(400).json({ error: 'Invalid grant identifier.' });
    }
    try {
      const [updated] = await db
        .update(ceoAccessGrants)
        .set({ status: 'revoked', revokedAt: new Date(), updatedAt: new Date() })
        .where(eq(ceoAccessGrants.id, grantId))
        .returning({ id: ceoAccessGrants.id, organisationId: ceoAccessGrants.organisationId });

      if (!updated) return res.status(404).json({ error: 'CEO access record not found.' });

      await recordAuditLog({
        organisationId: updated.organisationId,
        actorProfileId: req.profile!.id,
        action: 'ceo.grant_revoked',
        targetType: 'ceo_access_grant',
        targetId: String(updated.id),
        summary: `Revoked CEO Staff Emails access #${updated.id}.`,
      });

      return res.json({ revoked: true });
    } catch (error) {
      console.error('Revoke CEO grant error:', error);
      return res.status(500).json({ error: 'Unable to revoke CEO access.' });
    }
  }
);
