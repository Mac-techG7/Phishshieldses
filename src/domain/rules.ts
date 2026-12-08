import crypto from 'node:crypto';
import type { QuizQuestion, SimulationBodyBlock } from '../db/schema.ts';

// 1. Spaced repetition intervals (in days)
export const SRS_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60] as const;

export function calculateNextReview(params: {
  currentStep: number;
  outcome: 'lesson_passed' | 'lesson_retry' | 'sim_reported' | 'sim_clicked';
  now?: Date;
}): { nextStep: number; nextReviewAt: Date } {
  const now = params.now ?? new Date();
  const clamped = Math.max(0, Math.min(SRS_INTERVAL_DAYS.length - 1, params.currentStep));

  if (params.outcome === 'sim_clicked') {
    // Gentle immediate review without erasing mastery history
    const nextStep = Math.max(0, clamped - 1);
    return { nextStep, nextReviewAt: new Date(now.getTime()) };
  }

  if (params.outcome === 'lesson_retry') {
    const nextReviewAt = new Date(now.getTime() + SRS_INTERVAL_DAYS[0] * 86_400_000);
    return { nextStep: 0, nextReviewAt };
  }

  const nextStep = Math.min(SRS_INTERVAL_DAYS.length - 1, clamped + 1);
  const days = SRS_INTERVAL_DAYS[nextStep];
  return {
    nextStep,
    nextReviewAt: new Date(now.getTime() + days * 86_400_000),
  };
}

// 2. Learning streak helper (YYYY-MM-DD UTC)
export function calculateUpdatedStreak(params: {
  currentStreak: number;
  lastActivityDate: string | null;
  todayDate: string;
}): number {
  const { currentStreak, lastActivityDate, todayDate } = params;
  if (!lastActivityDate) return 1;
  if (lastActivityDate === todayDate) return Math.max(1, currentStreak);

  const prev = Date.parse(`${lastActivityDate}T00:00:00Z`);
  const curr = Date.parse(`${todayDate}T00:00:00Z`);
  if (Number.isNaN(prev) || Number.isNaN(curr)) return 1;

  const diffDays = Math.round((curr - prev) / 86_400_000);
  if (diffDays === 1) return currentStreak + 1;
  if (diffDays > 1) return 1;
  return Math.max(1, currentStreak);
}

