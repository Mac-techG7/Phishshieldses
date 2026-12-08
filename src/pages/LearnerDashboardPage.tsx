import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  Inbox,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

interface DashboardData {
  primaryEnrolment: {
    id: number;
    programmeId: number;
    title: string;
    durationDays: number;
    status: string;
    startedAt: string;
    targetEndAt: string;
    currentStreakDays: number;
    requiredLessonsCount: number;
    completedLessonsCount: number;
    progressPct: number;
  } | null;
  metrics: {
    lessonsCompleted: number;
    totalLessonsAvailable: number;
    avgCheckpointScore: number;
    assessmentsTaken: number;
    bestAssessmentScore: number | null;
    streakDays: number;
    unreadInboxCount: number;
    simulationsReported: number;
    simulationsReflected: number;
    certificatesEarned: number;
  };
  recommendations: Array<{
    id: number;
    lessonId: number;
    topicKey: string;
    source: string;
    rationaleText: string;
    priorityScore: number;
    lessonTitle: string;
    estimatedMinutes: number;
  }>;
  openaiConfigured: boolean;
  strengths: Array<{ topicKey: string; topicLabel: string; avgScore: number; samples: number }>;
  focusAreas: Array<{ topicKey: string; topicLabel: string; avgScore: number; samples: number }>;
  upcomingReviews: Array<{
    lessonId: number;
    lessonTitle: string;
    topicLabel: string;
    nextReviewAt: string;
    isDue: boolean;
    repetitionStep: number;
  }>;
  trendPoints: Array<{ label: string; score: number; date: string }>;
  eligibility: {
    evaluation: {
      eligible: boolean;
      unmetCriteria: string[];
    };
  } | null;
}

