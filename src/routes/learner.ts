import { Router, type Response } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  assessmentAttempts,
  assessments,
  campaignRecipients,
  certificates,
  consentAcknowledgements,
  enrolments,
  learningFeedback,
  learningRecommendations,
  lessonProgress,
  lessons,
  memberships,
  notificationPreferences,
  organisations,
  profiles,
  programmes,
  simulationEvents,
  simulationTemplates,
  suppressionRecords,
} from '../db/schema.ts';
import { ensureCanonicalCatalogSeeded } from '../db/seed.ts';
import { isRequestSoleAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateNextReview,
  calculateUpdatedStreak,
  generateOpaqueToken,
  gradeAssessment,
  type RuleRecCandidate,
} from '../domain/rules.ts';
import { SIMULATION_CATEGORIES, TOPIC_LABELS } from '../domain/topics.ts';
import { generateAdaptiveRecommendations, isOpenAiConfigured } from '../services/openai.ts';
import { computeEnrolmentEligibility } from '../services/certificates.ts';
import { recordAuditLog } from '../services/audit.ts';

export const learnerRouter = Router();
learnerRouter.use(requireAuth);

// Current authenticated profile + memberships + consents
learnerRouter.get('/me', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const userMemberships = await db
      .select({
        membershipId: memberships.id,
        organisationId: organisations.id,
        organisationName: organisations.name,
        organisationSlug: organisations.slug,
        primaryDomain: organisations.primaryDomain,
        role: memberships.role,
        department: memberships.department,
        status: memberships.status,
      })
      .from(memberships)
      .innerJoin(organisations, eq(memberships.organisationId, organisations.id))
      .where(and(eq(memberships.profileId, profile.id), eq(memberships.status, 'active')));

    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.profileId, profile.id));

    const consents = await db
      .select()
      .from(consentAcknowledgements)
      .where(eq(consentAcknowledgements.profileId, profile.id))
      .orderBy(desc(consentAcknowledgements.acknowledgedAt))
      .limit(5);

    const [selfSuppressed] = await db
      .select({ id: suppressionRecords.id })
      .from(suppressionRecords)
      .where(
        and(
          eq(suppressionRecords.email, profile.email.toLowerCase()),
          eq(suppressionRecords.reason, 'user_opt_out')
        )
      )
      .limit(1);

    res.json({
      profile,
      memberships: userMemberships,
      preferences: prefs ?? null,
      consents,
      optedOutOfEmailSimulations: Boolean(selfSuppressed),
    });
  } catch (error) {
    console.error('GET /me error:', error);
    res.status(500).json({ error: 'Failed to load profile.', code: 'INTERNAL_ERROR' });
  }
});

const enrolOnboardingSchema = z.object({
  displayName: z.string().min(2).max(80),
  accountType: z.enum(['individual', 'organisation']),
  acknowledgedParticipation: z.literal(true),
  programmeId: z.number().int().positive().optional(),
  customDurationDays: z.number().int().min(7).max(365).optional(),
  organisationName: z.string().min(2).max(100).optional(),
  primaryDomain: z.string().min(3).max(120).optional(),
});

// Complete informed enrolment & participation disclosure
learnerRouter.post('/me/enrol', async (req: AuthRequest, res: Response) => {
  const parsed = enrolOnboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Please complete your display name and confirm the informed participation acknowledgement.',
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const data = parsed.data;

    if (data.accountType === 'organisation' && !isRequestSoleAdmin(req)) {
      return res.status(403).json({
        error: 'Only the site owner can create an organisation workspace. Please choose Individual learner.',
        code: 'FORBIDDEN',
      });
    }

    const [updatedProfile] = await db
      .update(profiles)
      .set({
        displayName: data.displayName.trim(),
        accountType: data.accountType,
        onboardingCompleted: true,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, profile.id))
      .returning();

    let createdOrgId: number | null = null;
    if (data.accountType === 'organisation' && data.organisationName?.trim()) {
      const cleanName = data.organisationName.trim();
      const baseSlug = cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'org';
      const slug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
      const domain = (data.primaryDomain || profile.email.split('@')[1] || 'company.example')
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .trim();

      const [org] = await db
        .insert(organisations)
        .values({
          name: cleanName,
          slug,
          primaryDomain: domain,
          createdByProfileId: profile.id,
        })
        .returning();

      createdOrgId = org.id;

      await db.insert(memberships).values({
        organisationId: org.id,
        profileId: profile.id,
        role: 'owner',
        department: 'Security & Leadership',
        status: 'active',
      });

      await recordAuditLog({
        organisationId: org.id,
        actorProfileId: profile.id,
        action: 'organisation.created',
        targetType: 'organisation',
        targetId: org.id,
        summary: `Registered organisation "${org.name}" (${org.primaryDomain}).`,
      });
    }

    await db.insert(consentAcknowledgements).values({
      profileId: profile.id,
      organisationId: createdOrgId,
      policyVersion: '2026.1',
      lawfulBasis: data.accountType === 'individual' ? 'consent' : 'employment_contract',
      acknowledgedSimulations: true,
    });

    // Enrol in selected or default 30-day programme
    let progId = data.programmeId;
    let durationDays = data.customDurationDays;
    if (!progId) {
      const [defaultProg] = await db
        .select()
        .from(programmes)
        .where(eq(programmes.slug, 'foundation-30-day'))
        .limit(1);
      progId = defaultProg?.id;
      durationDays = durationDays ?? defaultProg?.durationDays ?? 30;
    } else {
      const [chosen] = await db
        .select()
        .from(programmes)
        .where(eq(programmes.id, progId))
        .limit(1);
      durationDays = durationDays ?? chosen?.durationDays ?? 30;
    }

    if (progId) {
      const targetEndAt = new Date(Date.now() + (durationDays ?? 30) * 86_400_000);
      await db
        .insert(enrolments)
        .values({
          profileId: profile.id,
          organisationId: createdOrgId,
          programmeId: progId,
          targetEndAt,
        })
        .onConflictDoNothing({
          target: [enrolments.profileId, enrolments.programmeId],
        });
    }

    await recordAuditLog({
      organisationId: createdOrgId,
      actorProfileId: profile.id,
      action: 'profile.enrolled',
      targetType: 'profile',
      targetId: profile.id,
      summary: `Completed informed enrolment disclosure (${data.accountType} account).`,
    });

    return res.json({ profile: updatedProfile, organisationId: createdOrgId });
  } catch (error) {
    console.error('POST /me/enrol error:', error);
    return res.status(500).json({ error: 'Unable to complete enrolment.', code: 'INTERNAL_ERROR' });
  }
});

const prefSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  themePref: z.enum(['light', 'dark']).optional(),
  lessonReminders: z.boolean().optional(),
  refresherEmails: z.boolean().optional(),
  weeklyDigest: z.boolean().optional(),
  timezone: z.string().min(2).max(60).optional(),
  optOutEmailSimulations: z.boolean().optional(),
});

learnerRouter.patch('/me/preferences', async (req: AuthRequest, res: Response) => {
  const parsed = prefSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid preference values.', code: 'VALIDATION_ERROR' });
  }
  try {
    const profile = req.profile!;
    const d = parsed.data;
    if (d.displayName || d.themePref) {
      await db
        .update(profiles)
        .set({
          ...(d.displayName ? { displayName: d.displayName.trim() } : {}),
          ...(d.themePref ? { themePref: d.themePref } : {}),
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profile.id));
    }

    if (
      d.lessonReminders !== undefined ||
      d.refresherEmails !== undefined ||
      d.weeklyDigest !== undefined ||
      d.timezone !== undefined
    ) {
      await db
        .insert(notificationPreferences)
        .values({
          profileId: profile.id,
          lessonReminders: d.lessonReminders ?? true,
          refresherEmails: d.refresherEmails ?? true,
          weeklyDigest: d.weeklyDigest ?? false,
          timezone: d.timezone ?? 'Africa/Lagos',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: notificationPreferences.profileId,
          set: {
            ...(d.lessonReminders !== undefined ? { lessonReminders: d.lessonReminders } : {}),
            ...(d.refresherEmails !== undefined ? { refresherEmails: d.refresherEmails } : {}),
            ...(d.weeklyDigest !== undefined ? { weeklyDigest: d.weeklyDigest } : {}),
            ...(d.timezone !== undefined ? { timezone: d.timezone } : {}),
            updatedAt: new Date(),
          },
        });
    }

    if (d.optOutEmailSimulations !== undefined) {
      if (d.optOutEmailSimulations) {
        const existing = await db
          .select({ id: suppressionRecords.id })
          .from(suppressionRecords)
          .where(
            and(
              eq(suppressionRecords.email, profile.email.toLowerCase()),
              eq(suppressionRecords.reason, 'user_opt_out')
            )
          );
        if (!existing.length) {
          await db.insert(suppressionRecords).values({
            organisationId: null,
            email: profile.email.toLowerCase(),
            reason: 'user_opt_out',
            note: 'Self-service email simulation opt-out.',
            createdByProfileId: profile.id,
          });
        }
      } else {
        await db
          .delete(suppressionRecords)
          .where(
            and(
              eq(suppressionRecords.email, profile.email.toLowerCase()),
              eq(suppressionRecords.reason, 'user_opt_out')
            )
          );
      }
    }

    return res.json({ updated: true });
  } catch (error) {
    console.error('PATCH /me/preferences error:', error);
    return res.status(500).json({ error: 'Unable to update preferences.', code: 'INTERNAL_ERROR' });
  }
});

// NDPA Data Subject Access Request (DSAR) personal JSON export
learnerRouter.get('/me/export', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const [consents, userEnrolments, progress, attempts, feedback, certs] = await Promise.all([
      db.select().from(consentAcknowledgements).where(eq(consentAcknowledgements.profileId, profile.id)),
      db.select().from(enrolments).where(eq(enrolments.profileId, profile.id)),
      db.select().from(lessonProgress).where(eq(lessonProgress.profileId, profile.id)),
      db.select().from(assessmentAttempts).where(eq(assessmentAttempts.profileId, profile.id)),
      db.select().from(learningFeedback).where(eq(learningFeedback.profileId, profile.id)),
      db.select().from(certificates).where(eq(certificates.profileId, profile.id)),
    ]);

    res.setHeader('Content-Disposition', 'attachment; filename="phishshield-personal-data-export.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      policy: 'NDPA 2023 Data Subject Access Export',
      profile: {
        email: profile.email,
        displayName: profile.displayName,
        accountType: profile.accountType,
      },
      consents,
      enrolments: userEnrolments,
      lessonProgress: progress,
      assessmentAttempts: attempts,
      learningFeedback: feedback,
      certificates: certs,
    });
  } catch (error) {
    console.error('DSAR export failed:', error);
    res.status(500).json({ error: 'Unable to generate data export.', code: 'INTERNAL_ERROR' });
  }
});

learnerRouter.post('/me/delete-request', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    await db
      .update(profiles)
      .set({ status: 'deletion_requested', updatedAt: new Date() })
      .where(eq(profiles.id, profile.id));
    await recordAuditLog({
      actorProfileId: profile.id,
      action: 'profile.deletion_requested',
      targetType: 'profile',
      targetId: profile.id,
      summary: 'Submitted personal data erasure request under NDPA storage rights.',
    });
    res.json({ requested: true });
  } catch (error) {
    console.error('Delete request failed:', error);
    res.status(500).json({ error: 'Unable to submit erasure request.', code: 'INTERNAL_ERROR' });
  }
});