// 3. Safe simulation template validator (blocks credential harvesting, forms, scripts, bad URLs)
const FORBIDDEN_TEMPLATE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /<\s*script\b/i, reason: 'Script tags are prohibited in simulation templates.' },
  { pattern: /<\s*form\b/i, reason: 'HTML form tags are prohibited to prevent credential collection.' },
  { pattern: /<\s*input\b/i, reason: 'Input fields are prohibited in simulation templates.' },
  { pattern: /type\s*=\s*["']?password/i, reason: 'Password inputs are strictly prohibited.' },
  { pattern: /javascript\s*:/i, reason: 'JavaScript URL schemes are prohibited.' },
  { pattern: /data\s*:\s*text\/html/i, reason: 'HTML data URIs are prohibited.' },
  { pattern: /on(click|load|error|mouseover)\s*=/i, reason: 'Inline event handlers are prohibited.' },
  { pattern: /\b(enter your otp|submit your password|type your pin|provide your bvn|enter card cvv)\b/i, reason: 'Templates must never request submission of real credentials, OTPs, PINs, or payment card secrets.' },
];

export function validateSimulationTemplateSafety(input: {
  title: string;
  senderDisplayName: string;
  senderAddressPreview: string;
  subjectLine: string;
  bodyBlocks: SimulationBodyBlock[];
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!input.title.trim() || input.title.trim().length < 4) {
    errors.push('Template title must be at least 4 characters.');
  }
  if (!input.senderAddressPreview.includes('@')) {
    errors.push('Sender address preview must be a valid fictional email format.');
  }
  if (!input.bodyBlocks.length) {
    errors.push('Template must include at least one body block.');
  }

  // Ensure fictional/training sender preview does not impersonate common major public domains directly
  const blockedRealDomains = [
    'gmail.com',
    'google.com',
    'microsoft.com',
    'apple.com',
    'amazon.com',
    'paypal.com',
    'chase.com',
    'gtbank.com',
    'accessbankplc.com',
    'zenithbank.com',
    'firstbanknigeria.com',
  ];
  const senderDomain = input.senderAddressPreview.split('@')[1]?.toLowerCase().trim() ?? '';
  if (blockedRealDomains.includes(senderDomain)) {
    errors.push(
      `Sender preview domain "${senderDomain}" belongs to an unrelated real organisation. Use a fictional training domain (e.g. .training.example).`
    );
  }

  const allText = [
    input.title,
    input.senderDisplayName,
    input.senderAddressPreview,
    input.subjectLine,
    ...input.bodyBlocks.flatMap((b) => [b.text, b.displayUrl ?? '']),
  ].join('\n');

  for (const rule of FORBIDDEN_TEMPLATE_PATTERNS) {
    if (rule.pattern.test(allText)) {
      errors.push(rule.reason);
    }
  }

  return { valid: errors.length === 0, errors };
}

// 4. Campaign state machine & approval guardrails
export type CampaignStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'scheduled'
  | 'sending'
  | 'paused'
  | 'completed'
  | 'cancelled';

export function canTransitionCampaign(from: CampaignStatus, to: CampaignStatus): boolean {
  const allowed: Record<CampaignStatus, CampaignStatus[]> = {
    draft: ['pending_approval', 'cancelled'],
    pending_approval: ['approved', 'draft', 'cancelled'],
    approved: ['scheduled', 'sending', 'cancelled'],
    scheduled: ['sending', 'paused', 'cancelled'],
    sending: ['paused', 'completed', 'cancelled'],
    paused: ['sending', 'cancelled'],
    completed: [],
    cancelled: [],
  };
  return allowed[from]?.includes(to) ?? false;
}

export function validateCampaignApproval(params: {
  campaignStatus: CampaignStatus;
  createdByProfileId: number;
  reviewerProfileId: number;
  reviewerRole: string;
  dualApprovalRequired: boolean;
  hasActiveAuthorisation: boolean;
  recipientCount: number;
}): { allowed: boolean; reason?: string } {
  if (!['owner', 'admin'].includes(params.reviewerRole)) {
    return { allowed: false, reason: 'Only organisation owners or administrators can approve campaigns.' };
  }
  if (params.campaignStatus !== 'pending_approval') {
    return { allowed: false, reason: 'Campaign must be submitted for approval before review.' };
  }
  if (!params.hasActiveAuthorisation) {
    return {
      allowed: false,
      reason: 'An active, unexpired written organisational authorisation is required before approving campaigns.',
    };
  }
  if (params.dualApprovalRequired && params.createdByProfileId === params.reviewerProfileId) {
    return {
      allowed: false,
      reason: 'Dual approval is enabled: a second administrator distinct from the creator must approve this campaign.',
    };
  }
  if (params.recipientCount <= 0) {
    return { allowed: false, reason: 'Campaign has zero eligible unsuppressed recipients.' };
  }
  return { allowed: true };
}

// 5. Server-side assessment grading
export function gradeAssessment(
  questions: QuizQuestion[],
  answers: Record<string, number>,
  passScorePct: number
): {
  scorePct: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  topicBreakdown: Record<string, { correct: number; total: number; pct: number }>;
  review: Array<{ questionId: string; correct: boolean; correctIndex: number; selectedIndex: number | null; explanation: string }>;
} {
  const totalCount = questions.length;
  if (totalCount === 0) {
    return {
      scorePct: 0,
      correctCount: 0,
      totalCount: 0,
      passed: false,
      topicBreakdown: {},
      review: [],
    };
  }

  let correctCount = 0;
  const topicTotals: Record<string, { correct: number; total: number }> = {};
  const review: Array<{
    questionId: string;
    correct: boolean;
    correctIndex: number;
    selectedIndex: number | null;
    explanation: string;
  }> = [];

  for (const q of questions) {
    const selected = typeof answers[q.id] === 'number' ? answers[q.id] : null;
    const isCorrect = selected === q.correctIndex;
    if (isCorrect) correctCount += 1;

    if (!topicTotals[q.topicKey]) {
      topicTotals[q.topicKey] = { correct: 0, total: 0 };
    }
    topicTotals[q.topicKey].total += 1;
    if (isCorrect) topicTotals[q.topicKey].correct += 1;

    review.push({
      questionId: q.id,
      correct: isCorrect,
      correctIndex: q.correctIndex,
      selectedIndex: selected,
      explanation: q.explanation,
    });
  }

  const scorePct = Math.round((correctCount / totalCount) * 100);
  const topicBreakdown: Record<string, { correct: number; total: number; pct: number }> = {};
  for (const [k, v] of Object.entries(topicTotals)) {
    topicBreakdown[k] = {
      correct: v.correct,
      total: v.total,
      pct: Math.round((v.correct / v.total) * 100),
    };
  }

  return {
    scorePct,
    correctCount,
    totalCount,
    passed: scorePct >= passScorePct,
    topicBreakdown,
    review,
  };
}

// 6. Transparent multi-criteria certificate eligibility (never solely based on avoiding clicks)
export interface CertificateEligibilityInput {
  requiredLessonsCompleted: number;
  requiredLessonsTotal: number;
  avgCheckpointScore: number;
  minAssessmentScore: number;
  finalExamPassed: boolean;
  finalExamScore: number;
  reflectionsCompleted: number;
  reflectionsRequired: number;
}

export interface CertificateEligibilityResult {
  eligible: boolean;
  competencyLevel: 'foundation' | 'proficient' | 'distinguished' | null;
  unmetCriteria: string[];
  checks: {
    lessonsComplete: boolean;
    checkpointsMet: boolean;
    finalExamMet: boolean;
    reflectionsMet: boolean;
  };
}

export function evaluateCertificateEligibility(
  input: CertificateEligibilityInput
): CertificateEligibilityResult {
  const lessonsComplete =
    input.requiredLessonsTotal > 0 &&
    input.requiredLessonsCompleted >= input.requiredLessonsTotal;
  const checkpointsMet = input.avgCheckpointScore >= input.minAssessmentScore;
  const finalExamMet = input.finalExamPassed && input.finalExamScore >= input.minAssessmentScore;
  const reflectionsMet = input.reflectionsCompleted >= input.reflectionsRequired;

  const unmetCriteria: string[] = [];
  if (!lessonsComplete) {
    unmetCriteria.push(
      `Complete ${input.requiredLessonsTotal - input.requiredLessonsCompleted} more required lesson(s).`
    );
  }
  if (!checkpointsMet) {
    unmetCriteria.push(
      `Achieve at least ${input.minAssessmentScore}% average across lesson checkpoints (currently ${input.avgCheckpointScore}%).`
    );
  }
  if (!finalExamMet) {
    unmetCriteria.push(
      `Pass the final competency assessment with at least ${input.minAssessmentScore}%.`
    );
  }
  if (!reflectionsMet) {
    unmetCriteria.push(
      `Complete ${input.reflectionsRequired - input.reflectionsCompleted} more interactive simulation exercise(s) or reflection(s).`
    );
  }

  const eligible = lessonsComplete && checkpointsMet && finalExamMet && reflectionsMet;
  let competencyLevel: 'foundation' | 'proficient' | 'distinguished' | null = null;
  if (eligible) {
    const composite = Math.round(input.finalExamScore * 0.7 + input.avgCheckpointScore * 0.3);
    if (composite >= 95) competencyLevel = 'distinguished';
    else if (composite >= 88) competencyLevel = 'proficient';
    else competencyLevel = 'foundation';
  }

  return {
    eligible,
    competencyLevel,
    unmetCriteria,
    checks: { lessonsComplete, checkpointsMet, finalExamMet, reflectionsMet },
  };
}

// 7. Cohort k-anonymity grouping (protects small departments from singling out individuals)
export interface DepartmentMetricRow {
  department: string;
  participants: number;
  delivered: number;
  reported: number;
  clicked: number;
  reflectionsCompleted: number;
  lessonsCompleted: number;
}

export function applyCohortPrivacyThreshold(
  rows: DepartmentMetricRow[],
  minCohortSize = 5
): Array<DepartmentMetricRow & { grouped?: boolean; reportRatePct: number; interactionRatePct: number }> {
  const safeMin = Math.max(1, minCohortSize);
  const visible: DepartmentMetricRow[] = [];
  const small: DepartmentMetricRow[] = [];

  for (const row of rows) {
    if (row.participants >= safeMin) visible.push(row);
    else if (row.participants > 0) small.push(row);
  }

  const result = visible.map((r) => ({
    ...r,
    grouped: false,
    reportRatePct: r.delivered > 0 ? Math.round((r.reported / r.delivered) * 100) : 0,
    interactionRatePct: r.delivered > 0 ? Math.round((r.clicked / r.delivered) * 100) : 0,
  }));

  if (small.length > 0) {
    const combined = small.reduce<DepartmentMetricRow>(
      (acc, cur) => ({
        department: `Other teams (<${safeMin} members each)`,
        participants: acc.participants + cur.participants,
        delivered: acc.delivered + cur.delivered,
        reported: acc.reported + cur.reported,
        clicked: acc.clicked + cur.clicked,
        reflectionsCompleted: acc.reflectionsCompleted + cur.reflectionsCompleted,
        lessonsCompleted: acc.lessonsCompleted + cur.lessonsCompleted,
      }),
      {
        department: `Other teams (<${safeMin} members each)`,
        participants: 0,
        delivered: 0,
        reported: 0,
        clicked: 0,
        reflectionsCompleted: 0,
        lessonsCompleted: 0,
      }
    );
    // Only display the grouped bucket when combined total meets threshold or explicitly mark counts
    result.push({
      ...combined,
      grouped: true,
      reportRatePct:
        combined.delivered > 0 ? Math.round((combined.reported / combined.delivered) * 100) : 0,
      interactionRatePct:
        combined.delivered > 0 ? Math.round((combined.clicked / combined.delivered) * 100) : 0,
    });
  }

  return result;
}

// 8. CSV formula injection sanitizer
export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedStart = raw.replace(/^[\s]+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

// 9. Idempotency key & exponential backoff retry delay
export function buildCampaignJobIdempotencyKey(
  campaignId: number,
  recipientId: number,
  channel: string
): string {
  return `ps:camp:${campaignId}:recip:${recipientId}:ch:${channel}:v1`;
}

export function calculateBackoffDelayMs(attemptCount: number): number {
  const scheduleMs = [60_000, 300_000, 900_000, 3_600_000, 14_400_000];
  const idx = Math.max(0, Math.min(scheduleMs.length - 1, attemptCount));
  return scheduleMs[idx];
}

// 10. PII redaction before sending learner comments to external OpenAI API
export function redactPiiForAi(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted-email]')
    .replace(/\+?\d[\d\s\-()]{7,}\d/g, '[redacted-phone]')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[redacted-ip]')
    .slice(0, 800);
}

// 11. Unique certificate code & opaque simulation token generators
export function generateVerificationCode(year = new Date().getUTCFullYear()): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += alphabet[bytes[i] % alphabet.length];
    part2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  return `PS-${year}-${part1}-${part2}`;
}

