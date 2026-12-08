import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { and, asc, count, eq, gte, inArray, isNull, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  assessmentAttempts,
  campaignJobs,
  campaignRecipients,
  campaigns,
  ceoAccessGrants,
  certificates,
  emailDeliveryEvents,
  enrolments,
  learningFeedback,
  lessonProgress,
  lessons,
  organisations,
  profiles,
  programmes,
  simulationEvents,
  simulationTemplates,
  staffContacts,
  suppressionRecords,
} from '../db/schema.ts';
import { ensureCanonicalCatalogSeeded } from '../db/seed.ts';
import { calculateNextReview, verifySvixSignature } from '../domain/rules.ts';
import {
  buildLast7DaysSeries,
  safePercent,
  type LivePlatformStats,
} from '../domain/stats.ts';
import { PHISHING_TOPICS, SIMULATION_CATEGORIES, TOPIC_LABELS } from '../domain/topics.ts';
import { isOpenAiConfigured } from '../services/openai.ts';
import { isResendConfigured } from '../services/resend.ts';
import { verifyStripeWebhookSignature } from '../services/stripe.ts';
import { recordAuditLog } from '../services/audit.ts';
import { createIsolatedCeoWorkspace } from './ceo.ts';

export const publicRouter = Router();

const FRIENDLY_CATEGORY_LABELS: Record<string, string> = {
  doc_share: 'Shared files',
  payment: 'Payments',
  delivery: 'Deliveries',
  account_verify: 'Account checks',
  security_alert: 'Security alerts',
  meeting: 'Meetings',
  internal_comms: 'Workplace notes',
};

async function loadLivePlatformStats(): Promise<LivePlatformStats> {
  await ensureCanonicalCatalogSeeded();

  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);

  const [
    [userCountRow],
    [orgCountRow],
    [enrolCountRow],
    [lessonsDoneRow],
    [sentRow],
    [reportedRow],
    [openedRow],
    [reflectionsRow],
    [quizzesRow],
    [certsRow],
    [canonLessonsRow],
    [canonProgrammesRow],
    canonTemplates,
    recentUsers,
    recentLessons,
    recentEvents,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(profiles)
      .where(ne(profiles.status, 'anonymised')),
    db
      .select({ value: count() })
      .from(organisations)
      .where(eq(organisations.status, 'active')),
    db
      .select({ value: count() })
      .from(enrolments)
      .where(inArray(enrolments.status, ['active', 'completed'])),
    db
      .select({ value: count() })
      .from(lessonProgress)
      .where(eq(lessonProgress.status, 'completed')),
    db.select({ value: count() }).from(campaignRecipients),
    db
      .select({ value: count() })
      .from(campaignRecipients)
      .where(eq(campaignRecipients.outcome, 'reported')),
    db
      .select({ value: count() })
      .from(campaignRecipients)
      .where(inArray(campaignRecipients.outcome, ['clicked_only', 'clicked_and_learned'])),
    db.select({ value: count() }).from(learningFeedback),
    db.select({ value: count() }).from(assessmentAttempts),
    db
      .select({ value: count() })
      .from(certificates)
      .where(isNull(certificates.revokedAt)),
    db
      .select({ value: count() })
      .from(lessons)
      .where(isNull(lessons.organisationId)),
    db
      .select({ value: count() })
      .from(programmes)
      .where(and(isNull(programmes.organisationId), eq(programmes.isActive, true))),
    db
      .select({ category: simulationTemplates.category })
      .from(simulationTemplates)
      .where(and(isNull(simulationTemplates.organisationId), eq(simulationTemplates.isApproved, true))),
    db
      .select({ createdAt: profiles.createdAt })
      .from(profiles)
      .where(and(ne(profiles.status, 'anonymised'), gte(profiles.createdAt, sevenDaysAgo))),
    db
      .select({ updatedAt: lessonProgress.updatedAt })
      .from(lessonProgress)
      .where(and(eq(lessonProgress.status, 'completed'), gte(lessonProgress.updatedAt, sevenDaysAgo))),
    db
      .select({ occurredAt: simulationEvents.occurredAt })
      .from(simulationEvents)
      .where(gte(simulationEvents.occurredAt, sevenDaysAgo)),
  ]);

  const users = Number(userCountRow?.value ?? 0);
  const activeEnrolments = Number(enrolCountRow?.value ?? 0);
  const lessonsCompleted = Number(lessonsDoneRow?.value ?? 0);
  const practiceSent = Number(sentRow?.value ?? 0);
  const practiceReported = Number(reportedRow?.value ?? 0);
  const practiceOpened = Number(openedRow?.value ?? 0);
  const reflectionsCompleted = Number(reflectionsRow?.value ?? 0);
  const lessonsTotal = Number(canonLessonsRow?.value ?? 0);

  const categoryCounts = new Map<string, number>();
  for (const row of canonTemplates) {
    categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);
  }
  const categoryBreakdown = Object.keys(SIMULATION_CATEGORIES).map((key) => ({
    key,
    label: FRIENDLY_CATEGORY_LABELS[key] ?? SIMULATION_CATEGORIES[key],
    templates: categoryCounts.get(key) ?? 0,
  }));

  const last7Days = buildLast7DaysSeries({
    userDates: recentUsers.map((r) => r.createdAt),
    lessonDates: recentLessons.map((r) => r.updatedAt),
    practiceDates: recentEvents.map((r) => r.occurredAt),
  });

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      users,
      organisations: Number(orgCountRow?.value ?? 0),
      activeEnrolments,
      lessonsCompleted,
      practiceSent,
      practiceReported,
      practiceOpened,
      reflectionsCompleted,
      quizzesTaken: Number(quizzesRow?.value ?? 0),
      certificatesIssued: Number(certsRow?.value ?? 0),
    },
    catalog: {
      topics: PHISHING_TOPICS.length,
      lessons: lessonsTotal,
      templates: canonTemplates.length,
      programmes: Number(canonProgrammesRow?.value ?? 0),
    },
    rates: {
      participationPct: safePercent(activeEnrolments, users),
      reportRatePct: safePercent(practiceReported, practiceSent),
      interactionRatePct: safePercent(practiceOpened, practiceSent),
      learningCompletionPct:
        practiceOpened > 0
          ? safePercent(reflectionsCompleted, practiceOpened)
          : safePercent(lessonsCompleted, Math.max(users * Math.max(lessonsTotal, 1), 0)),
    },
    categoryBreakdown,
    last7Days,
  };
}

publicRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'phishshield',
    timestamp: new Date().toISOString(),
  });
});

// Live real-database aggregate counts (zero PII, zero fake statistics)
publicRouter.get('/v1/public/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await loadLivePlatformStats();
    res.setHeader('Cache-Control', 'no-store');
    res.json(stats);
  } catch (error) {
    console.error('Public stats load error:', error);
    res.status(500).json({ error: 'Unable to load live platform numbers.', code: 'STATS_ERROR' });
  }
});

// Public catalog of training plans, common scam topics, safe sample messages, and live stats
publicRouter.get('/v1/public/catalog', async (_req: Request, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const [progRows, templateRows, lessonRows, stats] = await Promise.all([
      db
        .select({
          id: programmes.id,
          slug: programmes.slug,
          title: programmes.title,
          description: programmes.description,
          durationDays: programmes.durationDays,
          minAssessmentScore: programmes.minAssessmentScore,
          requiredLessonsCount: programmes.requiredLessonsCount,
          requiredSimReflections: programmes.requiredSimReflections,
        })
        .from(programmes)
        .where(and(isNull(programmes.organisationId), eq(programmes.isActive, true)))
        .orderBy(asc(programmes.durationDays)),
      db
        .select({
          id: simulationTemplates.id,
          slug: simulationTemplates.slug,
          title: simulationTemplates.title,
          category: simulationTemplates.category,
          topicKey: simulationTemplates.topicKey,
          difficulty: simulationTemplates.difficulty,
          senderDisplayName: simulationTemplates.senderDisplayName,
          senderAddressPreview: simulationTemplates.senderAddressPreview,
          subjectLine: simulationTemplates.subjectLine,
          previewSnippet: simulationTemplates.previewSnippet,
        })
        .from(simulationTemplates)
        .where(and(isNull(simulationTemplates.organisationId), eq(simulationTemplates.isApproved, true)))
        .orderBy(asc(simulationTemplates.id)),
      db
        .select({
          id: lessons.id,
          slug: lessons.slug,
          title: lessons.title,
          topicKey: lessons.topicKey,
          difficulty: lessons.difficulty,
          summary: lessons.summary,
          estimatedMinutes: lessons.estimatedMinutes,
        })
        .from(lessons)
        .where(isNull(lessons.organisationId))
        .orderBy(asc(lessons.sortOrder)),
      loadLivePlatformStats(),
    ]);

    res.json({
      topics: PHISHING_TOPICS,
      categories: SIMULATION_CATEGORIES,
      programmes: progRows,
      templates: templateRows,
      lessons: lessonRows,
      stats,
      capabilities: {
        openaiEnabled: isOpenAiConfigured(),
        resendEnabled: isResendConfigured(),
      },
    });
  } catch (error) {
    console.error('Public catalog load error:', error);
    res.status(500).json({ error: 'Unable to load training library.', code: 'CATALOG_ERROR' });
  }
});

