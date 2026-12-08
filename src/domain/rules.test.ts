import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateNextReview,
  calculateUpdatedStreak,
  validateSimulationTemplateSafety,
  canTransitionCampaign,
  validateCampaignApproval,
  gradeAssessment,
  evaluateCertificateEligibility,
  applyCohortPrivacyThreshold,
  sanitizeCsvCell,
  buildCampaignJobIdempotencyKey,
  redactPiiForAi,
  generateVerificationCode,
  verifySvixSignature,
  computeRuleBasedRecommendations,
} from './rules.ts';

test('spaced repetition advances on pass and gently schedules immediate review on simulation click', () => {
  const base = new Date('2026-06-01T10:00:00Z');
  const passed = calculateNextReview({ currentStep: 0, outcome: 'lesson_passed', now: base });
  assert.equal(passed.nextStep, 1);
  assert.equal(passed.nextReviewAt.toISOString(), '2026-06-04T10:00:00.000Z');

  const clicked = calculateNextReview({ currentStep: 3, outcome: 'sim_clicked', now: base });
  assert.equal(clicked.nextStep, 2);
  assert.equal(clicked.nextReviewAt.toISOString(), base.toISOString());

  const reported = calculateNextReview({ currentStep: 5, outcome: 'sim_reported', now: base });
  assert.equal(reported.nextStep, 5);
});

test('learning streak increments on consecutive days and resets after gap', () => {
  assert.equal(calculateUpdatedStreak({ currentStreak: 0, lastActivityDate: null, todayDate: '2026-06-05' }), 1);
  assert.equal(calculateUpdatedStreak({ currentStreak: 3, lastActivityDate: '2026-06-05', todayDate: '2026-06-05' }), 3);
  assert.equal(calculateUpdatedStreak({ currentStreak: 3, lastActivityDate: '2026-06-04', todayDate: '2026-06-05' }), 4);
  assert.equal(calculateUpdatedStreak({ currentStreak: 7, lastActivityDate: '2026-06-01', todayDate: '2026-06-05' }), 1);
});

test('template safety validator blocks credential harvesting, scripts, and real third-party domains', () => {
  const safe = validateSimulationTemplateSafety({
    title: 'Shared Q3 Budget Folder',
    senderDisplayName: 'Workspace Docs',
    senderAddressPreview: 'notifications@docs-portal.training.example',
    subjectLine: 'Action needed: review Q3 budget sheet',
    bodyBlocks: [{ type: 'paragraph', text: 'A colleague shared a file for review.' }],
  });
  assert.equal(safe.valid, true);

  const unsafeForm = validateSimulationTemplateSafety({
    title: 'Bad Template',
    senderDisplayName: 'IT',
    senderAddressPreview: 'it@google.com',
    subjectLine: 'Please submit your password',
    bodyBlocks: [
      { type: 'paragraph', text: '<form><input type="password" /></form>' },
      { type: 'cta', text: 'Click', displayUrl: 'javascript:alert(1)' },
    ],
  });
  assert.equal(unsafeForm.valid, false);
  assert.ok(unsafeForm.errors.length >= 4);
});

test('campaign state machine and dual-approval guardrails prevent unapproved launch', () => {
  assert.equal(canTransitionCampaign('draft', 'sending'), false);
  assert.equal(canTransitionCampaign('draft', 'pending_approval'), true);
  assert.equal(canTransitionCampaign('pending_approval', 'approved'), true);
  assert.equal(canTransitionCampaign('sending', 'cancelled'), true);

  const noAuth = validateCampaignApproval({
    campaignStatus: 'pending_approval',
    createdByProfileId: 1,
    reviewerProfileId: 2,
    reviewerRole: 'admin',
    dualApprovalRequired: false,
    hasActiveAuthorisation: false,
    recipientCount: 10,
  });
  assert.equal(noAuth.allowed, false);

  const selfApproveBlocked = validateCampaignApproval({
    campaignStatus: 'pending_approval',
    createdByProfileId: 1,
    reviewerProfileId: 1,
    reviewerRole: 'owner',
    dualApprovalRequired: true,
    hasActiveAuthorisation: true,
    recipientCount: 10,
  });
  assert.equal(selfApproveBlocked.allowed, false);

  const valid = validateCampaignApproval({
    campaignStatus: 'pending_approval',
    createdByProfileId: 1,
    reviewerProfileId: 2,
    reviewerRole: 'owner',
    dualApprovalRequired: true,
    hasActiveAuthorisation: true,
    recipientCount: 10,
  });
  assert.equal(valid.allowed, true);
});

