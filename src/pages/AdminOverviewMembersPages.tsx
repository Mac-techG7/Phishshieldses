import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Copy,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  EmptyState,
  formatShortDate,
  InlineAlert,
  MetricCell,
  SkeletonRows,
  StatusText,
} from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { Link, useRouter } from '../lib/router';

export function OrgSetupPage() {
  const { profile, apiFetch, refreshMe } = useAuth();
  const { navigate } = useRouter();
  const [name, setName] = useState('');
  const [primaryDomain, setPrimaryDomain] = useState(profile?.email?.split('@')[1] || '');
  const [department, setDepartment] = useState('Security & Leadership');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2 || primaryDomain.trim().length < 3) {
      setError('Enter both an organisation name and primary email domain.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/v1/orgs', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          primaryDomain: primaryDomain.trim(),
          department: department.trim() || 'Security & Leadership',
        }),
      });
      await refreshMe();
      navigate('/admin', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create organisation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell breadcrumb="Organisation Console / Create Workspace">
      <div className="max-w-xl mx-auto space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Create an Organisation Workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Establish a multi-tenant awareness workspace with role-based access, written simulation
            authorisation records, and privacy-protected cohort analytics.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
        >
          {error && <InlineAlert tone="error" message={error} />}

          <div>
            <label
              htmlFor="org-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Organisation name
            </label>
            <input
              id="org-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Financial Services Ltd"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="org-domain"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Primary domain
            </label>
            <input
              id="org-domain"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={primaryDomain}
              onChange={(e) => setPrimaryDomain(e.target.value)}
              placeholder="acme.example"
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="org-dept"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Your department
            </label>
            <input
              id="org-dept"
              type="text"
              maxLength={60}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
            >
              <Building2 className="w-4 h-4" />
              <span>{busy ? 'Creating...' : 'Create workspace'}</span>
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}

interface OverviewPayload {
  organisation: {
    id: number;
    name: string;
    slug: string;
    primaryDomain: string;
    aiEnabled: boolean;
    aiMonthlyTokenCap: number;
    dualApprovalRequired: boolean;
    minCohortSize: number;
    dailyEmailCap: number;
  };
  callerRole: 'owner' | 'admin' | 'trainer' | 'learner';
  hasActiveAuthorisation: boolean;
  activeAuthorisation: {
    documentRef: string;
    signerName: string;
    signerTitle: string;
    validUntil: string;
  } | null;
  integrations: {
    resendConfigured: boolean;
    openaiConfigured: boolean;
  };
  metrics: {
    activeMembers: number;
    pendingInvitations: number;
    totalCampaigns: number;
    pendingApprovals: number;
    deliveredSimulations: number;
    reportedCount: number;
    reportRatePct: number;
    interactionCount: number;
    interactionRatePct: number;
    reflectionCompletionPct: number;
    lessonsCompleted: number;
    certificatesIssued: number;
    suppressedAddresses: number;
  };
  recentCampaigns: Array<{
    id: number;
    name: string;
    channel: string;
    status: string;
    createdAt: string;
  }>;
}

