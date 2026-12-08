import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  real,
} from 'drizzle-orm/pg-core';

// 1. User profiles linked to Firebase Auth UID (or Supabase Auth UUID in external ref)
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    authUid: text('auth_uid').notNull().unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    accountType: text('account_type').notNull().default('individual'), // 'individual' | 'organisation'
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    themePref: text('theme_pref').notNull().default('light'), // 'light' | 'dark'
    status: text('status').notNull().default('active'), // 'active' | 'deletion_requested' | 'anonymised'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_profiles_email').on(t.email)]
);

// 2. Organisations (multi-tenant root)
export const organisations = pgTable(
  'organisations',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    primaryDomain: text('primary_domain').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'archived'
    aiEnabled: boolean('ai_enabled').notNull().default(true),
    aiMonthlyTokenCap: integer('ai_monthly_token_cap').notNull().default(250000),
    dualApprovalRequired: boolean('dual_approval_required').notNull().default(false),
    minCohortSize: integer('min_cohort_size').notNull().default(5),
    dailyEmailCap: integer('daily_email_cap').notNull().default(95),
    createdByProfileId: integer('created_by_profile_id')
      .references(() => profiles.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_orgs_status').on(t.status)]
);

// 3. Written organisational simulation authorisations (mandatory before campaign approval)
export const orgAuthorisations = pgTable(
  'org_authorisations',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    authorisedByProfileId: integer('authorised_by_profile_id')
      .references(() => profiles.id)
      .notNull(),
    signerName: text('signer_name').notNull(),
    signerTitle: text('signer_title').notNull(),
    scopeStatement: text('scope_statement').notNull(),
    authorisedDomains: jsonb('authorised_domains').$type<string[]>().notNull(),
    documentRef: text('document_ref').notNull(),
    lawfulBasis: text('lawful_basis').notNull().default('employment_contract'), // 'employment_contract' | 'legitimate_interest' | 'consent'
    validFrom: timestamp('valid_from').defaultNow().notNull(),
    validUntil: timestamp('valid_until').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_org_auth_org').on(t.organisationId)]
);

// 4. Tenant memberships & roles
export const memberships = pgTable(
  'memberships',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('learner'), // 'owner' | 'admin' | 'trainer' | 'learner'
    department: text('department').notNull().default('General'),
    status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'removed'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_membership_org_profile').on(t.organisationId, t.profileId),
    index('idx_membership_org_role').on(t.organisationId, t.role, t.status),
  ]
);

// 5. Hashed organisation invitations
export const invitations = pgTable(
  'invitations',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    role: text('role').notNull().default('learner'),
    department: text('department').notNull().default('General'),
    tokenHash: text('token_hash').notNull().unique(),
    invitedByProfileId: integer('invited_by_profile_id')
      .references(() => profiles.id)
      .notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    acceptedAt: timestamp('accepted_at'),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_invitations_org_email').on(t.organisationId, t.email)]
);

// 6. Informed participation & NDPA acknowledgements (append-only)
export const consentAcknowledgements = pgTable(
  'consent_acknowledgements',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    policyVersion: text('policy_version').notNull().default('2026.1'),
    lawfulBasis: text('lawful_basis').notNull().default('consent'),
    acknowledgedSimulations: boolean('acknowledged_simulations').notNull().default(true),
    acknowledgedAt: timestamp('acknowledged_at').defaultNow().notNull(),
  },
  (t) => [index('idx_consent_profile').on(t.profileId)]
);