// Interactive public sample simulation preview (read-only educational walkthrough)
publicRouter.get('/v1/public/sim-preview/:slug', async (req: Request, res: Response) => {
  try {
    await ensureCanonicalCatalogSeeded();
    const slug = String(req.params.slug || 'shared-q3-budget-folder');
    const [template] = await db
      .select()
      .from(simulationTemplates)
      .where(
        and(
          eq(simulationTemplates.slug, slug),
          isNull(simulationTemplates.organisationId),
          eq(simulationTemplates.isApproved, true)
        )
      );

    if (!template) {
      return res.status(404).json({ error: 'Sample simulation template not found.', code: 'NOT_FOUND' });
    }

    return res.json({
      isPreview: true,
      headline: 'Safe practice demo: Spot the warning signs',
      intro:
        'This sample shows the friendly learning screen someone sees if they click a practice link. No personal information or real passwords are ever collected.',
      template: {
        id: template.id,
        slug: template.slug,
        title: template.title,
        category: template.category,
        categoryLabel: SIMULATION_CATEGORIES[template.category] ?? template.category,
        topicKey: template.topicKey,
        topicLabel: TOPIC_LABELS[template.topicKey] ?? template.topicKey,
        difficulty: template.difficulty,
        senderDisplayName: template.senderDisplayName,
        senderAddressPreview: template.senderAddressPreview,
        subjectLine: template.subjectLine,
        bodyBlocks: template.bodyBlocks,
        redFlags: template.redFlags,
        whyScrutinyMatters: template.whyScrutinyMatters,
        verificationSteps: template.verificationSteps,
        saferAlternatives: template.saferAlternatives,
        reflectionQuestion: template.reflectionQuestion,
      },
    });
  } catch (error) {
    console.error('Preview template error:', error);
    return res.status(500).json({ error: 'Unable to load sample simulation.', code: 'INTERNAL_ERROR' });
  }
});

// Public certificate verification lookup (minimal verified fields + disclaimer)
publicRouter.get('/v1/certificates/verify/:code', async (req: Request, res: Response) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!/^PS-\d{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    return res.status(400).json({
      error: 'Enter a valid certificate identifier formatted like PS-2026-XXXX-XXXX.',
      code: 'INVALID_FORMAT',
    });
  }

  try {
    const [cert] = await db
      .select({
        verificationCode: certificates.verificationCode,
        holderDisplayName: certificates.holderDisplayName,
        programmeTitle: certificates.programmeTitle,
        competencyLevel: certificates.competencyLevel,
        finalScorePct: certificates.finalScorePct,
        criteriaSnapshot: certificates.criteriaSnapshot,
        issuedAt: certificates.issuedAt,
        renewalDueAt: certificates.renewalDueAt,
        revokedAt: certificates.revokedAt,
      })
      .from(certificates)
      .where(eq(certificates.verificationCode, code));

    if (!cert) {
      return res.status(404).json({
        verified: false,
        error: 'No certificate matched that verification identifier.',
        code: 'NOT_FOUND',
      });
    }

    const now = Date.now();
    const isRevoked = Boolean(cert.revokedAt);
    const isExpired = cert.renewalDueAt.getTime() < now;
    const status = isRevoked ? 'revoked' : isExpired ? 'renewal_due' : 'active';

    return res.json({
      verified: !isRevoked,
      status,
      certificate: cert,
      disclaimer:
        'This certificate confirms completion of assessed phishing-awareness training criteria on the issue date. It does not claim or guarantee immunity to future social engineering attacks.',
    });
  } catch (error) {
    console.error('Certificate verification failed:', error);
    return res.status(500).json({ error: 'Certificate verification failed.', code: 'INTERNAL_ERROR' });
  }
});