export function generateOpaqueToken(bytesLen = 18): string {
  return crypto.randomBytes(bytesLen).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// 12. Svix / Resend webhook HMAC-SHA256 verification
export function verifySvixSignature(params: {
  rawBody: string;
  svixId: string | undefined;
  svixTimestamp: string | undefined;
  svixSignature: string | undefined;
  secret: string;
  nowSec?: number;
  toleranceSec?: number;
}): boolean {
  const { rawBody, svixId, svixTimestamp, svixSignature, secret } = params;
  if (!svixId || !svixTimestamp || !svixSignature || !secret) return false;

  const ts = Number(svixTimestamp);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const tolerance = params.toleranceSec ?? 300;
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > tolerance) return false;

  const cleanedSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const secretBytes = Buffer.from(cleanedSecret, 'base64');
  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = crypto
    .createHmac('sha256', secretBytes)
    .update(signedContent)
    .digest('base64');

  const signatures = svixSignature
    .split(' ')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sig of signatures) {
    const [version, value] = sig.split(',');
    if (version !== 'v1' || !value) continue;
    const a = Buffer.from(value, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

// 13. Deterministic rule-based adaptive recommendation engine (also used as OpenAI fallback)
export interface RuleRecCandidate {
  lessonId: number;
  topicKey: string;
  title: string;
  isCompleted: boolean;
  checkpointScore: number | null;
  nextReviewAt: Date | null;
  recentSimClickOnTopic: boolean;
  weakAssessmentOnTopic: boolean;
}

export function computeRuleBasedRecommendations(
  candidates: RuleRecCandidate[],
  limit = 4,
  now = new Date()
): Array<{ lessonId: number; topicKey: string; priorityScore: number; rationaleText: string }> {
  const scored = candidates.map((c) => {
    let score = 10;
    const reasons: string[] = [];

    if (c.recentSimClickOnTopic) {
      score += 55;
      reasons.push('Follow-up refresher after a recent awareness exercise on this pattern.');
    }
    if (c.weakAssessmentOnTopic) {
      score += 40;
      reasons.push('Reinforces a topic with room to grow from your recent knowledge check.');
    }
    if (!c.isCompleted) {
      score += 25;
      reasons.push('Core unread micro-lesson contributing to your programme progress.');
    } else if (c.nextReviewAt && c.nextReviewAt.getTime() <= now.getTime()) {
      score += 32;
      reasons.push('Scheduled spaced-repetition refresher is due today.');
    }
    if (c.checkpointScore !== null && c.checkpointScore < 80) {
      score += 28;
      reasons.push(`Earlier checkpoint scored ${c.checkpointScore}%; a quick review lifts your average.`);
    }

    return {
      lessonId: c.lessonId,
      topicKey: c.topicKey,
      priorityScore: Math.min(100, score),
      rationaleText: reasons[0] ?? 'Recommended to keep verification habits sharp.',
    };
  });

  return scored
    .filter((s) => s.priorityScore >= 25)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, limit);
}

// 14. OpenAI model cost estimator (USD)
export function estimateOpenAiCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const m = model.toLowerCase();
  let inPerM = 0.15;
  let outPerM = 0.6;
  if (m.includes('4.1-mini')) {
    inPerM = 0.4;
    outPerM = 1.6;
  } else if (m.includes('5-mini')) {
    inPerM = 0.25;
    outPerM = 2.0;
  }
  return Number(((promptTokens / 1_000_000) * inPerM + (completionTokens / 1_000_000) * outPerM).toFixed(6));
}

// 15. Safe URL validator
export function isSafeInternalPath(url: string): boolean {
  if (!url.startsWith('/') || url.startsWith('//')) return false;
  return !/[\r\n\\]/.test(url);
}
