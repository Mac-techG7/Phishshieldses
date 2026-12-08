import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  FileCheck2,
  KeyRound,
  Lock,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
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
import { Link } from '../lib/router';

interface QueuePayload {
  resendConfigured: boolean;
  summary: {
    queued: number;
    retryScheduled: number;
    succeeded: number;
    deadLetter: number;
    cancelled: number;
  };
  jobs: Array<{
    id: number;
    campaignId: number;
    channel: string;
    status: string;
    attemptCount: number;
    nextAttemptAt: string;
    lastError: string | null;
    updatedAt: string;
  }>;
  deliveryEvents: Array<{
    id: number;
    campaignId: number | null;
    providerMessageId: string | null;
    eventType: string;
    occurredAt: string;
  }>;
}

export function AdminDeliveryQueuePage() {
  const { activeOrg, apiFetch } = useAuth();
  const [data, setData] = useState<QueuePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const json = await apiFetch<QueuePayload>(`/api/v1/orgs/${activeOrg.organisationId}/queue`);
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load email delivery queue.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleProcess = async () => {
    if (!activeOrg) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ processed: number }>(
        `/api/v1/orgs/${activeOrg.organisationId}/queue/process`,
        { method: 'POST' }
      );
      setNotice(`Processed ${res.processed} due job(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process due batch.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryDlq = async () => {
    if (!activeOrg) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ requeued: number; processed: number }>(
        `/api/v1/orgs/${activeOrg.organisationId}/queue/retry-dead-letter`,
        { method: 'POST' }
      );
      setNotice(`Requeued ${res.requeued} dead-letter job(s) and processed ${res.processed}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retry dead-letter jobs.');
    } finally {
      setBusy(false);
    }
  };

  if (!activeOrg) return null;

  return (
    <AppShell
      breadcrumb="Organisation Console / Email Delivery Queue"
      action={
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleProcess}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Process Due Batch</span>
          </button>
          <button
            type="button"
            disabled={busy || !data?.summary.deadLetter}
            onClick={handleRetryDlq}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Dead-Letter</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Email Sending & Delivery Updates
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track scheduled practice emails, automatic retries, daily sending limits, and delivery
            confirmations.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {loading || !data ? (
          <SkeletonRows count={4} />
        ) : (
          <>
            {!data.resendConfigured && (
              <InlineAlert
                tone="info"
                message="Direct external email sending is not connected yet. Practice emails sent inside the built-in Practice Inbox work right away."
              />
            )}

            <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <MetricCell label="Waiting" value={data.summary.queued} />
              <MetricCell label="Retrying" value={data.summary.retryScheduled} />
              <MetricCell label="Sent" value={data.summary.succeeded} />
              <MetricCell label="Failed" value={data.summary.deadLetter} />
              <MetricCell label="Cancelled" value={data.summary.cancelled} />
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recent jobs ({data.jobs.length})
                </h2>
              </div>
              {data.jobs.length === 0 ? (
                <p className="p-8 text-xs text-slate-500 text-center">
                  No delivery jobs recorded yet. Dispatch an approved campaign to populate the queue.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Job</th>
                        <th className="px-4 py-2.5 font-medium">Channel</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 font-medium">Attempts</th>
                        <th className="px-4 py-2.5 font-medium">Note</th>
                        <th className="px-4 py-2.5 font-medium text-right">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.jobs.map((j) => (
                        <tr key={j.id}>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            #{j.id} (C-{j.campaignId})
                          </td>
                          <td className="px-4 py-3">{j.channel.replace(/_/g, ' ')}</td>
                          <td className="px-4 py-3">
                            <StatusText
                              tone={
                                j.status === 'succeeded'
                                  ? 'positive'
                                  : j.status === 'dead_letter' || j.status === 'cancelled'
                                  ? 'error'
                                  : 'caution'
                              }
                              label={j.status.replace(/_/g, ' ')}
                            />
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">{j.attemptCount}</td>
                          <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                            {j.lastError || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                            {formatShortDate(j.updatedAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Delivery updates ({data.deliveryEvents.length})
                </h2>
              </div>
              {data.deliveryEvents.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No delivery updates received yet. Bounced addresses are paused automatically.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {data.deliveryEvents.map((ev) => (
                    <li key={ev.id} className="px-5 py-3 flex items-center justify-between gap-2">
                      <span className="font-mono">{ev.eventType}</span>
                      <span className="text-slate-500 font-mono truncate">
                        {ev.providerMessageId || 'internal'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatShortDate(ev.occurredAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

interface AuthRecord {
  id: number;
  signerName: string;
  signerTitle: string;
  scopeStatement: string;
  authorisedDomains: string[];
  documentRef: string;
  lawfulBasis: string;
  validUntil: string;
  revokedAt: string | null;
}

interface SuppressionRow {
  id: number;
  email: string;
  reason: string;
  note: string | null;
  createdAt: string;
}

interface RetentionPolicy {
  simEventsDays: number;
  feedbackDays: number;
  deliveryLogsDays: number;
  auditLogsDays: number;
  autoAnonymiseRemovedMembers: boolean;
}

interface AuditLogRow {
  id: number;
  action: string;
  targetType: string;
  summary: string;
  createdAt: string;
  actorName: string | null;
  actorEmail: string | null;
}

export function AdminCompliancePage() {
  const { activeOrg, apiFetch } = useAuth();
  const [tab, setTab] = useState<'authorisations' | 'suppressions' | 'retention' | 'audit'>('authorisations');
  const [auths, setAuths] = useState<AuthRecord[]>([]);
  const [suppressions, setSuppressions] = useState<SuppressionRow[]>([]);
  const [policy, setPolicy] = useState<RetentionPolicy>({
    simEventsDays: 365,
    feedbackDays: 365,
    deliveryLogsDays: 90,
    auditLogsDays: 730,
    autoAnonymiseRemovedMembers: true,
  });
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Authorisation form
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('Chief Information Security Officer');
  const [documentRef, setDocumentRef] = useState('');
  const [domainsText, setDomainsText] = useState(activeOrg?.primaryDomain || '');
  const [lawfulBasis, setLawfulBasis] = useState<'employment_contract' | 'legitimate_interest' | 'consent'>('employment_contract');
  const [scopeStatement, setScopeStatement] = useState(
    'Authorises scheduled, educational phishing-awareness simulations for enrolled active employees using zero-credential-collection templates.'
  );
  const [validDays, setValidDays] = useState('365');

  // Suppression form
  const [supEmail, setSupEmail] = useState('');
  const [supReason, setSupReason] = useState<'manual_admin' | 'leave_of_absence' | 'user_opt_out' | 'hard_bounce' | 'spam_complaint'>('manual_admin');
  const [supNote, setSupNote] = useState('');

  const load = useCallback(async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const [aRes, sRes, rRes, lRes] = await Promise.all([
        apiFetch<{ authorisations: AuthRecord[] }>(`/api/v1/orgs/${activeOrg.organisationId}/authorisations`),
        apiFetch<{ suppressions: SuppressionRow[] }>(`/api/v1/orgs/${activeOrg.organisationId}/suppressions`),
        apiFetch<{ policy: RetentionPolicy }>(`/api/v1/orgs/${activeOrg.organisationId}/retention`),
        apiFetch<{ logs: AuditLogRow[] }>(`/api/v1/orgs/${activeOrg.organisationId}/audit-logs`),
      ]);
      setAuths(aRes.authorisations);
      setSuppressions(sRes.suppressions);
      setPolicy(rRes.policy);
      setLogs(lRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load compliance records.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);
    setNotice(null);
    const domains = domainsText
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/authorisations`, {
        method: 'POST',
        body: JSON.stringify({
          signerName,
          signerTitle,
          documentRef,
          authorisedDomains: domains,
          lawfulBasis,
          scopeStatement,
          validDays: Number(validDays) || 365,
        }),
      });
      setSignerName('');
      setDocumentRef('');
      setNotice('Written executive authorisation recorded and logged.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record authorisation.');
    }
  };

  const handleAddSuppression = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/suppressions`, {
        method: 'POST',
        body: JSON.stringify({ email: supEmail.trim(), reason: supReason, note: supNote.trim() }),
      });
      setSupEmail('');
      setSupNote('');
      setNotice('Email address added to suppression list.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add suppression.');
    }
  };

  const handleDeleteSuppression = async (sid: number) => {
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/suppressions/${sid}`, {
        method: 'DELETE',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove suppression.');
    }
  };

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/retention`, {
        method: 'PATCH',
        body: JSON.stringify(policy),
      });
      setNotice('Record keeping schedule saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save schedule.');
    }
  };

  if (!activeOrg) return null;

  return (
    <AppShell breadcrumb="Team Console / Safety & Rules">
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Written Permission, Opt-Outs & Safety Log
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Keep signed permission on file, manage opted-out addresses, choose how long records are
            kept, and view the permanent history log.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        <div className="inline-flex flex-wrap rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] overflow-hidden text-xs">
          {(
            [
              { id: 'authorisations', label: `Permissions (${auths.length})` },
              { id: 'suppressions', label: `Opt-outs (${suppressions.length})` },
              { id: 'retention', label: 'Data Keeping' },
              { id: 'audit', label: `Safety Log (${logs.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 font-medium whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <SkeletonRows count={4} />
        ) : tab === 'authorisations' ? (
          <div className="space-y-5">
            <form
              onSubmit={handleAddAuth}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-sm"
            >
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Record written organisational authorisation</span>
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Executive signer name</label>
                  <input
                    required
                    minLength={2}
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Chinedu Eze"
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Signer title</label>
                  <input
                    required
                    value={signerTitle}
                    onChange={(e) => setSignerTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Signed document reference</label>
                  <input
                    required
                    minLength={2}
                    value={documentRef}
                    onChange={(e) => setDocumentRef(e.target.value)}
                    placeholder="AUTH-2026-SEC-01"
                    className="w-full px-3 py-2 font-mono text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Authorised domains (comma-separated)
                  </label>
                  <input
                    required
                    value={domainsText}
                    onChange={(e) => setDomainsText(e.target.value)}
                    className="w-full px-3 py-2 font-mono text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Approved reason for training</label>
                  <select
                    value={lawfulBasis}
                    onChange={(e) =>
                      setLawfulBasis(
                        e.target.value as 'employment_contract' | 'legitimate_interest' | 'consent'
                      )
                    }
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="employment_contract">Employment contract (recommended)</option>
                    <option value="legitimate_interest">Legitimate interest + notice</option>
                    <option value="consent">Voluntary individual consent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Validity period (days)</label>
                  <input
                    type="number"
                    min={30}
                    max={730}
                    value={validDays}
                    onChange={(e) => setValidDays(e.target.value)}
                    className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Scope statement</label>
                  <textarea
                    required
                    minLength={10}
                    rows={2}
                    value={scopeStatement}
                    onChange={(e) => setScopeStatement(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Record authorisation</span>
                </button>
              </div>
            </form>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              {auths.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No authorisations recorded yet.
                </p>
              ) : (
                auths.map((a) => {
                  const active = !a.revokedAt && new Date(a.validUntil).getTime() > Date.now();
                  return (
                    <div key={a.id} className="p-5 space-y-1.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {a.documentRef}
                        </span>
                        <StatusText
                          tone={active ? 'positive' : 'neutral'}
                          label={active ? `Active until ${formatShortDate(a.validUntil)}` : 'Expired'}
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Signed by {a.signerName} ({a.signerTitle}) · Lawful basis:{' '}
                        <span className="font-mono">{a.lawfulBasis}</span> · Domains:{' '}
                        <span className="font-mono">{a.authorisedDomains.join(', ')}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {a.scopeStatement}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : tab === 'suppressions' ? (
          <div className="space-y-5">
            <form
              onSubmit={handleAddSuppression}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid sm:grid-cols-12 gap-3 items-end text-sm"
            >
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium mb-1">Email address</label>
                <input
                  type="email"
                  required
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  placeholder="person@company.example"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium mb-1">Reason</label>
                <select
                  value={supReason}
                  onChange={(e) => setSupReason(e.target.value as typeof supReason)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="manual_admin">Manual admin exclusion</option>
                  <option value="leave_of_absence">Leave of absence</option>
                  <option value="user_opt_out">User opt-out</option>
                  <option value="hard_bounce">Hard bounce</option>
                  <option value="spam_complaint">Spam complaint</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium mb-1">Optional note</label>
                <input
                  value={supNote}
                  onChange={(e) => setSupNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                >
                  Suppress
                </button>
              </div>
            </form>

            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {suppressions.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No suppressed email addresses for this organisation.
                </p>
              ) : (
                suppressions.map((s) => (
                  <div
                    key={s.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-mono font-medium text-slate-900 dark:text-white">
                        {s.email}
                      </p>
                      <p className="text-xs text-slate-500">
                        {s.reason.replace(/_/g, ' ')} {s.note ? `· ${s.note}` : ''} ·{' '}
                        {formatShortDate(s.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSuppression(s.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : tab === 'retention' ? (
          <form
            onSubmit={handleSaveRetention}
            className="max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-sm"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              How long training records are kept
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Simulation events (days)</label>
                <input
                  type="number"
                  min={30}
                  max={1825}
                  value={policy.simEventsDays}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, simEventsDays: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Learner feedback (days)</label>
                <input
                  type="number"
                  min={30}
                  max={1825}
                  value={policy.feedbackDays}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, feedbackDays: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email delivery logs (days)</label>
                <input
                  type="number"
                  min={14}
                  max={365}
                  value={policy.deliveryLogsDays}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, deliveryLogsDays: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Governance audit logs (days)</label>
                <input
                  type="number"
                  min={90}
                  max={2555}
                  value={policy.auditLogsDays}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, auditLogsDays: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={policy.autoAnonymiseRemovedMembers}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, autoAnonymiseRemovedMembers: e.target.checked }))
                }
                className="accent-[#0F4C81]"
              />
              <span>Automatically anonymise simulation telemetry for removed members</span>
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
              >
                Save retention schedule
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {logs.length === 0 ? (
              <p className="p-6 text-slate-500 text-center">No audit entries yet.</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-mono font-semibold text-slate-900 dark:text-white">
                      {l.action}{' '}
                      <span className="font-sans font-normal text-slate-500">
                        · {l.actorName || l.actorEmail || 'System'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{l.summary}</p>
                  </div>
                  <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                    {formatShortDate(l.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

interface PlatformPayload {
  ownerEmail: string;
  totals: {
    organisations: number;
    profiles: number;
    campaigns: number;
    certificates: number;
  };
  organisations: Array<{
    id: number;
    name: string;
    slug: string;
    primaryDomain: string;
    status: string;
    dailyEmailCap: number;
    createdAt: string;
  }>;
  users: Array<{
    id: number;
    displayName: string;
    email: string;
    accountType: string;
    onboardingCompleted: boolean;
    isPlatformAdmin: boolean;
    createdAt: string;
  }>;
}

interface CeoAccessOverviewPayload {
  stripeConfigured: boolean;
  priceMonthlyUsd: number;
  codes: Array<{
    id: number;
    codeHint: string;
    label: string;
    organisationId: number | null;
    organisationName: string | null;
    maxUses: number;
    usedCount: number;
    status: string;
    expiresAt: string | null;
    createdAt: string;
  }>;
  grants: Array<{
    id: number;
    profileId: number;
    displayName: string;
    email: string;
    organisationId: number;
    organisationName: string;
    grantSource: string;
    status: string;
    grantedAt: string;
    revokedAt: string | null;
  }>;
}

export function PlatformAdminPage() {
  const { profile, activeOrg, apiFetch } = useAuth();
  const [data, setData] = useState<PlatformPayload | null>(null);
  const [ceoAccess, setCeoAccess] = useState<CeoAccessOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Activation code generator state
  const [codeLabel, setCodeLabel] = useState('');
  const [codeMaxUses, setCodeMaxUses] = useState('1');
  const [codeOrgId, setCodeOrgId] = useState('');
  const [codeExpiryDays, setCodeExpiryDays] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [revealedCode, setRevealedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadAll = useCallback(async () => {
    if (!profile?.isPlatformAdmin) {
      setLoading(false);
      return;
    }
    try {
      const [overviewRes, ceoRes] = await Promise.all([
        apiFetch<PlatformPayload>('/api/v1/platform/overview'),
        apiFetch<CeoAccessOverviewPayload>('/api/v1/platform/ceo-access'),
      ]);
      setData(overviewRes);
      setCeoAccess(ceoRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load overview.');
    } finally {
      setLoading(false);
    }
  }, [profile?.isPlatformAdmin, apiFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeBusy(true);
    setCodeError(null);
    setCodeNotice(null);
    setCopiedCode(false);
    try {
      const res = await apiFetch<{ rawCode: string }>('/api/v1/platform/activation-codes', {
        method: 'POST',
        body: JSON.stringify({
          label: codeLabel.trim() || 'Trusted CEO Access',
          maxUses: Math.max(1, Math.min(100, Number(codeMaxUses) || 1)),
          organisationId: codeOrgId ? Number(codeOrgId) : null,
          expiresInDays: codeExpiryDays ? Number(codeExpiryDays) : null,
        }),
      });
      setRevealedCode(res.rawCode);
      setCodeLabel('');
      setCodeNotice('Activation code generated. Copy and send it privately now—it is shown only once.');
      await loadAll();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Unable to generate activation code.');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleCopyRevealed = async () => {
    if (!revealedCode) return;
    try {
      await navigator.clipboard.writeText(revealedCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setCodeError('Could not copy automatically. Select the code and press Ctrl/Cmd+C.');
    }
  };

  const handleRevokeCode = async (codeId: number) => {
    setCodeError(null);
    setCodeNotice(null);
    try {
      await apiFetch(`/api/v1/platform/activation-codes/${codeId}/revoke`, { method: 'POST' });
      setCodeNotice('Activation code revoked.');
      await loadAll();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Unable to revoke activation code.');
    }
  };

  const handleRevokeGrant = async (grantId: number) => {
    setCodeError(null);
    setCodeNotice(null);
    try {
      await apiFetch(`/api/v1/platform/ceo-grants/${grantId}/revoke`, { method: 'POST' });
      setCodeNotice('CEO access revoked immediately.');
      await loadAll();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Unable to revoke CEO access.');
    }
  };

  if (!profile?.isPlatformAdmin) {
    return (
      <AppShell breadcrumb="Restricted">
        <EmptyState
          title="Admin access only"
          description="This dashboard is private and locked strictly to the PhishShield site owner."
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      breadcrumb="Owner Admin / Overview"
      action={
        <Link
          to={activeOrg ? '/admin' : '/admin/setup'}
          className="ps-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap"
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>{activeOrg ? 'Open Team Console' : 'Create Team Workspace'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F4C81] dark:text-sky-400" />
              <h1
                className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Owner Admin Dashboard
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              View real sign-ups, manage team workspaces, and run approved practice campaigns.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
          <span>
            <strong>Private owner lock is active:</strong> Only{' '}
            <span className="font-mono">{data?.ownerEmail || profile.email}</span> can open admin
            pages, create workspaces, or run campaigns. Everyone else only sees their personal
            Learning Portal.
          </span>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading || !data ? (
          <SkeletonRows count={4} />
        ) : (
          <>
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCell label="People joined" value={data.totals.profiles} />
              <MetricCell label="Organisations" value={data.totals.organisations} />
              <MetricCell label="Practice campaigns" value={data.totals.campaigns} />
              <MetricCell label="Certificates issued" value={data.totals.certificates} />
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Signed-up people
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {data.users.length} shown
                </span>
              </div>
              {data.users.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">No accounts yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-5 py-3 font-medium">Name</th>
                        <th className="px-4 py-3 font-medium">Email</th>
                        <th className="px-4 py-3 font-medium">Access</th>
                        <th className="px-4 py-3 font-medium">Setup</th>
                        <th className="px-5 py-3 font-medium text-right">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                            {u.displayName}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {u.email}
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusText
                              tone={u.isPlatformAdmin ? 'positive' : 'neutral'}
                              label={u.isPlatformAdmin ? 'Owner Admin' : 'Learner only'}
                            />
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                            {u.onboardingCompleted ? 'Complete' : 'Pending'}
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs text-slate-500">
                            {formatShortDate(u.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Team workspaces
                </h2>
                <Link
                  to="/admin/setup"
                  className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                >
                  + New workspace
                </Link>
              </div>
              {data.organisations.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No team workspace created yet. Set one up whenever you want to invite students
                    or staff and send practice emails.
                  </p>
                  <Link
                    to="/admin/setup"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                  >
                    <span>Create your first workspace</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-5 py-3 font-medium">Workspace</th>
                        <th className="px-4 py-3 font-medium">Domain</th>
                        <th className="px-4 py-3 font-medium">Daily email limit</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-5 py-3 font-medium text-right">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.organisations.map((o) => (
                        <tr key={o.id}>
                          <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                            {o.name}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {o.primaryDomain}
                          </td>
                          <td className="px-4 py-3.5 font-mono tabular-nums text-xs">
                            {o.dailyEmailCap}/day
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusText
                              tone={o.status === 'active' ? 'positive' : 'neutral'}
                              label={o.status}
                            />
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs text-slate-500">
                            {formatShortDate(o.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* CEO Activation Codes & Subscriptions (Owner Only) */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <span>CEO Activation Codes &amp; Subscriptions</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Share free activation codes with trusted folks. Everyone else sees a $
                    {ceoAccess?.priceMonthlyUsd ?? 10}/month subscription button before unlocking the
                    CEO Staff Emails tab.
                  </p>
                </div>
                <Link
                  to="/ceo/staff"
                  className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  Open Staff Emails →
                </Link>
              </div>

              <div className="p-5 space-y-5">
                {codeError && <InlineAlert tone="error" message={codeError} />}
                {codeNotice && <InlineAlert tone="positive" message={codeNotice} />}

                {revealedCode && (
                  <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        New activation code (shown once — save or share it now)
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold tracking-wider text-slate-900 dark:text-white select-all">
                        {revealedCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyRevealed}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCode ? 'Copied!' : 'Copy code'}</span>
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleGenerateCode}
                  className="grid sm:grid-cols-12 gap-3 items-end text-xs sm:text-sm"
                >
                  <div className="sm:col-span-4">
                    <label htmlFor="owner-code-label" className="block text-xs font-medium mb-1">
                      Note / who it is for
                    </label>
                    <input
                      id="owner-code-label"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={codeLabel}
                      onChange={(e) => setCodeLabel(e.target.value)}
                      placeholder="e.g. Trusted CEO - Campus Pilot"
                      className="w-full px-3 py-2 text-xs sm:text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="owner-code-uses" className="block text-xs font-medium mb-1">
                      Max uses
                    </label>
                    <input
                      id="owner-code-uses"
                      type="number"
                      min={1}
                      max={100}
                      value={codeMaxUses}
                      onChange={(e) => setCodeMaxUses(e.target.value)}
                      className="w-full px-3 py-2 font-mono tabular-nums text-xs sm:text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="owner-code-expiry" className="block text-xs font-medium mb-1">
                      Expires (days)
                    </label>
                    <input
                      id="owner-code-expiry"
                      type="number"
                      min={1}
                      max={365}
                      value={codeExpiryDays}
                      onChange={(e) => setCodeExpiryDays(e.target.value)}
                      placeholder="Never"
                      className="w-full px-3 py-2 font-mono tabular-nums text-xs sm:text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="owner-code-org" className="block text-xs font-medium mb-1">
                      Workspace
                    </label>
                    <select
                      id="owner-code-org"
                      value={codeOrgId}
                      onChange={(e) => setCodeOrgId(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">Any new company</option>
                      {data.organisations.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={codeBusy || codeLabel.trim().length < 2}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:text-slate-950 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{codeBusy ? 'Creating...' : 'Generate'}</span>
                    </button>
                  </div>
                </form>

                {ceoAccess && !ceoAccess.stripeConfigured && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Online $10/month card billing is paused (waiting for developers to add payment
                    keys later). Activation codes work right now.
                  </p>
                )}
              </div>

              {/* Generated Activation Codes Table */}
              <div className="border-t border-slate-200 dark:border-slate-800">
                <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>Activation codes</span>
                  <span className="font-mono tabular-nums">{ceoAccess?.codes.length ?? 0}</span>
                </div>
                {!ceoAccess || ceoAccess.codes.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 text-center">
                    No activation codes generated yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-y border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-5 py-2.5 font-medium">Code</th>
                          <th className="px-4 py-2.5 font-medium">Note</th>
                          <th className="px-4 py-2.5 font-medium">Workspace</th>
                          <th className="px-4 py-2.5 font-medium">Uses</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Created</th>
                          <th className="px-5 py-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {ceoAccess.codes.map((c) => {
                          const exhausted = c.usedCount >= c.maxUses;
                          const expired =
                            Boolean(c.expiresAt) && new Date(c.expiresAt!).getTime() < Date.now();
                          const active = c.status === 'active' && !exhausted && !expired;
                          return (
                            <tr key={c.id}>
                              <td className="px-5 py-3 font-mono font-medium text-slate-900 dark:text-white whitespace-nowrap">
                                {c.codeHint}
                              </td>
                              <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                                {c.label}
                              </td>
                              <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                                {c.organisationName || 'Any new company'}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums">
                                {c.usedCount}/{c.maxUses}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <StatusText
                                  tone={active ? 'positive' : c.status === 'revoked' ? 'error' : 'neutral'}
                                  label={
                                    c.status === 'revoked'
                                      ? 'Revoked'
                                      : expired
                                        ? 'Expired'
                                        : exhausted
                                          ? 'Used up'
                                          : 'Active'
                                  }
                                />
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                                {formatShortDate(c.createdAt)}
                              </td>
                              <td className="px-5 py-3 text-right">
                                {c.status === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeCode(c.id)}
                                    className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    Revoke
                                  </button>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Unlocked CEO Accounts Table */}
              <div className="border-t border-slate-200 dark:border-slate-800">
                <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                  <span>Unlocked CEO accounts</span>
                  <span className="font-mono tabular-nums">{ceoAccess?.grants.length ?? 0}</span>
                </div>
                {!ceoAccess || ceoAccess.grants.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 text-center">
                    No CEO accounts have redeemed a code or subscribed yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-y border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-5 py-2.5 font-medium">CEO</th>
                          <th className="px-4 py-2.5 font-medium">Workspace</th>
                          <th className="px-4 py-2.5 font-medium">Source</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Granted</th>
                          <th className="px-5 py-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {ceoAccess.grants.map((g) => (
                          <tr key={g.id}>
                            <td className="px-5 py-3">
                              <p className="font-medium text-slate-900 dark:text-white">
                                {g.displayName}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {g.email}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                              {g.organisationName}
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {g.grantSource === 'stripe_subscription'
                                ? '$10/mo Subscription'
                                : 'Activation code'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <StatusText
                                tone={g.status === 'active' ? 'positive' : 'error'}
                                label={g.status === 'active' ? 'Active' : g.status}
                              />
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {formatShortDate(g.grantedAt)}
                            </td>
                            <td className="px-5 py-3 text-right">
                              {g.status === 'active' ? (
                                <button
                                  type="button"
                                  onClick={() => handleRevokeGrant(g.id)}
                                  className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                >
                                  Revoke
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