// Controlled immediate educational simulation landing page (opaque token, zero PII returned)
publicRouter.get('/v1/sim/:token', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 8 || token.length > 64) {
    return res.status(404).json({ error: 'Simulation exercise link is invalid or expired.', code: 'NOT_FOUND' });
  }

  try {
    const [recipient] = await db
      .select()
      .from(campaignRecipients)
      .where(eq(campaignRecipients.simToken, token));

    if (!recipient) {
      return res.status(404).json({ error: 'Simulation exercise link was not found.', code: 'NOT_FOUND' });
    }

    const [template] = await db
      .select()
      .from(simulationTemplates)
      .where(eq(simulationTemplates.id, recipient.templateId));
    if (!template) {
      return res.status(404).json({ error: 'Associated training template not found.', code: 'NOT_FOUND' });
    }

    let headline = 'This was an authorised PhishShield awareness exercise.';
    let intro =
      'No credentials were collected and no real threat occurred. Review the clues below to build lasting verification habits.';

    if (recipient.campaignId) {
      const [campaign] = await db
        .select({
          landingHeadline: campaigns.landingHeadline,
          landingIntro: campaigns.landingIntro,
        })
        .from(campaigns)
        .where(eq(campaigns.id, recipient.campaignId));
      if (campaign) {
        headline = campaign.landingHeadline;
        intro = campaign.landingIntro;
      }
    }

    const [relatedLesson] = await db
      .select({ id: lessons.id, slug: lessons.slug, title: lessons.title, estimatedMinutes: lessons.estimatedMinutes })
      .from(lessons)
      .where(eq(lessons.topicKey, template.topicKey))
      .limit(1);

    const [existingFeedback] = await db
      .select({ id: learningFeedback.id, reflectionCorrect: learningFeedback.reflectionCorrect })
      .from(learningFeedback)
      .where(eq(learningFeedback.recipientId, recipient.id))
      .limit(1);

    return res.json({
      isPreview: false,
      headline,
      intro,
      outcome: recipient.outcome,
      alreadyReflected: Boolean(existingFeedback),
      relatedLesson: relatedLesson ?? null,
      template: {
        id: template.id,
        slug: template.slug,
        title: template.title,
        category: template.category,
        categoryLabel: SIMULATION_CATEGORIES[template.category] ?? template.category,
        topicKey: template.topicKey,
        topicLabel: TOPIC_LABELS[template.topicKey] ?? template.topicKey,
        difficulty: template.difficulty,
        senderDisplayName: template.senderDisplayName,
        senderAddressPreview: template.senderAddressPreview,
        subjectLine: template.subjectLine,
        bodyBlocks: template.bodyBlocks,
        redFlags: template.redFlags,
        whyScrutinyMatters: template.whyScrutinyMatters,
        verificationSteps: template.verificationSteps,
        saferAlternatives: template.saferAlternatives,
        reflectionQuestion: {
          prompt: template.reflectionQuestion.prompt,
          options: template.reflectionQuestion.options,
        },
      },
    });
  } catch (error) {
    console.error('Simulation token load failed:', error);
    return res.status(500).json({ error: 'Unable to load educational exercise.', code: 'INTERNAL_ERROR' });
  }
});