// 7. Notification preferences
export const notificationPreferences = pgTable('notification_preferences', {
  profileId: integer('profile_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .primaryKey(),
  lessonReminders: boolean('lesson_reminders').notNull().default(true),
  refresherEmails: boolean('refresher_emails').notNull().default(true),
  weeklyDigest: boolean('weekly_digest').notNull().default(false),
  timezone: text('timezone').notNull().default('Africa/Lagos'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Configurable learning programmes (30/60/90/custom)
export const programmes = pgTable(
  'programmes',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }), // null = global programme
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    durationDays: integer('duration_days').notNull(),
    minAssessmentScore: integer('min_assessment_score').notNull().default(80),
    requiredLessonsCount: integer('required_lessons_count').notNull().default(5),
    requiredSimReflections: integer('required_sim_reflections').notNull().default(1),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_programmes_org').on(t.organisationId)]
);

// 9. Courses grouped within programmes
export const courses = pgTable(
  'courses',
  {
    id: serial('id').primaryKey(),
    programmeId: integer('programme_id')
      .references(() => programmes.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    topicKey: text('topic_key').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    estimatedMinutes: integer('estimated_minutes').notNull().default(10),
  },
  (t) => [index('idx_courses_programme').on(t.programmeId)]
);

export interface LessonBlock {
  type: 'heading' | 'paragraph' | 'checklist' | 'callout' | 'example';
  title?: string;
  body?: string;
  items?: string[];
  tone?: 'info' | 'caution' | 'positive';
}

export interface QuizQuestion {
  id: string;
  topicKey: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

// 10. Structured micro-lessons (safe JSONB blocks — never raw HTML)
export const lessons = pgTable(
  'lessons',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }),
    courseId: integer('course_id').references(() => courses.id, { onDelete: 'set null' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    topicKey: text('topic_key').notNull(),
    difficulty: text('difficulty').notNull().default('foundation'), // 'foundation' | 'intermediate' | 'applied'
    summary: text('summary').notNull(),
    contentBlocks: jsonb('content_blocks').$type<LessonBlock[]>().notNull(),
    checkpointQuiz: jsonb('checkpoint_quiz').$type<QuizQuestion[]>().notNull(),
    estimatedMinutes: integer('estimated_minutes').notNull().default(5),
    isRequired: boolean('is_required').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_lessons_topic').on(t.topicKey)]
);

// 11. Learner programme enrolments
export const enrolments = pgTable(
  'enrolments',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    programmeId: integer('programme_id')
      .references(() => programmes.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'completed' | 'paused'
    startedAt: timestamp('started_at').defaultNow().notNull(),
    targetEndAt: timestamp('target_end_at').notNull(),
    completedAt: timestamp('completed_at'),
    currentStreakDays: integer('current_streak_days').notNull().default(0),
    lastActivityDate: text('last_activity_date'), // YYYY-MM-DD
  },
  (t) => [
    uniqueIndex('uq_enrolment_profile_programme').on(t.profileId, t.programmeId),
    index('idx_enrolment_profile').on(t.profileId),
  ]
);

// 12. Lesson progress & spaced repetition state
export const lessonProgress = pgTable(
  'lesson_progress',
  {
    id: serial('id').primaryKey(),
    enrolmentId: integer('enrolment_id')
      .references(() => enrolments.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    lessonId: integer('lesson_id')
      .references(() => lessons.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('not_started'), // 'not_started' | 'in_progress' | 'completed'
    checkpointScore: integer('checkpoint_score'),
    repetitionStep: integer('repetition_step').notNull().default(0),
    nextReviewAt: timestamp('next_review_at'),
    completedAt: timestamp('completed_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_progress_profile_lesson').on(t.profileId, t.lessonId),
    index('idx_progress_review').on(t.profileId, t.nextReviewAt),
  ]
);

// 13. Knowledge & final competency assessments
export const assessments = pgTable(
  'assessments',
  {
    id: serial('id').primaryKey(),
    programmeId: integer('programme_id').references(() => programmes.id, {
      onDelete: 'cascade',
    }),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    type: text('type').notNull().default('final_competency'), // 'topic_check' | 'final_competency'
    passScorePct: integer('pass_score_pct').notNull().default(80),
    estimatedMinutes: integer('estimated_minutes').notNull().default(10),
    questionsJson: jsonb('questions_json').$type<QuizQuestion[]>().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_assessments_prog').on(t.programmeId)]
);

// 14. Assessment attempts (immutable, server-graded)
export const assessmentAttempts = pgTable(
  'assessment_attempts',
  {
    id: serial('id').primaryKey(),
    assessmentId: integer('assessment_id')
      .references(() => assessments.id, { onDelete: 'cascade' })
      .notNull(),
    enrolmentId: integer('enrolment_id').references(() => enrolments.id, {
      onDelete: 'set null',
    }),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    answersJson: jsonb('answers_json').$type<Record<string, number>>().notNull(),
    scorePct: integer('score_pct').notNull(),
    passed: boolean('passed').notNull(),
    topicBreakdownJson: jsonb('topic_breakdown_json')
      .$type<Record<string, { correct: number; total: number; pct: number }>>()
      .notNull(),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  },
  (t) => [index('idx_attempts_profile').on(t.profileId)]
);

export interface RedFlagIndicator {
  id: string;
  label: string;
  targetPart: 'sender' | 'subject' | 'urgency' | 'link' | 'greeting' | 'attachment' | 'request';
  highlightedText: string;
  explanation: string;
  howToVerify: string;
}

export interface SimulationBodyBlock {
  type: 'greeting' | 'paragraph' | 'cta' | 'meta' | 'signature' | 'attachment_label';
  text: string;
  flagId?: string;
  displayUrl?: string; // Safe visual preview label only — actual link ALWAYS goes to /sim/:token
}

export interface ReflectionQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

// 15. Approved safe simulation templates (validated: zero password/OTP/form/script)
export const simulationTemplates = pgTable(
  'simulation_templates',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }), // null = global approved library
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    category: text('category').notNull(), // doc_share | delivery | account_verify | meeting | payment | security_alert | internal_comms
    topicKey: text('topic_key').notNull(),
    difficulty: text('difficulty').notNull().default('foundation'),
    senderDisplayName: text('sender_display_name').notNull(),
    senderAddressPreview: text('sender_address_preview').notNull(), // Fictional training domain only
    subjectLine: text('subject_line').notNull(),
    previewSnippet: text('preview_snippet').notNull(),
    bodyBlocks: jsonb('body_blocks').$type<SimulationBodyBlock[]>().notNull(),
    redFlags: jsonb('red_flags').$type<RedFlagIndicator[]>().notNull(),
    whyScrutinyMatters: text('why_scrutiny_matters').notNull(),
    verificationSteps: jsonb('verification_steps').$type<string[]>().notNull(),
    saferAlternatives: jsonb('safer_alternatives').$type<string[]>().notNull(),
    reflectionQuestion: jsonb('reflection_question').$type<ReflectionQuestion>().notNull(),
    isApproved: boolean('is_approved').notNull().default(true),
    createdByProfileId: integer('created_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_templates_category').on(t.category)]
);

// 16. Authorised simulation campaigns
export const campaigns = pgTable(
  'campaigns',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    templateId: integer('template_id')
      .references(() => simulationTemplates.id)
      .notNull(),
    authorisationId: integer('authorisation_id')
      .references(() => orgAuthorisations.id)
      .notNull(),
    name: text('name').notNull(),
    channel: text('channel').notNull().default('in_app_simulator'), // 'in_app_simulator' | 'email_resend' | 'both'
    status: text('status').notNull().default('draft'), // draft | pending_approval | approved | scheduled | sending | paused | completed | cancelled
    targetDepartment: text('target_department'), // null = all active members
    scheduledFor: timestamp('scheduled_for'),
    rateLimitPerMin: integer('rate_limit_per_min').notNull().default(30),
    landingHeadline: text('landing_headline')
      .notNull()
      .default('This was an authorised PhishShield awareness exercise.'),
    landingIntro: text('landing_intro')
      .notNull()
      .default(
        'No credentials were collected and no real threat occurred. Take two minutes to review the clues in this message so you can spot similar patterns with confidence.'
      ),
    createdByProfileId: integer('created_by_profile_id')
      .references(() => profiles.id)
      .notNull(),
    cancelledAt: timestamp('cancelled_at'),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_campaigns_org_status').on(t.organisationId, t.status)]
);

// 17. Immutable campaign approval decisions
export const campaignApprovals = pgTable(
  'campaign_approvals',
  {
    id: serial('id').primaryKey(),
    campaignId: integer('campaign_id')
      .references(() => campaigns.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    reviewerProfileId: integer('reviewer_profile_id')
      .references(() => profiles.id)
      .notNull(),
    decision: text('decision').notNull(), // 'approved' | 'rejected' | 'changes_requested'
    reason: text('reason').notNull(),
    scopeRecipientCount: integer('scope_recipient_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_approvals_campaign').on(t.campaignId)]
);

// 18. Campaign & self-practice simulation recipients
export const campaignRecipients = pgTable(
  'campaign_recipients',
  {
    id: serial('id').primaryKey(),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'cascade',
    }), // null allowed for individual self-practice inbox simulation
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }),
    templateId: integer('template_id')
      .references(() => simulationTemplates.id)
      .notNull(),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'cascade' }), // null for pre-signup staff contact recipients
    staffContactId: integer('staff_contact_id').references(() => staffContacts.id, {
      onDelete: 'set null',
    }),
    recipientEmail: text('recipient_email'),
    recipientName: text('recipient_name'),
    recipientDepartment: text('recipient_department'),
    simToken: text('sim_token').notNull().unique(),
    deliveryChannel: text('delivery_channel').notNull().default('in_app_simulator'),
    deliveryStatus: text('delivery_status').notNull().default('pending'), // pending | queued | sent | delivered | bounced | suppressed | failed | cancelled
    inboxReadAt: timestamp('inbox_read_at'),
    outcome: text('outcome').notNull().default('none'), // none | reported | clicked_only | clicked_and_learned
    dispatchedAt: timestamp('dispatched_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_recipients_campaign').on(t.campaignId),
    index('idx_recipients_profile').on(t.profileId),
    index('idx_recipients_staff_contact').on(t.staffContactId),
  ]
);