// Helper to gather active recommendations candidates
async function buildRecCandidates(profileId: number): Promise<RuleRecCandidate[]> {
  const allLessons = await db
    .select()
    .from(lessons)
    .where(isNull(lessons.organisationId))
    .orderBy(asc(lessons.sortOrder));

  const progRows = await db
    .select()
    .from(lessonProgress)
    .where(eq(lessonProgress.profileId, profileId));
  const progByLesson = new Map(progRows.map((p) => [p.lessonId, p]));

  const recentClicked = await db
    .select({ topicKey: simulationTemplates.topicKey })
    .from(simulationEvents)
    .innerJoin(campaignRecipients, eq(simulationEvents.recipientId, campaignRecipients.id))
    .innerJoin(simulationTemplates, eq(campaignRecipients.templateId, simulationTemplates.id))
    .where(
      and(
        eq(simulationEvents.profileId, profileId),
        eq(simulationEvents.eventType, 'link_clicked')
      )
    )
    .orderBy(desc(simulationEvents.occurredAt))
    .limit(5);
  const clickedTopics = new Set(recentClicked.map((r) => r.topicKey));

  const recentAttempts = await db
    .select({ breakdown: assessmentAttempts.topicBreakdownJson })
    .from(assessmentAttempts)
    .where(eq(assessmentAttempts.profileId, profileId))
    .orderBy(desc(assessmentAttempts.submittedAt))
    .limit(3);
  const weakTopics = new Set<string>();
  for (const a of recentAttempts) {
    for (const [topic, stat] of Object.entries(a.breakdown ?? {})) {
      if (stat.pct < 80) weakTopics.add(topic);
    }
  }

  return allLessons.map((l) => {
    const p = progByLesson.get(l.id);
    return {
      lessonId: l.id,
      topicKey: l.topicKey,
      title: l.title,
      isCompleted: p?.status === 'completed',
      checkpointScore: p?.checkpointScore ?? null,
      nextReviewAt: p?.nextReviewAt ?? null,
      recentSimClickOnTopic: clickedTopics.has(l.topicKey),
      weakAssessmentOnTopic: weakTopics.has(l.topicKey),
    };
  });
}

