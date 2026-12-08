import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Download,
  Plus,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  formatShortDate,
  InlineAlert,
  MetricCell,
  SkeletonRows,
  StatusText,
} from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { PHISHING_TOPICS } from '../domain/topics';

export function AdminCurriculumPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyProg, setBusyProg] = useState(false);
  const [busyLesson, setBusyLesson] = useState(false);

  // Programme form
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pDays, setPDays] = useState('45');
  const [pScore, setPScore] = useState('80');
  const [pLessons, setPLessons] = useState('6');
  const [pRefs, setPRefs] = useState('2');

  // Lesson form
  const [lTitle, setLTitle] = useState('');
  const [lTopic, setLTopic] = useState('payment_fraud');
  const [lDiff, setLDiff] = useState<'foundation' | 'intermediate' | 'applied'>('intermediate');
  const [lMinutes, setLMinutes] = useState('4');
  const [lSummary, setLSummary] = useState('');
  const [lHeading, setLHeading] = useState('');
  const [lBody, setLBody] = useState('');
  const [lChecklist, setLChecklist] = useState(
    'Verify supplier bank detail updates via a known callback number.\nCompare sender domain spelling letter by letter.\nEscalate urgent payment changes to finance leadership.'
  );
  const [lQuestion, setLQuestion] = useState('');
  const [lOpt0, setLOpt0] = useState('');
  const [lOpt1, setLOpt1] = useState('');
  const [lOpt2, setLOpt2] = useState('');
  const [lCorrect, setLCorrect] = useState(1);
  const [lExplanation, setLExplanation] = useState('');

  // Pick up optional AI starter draft stored in sessionStorage
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('phishshield_lesson_draft');
      if (!raw) return;
      sessionStorage.removeItem('phishshield_lesson_draft');
      const d = JSON.parse(raw) as {
        topicKey?: string;
        title?: string;
        summary?: string;
        heading?: string;
        body?: string;
        checklist?: string[];
        questionPrompt?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
      };
      if (d.topicKey) setLTopic(d.topicKey);
      if (d.title) setLTitle(d.title);
      if (d.summary) setLSummary(d.summary);
      if (d.heading) setLHeading(d.heading);
      if (d.body) setLBody(d.body);
      if (Array.isArray(d.checklist) && d.checklist.length > 0) {
        setLChecklist(d.checklist.join('\n'));
      }
      if (d.questionPrompt) setLQuestion(d.questionPrompt);
      if (Array.isArray(d.options) && d.options.length === 3) {
        setLOpt0(d.options[0]);
        setLOpt1(d.options[1]);
        setLOpt2(d.options[2]);
      }
      if (typeof d.correctIndex === 'number') setLCorrect(d.correctIndex);
      if (d.explanation) setLExplanation(d.explanation);
      setNotice('Loaded draft from AI Intelligence assistant. Review every line before publishing.');
    } catch {
      // ignore malformed draft
    }
  }, []);

  if (!activeOrg) return null;

  const handleCreateProgramme = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyProg(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/programmes`, {
        method: 'POST',
        body: JSON.stringify({
          title: pTitle.trim(),
          description: pDesc.trim(),
          durationDays: Number(pDays),
          minAssessmentScore: Number(pScore),
          requiredLessonsCount: Number(pLessons),
          requiredSimReflections: Number(pRefs),
        }),
      });
      setPTitle('');
      setPDesc('');
      setNotice('Custom organisation programme published to your team’s Programmes list.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create programme.');
    } finally {
      setBusyProg(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyLesson(true);
    setError(null);
    setNotice(null);
    const items = lChecklist
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (items.length === 0) {
      setError('Include at least one verification checklist item.');
      setBusyLesson(false);
      return;
    }
    try {
      await apiFetch(`/api/v1/orgs/${activeOrg.organisationId}/lessons`, {
        method: 'POST',
        body: JSON.stringify({
          title: lTitle.trim(),
          topicKey: lTopic,
          difficulty: lDiff,
          estimatedMinutes: Number(lMinutes) || 4,
          summary: lSummary.trim(),
          heading: lHeading.trim(),
          body: lBody.trim(),
          checklist: items.slice(0, 6),
          questionPrompt: lQuestion.trim(),
          options: [lOpt0.trim(), lOpt1.trim(), lOpt2.trim()],
          correctIndex: lCorrect,
          explanation: lExplanation.trim(),
        }),
      });
      setLTitle('');
      setLSummary('');
      setLHeading('');
      setLBody('');
      setLQuestion('');
      setLOpt0('');
      setLOpt1('');
      setLOpt2('');
      setLExplanation('');
      setNotice('Custom micro-lesson published to your organisation’s Micro-Lessons library.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish micro-lesson.');
    } finally {
      setBusyLesson(false);
    }
  };

  return (
    <AppShell breadcrumb="Organisation Console / Curriculum Authoring">
      <div className="space-y-8">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Custom Programmes & Micro-Lessons
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Tailor awareness tracks and safe plain-text micro-lessons specifically for your
            organisation’s workflows and policies.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        <div className="grid lg:grid-cols-2 gap-6 items-start">
          {/* Custom programme */}
          <form
            onSubmit={handleCreateProgramme}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-sm"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>Create custom programme</span>
            </h2>
            <div>
              <label className="block text-xs font-medium mb-1">Programme title</label>
              <input
                required
                minLength={4}
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="Finance & Procurement Verification Track"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                placeholder="Focused training on supplier change requests, executive impersonation, and out-of-band verification."
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Duration (7–365 days)</label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={pDays}
                  onChange={(e) => setPDays(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Min pass score (%)</label>
                <input
                  type="number"
                  min={60}
                  max={100}
                  value={pScore}
                  onChange={(e) => setPScore(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Required lessons</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={pLessons}
                  onChange={(e) => setPLessons(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Required reflections</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={pRefs}
                  onChange={(e) => setPRefs(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyProg}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer disabled:opacity-50"
              >
                {busyProg ? 'Publishing...' : 'Publish programme'}
              </button>
            </div>
          </form>

          {/* Custom micro-lesson */}
          <form
            onSubmit={handleCreateLesson}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4 text-sm"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
              <span>Publish custom micro-lesson</span>
            </h2>
            <div>
              <label className="block text-xs font-medium mb-1">Lesson title</label>
              <input
                required
                minLength={4}
                value={lTitle}
                onChange={(e) => setLTitle(e.target.value)}
                placeholder="Verifying Vendor Bank-Detail Changes"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Topic</label>
                <select
                  value={lTopic}
                  onChange={(e) => setLTopic(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {PHISHING_TOPICS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Difficulty</label>
                <select
                  value={lDiff}
                  onChange={(e) =>
                    setLDiff(e.target.value as 'foundation' | 'intermediate' | 'applied')
                  }
                  className="w-full px-2.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="foundation">Foundation</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="applied">Applied</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Est. minutes</label>
                <input
                  type="number"
                  min={1}
                  max={45}
                  value={lMinutes}
                  onChange={(e) => setLMinutes(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Short summary</label>
              <input
                required
                minLength={10}
                value={lSummary}
                onChange={(e) => setLSummary(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section heading</label>
              <input
                required
                minLength={3}
                value={lHeading}
                onChange={(e) => setLHeading(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Lesson body (plain text)</label>
              <textarea
                required
                minLength={15}
                rows={3}
                value={lBody}
                onChange={(e) => setLBody(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Checklist items (one per line, up to 6)
              </label>
              <textarea
                required
                rows={3}
                value={lChecklist}
                onChange={(e) => setLChecklist(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Checkpoint question</label>
              <input
                required
                minLength={8}
                value={lQuestion}
                onChange={(e) => setLQuestion(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="grid gap-2">
              <input
                required
                placeholder="Option 1"
                value={lOpt0}
                onChange={(e) => setLOpt0(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                required
                placeholder="Option 2"
                value={lOpt1}
                onChange={(e) => setLOpt1(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                required
                placeholder="Option 3"
                value={lOpt2}
                onChange={(e) => setLOpt2(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={lCorrect}
                onChange={(e) => setLCorrect(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value={0}>Correct answer: Option 1</option>
                <option value={1}>Correct answer: Option 2</option>
                <option value={2}>Correct answer: Option 3</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Answer explanation</label>
              <input
                required
                minLength={8}
                value={lExplanation}
                onChange={(e) => setLExplanation(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busyLesson}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer disabled:opacity-50"
              >
                {busyLesson ? 'Publishing...' : 'Publish micro-lesson'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}

interface AnalyticsPayload {
  minCohortSize: number;
  avgAssessmentScore: number;
  totalEvents: number;
  cohorts: Array<{
    department: string;
    participants: number;
    delivered: number;
    reported: number;
    clicked: number;
    reflectionsCompleted: number;
    lessonsCompleted: number;
    grouped?: boolean;
    reportRatePct: number;
    interactionRatePct: number;
  }>;
  campaignSeries: Array<{
    name: string;
    date: string;
    reportRatePct: number;
    interactionRatePct: number;
    delivered: number;
  }>;
}

export function AdminAnalyticsPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canExport = activeOrg?.role === 'owner' || activeOrg?.role === 'admin';

  useEffect(() => {
    if (!activeOrg) return;
    apiFetch<AnalyticsPayload>(`/api/v1/orgs/${activeOrg.organisationId}/analytics`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, [activeOrg, apiFetch]);

  const handleExportCsv = async () => {
    if (!activeOrg) return;
    setError(null);
    try {
      const csv = await apiFetch<string>(
        `/api/v1/orgs/${activeOrg.organisationId}/analytics/export`
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `phishshield-${activeOrg.organisationSlug}-analytics.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export CSV.');
    }
  };

  if (!activeOrg) return null;

  return (
    <AppShell
      breadcrumb="Organisation Console / Cohort Analytics"
      action={
        canExport ? (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Group Progress Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Simple department trends designed to help people learn. Groups smaller than{' '}
            <span className="font-mono font-semibold">{data?.minCohortSize ?? 5}</span> people are
            grouped together automatically to protect individual privacy.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading || !data ? (
          <SkeletonRows count={5} />
        ) : (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <MetricCell
                label="Average quiz score"
                value={data.avgAssessmentScore > 0 ? `${data.avgAssessmentScore}%` : '—'}
                sublabel="Across active members"
              />
              <MetricCell
                label="Privacy group minimum"
                value={`${data.minCohortSize}+ people`}
                sublabel="Smallest group shown separately"
              />
              <MetricCell
                label="Recorded practice actions"
                value={data.totalEvents}
                sublabel="100% real activity"
              />
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                Reporting vs debrief interaction rate by campaign
              </h2>
              {data.campaignSeries.length === 0 ? (
                <p className="py-12 text-sm text-slate-500 text-center">
                  Dispatch an approved campaign to plot verified reporting and debrief rates.
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.campaignSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#64748b" />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} stroke="#64748b" />
                      <Tooltip />
                      <Legend />
                      <Bar
                        dataKey="reportRatePct"
                        name="Reported suspicious (%)"
                        fill="#059669"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="interactionRatePct"
                        name="Opened debrief (%)"
                        fill="#0F4C81"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Private department breakdown
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-5 py-3 font-medium">Department group</th>
                      <th className="px-4 py-3 font-medium text-right">Members</th>
                      <th className="px-4 py-3 font-medium text-right">Delivered</th>
                      <th className="px-4 py-3 font-medium text-right">Report rate</th>
                      <th className="px-4 py-3 font-medium text-right">Debrief rate</th>
                      <th className="px-4 py-3 font-medium text-right">Reflections</th>
                      <th className="px-5 py-3 font-medium text-right">Lessons done</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data.cohorts.map((c) => (
                      <tr key={c.department}>
                        <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                          {c.department}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {c.participants}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {c.delivered}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {c.delivered > 0 ? `${c.reportRatePct}%` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {c.delivered > 0 ? `${c.interactionRatePct}%` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {c.reflectionsCompleted}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                          {c.lessonsCompleted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

interface AiUsagePayload {
  openaiConfigured: boolean;
  model: string;
  aiEnabled: boolean;
  monthlyTokenCap: number;
  recentTokensUsed: number;
  recentCostUsd: number;
  ledger: Array<{
    id: number;
    featureName: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    createdAt: string;
  }>;
}

export function AdminAiPage() {
  const { activeOrg, apiFetch } = useAuth();
  const [usage, setUsage] = useState<AiUsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sumBusy, setSumBusy] = useState(false);
  const [summary, setSummary] = useState<{
    source: string;
    note: string;
    feedbackCount: number;
    executiveSummary: string;
    topThemes: string[];
    suggestedRefreshTopics: string[];
    toneNote: string;
  } | null>(null);

  const [draftTopic, setDraftTopic] = useState('safe_verification');
  const [audienceContext, setAudienceContext] = useState('Remote customer operations team');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftResult, setDraftResult] = useState<{
    source: string;
    note: string;
    draft: {
      title: string;
      summary: string;
      heading: string;
      body: string;
      checklist: string[];
      questionPrompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
    };
  } | null>(null);
  const [pushedNotice, setPushedNotice] = useState<string | null>(null);

  const loadUsage = useCallback(async () => {
    if (!activeOrg) return;
    try {
      const json = await apiFetch<AiUsagePayload>(
        `/api/v1/orgs/${activeOrg.organisationId}/ai/usage`
      );
      setUsage(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI ledger.');
    } finally {
      setLoading(false);
    }
  }, [activeOrg, apiFetch]);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  const handleSummarise = async () => {
    if (!activeOrg) return;
    setSumBusy(true);
    setError(null);
    try {
      const res = await apiFetch<NonNullable<typeof summary>>(
        `/api/v1/orgs/${activeOrg.organisationId}/ai/feedback-summary`,
        { method: 'POST' }
      );
      setSummary(res);
      await loadUsage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to summarise feedback.');
    } finally {
      setSumBusy(false);
    }
  };

  const handleDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setDraftBusy(true);
    setError(null);
    setPushedNotice(null);
    try {
      const res = await apiFetch<NonNullable<typeof draftResult>>(
        `/api/v1/orgs/${activeOrg.organisationId}/ai/draft-lesson`,
        {
          method: 'POST',
          body: JSON.stringify({ topicKey: draftTopic, audienceContext }),
        }
      );
      setDraftResult(res);
      await loadUsage();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate lesson draft.');
    } finally {
      setDraftBusy(false);
    }
  };

  const handleSendToAuthor = () => {
    if (!draftResult) return;
    sessionStorage.setItem(
      'phishshield_lesson_draft',
      JSON.stringify({ topicKey: draftTopic, ...draftResult.draft })
    );
    window.history.pushState({}, '', '/admin/curriculum');
    window.dispatchEvent(new PopStateEvent('popstate'));
    setPushedNotice('Draft opened in Curriculum Authoring.');
  };

  if (!activeOrg) return null;

  return (
    <AppShell breadcrumb="Organisation Console / AI Intelligence">
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Smart Feedback & Lesson Helper
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Turns learner comments into quick, private summaries and helps draft new plain-English
            lessons. Personal names and emails are always removed first.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {pushedNotice && <InlineAlert tone="positive" message={pushedNotice} />}

        {loading || !usage ? (
          <SkeletonRows count={4} />
        ) : (
          <>
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCell
                label="Current mode"
                value={usage.openaiConfigured ? 'Smart AI' : 'Built-in'}
                sublabel={
                  usage.openaiConfigured
                    ? 'Connected and ready'
                    : 'Using built-in rule guide'
                }
              />
              <MetricCell
                label="Monthly usage limit"
                value={usage.monthlyTokenCap.toLocaleString()}
                sublabel={usage.aiEnabled ? 'Helper turned on' : 'Helper paused'}
              />
              <MetricCell
                label="Recent usage"
                value={usage.recentTokensUsed.toLocaleString()}
                sublabel="Last 30 requests"
              />
              <MetricCell
                label="Estimated cost"
                value={`$${usage.recentCostUsd.toFixed(4)}`}
                sublabel="Approximate recent spend"
              />
            </section>

            <div className="grid lg:grid-cols-2 gap-6 items-start">
              {/* Group feedback summary */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <span>Group feedback summary</span>
                  </h2>
                  <button
                    type="button"
                    disabled={sumBusy}
                    onClick={handleSummarise}
                    className="ps-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {sumBusy ? 'Reading notes...' : 'Create summary'}
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Summarises private learner comments without showing any individual names or
                  emails. Made for improving lessons — never for punishing staff.
                </p>

                {summary && (
                  <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-sm">
                    <div className="flex items-center justify-between text-xs">
                      <StatusText
                        tone={summary.source === 'openai' ? 'positive' : 'accent'}
                        label={summary.source === 'openai' ? 'Smart AI summary' : 'Built-in summary'}
                      />
                      <span className="font-mono text-slate-500">
                        {summary.feedbackCount} entries
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                      {summary.executiveSummary}
                    </p>
                    {summary.topThemes.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        {summary.topThemes.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-xs text-slate-500">{summary.note}</p>
                  </div>
                )}
              </section>

              {/* Trainer lesson draft assistant */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Trainer micro-lesson draft assistant
                </h2>
                <form onSubmit={handleDraft} className="space-y-3 text-sm">
                  <div>
                    <label className="block text-xs font-medium mb-1">Phishing topic</label>
                    <select
                      value={draftTopic}
                      onChange={(e) => setDraftTopic(e.target.value)}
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
                    <label className="block text-xs font-medium mb-1">Audience context</label>
                    <input
                      maxLength={200}
                      value={audienceContext}
                      onChange={(e) => setAudienceContext(e.target.value)}
                      className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={draftBusy}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer disabled:opacity-50"
                  >
                    {draftBusy ? 'Drafting...' : 'Draft micro-lesson'}
                  </button>
                </form>

                {draftResult && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      {draftResult.draft.title}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{draftResult.draft.summary}</p>
                    <p className="text-slate-500">{draftResult.note}</p>
                    <button
                      type="button"
                      onClick={handleSendToAuthor}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md border border-[#0F4C81] text-[#0F4C81] dark:border-sky-400 dark:text-sky-400 cursor-pointer"
                    >
                      Open in Curriculum Authoring to review & publish
                    </button>
                  </div>
                )}
              </section>
            </div>

            {/* Token ledger */}
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Smart helper usage history
                </h2>
              </div>
              {usage.ledger.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  No smart AI summaries run yet. Built-in summaries are free and use no extra quota.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Feature</th>
                        <th className="px-4 py-2.5 font-medium">Model</th>
                        <th className="px-4 py-2.5 font-medium text-right">Prompt / Comp</th>
                        <th className="px-4 py-2.5 font-medium text-right">Est. USD</th>
                        <th className="px-4 py-2.5 font-medium text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {usage.ledger.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-mono">{r.featureName}</td>
                          <td className="px-4 py-2.5 font-mono">{r.model}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {r.promptTokens} / {r.completionTokens}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            ${r.estimatedCostUsd.toFixed(5)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                            {formatShortDate(r.createdAt)}
                          </td>
                        </tr>
                      ))}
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