// Human viewport confirmation heartbeat (prevents automated email link scanners from inflating click metrics)
publicRouter.post('/v1/sim/:token/confirm-view', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  try {
    const [recipient] = await db
      .select()
      .from(campaignRecipients)
      .where(eq(campaignRecipients.simToken, token));
    if (!recipient) {
      return res.status(404).json({ error: 'Exercise not found.', code: 'NOT_FOUND' });
    }

    const existing = await db
      .select({ id: simulationEvents.id })
      .from(simulationEvents)
      .where(
        and(
          eq(simulationEvents.recipientId, recipient.id),
          eq(simulationEvents.eventType, 'education_viewed')
        )
      )
      .limit(1);

    if (!existing.length) {
      await db.insert(simulationEvents).values([
        {
          campaignId: recipient.campaignId,
          recipientId: recipient.id,
          organisationId: recipient.organisationId,
          profileId: recipient.profileId,
          staffContactId: recipient.staffContactId,
          eventType: 'link_clicked',
          isSuspectedScanner: false,
        },
        {
          campaignId: recipient.campaignId,
          recipientId: recipient.id,
          organisationId: recipient.organisationId,
          profileId: recipient.profileId,
          staffContactId: recipient.staffContactId,
          eventType: 'education_viewed',
          isSuspectedScanner: false,
        },
      ]);

      if (recipient.outcome === 'none') {
        await db
          .update(campaignRecipients)
          .set({ outcome: 'clicked_only', inboxReadAt: recipient.inboxReadAt ?? new Date() })
          .where(eq(campaignRecipients.id, recipient.id));
      }

      // Gently reset spaced repetition due date when recipient has a signed-up profile
      if (recipient.profileId !== null) {
        const [template] = await db
          .select({ topicKey: simulationTemplates.topicKey })
          .from(simulationTemplates)
          .where(eq(simulationTemplates.id, recipient.templateId));
        if (template) {
          const topicLessons = await db
            .select({ id: lessons.id })
            .from(lessons)
            .where(eq(lessons.topicKey, template.topicKey));
          for (const tl of topicLessons) {
            const [prog] = await db
              .select()
              .from(lessonProgress)
              .where(
                and(
                  eq(lessonProgress.profileId, recipient.profileId),
                  eq(lessonProgress.lessonId, tl.id)
                )
              );
            if (prog) {
              const { nextStep, nextReviewAt } = calculateNextReview({
                currentStep: prog.repetitionStep,
                outcome: 'sim_clicked',
              });
              await db
                .update(lessonProgress)
                .set({ repetitionStep: nextStep, nextReviewAt, updatedAt: new Date() })
                .where(eq(lessonProgress.id, prog.id));
            }
          }
        }
      }
    }

    return res.json({ recorded: true });
  } catch (error) {
    console.error('Confirm view error:', error);
    return res.status(500).json({ error: 'Unable to record confirmation.', code: 'INTERNAL_ERROR' });
  }
});

const reflectSchema = z.object({
  selectedOptionIndex: z.number().int().min(0).max(5),
  clarityRating: z.number().int().min(1).max(5).optional(),
  realismRating: z.number().int().min(1).max(5).optional(),
  commentText: z.string().max(1000).optional(),
});

