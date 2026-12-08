import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  EmptyState,
  formatShortDate,
  InlineAlert,
  SkeletonRows,
  StatusText,
} from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { Link } from '../lib/router';
import { PHISHING_TOPICS, SIMULATION_CATEGORIES } from '../domain/topics';

interface CampaignRow {
  id: number;
  name: string;
  channel: string;
  status: string;
  targetDepartment: string | null;
  rateLimitPerMin: number;
  scheduledFor: string | null;
  createdAt: string;
  templateTitle: string;
  templateCategory: string;
  creatorName: string;
  stats: {
    totalRecipients: number;
    delivered: number;
    suppressed: number;
    failed: number;
    reported: number;
    clicked: number;
  };
}

interface TemplateOption {
  id: number;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  topicLabel: string;
  difficulty: string;
  senderDisplayName: string;
  senderAddressPreview: string;
  subjectLine: string;
  organisationId: number | null;
}

interface AuthDocOption {
  id: number;
  documentRef: string;
  signerName: string;
  validUntil: string;
  revokedAt: string | null;
}

interface CampaignDetail {
  campaign: { id: number; name: string; status: string; channel: string; landingHeadline: string };
  approvals: Array<{
    id: number;
    decision: string;
    reason: string;
    scopeRecipientCount: number;
    createdAt: string;
    reviewerName: string;
  }>;
  jobs: Array<{
    id: number;
    channel: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    updatedAt: string;
  }>;
  deliveryEvents: Array<{
    id: number;
    eventType: string;
    occurredAt: string;
  }>;
}

