import { Router, type Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiUsageLedger,
  assessmentAttempts,
  auditLogs,
  campaignApprovals,
  campaignJobs,
  campaignRecipients,
  campaigns,
  certificates,
  consentAcknowledgements,
  dataRetentionPolicies,
  emailDeliveryEvents,
  invitations,
  learningFeedback,
  lessonProgress,
  lessons,
  memberships,
  orgAuthorisations,
  organisations,
  profiles,
  programmes,
  simulationEvents,
  simulationTemplates,
  suppressionRecords,
} from '../db/schema.ts';
import { ensureCanonicalCatalogSeeded } from '../db/seed.ts';
import {
  getSoleAdminEmail,
  requireAuth,
  requireOrgRole,
  requirePlatformAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import { normalizeRoleForSoleAdmin, type MembershipRole } from '../domain/access.ts';
import {
  applyCohortPrivacyThreshold,
  canTransitionCampaign,
  generateOpaqueToken,
  hashToken,
  sanitizeCsvCell,
  validateCampaignApproval,
  validateSimulationTemplateSafety,
  type CampaignStatus,
} from '../domain/rules.ts';
import { SIMULATION_CATEGORIES, TOPIC_LABELS } from '../domain/topics.ts';
import {
  enqueueCampaignJobs,
  getEligibleCampaignMembers,
  processDueCampaignJobs,
} from '../services/queue.ts';
import {
  draftLessonAssistant,
  isOpenAiConfigured,
  summariseAggregateFeedback,
} from '../services/openai.ts';
import { isResendConfigured } from '../services/resend.ts';
import { recordAuditLog } from '../services/audit.ts';

export const orgRouter = Router();
orgRouter.use(requireAuth);

function resolveBaseUrl(req: AuthRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured.startsWith('http')) return configured;
  const proto = req.header('x-forwarded-proto') || req.protocol || 'http';
  const host = req.header('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

// Create a new organisation (caller becomes owner)
const createOrgSchema = z.object({
  name: z.string().min(2).max(100),
  primaryDomain: z.string().min(3).max(120),
  department: z.string().min(1).max(60).optional(),
});

orgRouter.post('/orgs', requirePlatformAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = createOrgSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Provide an organisation name and primary domain.' });
  }
  try {
    const profile = req.profile!;
    const cleanName = parsed.data.name.trim();
    const domain = parsed.data.primaryDomain
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .trim();
    const baseSlug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'org';
    const slug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;

    const [org] = await db
      .insert(organisations)
      .values({
        name: cleanName,
        slug,
        primaryDomain: domain,
        createdByProfileId: profile.id,
      })
      .returning();

    await db.insert(memberships).values({
      organisationId: org.id,
      profileId: profile.id,
      role: 'owner',
      department: parsed.data.department?.trim() || 'Security & Leadership',
      status: 'active',
    });

    await db.insert(dataRetentionPolicies).values({ organisationId: org.id });

    await db
      .update(profiles)
      .set({ accountType: 'organisation', onboardingCompleted: true, updatedAt: new Date() })
      .where(eq(profiles.id, profile.id));

    await recordAuditLog({
      organisationId: org.id,
      actorProfileId: profile.id,
      action: 'organisation.created',
      targetType: 'organisation',
      targetId: org.id,
      summary: `Created organisation "${org.name}" (${domain}).`,
    });

    return res.status(201).json({ organisation: org });
  } catch (error) {
    console.error('Create org error:', error);
    return res.status(500).json({ error: 'Unable to create organisation.' });
  }
});

// Accept hashed invitation token
orgRouter.post('/invitations/:token/accept', async (req: AuthRequest, res: Response) => {
  const rawToken = String(req.params.token || '').trim();
  if (!rawToken || rawToken.length < 10) {
    return res.status(400).json({ error: 'Invalid invitation token.' });
  }
  try {
    const profile = req.profile!;
    const tokenHash = hashToken(rawToken);
    const [inv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, tokenHash));

    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt.getTime() < Date.now()) {
      return res.status(404).json({ error: 'This invitation link is invalid, expired, or already used.' });
    }

    if (inv.email && inv.email.trim().toLowerCase() !== profile.email.trim().toLowerCase()) {
      return res.status(403).json({
        error: 'This invitation was issued for a different email address. Please sign in with the invited account.',
      });
    }

    const assignedRole = normalizeRoleForSoleAdmin(
      inv.role as MembershipRole,
      profile.email,
      getSoleAdminEmail()
    );

    await db
      .insert(memberships)
      .values({
        organisationId: inv.organisationId,
        profileId: profile.id,
        role: assignedRole,
        department: inv.department,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: [memberships.organisationId, memberships.profileId],
        set: { role: assignedRole, department: inv.department, status: 'active' },
      });

    await db
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(eq(invitations.id, inv.id));

    await db.insert(consentAcknowledgements).values({
      profileId: profile.id,
      organisationId: inv.organisationId,
      policyVersion: '2026.1',
      lawfulBasis: 'employment_contract',
      acknowledgedSimulations: true,
    });

    await db
      .update(profiles)
      .set({ accountType: 'organisation', onboardingCompleted: true, updatedAt: new Date() })
      .where(eq(profiles.id, profile.id));

    await recordAuditLog({
      organisationId: inv.organisationId,
      actorProfileId: profile.id,
      action: 'invitation.accepted',
      targetType: 'invitation',
      targetId: inv.id,
      summary: `${profile.email} accepted invitation as ${assignedRole} (${inv.department}).`,
    });

    return res.json({ accepted: true, organisationId: inv.organisationId });
  } catch (error) {
    console.error('Accept invite error:', error);
    return res.status(500).json({ error: 'Unable to accept invitation.' });
  }
});