// 19. Durable background email job queue (idempotent, retries, DLQ)
export const campaignJobs = pgTable(
  'campaign_jobs',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    campaignId: integer('campaign_id')
      .references(() => campaigns.id, { onDelete: 'cascade' })
      .notNull(),
    recipientId: integer('recipient_id')
      .references(() => campaignRecipients.id, { onDelete: 'cascade' })
      .notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    channel: text('channel').notNull().default('in_app_simulator'),
    status: text('status').notNull().default('queued'), // queued | processing | succeeded | retry_scheduled | dead_letter | cancelled
    attemptCount: integer('attempt_count').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    nextAttemptAt: timestamp('next_attempt_at').defaultNow().notNull(),
    lockedAt: timestamp('locked_at'),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_jobs_status_next').on(t.status, t.nextAttemptAt)]
);

// 20. Minimal behavioural simulation events (privacy-conscious)
export const simulationEvents = pgTable(
  'simulation_events',
  {
    id: serial('id').primaryKey(),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'cascade',
    }),
    recipientId: integer('recipient_id')
      .references(() => campaignRecipients.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    staffContactId: integer('staff_contact_id').references(() => staffContacts.id, {
      onDelete: 'set null',
    }),
    eventType: text('event_type').notNull(), // dispatched | inbox_opened | link_clicked | education_viewed | reflection_passed | reported_suspicious
    isSuspectedScanner: boolean('is_suspected_scanner').notNull().default(false),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (t) => [
    index('idx_sim_events_org').on(t.organisationId, t.eventType),
    index('idx_sim_events_profile').on(t.profileId),
  ]
);