// Personal Learning Dashboard (strictly real database metrics, encouraging non-punitive framing)
learnerRouter.get('/learn/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;

    const userEnrolments = await db
      .select({
        enrolment: enrolments,
        programme: programmes,
      })
      .from(enrolments)
      .innerJoin(programmes, eq(enrolments.programmeId, programmes.id))
      .where(eq(enrolments.profileId, profile.id))
      .orderBy(desc(enrolments.startedAt));

    const allLessons = await db
      .select({
        id: lessons.id,
        slug: lessons.slug,
        title: lessons.title,
        topicKey: lessons.topicKey,
        estimatedMinutes: lessons.estimatedMinutes,
        difficulty: lessons.difficulty,
      })
      .from(lessons)
      .where(isNull(lessons.organisationId))
      .orderBy(asc(lessons.sortOrder));

    const progressRows = await db
      .select()
      .from(lessonProgress)
      .where(eq(lessonProgress.profileId, profile.id));

    const completedRows = progressRows.filter((p) => p.status === 'completed');
    const avgCheckpointScore =
      completedRows.length > 0
        ? Math.round(
            completedRows.reduce((sum, r) => sum + (r.checkpointScore ?? 0), 0) /
              completedRows.length
          )
        : 0;

    const attempts = await db
      .select({
        id: assessmentAttempts.id,
        assessmentTitle: assessments.title,
        scorePct: assessmentAttempts.scorePct,
        passed: assessmentAttempts.passed,
        topicBreakdown: assessmentAttempts.topicBreakdownJson,
        submittedAt: assessmentAttempts.submittedAt,
      })
      .from(assessmentAttempts)
      .innerJoin(assessments, eq(assessmentAttempts.assessmentId, assessments.id))
      .where(eq(assessmentAttempts.profileId, profile.id))
      .orderBy(desc(assessmentAttempts.submittedAt))
      .limit(10);

    const inboxRows = await db
      .select({
        id: campaignRecipients.id,
        outcome: campaignRecipients.outcome,
        deliveryStatus: campaignRecipients.deliveryStatus,
        inboxReadAt: campaignRecipients.inboxReadAt,
      })
      .from(campaignRecipients)
      .where(eq(campaignRecipients.profileId, profile.id));

    const unreadInboxCount = inboxRows.filter(
      (r) => !r.inboxReadAt && r.deliveryStatus === 'delivered'
    ).length;
    const reportedCount = inboxRows.filter((r) => r.outcome === 'reported').length;
    const learnedCount = inboxRows.filter((r) => r.outcome === 'clicked_and_learned').length;

    const feedbackRows = await db
      .select()
      .from(learningFeedback)
      .where(eq(learningFeedback.profileId, profile.id))
      .orderBy(desc(learningFeedback.createdAt))
      .limit(6);

    const userCerts = await db
      .select()
      .from(certificates)
      .where(eq(certificates.profileId, profile.id))
      .orderBy(desc(certificates.issuedAt));

    // Active recommendations (seed rule-based lazily if none yet)
    let recRows = await db
      .select({
        id: learningRecommendations.id,
        lessonId: learningRecommendations.lessonId,
        topicKey: learningRecommendations.topicKey,
        source: learningRecommendations.source,
        rationaleText: learningRecommendations.rationaleText,
        priorityScore: learningRecommendations.priorityScore,
        generatedAt: learningRecommendations.generatedAt,
        lessonTitle: lessons.title,
        lessonSlug: lessons.slug,
        estimatedMinutes: lessons.estimatedMinutes,
      })
      .from(learningRecommendations)
      .innerJoin(lessons, eq(learningRecommendations.lessonId, lessons.id))
      .where(
        and(
          eq(learningRecommendations.profileId, profile.id),
          eq(learningRecommendations.status, 'active')
        )
      )
      .orderBy(desc(learningRecommendations.priorityScore))
      .limit(4);

    if (recRows.length === 0) {
      const candidates = await buildRecCandidates(profile.id);
      const generated = await generateAdaptiveRecommendations({
        organisationId: userEnrolments[0]?.enrolment.organisationId ?? null,
        profileId: profile.id,
        candidates,
      });
      for (const item of generated.items) {
        await db.insert(learningRecommendations).values({
          profileId: profile.id,
          organisationId: userEnrolments[0]?.enrolment.organisationId ?? null,
          lessonId: item.lessonId,
          topicKey: item.topicKey,
          source: generated.source,
          rationaleText: item.rationaleText,
          priorityScore: item.priorityScore,
          status: 'active',
        });
      }
      recRows = await db
        .select({
          id: learningRecommendations.id,
          lessonId: learningRecommendations.lessonId,
          topicKey: learningRecommendations.topicKey,
          source: learningRecommendations.source,
          rationaleText: learningRecommendations.rationaleText,
          priorityScore: learningRecommendations.priorityScore,
          generatedAt: learningRecommendations.generatedAt,
          lessonTitle: lessons.title,
          lessonSlug: lessons.slug,
          estimatedMinutes: lessons.estimatedMinutes,
        })
        .from(learningRecommendations)
        .innerJoin(lessons, eq(learningRecommendations.lessonId, lessons.id))
        .where(
          and(
            eq(learningRecommendations.profileId, profile.id),
            eq(learningRecommendations.status, 'active')
          )
        )
        .orderBy(desc(learningRecommendations.priorityScore))
        .limit(4);
    }

    // Topic mastery strengths & improvement areas computed from real lesson checkpoints + assessment attempts
    const lessonById = new Map(allLessons.map((l) => [l.id, l]));
    const topicScoreBuckets: Record<string, number[]> = {};
    for (const p of completedRows) {
      const l = lessonById.get(p.lessonId);
      if (l && typeof p.checkpointScore === 'number') {
        topicScoreBuckets[l.topicKey] = topicScoreBuckets[l.topicKey] ?? [];
        topicScoreBuckets[l.topicKey].push(p.checkpointScore);
      }
    }
    for (const a of attempts) {
      for (const [tKey, stat] of Object.entries(a.topicBreakdown ?? {})) {
        topicScoreBuckets[tKey] = topicScoreBuckets[tKey] ?? [];
        topicScoreBuckets[tKey].push(stat.pct);
      }
    }

    const topicMastery = Object.entries(topicScoreBuckets).map(([topicKey, scores]) => ({
      topicKey,
      topicLabel: TOPIC_LABELS[topicKey] ?? topicKey,
      avgScore: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      samples: scores.length,
    }));

    const strengths = topicMastery
      .filter((t) => t.avgScore >= 80)
      .sort((a, b) => b.avgScore - a.avgScore)
      .slice(0, 4);
    const focusAreas = topicMastery
      .filter((t) => t.avgScore < 80)
      .sort((a, b) => a.avgScore - b.avgScore)
      .slice(0, 4);

    // Upcoming spaced-repetition reviews
    const upcomingReviews = completedRows
      .filter((p) => p.nextReviewAt)
      .map((p) => ({
        lessonId: p.lessonId,
        lessonTitle: lessonById.get(p.lessonId)?.title ?? 'Refresher',
        topicLabel: TOPIC_LABELS[lessonById.get(p.lessonId)?.topicKey ?? ''] ?? 'Awareness',
        nextReviewAt: p.nextReviewAt!,
        isDue: p.nextReviewAt!.getTime() <= Date.now(),
        repetitionStep: p.repetitionStep,
      }))
      .sort((a, b) => a.nextReviewAt.getTime() - b.nextReviewAt.getTime())
      .slice(0, 5);

    const primaryEnrolment = userEnrolments[0];
    const activeEligibility = primaryEnrolment
      ? await computeEnrolmentEligibility(profile.id, primaryEnrolment.enrolment.id)
      : null;

    // Score trend timeline (real completed assessments & checkpoints)
    const trendPoints = [...attempts]
      .reverse()
      .map((a, idx) => ({
        label: `Exam ${idx + 1}`,
        score: a.scorePct,
        date: a.submittedAt.toISOString().slice(0, 10),
      }));

    res.json({
      primaryEnrolment: primaryEnrolment
        ? {
            id: primaryEnrolment.enrolment.id,
            programmeId: primaryEnrolment.programme.id,
            title: primaryEnrolment.programme.title,
            durationDays: primaryEnrolment.programme.durationDays,
            status: primaryEnrolment.enrolment.status,
            startedAt: primaryEnrolment.enrolment.startedAt,
            targetEndAt: primaryEnrolment.enrolment.targetEndAt,
            currentStreakDays: primaryEnrolment.enrolment.currentStreakDays,
            requiredLessonsCount: primaryEnrolment.programme.requiredLessonsCount,
            completedLessonsCount: completedRows.length,
            progressPct: Math.min(
              100,
              Math.round(
                (completedRows.length / Math.max(1, primaryEnrolment.programme.requiredLessonsCount)) *
                  100
              )
            ),
          }
        : null,
      metrics: {
        lessonsCompleted: completedRows.length,
        totalLessonsAvailable: allLessons.length,
        avgCheckpointScore,
        assessmentsTaken: attempts.length,
        bestAssessmentScore: attempts.length > 0 ? Math.max(...attempts.map((a) => a.scorePct)) : null,
        streakDays: primaryEnrolment?.enrolment.currentStreakDays ?? 0,
        unreadInboxCount,
        simulationsReported: reportedCount,
        simulationsReflected: learnedCount,
        certificatesEarned: userCerts.length,
      },
      recommendations: recRows,
      openaiConfigured: isOpenAiConfigured(),
      strengths,
      focusAreas,
      upcomingReviews,
      recentAttempts: attempts.slice(0, 5),
      recentFeedback: feedbackRows,
      trendPoints,
      certificates: userCerts,
      eligibility: activeEligibility,
    });
  } catch (error) {
    console.error('GET /learn/dashboard error:', error);
    res.status(500).json({ error: 'Unable to load learning dashboard.', code: 'INTERNAL_ERROR' });
  }
});

