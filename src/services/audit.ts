import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function recordAuditLog(params: {
  organisationId?: number | null;
  actorProfileId?: number | null;
  action: string;
  targetType: string;
  targetId?: string | number | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      organisationId: params.organisationId ?? null,
      actorProfileId: params.actorProfileId ?? null,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId !== undefined && params.targetId !== null ? String(params.targetId) : null,
      summary: params.summary.slice(0, 400),
      metadataJson: params.metadata ?? null,
    });
  } catch (error) {
    // Audit logging errors are logged server-side without crashing user flow unnecessarily
    console.error('Audit log write failed:', error);
  }
}