// Organisation overview (strictly real DB counts)
orgRouter.get(
  '/orgs/:orgId/overview',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const [org] = await db.select().from(organisations).where(eq(organisations.id, orgId));
      if (!org) return res.status(404).json({ error: 'Organisation not found.' });

      const now = new Date();
      const [memberCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(and(eq(memberships.organisationId, orgId), eq(memberships.status, 'active')));

      const [pendingInvRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(invitations)
        .where(
          and(
            eq(invitations.organisationId, orgId),
            isNull(invitations.acceptedAt),
            isNull(invitations.revokedAt),
            gte(invitations.expiresAt, now)
          )
        );

      const authRows = await db
        .select()
        .from(orgAuthorisations)
        .where(
          and(
            eq(orgAuthorisations.organisationId, orgId),
            isNull(orgAuthorisations.revokedAt),
            gte(orgAuthorisations.validUntil, now)
          )
        )
        .orderBy(desc(orgAuthorisations.createdAt));

      const campaignRows = await db
        .select()
        .from(campaigns)
        .where(eq(campaigns.organisationId, orgId))
        .orderBy(desc(campaigns.createdAt));

      const recipients = await db
        .select()
        .from(campaignRecipients)
        .where(eq(campaignRecipients.organisationId, orgId));

      const delivered = recipients.filter(
        (r) => r.deliveryStatus === 'delivered' || r.deliveryStatus === 'sent'
      ).length;
      const reported = recipients.filter((r) => r.outcome === 'reported').length;
      const clicked = recipients.filter(
        (r) => r.outcome === 'clicked_only' || r.outcome === 'clicked_and_learned'
      ).length;
      const reflected = recipients.filter((r) => r.outcome === 'clicked_and_learned').length;

      const memberIds = (
        await db
          .select({ pid: memberships.profileId })
          .from(memberships)
          .where(and(eq(memberships.organisationId, orgId), eq(memberships.status, 'active')))
      ).map((m) => m.pid);

      let lessonsCompleted = 0;
      let certsIssued = 0;
      if (memberIds.length > 0) {
        const [lc] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(lessonProgress)
          .where(
            and(inArray(lessonProgress.profileId, memberIds), eq(lessonProgress.status, 'completed'))
          );
        lessonsCompleted = Number(lc?.count ?? 0);

        const [ci] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(certificates)
          .where(inArray(certificates.profileId, memberIds));
        certsIssued = Number(ci?.count ?? 0);
      }

      const [suppressionCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(suppressionRecords)
        .where(eq(suppressionRecords.organisationId, orgId));

      return res.json({
        organisation: org,
        callerRole: req.orgRole,
        hasActiveAuthorisation: authRows.length > 0,
        activeAuthorisation: authRows[0] ?? null,
        integrations: {
          resendConfigured: isResendConfigured(),
          openaiConfigured: isOpenAiConfigured(),
        },
        metrics: {
          activeMembers: Number(memberCountRow?.count ?? 0),
          pendingInvitations: Number(pendingInvRow?.count ?? 0),
          totalCampaigns: campaignRows.length,
          pendingApprovals: campaignRows.filter((c) => c.status === 'pending_approval').length,
          deliveredSimulations: delivered,
          reportedCount: reported,
          reportRatePct: delivered > 0 ? Math.round((reported / delivered) * 100) : 0,
          interactionCount: clicked,
          interactionRatePct: delivered > 0 ? Math.round((clicked / delivered) * 100) : 0,
          reflectionCompletionPct: clicked > 0 ? Math.round((reflected / clicked) * 100) : 0,
          lessonsCompleted,
          certificatesIssued: certsIssued,
          suppressedAddresses: Number(suppressionCountRow?.count ?? 0),
        },
        recentCampaigns: campaignRows.slice(0, 5),
      });
    } catch (error) {
      console.error('Org overview error:', error);
      return res.status(500).json({ error: 'Unable to load organisation overview.' });
    }
  }
);

// Update organisation governance settings
const orgSettingsSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  primaryDomain: z.string().min(3).max(120).optional(),
  aiEnabled: z.boolean().optional(),
  aiMonthlyTokenCap: z.number().int().min(1000).max(5_000_000).optional(),
  dualApprovalRequired: z.boolean().optional(),
  minCohortSize: z.number().int().min(2).max(50).optional(),
  dailyEmailCap: z.number().int().min(1).max(10000).optional(),
});

orgRouter.patch(
  '/orgs/:orgId/settings',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = orgSettingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid organisation settings.' });
    try {
      const [updated] = await db
        .update(organisations)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(organisations.id, orgId))
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'organisation.settings_updated',
        targetType: 'organisation',
        targetId: orgId,
        summary: 'Updated organisation governance, AI, or email cap settings.',
        metadata: parsed.data,
      });

      return res.json({ organisation: updated });
    } catch (error) {
      console.error('Org settings update error:', error);
      return res.status(500).json({ error: 'Unable to update settings.' });
    }
  }
);

// Members & Invitations
orgRouter.get(
  '/orgs/:orgId/members',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const memberRows = await db
        .select({
          id: memberships.id,
          profileId: profiles.id,
          displayName: profiles.displayName,
          email: profiles.email,
          role: memberships.role,
          department: memberships.department,
          status: memberships.status,
          joinedAt: memberships.joinedAt,
        })
        .from(memberships)
        .innerJoin(profiles, eq(memberships.profileId, profiles.id))
        .where(eq(memberships.organisationId, orgId))
        .orderBy(desc(memberships.joinedAt));

      const inviteRows = await db
        .select({
          id: invitations.id,
          email: invitations.email,
          role: invitations.role,
          department: invitations.department,
          expiresAt: invitations.expiresAt,
          acceptedAt: invitations.acceptedAt,
          revokedAt: invitations.revokedAt,
          createdAt: invitations.createdAt,
        })
        .from(invitations)
        .where(eq(invitations.organisationId, orgId))
        .orderBy(desc(invitations.createdAt));

      return res.json({ members: memberRows, invitations: inviteRows });
    } catch (error) {
      console.error('GET members error:', error);
      return res.status(500).json({ error: 'Unable to load members.' });
    }
  }
);

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'trainer', 'learner']),
  department: z.string().min(1).max(60),
});

orgRouter.post(
  '/orgs/:orgId/invitations',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a valid email, role, and department.' });
    try {
      const rawToken = generateOpaqueToken(20);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 7 * 86_400_000);
      const email = parsed.data.email.trim().toLowerCase();
      const safeRole = normalizeRoleForSoleAdmin(
        parsed.data.role,
        email,
        getSoleAdminEmail()
      );

      const [inv] = await db
        .insert(invitations)
        .values({
          organisationId: orgId,
          email,
          role: safeRole,
          department: parsed.data.department.trim(),
          tokenHash,
          invitedByProfileId: req.profile!.id,
          expiresAt,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'invitation.created',
        targetType: 'invitation',
        targetId: inv.id,
        summary: `Invited ${email} as ${inv.role} in ${inv.department}.`,
      });

      const inviteUrl = `${resolveBaseUrl(req)}/invite/${rawToken}`;
      return res.status(201).json({
        invitation: {
          id: inv.id,
          email: inv.email,
          role: inv.role,
          department: inv.department,
          expiresAt: inv.expiresAt,
        },
        inviteUrl,
      });
    } catch (error) {
      console.error('Create invite error:', error);
      return res.status(500).json({ error: 'Unable to create invitation.' });
    }
  }
);

orgRouter.delete(
  '/orgs/:orgId/invitations/:invId',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const invId = Number(req.params.invId);
    try {
      await db
        .update(invitations)
        .set({ revokedAt: new Date() })
        .where(and(eq(invitations.id, invId), eq(invitations.organisationId, orgId)));
      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'invitation.revoked',
        targetType: 'invitation',
        targetId: invId,
        summary: `Revoked invitation #${invId}.`,
      });
      return res.json({ revoked: true });
    } catch (error) {
      console.error('Revoke invite error:', error);
      return res.status(500).json({ error: 'Unable to revoke invitation.' });
    }
  }
);

const memberUpdateSchema = z.object({
  role: z.enum(['owner', 'admin', 'trainer', 'learner']).optional(),
  department: z.string().min(1).max(60).optional(),
  status: z.enum(['active', 'suspended', 'removed']).optional(),
});

