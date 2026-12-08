import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  assessmentAttempts,
  assessments,
  certificates,
  enrolments,
  learningFeedback,
  lessonProgress,
  lessons,
  profiles,
  programmes,
} from '../db/schema.ts';
import {
  evaluateCertificateEligibility,
  generateVerificationCode,
  type CertificateEligibilityResult,
} from '../domain/rules.ts';
import { recordAuditLog } from './audit.ts';

export interface EnrolmentEligibilitySummary {
  enrolmentId: number;
  programmeId: number;
  programmeTitle: string;
  durationDays: number;
  minAssessmentScore: number;
  requiredLessonsCompleted: number;
  requiredLessonsTotal: number;
  avgCheckpointScore: number;
  finalExamPassed: boolean;
  finalExamScore: number;
  reflectionsCompleted: number;
  reflectionsRequired: number;
  evaluation: CertificateEligibilityResult;
  certificate: typeof certificates.$inferSelect | null;
}

export async function computeEnrolmentEligibility(
  profileId: number,
  enrolmentId: number
): Promise<EnrolmentEligibilitySummary | null> {
  const [enrolment] = await db
    .select()
    .from(enrolments)
    .where(and(eq(enrolments.id, enrolmentId), eq(enrolments.profileId, profileId)));
  if (!enrolment) return null;

  const [programme] = await db
    .select()
    .from(programmes)
    .where(eq(programmes.id, enrolment.programmeId));
  if (!programme) return null;

  const progressRows = await db
    .select()
    .from(lessonProgress)
    .innerJoin(lessons, eq(lessonProgress.lessonId, lessons.id))
    .where(
      and(
        eq(lessonProgress.profileId, profileId),
        eq(lessonProgress.status, 'completed')
      )
    );

  const completedCount = progressRows.length;
  const scores = progressRows
    .map((r) => r.lesson_progress.checkpointScore)
    .filter((s): s is number => typeof s === 'number');
  const avgCheckpointScore =
    scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

  // Match final competency assessment for this programme (or any global final exam with >= threshold)
  const matchingAssessments = await db
    .select()
    .from(assessments)
    .where(
      and(
        eq(assessments.type, 'final_competency'),
        or(
          eq(assessments.programmeId, programme.id),
          isNull(assessments.programmeId)
        )
      )
    );
  const assessmentIds = new Set(matchingAssessments.map((a) => a.id));

  const attempts = await db
    .select()
    .from(assessmentAttempts)
    .where(eq(assessmentAttempts.profileId, profileId))
    .orderBy(desc(assessmentAttempts.scorePct));

  const relevantAttempts =
    assessmentIds.size > 0
      ? attempts.filter((a) => assessmentIds.has(a.assessmentId))
      : attempts;
  const bestAttempt = relevantAttempts[0];
  const finalExamPassed = Boolean(bestAttempt?.passed);
  const finalExamScore = bestAttempt?.scorePct ?? 0;

  const feedbackRows = await db
    .select({ id: learningFeedback.id })
    .from(learningFeedback)
    .where(eq(learningFeedback.profileId, profileId));
  const reflectionsCompleted = feedbackRows.length;

  const evaluation = evaluateCertificateEligibility({
    requiredLessonsCompleted: completedCount,
    requiredLessonsTotal: programme.requiredLessonsCount,
    avgCheckpointScore,
    minAssessmentScore: programme.minAssessmentScore,
    finalExamPassed,
    finalExamScore,
    reflectionsCompleted,
    reflectionsRequired: programme.requiredSimReflections,
  });

  let [existingCert] = await db
    .select()
    .from(certificates)
    .where(eq(certificates.enrolmentId, enrolment.id));

  if (evaluation.eligible && evaluation.competencyLevel && !existingCert) {
    const [profile] = await db
      .select({ displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, profileId));

    const renewalDate = new Date();
    renewalDate.setUTCFullYear(renewalDate.getUTCFullYear() + 1);

    const [created] = await db
      .insert(certificates)
      .values({
        profileId,
        organisationId: enrolment.organisationId,
        enrolmentId: enrolment.id,
        programmeId: programme.id,
        verificationCode: generateVerificationCode(),
        holderDisplayName: profile?.displayName ?? 'Verified Participant',
        programmeTitle: programme.title,
        competencyLevel: evaluation.competencyLevel,
        finalScorePct: finalExamScore,
        criteriaSnapshot: {
          requiredLessonsCompleted: completedCount,
          requiredLessonsTotal: programme.requiredLessonsCount,
          avgCheckpointScore,
          finalExamScore,
          reflectionsCompleted,
          reflectionsRequired: programme.requiredSimReflections,
        },
        renewalDueAt: renewalDate,
      })
      .onConflictDoNothing({ target: certificates.enrolmentId })
      .returning();

    if (created) {
      existingCert = created;
      await db
        .update(enrolments)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(enrolments.id, enrolment.id));

      await recordAuditLog({
        organisationId: enrolment.organisationId,
        actorProfileId: profileId,
        action: 'certificate.issued',
        targetType: 'certificate',
        targetId: created.verificationCode,
        summary: `Issued ${created.competencyLevel} certificate for "${programme.title}".`,
      });
    }
  }

  return {
    enrolmentId: enrolment.id,
    programmeId: programme.id,
    programmeTitle: programme.title,
    durationDays: programme.durationDays,
    minAssessmentScore: programme.minAssessmentScore,
    requiredLessonsCompleted: completedCount,
    requiredLessonsTotal: programme.requiredLessonsCount,
    avgCheckpointScore,
    finalExamPassed,
    finalExamScore,
    reflectionsCompleted,
    reflectionsRequired: programme.requiredSimReflections,
    evaluation,
    certificate: existingCert ?? null,
  };
}
