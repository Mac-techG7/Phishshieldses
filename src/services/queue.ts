import { and, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  campaigns,
  campaignJobs,
  campaignRecipients,
  emailDeliveryEvents,
  memberships,
  organisations,
  profiles,
  simulationEvents,
  simulationTemplates,
  staffContacts,
  suppressionRecords,
} from '../db/schema.ts';
import {
  buildCampaignJobIdempotencyKey,
  calculateBackoffDelayMs,
  generateOpaqueToken,
} from '../domain/rules.ts';
import { sendViaResend } from './resend.ts';

const MAX_BATCH_PER_TICK = 20;

export interface EligibleCampaignRecipient {
  profileId: number | null;
  staffContactId: number | null;
  email: string;
  displayName: string;
  department: string;
  role: string;
  optOutToken: string | null;
}

export async function getEligibleCampaignMembers(
  organisationId: number,
  targetDepartment: string | null
) {
  const memberRows = await db
    .select({
      profileId: profiles.id,
      email: profiles.email,
      displayName: profiles.displayName,
      department: memberships.department,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(profiles, eq(memberships.profileId, profiles.id))
    .where(
      and(
        eq(memberships.organisationId, organisationId),
        eq(memberships.status, 'active'),
        eq(profiles.status, 'active'),
        ...(targetDepartment ? [eq(memberships.department, targetDepartment)] : [])
      )
    );

  const staffRows = await db
    .select({
      id: staffContacts.id,
      email: staffContacts.email,
      fullName: staffContacts.fullName,
      department: staffContacts.department,
      optOutToken: staffContacts.optOutToken,
      linkedProfileId: staffContacts.linkedProfileId,
    })
    .from(staffContacts)
    .where(
      and(
        eq(staffContacts.organisationId, organisationId),
        eq(staffContacts.status, 'active'),
        ...(targetDepartment ? [eq(staffContacts.department, targetDepartment)] : [])
      )
    );

  const byEmail = new Map<string, EligibleCampaignRecipient>();
  for (const m of memberRows) {
    const key = m.email.toLowerCase();
    byEmail.set(key, {
      profileId: m.profileId,
      staffContactId: null,
      email: key,
      displayName: m.displayName,
      department: m.department,
      role: m.role,
      optOutToken: null,
    });
  }

  let staffContactOnlyCount = 0;
  for (const s of staffRows) {
    const key = s.email.toLowerCase();
    const existing = byEmail.get(key);
    if (existing) {
      existing.staffContactId = s.id;
      existing.optOutToken = s.optOutToken;
    } else {
      staffContactOnlyCount += 1;
      byEmail.set(key, {
        profileId: s.linkedProfileId ?? null,
        staffContactId: s.id,
        email: key,
        displayName: s.fullName || key.split('@')[0] || 'Staff member',
        department: s.department,
        role: 'staff_contact',
        optOutToken: s.optOutToken,
      });
    }
  }

  const allRecipients = Array.from(byEmail.values());

  const suppressions = await db
    .select({ email: suppressionRecords.email })
    .from(suppressionRecords)
    .where(
      or(
        eq(suppressionRecords.organisationId, organisationId),
        sql`${suppressionRecords.organisationId} is null`
      )
    );

  const suppressedSet = new Set(suppressions.map((s) => s.email.toLowerCase()));

  const eligible = allRecipients.filter((m) => !suppressedSet.has(m.email.toLowerCase()));
  const suppressed = allRecipients.filter((m) => suppressedSet.has(m.email.toLowerCase()));

  return {
    eligible,
    suppressed,
    totalMatched: allRecipients.length,
    memberCount: memberRows.length,
    staffContactOnlyCount,
  };
}

async function findExistingCampaignRecipient(
  campaignId: number,
  entry: Pick<EligibleCampaignRecipient, 'profileId' | 'staffContactId' | 'email'>
) {
  const matchConditions = [];
  if (entry.profileId !== null) {
    matchConditions.push(eq(campaignRecipients.profileId, entry.profileId));
  }
  if (entry.staffContactId !== null) {
    matchConditions.push(eq(campaignRecipients.staffContactId, entry.staffContactId));
  }
  matchConditions.push(eq(campaignRecipients.recipientEmail, entry.email.toLowerCase()));

  const [existing] = await db
    .select()
    .from(campaignRecipients)
    .where(and(eq(campaignRecipients.campaignId, campaignId), or(...matchConditions)))
    .limit(1);

  return existing ?? null;
}

export async function enqueueCampaignJobs(params: {
  organisationId: number;
  campaignId: number;
  baseUrl: string;
}): Promise<{ enqueued: number; suppressed: number; processed: number }> {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.id, params.campaignId), eq(campaigns.organisationId, params.organisationId)));

  if (!campaign) {
    throw new Error('Campaign not found.');
  }

  const { eligible, suppressed } = await getEligibleCampaignMembers(
    params.organisationId,
    campaign.targetDepartment
  );

  // Record suppressed recipients explicitly for audit transparency
  for (const s of suppressed) {
    const existing = await findExistingCampaignRecipient(campaign.id, s);
    if (!existing) {
      await db.insert(campaignRecipients).values({
        campaignId: campaign.id,
        organisationId: campaign.organisationId,
        templateId: campaign.templateId,
        profileId: s.profileId,
        staffContactId: s.staffContactId,
        recipientEmail: s.email.toLowerCase(),
        recipientName: s.displayName,
        recipientDepartment: s.department,
        simToken: generateOpaqueToken(),
        deliveryChannel: campaign.channel,
        deliveryStatus: 'suppressed',
      });
    }
  }

  let enqueued = 0;
  for (const m of eligible) {
    const baseChannels =
      campaign.channel === 'both'
        ? ['in_app_simulator', 'email_resend']
        : [campaign.channel];

    // Pre-signup workers have no in-app Practice Inbox yet; only send via real email channel
    const channels =
      m.profileId === null
        ? baseChannels.filter((ch) => ch === 'email_resend')
        : baseChannels;

    let recipient = await findExistingCampaignRecipient(campaign.id, m);
    if (!recipient) {
      [recipient] = await db
        .insert(campaignRecipients)
        .values({
          campaignId: campaign.id,
          organisationId: campaign.organisationId,
          templateId: campaign.templateId,
          profileId: m.profileId,
          staffContactId: m.staffContactId,
          recipientEmail: m.email.toLowerCase(),
          recipientName: m.displayName,
          recipientDepartment: m.department,
          simToken: generateOpaqueToken(),
          deliveryChannel: channels.length === 1 ? channels[0] : campaign.channel,
          deliveryStatus: channels.length === 0 ? 'pending' : 'queued',
        })
        .returning();
    }

    for (const ch of channels) {
      const idempotencyKey = buildCampaignJobIdempotencyKey(campaign.id, recipient.id, ch);
      const inserted = await db
        .insert(campaignJobs)
        .values({
          organisationId: campaign.organisationId,
          campaignId: campaign.id,
          recipientId: recipient.id,
          idempotencyKey,
          channel: ch,
          status: 'queued',
          nextAttemptAt: campaign.scheduledFor ?? new Date(),
        })
        .onConflictDoNothing({ target: campaignJobs.idempotencyKey })
        .returning({ id: campaignJobs.id });
      if (inserted.length > 0) enqueued += 1;
    }
  }

  await db
    .update(campaigns)
    .set({ status: 'sending', updatedAt: new Date() })
    .where(eq(campaigns.id, campaign.id));

  const processed = await processDueCampaignJobs({
    organisationId: params.organisationId,
    campaignId: campaign.id,
    baseUrl: params.baseUrl,
  });

  return { enqueued, suppressed: suppressed.length, processed };
}