orgRouter.patch(
  '/orgs/:orgId/members/:memberId',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const memberId = Number(req.params.memberId);
    const parsed = memberUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid member update.' });

    if (parsed.data.role === 'owner' && req.orgRole !== 'owner') {
      return res.status(403).json({ error: 'Only an organisation owner can assign the owner role.' });
    }

    try {
      const [target] = await db
        .select({
          id: memberships.id,
          role: memberships.role,
          profileId: memberships.profileId,
          email: profiles.email,
        })
        .from(memberships)
        .innerJoin(profiles, eq(memberships.profileId, profiles.id))
        .where(and(eq(memberships.id, memberId), eq(memberships.organisationId, orgId)));
      if (!target) return res.status(404).json({ error: 'Member not found.' });

      if (parsed.data.role) {
        const normalizedRole = normalizeRoleForSoleAdmin(
          parsed.data.role,
          target.email,
          getSoleAdminEmail()
        );
        if (normalizedRole !== parsed.data.role) {
          return res.status(403).json({
            error: 'Admin access is locked to the site owner only. Other accounts stay as learners.',
          });
        }
      }

      const [updated] = await db
        .update(memberships)
        .set(parsed.data)
        .where(eq(memberships.id, memberId))
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'member.updated',
        targetType: 'membership',
        targetId: memberId,
        summary: `Updated member #${memberId} (${JSON.stringify(parsed.data)}).`,
      });

      return res.json({ member: updated });
    } catch (error) {
      console.error('Update member error:', error);
      return res.status(500).json({ error: 'Unable to update member.' });
    }
  }
);

// Written Organisational Simulation Authorisations
orgRouter.get(
  '/orgs/:orgId/authorisations',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select()
        .from(orgAuthorisations)
        .where(eq(orgAuthorisations.organisationId, orgId))
        .orderBy(desc(orgAuthorisations.createdAt));
      return res.json({ authorisations: rows });
    } catch (error) {
      console.error('GET authorisations error:', error);
      return res.status(500).json({ error: 'Unable to load authorisations.' });
    }
  }
);

const authRecordSchema = z.object({
  signerName: z.string().min(2).max(100),
  signerTitle: z.string().min(2).max(100),
  scopeStatement: z.string().min(10).max(600),
  authorisedDomains: z.array(z.string().min(3).max(120)).min(1),
  documentRef: z.string().min(2).max(120),
  lawfulBasis: z.enum(['employment_contract', 'legitimate_interest', 'consent']),
  validDays: z.number().int().min(30).max(730).default(365),
});

orgRouter.post(
  '/orgs/:orgId/authorisations',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = authRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all written authorisation fields.' });
    }
    try {
      const validUntil = new Date(Date.now() + parsed.data.validDays * 86_400_000);
      const [row] = await db
        .insert(orgAuthorisations)
        .values({
          organisationId: orgId,
          authorisedByProfileId: req.profile!.id,
          signerName: parsed.data.signerName.trim(),
          signerTitle: parsed.data.signerTitle.trim(),
          scopeStatement: parsed.data.scopeStatement.trim(),
          authorisedDomains: parsed.data.authorisedDomains.map((d) => d.trim().toLowerCase()),
          documentRef: parsed.data.documentRef.trim(),
          lawfulBasis: parsed.data.lawfulBasis,
          validUntil,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'authorisation.recorded',
        targetType: 'org_authorisation',
        targetId: row.id,
        summary: `Recorded written authorisation "${row.documentRef}" signed by ${row.signerName} (${row.signerTitle}).`,
      });

      return res.status(201).json({ authorisation: row });
    } catch (error) {
      console.error('Create authorisation error:', error);
      return res.status(500).json({ error: 'Unable to record authorisation.' });
    }
  }
);

// Approved simulation templates + custom org template creation with safety validator
orgRouter.get(
  '/orgs/:orgId/templates',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      await ensureCanonicalCatalogSeeded();
      const rows = await db
        .select()
        .from(simulationTemplates)
        .where(
          or(
            isNull(simulationTemplates.organisationId),
            eq(simulationTemplates.organisationId, orgId)
          )
        )
        .orderBy(desc(simulationTemplates.organisationId), desc(simulationTemplates.createdAt));

      return res.json({
        templates: rows.map((t) => ({
          ...t,
          categoryLabel: SIMULATION_CATEGORIES[t.category] ?? t.category,
          topicLabel: TOPIC_LABELS[t.topicKey] ?? t.topicKey,
        })),
      });
    } catch (error) {
      console.error('GET templates error:', error);
      return res.status(500).json({ error: 'Unable to load templates.' });
    }
  }
);

const createTemplateSchema = z.object({
  title: z.string().min(4).max(120),
  category: z.enum([
    'doc_share',
    'delivery',
    'account_verify',
    'meeting',
    'payment',
    'security_alert',
    'internal_comms',
  ]),
  topicKey: z.string().min(2).max(50),
  difficulty: z.enum(['foundation', 'intermediate', 'applied']),
  senderDisplayName: z.string().min(2).max(80),
  senderAddressPreview: z.string().email(),
  subjectLine: z.string().min(4).max(160),
  greeting: z.string().min(1).max(80),
  bodyParagraph: z.string().min(15).max(800),
  ctaLabel: z.string().min(2).max(60),
  displayUrl: z.string().min(8).max(160),
  whyScrutinyMatters: z.string().min(10).max(500),
  redFlagLabel: z.string().min(3).max(100),
  redFlagExplanation: z.string().min(8).max(300),
  reflectionPrompt: z.string().min(10).max(240),
  reflectionOptions: z.array(z.string().min(2).max(180)).length(3),
  reflectionCorrectIndex: z.number().int().min(0).max(2),
  reflectionExplanation: z.string().min(8).max(300),
});

orgRouter.post(
  '/orgs/:orgId/templates',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = createTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all template fields accurately.' });
    }
    const d = parsed.data;
    const bodyBlocks = [
      { type: 'greeting' as const, text: d.greeting.trim() },
      { type: 'paragraph' as const, text: d.bodyParagraph.trim(), flagId: 'rf-custom-1' },
      { type: 'cta' as const, text: d.ctaLabel.trim(), displayUrl: d.displayUrl.trim() },
      { type: 'signature' as const, text: d.senderDisplayName.trim() },
    ];

    const safety = validateSimulationTemplateSafety({
      title: d.title,
      senderDisplayName: d.senderDisplayName,
      senderAddressPreview: d.senderAddressPreview,
      subjectLine: d.subjectLine,
      bodyBlocks,
    });

    if (!safety.valid) {
      return res.status(422).json({
        error: safety.errors[0],
        errors: safety.errors,
        code: 'SAFETY_POLICY_VIOLATION',
      });
    }

    try {
      const slug = `org-${orgId}-${Date.now().toString(36)}`;
      const [created] = await db
        .insert(simulationTemplates)
        .values({
          organisationId: orgId,
          slug,
          title: d.title.trim(),
          category: d.category,
          topicKey: d.topicKey,
          difficulty: d.difficulty,
          senderDisplayName: d.senderDisplayName.trim(),
          senderAddressPreview: d.senderAddressPreview.trim().toLowerCase(),
          subjectLine: d.subjectLine.trim(),
          previewSnippet: d.bodyParagraph.trim().slice(0, 140),
          bodyBlocks,
          redFlags: [
            {
              id: 'rf-custom-1',
              label: d.redFlagLabel.trim(),
              targetPart: 'request',
              highlightedText: d.subjectLine.trim(),
              explanation: d.redFlagExplanation.trim(),
              howToVerify: 'Verify through an independent known internal contact or bookmarked portal.',
            },
          ],
          whyScrutinyMatters: d.whyScrutinyMatters.trim(),
          verificationSteps: [
            'Expand the full sender address after the @ symbol.',
            'Inspect the link root domain right before the first single slash.',
            'Verify out-of-band using an official portal bookmark or directory contact.',
          ],
          saferAlternatives: [
            'Report suspicious communications promptly to your security team.',
            'Open trusted tools directly from saved bookmarks.',
          ],
          reflectionQuestion: {
            prompt: d.reflectionPrompt.trim(),
            options: d.reflectionOptions.map((o) => o.trim()),
            correctIndex: d.reflectionCorrectIndex,
            explanation: d.reflectionExplanation.trim(),
          },
          isApproved: true,
          createdByProfileId: req.profile!.id,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'template.created',
        targetType: 'simulation_template',
        targetId: created.id,
        summary: `Created safety-validated simulation template "${created.title}".`,
      });

      return res.status(201).json({ template: created });
    } catch (error) {
      console.error('Create template error:', error);
      return res.status(500).json({ error: 'Unable to save template.' });
    }
  }
);

