import crypto from 'node:crypto';

export const CEO_MONTHLY_PRICE_USD = 10;
export const CEO_MONTHLY_PRICE_CENTS = 1000;

export function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
  return key.startsWith('sk_') && key.length > 16;
}

export interface StripeCheckoutSessionResult {
  id: string;
  url: string | null;
  payment_status?: string;
  status?: string;
  customer?: string | null;
  subscription?: string | null;
  metadata?: Record<string, string>;
}

export async function createCeoCheckoutSession(params: {
  baseUrl: string;
  profileId: number;
  email: string;
  companyName: string;
  primaryDomain: string;
}): Promise<
  | { ok: true; sessionId: string; checkoutUrl: string }
  | { ok: false; status: number; error: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey || !secretKey.startsWith('sk_')) {
    return {
      ok: false,
      status: 503,
      error:
        'Online payment ($10/month) is waiting for developers to add. Please use an activation code from the site owner to unlock access right now.',
    };
  }

  const cleanBase = params.baseUrl.replace(/\/$/, '');
  const priceId = process.env.STRIPE_CEO_PRICE_ID?.trim();
  const body = new URLSearchParams();
  body.set('mode', 'subscription');
  body.set(
    'success_url',
    `${cleanBase}/ceo/staff?checkout=success&session_id={CHECKOUT_SESSION_ID}`
  );
  body.set('cancel_url', `${cleanBase}/ceo/staff?checkout=cancelled`);
  body.set('customer_email', params.email);
  body.set('client_reference_id', String(params.profileId));
  body.set('metadata[profileId]', String(params.profileId));
  body.set('metadata[companyName]', params.companyName.slice(0, 100));
  body.set('metadata[primaryDomain]', params.primaryDomain.slice(0, 120));
  body.set('metadata[product]', 'phishshield_ceo_staff_emails');

  if (priceId && priceId.startsWith('price_')) {
    body.set('line_items[0][price]', priceId);
    body.set('line_items[0][quantity]', '1');
  } else {
    body.set('line_items[0][price_data][currency]', 'usd');
    body.set('line_items[0][price_data][unit_amount]', String(CEO_MONTHLY_PRICE_CENTS));
    body.set('line_items[0][price_data][recurring][interval]', 'month');
    body.set(
      'line_items[0][price_data][product_data][name]',
      'PhishShield CEO Staff Emails'
    );
    body.set(
      'line_items[0][price_data][product_data][description]',
      'Dedicated company staff email directory and pre-signup phishing awareness training.'
    );
    body.set('line_items[0][quantity]', '1');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    const data = (await res.json()) as StripeCheckoutSessionResult & {
      error?: { message?: string };
    };
    if (!res.ok || !data.url || !data.id) {
      return {
        ok: false,
        status: 502,
        error: data.error?.message || 'Unable to start payment checkout right now.',
      };
    }

    return { ok: true, sessionId: data.id, checkoutUrl: data.url };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      error: error instanceof Error ? error.message : 'Unable to reach payment provider.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function retrieveCheckoutSession(
  sessionId: string
): Promise<
  | { ok: true; session: StripeCheckoutSessionResult }
  | { ok: false; error: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey || !secretKey.startsWith('sk_')) {
    return { ok: false, error: 'Payment verification is not configured.' };
  }
  if (!/^cs_(test|live)_[a-zA-Z0-9]+$/.test(sessionId)) {
    return { ok: false, error: 'Invalid checkout session identifier.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: controller.signal,
      }
    );
    const data = (await res.json()) as StripeCheckoutSessionResult & {
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, error: data.error?.message || 'Could not verify payment session.' };
    }
    return { ok: true, session: data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Unable to verify payment session.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  toleranceSeconds = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const sigParts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!timestampPart || sigParts.length === 0) return false;

  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > toleranceSeconds) return false;

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const candidate of sigParts) {
    if (!/^[0-9a-f]+$/i.test(candidate) || candidate.length !== expected.length) continue;
    const candBuf = Buffer.from(candidate, 'hex');
    if (crypto.timingSafeEqual(expectedBuf, candBuf)) {
      return true;
    }
  }
  return false;
}