test('assessment grading computes server-side score and topic breakdown accurately', () => {
  const result = gradeAssessment(
    [
      {
        id: 'q1',
        topicKey: 'suspicious_urls',
        prompt: 'Which is the root domain of login.example.co.malicious.test?',
        options: ['example.co', 'malicious.test'],
        correctIndex: 1,
        explanation: 'The rightmost registered domain is malicious.test.',
      },
      {
        id: 'q2',
        topicKey: 'mfa_fatigue',
        prompt: 'What should you do on repeated unsolicited MFA prompts?',
        options: ['Approve to stop alerts', 'Deny and report'],
        correctIndex: 1,
        explanation: 'Always deny unsolicited prompts and report immediately.',
      },
    ],
    { q1: 1, q2: 0 },
    80
  );
  assert.equal(result.scorePct, 50);
  assert.equal(result.passed, false);
  assert.equal(result.topicBreakdown.suspicious_urls.pct, 100);
  assert.equal(result.topicBreakdown.mfa_fatigue.pct, 0);
});

test('certificate eligibility requires lessons, checkpoints, final exam, and reflection (never avoiding clicks alone)', () => {
  const incomplete = evaluateCertificateEligibility({
    requiredLessonsCompleted: 5,
    requiredLessonsTotal: 5,
    avgCheckpointScore: 90,
    minAssessmentScore: 80,
    finalExamPassed: false,
    finalExamScore: 0,
    reflectionsCompleted: 1,
    reflectionsRequired: 1,
  });
  assert.equal(incomplete.eligible, false);
  assert.equal(incomplete.competencyLevel, null);

  const distinguished = evaluateCertificateEligibility({
    requiredLessonsCompleted: 5,
    requiredLessonsTotal: 5,
    avgCheckpointScore: 96,
    minAssessmentScore: 80,
    finalExamPassed: true,
    finalExamScore: 96,
    reflectionsCompleted: 2,
    reflectionsRequired: 1,
  });
  assert.equal(distinguished.eligible, true);
  assert.equal(distinguished.competencyLevel, 'distinguished');
});

test('cohort k-anonymity groups small departments below threshold', () => {
  const rows = applyCohortPrivacyThreshold(
    [
      { department: 'Engineering', participants: 12, delivered: 12, reported: 9, clicked: 2, reflectionsCompleted: 2, lessonsCompleted: 40 },
      { department: 'Legal', participants: 2, delivered: 2, reported: 2, clicked: 0, reflectionsCompleted: 0, lessonsCompleted: 8 },
      { department: 'Executive', participants: 3, delivered: 3, reported: 2, clicked: 1, reflectionsCompleted: 1, lessonsCompleted: 10 },
    ],
    5
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].department, 'Engineering');
  assert.equal(rows[1].grouped, true);
  assert.equal(rows[1].participants, 5);
  assert.equal(rows[1].reportRatePct, 80);
});

test('CSV sanitization neutralizes formula injection and PII redaction strips emails/phones', () => {
  assert.equal(sanitizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(sanitizeCsvCell('Finance'), `"Finance"`);
  assert.equal(
    redactPiiForAi('Email me at ada@company.ng or +234 801 234 5678 from 10.2.3.4'),
    'Email me at [redacted-email] or [redacted-phone] from [redacted-ip]'
  );
  assert.match(generateVerificationCode(2026), /^PS-2026-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(buildCampaignJobIdempotencyKey(4, 9, 'email_resend'), 'ps:camp:4:recip:9:ch:email_resend:v1');
});

test('Svix/Resend webhook signature verification accepts valid HMAC and rejects tampered payloads', () => {
  const rawSecret = crypto.randomBytes(24).toString('base64');
  const secret = `whsec_${rawSecret}`;
  const svixId = 'msg_12345';
  const nowSec = 1_750_000_000;
  const rawBody = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_1' } });
  const expected = crypto
    .createHmac('sha256', Buffer.from(rawSecret, 'base64'))
    .update(`${svixId}.${nowSec}.${rawBody}`)
    .digest('base64');

  assert.equal(
    verifySvixSignature({
      rawBody,
      svixId,
      svixTimestamp: String(nowSec),
      svixSignature: `v1,${expected}`,
      secret,
      nowSec,
    }),
    true
  );

  assert.equal(
    verifySvixSignature({
      rawBody: rawBody + 'tampered',
      svixId,
      svixTimestamp: String(nowSec),
      svixSignature: `v1,${expected}`,
      secret,
      nowSec,
    }),
    false
  );
});

test('rule-based adaptive recommendations prioritize recent simulation click topics first', () => {
  const recs = computeRuleBasedRecommendations([
    { lessonId: 1, topicKey: 'attachments', title: 'Attachments', isCompleted: false, checkpointScore: null, nextReviewAt: null, recentSimClickOnTopic: false, weakAssessmentOnTopic: false },
    { lessonId: 2, topicKey: 'payment_fraud', title: 'Payments', isCompleted: true, checkpointScore: 90, nextReviewAt: null, recentSimClickOnTopic: true, weakAssessmentOnTopic: false },
  ]);
  assert.equal(recs[0].lessonId, 2);
  assert.ok(recs[0].priorityScore > recs[1].priorityScore);
});