// Campaigns CRUD & approval workflow
orgRouter.get(
  '/orgs/:orgId/campaigns',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select({
          campaign: campaigns,
          templateTitle: simulationTemplates.title,
          templateCategory: simulationTemplates.category,
          creatorName: profiles.displayName,
        })
        .from(campaigns)
        .innerJoin(simulationTemplates, eq(campaigns.templateId, simulationTemplates.id))
        .innerJoin(profiles, eq(campaigns.createdByProfileId, profiles.id))
        .where(eq(campaigns.organisationId, orgId))
        .orderBy(desc(campaigns.createdAt));

      const recipientRows = await db
        .select()
        .from(campaignRecipients)
        .where(eq(campaignRecipients.organisationId, orgId));

      const result = rows.map((r) => {
        const recs = recipientRows.filter((x) => x.campaignId === r.campaign.id);
        const delivered = recs.filter(
          (x) => x.deliveryStatus === 'delivered' || x.deliveryStatus === 'sent'
        ).length;
        const reported = recs.filter((x) => x.outcome === 'reported').length;
        const clicked = recs.filter(
          (x) => x.outcome === 'clicked_only' || x.outcome === 'clicked_and_learned'
        ).length;
        return {
          ...r.campaign,
          templateTitle: r.templateTitle,
          templateCategory: SIMULATION_CATEGORIES[r.templateCategory] ?? r.templateCategory,
          creatorName: r.creatorName,
          stats: {
            totalRecipients: recs.length,
            delivered,
            suppressed: recs.filter((x) => x.deliveryStatus === 'suppressed').length,
            failed: recs.filter(
              (x) => x.deliveryStatus === 'failed' || x.deliveryStatus === 'bounced'
            ).length,
            reported,
            clicked,
          },
        };
      });

      return res.json({ campaigns: result });
    } catch (error) {
      console.error('GET campaigns error:', error);
      return res.status(500).json({ error: 'Unable to load campaigns.' });
    }
  }
);

const createCampaignSchema = z.object({
  name: z.string().min(3).max(120),
  templateId: z.number().int().positive(),
  authorisationId: z.number().int().positive(),
  channel: z.enum(['in_app_simulator', 'email_resend', 'both']),
  targetDepartment: z.string().max(60).nullable().optional(),
  rateLimitPerMin: z.number().int().min(1).max(300).default(30),
  scheduledFor: z.string().datetime().nullable().optional(),
  landingHeadline: z.string().min(6).max(180).optional(),
  landingIntro: z.string().min(10).max(500).optional(),
});

orgRouter.post(
  '/orgs/:orgId/campaigns',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = createCampaignSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Complete all campaign details including template and written authorisation.' });
    }
    const d = parsed.data;
    try {
      const now = new Date();
      const [authDoc] = await db
        .select()
        .from(orgAuthorisations)
        .where(
          and(
            eq(orgAuthorisations.id, d.authorisationId),
            eq(orgAuthorisations.organisationId, orgId),
            isNull(orgAuthorisations.revokedAt),
            gte(orgAuthorisations.validUntil, now)
          )
        );
      if (!authDoc) {
        return res.status(409).json({
          error: 'An active, unexpired written organisational authorisation is required before creating a campaign.',
        });
      }

      const [tpl] = await db
        .select()
        .from(simulationTemplates)
        .where(and(eq(simulationTemplates.id, d.templateId), eq(simulationTemplates.isApproved, true)));
      if (!tpl) {
        return res.status(400).json({ error: 'Selected simulation template is not approved.' });
      }

      const [created] = await db
        .insert(campaigns)
        .values({
          organisationId: orgId,
          templateId: tpl.id,
          authorisationId: authDoc.id,
          name: d.name.trim(),
          channel: d.channel,
          status: 'draft',
          targetDepartment: d.targetDepartment?.trim() || null,
          rateLimitPerMin: d.rateLimitPerMin,
          scheduledFor: d.scheduledFor ? new Date(d.scheduledFor) : null,
          ...(d.landingHeadline ? { landingHeadline: d.landingHeadline.trim() } : {}),
          ...(d.landingIntro ? { landingIntro: d.landingIntro.trim() } : {}),
          createdByProfileId: req.profile!.id,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'campaign.created',
        targetType: 'campaign',
        targetId: created.id,
        summary: `Drafted campaign "${created.name}" (${created.channel}).`,
      });

      return res.status(201).json({ campaign: created });
    } catch (error) {
      console.error('Create campaign error:', error);
      return res.status(500).json({ error: 'Unable to create campaign.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/campaigns/:id/submit',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const id = Number(req.params.id);
    try {
      const [c] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, id), eq(campaigns.organisationId, orgId)));
      if (!c) return res.status(404).json({ error: 'Campaign not found.' });
      if (!canTransitionCampaign(c.status as CampaignStatus, 'pending_approval')) {
        return res.status(409).json({ error: `Cannot submit campaign from status "${c.status}".` });
      }

      const scope = await getEligibleCampaignMembers(orgId, c.targetDepartment);
      if (scope.eligible.length === 0) {
        return res.status(409).json({
          error: 'Zero eligible unsuppressed members matched this campaign audience.',
        });
      }

      const [updated] = await db
        .update(campaigns)
        .set({ status: 'pending_approval', updatedAt: new Date() })
        .where(eq(campaigns.id, c.id))
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'campaign.submitted',
        targetType: 'campaign',
        targetId: c.id,
        summary: `Submitted "${c.name}" for approval (${scope.eligible.length} eligible, ${scope.suppressed.length} suppressed).`,
      });

      return res.json({ campaign: updated, eligibleCount: scope.eligible.length, suppressedCount: scope.suppressed.length });
    } catch (error) {
      console.error('Submit campaign error:', error);
      return res.status(500).json({ error: 'Unable to submit campaign.' });
    }
  }
);

const approveSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'changes_requested']),
  reason: z.string().min(4).max(400),
});