// 21. Email provider delivery events (Resend webhooks + in-app confirmation)
export const emailDeliveryEvents = pgTable(
  'email_delivery_events',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }),
    campaignId: integer('campaign_id').references(() => campaigns.id, {
      onDelete: 'cascade',
    }),
    recipientId: integer('recipient_id').references(() => campaignRecipients.id, {
      onDelete: 'cascade',
    }),
    provider: text('provider').notNull(), // 'resend' | 'in_app'
    providerEventId: text('provider_event_id').notNull().unique(),
    eventType: text('event_type').notNull(), // sent | delivered | delayed | bounced | complained
    detail: text('detail'),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (t) => [index('idx_delivery_events_campaign').on(t.campaignId)]
);

// 22. Optional learner reflection & educational feedback
export const learningFeedback = pgTable(
  'learning_feedback',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    staffContactId: integer('staff_contact_id').references(() => staffContacts.id, {
      onDelete: 'set null',
    }),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    recipientId: integer('recipient_id').references(() => campaignRecipients.id, {
      onDelete: 'set null',
    }),
    lessonId: integer('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    topicKey: text('topic_key').notNull(),
    clarityRating: integer('clarity_rating'), // 1..5
    realismRating: integer('realism_rating'), // 1..5
    reflectionCorrect: boolean('reflection_correct').notNull().default(false),
    commentText: text('comment_text'),
    aiCategory: text('ai_category'),
    aiSentiment: text('ai_sentiment'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_feedback_profile').on(t.profileId)]
);

// 23. Transparent adaptive learning recommendations (OpenAI or rule engine)
export const learningRecommendations = pgTable(
  'learning_recommendations',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    lessonId: integer('lesson_id')
      .references(() => lessons.id, { onDelete: 'cascade' })
      .notNull(),
    topicKey: text('topic_key').notNull(),
    source: text('source').notNull().default('rule_engine'), // 'rule_engine' | 'openai'
    rationaleText: text('rationale_text').notNull(),
    priorityScore: integer('priority_score').notNull().default(50),
    status: text('status').notNull().default('active'), // 'active' | 'completed' | 'dismissed'
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
  },
  (t) => [index('idx_recs_profile_status').on(t.profileId, t.status)]
);

// 24. AI usage & cost control ledger
export const aiUsageLedger = pgTable(
  'ai_usage_ledger',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'set null' }),
    featureName: text('feature_name').notNull(),
    modelName: text('model_name').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    estimatedCostUsd: real('estimated_cost_usd').notNull().default(0),
    usedFallback: boolean('used_fallback').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_ai_ledger_org_date').on(t.organisationId, t.createdAt)]
);