export function AdminCampaignsPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [authDocs, setAuthDocs] = useState<AuthDocOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [authorisationId, setAuthorisationId] = useState('');
  const [channel, setChannel] = useState<'in_app_simulator' | 'email_resend' | 'both'>('in_app_simulator');
  const [targetDepartment, setTargetDepartment] = useState('');
  const [rateLimit, setRateLimit] = useState('30');
  const [busy, setBusy] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<CampaignRow | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected' | 'changes_requested'>('approved');
  const [reviewReason, setReviewReason] = useState('');

  const [detail, setDetail] = useState<CampaignDetail | null>(null);

  const canApprove = activeOrg?.role === 'owner' || activeOrg?.role === 'admin';

  const load = useCallback(async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const [cRes, tRes, aRes] = await Promise.all([
        apiFetch<{ campaigns: CampaignRow[] }>(`/api/v1/orgs/${activeOrg.organisationId}/campaigns`),
        apiFetch<{ templates: TemplateOption[] }>(`/api/v1/orgs/${activeOrg.organisationId}/templates`),
        apiFetch<{ authorisations: AuthDocOption[] }>(`/api/v1/orgs/${activeOrg.organisationId}/authorisations`),
      ]);
      setCampaigns(cRes.campaigns);
      setTemplates(tRes.templates);
      const activeAuths = aRes.authorisations.filter(
        (a) => !a.revokedAt && new Date(a.validUntil).getTime() > Date.now()
      );
      setAuthDocs(activeAuths);
      if (!templateId && tRes.templates[0]) setTemplateId(String(tRes.templates[0].id));
      if (!authorisationId && activeAuths[0]) setAuthorisationId(String(activeAuths[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaigns.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch, templateId, authorisationId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/campaigns`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          templateId: Number(templateId),
          authorisationId: Number(authorisationId),
          channel,
          targetDepartment: targetDepartment.trim() || null,
          rateLimitPerMin: Number(rateLimit) || 30,
        }),
      });
      setName('');
      setTargetDepartment('');
      setShowCreate(false);
      setNotice('Campaign drafted. Submit it for approval before dispatching.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create campaign.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForApproval = async (id: number) => {
    if (!activeOrg) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ eligibleCount: number; suppressedCount: number }>(
        `/api/v1/orgs/${activeOrg.organisationId}/campaigns/${id}/submit`,
        { method: 'POST' }
      );
      setNotice(
        `Submitted for approval (${res.eligibleCount} eligible, ${res.suppressedCount} suppressed).`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit campaign.');
    }
  };

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !reviewTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(
        `/api/v1/orgs/${activeOrg.organisationId}/campaigns/${reviewTarget.id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ decision: reviewDecision, reason: reviewReason.trim() }),
        }
      );
      setReviewTarget(null);
      setReviewReason('');
      setNotice(`Approval decision "${reviewDecision}" recorded.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval check failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async (id: number) => {
    if (!activeOrg) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ enqueued: number; processed: number; suppressed: number }>(
        `/api/v1/orgs/${activeOrg.organisationId}/campaigns/${id}/dispatch`,
        { method: 'POST' }
      );
      setNotice(
        `Campaign dispatched: ${res.enqueued} queued, ${res.processed} processed immediately, ${res.suppressed} suppressed.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch campaign.');
    }
  };

  const handleCancel = async (id: number) => {
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/campaigns/${id}/cancel`, {
        method: 'POST',
      });
      setNotice('Campaign cancelled and remaining queued deliveries halted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel campaign.');
    }
  };

  const openDetail = async (id: number) => {
    if (!activeOrg) return;
    setError(null);
    try {
      const json = await apiFetch<CampaignDetail>(
        `/api/v1/orgs/${activeOrg.organisationId}/campaigns/${id}`
      );
      setDetail(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaign log.');
    }
  };

  if (!activeOrg) return null;

  const filtered = campaigns.filter((c) => statusFilter === 'all' || c.status === statusFilter);

  const statusTone = (s: string) => {
    if (s === 'completed' || s === 'approved') return 'positive' as const;
    if (s === 'pending_approval' || s === 'dispatching') return 'caution' as const;
    if (s === 'cancelled') return 'error' as const;
    return 'neutral' as const;
  };

  return (
    <AppShell
      breadcrumb="Organisation Console / Campaigns"
      action={
        <button
          type="button"
          disabled={authDocs.length === 0}
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New campaign</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Authorised Simulation Campaigns
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every campaign moves strictly through Draft → Pending Approval → Approved → Dispatched.
            Written organisational authorisation is enforced server-side.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {!loading && authDocs.length === 0 && (
          <InlineAlert
            tone="caution"
            title="No active written authorisation"
            message="Record an unexpired executive authorisation on the Compliance & Audit page before drafting campaigns."
          />
        )}

        {showCreate && authDocs.length > 0 && (
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Draft new simulation campaign
            </h2>
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label htmlFor="camp-name" className="block text-xs font-medium mb-1">
                  Campaign name
                </label>
                <input
                  id="camp-name"
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Q4 Document Sharing Refresher"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="camp-tpl" className="block text-xs font-medium mb-1">
                  Approved template
                </label>
                <select
                  id="camp-tpl"
                  required
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.categoryLabel})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="camp-auth" className="block text-xs font-medium mb-1">
                  Written authorisation document
                </label>
                <select
                  id="camp-auth"
                  required
                  value={authorisationId}
                  onChange={(e) => setAuthorisationId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {authDocs.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.documentRef} · {a.signerName} (until {formatShortDate(a.validUntil)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="camp-channel" className="block text-xs font-medium mb-1">
                  Delivery channel
                </label>
                <select
                  id="camp-channel"
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as 'in_app_simulator' | 'email_resend' | 'both')
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="in_app_simulator">Safe In-App Practice Inbox</option>
                  <option value="email_resend">Real Email Inbox</option>
                  <option value="both">Both Practice Inbox & Real Email</option>
                </select>
              </div>
              <div>
                <label htmlFor="camp-dept" className="block text-xs font-medium mb-1">
                  Target department (blank = all active members)
                </label>
                <input
                  id="camp-dept"
                  type="text"
                  value={targetDepartment}
                  onChange={(e) => setTargetDepartment(e.target.value)}
                  placeholder="All departments"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label htmlFor="camp-rate" className="block text-xs font-medium mb-1">
                  Rate limit (emails / min)
                </label>
                <input
                  id="camp-rate"
                  type="number"
                  min={1}
                  max={300}
                  value={rateLimit}
                  onChange={(e) => setRateLimit(e.target.value)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save draft campaign'}
              </button>
            </div>
          </form>
        )}

        {/* Filter bar */}
        <div className="inline-flex flex-wrap rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] overflow-hidden text-xs">
          {['all', 'draft', 'pending_approval', 'approved', 'dispatching', 'completed', 'cancelled'].map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-2 font-medium capitalize whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            )
          )}
        </div>

        {loading ? (
          <SkeletonRows count={4} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No campaigns in this view"
            description="Draft an authorised campaign using any approved safety-validated template."
          />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <StatusText tone={statusTone(c.status)} label={c.status.replace(/_/g, ' ')} />
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {c.channel.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Scope: {c.targetDepartment || 'All active members'}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {c.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Template: {c.templateTitle} ({c.templateCategory}) · Drafted by {c.creatorName}{' '}
                    on {formatShortDate(c.createdAt)}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1">
                    Delivered: {c.stats.delivered}/{c.stats.totalRecipients} · Reported:{' '}
                    {c.stats.reported} · Debriefed: {c.stats.clicked} · Suppressed:{' '}
                    {c.stats.suppressed}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {c.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => handleSubmitForApproval(c.id)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                    >
                      Submit for approval
                    </button>
                  )}
                  {c.status === 'pending_approval' && canApprove && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(c);
                        setReviewDecision('approved');
                        setReviewReason('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Review & approve</span>
                    </button>
                  )}
                  {c.status === 'approved' && canApprove && (
                    <button
                      type="button"
                      onClick={() => handleDispatch(c.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Dispatch now</span>
                    </button>
                  )}
                  {['draft', 'pending_approval', 'approved', 'dispatching'].includes(c.status) &&
                    canApprove && (
                      <button
                        type="button"
                        onClick={() => handleCancel(c.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-md border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => openDetail(c.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Audit & jobs</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Approval modal */}
        {reviewTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
            <form
              onSubmit={handleApproveSubmit}
              className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Approve or return campaign
                </h2>
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  aria-label="Close modal"
                  className="p-1 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Campaign: <span className="font-semibold">{reviewTarget.name}</span>
              </p>
              <div>
                <label htmlFor="rev-dec" className="block text-xs font-medium mb-1">
                  Decision
                </label>
                <select
                  id="rev-dec"
                  value={reviewDecision}
                  onChange={(e) =>
                    setReviewDecision(
                      e.target.value as 'approved' | 'rejected' | 'changes_requested'
                    )
                  }
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="approved">Approve for dispatch</option>
                  <option value="changes_requested">Return to draft (changes requested)</option>
                  <option value="rejected">Reject campaign</option>
                </select>
              </div>
              <div>
                <label htmlFor="rev-reason" className="block text-xs font-medium mb-1">
                  Reason for decision (saved in permanent safety log)
                </label>
                <textarea
                  id="rev-reason"
                  required
                  minLength={4}
                  maxLength={400}
                  rows={3}
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                  placeholder="Verified scope matches signed executive authorisation and approved template."
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                >
                  {busy ? 'Recording...' : 'Record decision'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Campaign detail modal */}
        {detail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
            <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {detail.campaign.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Status: {detail.campaign.status} · Channel:{' '}
                    {detail.campaign.channel.replace(/_/g, ' ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Close campaign detail"
                  className="p-1 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Approval history ({detail.approvals.length})
                </h3>
                {detail.approvals.length === 0 ? (
                  <p className="text-xs text-slate-500">No approval decisions recorded yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {detail.approvals.map((a) => (
                      <li
                        key={a.id}
                        className="p-3 rounded border border-slate-200 dark:border-slate-800"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white capitalize">
                          {a.decision.replace(/_/g, ' ')} by {a.reviewerName} ·{' '}
                          {a.scopeRecipientCount} recipients · {formatShortDate(a.createdAt)}
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{a.reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Queue jobs ({detail.jobs.length})
                </h3>
                {detail.jobs.length === 0 ? (
                  <p className="text-xs text-slate-500">No delivery jobs enqueued yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {detail.jobs.slice(0, 20).map((j) => (
                      <li key={j.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="font-mono">
                          Job #{j.id} · {j.channel} · attempts {j.attemptCount}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {j.status}
                          {j.lastError ? ` — ${j.lastError}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function AdminTemplatesPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('doc_share');
  const [topicKey, setTopicKey] = useState('sender_verification');
  const [difficulty, setDifficulty] = useState<'foundation' | 'intermediate' | 'applied'>('foundation');
  const [senderDisplayName, setSenderDisplayName] = useState('Workspace Docs Desk');
  const [senderAddressPreview, setSenderAddressPreview] = useState('docs-notice@workspace-review.example');
  const [subjectLine, setSubjectLine] = useState('');
  const [greeting, setGreeting] = useState('Hello colleague,');
  const [bodyParagraph, setBodyParagraph] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Review document summary');
  const [displayUrl, setDisplayUrl] = useState('https://docs.workspace-review.example/q4-notes');
  const [whyScrutinyMatters, setWhyScrutinyMatters] = useState('');
  const [redFlagLabel, setRedFlagLabel] = useState('Unfamiliar lookalike sender domain');
  const [redFlagExplanation, setRedFlagExplanation] = useState('');
  const [reflectionPrompt, setReflectionPrompt] = useState('');
  const [opt0, setOpt0] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [correctIndex, setCorrectIndex] = useState(1);
  const [reflectionExplanation, setReflectionExplanation] = useState('');

  const load = useCallback(async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const json = await apiFetch<{ templates: TemplateOption[] }>(
        `/api/v1/orgs/${activeOrg.organisationId}/templates`
      );
      setTemplates(json.templates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load templates.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/templates`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          topicKey,
          difficulty,
          senderDisplayName,
          senderAddressPreview,
          subjectLine,
          greeting,
          bodyParagraph,
          ctaLabel,
          displayUrl,
          whyScrutinyMatters,
          redFlagLabel,
          redFlagExplanation,
          reflectionPrompt,
          reflectionOptions: [opt0, opt1, opt2],
          reflectionCorrectIndex: correctIndex,
          reflectionExplanation,
        }),
      });
      setShowForm(false);
      setNotice('Custom simulation template passed the safety validator and was approved.');
      setTitle('');
      setSubjectLine('');
      setBodyParagraph('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Template safety validator rejected draft.');
    } finally {
      setBusy(false);
    }
  };

  if (!activeOrg) return null;

  return (
    <AppShell
      breadcrumb="Organisation Console / Simulation Templates"
      action={
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create safe template</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Approved Simulation Templates
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            All custom templates are strictly checked server-side to reject password/OTP requests,
            HTML forms, scripts, and impersonation of unrelated real-world brands.
          </p>
        </div>

        {error && <InlineAlert tone="error" title="Safety validator or input error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {showForm && (
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-sm"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Author custom organisation template
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Template title</label>
                <input
                  required
                  minLength={4}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Shared Q4 Operations Folder Notice"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {Object.entries(SIMULATION_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Primary learning topic</label>
                <select
                  value={topicKey}
                  onChange={(e) => setTopicKey(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {PHISHING_TOPICS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as 'foundation' | 'intermediate' | 'applied')
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="foundation">Foundation</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="applied">Applied</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Fictional sender display name</label>
                <input
                  required
                  value={senderDisplayName}
                  onChange={(e) => setSenderDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Safe preview address (.example)</label>
                <input
                  type="email"
                  required
                  value={senderAddressPreview}
                  onChange={(e) => setSenderAddressPreview(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Subject line</label>
                <input
                  required
                  minLength={4}
                  value={subjectLine}
                  onChange={(e) => setSubjectLine(e.target.value)}
                  placeholder="Action requested: Review updated travel guideline notes"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Body paragraph (plain text only)</label>
                <textarea
                  required
                  minLength={15}
                  rows={3}
                  value={bodyParagraph}
                  onChange={(e) => setBodyParagraph(e.target.value)}
                  placeholder="A colleague shared a draft operations folder for your sign-off before 5pm today."
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Button label</label>
                <input
                  required
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Visual URL preview label</label>
                <input
                  required
                  value={displayUrl}
                  onChange={(e) => setDisplayUrl(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Primary red-flag label</label>
                <input
                  required
                  value={redFlagLabel}
                  onChange={(e) => setRedFlagLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Red-flag explanation</label>
                <input
                  required
                  minLength={8}
                  value={redFlagExplanation}
                  onChange={(e) => setRedFlagExplanation(e.target.value)}
                  placeholder="The sender uses an external domain unrelated to the official company portal."
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Why scrutiny matters</label>
                <input
                  required
                  minLength={10}
                  value={whyScrutinyMatters}
                  onChange={(e) => setWhyScrutinyMatters(e.target.value)}
                  placeholder="Checking the sender domain before opening shared files prevents unexpected exposure."
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Debrief reflection question</label>
                <input
                  required
                  minLength={10}
                  value={reflectionPrompt}
                  onChange={(e) => setReflectionPrompt(e.target.value)}
                  placeholder="What is the safest way to check whether a shared document notice is genuine?"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <input
                required
                placeholder="Option 1"
                value={opt0}
                onChange={(e) => setOpt0(e.target.value)}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                required
                placeholder="Option 2"
                value={opt1}
                onChange={(e) => setOpt1(e.target.value)}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                required
                placeholder="Option 3"
                value={opt2}
                onChange={(e) => setOpt2(e.target.value)}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                aria-label="Correct reflection option"
                value={correctIndex}
                onChange={(e) => setCorrectIndex(Number(e.target.value))}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value={0}>Correct: Option 1</option>
                <option value={1}>Correct: Option 2</option>
                <option value={2}>Correct: Option 3</option>
              </select>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Reflection explanation</label>
                <input
                  required
                  minLength={8}
                  value={reflectionExplanation}
                  onChange={(e) => setReflectionExplanation(e.target.value)}
                  placeholder="Navigating directly via a saved bookmark avoids misleading links."
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
              >
                {busy ? 'Validating safety...' : 'Validate & save template'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <SkeletonRows count={5} />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            {templates.map((t) => (
              <div
                key={t.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.organisationId ? 'Organisation custom' : 'Global library'} ·{' '}
                    {t.categoryLabel} · {t.topicLabel} ·{' '}
                    <span className="capitalize">{t.difficulty}</span>
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    Subject: {t.subjectLine} · From {t.senderDisplayName} &lt;
                    <span className="font-mono">{t.senderAddressPreview}</span>&gt;
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Safety verified</span>
                  </span>
                  {!t.organisationId && (
                    <Link
                      to={`/sim/preview/${t.slug}`}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Preview debrief
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