// Refresh adaptive recommendations (uses external OpenAI if configured, else rule engine)
learnerRouter.post('/ai/recommendations/refresh', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const [activeEnrolment] = await db
      .select({ organisationId: enrolments.organisationId })
      .from(enrolments)
      .where(eq(enrolments.profileId, profile.id))
      .limit(1);

    const candidates = await buildRecCandidates(profile.id);
    const result = await generateAdaptiveRecommendations({
      organisationId: activeEnrolment?.organisationId ?? null,
      profileId: profile.id,
      candidates,
    });

    await db
      .update(learningRecommendations)
      .set({ status: 'dismissed' })
      .where(
        and(
          eq(learningRecommendations.profileId, profile.id),
          eq(learningRecommendations.status, 'active')
        )
      );

    for (const item of result.items) {
      await db.insert(learningRecommendations).values({
        profileId: profile.id,
        organisationId: activeEnrolment?.organisationId ?? null,
        lessonId: item.lessonId,
        topicKey: item.topicKey,
        source: result.source,
        rationaleText: item.rationaleText,
        priorityScore: item.priorityScore,
        status: 'active',
      });
    }

    res.json({ source: result.source, note: result.note, count: result.items.length });
  } catch (error) {
    console.error('Refresh recommendations error:', error);
    res.status(500).json({ error: 'Unable to refresh recommendations.', code: 'INTERNAL_ERROR' });
  }
});

// Programmes listing & enrolment
learnerRouter.get('/learn/programmes', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const userOrgIds = (
      await db
        .select({ orgId: memberships.organisationId })
        .from(memberships)
        .where(and(eq(memberships.profileId, profile.id), eq(memberships.status, 'active')))
    ).map((m) => m.orgId);

    const allProgrammes = await db
      .select()
      .from(programmes)
      .where(eq(programmes.isActive, true))
      .orderBy(asc(programmes.durationDays));

    const visible = allProgrammes.filter(
      (p) => p.organisationId === null || userOrgIds.includes(p.organisationId)
    );

    const userEnrolments = await db
      .select()
      .from(enrolments)
      .where(eq(enrolments.profileId, profile.id));
    const enrolByProg = new Map(userEnrolments.map((e) => [e.programmeId, e]));

    res.json({
      programmes: visible.map((p) => ({
        ...p,
        enrolment: enrolByProg.get(p.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('GET /learn/programmes error:', error);
    res.status(500).json({ error: 'Unable to load programmes.', code: 'INTERNAL_ERROR' });
  }
});

learnerRouter.post('/learn/programmes/:id/enrol', async (req: AuthRequest, res: Response) => {
  const progId = Number(req.params.id);
  const customDays = req.body?.customDurationDays ? Number(req.body.customDurationDays) : undefined;
  if (!Number.isInteger(progId) || progId <= 0) {
    return res.status(400).json({ error: 'Invalid programme ID.', code: 'BAD_ID' });
  }
  try {
    const [prog] = await db.select().from(programmes).where(eq(programmes.id, progId));
    if (!prog) return res.status(404).json({ error: 'Programme not found.', code: 'NOT_FOUND' });

    const days =
      customDays && Number.isInteger(customDays) && customDays >= 7 && customDays <= 365
        ? customDays
        : prog.durationDays;

    const targetEndAt = new Date(Date.now() + days * 86_400_000);
    const [row] = await db
      .insert(enrolments)
      .values({
        profileId: req.profile!.id,
        organisationId: prog.organisationId,
        programmeId: prog.id,
        targetEndAt,
      })
      .onConflictDoUpdate({
        target: [enrolments.profileId, enrolments.programmeId],
        set: { targetEndAt, status: 'active' },
      })
      .returning();

    return res.json({ enrolment: row });
  } catch (error) {
    console.error('Enrol error:', error);
    return res.status(500).json({ error: 'Unable to enrol in programme.', code: 'INTERNAL_ERROR' });
  }
});

// Lessons library with progress & spaced-repetition indicators
learnerRouter.get('/learn/lessons', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const userOrgIds = (
      await db
        .select({ orgId: memberships.organisationId })
        .from(memberships)
        .where(and(eq(memberships.profileId, profile.id), eq(memberships.status, 'active')))
    ).map((m) => m.orgId);

    const allLessons = await db.select().from(lessons).orderBy(asc(lessons.sortOrder), asc(lessons.id));
    const visible = allLessons.filter(
      (l) => l.organisationId === null || userOrgIds.includes(l.organisationId)
    );

    const progressRows = await db
      .select()
      .from(lessonProgress)
      .where(eq(lessonProgress.profileId, profile.id));
    const progMap = new Map(progressRows.map((p) => [p.lessonId, p]));

    res.json({
      lessons: visible.map((l) => {
        const p = progMap.get(l.id);
        return {
          id: l.id,
          slug: l.slug,
          title: l.title,
          topicKey: l.topicKey,
          topicLabel: TOPIC_LABELS[l.topicKey] ?? l.topicKey,
          difficulty: l.difficulty,
          summary: l.summary,
          estimatedMinutes: l.estimatedMinutes,
          isRequired: l.isRequired,
          questionCount: l.checkpointQuiz.length,
          status: p?.status ?? 'not_started',
          checkpointScore: p?.checkpointScore ?? null,
          repetitionStep: p?.repetitionStep ?? 0,
          nextReviewAt: p?.nextReviewAt ?? null,
          reviewDue: Boolean(p?.nextReviewAt && p.nextReviewAt.getTime() <= Date.now()),
        };
      }),
    });
  } catch (error) {
    console.error('GET /learn/lessons error:', error);
    res.status(500).json({ error: 'Unable to load lessons.', code: 'INTERNAL_ERROR' });
  }
});

// Single micro-lesson reader (strips checkpoint answer keys!)
learnerRouter.get('/learn/lessons/:id', async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid lesson ID.', code: 'BAD_ID' });
  }
  try {
    const [lesson] = await db.select().from(lessons).where(eq(lessons.id, id));
    if (!lesson) return res.status(404).json({ error: 'Lesson not found.', code: 'NOT_FOUND' });

    const [progress] = await db
      .select()
      .from(lessonProgress)
      .where(and(eq(lessonProgress.profileId, req.profile!.id), eq(lessonProgress.lessonId, lesson.id)));

    return res.json({
      lesson: {
        id: lesson.id,
        slug: lesson.slug,
        title: lesson.title,
        topicKey: lesson.topicKey,
        topicLabel: TOPIC_LABELS[lesson.topicKey] ?? lesson.topicKey,
        difficulty: lesson.difficulty,
        summary: lesson.summary,
        estimatedMinutes: lesson.estimatedMinutes,
        contentBlocks: lesson.contentBlocks,
        checkpointQuiz: lesson.checkpointQuiz.map((q) => ({
          id: q.id,
          topicKey: q.topicKey,
          prompt: q.prompt,
          options: q.options,
        })),
      },
      progress: progress ?? null,
    });
  } catch (error) {
    console.error('GET /learn/lessons/:id error:', error);
    return res.status(500).json({ error: 'Unable to load lesson.', code: 'INTERNAL_ERROR' });
  }
});