export function LearnerDashboardPage() {
  const { profile, apiFetch } = useAuth();
  const { navigate } = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshingRecs, setRefreshingRecs] = useState(false);
  const [recNote, setRecNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const json = await apiFetch<DashboardData>('/api/v1/learn/dashboard');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRefreshRecommendations = async () => {
    setRefreshingRecs(true);
    setRecNote(null);
    try {
      const res = await apiFetch<{ source: string; note: string }>(
        '/api/v1/ai/recommendations/refresh',
        { method: 'POST' }
      );
      setRecNote(res.note);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh recommendations.');
    } finally {
      setRefreshingRecs(false);
    }
  };

  return (
    <AppShell
      breadcrumb="Learning Portal / Dashboard"
      action={
        <Link
          to="/learn/inbox"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 transition-colors"
        >
          <Inbox className="w-3.5 h-3.5" />
          <span>
            Practice Inbox
            {data && data.metrics.unreadInboxCount > 0
              ? ` (${data.metrics.unreadInboxCount})`
              : ''}
          </span>
        </Link>
      }
    >
      <div className="space-y-8">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Welcome back, {profile?.displayName?.split(' ')[0] || 'Learner'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Steady, practical verification habits built one short exercise at a time.
          </p>
        </div>

        {error && (
          <InlineAlert tone="error" message={error} actionLabel="Retry" onAction={load} />
        )}

        {loading || !data ? (
          <SkeletonRows count={6} />
        ) : (
          <>
            {/* Active programme progress banner */}
            {data.primaryEnrolment ? (
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Active Programme · {data.primaryEnrolment.durationDays}-day track · Target{' '}
                      {formatShortDate(data.primaryEnrolment.targetEndAt)}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-white">
                      {data.primaryEnrolment.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-semibold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400">
                      {data.primaryEnrolment.progressPct}%
                    </span>
                    <Link
                      to="/learn/lessons"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <span>Continue lessons</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
                <div
                  className="mt-4 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={data.primaryEnrolment.progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-[#0F4C81] dark:bg-sky-400 transition-all duration-300"
                    style={{ width: `${data.primaryEnrolment.progressPct}%` }}
                  />
                </div>
                <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  {data.primaryEnrolment.completedLessonsCount} of{' '}
                  {data.primaryEnrolment.requiredLessonsCount} required lessons completed ·{' '}
                  {data.metrics.simulationsReported} suspicious messages reported ·{' '}
                  {data.metrics.simulationsReflected} reflections completed
                </p>
              </section>
            ) : (
              <EmptyState
                title="No active programme yet"
                description="Choose a 30, 60, or 90-day structured phishing awareness programme to track your progress toward certification."
                actionLabel="Browse programmes"
                onAction={() => navigate('/learn/programmes')}
              />
            )}

            {/* 4 real database KPIs */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCell
                label="Lessons completed"
                value={`${data.metrics.lessonsCompleted}/${data.metrics.totalLessonsAvailable}`}
                sublabel="Short lessons across 10 scam topics"
              />
              <MetricCell
                label="Avg checkpoint score"
                value={data.metrics.lessonsCompleted > 0 ? `${data.metrics.avgCheckpointScore}%` : '—'}
                sublabel={
                  data.metrics.bestAssessmentScore !== null
                    ? `Best exam: ${data.metrics.bestAssessmentScore}%`
                    : 'No final exam taken yet'
                }
              />
              <MetricCell
                label="Active learning streak"
                value={`${data.metrics.streakDays}d`}
                sublabel="Consecutive active days"
              />
              <MetricCell
                label="Exercises spotted"
                value={data.metrics.simulationsReported}
                sublabel={`${data.metrics.simulationsReflected} guided reflection(s)`}
              />
            </section>

            {/* Adaptive recommendations + Spaced repetition */}
            <div className="grid lg:grid-cols-3 gap-6">
              <section className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Recommended next lessons
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {data.recommendations[0]?.source === 'openai'
                        ? 'Smart lesson suggestions based on your progress'
                        : 'Suggested automatically from your recent lessons and quizzes'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRefreshRecommendations}
                    disabled={refreshingRecs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingRecs ? 'animate-spin' : ''}`} />
                    <span>{refreshingRecs ? 'Refreshing...' : 'Refresh recommendations'}</span>
                  </button>
                </div>

                {recNote && (
                  <div className="mt-4">
                    <InlineAlert tone="info" message={recNote} />
                  </div>
                )}

                {data.recommendations.length === 0 ? (
                  <p className="py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                    All available micro-lessons are up to date. Try an assessment or practice inbox
                    scenario to keep sharp.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800 mt-2">
                    {data.recommendations.map((rec) => (
                      <li
                        key={rec.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <Link
                            to={`/learn/lessons/${rec.lessonId}`}
                            className="text-sm font-semibold text-slate-900 dark:text-white hover:text-[#0F4C81] dark:hover:text-sky-400"
                          >
                            {rec.lessonTitle}
                          </Link>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {rec.rationaleText}
                          </p>
                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {rec.estimatedMinutes} min · Priority {rec.priorityScore}/100 ·{' '}
                            {rec.source === 'openai' ? 'AI-ranked' : 'Rule-ranked'}
                          </p>
                        </div>
                        <Link
                          to={`/learn/lessons/${rec.lessonId}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 self-start"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Open lesson</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Upcoming spaced repetition refreshers */}
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <CalendarClock className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Spaced-repetition queue
                    </h2>
                  </div>

                  {data.upcomingReviews.length === 0 ? (
                    <p className="py-8 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Complete your first micro-lesson to schedule automatic 1, 3, 7, 14, 30, and
                      60-day memory refreshers.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-800 mt-1">
                      {data.upcomingReviews.map((rev) => (
                        <li key={rev.lessonId} className="py-3">
                          <Link
                            to={`/learn/lessons/${rev.lessonId}`}
                            className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline block truncate"
                          >
                            {rev.lessonTitle}
                          </Link>
                          <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400 truncate">
                              {rev.topicLabel} · Step {rev.repetitionStep}
                            </span>
                            {rev.isDue ? (
                              <StatusText tone="caution" label="Due now" />
                            ) : (
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formatShortDate(rev.nextReviewAt)}
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
                      <span>Certificates earned: {data.metrics.certificatesEarned}</span>
                    </span>
                    <Link
                      to="/learn/certificates"
                      className="font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                    >
                      View criteria
                    </Link>
                  </div>
                </div>
              </section>
            </div>

            {/* Assessment Score Trend + Strengths & Focus Areas */}
            <div className="grid lg:grid-cols-2 gap-6">
              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Assessment score trend
                    </h2>
                  </div>
                  <Link
                    to="/learn/assessments"
                    className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                  >
                    Take assessment
                  </Link>
                </div>

                {data.trendPoints.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      No assessment attempts recorded yet.
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Your verified exam scores will plot here after your first submission.
                    </p>
                  </div>
                ) : (
                  <div className="h-56 mt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.trendPoints}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                        <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="#64748b" />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} stroke="#64748b" unit="%" />
                        <Tooltip
                          formatter={(val: unknown) => [`${val}%`, 'Score']}
                          contentStyle={{
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            fontSize: 12,
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="score"
                          stroke="#0F4C81"
                          strokeWidth={2}
                          dot={{ r: 4, fill: '#0F4C81' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
                <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Personal strengths & focus areas
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Calculated strictly from your completed lesson checkpoints and exam breakdowns.
                  </p>
                </div>

                {data.strengths.length === 0 && data.focusAreas.length === 0 ? (
                  <p className="py-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                    Complete at least one lesson checkpoint to reveal your topic strengths and
                    practice priorities.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-6">
                    <div>
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                        Consistent strengths (80%+)
                      </p>
                      {data.strengths.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Building momentum — complete more checkpoints to populate strengths.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {data.strengths.map((s) => (
                            <li
                              key={s.topicKey}
                              className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
                            >
                              <span className="truncate pr-2">{s.topicLabel}</span>
                              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                {s.avgScore}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-2">
                        Topics worth revisiting
                      </p>
                      {data.focusAreas.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No topics currently below 80%. Great habit consistency.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {data.focusAreas.map((f) => (
                            <li
                              key={f.topicKey}
                              className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
                            >
                              <span className="truncate pr-2">{f.topicLabel}</span>
                              <span className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                                {f.avgScore}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