// Submit immediate reflection check & optional constructive feedback
publicRouter.post('/v1/sim/:token/reflect', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  const parsed = reflectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please select a reflection answer.', code: 'VALIDATION_ERROR' });
  }

  try {
    const [recipient] = await db
      .select()
      .from(campaignRecipients)
      .where(eq(campaignRecipients.simToken, token));
    if (!recipient) {
      return res.status(404).json({ error: 'Exercise not found.', code: 'NOT_FOUND' });
    }

    const [template] = await db
      .select()
      .from(simulationTemplates)
      .where(eq(simulationTemplates.id, recipient.templateId));
    if (!template) {
      return res.status(404).json({ error: 'Template not found.', code: 'NOT_FOUND' });
    }

    const isCorrect = parsed.data.selectedOptionIndex === template.reflectionQuestion.correctIndex;
    const cleanComment = parsed.data.commentText?.trim() || null;

    await db.insert(learningFeedback).values({
      profileId: recipient.profileId,
      staffContactId: recipient.staffContactId,
      organisationId: recipient.organisationId,
      recipientId: recipient.id,
      topicKey: template.topicKey,
      clarityRating: parsed.data.clarityRating ?? null,
      realismRating: parsed.data.realismRating ?? null,
      reflectionCorrect: isCorrect,
      commentText: cleanComment,
    });

    await db.insert(simulationEvents).values({
      campaignId: recipient.campaignId,
      recipientId: recipient.id,
      organisationId: recipient.organisationId,
      profileId: recipient.profileId,
      staffContactId: recipient.staffContactId,
      eventType: 'reflection_passed',
    });

    if (recipient.outcome !== 'reported') {
      await db
        .update(campaignRecipients)
        .set({ outcome: 'clicked_and_learned' })
        .where(eq(campaignRecipients.id, recipient.id));
    }

    return res.json({
      correct: isCorrect,
      correctIndex: template.reflectionQuestion.correctIndex,
      explanation: template.reflectionQuestion.explanation,
      message: isCorrect
        ? 'Great reflection. Your adaptive learning queue has been updated.'
        : 'Thanks for completing the reflection—review the explanation below and keep practising.',
    });
  } catch (error) {
    console.error('Reflection submit error:', error);
    return res.status(500).json({ error: 'Unable to save reflection.', code: 'INTERNAL_ERROR' });
  }
});

// Signed Resend webhook endpoint (Svix HMAC-SHA256 verification + auto-suppression on bounce/complaint)
publicRouter.post('/v1/webhooks/resend', async (req: Request, res: Response) => {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return res.status(401).json({ error: 'Webhook signing secret is not configured.', code: 'WEBHOOK_UNCONFIGURED' });
  }

  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
  const verified = verifySvixSignature({
    rawBody,
    svixId: req.header('svix-id'),
    svixTimestamp: req.header('svix-timestamp'),
    svixSignature: req.header('svix-signature'),
    secret,
  });

  if (!verified) {
    return res.status(401).json({ error: 'Invalid webhook signature.', code: 'INVALID_SIGNATURE' });
  }

  const payload = req.body as {
    type?: string;
    data?: { email_id?: string; to?: string[] };
  };
  const svixId = req.header('svix-id') ?? `wh_${Date.now()}`;
  const rawType = payload?.type ?? '';
  const typeMap: Record<string, string> = {
    'email.sent': 'sent',
    'email.delivered': 'delivered',
    'email.delivery_delayed': 'delayed',
    'email.bounced': 'bounced',
    'email.complained': 'complained',
  };
  const normalizedType = typeMap[rawType];
  if (!normalizedType) {
    return res.json({ ignored: true });
  }

  try {
    const emailId = payload?.data?.email_id;
    let job: typeof campaignJobs.$inferSelect | undefined;
    if (emailId) {
      [job] = await db
        .select()
        .from(campaignJobs)
        .where(eq(campaignJobs.providerMessageId, emailId))
        .limit(1);
    }

    await db
      .insert(emailDeliveryEvents)
      .values({
        organisationId: job?.organisationId ?? null,
        campaignId: job?.campaignId ?? null,
        recipientId: job?.recipientId ?? null,
        provider: 'resend',
        providerEventId: svixId,
        eventType: normalizedType,
        detail: rawType,
      })
      .onConflictDoNothing({ target: emailDeliveryEvents.providerEventId });

    if (job) {
      if (normalizedType === 'delivered') {
        await db
          .update(campaignRecipients)
          .set({ deliveryStatus: 'delivered' })
          .where(eq(campaignRecipients.id, job.recipientId));
      } else if (normalizedType === 'bounced' || normalizedType === 'complained') {
        await db
          .update(campaignRecipients)
          .set({ deliveryStatus: normalizedType === 'bounced' ? 'bounced' : 'suppressed' })
          .where(eq(campaignRecipients.id, job.recipientId));

        const [recipient] = await db
          .select({
            profileId: campaignRecipients.profileId,
            recipientEmail: campaignRecipients.recipientEmail,
            staffContactId: campaignRecipients.staffContactId,
          })
          .from(campaignRecipients)
          .where(eq(campaignRecipients.id, job.recipientId));
        if (recipient) {
          let emailToSuppress: string | null = recipient.recipientEmail
            ? recipient.recipientEmail.toLowerCase()
            : null;
          if (!emailToSuppress && recipient.profileId !== null) {
            const [prof] = await db
              .select({ email: profiles.email })
              .from(profiles)
              .where(eq(profiles.id, recipient.profileId));
            emailToSuppress = prof?.email.toLowerCase() ?? null;
          }
          if (emailToSuppress) {
            await db.insert(suppressionRecords).values({
              organisationId: job.organisationId,
              email: emailToSuppress,
              reason: normalizedType === 'bounced' ? 'hard_bounce' : 'spam_complaint',
              note: `Automatic suppression from Resend webhook (${svixId}).`,
            });
            if (recipient.staffContactId) {
              await db
                .update(staffContacts)
                .set({ status: 'opted_out', optedOutAt: new Date(), updatedAt: new Date() })
                .where(eq(staffContacts.id, recipient.staffContactId));
            }
          }
        }
      }
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Resend webhook processing error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.', code: 'INTERNAL_ERROR' });
  }
});

