import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  MailPlus,
  Pause,
  Play,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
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
import {
  buildSampleStaffCsv,
  parseBulkPasteStaff,
  parseCsvStaff,
  parseSingleStaffEntry,
} from '../domain/staffImport';

interface CeoWorkspace {
  organisationId: number;
  organisationName: string;
  primaryDomain: string;
  grantSource: string;
  grantedAt: string | null;
}

interface CeoStatusPayload {
  hasAccess: boolean;
  isOwner: boolean;
  priceMonthlyUsd: number;
  stripeConfigured: boolean;
  resendConfigured: boolean;
  workspaces: CeoWorkspace[];
}

interface StaffContactRow {
  id: number;
  email: string;
  fullName: string | null;
  department: string;
  status: 'active' | 'paused' | 'opted_out' | string;
  source: string;
  permissionSignerName: string;
  permissionConfirmedAt: string;
  linkedProfileId: number | null;
  signedUp: boolean;
  optedOutAt: string | null;
  createdAt: string;
}

interface StaffDirectoryPayload {
  organisation: {
    id: number;
    name: string;
    primaryDomain: string;
  };
  resendConfigured: boolean;
  summary: {
    total: number;
    readyForEmail: number;
    signedUp: number;
    optedOut: number;
    paused: number;
    workspaceMembers: number;
  };
  departments: string[];
  contacts: StaffContactRow[];
}

type ImportMode = 'manual' | 'bulk_paste' | 'csv';
type FilterTab = 'all' | 'active' | 'signed_up' | 'paused' | 'opted_out';

