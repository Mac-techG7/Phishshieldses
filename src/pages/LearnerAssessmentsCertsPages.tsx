import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Printer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  EmptyState,
  formatShortDate,
  InlineAlert,
  ResilientImage,
  SkeletonRows,
  StatusText,
} from '../components/UiPrimitives';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Link } from '../lib/router';
import { TOPIC_LABELS } from '../domain/topics';

const SEAL_IMG = '/src/assets/images/certificate_seal_emblem_1796687381759.jpg';

interface AssessmentItem {
  id: number;
  title: string;
  description: string;
  type: string;
  passScorePct: number;
  estimatedMinutes: number;
  questions: Array<{
    id: string;
    topicKey: string;
    topicLabel: string;
    prompt: string;
    options: string[];
  }>;
  attempts: Array<{
    id: number;
    scorePct: number;
    passed: boolean;
    submittedAt: string;
  }>;
}

interface GradedAssessment {
  scorePct: number;
  correctCount: number;
  totalCount: number;
  passed: boolean;
  topicBreakdown: Record<string, { correct: number; total: number; pct: number }>;
  review: Array<{
    questionId: string;
    correct: boolean;
    correctIndex: number;
    selectedIndex: number | null;
    explanation: string;
  }>;
}

export function AssessmentsPage() {
  const { apiFetch } = useAuth();
  const [items, setItems] = useState<AssessmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<GradedAssessment | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const json = await apiFetch<{ assessments: AssessmentItem[] }>('/api/v1/learn/assessments');
      setItems(json.assessments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assessments.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const active = items.find((a) => a.id === activeId) ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    if (Object.keys(answers).length < active.questions.length) {
      setError('Please answer all questions before submitting your assessment.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<GradedAssessment>(
        `/api/v1/learn/assessments/${active.id}/submit`,
        { method: 'POST', body: JSON.stringify({ answers }) }
      );
      setResult(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to grade assessment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell breadcrumb="Learning Portal / Assessments">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1
              className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Knowledge & Competency Assessments
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              All assessments are graded strictly server-side with topic-by-topic explanations.
              Answer keys are never shipped to the browser before submission.
            </p>
          </div>
          {active && (
            <button
              type="button"
              onClick={() => {
                setActiveId(null);
                setResult(null);
                setAnswers({});
                setError(null);
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              All assessments
            </button>
          )}
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading ? (
          <SkeletonRows count={4} />
        ) : !active ? (
          items.length === 0 ? (
            <EmptyState
              title="No assessments found"
              description="Assessments will appear here once published to your programme."
            />
          ) : (
            <div className="grid gap-5">
              {items.map((a) => {
                const best = a.attempts.length
                  ? Math.max(...a.attempts.map((x) => x.scorePct))
                  : null;
                const passed = a.attempts.some((x) => x.passed);
                return (
                  <div
                    key={a.id}
                    className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 max-w-2xl">
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {a.type === 'final_competency' ? 'Final competency exam' : 'Topic check'} ·{' '}
                        {a.questions.length} questions · {a.estimatedMinutes} min · Pass{' '}
                        {a.passScorePct}%
                      </p>
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                        {a.title}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300">{a.description}</p>
                      {a.attempts.length > 0 && (
                        <div className="pt-1 flex items-center gap-3 text-xs">
                          <StatusText
                            tone={passed ? 'positive' : 'caution'}
                            label={
                              passed
                                ? `Passed · Best ${best}%`
                                : `In progress · Best ${best}%`
                            }
                          />
                          <span className="text-slate-500 dark:text-slate-400">
                            {a.attempts.length} attempt(s) · Last{' '}
                            {formatShortDate(a.attempts[0].submittedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(a.id);
                        setAnswers({});
                        setResult(null);
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>{a.attempts.length > 0 ? 'Retake exam' : 'Start assessment'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-6"
          >
            <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                {active.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {active.questions.length} questions · Pass threshold {active.passScorePct}%
              </p>
            </div>

            {result && (
              <div className="space-y-4">
                <InlineAlert
                  tone={result.passed ? 'positive' : 'caution'}
                  title={
                    result.passed
                      ? `Assessment passed — ${result.scorePct}% (${result.correctCount}/${result.totalCount})`
                      : `Score recorded — ${result.scorePct}% (${result.correctCount}/${result.totalCount})`
                  }
                  message={
                    result.passed
                      ? 'Strong practical judgement. Check your Certificates page to see if all multi-criteria requirements are now fulfilled.'
                      : `You need ${active.passScorePct}% to pass this exam. Review the explanations below and revisit highlighted micro-lessons before retrying.`
                  }
                />

                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.entries(result.topicBreakdown).map(([tKey, stat]) => (
                    <div
                      key={tKey}
                      className="border border-slate-200 dark:border-slate-800 rounded-md px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-700 dark:text-slate-200 truncate">
                        {TOPIC_LABELS[tKey] ?? tKey}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          stat.pct >= active.passScorePct
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {stat.correct}/{stat.total} ({stat.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-6">
              {active.questions.map((q, idx) => {
                const graded = result?.review.find((r) => r.questionId === q.id);
                return (
                  <fieldset
                    key={q.id}
                    className="space-y-2.5 pb-5 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
                  >
                    <legend className="text-sm font-semibold text-slate-900 dark:text-white">
                      {idx + 1}. {q.prompt}
                    </legend>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{q.topicLabel}</p>
                    <div className="space-y-2 pt-1">
                      {q.options.map((opt, optIdx) => {
                        const selected = answers[q.id] === optIdx;
                        const isRight = graded && graded.correctIndex === optIdx;
                        const isWrong = graded && selected && !graded.correct;
                        return (
                          <label
                            key={optIdx}
                            className={`flex items-start gap-2.5 p-3 rounded-md border text-sm cursor-pointer transition-colors ${
                              isRight
                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                                : isWrong
                                ? 'border-red-400 bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                                : selected
                                ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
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
                            {isRight && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            )}
                            {isWrong && (
                              <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                            )}
                          </label>
                        );
                      })}
                    </div>
                    {graded && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                        {graded.explanation}
                      </p>
                    )}
                  </fieldset>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {Object.keys(answers).length}/{active.questions.length} answered
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-sm font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 cursor-pointer"
              >
                {submitting ? 'Grading submission...' : 'Submit for server grading'}
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}

interface CertPayload {
  disclaimer: string;
  certificates: Array<{
    id: number;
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
  }>;
  eligibilities: Array<{
    enrolmentId: number;
    programmeTitle: string;
    durationDays: number;
    minAssessmentScore: number;
    requiredLessonsCompleted: number;
    requiredLessonsTotal: number;
    avgCheckpointScore: number;
    finalExamPassed: boolean;
    finalExamScore: number;
    reflectionsCompleted: number;
    reflectionsRequired: number;
    evaluation: {
      eligible: boolean;
      competencyLevel: string | null;
      unmetCriteria: string[];
      checks: {
        lessonsComplete: boolean;
        checkpointsMet: boolean;
        finalExamMet: boolean;
        reflectionsMet: boolean;
      };
    };
  }>;
}

export function CertificatesPage() {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<CertPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<CertPayload>('/api/v1/learn/certificates')
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Unable to load certificates.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  const copyVerifyUrl = (code: string) => {
    const url = `${window.location.origin}/verify/${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  return (
    <AppShell breadcrumb="Learning Portal / Certificates">
      <div className="space-y-8">
        <div className="no-print">
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Certificates & Eligibility Criteria
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Certificates are issued automatically once all four transparent learning requirements
            are fulfilled. Avoiding simulation clicks alone never grants certification.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading || !data ? (
          <SkeletonRows count={4} />
        ) : (
          <>
            {/* Earned certificates */}
            {data.certificates.length > 0 && (
              <section className="space-y-5">
                {data.certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="bg-white dark:bg-[#111827] border-2 border-slate-300 dark:border-slate-700 rounded-lg p-6 sm:p-10 space-y-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
                      <div className="space-y-2">
                        <p className="text-xs font-semibold tracking-wider uppercase text-[#0F4C81] dark:text-sky-400">
                          PhishShield · Certificate of Awareness Completion
                        </p>
                        <h2
                          className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {cert.holderDisplayName}
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Successfully fulfilled the multi-criteria requirements for{' '}
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {cert.programmeTitle}
                          </span>
                          .
                        </p>
                      </div>
                      <ResilientImage
                        src={SEAL_IMG}
                        alt="PhishShield certificate verification emblem"
                        fallbackTitle="Verified Seal"
                        className="w-20 h-20 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Competency level</p>
                        <p className="mt-1 font-semibold capitalize text-slate-900 dark:text-white">
                          {cert.competencyLevel}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Final exam score</p>
                        <p className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {cert.finalScorePct}%
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Issued · Renewal due</p>
                        <p className="mt-1 font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatShortDate(cert.issuedAt)} · {formatShortDate(cert.renewalDueAt)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Verification code</p>
                        <p className="mt-1 font-mono tabular-nums font-semibold text-[#0F4C81] dark:text-sky-400">
                          {cert.verificationCode}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Scope disclaimer: This certificate verifies completion of documented awareness
                      lessons ({cert.criteriaSnapshot.requiredLessonsCompleted}/
                      {cert.criteriaSnapshot.requiredLessonsTotal}), checkpoint average (
                      {cert.criteriaSnapshot.avgCheckpointScore}%), competency exam (
                      {cert.criteriaSnapshot.finalExamScore}%), and interactive exercises (
                      {cert.criteriaSnapshot.reflectionsCompleted}/
                      {cert.criteriaSnapshot.reflectionsRequired}) as of the issue date. It does not
                      imply permanent immunity against evolving social-engineering threats.
                    </p>

                    <div className="no-print flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print / Save PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyVerifyUrl(cert.verificationCode)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>
                          {copiedCode === cert.verificationCode
                            ? 'Verification link copied'
                            : 'Copy verification link'}
                        </span>
                      </button>
                      <Link
                        to={`/verify/${cert.verificationCode}`}
                        className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline px-2"
                      >
                        Open public verification record
                      </Link>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Live multi-criteria eligibility checklists */}
            <section className="no-print space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                <span>Live eligibility checklists</span>
              </h2>

              {data.eligibilities.length === 0 ? (
                <EmptyState
                  title="No active enrolments"
                  description="Enrol in a programme to view your multi-criteria certification progress."
                />
              ) : (
                <div className="grid gap-4">
                  {data.eligibilities.map((el) => {
                    const rows = [
                      {
                        ok: el.evaluation.checks.lessonsComplete,
                        label: `Required micro-lessons completed (${el.requiredLessonsCompleted}/${el.requiredLessonsTotal})`,
                        to: '/learn/lessons',
                        cta: 'Go to lessons',
                      },
                      {
                        ok: el.evaluation.checks.checkpointsMet,
                        label: `Lesson checkpoint average at least ${el.minAssessmentScore}% (currently ${el.avgCheckpointScore}%)`,
                        to: '/learn/lessons',
                        cta: 'Review checkpoints',
                      },
                      {
                        ok: el.evaluation.checks.finalExamMet,
                        label: `Pass final competency exam with ${el.minAssessmentScore}%+ (best: ${el.finalExamScore}%)`,
                        to: '/learn/assessments',
                        cta: 'Open exams',
                      },
                      {
                        ok: el.evaluation.checks.reflectionsMet,
                        label: `Interactive simulation reflections or reports (${el.reflectionsCompleted}/${el.reflectionsRequired})`,
                        to: '/learn/inbox',
                        cta: 'Open inbox simulator',
                      },
                    ];
                    return (
                      <div
                        key={el.enrolmentId}
                        className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                            {el.programmeTitle}
                          </h3>
                          <StatusText
                            tone={el.evaluation.eligible ? 'positive' : 'caution'}
                            label={
                              el.evaluation.eligible
                                ? 'All criteria satisfied'
                                : `${el.evaluation.unmetCriteria.length} criterion(ia) remaining`
                            }
                          />
                        </div>
                        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                          {rows.map((r, i) => (
                            <li
                              key={i}
                              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                            >
                              <span className="flex items-center gap-2.5 text-slate-700 dark:text-slate-200">
                                {r.ok ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span>{r.label}</span>
                              </span>
                              {!r.ok && (
                                <Link
                                  to={r.to}
                                  className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                                >
                                  {r.cta}
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}

              <InlineAlert tone="info" message={data.disclaimer} />
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

interface FeedbackRow {
  id: number;
  topicLabel: string;
  reflectionCorrect: boolean | null;
  clarityRating: number | null;
  realismRating: number | null;
  commentText: string | null;
  createdAt: string;
}

export function FeedbackHistoryPage() {
  const { apiFetch } = useAuth();
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ feedback: FeedbackRow[] }>('/api/v1/learn/feedback')
      .then((d) => {
        if (!cancelled) setRows(d.feedback);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Unable to load feedback history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  return (
    <AppShell breadcrumb="Learning Portal / Feedback History">
      <div className="space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Reflection & Feedback History
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Your private log of simulation reports, educational debrief reflections, and clarity
            ratings. Organisation trainers only see anonymised aggregate trends.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}

        {loading ? (
          <SkeletonRows count={4} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No reflections recorded yet"
            description="When you report an authorised practice email or complete an educational debrief, your reflection will appear here."
          />
        ) : (
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((r) => (
              <div key={r.id} className="p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {r.topicLabel}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatShortDate(r.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  {r.reflectionCorrect !== null && (
                    <StatusText
                      tone={r.reflectionCorrect ? 'positive' : 'accent'}
                      label={
                        r.reflectionCorrect
                          ? 'Reflection answered accurately'
                          : 'Reflection reviewed'
                      }
                    />
                  )}
                  {r.clarityRating && <span>Clarity: {r.clarityRating}/5</span>}
                  {r.realismRating && <span>Realism: {r.realismRating}/5</span>}
                </div>
                {r.commentText && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-1">
                    {r.commentText}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function SettingsPrivacyPage() {
  const {
    profile,
    preferences,
    consents,
    optedOutOfEmailSimulations,
    apiFetch,
    refreshMe,
  } = useAuth();
  const { theme, setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [lessonReminders, setLessonReminders] = useState(preferences?.lessonReminders ?? true);
  const [refresherEmails, setRefresherEmails] = useState(preferences?.refresherEmails ?? true);
  const [weeklyDigest, setWeeklyDigest] = useState(preferences?.weeklyDigest ?? false);
  const [timezone, setTimezone] = useState(preferences?.timezone ?? 'Africa/Lagos');
  const [optOut, setOptOut] = useState(optedOutOfEmailSimulations);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (profile) setDisplayName(profile.displayName);
    if (preferences) {
      setLessonReminders(preferences.lessonReminders);
      setRefresherEmails(preferences.refresherEmails);
      setWeeklyDigest(preferences.weeklyDigest);
      setTimezone(preferences.timezone);
    }
    setOptOut(optedOutOfEmailSimulations);
  }, [profile, preferences, optedOutOfEmailSimulations]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/v1/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          themePref: theme,
          lessonReminders,
          refresherEmails,
          weeklyDigest,
          timezone,
          optOutEmailSimulations: optOut,
        }),
      });
      await refreshMe();
      setNotice('Preferences and privacy choices saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    setError(null);
    try {
      const payload = await apiFetch<Record<string, unknown>>('/api/v1/me/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'phishshield-personal-data-export.json';
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Your personal training record has been downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download your data.');
    }
  };

  const handleDeleteRequest = async () => {
    setDeleting(true);
    setError(null);
    try {
      await apiFetch('/api/v1/me/delete-request', { method: 'POST' });
      await refreshMe();
      setConfirmDelete(false);
      setNotice('Your request to delete your account data has been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your deletion request.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell breadcrumb="Learning Portal / Settings & Privacy">
      <div className="max-w-3xl space-y-6">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Account Settings & Privacy
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Update your display name, light or dark theme, reminder settings, practice email
            opt-out, and download or delete your data.
          </p>
        </div>

        {error && <InlineAlert tone="error" message={error} />}
        {notice && <InlineAlert tone="positive" message={notice} />}

        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="set-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Display name
              </label>
              <input
                id="set-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="set-tz"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Time zone
              </label>
              <select
                id="set-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York (EST/EDT)</option>
                <option value="Africa/Johannesburg">Africa/Johannesburg (SAST)</option>
                <option value="Africa/Nairobi">Africa/Nairobi (EAT)</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Appearance</p>
            <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
              {(['light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`px-4 py-1.5 font-medium capitalize cursor-pointer ${
                    theme === mode
                      ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {mode} mode
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-sm">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Learning notifications & simulation channel preference
            </p>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={lessonReminders}
                onChange={(e) => setLessonReminders(e.target.checked)}
                className="accent-[#0F4C81]"
              />
              <span>Micro-lesson progress reminders</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={refresherEmails}
                onChange={(e) => setRefresherEmails(e.target.checked)}
                className="accent-[#0F4C81]"
              />
              <span>Spaced-repetition refresher notices</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={weeklyDigest}
                onChange={(e) => setWeeklyDigest(e.target.checked)}
                className="accent-[#0F4C81]"
              />
              <span>Weekly personal habit digest</span>
            </label>
            <label className="flex items-start gap-2.5 pt-2 cursor-pointer text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={optOut}
                onChange={(e) => setOptOut(e.target.checked)}
                className="mt-1 accent-[#0F4C81]"
              />
              <span>
                Opt out of external email simulations (places your address on the suppression list;
                safe in-app practice inbox remains available).
              </span>
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:text-slate-950 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save preferences'}
            </button>
          </div>
        </form>

        {/* Consent log */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Recorded participation acknowledgements
          </h2>
          {consents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No participation acknowledgement records found yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {consents.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-700 dark:text-slate-300">
                    Policy v{c.policyVersion} · Lawful basis:{' '}
                    <span className="font-mono">{c.lawfulBasis}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatShortDate(c.acknowledgedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* NDPA data subject rights */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Your Data & Privacy Controls
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="ps-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download my data</span>
            </button>

            {profile?.status === 'deletion_requested' ? (
              <StatusText tone="caution" label="Deletion request saved" />
            ) : !confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Request account erasure</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteRequest}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md bg-red-600 text-white cursor-pointer"
                >
                  {deleting ? 'Submitting...' : 'Confirm erasure request'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