// Public one-click worker opt-out (opaque token, never exposes email addresses)
publicRouter.get('/v1/opt-out/:token', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 10 || token.length > 96) {
    return res.status(404).json({ error: 'This opt-out link is invalid or expired.' });
  }
  try {
    const [row] = await db
      .select({
        id: staffContacts.id,
        status: staffContacts.status,
        optedOutAt: staffContacts.optedOutAt,
        organisationName: organisations.name,
      })
      .from(staffContacts)
      .innerJoin(organisations, eq(staffContacts.organisationId, organisations.id))
      .where(eq(staffContacts.optOutToken, token))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: 'This opt-out link was not found.' });
    }

    return res.json({
      organisationName: row.organisationName,
      alreadyOptedOut: row.status === 'opted_out',
      optedOutAt: row.optedOutAt,
    });
  } catch (error) {
    console.error('Opt-out lookup error:', error);
    return res.status(500).json({ error: 'Unable to check opt-out link right now.' });
  }
});

publicRouter.post('/v1/opt-out/:token', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  if (!token || token.length < 10 || token.length > 96) {
    return res.status(404).json({ error: 'This opt-out link is invalid or expired.' });
  }
  try {
    const [contact] = await db
      .select({
        id: staffContacts.id,
        organisationId: staffContacts.organisationId,
        email: staffContacts.email,
        status: staffContacts.status,
        organisationName: organisations.name,
      })
      .from(staffContacts)
      .innerJoin(organisations, eq(staffContacts.organisationId, organisations.id))
      .where(eq(staffContacts.optOutToken, token))
      .limit(1);

    if (!contact) {
      return res.status(404).json({ error: 'This opt-out link was not found.' });
    }

    const now = new Date();
    if (contact.status !== 'opted_out') {
      await db
        .update(staffContacts)
        .set({ status: 'opted_out', optedOutAt: now, updatedAt: now })
        .where(eq(staffContacts.id, contact.id));

      const existingSupp = await db
        .select({ id: suppressionRecords.id })
        .from(suppressionRecords)
        .where(
          and(
            eq(suppressionRecords.organisationId, contact.organisationId),
            eq(suppressionRecords.email, contact.email.toLowerCase())
          )
        )
        .limit(1);

      if (!existingSupp.length) {
        await db.insert(suppressionRecords).values({
          organisationId: contact.organisationId,
          email: contact.email.toLowerCase(),
          reason: 'user_opt_out',
          note: 'Worker clicked one-click opt-out link inside practice email.',
        });
      }

      // Cancel any queued jobs for this staff contact
      const recipientRows = await db
        .select({ id: campaignRecipients.id })
        .from(campaignRecipients)
        .where(eq(campaignRecipients.staffContactId, contact.id));
      if (recipientRows.length > 0) {
        const recIds = recipientRows.map((r) => r.id);
        await db
          .update(campaignJobs)
          .set({ status: 'cancelled', lastError: 'Worker opted out.', updatedAt: now })
          .where(
            and(
              inArray(campaignJobs.recipientId, recIds),
              inArray(campaignJobs.status, ['queued', 'retry_scheduled'])
            )
          );
      }

      await recordAuditLog({
        organisationId: contact.organisationId,
        action: 'staff_contact.opted_out',
        targetType: 'staff_contact',
        targetId: String(contact.id),
        summary: `A staff contact opted out of future practice emails via one-click link.`,
      });
    }

    return res.json({
      optedOut: true,
      organisationName: contact.organisationName,
      message: `You have been unsubscribed from future PhishShield practice emails for ${contact.organisationName}.`,
    });
  } catch (error) {
    console.error('Opt-out submit error:', error);
    return res.status(500).json({ error: 'Unable to save opt-out right now.' });
  }
});

