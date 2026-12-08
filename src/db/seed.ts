import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { programmes, courses, lessons, simulationTemplates, assessments } from './schema.ts';
import {
  SEED_PROGRAMMES,
  SEED_LESSONS,
  SEED_TEMPLATES,
  SEED_ASSESSMENTS,
} from './seed-data.ts';
import { TOPIC_LABELS } from '../domain/topics.ts';

let seededOnce = false;
let seedingPromise: Promise<void> | null = null;

/**
 * Idempotently seeds canonical curriculum content (programmes, 10-topic micro-lessons,
 * 7 approved safe simulation templates, and 3 competency assessments).
 * Never seeds fake user analytics or mock organisation activity.
 */
export async function ensureCanonicalCatalogSeeded(): Promise<void> {
  if (seededOnce) return;
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    try {
      const existingProg = await db.select({ id: programmes.id, slug: programmes.slug }).from(programmes);
      const progBySlug = new Map<string, number>(existingProg.map((p) => [p.slug, p.id]));

      for (const p of SEED_PROGRAMMES) {
        if (!progBySlug.has(p.slug)) {
          const [inserted] = await db
            .insert(programmes)
            .values({
              organisationId: null,
              slug: p.slug,
              title: p.title,
              description: p.description,
              durationDays: p.durationDays,
              minAssessmentScore: p.minAssessmentScore,
              requiredLessonsCount: p.requiredLessonsCount,
              requiredSimReflections: p.requiredSimReflections,
              isActive: true,
            })
            .onConflictDoNothing({ target: programmes.slug })
            .returning();
          if (inserted) {
            progBySlug.set(p.slug, inserted.id);
          } else {
            const [found] = await db
              .select({ id: programmes.id })
              .from(programmes)
              .where(eq(programmes.slug, p.slug));
            if (found) progBySlug.set(p.slug, found.id);
          }
        }
      }

      const foundationId = progBySlug.get('foundation-30-day');
      const courseByTopic = new Map<string, number>();
      if (foundationId) {
        const existingCourses = await db.select().from(courses);
        for (const c of existingCourses) {
          courseByTopic.set(c.topicKey, c.id);
        }
        let order = 1;
        for (const [topicKey, label] of Object.entries(TOPIC_LABELS)) {
          if (!courseByTopic.has(topicKey)) {
            const [inserted] = await db
              .insert(courses)
              .values({
                programmeId: foundationId,
                title: label,
                topicKey,
                sortOrder: order,
                estimatedMinutes: 5,
              })
              .returning();
            if (inserted) courseByTopic.set(topicKey, inserted.id);
          }
          order += 1;
        }
      }

      for (const l of SEED_LESSONS) {
        await db
          .insert(lessons)
          .values({
            organisationId: null,
            courseId: courseByTopic.get(l.topicKey) ?? null,
            slug: l.slug,
            title: l.title,
            topicKey: l.topicKey,
            difficulty: l.difficulty,
            summary: l.summary,
            contentBlocks: l.contentBlocks,
            checkpointQuiz: l.checkpointQuiz,
            estimatedMinutes: l.estimatedMinutes,
            isRequired: l.isRequired,
            sortOrder: l.sortOrder,
          })
          .onConflictDoNothing({ target: lessons.slug });
      }

      for (const t of SEED_TEMPLATES) {
        await db
          .insert(simulationTemplates)
          .values({
            organisationId: null,
            slug: t.slug,
            title: t.title,
            category: t.category,
            topicKey: t.topicKey,
            difficulty: t.difficulty,
            senderDisplayName: t.senderDisplayName,
            senderAddressPreview: t.senderAddressPreview,
            subjectLine: t.subjectLine,
            previewSnippet: t.previewSnippet,
            bodyBlocks: t.bodyBlocks,
            redFlags: t.redFlags,
            whyScrutinyMatters: t.whyScrutinyMatters,
            verificationSteps: t.verificationSteps,
            saferAlternatives: t.saferAlternatives,
            reflectionQuestion: t.reflectionQuestion,
            isApproved: true,
          })
          .onConflictDoNothing({ target: simulationTemplates.slug });
      }

      for (const a of SEED_ASSESSMENTS) {
        const programmeId = progBySlug.get(a.programmeSlug) ?? null;
        await db
          .insert(assessments)
          .values({
            programmeId,
            organisationId: null,
            slug: a.slug,
            title: a.title,
            description: a.description,
            type: a.type,
            passScorePct: a.passScorePct,
            estimatedMinutes: a.estimatedMinutes,
            questionsJson: a.questionsJson,
          })
          .onConflictDoNothing({ target: assessments.slug });
      }

      seededOnce = true;
    } catch (error) {
      seedingPromise = null;
      console.error('Failed to seed canonical curriculum catalog:', error);
      throw new Error('Failed to initialise curriculum catalog.', { cause: error });
    }
  })();

  return seedingPromise;
}