orgRouter.post(
  '/orgs/:orgId/campaigns/:id/approve',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const id = Number(req.params.id);
    const parsed = approveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a decision and rationale.' });

    try {
      const [org] = await db.select().from(organisations).where(eq(organisations.id, orgId));
      const [c] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, id), eq(campaigns.organisationId, orgId)));
      if (!org || !c) return res.status(404).json({ error: 'Campaign not found.' });

      const now = new Date();
      const [authDoc] = await db
        .select({ id: orgAuthorisations.id })
        .from(orgAuthorisations)
        .where(
          and(
            eq(orgAuthorisations.id, c.authorisationId),
            isNull(orgAuthorisations.revokedAt),
            gte(orgAuthorisations.validUntil, now)
          )
        );
      const scope = await getEligibleCampaignMembers(orgId, c.targetDepartment);

      if (parsed.data.decision === 'approved') {
        const check = validateCampaignApproval({
          campaignStatus: c.status as CampaignStatus,
          createdByProfileId: c.createdByProfileId,
          reviewerProfileId: req.profile!.id,
          reviewerRole: req.orgRole!,
          dualApprovalRequired: org.dualApprovalRequired,
          hasActiveAuthorisation: Boolean(authDoc),
          recipientCount: scope.eligible.length,
        });
        if (!check.allowed) {
          return res.status(409).json({ error: check.reason });
        }
      }

      const nextStatus: CampaignStatus =
        parsed.data.decision === 'approved' ? 'approved' : 'draft';

      await db.insert(campaignApprovals).values({
        campaignId: c.id,
        organisationId: orgId,
        reviewerProfileId: req.profile!.id,
        decision: parsed.data.decision,
        reason: parsed.data.reason.trim(),
        scopeRecipientCount: scope.eligible.length,
      });

      const [updated] = await db
        .update(campaigns)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(campaigns.id, c.id))
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: `campaign.${parsed.data.decision}`,
        targetType: 'campaign',
        targetId: c.id,
        summary: `Campaign "${c.name}" marked ${parsed.data.decision}: ${parsed.data.reason.trim()}`,
      });

      return res.json({ campaign: updated });
    } catch (error) {
      console.error('Approve campaign error:', error);
      return res.status(500).json({ error: 'Unable to record approval decision.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/campaigns/:id/dispatch',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const id = Number(req.params.id);
    try {
      const [c] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, id), eq(campaigns.organisationId, orgId)));
      if (!c) return res.status(404).json({ error: 'Campaign not found.' });

      if (c.status !== 'approved' && c.status !== 'scheduled' && c.status !== 'paused') {
        return res.status(409).json({
          error: 'Campaign must be explicitly approved before dispatch.',
          code: 'APPROVAL_REQUIRED',
        });
      }

      const result = await enqueueCampaignJobs({
        organisationId: orgId,
        campaignId: c.id,
        baseUrl: resolveBaseUrl(req),
      });

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'campaign.dispatched',
        targetType: 'campaign',
        targetId: c.id,
        summary: `Dispatched campaign "${c.name}" (${result.enqueued} queued, ${result.processed} processed, ${result.suppressed} suppressed).`,
      });

      return res.json(result);
    } catch (error) {
      console.error('Dispatch campaign error:', error);
      return res.status(500).json({ error: 'Unable to dispatch campaign.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/campaigns/:id/cancel',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const id = Number(req.params.id);
    try {
      const [c] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, id), eq(campaigns.organisationId, orgId)));
      if (!c) return res.status(404).json({ error: 'Campaign not found.' });

      await db
        .update(campaignJobs)
        .set({ status: 'cancelled', lastError: 'Cancelled by administrator.', updatedAt: new Date() })
        .where(
          and(
            eq(campaignJobs.campaignId, c.id),
            inArray(campaignJobs.status, ['queued', 'retry_scheduled'])
          )
        );

      const [updated] = await db
        .update(campaigns)
        .set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() })
        .where(eq(campaigns.id, c.id))
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'campaign.cancelled',
        targetType: 'campaign',
        targetId: c.id,
        summary: `Cancelled campaign "${c.name}" and halted remaining queued deliveries.`,
      });

      return res.json({ campaign: updated });
    } catch (error) {
      console.error('Cancel campaign error:', error);
      return res.status(500).json({ error: 'Unable to cancel campaign.' });
    }
  }
);

orgRouter.get(
  '/orgs/:orgId/campaigns/:id',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const id = Number(req.params.id);
    try {
      const [c] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.id, id), eq(campaigns.organisationId, orgId)));
      if (!c) return res.status(404).json({ error: 'Campaign not found.' });

      const [template] = await db
        .select()
        .from(simulationTemplates)
        .where(eq(simulationTemplates.id, c.templateId));

      const approvals = await db
        .select({
          id: campaignApprovals.id,
          decision: campaignApprovals.decision,
          reason: campaignApprovals.reason,
          scopeRecipientCount: campaignApprovals.scopeRecipientCount,
          createdAt: campaignApprovals.createdAt,
          reviewerName: profiles.displayName,
        })
        .from(campaignApprovals)
        .innerJoin(profiles, eq(campaignApprovals.reviewerProfileId, profiles.id))
        .where(eq(campaignApprovals.campaignId, c.id))
        .orderBy(desc(campaignApprovals.createdAt));

      const jobs = await db
        .select()
        .from(campaignJobs)
        .where(eq(campaignJobs.campaignId, c.id))
        .orderBy(desc(campaignJobs.updatedAt));

      const deliveryEvents = await db
        .select()
        .from(emailDeliveryEvents)
        .where(eq(emailDeliveryEvents.campaignId, c.id))
        .orderBy(desc(emailDeliveryEvents.occurredAt))
        .limit(50);

      const recipients = await db
        .select({
          id: campaignRecipients.id,
          deliveryChannel: campaignRecipients.deliveryChannel,
          deliveryStatus: campaignRecipients.deliveryStatus,
          outcome: campaignRecipients.outcome,
          dispatchedAt: campaignRecipients.dispatchedAt,
          department: sql<string>`coalesce(${memberships.department}, ${campaignRecipients.recipientDepartment}, 'General')`,
        })
        .from(campaignRecipients)
        .leftJoin(
          memberships,
          and(
            eq(memberships.profileId, campaignRecipients.profileId),
            eq(memberships.organisationId, orgId)
          )
        )
        .where(eq(campaignRecipients.campaignId, c.id));

      return res.json({
        campaign: c,
        template,
        approvals,
        jobs,
        deliveryEvents,
        recipients,
      });
    } catch (error) {
      console.error('Campaign detail error:', error);
      return res.status(500).json({ error: 'Unable to load campaign detail.' });
    }
  }
);

// Trainer Curriculum Authoring (custom org programmes & lessons)
const createProgSchema = z.object({
  title: z.string().min(4).max(120),
  description: z.string().min(10).max(400),
  durationDays: z.number().int().min(7).max(365),
  minAssessmentScore: z.number().int().min(60).max(100).default(80),
  requiredLessonsCount: z.number().int().min(1).max(30).default(5),
  requiredSimReflections: z.number().int().min(1).max(20).default(1),
});

