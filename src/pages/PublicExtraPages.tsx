import React, { useEffect, useState } from 'react';
import { ArrowRight, Award, CheckCircle2, Lock, Search, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { formatShortDate, InlineAlert, StatusText } from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { useRouter, Link } from '../lib/router';
import { BrandLogo } from '../components/BrandLogo';
import { isSafeInternalRedirect } from '../domain/access';

export function VerifyCertificatePage({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    verified: boolean;
    status: string;
    disclaimer: string;
    certificate: {
      verificationCode: string;
      holderDisplayName: string;
      programmeTitle: string;
      competencyLevel: string;
      finalScorePct: number;
      issuedAt: string;
      renewalDueAt: string;
      criteriaSnapshot: {
        requiredLessonsCompleted: number;
        requiredLessonsTotal: number;
        avgCheckpointScore: number;
        finalExamScore: number;
        reflectionsCompleted: number;
        reflectionsRequired: number;
      };
    };
  } | null>(null);

  const runLookup = async (target: string) => {
    const clean = target.trim().toUpperCase();
    if (!clean) {
      setError('Please enter a certificate code.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`/api/v1/certificates/verify/${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'We could not find a certificate with that code.');
      setResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check certificate right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) runLookup(initialCode);
  }, [initialCode]);

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14">
        <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
          Public Certificate Check
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Check a PhishShield certificate
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Type the code printed on a learner’s certificate (for example,
          <span className="font-mono mx-1 text-slate-800 dark:text-slate-200">
            PS-2026-8F4K-92M1
          </span>
          ) to confirm that they genuinely completed the training.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLookup(code);
          }}
          className="mt-6 flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="cert-code-input" className="sr-only">
            Certificate code
          </label>
          <input
            id="cert-code-input"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="PS-2026-XXXX-XXXX"
            className="flex-1 px-4 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-white focus:border-[#0F4C81] dark:focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="ps-btn-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Checking...' : 'Check Now'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-6">
            <InlineAlert tone="error" message={error} />
          </div>
        )}

        {result && (
          <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-8 space-y-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-[#0F4C81]/10 dark:bg-sky-400/15 border border-[#0F4C81]/25 dark:border-sky-400/30 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-7 h-7 text-[#0F4C81] dark:text-sky-400" />
                </div>
                <div>
                  <StatusText
                    tone={
                      result.status === 'active'
                        ? 'positive'
                        : result.status === 'renewal_due'
                        ? 'caution'
                        : 'error'
                    }
                    label={
                      result.status === 'active'
                        ? 'Verified active certificate'
                        : result.status === 'renewal_due'
                        ? 'Verified · Time for a refresher'
                        : 'Cancelled certificate'
                    }
                  />
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {result.certificate.holderDisplayName}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {result.certificate.programmeTitle}
                  </p>
                </div>
              </div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {result.certificate.verificationCode}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Level</p>
                <p className="mt-1 font-semibold capitalize text-slate-900 dark:text-white">
                  {result.certificate.competencyLevel}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Final quiz score</p>
                <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {result.certificate.finalScorePct}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Date earned</p>
                <p className="mt-1 font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatShortDate(result.certificate.issuedAt)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Next refresher</p>
                <p className="mt-1 font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatShortDate(result.certificate.renewalDueAt)}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                What was completed
              </p>
              <p className="font-mono tabular-nums">
                Lessons: {result.certificate.criteriaSnapshot.requiredLessonsCompleted}/
                {result.certificate.criteriaSnapshot.requiredLessonsTotal} · Average quiz:{' '}
                {result.certificate.criteriaSnapshot.avgCheckpointScore}% · Practice checks:{' '}
                {result.certificate.criteriaSnapshot.reflectionsCompleted}/
                {result.certificate.criteriaSnapshot.reflectionsRequired}
              </p>
              <p className="pt-2 leading-relaxed">{result.disclaimer}</p>
            </div>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

export function PrivacyCharterPage() {
  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 space-y-8">
        <div>
          <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            Safety, Privacy & Responsible Use
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Our safety and privacy promise
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            A phishing practice service must never become a scam tool. PhishShield is built only for
            teaching people how to stay safe—with clear rules that protect every learner and
            organisation.
          </p>
        </div>

        <div className="space-y-4">
          {[
            {
              title: '1. We never ask for or save real passwords',
              body: 'Every practice email is automatically checked before it can be approved. Password boxes, bank codes, and links to outside websites are blocked. Clicking a practice link always opens a safe PhishShield teaching page right away.',
            },
            {
              title: '2. Written permission is required first',
              body: 'Schools and businesses can only send practice tests after an authorised leader adds signed permission showing who is included and which email domains are approved. Every approval is saved in a permanent safety log.',
            },
            {
              title: '3. Learning, never punishment',
              body: 'When someone clicks a practice link, they see calm, helpful tips explaining what warning signs to spot next time. Reports focus on group progress and improvement over time—never shaming individuals.',
            },
            {
              title: '4. We only collect what is needed',
              body: 'We store only basic progress records (lessons finished, quiz scores, and practice results). Small groups of fewer than 5 people are hidden inside summary reports so individuals stay private.',
            },
            {
              title: '5. You stay in control of your information',
              body: 'You can turn off practice emails, download a copy of your personal training record, or request that your account data be deleted anytime from Settings. Organisations set how long old records are kept, and follow Nigerian data-protection rules with proper review before full launch.',
            },
          ].map((sec) => (
            <section
              key={sec.title}
              className="ps-card-interactive rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-2"
            >
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                <span>{sec.title}</span>
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {sec.body}
              </p>
            </section>
          ))}
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <Link
            to="/sim/preview"
            className="ps-btn-primary group inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950"
          >
            <span>See a safe practice example</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
          <Link
            to="/"
            className="ps-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          >
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

export function SignInPage({ redirectTo = '/learn' }: { redirectTo?: string }) {
  const { firebaseUser, signInWithGoogle, authError, loading } = useAuth();
  const { search, navigate } = useRouter();
  const [busy, setBusy] = useState(false);

  const requestedNext = new URLSearchParams(search).get('next');
  const destination = isSafeInternalRedirect(requestedNext) ? requestedNext : redirectTo;
  const isAdminDestination =
    destination === '/platform' ||
    destination === '/admin' ||
    destination.startsWith('/admin/');
  const isCeoDestination = destination === '/ceo' || destination.startsWith('/ceo/');

  useEffect(() => {
    if (!loading && firebaseUser) {
      navigate(destination, true);
    }
  }, [firebaseUser, loading, navigate, destination]);

  const handleGoogle = async () => {
    setBusy(true);
    const ok = await signInWithGoogle();
    setBusy(false);
    if (ok) navigate(destination, true);
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-16 sm:py-24">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-7 sm:p-8 space-y-6 shadow-xs">
          <div className="text-center">
            <BrandLogo size="lg" align="center" />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {isAdminDestination
                ? 'Owner Admin Sign In'
                : isCeoDestination
                  ? 'Sign in for CEO Staff Emails'
                  : 'Sign in to PhishShield'}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAdminDestination
                ? 'This admin area is private. Sign in with the owner Google account to continue.'
                : isCeoDestination
                  ? 'Sign in with Google to enter an activation code, subscribe ($10/month), or manage your company staff emails.'
                  : 'Open your study plan, safe practice inbox, and completion certificates.'}
            </p>
          </div>

          {authError && <InlineAlert tone="error" message={authError} />}

          <button
            type="button"
            disabled={busy || loading}
            onClick={handleGoogle}
            className="ps-btn-primary group w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-60 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 cursor-pointer"
          >
            <span>{busy ? 'Opening Google sign-in...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                First time here? You will review a clear welcome notice before any practice
                exercises begin.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Award className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
              <span>
                Want to check someone’s certificate?{' '}
                <Link to="/verify" className="text-[#0F4C81] dark:text-sky-400 font-medium hover:underline">
                  Verify it here
                </Link>
                .
              </span>
            </p>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

export function InviteAcceptPage({ token }: { token: string }) {
  const { firebaseUser, signInWithGoogle, apiFetch, refreshMe } = useAuth();
  const { navigate } = useRouter();
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    if (!acknowledged) {
      setError('Please tick the box to confirm you understand the training programme.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
      });
      await refreshMe();
      navigate('/learn', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-7 space-y-5 shadow-xs">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            You’re invited to join PhishShield
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Your school or organisation has invited you to join their phishing awareness programme.
            Safe practice messages may be sent from time to time to help you build strong checking
            habits. PhishShield never asks for or saves real passwords.
          </p>

          {error && <InlineAlert tone="error" message={error} />}

          {!firebaseUser ? (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="ps-btn-primary w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
            >
              Sign in with Google to join
            </button>
          ) : (
            <>
              <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="mt-1 accent-[#0F4C81]"
                />
                <span>
                  I understand I am joining this awareness programme and that safe, approved
                  practice emails may be sent without warning me about every example in advance.
                </span>
              </label>
              <button
                type="button"
                disabled={busy || !acknowledged}
                onClick={handleAccept}
                className="ps-btn-primary w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
              >
                {busy ? 'Joining team...' : 'Accept & Open Portal'}
              </button>
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

export function OptOutPage({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{
    organisationName: string;
    alreadyOptedOut: boolean;
    optedOutAt: string | null;
  } | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/v1/opt-out/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'This opt-out link is invalid or has expired.');
        if (active) {
          setInfo(json);
          if (json.alreadyOptedOut) setConfirmed(true);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to check this opt-out link.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleConfirmOptOut = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/opt-out/${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Unable to save your preference right now.');
      setConfirmed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete opt-out.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-16 sm:py-24">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-7 sm:p-8 space-y-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Practice Email Preference</span>
          </div>

          {loading ? (
            <div className="space-y-2 py-4">
              <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-4 w-full rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : error && !info ? (
            <>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                We couldn’t find that link
              </h1>
              <InlineAlert tone="error" message={error} />
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                If you received a practice email and want to stop future messages, use the link at
                the bottom of the latest email or sign in to turn them off in Settings &amp; Privacy.
              </p>
              <div className="pt-2">
                <Link
                  to="/"
                  className="ps-btn-secondary inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                >
                  Back to PhishShield home
                </Link>
              </div>
            </>
          ) : confirmed ? (
            <>
              <div className="w-11 h-11 rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Practice emails turned off
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                You will no longer receive phishing awareness practice emails from{' '}
                <strong className="text-slate-900 dark:text-white">
                  {info?.organisationName || 'this organisation'}
                </strong>
                . Any queued practice messages have been cancelled automatically.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                For your privacy, we never display your email address on this page.
              </p>
              <div className="pt-2">
                <Link
                  to="/"
                  className="ps-btn-secondary inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                >
                  Back to PhishShield home
                </Link>
              </div>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Stop future practice emails?
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Confirm below to stop receiving automated phishing awareness practice emails sent
                through PhishShield by{' '}
                <strong className="text-slate-900 dark:text-white">
                  {info?.organisationName || 'your organisation'}
                </strong>
                . You can still browse free awareness lessons anytime.
              </p>

              {error && <InlineAlert tone="error" message={error} />}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmOptOut}
                  className="ps-btn-primary flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:text-slate-950 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Updating preference...' : 'Stop future practice emails'}
                </button>
                <Link
                  to="/"
                  className="ps-btn-secondary inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Keep emails on
                </Link>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                For your privacy, your email address is kept hidden on this public page.
              </p>
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

