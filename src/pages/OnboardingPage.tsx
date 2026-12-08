import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, ShieldCheck, User } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { InlineAlert, SkeletonRows } from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { useRouter } from '../lib/router';

interface PublicProgramme {
  id: number;
  slug: string;
  title: string;
  description: string;
  durationDays: number;
  requiredLessonsCount: number;
  requiredSimReflections: number;
  minAssessmentScore: number;
}

export function OnboardingPage() {
  const { profile, apiFetch, refreshMe } = useAuth();
  const { navigate } = useRouter();

  const [programmes, setProgrammes] = useState<PublicProgramme[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [accountType, setAccountType] = useState<'individual' | 'organisation'>('individual');
  const [organisationName, setOrganisationName] = useState('');
  const [primaryDomain, setPrimaryDomain] = useState(
    profile?.email?.split('@')[1] || ''
  );
  const [programmeId, setProgrammeId] = useState<number | ''>('');
  const [useCustomDuration, setUseCustomDuration] = useState(false);
  const [customDurationDays, setCustomDurationDays] = useState('45');
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.displayName && !displayName) {
      setDisplayName(profile.displayName);
    }
  }, [profile?.displayName, displayName]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/public/catalog')
      .then((r) => r.json())
      .then((d: { programmes?: PublicProgramme[] }) => {
        if (cancelled) return;
        const list = d.programmes ?? [];
        setProgrammes(list);
        if (list.length > 0) setProgrammeId(list[0].id);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (displayName.trim().length < 2) {
      setError('Please enter a display name with at least 2 characters.');
      return;
    }
    if (accountType === 'organisation' && organisationName.trim().length < 2) {
      setError('Please enter your organisation name.');
      return;
    }
    if (!acknowledged) {
      setError('Please acknowledge the informed participation disclosure to continue.');
      return;
    }

    const customNum = useCustomDuration ? Number(customDurationDays) : undefined;
    if (useCustomDuration && (!Number.isInteger(customNum) || (customNum ?? 0) < 7 || (customNum ?? 0) > 365)) {
      setError('Custom duration must be a whole number between 7 and 365 days.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ organisationId: number | null }>('/api/v1/me/enrol', {
        method: 'POST',
        body: JSON.stringify({
          displayName: displayName.trim(),
          accountType,
          acknowledgedParticipation: true,
          ...(programmeId ? { programmeId: Number(programmeId) } : {}),
          ...(customNum ? { customDurationDays: customNum } : {}),
          ...(accountType === 'organisation'
            ? {
                organisationName: organisationName.trim(),
                primaryDomain: primaryDomain.trim() || undefined,
              }
            : {}),
        }),
      });
      await refreshMe();
      if (accountType === 'organisation' && res.organisationId) {
        navigate('/admin', true);
      } else {
        navigate('/learn', true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save enrolment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            Quick Account Setup
          </p>
          <h1
            className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Set up your learning account
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Pick how you will use PhishShield and read our short safety notice before starting your
            lessons or practice emails.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-6"
        >
          {error && <InlineAlert tone="error" message={error} />}

          {/* Display name */}
          <div>
            <label
              htmlFor="enrol-display-name"
              className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
            >
              Your name (appears on earned certificates)
            </label>
            <input
              id="enrol-display-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Adaeze Okafor"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30 dark:focus:ring-sky-400/30"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Signed in as {profile?.email}
            </p>
          </div>

          {/* Account type (only the site owner can create organisation workspaces) */}
          {profile?.isPlatformAdmin && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">
              Account type
            </legend>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAccountType('individual')}
                className={`text-left p-4 rounded-md border transition-colors cursor-pointer ${
                  accountType === 'individual'
                    ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <User className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                  <span>Individual learner</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Personal learning track, safe practice inbox simulations, assessments, and
                  certificate.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAccountType('organisation')}
                className={`text-left p-4 rounded-md border transition-colors cursor-pointer ${
                  accountType === 'organisation'
                    ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                  <span>Organisation workspace</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Manage students or staff, send invites, save written permission, run approved
                  practice tests, and view group reports.
                </p>
              </button>
            </div>
          </fieldset>
          )}

          {profile?.isPlatformAdmin && accountType === 'organisation' && (
            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label
                  htmlFor="enrol-org-name"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
                >
                  Organisation name
                </label>
                <input
                  id="enrol-org-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={organisationName}
                  onChange={(e) => setOrganisationName(e.target.value)}
                  placeholder="Meridian Logistics Ltd"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="enrol-org-domain"
                  className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-1.5"
                >
                  Primary domain
                </label>
                <input
                  id="enrol-org-domain"
                  type="text"
                  minLength={3}
                  maxLength={120}
                  value={primaryDomain}
                  onChange={(e) => setPrimaryDomain(e.target.value)}
                  placeholder="meridian.example"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Programme selection */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">
              Starting learning programme
            </label>
            {loadingCatalog ? (
              <SkeletonRows count={3} />
            ) : (
              <div className="space-y-2.5">
                {programmes.map((p) => (
                  <label
                    key={p.id}
                    className={`flex items-start gap-3 p-3.5 rounded-md border cursor-pointer transition-colors ${
                      programmeId === p.id
                        ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="programmeId"
                      checked={programmeId === p.id}
                      onChange={() => setProgrammeId(p.id)}
                      className="mt-1 accent-[#0F4C81]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {p.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {p.durationDays} days · {p.requiredLessonsCount} lessons ·{' '}
                        {p.requiredSimReflections} interactive exercises · {p.minAssessmentScore}% pass
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {p.description}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomDuration}
                  onChange={(e) => setUseCustomDuration(e.target.checked)}
                  className="accent-[#0F4C81]"
                />
                <span>Set a custom target pace (7–365 days)</span>
              </label>
              {useCustomDuration && (
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={customDurationDays}
                  onChange={(e) => setCustomDurationDays(e.target.value)}
                  aria-label="Custom duration in days"
                  className="w-24 px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              )}
            </div>
          </div>

          {/* Transparent participation disclosure */}
          <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              <span>Participation & Ethical Safety Disclosure</span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Authorised educational simulations may be sent to help you recognise warning signs
                  without revealing every scenario in advance.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  PhishShield strictly forbids collecting passwords, one-time codes, payment data,
                  or impersonating unrelated real banks or government agencies.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  You can turn off practice emails, download your personal learning record, or ask
                  to delete your data anytime in Settings.
                </span>
              </li>
            </ul>

            <label className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 accent-[#0F4C81]"
              />
              <span>
                I understand I am joining this awareness programme and that safe, approved practice
                emails may be sent to help me learn.
              </span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !acknowledged}
              className="ps-btn-primary px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {submitting ? 'Saving setup...' : 'Finish Setup & Start'}
            </button>
          </div>
        </form>
      </div>
    </PublicLayout>
  );
}