orgRouter.post(
  '/orgs/:orgId/programmes',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = createProgSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Complete all programme fields.' });
    try {
      const slug = `org-${orgId}-prog-${Date.now().toString(36)}`;
      const [created] = await db
        .insert(programmes)
        .values({
          organisationId: orgId,
          slug,
          ...parsed.data,
          isActive: true,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'programme.created',
        targetType: 'programme',
        targetId: created.id,
        summary: `Created ${created.durationDays}-day programme "${created.title}".`,
      });
      return res.status(201).json({ programme: created });
    } catch (error) {
      console.error('Create programme error:', error);
      return res.status(500).json({ error: 'Unable to create programme.' });
    }
  }
);

const createLessonSchema = z.object({
  title: z.string().min(4).max(120),
  topicKey: z.string().min(2).max(50),
  difficulty: z.enum(['foundation', 'intermediate', 'applied']),
  summary: z.string().min(10).max(300),
  heading: z.string().min(3).max(120),
  body: z.string().min(15).max(1200),
  checklist: z.array(z.string().min(3).max(200)).min(1).max(6),
  estimatedMinutes: z.number().int().min(1).max(45).default(4),
  questionPrompt: z.string().min(8).max(240),
  options: z.array(z.string().min(2).max(180)).length(3),
  correctIndex: z.number().int().min(0).max(2),
  explanation: z.string().min(8).max(300),
});

orgRouter.post(
  '/orgs/:orgId/lessons',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = createLessonSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Complete all micro-lesson fields.' });
    const d = parsed.data;
    try {
      const slug = `org-${orgId}-lesson-${Date.now().toString(36)}`;
      const [created] = await db
        .insert(lessons)
        .values({
          organisationId: orgId,
          slug,
          title: d.title.trim(),
          topicKey: d.topicKey,
          difficulty: d.difficulty,
          summary: d.summary.trim(),
          estimatedMinutes: d.estimatedMinutes,
          isRequired: false,
          sortOrder: 50,
          contentBlocks: [
            { type: 'heading', title: d.heading.trim() },
            { type: 'paragraph', body: d.body.trim() },
            { type: 'checklist', title: 'Key verification steps', items: d.checklist.map((i) => i.trim()) },
          ],
          checkpointQuiz: [
            {
              id: `${slug}-q1`,
              topicKey: d.topicKey,
              prompt: d.questionPrompt.trim(),
              options: d.options.map((o) => o.trim()),
              correctIndex: d.correctIndex,
              explanation: d.explanation.trim(),
            },
          ],
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'lesson.created',
        targetType: 'lesson',
        targetId: created.id,
        summary: `Published custom micro-lesson "${created.title}".`,
      });
      return res.status(201).json({ lesson: created });
    } catch (error) {
      console.error('Create lesson error:', error);
      return res.status(500).json({ error: 'Unable to publish lesson.' });
    }
  }
);

// Cohort Analytics (privacy-conscious with k >= minCohortSize threshold)
orgRouter.get(
  '/orgs/:orgId/analytics',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const [org] = await db.select().from(organisations).where(eq(organisations.id, orgId));
      const minCohort = org?.minCohortSize ?? 5;

      const activeMembers = await db
        .select({
          profileId: memberships.profileId,
          department: memberships.department,
        })
        .from(memberships)
        .where(and(eq(memberships.organisationId, orgId), eq(memberships.status, 'active')));

      const deptByProfile = new Map(activeMembers.map((m) => [m.profileId, m.department]));
      const buckets = new Map<
        string,
        {
          department: string;
          participants: number;
          delivered: number;
          reported: number;
          clicked: number;
          reflectionsCompleted: number;
          lessonsCompleted: number;
        }
      >();

      for (const m of activeMembers) {
        if (!buckets.has(m.department)) {
          buckets.set(m.department, {
            department: m.department,
            participants: 0,
            delivered: 0,
            reported: 0,
            clicked: 0,
            reflectionsCompleted: 0,
            lessonsCompleted: 0,
          });
        }
        buckets.get(m.department)!.participants += 1;
      }

      const recipients = await db
        .select()
        .from(campaignRecipients)
        .where(eq(campaignRecipients.organisationId, orgId));

      for (const r of recipients) {
        const dept =
          (r.profileId !== null ? deptByProfile.get(r.profileId) : undefined) ??
          r.recipientDepartment ??
          'General';
        if (!buckets.has(dept)) continue;
        const b = buckets.get(dept)!;
        if (r.deliveryStatus === 'delivered' || r.deliveryStatus === 'sent') b.delivered += 1;
        if (r.outcome === 'reported') b.reported += 1;
        if (r.outcome === 'clicked_only' || r.outcome === 'clicked_and_learned') b.clicked += 1;
        if (r.outcome === 'clicked_and_learned') b.reflectionsCompleted += 1;
      }

      const memberIds = activeMembers.map((m) => m.profileId);
      let avgAssessmentScore = 0;
      if (memberIds.length > 0) {
        const lpRows = await db
          .select({ profileId: lessonProgress.profileId })
          .from(lessonProgress)
          .where(
            and(inArray(lessonProgress.profileId, memberIds), eq(lessonProgress.status, 'completed'))
          );
        for (const lp of lpRows) {
          const dept = deptByProfile.get(lp.profileId);
          if (dept && buckets.has(dept)) buckets.get(dept)!.lessonsCompleted += 1;
        }

        const attempts = await db
          .select({ scorePct: assessmentAttempts.scorePct })
          .from(assessmentAttempts)
          .where(inArray(assessmentAttempts.profileId, memberIds));
        if (attempts.length > 0) {
          avgAssessmentScore = Math.round(
            attempts.reduce((sum, a) => sum + a.scorePct, 0) / attempts.length
          );
        }
      }

      const cohorts = applyCohortPrivacyThreshold(Array.from(buckets.values()), minCohort);

      // Campaign trend series
      const campRows = await db
        .select({ id: campaigns.id, name: campaigns.name, createdAt: campaigns.createdAt })
        .from(campaigns)
        .where(eq(campaigns.organisationId, orgId))
        .orderBy(campaigns.createdAt);

      const campaignSeries = campRows.map((c) => {
        const recs = recipients.filter((r) => r.campaignId === c.id);
        const deliv = recs.filter(
          (r) => r.deliveryStatus === 'delivered' || r.deliveryStatus === 'sent'
        ).length;
        const rep = recs.filter((r) => r.outcome === 'reported').length;
        const clk = recs.filter(
          (r) => r.outcome === 'clicked_only' || r.outcome === 'clicked_and_learned'
        ).length;
        return {
          name: c.name.slice(0, 22),
          date: c.createdAt.toISOString().slice(0, 10),
          reportRatePct: deliv > 0 ? Math.round((rep / deliv) * 100) : 0,
          interactionRatePct: deliv > 0 ? Math.round((clk / deliv) * 100) : 0,
          delivered: deliv,
        };
      });

      // Events count
      const [eventsRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(simulationEvents)
        .where(eq(simulationEvents.organisationId, orgId));

      return res.json({
        minCohortSize: minCohort,
        avgAssessmentScore,
        totalEvents: Number(eventsRow?.count ?? 0),
        cohorts,
        campaignSeries,
      });
    } catch (error) {
      console.error('Analytics error:', error);
      return res.status(500).json({ error: 'Unable to compute organisation analytics.' });
    }
  }
);