const completeLessonSchema = z.object({
  answers: z.record(z.string(), z.number().int().min(0).max(5)),
});

learnerRouter.post('/learn/lessons/:id/complete', async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  const parsed = completeLessonSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    return res.status(400).json({ error: 'Please answer all checkpoint questions.', code: 'VALIDATION_ERROR' });
  }

  try {
    const profile = req.profile!;
    const [lesson] = await db.select().from(lessons).where(eq(lessons.id, id));
    if (!lesson) return res.status(404).json({ error: 'Lesson not found.', code: 'NOT_FOUND' });

    // Ensure learner has at least one active enrolment
    let [enrolment] = await db
      .select()
      .from(enrolments)
      .where(eq(enrolments.profileId, profile.id))
      .orderBy(desc(enrolments.startedAt))
      .limit(1);

    if (!enrolment) {
      await ensureCanonicalCatalogSeeded();
      const [defaultProg] = await db
        .select()
        .from(programmes)
        .where(eq(programmes.slug, 'foundation-30-day'))
        .limit(1);
      if (defaultProg) {
        [enrolment] = await db
          .insert(enrolments)
          .values({
            profileId: profile.id,
            programmeId: defaultProg.id,
            targetEndAt: new Date(Date.now() + 30 * 86_400_000),
          })
          .returning();
      }
    }

    const graded = gradeAssessment(lesson.checkpointQuiz, parsed.data.answers, 70);
    const [existing] = await db
      .select()
      .from(lessonProgress)
      .where(and(eq(lessonProgress.profileId, profile.id), eq(lessonProgress.lessonId, lesson.id)));

    const { nextStep, nextReviewAt } = calculateNextReview({
      currentStep: existing?.repetitionStep ?? 0,
      outcome: graded.passed ? 'lesson_passed' : 'lesson_retry',
    });

    const bestScore =
      existing?.checkpointScore !== null && existing?.checkpointScore !== undefined
        ? Math.max(existing.checkpointScore, graded.scorePct)
        : graded.scorePct;

    await db
      .insert(lessonProgress)
      .values({
        enrolmentId: enrolment!.id,
        profileId: profile.id,
        lessonId: lesson.id,
        status: 'completed',
        checkpointScore: bestScore,
        repetitionStep: nextStep,
        nextReviewAt,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [lessonProgress.profileId, lessonProgress.lessonId],
        set: {
          status: 'completed',
          checkpointScore: bestScore,
          repetitionStep: nextStep,
          nextReviewAt,
          completedAt: existing?.completedAt ?? new Date(),
          updatedAt: new Date(),
        },
      });

    // Mark matching recommendation completed
    await db
      .update(learningRecommendations)
      .set({ status: 'completed' })
      .where(
        and(
          eq(learningRecommendations.profileId, profile.id),
          eq(learningRecommendations.lessonId, lesson.id),
          eq(learningRecommendations.status, 'active')
        )
      );

    // Update streak
    const todayDate = new Date().toISOString().slice(0, 10);
    const updatedStreak = calculateUpdatedStreak({
      currentStreak: enrolment!.currentStreakDays,
      lastActivityDate: enrolment!.lastActivityDate,
      todayDate,
    });
    await db
      .update(enrolments)
      .set({ currentStreakDays: updatedStreak, lastActivityDate: todayDate })
      .where(eq(enrolments.id, enrolment!.id));

    const eligibility = await computeEnrolmentEligibility(profile.id, enrolment!.id);

    return res.json({
      scorePct: graded.scorePct,
      bestScore,
      passed: graded.passed,
      review: graded.review,
      nextReviewAt,
      repetitionStep: nextStep,
      streakDays: updatedStreak,
      certificateIssued: eligibility?.certificate ?? null,
    });
  } catch (error) {
    console.error('Complete lesson error:', error);
    return res.status(500).json({ error: 'Unable to save lesson progress.', code: 'INTERNAL_ERROR' });
  }
});

// Safe In-App Simulation Inbox
learnerRouter.get('/learn/inbox', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const rows = await db
      .select({
        id: campaignRecipients.id,
        simToken: campaignRecipients.simToken,
        campaignId: campaignRecipients.campaignId,
        deliveryChannel: campaignRecipients.deliveryChannel,
        deliveryStatus: campaignRecipients.deliveryStatus,
        inboxReadAt: campaignRecipients.inboxReadAt,
        outcome: campaignRecipients.outcome,
        dispatchedAt: campaignRecipients.dispatchedAt,
        createdAt: campaignRecipients.createdAt,
        templateId: simulationTemplates.id,
        templateSlug: simulationTemplates.slug,
        title: simulationTemplates.title,
        category: simulationTemplates.category,
        topicKey: simulationTemplates.topicKey,
        difficulty: simulationTemplates.difficulty,
        senderDisplayName: simulationTemplates.senderDisplayName,
        senderAddressPreview: simulationTemplates.senderAddressPreview,
        subjectLine: simulationTemplates.subjectLine,
        previewSnippet: simulationTemplates.previewSnippet,
        bodyBlocks: simulationTemplates.bodyBlocks,
      })
      .from(campaignRecipients)
      .innerJoin(simulationTemplates, eq(campaignRecipients.templateId, simulationTemplates.id))
      .where(
        and(
          eq(campaignRecipients.profileId, profile.id),
          or(
            eq(campaignRecipients.deliveryStatus, 'delivered'),
            eq(campaignRecipients.deliveryStatus, 'sent')
          )
        )
      )
      .orderBy(desc(campaignRecipients.createdAt));

    const availableTemplates = await db
      .select({
        id: simulationTemplates.id,
        title: simulationTemplates.title,
        category: simulationTemplates.category,
        difficulty: simulationTemplates.difficulty,
      })
      .from(simulationTemplates)
      .where(and(isNull(simulationTemplates.organisationId), eq(simulationTemplates.isApproved, true)))
      .orderBy(asc(simulationTemplates.id));

    res.json({
      messages: rows.map((r) => ({
        ...r,
        categoryLabel: SIMULATION_CATEGORIES[r.category] ?? r.category,
        topicLabel: TOPIC_LABELS[r.topicKey] ?? r.topicKey,
      })),
      availableTemplates: availableTemplates.map((t) => ({
        ...t,
        categoryLabel: SIMULATION_CATEGORIES[t.category] ?? t.category,
      })),
    });
  } catch (error) {
    console.error('GET /learn/inbox error:', error);
    res.status(500).json({ error: 'Unable to load simulation inbox.', code: 'INTERNAL_ERROR' });
  }
});

