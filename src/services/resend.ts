import type { SimulationBodyBlock } from '../db/schema.ts';

export function isResendConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
      process.env.RESEND_FROM_EMAIL?.trim()
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSafeSimulationEmailHtml(params: {
  senderDisplayName: string;
  subjectLine: string;
  bodyBlocks: SimulationBodyBlock[];
  safeEducationUrl: string;
  optOutUrl?: string;
}): { html: string; text: string } {
  const safeHref = escapeHtml(params.safeEducationUrl);
  const htmlParts: string[] = [];
  const textParts: string[] = [];

  for (const block of params.bodyBlocks) {
    if (block.type === 'cta') {
      htmlParts.push(
        `<p style="margin:24px 0;"><a href="${safeHref}" style="display:inline-block;background:#0F4C81;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">${escapeHtml(
          block.text
        )}</a></p>`
      );
      textParts.push(`${block.text}: ${params.safeEducationUrl}`);
    } else if (block.type === 'attachment_label') {
      htmlParts.push(
        `<p style="padding:10px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;font-family:monospace;font-size:13px;color:#334155;">${escapeHtml(
          block.text
        )}</p>`
      );
      textParts.push(block.text);
    } else if (block.type === 'meta') {
      htmlParts.push(
        `<p style="font-size:12px;color:#64748b;margin:12px 0;">${escapeHtml(block.text)}</p>`
      );
      textParts.push(block.text);
    } else {
      htmlParts.push(
        `<p style="font-size:15px;line-height:1.6;color:#0f172a;margin:12px 0;">${escapeHtml(
          block.text
        )}</p>`
      );
      textParts.push(block.text);
    }
  }

  const footerHtml = params.optOutUrl
    ? `<p style="max-width:580px;margin:14px auto 0;text-align:center;font-size:11px;color:#64748b;">Authorised workplace awareness message · <a href="${escapeHtml(
        params.optOutUrl
      )}" style="color:#475569;text-decoration:underline;">Stop future practice emails</a></p>`
    : '';
  const footerText = params.optOutUrl
    ? `\n\n---\nStop future practice emails: ${params.optOutUrl}`
    : '';

  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;padding:24px;margin:0;"><div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:28px;">${htmlParts.join(
    ''
  )}</div>${footerHtml}</body></html>`;

  return { html, text: textParts.join('\n\n') + footerText };
}

export async function sendViaResend(params: {
  to: string;
  subject: string;
  senderDisplayName: string;
  bodyBlocks: SimulationBodyBlock[];
  safeEducationUrl: string;
  optOutUrl?: string;
  idempotencyKey: string;
  campaignId: number;
  recipientId: number;
}): Promise<{ ok: true; messageId: string } | { ok: false; retryable: boolean; error: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !fromEmail) {
    return {
      ok: false,
      retryable: false,
      error: 'Resend API credentials (RESEND_API_KEY / RESEND_FROM_EMAIL) are not configured on the server.',
    };
  }

  const { html, text } = buildSafeSimulationEmailHtml({
    senderDisplayName: params.senderDisplayName,
    subjectLine: params.subject,
    bodyBlocks: params.bodyBlocks,
    safeEducationUrl: params.safeEducationUrl,
    optOutUrl: params.optOutUrl,
  });

  const safeFromName = params.senderDisplayName.replace(/[\r\n<>"]/g, '').slice(0, 60);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': params.idempotencyKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        from: `${safeFromName} <${fromEmail}>`,
        to: [params.to],
        subject: params.subject,
        html,
        text,
        headers: {
          'X-PhishShield-Exercise': 'authorised-awareness-simulation',
          ...(params.optOutUrl ? { 'List-Unsubscribe': `<${params.optOutUrl}>` } : {}),
        },
        tags: [
          { name: 'campaign_id', value: String(params.campaignId) },
          { name: 'recipient_id', value: String(params.recipientId) },
        ],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { id?: string };
      return { ok: true, messageId: data.id ?? `resend_${Date.now()}` };
    }

    const errText = await res.text().catch(() => '');
    const retryable = res.status === 429 || res.status >= 500;
    return {
      ok: false,
      retryable,
      error: `Resend HTTP ${res.status}: ${errText.slice(0, 180)}`,
    };
  } catch (error) {
    return {
      ok: false,
      retryable: true,
      error: error instanceof Error ? error.message : 'Network error calling Resend.',
    };
  } finally {
    clearTimeout(timer);
  }
}