// 25. Multi-criteria verifiable certificates
export const certificates = pgTable(
  'certificates',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    enrolmentId: integer('enrolment_id')
      .references(() => enrolments.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    programmeId: integer('programme_id')
      .references(() => programmes.id)
      .notNull(),
    verificationCode: text('verification_code').notNull().unique(),
    holderDisplayName: text('holder_display_name').notNull(),
    programmeTitle: text('programme_title').notNull(),
    competencyLevel: text('competency_level').notNull(), // foundation | proficient | distinguished
    finalScorePct: integer('final_score_pct').notNull(),
    criteriaSnapshot: jsonb('criteria_snapshot')
      .$type<{
        requiredLessonsCompleted: number;
        requiredLessonsTotal: number;
        avgCheckpointScore: number;
        finalExamScore: number;
        reflectionsCompleted: number;
        reflectionsRequired: number;
      }>()
      .notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    renewalDueAt: timestamp('renewal_due_at').notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (t) => [index('idx_certs_profile').on(t.profileId)]
);

// 26. Email suppression controls (bounces, complaints, opt-outs)
export const suppressionRecords = pgTable(
  'suppression_records',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'cascade',
    }), // null = global suppression
    email: text('email').notNull(),
    reason: text('reason').notNull(), // hard_bounce | spam_complaint | manual_admin | user_opt_out | leave_of_absence
    note: text('note'),
    createdByProfileId: integer('created_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_suppression_email').on(t.organisationId, t.email)]
);