// Formula-safe CSV export of cohort analytics
orgRouter.get(
  '/orgs/:orgId/analytics/export',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const [org] = await db.select().from(organisations).where(eq(organisations.id, orgId));
      const activeMembers = await db
        .select({ profileId: memberships.profileId, department: memberships.department })
        .from(memberships)
        .where(and(eq(memberships.organisationId, orgId), eq(memberships.status, 'active')));
      const recipients = await db
        .select()
        .from(campaignRecipients)
        .where(eq(campaignRecipients.organisationId, orgId));

      const deptMap = new Map(activeMembers.map((m) => [m.profileId, m.department]));
      const buckets = new Map<
        string,
        { department: string; participants: number; delivered: number; reported: number; clicked: number; reflectionsCompleted: number; lessonsCompleted: number }
      >();
      for (const m of activeMembers) {
        if (!buckets.has(m.department)) {
          buckets.set(m.department, {
            department: m.department,
            participants: 0,
            delivered: 0,
            reported: 0,
            clicked: 0,
            reflectionsCompleted: 0,
            lessonsCompleted: 0,
          });
        }
        buckets.get(m.department)!.participants += 1;
      }
      for (const r of recipients) {
        const dept =
          (r.profileId !== null ? deptMap.get(r.profileId) : undefined) ??
          r.recipientDepartment ??
          'General';
        const b = buckets.get(dept);
        if (!b) continue;
        if (r.deliveryStatus === 'delivered' || r.deliveryStatus === 'sent') b.delivered += 1;
        if (r.outcome === 'reported') b.reported += 1;
        if (r.outcome === 'clicked_only' || r.outcome === 'clicked_and_learned') b.clicked += 1;
        if (r.outcome === 'clicked_and_learned') b.reflectionsCompleted += 1;
      }

      const cohorts = applyCohortPrivacyThreshold(Array.from(buckets.values()), org?.minCohortSize ?? 5);
      const header = ['Department', 'Participants', 'Delivered', 'Reported', 'Report Rate %', 'Clicked', 'Interaction Rate %', 'Reflections Completed'];
      const lines = [
        header.map(sanitizeCsvCell).join(','),
        ...cohorts.map((c) =>
          [
            c.department,
            c.participants,
            c.delivered,
            c.reported,
            c.reportRatePct,
            c.clicked,
            c.interactionRatePct,
            c.reflectionsCompleted,
          ]
            .map(sanitizeCsvCell)
            .join(',')
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="phishshield-${org?.slug ?? orgId}-analytics.csv"`);
      return res.send(lines.join('\n'));
    } catch (error) {
      console.error('CSV export error:', error);
      return res.status(500).json({ error: 'Unable to export CSV.' });
    }
  }
);

// Suppression controls
orgRouter.get(
  '/orgs/:orgId/suppressions',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select()
        .from(suppressionRecords)
        .where(eq(suppressionRecords.organisationId, orgId))
        .orderBy(desc(suppressionRecords.createdAt));
      return res.json({ suppressions: rows });
    } catch (error) {
      console.error('GET suppressions error:', error);
      return res.status(500).json({ error: 'Unable to load suppression list.' });
    }
  }
);

const suppressionSchema = z.object({
  email: z.string().email(),
  reason: z.enum(['hard_bounce', 'spam_complaint', 'manual_admin', 'user_opt_out', 'leave_of_absence']),
  note: z.string().max(240).optional(),
});

orgRouter.post(
  '/orgs/:orgId/suppressions',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = suppressionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and reason.' });
    try {
      const [created] = await db
        .insert(suppressionRecords)
        .values({
          organisationId: orgId,
          email: parsed.data.email.trim().toLowerCase(),
          reason: parsed.data.reason,
          note: parsed.data.note?.trim() || null,
          createdByProfileId: req.profile!.id,
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'suppression.added',
        targetType: 'suppression_record',
        targetId: created.id,
        summary: `Suppressed ${created.email} (${created.reason}).`,
      });
      return res.status(201).json({ suppression: created });
    } catch (error) {
      console.error('Add suppression error:', error);
      return res.status(500).json({ error: 'Unable to add suppression record.' });
    }
  }
);

orgRouter.delete(
  '/orgs/:orgId/suppressions/:sid',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const sid = Number(req.params.sid);
    try {
      await db
        .delete(suppressionRecords)
        .where(and(eq(suppressionRecords.id, sid), eq(suppressionRecords.organisationId, orgId)));
      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'suppression.removed',
        targetType: 'suppression_record',
        targetId: sid,
        summary: `Removed suppression entry #${sid}.`,
      });
      return res.json({ deleted: true });
    } catch (error) {
      console.error('Delete suppression error:', error);
      return res.status(500).json({ error: 'Unable to remove suppression.' });
    }
  }
);

// NDPA Retention Policy
orgRouter.get(
  '/orgs/:orgId/retention',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      let [policy] = await db
        .select()
        .from(dataRetentionPolicies)
        .where(eq(dataRetentionPolicies.organisationId, orgId));
      if (!policy) {
        [policy] = await db
          .insert(dataRetentionPolicies)
          .values({ organisationId: orgId })
          .returning();
      }
      return res.json({ policy });
    } catch (error) {
      console.error('GET retention error:', error);
      return res.status(500).json({ error: 'Unable to load retention policy.' });
    }
  }
);

const retentionSchema = z.object({
  simEventsDays: z.number().int().min(30).max(1825),
  feedbackDays: z.number().int().min(30).max(1825),
  deliveryLogsDays: z.number().int().min(14).max(365),
  auditLogsDays: z.number().int().min(90).max(2555),
  autoAnonymiseRemovedMembers: z.boolean(),
});

orgRouter.patch(
  '/orgs/:orgId/retention',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const parsed = retentionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid retention durations.' });
    try {
      const [policy] = await db
        .insert(dataRetentionPolicies)
        .values({ organisationId: orgId, ...parsed.data, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: dataRetentionPolicies.organisationId,
          set: { ...parsed.data, updatedAt: new Date() },
        })
        .returning();

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'retention.updated',
        targetType: 'data_retention_policy',
        targetId: orgId,
        summary: `Updated NDPA retention schedule (sim events ${policy.simEventsDays}d, logs ${policy.deliveryLogsDays}d).`,
      });
      return res.json({ policy });
    } catch (error) {
      console.error('PATCH retention error:', error);
      return res.status(500).json({ error: 'Unable to save retention policy.' });
    }
  }
);

// Immutable Audit Logs
orgRouter.get(
  '/orgs/:orgId/audit-logs',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          targetType: auditLogs.targetType,
          targetId: auditLogs.targetId,
          summary: auditLogs.summary,
          createdAt: auditLogs.createdAt,
          actorName: profiles.displayName,
          actorEmail: profiles.email,
        })
        .from(auditLogs)
        .leftJoin(profiles, eq(auditLogs.actorProfileId, profiles.id))
        .where(eq(auditLogs.organisationId, orgId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(100);
      return res.json({ logs: rows });
    } catch (error) {
      console.error('GET audit logs error:', error);
      return res.status(500).json({ error: 'Unable to load audit logs.' });
    }
  }
);