function triggerTextDownload(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function CeoStaffEmailsPage() {
  const { profile, apiFetch } = useAuth();
  const { search, navigate } = useRouter();

  const [status, setStatus] = useState<CeoStatusPayload | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [directory, setDirectory] = useState<StaffDirectoryPayload | null>(null);

  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadingDir, setLoadingDir] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Two-step payment-first gate state for non-owners
  const [showUnlockChoices, setShowUnlockChoices] = useState(false);
  const [activationCode, setActivationCode] = useState('');
  const [codeCompanyName, setCodeCompanyName] = useState('');
  const [codeDomain, setCodeDomain] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);

  const [subCompanyName, setSubCompanyName] = useState('');
  const [subDomain, setSubDomain] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [confirmingCheckout, setConfirmingCheckout] = useState(false);

  // Staff import state
  const [importMode, setImportMode] = useState<ImportMode>('manual');
  const [singleEmail, setSingleEmail] = useState('');
  const [singleName, setSingleName] = useState('');
  const [defaultDept, setDefaultDept] = useState('General');
  const [bulkText, setBulkText] = useState('');
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [signerName, setSignerName] = useState('');
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Directory filters & inline confirm delete
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    if (profile?.displayName && !signerName) {
      setSignerName(profile.displayName);
    }
  }, [profile?.displayName, signerName]);

  const loadStatus = useCallback(async () => {
    setError(null);
    try {
      const json = await apiFetch<CeoStatusPayload>('/api/v1/ceo/status');
      setStatus(json);
      setSelectedOrgId((prev) => {
        if (prev && json.workspaces.some((w) => w.organisationId === prev)) return prev;
        return json.workspaces[0]?.organisationId ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check CEO Staff Emails access.');
    } finally {
      setLoadingStatus(false);
    }
  }, [apiFetch]);

  const loadDirectory = useCallback(
    async (orgId: number) => {
      setLoadingDir(true);
      setError(null);
      try {
        const json = await apiFetch<StaffDirectoryPayload>(`/api/v1/ceo/orgs/${orgId}/staff`);
        setDirectory(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load staff email directory.');
      } finally {
        setLoadingDir(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Handle return from Stripe Checkout (?checkout=success&session_id=... or ?checkout=cancelled)
  useEffect(() => {
    const params = new URLSearchParams(search);
    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');
    if (checkoutState === 'cancelled') {
      setNotice('Subscription checkout was cancelled. You can enter an activation code or subscribe anytime.');
      setShowUnlockChoices(true);
      navigate('/ceo/staff', true);
      return;
    }
    if (checkoutState === 'success' && sessionId && !confirmingCheckout) {
      setConfirmingCheckout(true);
      setError(null);
      apiFetch<{ unlocked: boolean; organisationId: number; organisationName?: string }>(
        '/api/v1/ceo/checkout/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        }
      )
        .then(async (res) => {
          setNotice(
            res.organisationName
              ? `Subscription confirmed! Your staff email directory for ${res.organisationName} is now unlocked.`
              : 'Subscription confirmed! Your CEO Staff Emails directory is now unlocked.'
          );
          await loadStatus();
          if (res.organisationId) setSelectedOrgId(res.organisationId);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'We could not confirm your payment yet.');
          setShowUnlockChoices(true);
        })
        .finally(() => {
          setConfirmingCheckout(false);
          navigate('/ceo/staff', true);
        });
    }
  }, [search, apiFetch, loadStatus, navigate, confirmingCheckout]);

  useEffect(() => {
    if (status?.hasAccess && selectedOrgId) {
      loadDirectory(selectedOrgId);
    } else {
      setDirectory(null);
    }
  }, [status?.hasAccess, selectedOrgId, loadDirectory]);

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setRedeemBusy(true);
    try {
      const res = await apiFetch<{
        unlocked: boolean;
        organisationId: number;
        organisationName?: string;
        message: string;
      }>('/api/v1/ceo/redeem-code', {
        method: 'POST',
        body: JSON.stringify({
          code: activationCode.trim(),
          ...(codeCompanyName.trim() ? { companyName: codeCompanyName.trim() } : {}),
          ...(codeDomain.trim() ? { primaryDomain: codeDomain.trim() } : {}),
        }),
      });
      setNotice(res.message || 'Activation code accepted! Your workspace is unlocked.');
      setActivationCode('');
      await loadStatus();
      if (res.organisationId) setSelectedOrgId(res.organisationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify activation code.');
    } finally {
      setRedeemBusy(false);
    }
  };

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCheckoutBusy(true);
    try {
      const res = await apiFetch<{ sessionId: string; checkoutUrl: string }>('/api/v1/ceo/checkout', {
        method: 'POST',
        body: JSON.stringify({
          companyName: subCompanyName.trim(),
          ...(subDomain.trim() ? { primaryDomain: subDomain.trim() } : {}),
        }),
      });
      if (res.checkoutUrl && res.checkoutUrl.startsWith('https://')) {
        window.location.assign(res.checkoutUrl);
      } else {
        setError('Unable to open payment page right now.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start subscription checkout.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const livePreview = useMemo(() => {
    if (importMode === 'manual') {
      if (!singleEmail.trim()) return null;
      return parseSingleStaffEntry({
        email: singleEmail,
        fullName: singleName,
        department: defaultDept,
      });
    }
    if (importMode === 'bulk_paste') {
      if (!bulkText.trim()) return null;
      return parseBulkPasteStaff(bulkText, defaultDept);
    }
    if (!csvText.trim()) return null;
    return parseCsvStaff(csvText, defaultDept);
  }, [importMode, singleEmail, singleName, defaultDept, bulkText, csvText]);

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250_000) {
      setError('CSV file is too large. Please keep uploads under 250 KB (up to 500 emails per batch).');
      return;
    }
    setError(null);
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId) return;
    setError(null);
    setNotice(null);
    setImportBusy(true);
    try {
      const payload =
        importMode === 'manual'
          ? {
              mode: 'manual' as const,
              permissionConfirmed: true as const,
              signerName: signerName.trim(),
              defaultDepartment: defaultDept.trim() || 'General',
              email: singleEmail.trim(),
              fullName: singleName.trim() || undefined,
            }
          : {
              mode: importMode,
              permissionConfirmed: true as const,
              signerName: signerName.trim(),
              defaultDepartment: defaultDept.trim() || 'General',
              rawText: importMode === 'csv' ? csvText : bulkText,
            };

      const res = await apiFetch<{
        added: number;
        skippedExisting: number;
        duplicatesInInput: number;
        invalidCount: number;
        truncated: boolean;
      }>(`/api/v1/ceo/orgs/${selectedOrgId}/staff/import`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const parts = [`Saved ${res.added} new staff email${res.added === 1 ? '' : 's'}`];
      if (res.skippedExisting > 0) parts.push(`${res.skippedExisting} already in your list`);
      if (res.duplicatesInInput > 0) parts.push(`${res.duplicatesInInput} duplicate${res.duplicatesInInput === 1 ? '' : 's'} skipped`);
      if (res.invalidCount > 0) parts.push(`${res.invalidCount} invalid skipped`);
      if (res.truncated) parts.push('stopped at 500 per batch');
      setNotice(`${parts.join(' · ')}.`);

      setSingleEmail('');
      setSingleName('');
      setBulkText('');
      setCsvText('');
      setCsvFileName(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      await loadDirectory(selectedOrgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save staff emails.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleTogglePause = async (contact: StaffContactRow) => {
    if (!selectedOrgId || contact.status === 'opted_out') return;
    setRowBusyId(contact.id);
    setError(null);
    setNotice(null);
    const nextStatus = contact.status === 'paused' ? 'active' : 'paused';
    try {
      await apiFetch(`/api/v1/ceo/orgs/${selectedOrgId}/staff/${contact.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadDirectory(selectedOrgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update staff status.');
    } finally {
      setRowBusyId(null);
    }
  };

  const handleDeleteContact = async (contactId: number) => {
    if (!selectedOrgId) return;
    setRowBusyId(contactId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/ceo/orgs/${selectedOrgId}/staff/${contactId}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      setNotice('Removed email address from your staff directory.');
      await loadDirectory(selectedOrgId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove staff entry.');
    } finally {
      setRowBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    if (!selectedOrgId) return;
    setExportBusy(true);
    setError(null);
    try {
      const csv = await apiFetch<string>(`/api/v1/ceo/orgs/${selectedOrgId}/staff/export`);
      triggerTextDownload(`phishshield-staff-emails-${selectedOrgId}.csv`, csv);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export CSV right now.');
    } finally {
      setExportBusy(false);
    }
  };

  const filteredContacts = useMemo(() => {
    const rows = directory?.contacts ?? [];
    const q = query.trim().toLowerCase();
    return rows.filter((c) => {
      if (statusFilter === 'signed_up' && !c.signedUp) return false;
      if (statusFilter === 'active' && c.status !== 'active') return false;
      if (statusFilter === 'paused' && c.status !== 'paused') return false;
      if (statusFilter === 'opted_out' && c.status !== 'opted_out') return false;
      if (deptFilter !== 'all' && c.department !== deptFilter) return false;
      if (q) {
        const hay = `${c.fullName ?? ''} ${c.email} ${c.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [directory?.contacts, query, deptFilter, statusFilter]);

  const activeWorkspace = status?.workspaces.find((w) => w.organisationId === selectedOrgId) ?? null;

  if (loadingStatus || confirmingCheckout) {
    return (
      <AppShell breadcrumb="Company / CEO Staff Emails">
        <div className="space-y-4">
          {confirmingCheckout && (
            <InlineAlert tone="info" message="Confirming your $10/month subscription with payment processor..." />
          )}
          <SkeletonRows count={5} />
        </div>
      </AppShell>
    );
  }

  // ---------------------------------------------------------------------------
  // LOCKED STATE — Two-step Payment-First Flow (Subscribe -> Code OR $10/month)
  // ---------------------------------------------------------------------------
  if (!status?.hasAccess) {
    const price = status?.priceMonthlyUsd ?? 10;

    return (
      <AppShell breadcrumb="Company / CEO Staff Emails">
        <div className="max-w-3xl mx-auto py-4 sm:py-8 space-y-6">
          {error && <InlineAlert tone="error" message={error} />}
          {notice && <InlineAlert tone="info" message={notice} />}

          {!showUnlockChoices ? (
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-2.5 max-w-xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                    <Lock className="w-3.5 h-3.5" />
                    <span>CEO Workspace Plan</span>
                  </div>
                  <h1
                    className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Send phishing training straight to your workers’ emails
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Unlock your private company Staff Emails directory to upload worker email
                    addresses and train your entire team—even before individual staff sign up on
                    PhishShield.
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    ${price}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">per month · per company</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-sm text-slate-700 dark:text-slate-200">
                {[
                  {
                    title: 'Three fast ways to add emails',
                    desc: 'Add one worker at a time, paste a list from email or WhatsApp, or upload a CSV file.',
                  },
                  {
                    title: 'Works before workers sign up',
                    desc: 'Staff can receive authorised practice tests right away; history links automatically when they join.',
                  },
                  {
                    title: 'Built-in company permission record',
                    desc: 'Records who confirmed written permission to train your staff for clean governance.',
                  },
                  {
                    title: 'Private one-click opt-out link',
                    desc: 'Every outgoing practice email includes a safe opt-out link that respects worker choice.',
                  },
                ].map((item) => (
                  <div key={item.title} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Private to your company only. Your staff list is never visible to other businesses.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowUnlockChoices(true);
                  }}
                  className="ps-btn-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Subscribe</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setShowUnlockChoices(false);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#0F4C81] dark:hover:text-sky-400 cursor-pointer mb-2"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to plan overview</span>
                  </button>
                  <h1
                    className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Choose how to unlock CEO Staff Emails
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Have an activation code from the PhishShield owner? Enter it on the left—or
                    subscribe for ${price}/month on the right.
                  </p>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-5 items-stretch">
                {/* Choice 1: Enter Activation Code */}
                <form
                  onSubmit={handleRedeemCode}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-[#0F4C81]/10 dark:bg-sky-400/15 flex items-center justify-center text-[#0F4C81] dark:text-sky-400 shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                          Enter Activation Code
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          For invited partners and trusted CEOs
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 text-sm">
                      <div>
                        <label
                          htmlFor="ceo-activation-code"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                        >
                          Activation code
                        </label>
                        <input
                          id="ceo-activation-code"
                          type="text"
                          required
                          value={activationCode}
                          onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                          placeholder="PS-CEO-XXXX-XXXX"
                          autoComplete="off"
                          className="w-full px-3.5 py-2.5 font-mono text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="code-company-name"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                        >
                          Company or school name
                        </label>
                        <input
                          id="code-company-name"
                          type="text"
                          value={codeCompanyName}
                          onChange={(e) => setCodeCompanyName(e.target.value)}
                          placeholder="e.g. Horizon Logistics Ltd"
                          className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Required unless your code is already linked to a specific company.
                        </p>
                      </div>
                      <div>
                        <label
                          htmlFor="code-domain"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                        >
                          Work email domain (optional)
                        </label>
                        <input
                          id="code-domain"
                          type="text"
                          value={codeDomain}
                          onChange={(e) => setCodeDomain(e.target.value)}
                          placeholder="horizonlogistics.com"
                          className="w-full px-3.5 py-2 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={redeemBusy || activationCode.trim().length < 6}
                    className="ps-btn-secondary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-[#0F4C81] text-[#0F4C81] hover:bg-[#0F4C81]/5 dark:border-sky-400 dark:text-sky-300 dark:hover:bg-sky-400/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{redeemBusy ? 'Checking code...' : 'Unlock with code'}</span>
                  </button>
                </form>

                {/* Choice 2: Subscribe $10 / month */}
                <form
                  onSubmit={handleStartCheckout}
                  className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-[#0F4C81] dark:bg-sky-400 flex items-center justify-center text-white dark:text-slate-950 shrink-0">
                          <CreditCard className="w-4 h-4" />
                        </div>
                        <div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            Subscribe ${price}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            ${price}/month · cancel anytime
                          </p>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                        ${price}/mo
                      </span>
                    </div>

                    {status?.stripeConfigured ? (
                      <div className="space-y-3 text-sm">
                        <div>
                          <label
                            htmlFor="sub-company-name"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Company or school name
                          </label>
                          <input
                            id="sub-company-name"
                            type="text"
                            required
                            minLength={2}
                            value={subCompanyName}
                            onChange={(e) => setSubCompanyName(e.target.value)}
                            placeholder="e.g. Apex Medical Clinic"
                            className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="sub-domain"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                          >
                            Work email domain (optional)
                          </label>
                          <input
                            id="sub-domain"
                            type="text"
                            value={subDomain}
                            onChange={(e) => setSubDomain(e.target.value)}
                            placeholder="apexclinic.com"
                            className="w-full px-3.5 py-2 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 pt-1">
                        <InlineAlert
                          tone="info"
                          message={`Online payment ($${price}/month) is waiting for developers to add. Please use an activation code on the left to unlock access right now.`}
                        />
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          Need an activation code for your company? Reach out to the PhishShield
                          owner to request one.
                        </p>
                      </div>
                    )}
                  </div>

                  {status?.stripeConfigured ? (
                    <button
                      type="submit"
                      disabled={checkoutBusy || subCompanyName.trim().length < 2}
                      className="ps-btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {checkoutBusy ? 'Opening checkout...' : `Subscribe $${price} / month`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-not-allowed whitespace-nowrap"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Waiting for developers to add</span>
                    </button>
                  )}
                </form>
              </div>
            </div>
          )}
        </div>
      </AppShell>
    );
  }

  // ---------------------------------------------------------------------------
  // UNLOCKED STATE — Owner (all workspaces) OR Verified CEO (own company only)
  // ---------------------------------------------------------------------------
  const canSubmitImport =
    !importBusy &&
    permissionConfirmed &&
    signerName.trim().length >= 2 &&
    Boolean(livePreview && livePreview.valid.length > 0);

  return (
    <AppShell
      breadcrumb={status.isOwner ? 'Owner Admin / Staff Emails' : 'Company / CEO Staff Emails'}
      action={
        <div className="flex items-center gap-2">
          {directory && directory.summary.total > 0 && (
            <button
              type="button"
              disabled={exportBusy}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportBusy ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          )}
          {status.isOwner && selectedOrgId && (
            <Link
              to="/admin/campaigns"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Campaign</span>
            </Link>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <MailPlus className="w-5 h-5 text-[#0F4C81] dark:text-sky-400" />
              <h1
                className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Staff Emails Directory
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Add worker email addresses so authorised phishing practice emails can reach them even
              before they sign up. Every email includes a private opt-out link.
            </p>
          </div>

          {status.workspaces.length > 1 && (
            <div className="w-full sm:w-64">
              <label
                htmlFor="ceo-workspace-select"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Company workspace
              </label>
              <select
                id="ceo-workspace-select"
                value={selectedOrgId ?? ''}
                onChange={(e) => setSelectedOrgId(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-white"
              >
                {status.workspaces.map((w) => (
                  <option key={w.organisationId} value={w.organisationId}>
                    {w.organisationName} ({w.primaryDomain})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeWorkspace && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {activeWorkspace.organisationName}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400 truncate">
                {activeWorkspace.primaryDomain}
              </span>
            </div>
            <StatusText
              tone="positive"
              label={
                activeWorkspace.grantSource === 'owner'
                  ? 'Owner access'
                  : activeWorkspace.grantSource === 'stripe_subscription'
                    ? 'Active $10/mo subscription'
                    : 'Unlocked with activation code'
              }
            />
          </div>
        )}

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {status.workspaces.length === 0 ? (
          <EmptyState
            title="Create your first company workspace"
            description="Set up a workspace first so you can add staff email addresses and schedule safe phishing practice emails."
            actionLabel={status.isOwner ? 'Create Team Workspace' : undefined}
            onAction={status.isOwner ? () => navigate('/admin/setup') : undefined}
          />
        ) : loadingDir && !directory ? (
          <SkeletonRows count={5} />
        ) : (
          <>
            {directory && !directory.resendConfigured && (
              <InlineAlert
                tone="info"
                message="Your staff emails are saved safely now. Real external inbox delivery turns on automatically once the site owner connects the email sending key; workers who sign in with Google can also open practice tests right away inside Practice Inbox."
              />
            )}

            {directory && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCell label="Total staff emails" value={directory.summary.total} />
                <MetricCell label="Ready for email" value={directory.summary.readyForEmail} />
                <MetricCell label="Already signed up" value={directory.summary.signedUp} />
                <MetricCell label="Opted out" value={directory.summary.optedOut} />
              </section>
            )}

            {/* Add Staff Emails Panel */}
            <form
              onSubmit={handleImportSubmit}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Add staff emails
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Add one worker, paste a list, or upload a spreadsheet CSV (up to 500 per batch).
                  </p>
                </div>

                <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden text-xs self-start sm:self-auto">
                  {(
                    [
                      { id: 'manual', label: 'Add One', icon: UserPlus },
                      { id: 'bulk_paste', label: 'Bulk Paste', icon: MailPlus },
                      { id: 'csv', label: 'Upload CSV', icon: FileSpreadsheet },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setImportMode(m.id);
                          setError(null);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          importMode === m.id
                            ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {importMode === 'manual' ? (
                <div className="grid sm:grid-cols-3 gap-4 text-sm">
                  <div>
                    <label
                      htmlFor="staff-email-single"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Worker email address
                    </label>
                    <input
                      id="staff-email-single"
                      type="email"
                      required
                      value={singleEmail}
                      onChange={(e) => setSingleEmail(e.target.value)}
                      placeholder="adaeze@yourcompany.com"
                      className="w-full px-3 py-2 font-mono text-xs sm:text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="staff-name-single"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Full name (optional)
                    </label>
                    <input
                      id="staff-name-single"
                      type="text"
                      value={singleName}
                      onChange={(e) => setSingleName(e.target.value)}
                      placeholder="Adaeze Okafor"
                      className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="staff-dept-single"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Department
                    </label>
                    <input
                      id="staff-dept-single"
                      type="text"
                      value={defaultDept}
                      onChange={(e) => setDefaultDept(e.target.value)}
                      placeholder="Finance"
                      className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ) : importMode === 'bulk_paste' ? (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <label
                      htmlFor="staff-bulk-text"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      Paste worker emails (one per line, comma-separated, or{' '}
                      <span className="font-mono">Name, email, Department</span>)
                    </label>
                    <div className="w-full sm:w-48">
                      <label
                        htmlFor="staff-dept-bulk"
                        className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Default department
                      </label>
                      <input
                        id="staff-dept-bulk"
                        type="text"
                        value={defaultDept}
                        onChange={(e) => setDefaultDept(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <textarea
                    id="staff-bulk-text"
                    rows={5}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={`adaeze.okafor@company.com\nChinedu Bello <chinedu@company.com>\nAmina Yusuf, amina@company.com, Human Resources`}
                    className="w-full px-3 py-2.5 font-mono text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.txt,text/csv"
                        onChange={handleCsvFileChange}
                        className="sr-only"
                        id="staff-csv-upload"
                      />
                      <label
                        htmlFor="staff-csv-upload"
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{csvFileName ? `Selected: ${csvFileName}` : 'Choose CSV file'}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          triggerTextDownload('phishshield-staff-sample.csv', buildSampleStaffCsv())
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download sample CSV</span>
                      </button>
                    </div>
                    <div className="w-full sm:w-48">
                      <label
                        htmlFor="staff-dept-csv"
                        className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Fallback department
                      </label>
                      <input
                        id="staff-dept-csv"
                        type="text"
                        value={defaultDept}
                        onChange={(e) => setDefaultDept(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Include columns named <span className="font-mono">name</span>,{' '}
                    <span className="font-mono">email</span>, and{' '}
                    <span className="font-mono">department</span> (only{' '}
                    <span className="font-mono">email</span> is required).
                  </p>
                </div>
              )}

              {/* Live client-side preview counts */}
              {livePreview && (
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {livePreview.valid.length} valid
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {livePreview.duplicates.length} duplicate
                    </span>
                    <span
                      className={
                        livePreview.invalid.length > 0
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {livePreview.invalid.length} invalid
                    </span>
                    {livePreview.truncated && (
                      <span className="text-amber-700 dark:text-amber-400">
                        (limit {livePreview.maxBatchSize} per batch)
                      </span>
                    )}
                  </div>
                  {livePreview.invalid.length > 0 && (
                    <p className="text-slate-600 dark:text-slate-400 truncate">
                      Check line {livePreview.invalid[0].line}:{' '}
                      <span className="font-mono">{livePreview.invalid[0].raw || '(blank)'}</span> —{' '}
                      {livePreview.invalid[0].reason}
                    </p>
                  )}
                </div>
              )}

              {/* Mandatory written company permission consent */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="grid sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label
                      htmlFor="permission-signer"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Authorised leader / signer name
                    </label>
                    <input
                      id="permission-signer"
                      type="text"
                      required
                      minLength={2}
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                    <span>Recorded with date and time in your company safety log.</span>
                  </p>
                </div>

                <label className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={permissionConfirmed}
                    onChange={(e) => setPermissionConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[#0F4C81]"
                  />
                  <span>
                    I confirm our organisation has written company permission to send safe phishing
                    awareness practice emails to these staff addresses. Every outgoing email will
                    include a private one-click opt-out link and will never ask for real passwords.
                  </span>
                </label>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={!canSubmitImport}
                    className="ps-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <MailPlus className="w-4 h-4" />
                    <span>
                      {importBusy
                        ? 'Saving emails...'
                        : livePreview && livePreview.valid.length > 1
                          ? `Save ${livePreview.valid.length} staff emails`
                          : 'Save staff email'}
                    </span>
                  </button>
                </div>
              </div>
            </form>

            {/* High-density Staff Directory Table */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="inline-flex flex-wrap rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden text-xs self-start">
                  {(
                    [
                      { id: 'all', label: `All (${directory?.summary.total ?? 0})` },
                      { id: 'active', label: `Ready (${directory?.summary.readyForEmail ?? 0})` },
                      { id: 'signed_up', label: `Signed up (${directory?.summary.signedUp ?? 0})` },
                      { id: 'paused', label: `Paused (${directory?.summary.paused ?? 0})` },
                      { id: 'opted_out', label: `Opted out (${directory?.summary.optedOut ?? 0})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-3 py-1.5 font-medium whitespace-nowrap cursor-pointer font-mono tabular-nums ${
                        statusFilter === tab.id
                          ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search name or email..."
                      className="w-full sm:w-52 pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  {directory && directory.departments.length > 0 && (
                    <select
                      aria-label="Filter by department"
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      <option value="all">All departments</option>
                      {directory.departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {filteredContacts.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {directory && directory.summary.total > 0
                    ? 'No staff emails match your current filter.'
                    : 'No staff email addresses added yet. Use the form above to add your first worker or upload a CSV file.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-5 py-3 font-medium">Worker</th>
                        <th className="px-4 py-3 font-medium">Department</th>
                        <th className="px-4 py-3 font-medium">Account</th>
                        <th className="px-4 py-3 font-medium">Email status</th>
                        <th className="px-4 py-3 font-medium">Added</th>
                        <th className="px-5 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredContacts.map((c) => {
                        const busy = rowBusyId === c.id;
                        return (
                          <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/30">
                            <td className="px-5 py-3">
                              <p className="font-medium text-slate-900 dark:text-white">
                                {c.fullName || '—'}
                              </p>
                              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                {c.email}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                              {c.department}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {c.signedUp ? 'Signed up' : 'Not signed up yet'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <StatusText
                                tone={
                                  c.status === 'active'
                                    ? 'positive'
                                    : c.status === 'paused'
                                      ? 'caution'
                                      : 'error'
                                }
                                label={
                                  c.status === 'active'
                                    ? 'Ready'
                                    : c.status === 'paused'
                                      ? 'Paused'
                                      : 'Opted out'
                                }
                              />
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                              {formatShortDate(c.createdAt)}
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {c.status !== 'opted_out' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleTogglePause(c)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                                  >
                                    {c.status === 'paused' ? (
                                      <>
                                        <Play className="w-3 h-3" />
                                        <span>Resume</span>
                                      </>
                                    ) : (
                                      <>
                                        <Pause className="w-3 h-3" />
                                        <span>Pause</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                {confirmDeleteId === c.id ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleDeleteContact(c.id)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmDeleteId(c.id)}
                                    aria-label={`Remove ${c.email}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-800 cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Remove</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
