import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Info,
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
import { Link, useRouter } from '../lib/router';
import { PHISHING_TOPICS } from '../domain/topics';
import type { LessonBlock } from '../db/schema';

interface ProgrammeRow {
  id: number;
  title: string;
  description: string;
  durationDays: number;
  minAssessmentScore: number;
  requiredLessonsCount: number;
  requiredSimReflections: number;
  organisationId: number | null;
  enrolment: {
    id: number;
    status: string;
    startedAt: string;
    targetEndAt: string;
    currentStreakDays: number;
  } | null;
}

export function ProgrammesPage() {
  const { apiFetch } = useAuth();
  const [rows, setRows] = useState<ProgrammeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [customDaysByProg, setCustomDaysByProg] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const json = await apiFetch<{ programmes: ProgrammeRow[] }>('/api/v1/learn/programmes');
      setRows(json.programmes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load programmes.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleEnrol = async (prog: ProgrammeRow) => {
    setBusyId(prog.id);
    setError(null);
    setNotice(null);
    const rawCustom = customDaysByProg[prog.id]?.trim();
    const customDurationDays = rawCustom ? Number(rawCustom) : undefined;
    if (
      rawCustom &&
      (!Number.isInteger(customDurationDays) ||
        (customDurationDays ?? 0) < 7 ||
        (customDurationDays ?? 0) > 365)
    ) {
      setError('Custom duration must be between 7 and 365 days.');
      setBusyId(null);
      return;
    }

    try {
      await apiFetch(`/api/v1/learn/programmes/${prog.id}/enrol`, {
        method: 'POST',
        body: JSON.stringify(customDurationDays ? { customDurationDays } : {}),
      });
      setNotice(`Enrolment updated for "${prog.title}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enrol.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell breadcrumb="Learning Portal / Programmes">
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Structured Awareness Programmes
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Select a 30, 60, or 90-day track—or enter a custom pace between 7 and 365 days. Every
            programme combines micro-lessons, spaced repetition, interactive simulations, and a
            competency exam.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        {loading ? (
          <SkeletonRows count={3} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No programmes available"
            description="Check back soon or contact your workspace trainer."
          />
        ) : (
          <div className="grid gap-5">
            {rows.map((p) => (
              <div
                key={p.id}
                className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
              >
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>{p.organisationId ? 'Organisation custom track' : 'Canonical curriculum'}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{p.durationDays} days default</span>
                    {p.enrolment && (
                      <>
                        <span>·</span>
                        <StatusText
                          tone={p.enrolment.status === 'completed' ? 'positive' : 'accent'}
                          label={
                            p.enrolment.status === 'completed'
                              ? 'Completed'
                              : `Enrolled · Target ${formatShortDate(p.enrolment.targetEndAt)}`
                          }
                        />
                      </>
                    )}
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {p.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {p.description}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1">
                    Requires {p.requiredLessonsCount} lessons · {p.requiredSimReflections}{' '}
                    simulation reflections · {p.minAssessmentScore}% pass threshold
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-2.5 shrink-0">
                  <div>
                    <label
                      htmlFor={`days-${p.id}`}
                      className="block text-xs text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Custom days (optional)
                    </label>
                    <input
                      id={`days-${p.id}`}
                      type="number"
                      min={7}
                      max={365}
                      placeholder={String(p.durationDays)}
                      value={customDaysByProg[p.id] ?? ''}
                      onChange={(e) =>
                        setCustomDaysByProg((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="w-28 px-2.5 py-2 text-xs font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleEnrol(p)}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {busyId === p.id
                      ? 'Saving...'
                      : p.enrolment
                      ? 'Update target pace'
                      : 'Enrol in track'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

interface LessonSummary {
  id: number;
  slug: string;
  title: string;
  topicKey: string;
  topicLabel: string;
  difficulty: string;
  summary: string;
  estimatedMinutes: number;
  isRequired: boolean;
  questionCount: number;
  status: string;
  checkpointScore: number | null;
  repetitionStep: number;
  nextReviewAt: string | null;
  reviewDue: boolean;
}

export function LessonsLibraryPage() {
  const { apiFetch } = useAuth();
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'completed' | 'due'>('all');

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ lessons: LessonSummary[] }>('/api/v1/learn/lessons')
      .then((d) => {
        if (!cancelled) setLessons(d.lessons);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Unable to load lessons.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  const filtered = lessons.filter((l) => {
    if (topicFilter !== 'all' && l.topicKey !== topicFilter) return false;
    if (statusFilter === 'todo' && l.status === 'completed') return false;
    if (statusFilter === 'completed' && l.status !== 'completed') return false;
    if (statusFilter === 'due' && !l.reviewDue) return false;
    return true;
  });

  return (
    <AppShell breadcrumb="Learning Portal / Micro-Lessons">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1
              className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Short Lessons Library
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Quick, easy-to-read lessons covering 10 everyday scam tricks with instant quiz checks
              and friendly reminders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by phishing topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100"
            >
              <option value="all">All 10 topics</option>
              {PHISHING_TOPICS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] overflow-hidden text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'todo', label: 'Unfinished' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'due', label: 'Review due' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-2 font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading ? (
          <SkeletonRows count={5} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No lessons match these filters"
            description="Adjust your topic or completion filter to view the full library."
            actionLabel="Reset filters"
            onAction={() => {
              setTopicFilter('all');
              setStatusFilter('all');
            }}
          />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((l) => (
              <div
                key={l.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{l.topicLabel}</span>
                    <span>·</span>
                    <span className="capitalize">{l.difficulty}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{l.estimatedMinutes} min</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{l.questionCount} check(s)</span>
                  </div>
                  <Link
                    to={`/learn/lessons/${l.id}`}
                    className="block text-base font-semibold text-slate-900 dark:text-white hover:text-[#0F4C81] dark:hover:text-sky-400"
                  >
                    {l.title}
                  </Link>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {l.summary}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    {l.reviewDue ? (
                      <StatusText tone="caution" label="Refresher due" />
                    ) : l.status === 'completed' ? (
                      <StatusText
                        tone="positive"
                        label={`Completed · ${l.checkpointScore ?? 0}%`}
                      />
                    ) : (
                      <StatusText tone="neutral" label="Not started" />
                    )}
                    {l.nextReviewAt && !l.reviewDue && (
                      <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Next: {formatShortDate(l.nextReviewAt)}
                      </p>
                    )}
                  </div>
                  <Link
                    to={`/learn/lessons/${l.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{l.status === 'completed' ? 'Review' : 'Start'}</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

interface LessonDetailPayload {
  lesson: {
    id: number;
    title: string;
    topicLabel: string;
    difficulty: string;
    summary: string;
    estimatedMinutes: number;
    contentBlocks: LessonBlock[];
    checkpointQuiz: Array<{
      id: string;
      topicKey: string;
      prompt: string;
      options: string[];
    }>;
  };
  progress: {
    status: string;
    checkpointScore: number | null;
    repetitionStep: number;
    nextReviewAt: string | null;
  } | null;
}

interface CompletionResult {
  scorePct: number;
  bestScore: number;
  passed: boolean;
  nextReviewAt: string;
  repetitionStep: number;
  streakDays: number;
  certificateIssued: { verificationCode: string; programmeTitle: string } | null;
  review: Array<{
    questionId: string;
    correct: boolean;
    correctIndex: number;
    selectedIndex: number | null;
    explanation: string;
  }>;
}

export function LessonDetailPage({ lessonId }: { lessonId: number }) {
  const { apiFetch } = useAuth();
  const { navigate } = useRouter();
  const [data, setData] = useState<LessonDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CompletionResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setResult(null);
    setAnswers({});
    apiFetch<LessonDetailPayload>(`/api/v1/learn/lessons/${lessonId}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Unable to load lesson.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId, apiFetch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    if (Object.keys(answers).length < data.lesson.checkpointQuiz.length) {
      setError('Please answer every checkpoint question before submitting.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<CompletionResult>(
        `/api/v1/learn/lessons/${lessonId}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to grade checkpoint.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      breadcrumb={`Learning Portal / Micro-Lessons / ${data?.lesson.title ?? `#${lessonId}`}`}
      action={
        <Link
          to="/learn/lessons"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to library</span>
        </Link>
      }
    >
      <div className="max-w-3xl mx-auto space-y-6">
        {error && <InlineAlert tone="error" message={error} />}

        {loading || !data ? (
          <SkeletonRows count={6} />
        ) : (
          <>
            <header className="space-y-2">
              <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400">
                {data.lesson.topicLabel} · <span className="capitalize">{data.lesson.difficulty}</span>{' '}
                · {data.lesson.estimatedMinutes} min read
              </p>
              <h1
                className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {data.lesson.title}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {data.lesson.summary}
              </p>
              {data.progress && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
                  Best checkpoint score: {data.progress.checkpointScore ?? 0}% · Next review:{' '}
                  {formatShortDate(data.progress.nextReviewAt)}
                </p>
              )}
            </header>

            {/* Safe structured JSONB blocks */}
            <article className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-5">
              {data.lesson.contentBlocks.map((b, idx) => {
                if (b.type === 'heading') {
                  return (
                    <h2
                      key={idx}
                      className="text-lg font-semibold text-slate-900 dark:text-white pt-2"
                    >
                      {b.title || b.body}
                    </h2>
                  );
                }
                if (b.type === 'checklist') {
                  return (
                    <div
                      key={idx}
                      className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-4 space-y-2"
                    >
                      {b.title && (
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {b.title}
                        </p>
                      )}
                      <ul className="space-y-2">
                        {(b.items ?? []).map((item, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300"
                          >
                            <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                }
                if (b.type === 'callout' || b.type === 'example') {
                  const toneCls =
                    b.tone === 'caution'
                      ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                      : b.tone === 'positive'
                      ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200';
                  return (
                    <div key={idx} className={`rounded-md border p-4 text-sm ${toneCls}`}>
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 mt-0.5 shrink-0" />
                        <div>
                          {b.title && <p className="font-semibold mb-1">{b.title}</p>}
                          <p className="leading-relaxed whitespace-pre-line">{b.body}</p>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <p
                    key={idx}
                    className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed"
                  >
                    {b.body}
                  </p>
                );
              })}
            </article>

            {/* Server-graded checkpoint quiz */}
            <form
              onSubmit={handleSubmit}
              className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-6"
            >
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Knowledge Checkpoint
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Graded server-side. Completing this check schedules your next spaced-repetition
                  refresher automatically.
                </p>
              </div>

              {result && (
                <InlineAlert
                  tone={result.passed ? 'positive' : 'caution'}
                  title={`Score: ${result.scorePct}% (Best: ${result.bestScore}%)`}
                  message={
                    result.passed
                      ? `Nice work. Your streak is now ${result.streakDays} day(s) and your next refresher is scheduled for ${formatShortDate(result.nextReviewAt)} (step ${result.repetitionStep}).`
                      : `Good practice. We scheduled a quick refresher for ${formatShortDate(result.nextReviewAt)} so these signals feel natural.`
                  }
                  actionLabel={result.certificateIssued ? 'View earned certificate' : 'Back to lessons'}
                  onAction={() =>
                    navigate(result.certificateIssued ? '/learn/certificates' : '/learn/lessons')
                  }
                />
              )}

              <div className="space-y-6">
                {data.lesson.checkpointQuiz.map((q, qIdx) => {
                  const graded = result?.review.find((r) => r.questionId === q.id);
                  return (
                    <fieldset key={q.id} className="space-y-2.5">
                      <legend className="text-sm font-semibold text-slate-900 dark:text-white">
                        {qIdx + 1}. {q.prompt}
                      </legend>
                      <div className="space-y-2">
                        {q.options.map((opt, optIdx) => {
                          const selected = answers[q.id] === optIdx;
                          const isCorrectOption = graded && graded.correctIndex === optIdx;
                          const isWrongSelection =
                            graded && selected && !graded.correct;
                          return (
                            <label
                              key={optIdx}
                              className={`flex items-start gap-2.5 p-3 rounded-md border text-sm cursor-pointer transition-colors ${
                                isCorrectOption
                                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                                  : isWrongSelection
                                  ? 'border-red-400 bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                                  : selected
                                  ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10 text-slate-900 dark:text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                checked={selected}
                                onChange={() =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                                className="mt-0.5 accent-[#0F4C81]"
                              />
                              <span className="flex-1">{opt}</span>
                              {isCorrectOption && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              )}
                              {isWrongSelection && (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                              )}
                            </label>
                          );
                        })}
                      </div>
                      {graded && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 leading-relaxed">
                          {graded.explanation}
                        </p>
                      )}
                    </fieldset>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>You can retry checkpoints anytime to strengthen your average.</span>
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{submitting ? 'Grading...' : result ? 'Re-submit checkpoint' : 'Submit checkpoint'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </AppShell>
  );
}
