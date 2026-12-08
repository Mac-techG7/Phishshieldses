import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Flag,
  Mail,
  Paperclip,
  Plus,
  ShieldAlert,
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
import { useRouter } from '../lib/router';
import type { RedFlagIndicator, SimulationBodyBlock } from '../db/schema';

interface InboxMessage {
  id: number;
  simToken: string;
  campaignId: number | null;
  deliveryChannel: string;
  deliveryStatus: string;
  inboxReadAt: string | null;
  outcome: string;
  dispatchedAt: string | null;
  createdAt: string;
  templateTitle?: string;
  title: string;
  categoryLabel: string;
  topicLabel: string;
  difficulty: string;
  senderDisplayName: string;
  senderAddressPreview: string;
  subjectLine: string;
  previewSnippet: string;
  bodyBlocks: SimulationBodyBlock[];
}

interface AvailableTemplate {
  id: number;
  title: string;
  categoryLabel: string;
  difficulty: string;
}

export function InboxSimulatorPage() {
  const { apiFetch } = useAuth();
  const { navigate } = useRouter();

  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [templates, setTemplates] = useState<AvailableTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportFeedback, setReportFeedback] = useState<{
    message: string;
    redFlags: RedFlagIndicator[];
  } | null>(null);

  const loadInbox = useCallback(async () => {
    setError(null);
    try {
      const json = await apiFetch<{
        messages: InboxMessage[];
        availableTemplates: AvailableTemplate[];
      }>('/api/v1/learn/inbox');
      setMessages(json.messages);
      setTemplates(json.availableTemplates);
      setSelectedId((prev) => {
        if (prev && json.messages.some((m) => m.id === prev)) return prev;
        return json.messages[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load simulation inbox.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const activeMessage = messages.find((m) => m.id === selectedId) ?? null;

  const handleSelectMessage = async (msg: InboxMessage) => {
    setSelectedId(msg.id);
    setReportFeedback(null);
    if (!msg.inboxReadAt) {
      try {
        await apiFetch(`/api/v1/learn/inbox/${msg.id}/open`, { method: 'POST' });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id ? { ...m, inboxReadAt: new Date().toISOString() } : m
          )
        );
      } catch {
        // Non-blocking read marker
      }
    }
  };

  const handleSendPractice = async () => {
    setSending(true);
    setError(null);
    setReportFeedback(null);
    try {
      const payload = selectedTemplateId ? { templateId: Number(selectedTemplateId) } : {};
      const res = await apiFetch<{ recipientId: number }>('/api/v1/learn/inbox/practice', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadInbox();
      setSelectedId(res.recipientId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to deliver practice exercise.');
    } finally {
      setSending(false);
    }
  };

  const handleReport = async (msg: InboxMessage) => {
    setReporting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        reported: boolean;
        message: string;
        redFlags: RedFlagIndicator[];
      }>(`/api/v1/learn/inbox/${msg.id}/report`, { method: 'POST' });
      setReportFeedback({ message: res.message, redFlags: res.redFlags });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, outcome: 'reported', inboxReadAt: m.inboxReadAt ?? new Date().toISOString() }
            : m
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record report.');
    } finally {
      setReporting(false);
    }
  };

  const renderOutcome = (outcome: string) => {
    if (outcome === 'reported') return <StatusText tone="positive" label="Reported" />;
    if (outcome === 'clicked_and_learned')
      return <StatusText tone="accent" label="Reflected" />;
    if (outcome === 'clicked_only')
      return <StatusText tone="caution" label="Reviewed link" />;
    return <StatusText tone="neutral" label="Awaiting decision" />;
  };

  return (
    <AppShell breadcrumb="Learning Portal / Safe Inbox Simulator">
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1
              className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Safe In-App Inbox Simulator
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Practise inspecting realistic, authorised training emails. Report suspicious messages
              for immediate recognition, or follow a link to explore the guided educational debrief.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Choose practice scenario"
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 max-w-xs"
            >
              <option value="">Next unseen scenario (auto)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.categoryLabel})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSendPractice}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{sending ? 'Delivering...' : 'Send Practice Exercise'}</span>
            </button>
          </div>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading ? (
          <SkeletonRows count={5} />
        ) : messages.length === 0 ? (
          <EmptyState
            title="Your practice inbox is empty"
            description="Deliver a safe authorised training scenario right into this sandbox inbox to practise spotting suspicious senders, links, and urgency cues."
            actionLabel="Send Practice Exercise"
            onAction={handleSendPractice}
          />
        ) : (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Message list */}
            <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {messages.map((m) => {
                const isSelected = m.id === activeMessage?.id;
                const unread = !m.inboxReadAt;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMessage(m)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0F4C81]/8 dark:bg-sky-400/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`truncate ${
                          unread
                            ? 'font-semibold text-slate-900 dark:text-white'
                            : 'font-medium text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.senderDisplayName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {formatShortDate(m.dispatchedAt || m.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-sm truncate ${
                        unread
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {m.subjectLine}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {m.previewSnippet}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {m.campaignId ? 'Org exercise' : 'Self practice'} · {m.difficulty}
                      </span>
                      {renderOutcome(m.outcome)}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Email reader stage */}
            <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {activeMessage ? (
                <>
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <Mail className="w-3.5 h-3.5" />
                      <span>
                        Controlled sandbox · {activeMessage.categoryLabel} ·{' '}
                        {activeMessage.difficulty}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={reporting || activeMessage.outcome === 'reported'}
                        onClick={() => handleReport(activeMessage)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>
                          {activeMessage.outcome === 'reported'
                            ? 'Reported as Suspicious'
                            : reporting
                            ? 'Reporting...'
                            : 'Report as Suspicious'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="p-6 space-y-5">
                    {reportFeedback && (
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
                        <div className="flex items-start gap-2 text-sm text-emerald-900 dark:text-emerald-200">
                          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                          <div>
                            <p className="font-semibold">Positive recognition recorded</p>
                            <p className="mt-0.5 text-xs leading-relaxed">
                              {reportFeedback.message} This counts toward your interactive
                              reflection criteria and advances spaced repetition.
                            </p>
                          </div>
                        </div>
                        {reportFeedback.redFlags.length > 0 && (
                          <div className="pt-2 border-t border-emerald-200 dark:border-emerald-900/60 space-y-1.5">
                            <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                              Key indicators built into this exercise:
                            </p>
                            {reportFeedback.redFlags.map((rf) => (
                              <p
                                key={rf.id}
                                className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed"
                              >
                                <span className="font-semibold">{rf.label}:</span> {rf.explanation}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Headers */}
                    <div className="space-y-1.5 pb-4 border-b border-slate-200 dark:border-slate-800">
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {activeMessage.subjectLine}
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-medium text-slate-500 dark:text-slate-400">From:</span>{' '}
                        <span className="font-semibold">{activeMessage.senderDisplayName}</span>{' '}
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          &lt;{activeMessage.senderAddressPreview}&gt;
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Received {formatShortDate(activeMessage.dispatchedAt || activeMessage.createdAt)} ·{' '}
                        {activeMessage.outcome === 'reported'
                          ? 'Reported cleanly'
                          : 'Inspect headers and destination URL before clicking'}
                      </p>
                    </div>

                    {/* Structured safe body blocks — zero raw HTML */}
                    <div className="space-y-4 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {activeMessage.bodyBlocks.map((block, idx) => {
                        if (block.type === 'greeting') {
                          return <p key={idx}>{block.text}</p>;
                        }
                        if (block.type === 'meta') {
                          return (
                            <p
                              key={idx}
                              className="text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded px-3 py-2 text-slate-600 dark:text-slate-300"
                            >
                              {block.text}
                            </p>
                          );
                        }
                        if (block.type === 'attachment_label') {
                          return (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono text-slate-700 dark:text-slate-300"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>{block.text} (preview label only — no file attached)</span>
                            </div>
                          );
                        }
                        if (block.type === 'cta') {
                          return (
                            <div key={idx} className="pt-2 space-y-1.5">
                              <button
                                type="button"
                                onClick={() => navigate(`/sim/${activeMessage.simToken}`)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 cursor-pointer"
                              >
                                <span>{block.text}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              {block.displayUrl && (
                                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                                  Link preview: {block.displayUrl}
                                </p>
                              )}
                            </div>
                          );
                        }
                        if (block.type === 'signature') {
                          return (
                            <p
                              key={idx}
                              className="pt-2 text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line"
                            >
                              {block.text}
                            </p>
                          );
                        }
                        return <p key={idx}>{block.text}</p>;
                      })}
                    </div>

                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
                      <span className="flex items-start gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        <span>
                          Every link inside this simulator routes strictly to a safe PhishShield
                          educational briefing. No passwords are ever requested.
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/sim/${activeMessage.simToken}`)}
                        className="font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open debrief
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Select a message from the left list to inspect it.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