// Signed Stripe webhook endpoint for $10/month CEO Staff Emails subscriptions
publicRouter.post('/v1/webhooks/stripe', async (req: Request, res: Response) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return res.status(401).json({ error: 'Stripe webhook secret is not configured.' });
  }
  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? '';
  const signature = req.header('stripe-signature');
  if (!verifyStripeWebhookSignature(rawBody, signature, secret)) {
    return res.status(401).json({ error: 'Invalid Stripe webhook signature.' });
  }

  try {
    const event = req.body as {
      type?: string;
      data?: {
        object?: {
          id?: string;
          payment_status?: string;
          customer?: string;
          subscription?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    const obj = event?.data?.object;
    if (event.type === 'checkout.session.completed' && obj?.id && obj.payment_status === 'paid') {
      const profileId = Number(obj.metadata?.profileId);
      if (Number.isInteger(profileId) && profileId > 0) {
        const [existing] = await db
          .select({ id: ceoAccessGrants.id })
          .from(ceoAccessGrants)
          .where(eq(ceoAccessGrants.stripeCheckoutSessionId, obj.id))
          .limit(1);
        if (!existing) {
          const [prof] = await db
            .select({ id: profiles.id, email: profiles.email, displayName: profiles.displayName })
            .from(profiles)
            .where(eq(profiles.id, profileId))
            .limit(1);
          if (prof) {
            const org = await createIsolatedCeoWorkspace({
              profileId: prof.id,
              email: prof.email,
              companyName: obj.metadata?.companyName || `${prof.displayName}'s Company`,
              primaryDomain: obj.metadata?.primaryDomain || prof.email.split('@')[1],
            });
            await db
              .insert(ceoAccessGrants)
              .values({
                profileId: prof.id,
                organisationId: org.id,
                grantSource: 'stripe_subscription',
                stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
                stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
                stripeCheckoutSessionId: obj.id,
                status: 'active',
              })
              .onConflictDoNothing({ target: ceoAccessGrants.stripeCheckoutSessionId });

            await recordAuditLog({
              organisationId: org.id,
              actorProfileId: prof.id,
              action: 'ceo.subscription_webhook_activated',
              targetType: 'organisation',
              targetId: String(org.id),
              summary: `${prof.email} subscription verified via Stripe webhook for "${org.name}".`,
            });
          }
        }
      }
    } else if (event.type === 'customer.subscription.deleted' && obj?.id) {
      await db
        .update(ceoAccessGrants)
        .set({ status: 'revoked', revokedAt: new Date(), updatedAt: new Date() })
        .where(eq(ceoAccessGrants.stripeSubscriptionId, obj.id));
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook error:', error);
    return res.status(500).json({ error: 'Stripe webhook processing failed.' });
  }
});

// Phase 11 future Chrome Manifest V3 browser extension contract endpoints (intentionally staged)
publicRouter.post('/v1/extension/url-check', (_req: Request, res: Response) => {
  res.status(501).json({
    status: 'planned',
    phase: 11,
    message: 'Browser extension URL risk-check API is reserved for Phase 11 (Chrome Manifest V3 expansion). No browsing history is collected.',
  });
});

publicRouter.post('/v1/extension/report', (_req: Request, res: Response) => {
  res.status(501).json({
    status: 'planned',
    phase: 11,
    message: 'Browser extension suspicious-page report API is reserved for Phase 11.',
  });
});