export function AdminOverviewPage() {
  const { activeOrg, apiFetch, refreshMe } = useAuth();
  const { navigate } = useRouter();
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiCap, setAiCap] = useState('250000');
  const [dualApproval, setDualApproval] = useState(false);
  const [minCohort, setMinCohort] = useState('5');
  const [dailyCap, setDailyCap] = useState('95');

  const load = useCallback(async () => {
    if (!activeOrg) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const json = await apiFetch<OverviewPayload>(
        `/api/v1/orgs/${activeOrg.organisationId}/overview`
      );
      setData(json);
      setAiEnabled(json.organisation.aiEnabled);
      setAiCap(String(json.organisation.aiMonthlyTokenCap));
      setDualApproval(json.organisation.dualApprovalRequired);
      setMinCohort(String(json.organisation.minCohortSize));
      setDailyCap(String(json.organisation.dailyEmailCap));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load organisation overview.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  if (!activeOrg) {
    return (
      <AppShell breadcrumb="Organisation Console">
        <EmptyState
          title="No organisation workspace selected"
          description="Create an organisation workspace to manage employees, written authorisations, and approved awareness campaigns."
          actionLabel="Create organisation"
          onAction={() => navigate('/admin/setup')}
        />
      </AppShell>
    );
  }

  const canEditSettings = activeOrg.role === 'owner' || activeOrg.role === 'admin';

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          aiEnabled,
          aiMonthlyTokenCap: Number(aiCap),
          dualApprovalRequired: dualApproval,
          minCohortSize: Number(minCohort),
          dailyEmailCap: Number(dailyCap),
        }),
      });
      await Promise.all([load(), refreshMe()]);
      setNotice('Governance settings saved and logged to the audit trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update governance settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <AppShell
      breadcrumb={`Organisation Console / ${activeOrg.organisationName}`}
      action={
        <Link
          to="/admin/campaigns"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Campaigns</span>
        </Link>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeOrg.primaryDomain} · Your role:{' '}
              <span className="capitalize font-medium">{activeOrg.role}</span>
            </p>
            <h1
              className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {activeOrg.organisationName} Overview
            </h1>
          </div>
          {data && (
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <StatusText
                tone={data.integrations.resendConfigured ? 'positive' : 'neutral'}
                label={
                  data.integrations.resendConfigured
                    ? 'Live email sending on'
                    : 'Safe practice inbox mode'
                }
              />
              <StatusText
                tone={data.integrations.openaiConfigured ? 'positive' : 'neutral'}
                label={
                  data.integrations.openaiConfigured
                    ? 'Smart assistant on'
                    : 'Built-in study guide'
                }
              />
            </div>
          )}
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {loading || !data ? (
          <SkeletonRows count={5} />
        ) : (
          <>
            {!data.hasActiveAuthorisation ? (
              <InlineAlert
                tone="caution"
                title="Written organisational authorisation required"
                message="Before any phishing-awareness campaign can be created or dispatched, an owner or admin must record an unexpired written executive authorisation."
                actionLabel={canEditSettings ? 'Record authorisation' : undefined}
                onAction={canEditSettings ? () => navigate('/admin/compliance') : undefined}
              />
            ) : (
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    Active written authorisation:{' '}
                    <span className="font-mono">{data.activeAuthorisation?.documentRef}</span>{' '}
                    (signed by {data.activeAuthorisation?.signerName},{' '}
                    {data.activeAuthorisation?.signerTitle})
                  </span>
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Valid until {formatShortDate(data.activeAuthorisation?.validUntil)}
                </span>
              </div>
            )}

            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCell
                label="Active members"
                value={data.metrics.activeMembers}
                sublabel={`${data.metrics.pendingInvitations} pending invitation(s)`}
              />
              <MetricCell
                label="Reporting rate"
                value={
                  data.metrics.deliveredSimulations > 0
                    ? `${data.metrics.reportRatePct}%`
                    : '—'
                }
                sublabel={`${data.metrics.reportedCount}/${data.metrics.deliveredSimulations} delivered`}
              />
              <MetricCell
                label="Reflection completion"
                value={
                  data.metrics.interactionCount > 0
                    ? `${data.metrics.reflectionCompletionPct}%`
                    : '—'
                }
                sublabel={`${data.metrics.interactionCount} debrief visit(s)`}
              />
              <MetricCell
                label="Lessons & certificates"
                value={data.metrics.lessonsCompleted}
                sublabel={`${data.metrics.certificatesIssued} certificate(s) · ${data.metrics.suppressedAddresses} suppressed`}
              />
            </section>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Recent campaigns */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Recent campaigns
                  </h2>
                  <Link
                    to="/admin/campaigns"
                    className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                  >
                    Manage all ({data.metrics.totalCampaigns})
                  </Link>
                </div>
                {data.recentCampaigns.length === 0 ? (
                  <p className="py-10 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No awareness campaigns created yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data.recentCampaigns.map((c) => (
                      <li
                        key={c.id}
                        className="py-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {c.channel.replace(/_/g, ' ')} · {formatShortDate(c.createdAt)}
                          </p>
                        </div>
                        <StatusText
                          tone={
                            c.status === 'completed' || c.status === 'approved'
                              ? 'positive'
                              : c.status === 'pending_approval'
                              ? 'caution'
                              : c.status === 'cancelled'
                              ? 'error'
                              : 'neutral'
                          }
                          label={c.status.replace(/_/g, ' ')}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Governance settings */}
              <form
                onSubmit={handleSaveSettings}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
              >
                <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Governance & safety controls
                  </h2>
                  {!canEditSettings && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">Read-only</span>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label htmlFor="gov-daily" className="block text-slate-600 dark:text-slate-400 mb-1">
                      Daily email cap
                    </label>
                    <input
                      id="gov-daily"
                      type="number"
                      min={1}
                      max={10000}
                      disabled={!canEditSettings}
                      value={dailyCap}
                      onChange={(e) => setDailyCap(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label htmlFor="gov-cohort" className="block text-slate-600 dark:text-slate-400 mb-1">
                      Smallest report group
                    </label>
                    <input
                      id="gov-cohort"
                      type="number"
                      min={2}
                      max={50}
                      disabled={!canEditSettings}
                      value={minCohort}
                      onChange={(e) => setMinCohort(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label htmlFor="gov-tokens" className="block text-slate-600 dark:text-slate-400 mb-1">
                      Monthly helper limit
                    </label>
                    <input
                      id="gov-tokens"
                      type="number"
                      min={1000}
                      max={5000000}
                      disabled={!canEditSettings}
                      value={aiCap}
                      onChange={(e) => setAiCap(e.target.value)}
                      className="w-full px-2.5 py-1.5 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 text-xs sm:text-sm pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEditSettings}
                      checked={dualApproval}
                      onChange={(e) => setDualApproval(e.target.checked)}
                      className="mt-1 accent-[#0F4C81]"
                    />
                    <span className="text-slate-700 dark:text-slate-200">
                      Require two-person approval (a creator cannot approve their own campaign)
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEditSettings}
                      checked={aiEnabled}
                      onChange={(e) => setAiEnabled(e.target.checked)}
                      className="mt-1 accent-[#0F4C81]"
                    />
                    <span className="text-slate-700 dark:text-slate-200">
                      Turn on smart summary helper (uses built-in suggestions if not connected)
                    </span>
                  </label>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>
                    Keeping the daily limit at 95 emails helps avoid inbox limits on starter email
                    plans while leaving room for welcome notes.
                  </span>
                </p>

                {canEditSettings && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                    >
                      {savingSettings ? 'Saving...' : 'Save governance settings'}
                    </button>
                  </div>
                )}
              </form>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

interface MemberRow {
  id: number;
  profileId: number;
  displayName: string;
  email: string;
  role: 'owner' | 'admin' | 'trainer' | 'learner';
  department: string;
  status: 'active' | 'suspended' | 'removed';
  joinedAt: string;
}

interface InvitationRow {
  id: number;
  email: string;
  role: string;
  department: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export function AdminMembersPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);

  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<'learner' | 'trainer' | 'admin'>('learner');
  const [invDept, setInvDept] = useState('Operations');
  const [invBusy, setInvBusy] = useState(false);

  const canManage = activeOrg?.role === 'owner' || activeOrg?.role === 'admin';

  const load = useCallback(async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const json = await apiFetch<{ members: MemberRow[]; invitations: InvitationRow[] }>(
        `/api/v1/orgs/${activeOrg.organisationId}/members`
      );
      setMembers(json.members);
      setInvitations(json.invitations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load members.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setInvBusy(true);
    setError(null);
    setNotice(null);
    setGeneratedUrl(null);
    try {
      const res = await apiFetch<{ inviteUrl: string }>(
        `/api/v1/orgs/${activeOrg.organisationId}/invitations`,
        {
          method: 'POST',
          body: JSON.stringify({
            email: invEmail.trim(),
            role: invRole,
            department: invDept.trim() || 'General',
          }),
        }
      );
      setGeneratedUrl(res.inviteUrl);
      setInvEmail('');
      setNotice('One-time hashed invitation created. Copy the link below — it is shown once.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setInvBusy(false);
    }
  };

  const handleRevoke = async (invId: number) => {
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/invitations/${invId}`, {
        method: 'DELETE',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke invitation.');
    }
  };

  const handleUpdateMember = async (
    memberId: number,
    patch: Partial<Pick<MemberRow, 'role' | 'department' | 'status'>>
  ) => {
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setNotice('Member updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member.');
    }
  };

  if (!activeOrg) return null;

  return (
    <AppShell breadcrumb="Organisation Console / Members & Invitations">
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Members & Invitations
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Invite students or staff using private one-time links, assign department groups, and
            pick each person’s access level.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {generatedUrl && (
          <div className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                One-time invitation URL (expires in 7 days)
              </p>
              <p className="mt-1 text-xs font-mono text-slate-700 dark:text-slate-300 break-all">
                {generatedUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(generatedUrl).catch(() => {})}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy link</span>
            </button>
          </div>
        )}

        {canManage && (
          <form
            onSubmit={handleInvite}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label htmlFor="inv-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Employee email
              </label>
              <input
                id="inv-email"
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="colleague@company.example"
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="inv-dept" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Department
              </label>
              <input
                id="inv-dept"
                type="text"
                required
                value={invDept}
                onChange={(e) => setInvDept(e.target.value)}
                placeholder="Finance"
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="inv-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Role
              </label>
              <select
                id="inv-role"
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as 'learner' | 'trainer' | 'admin')}
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="learner">Learner</option>
                <option value="trainer">Trainer</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={invBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{invBusy ? 'Generating...' : 'Create invite'}</span>
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <SkeletonRows count={4} />
        ) : (
          <>
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Active & past members ({members.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-5 py-3 font-medium">Participant</th>
                      <th className="px-4 py-3 font-medium">Department</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900 dark:text-white">
                            {m.displayName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{m.email}</p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                          {m.department}
                        </td>
                        <td className="px-4 py-3.5">
                          {canManage && (m.role !== 'owner' || activeOrg.role === 'owner') ? (
                            <select
                              aria-label={`Role for ${m.displayName}`}
                              value={m.role}
                              onChange={(e) =>
                                handleUpdateMember(m.id, {
                                  role: e.target.value as MemberRow['role'],
                                })
                              }
                              className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 capitalize"
                            >
                              {activeOrg.role === 'owner' && <option value="owner">owner</option>}
                              <option value="admin">admin</option>
                              <option value="trainer">trainer</option>
                              <option value="learner">learner</option>
                            </select>
                          ) : (
                            <span className="capitalize text-xs font-medium">{m.role}</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {canManage && m.role !== 'owner' ? (
                            <select
                              aria-label={`Status for ${m.displayName}`}
                              value={m.status}
                              onChange={(e) =>
                                handleUpdateMember(m.id, {
                                  status: e.target.value as MemberRow['status'],
                                })
                              }
                              className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 capitalize"
                            >
                              <option value="active">active</option>
                              <option value="suspended">suspended</option>
                              <option value="removed">removed</option>
                            </select>
                          ) : (
                            <StatusText
                              tone={m.status === 'active' ? 'positive' : 'neutral'}
                              label={m.status}
                            />
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatShortDate(m.joinedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Invitation log ({invitations.length})
                </h2>
                <Plus className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>
              {invitations.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 dark:text-slate-400 text-center">
                  No invitations sent yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                  {invitations.map((inv) => {
                    const expired = new Date(inv.expiresAt).getTime() < Date.now();
                    const state = inv.acceptedAt
                      ? { tone: 'positive' as const, label: 'Accepted' }
                      : inv.revokedAt
                      ? { tone: 'error' as const, label: 'Revoked' }
                      : expired
                      ? { tone: 'neutral' as const, label: 'Expired' }
                      : { tone: 'caution' as const, label: 'Pending' };
                    return (
                      <li
                        key={inv.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-medium text-slate-900 dark:text-white">{inv.email}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {inv.role} · {inv.department} · Expires{' '}
                            {formatShortDate(inv.expiresAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusText tone={state.tone} label={state.label} />
                          {canManage && state.label === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => handleRevoke(inv.id)}
                              aria-label={`Revoke invitation for ${inv.email}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Revoke</span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
