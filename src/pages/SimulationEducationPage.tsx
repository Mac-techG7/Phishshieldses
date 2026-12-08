import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Paperclip,
  ShieldCheck,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { InlineAlert, SkeletonRows } from '../components/UiPrimitives';
import { Link } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import type { RedFlagIndicator, SimulationBodyBlock } from '../db/schema';

interface SimPayload {
  isPreview: boolean;
  headline: string;
  intro: string;
  outcome?: string;
  alreadyReflected?: boolean;
  relatedLesson?: { id: number; slug: string; title: string; estimatedMinutes: number } | null;
  template: {
    id: number;
    slug: string;
    title: string;
    category: string;
    categoryLabel: string;
    topicKey: string;
    topicLabel: string;
    difficulty: string;
    senderDisplayName: string;
    senderAddressPreview: string;
    subjectLine: string;
    bodyBlocks: SimulationBodyBlock[];
    redFlags: RedFlagIndicator[];
    whyScrutinyMatters: string;
    verificationSteps: string[];
    saferAlternatives: string[];
    reflectionQuestion: {
      prompt: string;
      options: string[];
      correctIndex?: number;
      explanation?: string;
    };
  };
}

export function SimulationEducationPage({
  mode,
  tokenOrSlug,
}: {
  mode: 'token' | 'preview';
  tokenOrSlug: string;
}) {
  const { firebaseUser } = useAuth();
  const [data, setData] = useState<SimPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFlagId, setActiveFlagId] = useState<string | null>(null);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [clarityRating, setClarityRating] = useState<number>(5);
  const [realismRating, setRealismRating] = useState<number>(4);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reflectionResult, setReflectionResult] = useState<{
    correct: boolean;
    explanation: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setReflectionResult(null);
    setSelectedOption(null);

    const endpoint =
      mode === 'preview'
        ? `/api/v1/public/sim-preview/${encodeURIComponent(tokenOrSlug || 'shared-q3-budget-folder')}`
        : `/api/v1/sim/${encodeURIComponent(tokenOrSlug)}`;

    fetch(endpoint)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Unable to load educational exercise.');
        return json as SimPayload;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setActiveFlagId(payload.template.redFlags[0]?.id ?? null);
        // Send human confirmation heartbeat for real tokenised links (filters out automated link scanners)
        if (mode === 'token') {
          fetch(`/api/v1/sim/${encodeURIComponent(tokenOrSlug)}/confirm-view`, {
            method: 'POST',
          }).catch(() => {});
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load exercise.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mode, tokenOrSlug]);

  const handleSubmitReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOption === null || !data) return;

    if (data.isPreview) {
      const correctIdx = data.template.reflectionQuestion.correctIndex ?? 0;
      const isCorrect = selectedOption === correctIdx;
      setReflectionResult({
        correct: isCorrect,
        explanation:
          data.template.reflectionQuestion.explanation ||
          'Always verify unexpected requests independently through a trusted bookmark or known contact.',
        message: isCorrect
          ? 'Correct reflection (interactive preview — sign in to track real learning progress).'
          : 'Not quite — review the explanation below and try selecting the other warning signs.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/sim/${encodeURIComponent(tokenOrSlug)}/reflect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedOptionIndex: selectedOption,
          clarityRating,
          realismRating,
          commentText: commentText.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save reflection.');
      setReflectionResult({
        correct: Boolean(json.correct),
        explanation: json.explanation,
        message: json.message,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reflection.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeFlag = data?.template.redFlags.find((f) => f.id === activeFlagId) ?? null;

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            to={firebaseUser ? '/learn/inbox' : '/'}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{firebaseUser ? 'Back to Practice Inbox' : 'Back to Home'}</span>
          </Link>
          {data && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span>{data.template.categoryLabel}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>{data.template.topicLabel}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="capitalize">{data.template.difficulty}</span>
            </p>
          )}
        </div>

        {loading && <SkeletonRows count={5} />}
        {!loading && error && (
          <InlineAlert tone="error" title="Exercise unavailable" message={error} />
        )}

        {!loading && data && (
          <>
            {/* Calm, supportive header banner — never shaming */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 mb-8">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-6 h-6 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    {data.headline}
                  </h1>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
                    {data.intro}
                  </p>
                </div>
              </div>
            </div>

            {/* Two-Zone Educational Split (60% Interactive Annotated Stage / 40% Guided Deck) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Zone: Annotated Message */}
              <div className="lg:col-span-7 space-y-6">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Sample practice email
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Eye className="w-3.5 h-3.5" />
                      <span>Click any yellow highlight to inspect</span>
                    </span>
                  </div>

                  {/* Email header fields */}
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-2 text-sm">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-16 shrink-0">
                        From
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const sf = data.template.redFlags.find((f) => f.targetPart === 'sender');
                          if (sf) setActiveFlagId(sf.id);
                        }}
                        className={`text-left rounded px-1.5 py-0.5 transition-colors cursor-pointer ${
                          activeFlag?.targetPart === 'sender'
                            ? 'bg-amber-100 dark:bg-amber-900/50 text-slate-900 dark:text-white ring-1 ring-amber-500'
                            : 'bg-amber-50/80 dark:bg-amber-950/30 text-slate-900 dark:text-slate-100 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                        }`}
                      >
                        <span className="font-medium">{data.template.senderDisplayName}</span>{' '}
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                          &lt;{data.template.senderAddressPreview}&gt;
                        </span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-16 shrink-0">
                        Subject
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {data.template.subjectLine}
                      </span>
                    </div>
                  </div>

                  {/* Email body blocks */}
                  <div className="p-5 sm:p-6 space-y-4 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {data.template.bodyBlocks.map((block, idx) => {
                      const hasFlag = Boolean(block.flagId);
                      const isSelected = hasFlag && block.flagId === activeFlagId;
                      const highlightCls = hasFlag
                        ? isSelected
                          ? 'bg-amber-100 dark:bg-amber-900/45 ring-1 ring-amber-500 rounded-md p-2 -mx-2 cursor-pointer'
                          : 'bg-amber-50/70 dark:bg-amber-950/25 hover:bg-amber-100/80 dark:hover:bg-amber-900/35 rounded-md p-2 -mx-2 cursor-pointer transition-colors'
                        : '';

                      if (block.type === 'cta') {
                        return (
                          <div key={idx} className={`my-3 ${highlightCls}`}>
                            <button
                              type="button"
                              onClick={() => block.flagId && setActiveFlagId(block.flagId)}
                              className="inline-flex items-center px-4 py-2 rounded-md bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-sm font-medium cursor-pointer"
                            >
                              {block.text}
                            </button>
                            {block.displayUrl && (
                              <p className="mt-2 font-mono text-xs text-amber-800 dark:text-amber-300 [overflow-wrap:anywhere]">
                                Preview destination:{' '}
                                <span className="inline-block">{block.displayUrl}</span>
                              </p>
                            )}
                          </div>
                        );
                      }

                      if (block.type === 'attachment_label') {
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => block.flagId && setActiveFlagId(block.flagId)}
                            className={`w-full text-left flex items-center gap-2 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 font-mono text-xs ${
                              isSelected
                                ? 'bg-amber-100 dark:bg-amber-900/45 ring-1 ring-amber-500'
                                : 'bg-slate-50 dark:bg-slate-900/60 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                            } cursor-pointer`}
                          >
                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                            <span>{block.text}</span>
                          </button>
                        );
                      }

                      if (block.type === 'meta') {
                        return (
                          <p key={idx} className="text-xs text-slate-500 dark:text-slate-400">
                            {block.text}
                          </p>
                        );
                      }

                      return hasFlag ? (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveFlagId(block.flagId!)}
                          className={`block w-full text-left ${highlightCls}`}
                        >
                          {block.text}
                        </button>
                      ) : (
                        <p key={idx}>{block.text}</p>
                      );
                    })}
                  </div>
                </div>

                {/* Why scrutiny matters + verification + safer alternatives */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-6">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Why this message deserved a closer look
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {data.template.whyScrutinyMatters}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        How to double-check the sender and link
                      </h3>
                      <ul className="mt-2.5 space-y-2 text-sm text-slate-600 dark:text-slate-300 list-disc pl-4">
                        {data.template.verificationSteps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Safer alternatives
                      </h3>
                      <ul className="mt-2.5 space-y-2 text-sm text-slate-600 dark:text-slate-300 list-disc pl-4">
                        {data.template.saferAlternatives.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Zone: Clue Inspector + Reflection Check + Optional Feedback */}
              <div className="lg:col-span-5 space-y-6">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Warning signs identified ({data.template.redFlags.length})
                  </h2>
                  <div className="mt-3 flex flex-col gap-1.5">
                    {data.template.redFlags.map((flag, i) => {
                      const active = flag.id === activeFlagId;
                      return (
                        <button
                          key={flag.id}
                          type="button"
                          onClick={() => setActiveFlagId(flag.id)}
                          className={`text-left px-3 py-2.5 rounded-md border text-sm transition-colors cursor-pointer ${
                            active
                              ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10 text-slate-900 dark:text-white font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              {i + 1}. {flag.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeFlag && (
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-sm space-y-2">
                      <p className="font-mono text-xs text-amber-800 dark:text-amber-300 break-all">
                        Clue: &ldquo;{activeFlag.highlightedText}&rdquo;
                      </p>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {activeFlag.explanation}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <strong className="text-slate-700 dark:text-slate-200">Check habit:</strong>{' '}
                        {activeFlag.howToVerify}
                      </p>
                    </div>
                  )}
                </div>

                {/* Short reflection check & optional feedback (no Back-button hijack) */}
                <form
                  onSubmit={handleSubmitReflection}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Quick reflection check
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
                      {data.template.reflectionQuestion.prompt}
                    </p>
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="sr-only">Reflection answer choices</legend>
                    {data.template.reflectionQuestion.options.map((opt, idx) => (
                      <label
                        key={idx}
                        className={`flex items-start gap-2.5 p-3 rounded-md border text-sm cursor-pointer transition-colors ${
                          selectedOption === idx
                            ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reflection"
                          value={idx}
                          checked={selectedOption === idx}
                          onChange={() => setSelectedOption(idx)}
                          className="mt-0.5 accent-[#0F4C81]"
                        />
                        <span className="text-slate-800 dark:text-slate-200">{opt}</span>
                      </label>
                    ))}
                  </fieldset>

                  {!data.isPreview && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Optional feedback (helps trainers keep exercises fair and clear)
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="clarity-rating"
                            className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                          >
                            Clarity (1–5)
                          </label>
                          <select
                            id="clarity-rating"
                            value={clarityRating}
                            onChange={(e) => setClarityRating(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n} / 5
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="realism-rating"
                            className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                          >
                            Realism (1–5)
                          </label>
                          <select
                            id="realism-rating"
                            value={realismRating}
                            onChange={(e) => setRealismRating(Number(e.target.value))}
                            className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n} / 5
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="feedback-comment"
                          className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                        >
                          Optional note
                        </label>
                        <textarea
                          id="feedback-comment"
                          rows={2}
                          maxLength={1000}
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder="What felt clear, realistic, or confusing?"
                          className="w-full px-3 py-2 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={selectedOption === null || submitting}
                    className="ps-btn-primary w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] disabled:opacity-50 text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 cursor-pointer"
                  >
                    {submitting ? 'Saving answer...' : 'Check My Answer'}
                  </button>

                  {reflectionResult && (
                    <div
                      role="status"
                      className={`p-3.5 rounded-md border text-sm space-y-1.5 ${
                        reflectionResult.correct
                          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                          : 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                      }`}
                    >
                      <p className="font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{reflectionResult.message}</span>
                      </p>
                      <p className="text-xs leading-relaxed opacity-95">
                        {reflectionResult.explanation}
                      </p>
                    </div>
                  )}

                  {data.relatedLesson && firebaseUser && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        Recommended next ({data.relatedLesson.estimatedMinutes} min)
                      </span>
                      <Link
                        to={`/learn/lessons/${data.relatedLesson.id}`}
                        className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline"
                      >
                        {data.relatedLesson.title}
                      </Link>
                    </div>
                  )}
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </PublicLayout>
  );
}