// Send self a safe authorised practice simulation right into In-App Inbox
learnerRouter.post('/learn/inbox/practice', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const requestedTemplateId = req.body?.templateId ? Number(req.body.templateId) : undefined;

    let template: typeof simulationTemplates.$inferSelect | undefined;
    if (requestedTemplateId && Number.isInteger(requestedTemplateId)) {
      [template] = await db
        .select()
        .from(simulationTemplates)
        .where(
          and(
            eq(simulationTemplates.id, requestedTemplateId),
            eq(simulationTemplates.isApproved, true)
          )
        );
    }

    if (!template) {
      const globals = await db
        .select()
        .from(simulationTemplates)
        .where(and(isNull(simulationTemplates.organisationId), eq(simulationTemplates.isApproved, true)));
      const existingIds = new Set(
        (
          await db
            .select({ tid: campaignRecipients.templateId })
            .from(campaignRecipients)
            .where(eq(campaignRecipients.profileId, profile.id))
        ).map((x) => x.tid)
      );
      template = globals.find((g) => !existingIds.has(g.id)) ?? globals[Math.floor(Math.random() * globals.length)];
    }

    if (!template) {
      return res.status(404).json({ error: 'No approved practice templates available.', code: 'NOT_FOUND' });
    }

    const [created] = await db
      .insert(campaignRecipients)
      .values({
        campaignId: null,
        organisationId: null,
        templateId: template.id,
        profileId: profile.id,
        simToken: generateOpaqueToken(),
        deliveryChannel: 'in_app_simulator',
        deliveryStatus: 'delivered',
        dispatchedAt: new Date(),
      })
      .returning();

    await db.insert(simulationEvents).values({
      campaignId: null,
      recipientId: created.id,
      organisationId: null,
      profileId: profile.id,
      eventType: 'dispatched',
    });

    return res.json({ recipientId: created.id, simToken: created.simToken });
  } catch (error) {
    console.error('Self-practice dispatch error:', error);
    return res.status(500).json({ error: 'Unable to send practice exercise.', code: 'INTERNAL_ERROR' });
  }
});

learnerRouter.post('/learn/inbox/:recipientId/open', async (req: AuthRequest, res: Response) => {
  const rid = Number(req.params.recipientId);
  if (!Number.isInteger(rid)) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    const [row] = await db
      .select()
      .from(campaignRecipients)
      .where(and(eq(campaignRecipients.id, rid), eq(campaignRecipients.profileId, req.profile!.id)));
    if (!row) return res.status(404).json({ error: 'Message not found.' });

    if (!row.inboxReadAt) {
      await db
        .update(campaignRecipients)
        .set({ inboxReadAt: new Date() })
        .where(eq(campaignRecipients.id, row.id));
      await db.insert(simulationEvents).values({
        campaignId: row.campaignId,
        recipientId: row.id,
        organisationId: row.organisationId,
        profileId: row.profileId,
        eventType: 'inbox_opened',
      });
    }
    return res.json({ ok: true });
  } catch (error) {
    console.error('Inbox open error:', error);
    return res.status(500).json({ error: 'Unable to mark message opened.' });
  }
});

// Report simulated email as suspicious → positive recognition + counts as an interactive reflection!
learnerRouter.post('/learn/inbox/:recipientId/report', async (req: AuthRequest, res: Response) => {
  const rid = Number(req.params.recipientId);
  if (!Number.isInteger(rid)) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    const profile = req.profile!;
    const [row] = await db
      .select()
      .from(campaignRecipients)
      .where(and(eq(campaignRecipients.id, rid), eq(campaignRecipients.profileId, profile.id)));
    if (!row) return res.status(404).json({ error: 'Message not found.' });

    const [template] = await db
      .select()
      .from(simulationTemplates)
      .where(eq(simulationTemplates.id, row.templateId));

    if (row.outcome !== 'reported') {
      await db
        .update(campaignRecipients)
        .set({ outcome: 'reported', inboxReadAt: row.inboxReadAt ?? new Date() })
        .where(eq(campaignRecipients.id, row.id));

      await db.insert(simulationEvents).values({
        campaignId: row.campaignId,
        recipientId: row.id,
        organisationId: row.organisationId,
        profileId: profile.id,
        eventType: 'reported_suspicious',
      });

      if (template) {
        await db.insert(learningFeedback).values({
          profileId: profile.id,
          organisationId: row.organisationId,
          recipientId: row.id,
          topicKey: template.topicKey,
          reflectionCorrect: true,
          commentText: 'Reported authorised simulation as suspicious via inbox simulator.',
        });

        // Advance spaced repetition step on reported topic
        const topicLessons = await db
          .select({ id: lessons.id })
          .from(lessons)
          .where(eq(lessons.topicKey, template.topicKey));
        for (const tl of topicLessons) {
          const [prog] = await db
            .select()
            .from(lessonProgress)
            .where(and(eq(lessonProgress.profileId, profile.id), eq(lessonProgress.lessonId, tl.id)));
          if (prog) {
            const { nextStep, nextReviewAt } = calculateNextReview({
              currentStep: prog.repetitionStep,
              outcome: 'sim_reported',
            });
            await db
              .update(lessonProgress)
              .set({ repetitionStep: nextStep, nextReviewAt, updatedAt: new Date() })
              .where(eq(lessonProgress.id, prog.id));
          }
        }
      }
    }

    return res.json({
      reported: true,
      redFlags: template?.redFlags ?? [],
      message: 'Well spotted. Reporting suspicious messages early helps protect everyone.',
    });
  } catch (error) {
    console.error('Inbox report error:', error);
    return res.status(500).json({ error: 'Unable to report message.' });
  }
});