// Durable Queue Monitor + Dead-letter retry + batch trigger
orgRouter.get(
  '/orgs/:orgId/queue',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const jobs = await db
        .select()
        .from(campaignJobs)
        .where(eq(campaignJobs.organisationId, orgId))
        .orderBy(desc(campaignJobs.updatedAt))
        .limit(100);

      const summary = {
        queued: jobs.filter((j) => j.status === 'queued').length,
        retryScheduled: jobs.filter((j) => j.status === 'retry_scheduled').length,
        succeeded: jobs.filter((j) => j.status === 'succeeded').length,
        deadLetter: jobs.filter((j) => j.status === 'dead_letter').length,
        cancelled: jobs.filter((j) => j.status === 'cancelled').length,
      };

      const deliveryEvents = await db
        .select()
        .from(emailDeliveryEvents)
        .where(eq(emailDeliveryEvents.organisationId, orgId))
        .orderBy(desc(emailDeliveryEvents.occurredAt))
        .limit(40);

      return res.json({
        summary,
        jobs,
        deliveryEvents,
        resendConfigured: isResendConfigured(),
      });
    } catch (error) {
      console.error('GET queue error:', error);
      return res.status(500).json({ error: 'Unable to load queue monitor.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/queue/process',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const processed = await processDueCampaignJobs({
        organisationId: orgId,
        baseUrl: resolveBaseUrl(req),
      });
      return res.json({ processed });
    } catch (error) {
      console.error('Queue process error:', error);
      return res.status(500).json({ error: 'Unable to process queued jobs.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/queue/retry-dead-letter',
  requireOrgRole(['owner', 'admin']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const updated = await db
        .update(campaignJobs)
        .set({
          status: 'retry_scheduled',
          attemptCount: 0,
          nextAttemptAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(
          and(eq(campaignJobs.organisationId, orgId), eq(campaignJobs.status, 'dead_letter'))
        )
        .returning({ id: campaignJobs.id });

      const processed = await processDueCampaignJobs({
        organisationId: orgId,
        baseUrl: resolveBaseUrl(req),
      });

      await recordAuditLog({
        organisationId: orgId,
        actorProfileId: req.profile!.id,
        action: 'queue.dead_letter_retried',
        targetType: 'campaign_job',
        summary: `Requeued ${updated.length} dead-letter job(s); processed ${processed}.`,
      });

      return res.json({ requeued: updated.length, processed });
    } catch (error) {
      console.error('Retry DLQ error:', error);
      return res.status(500).json({ error: 'Unable to retry dead-letter jobs.' });
    }
  }
);

// AI Aggregate Feedback Synthesis & Trainer Lesson Assistant + Token Spend Ledger
orgRouter.get(
  '/orgs/:orgId/ai/usage',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const [org] = await db
        .select({ aiEnabled: organisations.aiEnabled, cap: organisations.aiMonthlyTokenCap })
        .from(organisations)
        .where(eq(organisations.id, orgId));

      const rows = await db
        .select()
        .from(aiUsageLedger)
        .where(eq(aiUsageLedger.organisationId, orgId))
        .orderBy(desc(aiUsageLedger.createdAt))
        .limit(30);

      const totalTokens = rows.reduce((s, r) => s + r.promptTokens + r.completionTokens, 0);
      const totalCostUsd = Number(rows.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(5));

      return res.json({
        openaiConfigured: isOpenAiConfigured(),
        model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
        aiEnabled: org?.aiEnabled ?? true,
        monthlyTokenCap: org?.cap ?? 250000,
        recentTokensUsed: totalTokens,
        recentCostUsd: totalCostUsd,
        ledger: rows,
      });
    } catch (error) {
      console.error('AI usage error:', error);
      return res.status(500).json({ error: 'Unable to load AI usage ledger.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/ai/feedback-summary',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    try {
      const rows = await db
        .select({
          topicKey: learningFeedback.topicKey,
          clarityRating: learningFeedback.clarityRating,
          realismRating: learningFeedback.realismRating,
          commentText: learningFeedback.commentText,
        })
        .from(learningFeedback)
        .where(eq(learningFeedback.organisationId, orgId))
        .orderBy(desc(learningFeedback.createdAt))
        .limit(80);

      const summary = await summariseAggregateFeedback({
        organisationId: orgId,
        profileId: req.profile!.id,
        comments: rows
          .filter((r) => Boolean(r.commentText))
          .map((r) => ({
            topicKey: r.topicKey,
            clarityRating: r.clarityRating,
            realismRating: r.realismRating,
            comment: r.commentText!,
          })),
      });

      return res.json({ feedbackCount: rows.length, ...summary });
    } catch (error) {
      console.error('AI feedback summary error:', error);
      return res.status(500).json({ error: 'Unable to summarise feedback.' });
    }
  }
);

orgRouter.post(
  '/orgs/:orgId/ai/draft-lesson',
  requireOrgRole(['owner', 'admin', 'trainer']),
  async (req: AuthRequest, res: Response) => {
    const orgId = Number(req.params.orgId);
    const topicKey = String(req.body?.topicKey || 'safe_verification');
    const audienceContext = String(req.body?.audienceContext || 'General employees').slice(0, 200);
    try {
      const result = await draftLessonAssistant({
        organisationId: orgId,
        profileId: req.profile!.id,
        topicKey,
        audienceContext,
      });
      return res.json(result);
    } catch (error) {
      console.error('AI draft lesson error:', error);
      return res.status(500).json({ error: 'Unable to draft lesson.' });
    }
  }
);

// Sole Owner Admin Overview (strictly restricted to verified owner email)
orgRouter.get('/platform/overview', requirePlatformAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const orgRows = await db
      .select({
        id: organisations.id,
        name: organisations.name,
        slug: organisations.slug,
        primaryDomain: organisations.primaryDomain,
        status: organisations.status,
        dailyEmailCap: organisations.dailyEmailCap,
        createdAt: organisations.createdAt,
      })
      .from(organisations)
      .orderBy(desc(organisations.createdAt));

    const userRows = await db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        email: profiles.email,
        accountType: profiles.accountType,
        onboardingCompleted: profiles.onboardingCompleted,
        isPlatformAdmin: profiles.isPlatformAdmin,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .orderBy(desc(profiles.createdAt))
      .limit(100);

    const [profileCount] = await db.select({ count: sql<number>`count(*)::int` }).from(profiles);
    const [campaignCount] = await db.select({ count: sql<number>`count(*)::int` }).from(campaigns);
    const [certCount] = await db.select({ count: sql<number>`count(*)::int` }).from(certificates);

    return res.json({
      ownerEmail: getSoleAdminEmail(),
      totals: {
        organisations: orgRows.length,
        profiles: Number(profileCount?.count ?? 0),
        campaigns: Number(campaignCount?.count ?? 0),
        certificates: Number(certCount?.count ?? 0),
      },
      organisations: orgRows,
      users: userRows,
    });
  } catch (error) {
    console.error('Platform overview error:', error);
    return res.status(500).json({ error: 'Unable to load platform overview.' });
  }
});