// 27. NDPA storage retention schedules per organisation
export const dataRetentionPolicies = pgTable('data_retention_policies', {
  organisationId: integer('organisation_id')
    .references(() => organisations.id, { onDelete: 'cascade' })
    .primaryKey(),
  simEventsDays: integer('sim_events_days').notNull().default(365),
  feedbackDays: integer('feedback_days').notNull().default(365),
  deliveryLogsDays: integer('delivery_logs_days').notNull().default(90),
  auditLogsDays: integer('audit_logs_days').notNull().default(730),
  autoAnonymiseRemovedMembers: boolean('auto_anonymise_removed_members')
    .notNull()
    .default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 28. Immutable audit logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }),
    actorProfileId: integer('actor_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    summary: text('summary').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_audit_org_date').on(t.organisationId, t.createdAt)]
);

// 29. Owner-generated activation codes for trusted CEOs (only SHA-256 hash stored)
export const ceoActivationCodes = pgTable(
  'ceo_activation_codes',
  {
    id: serial('id').primaryKey(),
    codeHash: text('code_hash').notNull().unique(),
    codeHint: text('code_hint').notNull(), // e.g. PS-CEO-••••-9P2X
    label: text('label').notNull().default('Trusted CEO Access'),
    organisationId: integer('organisation_id').references(() => organisations.id, {
      onDelete: 'set null',
    }), // optional pre-assigned workspace; null lets the CEO create their own isolated company workspace
    maxUses: integer('max_uses').notNull().default(1),
    usedCount: integer('used_count').notNull().default(0),
    status: text('status').notNull().default('active'), // 'active' | 'revoked'
    expiresAt: timestamp('expires_at'),
    createdByProfileId: integer('created_by_profile_id')
      .references(() => profiles.id)
      .notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_ceo_codes_status').on(t.status)]
);

// 30. Verified CEO Staff Emails access grants (activation code OR $10/mo Stripe subscription)
export const ceoAccessGrants = pgTable(
  'ceo_access_grants',
  {
    id: serial('id').primaryKey(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    grantSource: text('grant_source').notNull().default('activation_code'), // 'activation_code' | 'stripe_subscription'
    activationCodeId: integer('activation_code_id').references(() => ceoActivationCodes.id, {
      onDelete: 'set null',
    }),
    stripeCustomerId: text('stripe_customer_id'),
    stripeSubscriptionId: text('stripe_subscription_id'),
    stripeCheckoutSessionId: text('stripe_checkout_session_id').unique(),
    status: text('status').notNull().default('active'), // 'active' | 'revoked' | 'past_due'
    grantedAt: timestamp('granted_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_ceo_grant_profile_org').on(t.profileId, t.organisationId),
    index('idx_ceo_grant_profile_status').on(t.profileId, t.status),
  ]
);

// 31. Company Staff Email Directory (supports pre-signup phishing training + one-click opt-out)
export const staffContacts = pgTable(
  'staff_contacts',
  {
    id: serial('id').primaryKey(),
    organisationId: integer('organisation_id')
      .references(() => organisations.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    fullName: text('full_name'),
    department: text('department').notNull().default('General'),
    status: text('status').notNull().default('active'), // 'active' | 'paused' | 'opted_out'
    source: text('source').notNull().default('manual'), // 'manual' | 'bulk_paste' | 'csv'
    optOutToken: text('opt_out_token').notNull().unique(),
    permissionConfirmedAt: timestamp('permission_confirmed_at').defaultNow().notNull(),
    permissionConfirmedByProfileId: integer('permission_confirmed_by_profile_id')
      .references(() => profiles.id, { onDelete: 'set null' }),
    permissionSignerName: text('permission_signer_name').notNull(),
    linkedProfileId: integer('linked_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    addedByProfileId: integer('added_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    optedOutAt: timestamp('opted_out_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('uq_staff_contacts_org_email').on(t.organisationId, t.email),
    index('idx_staff_contacts_org_status').on(t.organisationId, t.status),
    index('idx_staff_contacts_email').on(t.email),
  ]
);