// Assessments listing (strips correct answer keys!)
learnerRouter.get('/learn/assessments', async (req: AuthRequest, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const profile = req.profile!;
    const rows = await db
      .select()
      .from(assessments)
      .where(isNull(assessments.organisationId))
      .orderBy(asc(assessments.id));

    const attempts = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.profileId, profile.id))
      .orderBy(desc(assessmentAttempts.submittedAt));

    res.json({
      assessments: rows.map((a) => ({
        id: a.id,
        programmeId: a.programmeId,
        slug: a.slug,
        title: a.title,
        description: a.description,
        type: a.type,
        passScorePct: a.passScorePct,
        estimatedMinutes: a.estimatedMinutes,
        questions: a.questionsJson.map((q) => ({
          id: q.id,
          topicKey: q.topicKey,
          topicLabel: TOPIC_LABELS[q.topicKey] ?? q.topicKey,
          prompt: q.prompt,
          options: q.options,
        })),
        attempts: attempts.filter((att) => att.assessmentId === a.id),
      })),
    });
  } catch (error) {
    console.error('GET /learn/assessments error:', error);
    res.status(500).json({ error: 'Unable to load assessments.', code: 'INTERNAL_ERROR' });
  }
});

const submitAssessmentSchema = z.object({
  answers: z.record(z.string(), z.number().int().min(0).max(5)),
});

learnerRouter.post('/learn/assessments/:id/submit', async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  const parsed = submitAssessmentSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    return res.status(400).json({ error: 'Invalid assessment submission.', code: 'VALIDATION_ERROR' });
  }

  try {
    const profile = req.profile!;
    const [assessment] = await db.select().from(assessments).where(eq(assessments.id, id));
    if (!assessment) return res.status(404).json({ error: 'Assessment not found.', code: 'NOT_FOUND' });

    const graded = gradeAssessment(
      assessment.questionsJson,
      parsed.data.answers,
      assessment.passScorePct
    );

    const [enrolment] = await db
      .select()
      .from(enrolments)
      .where(
        and(
          eq(enrolments.profileId, profile.id),
          ...(assessment.programmeId ? [eq(enrolments.programmeId, assessment.programmeId)] : [])
        )
      )
      .limit(1);

    const [attempt] = await db
      .insert(assessmentAttempts)
      .values({
        assessmentId: assessment.id,
        enrolmentId: enrolment?.id ?? null,
        profileId: profile.id,
        organisationId: enrolment?.organisationId ?? null,
        answersJson: parsed.data.answers,
        scorePct: graded.scorePct,
        passed: graded.passed,
        topicBreakdownJson: graded.topicBreakdown,
      })
      .returning();

    // Check certificate eligibility for all user enrolments
    const allEnrols = await db
      .select({ id: enrolments.id })
      .from(enrolments)
      .where(eq(enrolments.profileId, profile.id));
    let newlyCheckedEligibility = null;
    for (const e of allEnrols) {
      const summary = await computeEnrolmentEligibility(profile.id, e.id);
      if (e.id === enrolment?.id || !newlyCheckedEligibility) {
        newlyCheckedEligibility = summary;
      }
    }

    return res.json({
      attempt,
      scorePct: graded.scorePct,
      correctCount: graded.correctCount,
      totalCount: graded.totalCount,
      passed: graded.passed,
      topicBreakdown: graded.topicBreakdown,
      review: graded.review,
      eligibility: newlyCheckedEligibility,
    });
  } catch (error) {
    console.error('Submit assessment error:', error);
    return res.status(500).json({ error: 'Unable to grade assessment.', code: 'INTERNAL_ERROR' });
  }
});

// Feedback history
learnerRouter.get('/learn/feedback', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(learningFeedback)
      .where(eq(learningFeedback.profileId, req.profile!.id))
      .orderBy(desc(learningFeedback.createdAt));

    res.json({
      feedback: rows.map((r) => ({
        ...r,
        topicLabel: TOPIC_LABELS[r.topicKey] ?? r.topicKey,
      })),
    });
  } catch (error) {
    console.error('GET /learn/feedback error:', error);
    res.status(500).json({ error: 'Unable to load feedback history.' });
  }
});

// Certificates + live eligibility progress checklists
learnerRouter.get('/learn/certificates', async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const userEnrolments = await db
      .select({ id: enrolments.id })
      .from(enrolments)
      .where(eq(enrolments.profileId, profile.id))
      .orderBy(desc(enrolments.startedAt));

    const eligibilities = [];
    for (const e of userEnrolments) {
      const summary = await computeEnrolmentEligibility(profile.id, e.id);
      if (summary) eligibilities.push(summary);
    }

    const earned = await db
      .select()
      .from(certificates)
      .where(eq(certificates.profileId, profile.id))
      .orderBy(desc(certificates.issuedAt));

    res.json({
      certificates: earned,
      eligibilities,
      disclaimer:
        'Certificates require completing mandatory lessons, meeting checkpoint averages, passing the final competency exam, and completing interactive simulation exercises. Avoiding clicks alone never grants certification.',
    });
  } catch (error) {
    console.error('GET /learn/certificates error:', error);
    res.status(500).json({ error: 'Unable to load certificates.' });
  }
});