export async function processDueCampaignJobs(params: {
  organisationId: number;
  campaignId?: number;
  baseUrl: string;
}): Promise<number> {
  const now = new Date();
  const dueJobs = await db
    .select()
    .from(campaignJobs)
    .where(
      and(
        eq(campaignJobs.organisationId, params.organisationId),
        ...(params.campaignId ? [eq(campaignJobs.campaignId, params.campaignId)] : []),
        inArray(campaignJobs.status, ['queued', 'retry_scheduled']),
        lte(campaignJobs.nextAttemptAt, now)
      )
    )
    .limit(MAX_BATCH_PER_TICK);

  if (dueJobs.length === 0) return 0;

  const [org] = await db
    .select({ dailyEmailCap: organisations.dailyEmailCap })
    .from(organisations)
    .where(eq(organisations.id, params.organisationId));
  const dailyCap = org?.dailyEmailCap ?? 95;

  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const [sentTodayRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(emailDeliveryEvents)
    .where(
      and(
        eq(emailDeliveryEvents.organisationId, params.organisationId),
        eq(emailDeliveryEvents.provider, 'resend'),
        eq(emailDeliveryEvents.eventType, 'sent'),
        gte(emailDeliveryEvents.occurredAt, dayStart)
      )
    );
  let sentToday = Number(sentTodayRow?.count ?? 0);

  let processed = 0;

  for (const job of dueJobs) {
    // Re-check suppression right before dispatch
    const [recipient] = await db
      .select()
      .from(campaignRecipients)
      .where(eq(campaignRecipients.id, job.recipientId));
    if (!recipient) continue;

    let recipientEmail = recipient.recipientEmail?.trim().toLowerCase() || '';
    if (recipient.profileId !== null) {
      const [profile] = await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.id, recipient.profileId));
      if (profile?.email) recipientEmail = profile.email.toLowerCase();
    }

    let optOutToken: string | null = null;
    if (recipient.staffContactId !== null) {
      const [staffRow] = await db
        .select({ email: staffContacts.email, optOutToken: staffContacts.optOutToken })
        .from(staffContacts)
        .where(eq(staffContacts.id, recipient.staffContactId))
        .limit(1);
      if (staffRow) {
        if (!recipientEmail) recipientEmail = staffRow.email.toLowerCase();
        optOutToken = staffRow.optOutToken;
      }
    } else if (recipientEmail) {
      const [staffRow] = await db
        .select({ optOutToken: staffContacts.optOutToken })
        .from(staffContacts)
        .where(
          and(
            eq(staffContacts.organisationId, job.organisationId),
            eq(staffContacts.email, recipientEmail)
          )
        )
        .limit(1);
      if (staffRow) optOutToken = staffRow.optOutToken;
    }

    if (!recipientEmail) continue;

    const [suppressed] = await db
      .select({ id: suppressionRecords.id })
      .from(suppressionRecords)
      .where(
        and(
          eq(suppressionRecords.email, recipientEmail),
          or(
            eq(suppressionRecords.organisationId, job.organisationId),
            sql`${suppressionRecords.organisationId} is null`
          )
        )
      );

    if (suppressed) {
      await db
        .update(campaignJobs)
        .set({ status: 'cancelled', lastError: 'Recipient on suppression list.', updatedAt: new Date() })
        .where(eq(campaignJobs.id, job.id));
      await db
        .update(campaignRecipients)
        .set({ deliveryStatus: 'suppressed' })
        .where(eq(campaignRecipients.id, recipient.id));
      continue;
    }

    const [template] = await db
      .select()
      .from(simulationTemplates)
      .where(eq(simulationTemplates.id, recipient.templateId));
    if (!template) continue;

    processed += 1;

    if (job.channel === 'in_app_simulator') {
      if (recipient.profileId === null) {
        await db
          .update(campaignJobs)
          .set({
            status: 'cancelled',
            lastError: 'Worker has not signed up yet; in-app inbox requires an account.',
            updatedAt: new Date(),
          })
          .where(eq(campaignJobs.id, job.id));
        continue;
      }

      await db
        .update(campaignJobs)
        .set({
          status: 'succeeded',
          attemptCount: job.attemptCount + 1,
          providerMessageId: `inapp_${job.id}`,
          updatedAt: new Date(),
        })
        .where(eq(campaignJobs.id, job.id));

      await db
        .update(campaignRecipients)
        .set({ deliveryStatus: 'delivered', dispatchedAt: new Date() })
        .where(eq(campaignRecipients.id, recipient.id));

      await db
        .insert(emailDeliveryEvents)
        .values({
          organisationId: job.organisationId,
          campaignId: job.campaignId,
          recipientId: recipient.id,
          provider: 'in_app',
          providerEventId: `inapp_deliv_${job.id}`,
          eventType: 'delivered',
          detail: 'Delivered safely to PhishShield In-App Inbox Simulator.',
        })
        .onConflictDoNothing({ target: emailDeliveryEvents.providerEventId });

      await db.insert(simulationEvents).values({
        campaignId: job.campaignId,
        recipientId: recipient.id,
        organisationId: job.organisationId,
        profileId: recipient.profileId,
        staffContactId: recipient.staffContactId,
        eventType: 'dispatched',
      });
      continue;
    }

    // Resend email channel with daily quota protection
    if (sentToday >= dailyCap) {
      const tomorrow = new Date(dayStart.getTime() + 86_400_000 + 60_000);
      await db
        .update(campaignJobs)
        .set({
          status: 'retry_scheduled',
          nextAttemptAt: tomorrow,
          lastError: `Daily email cap (${dailyCap}/day) reached; deferred until after midnight UTC.`,
          updatedAt: new Date(),
        })
        .where(eq(campaignJobs.id, job.id));
      continue;
    }

    const cleanBaseUrl = params.baseUrl.replace(/\/$/, '');
    const safeUrl = `${cleanBaseUrl}/sim/${recipient.simToken}`;
    const optOutUrl = optOutToken ? `${cleanBaseUrl}/opt-out/${optOutToken}` : undefined;
    const result = await sendViaResend({
      to: recipientEmail,
      subject: template.subjectLine,
      senderDisplayName: template.senderDisplayName,
      bodyBlocks: template.bodyBlocks,
      safeEducationUrl: safeUrl,
      optOutUrl,
      idempotencyKey: job.idempotencyKey,
      campaignId: job.campaignId,
      recipientId: recipient.id,
    });

    const nextAttempts = job.attemptCount + 1;
    if (result.ok) {
      sentToday += 1;
      await db
        .update(campaignJobs)
        .set({
          status: 'succeeded',
          attemptCount: nextAttempts,
          providerMessageId: result.messageId,
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(campaignJobs.id, job.id));

      await db
        .update(campaignRecipients)
        .set({ deliveryStatus: 'sent', dispatchedAt: new Date() })
        .where(eq(campaignRecipients.id, recipient.id));

      await db
        .insert(emailDeliveryEvents)
        .values({
          organisationId: job.organisationId,
          campaignId: job.campaignId,
          recipientId: recipient.id,
          provider: 'resend',
          providerEventId: `resend_sent_${result.messageId}`,
          eventType: 'sent',
          detail: 'Accepted by Resend API.',
        })
        .onConflictDoNothing({ target: emailDeliveryEvents.providerEventId });

      await db.insert(simulationEvents).values({
        campaignId: job.campaignId,
        recipientId: recipient.id,
        organisationId: job.organisationId,
        profileId: recipient.profileId,
        staffContactId: recipient.staffContactId,
        eventType: 'dispatched',
      });
    } else if (result.retryable && nextAttempts < job.maxAttempts) {
      const delayMs = calculateBackoffDelayMs(nextAttempts - 1);
      await db
        .update(campaignJobs)
        .set({
          status: 'retry_scheduled',
          attemptCount: nextAttempts,
          nextAttemptAt: new Date(Date.now() + delayMs),
          lastError: result.error,
          updatedAt: new Date(),
        })
        .where(eq(campaignJobs.id, job.id));
    } else {
      await db
        .update(campaignJobs)
        .set({
          status: 'dead_letter',
          attemptCount: nextAttempts,
          lastError: result.error,
          updatedAt: new Date(),
        })
        .where(eq(campaignJobs.id, job.id));

      await db
        .update(campaignRecipients)
        .set({ deliveryStatus: 'failed' })
        .where(eq(campaignRecipients.id, recipient.id));
    }
  }

  // Update campaign completion status when no queued/retry jobs remain
  const touchedCampaignIds = Array.from(new Set(dueJobs.map((j) => j.campaignId)));
  for (const cid of touchedCampaignIds) {
    const [pendingRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(campaignJobs)
      .where(
        and(
          eq(campaignJobs.campaignId, cid),
          inArray(campaignJobs.status, ['queued', 'processing', 'retry_scheduled'])
        )
      );
    if (Number(pendingRow?.count ?? 0) === 0) {
      await db
        .update(campaigns)
        .set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(campaigns.id, cid), eq(campaigns.status, 'sending')));
    }
  }

  return processed;
}
