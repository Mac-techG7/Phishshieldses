import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  MousePointerClick,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../lib/router';

interface ClueItem {
  id: 'sender' | 'urgency' | 'link';
  number: number;
  title: string;
  shortTip: string;
  explanation: string;
  whatToDo: string;
}

const DEMO_CLUES: ClueItem[] = [
  {
    id: 'sender',
    number: 1,
    title: 'Sender address does not match',
    shortTip: 'Look past the display name',
    explanation:
      'The name says "Student Portal Support", but the real email ends in a look-alike domain (portal-alerts.example) instead of the official school address.',
    whatToDo: 'Always check the part after the @ symbol before trusting a message.',
  },
  {
    id: 'urgency',
    number: 2,
    title: 'Unexpected urgency ("expires today")',
    shortTip: 'Scams rush you so you stop thinking',
    explanation:
      'Phrases like "act now", "your access expires today", or "verify immediately" are meant to cause panic so you click without checking.',
    whatToDo: 'Pause for ten seconds. Real offices give clear notice and never force rushed clicks.',
  },
  {
    id: 'link',
    number: 3,
    title: 'Link should be checked carefully',
    shortTip: 'Never type passwords from an email button',
    explanation:
      'The button looks clean, but the address underneath leads to an outside page. Fake links often imitate school portals and payment sites.',
    whatToDo: 'Close the email and open the official website yourself from your browser bookmark.',
  },
];

export function InteractivePracticeDemo() {
  const [selectedClue, setSelectedClue] = useState<'sender' | 'urgency' | 'link'>('urgency');
  const [choice, setChoice] = useState<'none' | 'reported' | 'clicked'>('none');

  const clue = DEMO_CLUES.find((c) => c.id === selectedClue) ?? DEMO_CLUES[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Interactive Practice Email Mockup */}
      <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Sample practice email · Try clicking the yellow clues
          </span>
          {choice !== 'none' && (
            <button
              type="button"
              onClick={() => setChoice('none')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Try again</span>
            </button>
          )}
        </div>

        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-2 text-sm">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-16 shrink-0">
              From
            </span>
            <button
              type="button"
              onClick={() => setSelectedClue('sender')}
              className={`text-left rounded-md px-2 py-1 transition-all cursor-pointer ${
                selectedClue === 'sender'
                  ? 'bg-amber-100 dark:bg-amber-900/50 ring-2 ring-amber-500 text-slate-900 dark:text-white'
                  : 'bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-slate-900 dark:text-slate-100'
              }`}
            >
              <span className="font-semibold">Student Portal Support</span>{' '}
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                &lt;help@campus-portal-alerts.example&gt;
              </span>
            </button>
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 w-16 shrink-0">
              Subject
            </span>
            <span className="font-semibold text-slate-900 dark:text-white">
              Your student portal needs attention
            </span>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed flex-1">
          <p>Hello,</p>
          <button
            type="button"
            onClick={() => setSelectedClue('urgency')}
            className={`block w-full text-left rounded-md px-2.5 py-2 -mx-2.5 transition-all cursor-pointer ${
              selectedClue === 'urgency'
                ? 'bg-amber-100 dark:bg-amber-900/50 ring-2 ring-amber-500 text-slate-900 dark:text-white'
                : 'bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40'
            }`}
          >
            Our records show your portal access will <strong>expire today at 5:00 PM</strong>.
            Please confirm your account right away so you do not lose access to results and course
            registration.
          </button>

          <div
            className={`rounded-md p-3 -mx-2.5 transition-all ${
              selectedClue === 'link'
                ? 'bg-amber-100 dark:bg-amber-900/50 ring-2 ring-amber-500'
                : 'bg-amber-50/70 dark:bg-amber-950/25'
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedClue('link');
                  setChoice('clicked');
                }}
                className="ps-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                <span>Review account (safe demo link)</span>
              </button>
              <button
                type="button"
                onClick={() => setChoice('reported')}
                className="ps-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-emerald-600/40 dark:border-emerald-400/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report as suspicious</span>
              </button>
            </div>
            <p className="mt-2 font-mono text-[11px] text-amber-900 dark:text-amber-300 [overflow-wrap:anywhere]">
              Link address: https://verify-student-login.campus-portal-alerts.example
            </p>
          </div>

          {choice === 'reported' && (
            <div
              key="choice-reported"
              role="status"
              className="ps-pop-in rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-emerald-900 dark:text-emerald-200"
            >
              <p className="font-semibold flex items-center gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Nice catch! You spotted the scam.</span>
              </p>
              <p className="mt-1 text-xs leading-relaxed">
                Reporting suspicious messages protects everyone else on campus or at work. Your
                dashboard records this positive habit automatically.
              </p>
            </div>
          )}

          {choice === 'clicked' && (
            <div
              key="choice-clicked"
              role="status"
              className="ps-pop-in rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 p-4 text-slate-900 dark:text-sky-100"
            >
              <p className="font-semibold flex items-center gap-2 text-sm text-[#0F4C81] dark:text-sky-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>You are safe — this was a practice message.</span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                No password was asked for or saved. Whenever someone clicks a practice link,
                PhishShield opens a calm, helpful learning screen instead of blaming them.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-slate-400">
          Teaching example only — schools and businesses must approve every test before it is sent.
        </div>
      </div>

      {/* Right: Interactive 3 Warning Signs Inspector */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 sm:p-6 flex flex-col justify-between shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            3 warning signs to spot
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Select any warning sign to see why it matters.
          </p>

          <div className="mt-4 space-y-2">
            {DEMO_CLUES.map((item) => {
              const active = item.id === selectedClue;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedClue(item.id)}
                  className={`w-full text-left px-3.5 py-3 rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/5 dark:bg-sky-400/10 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        active
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                        {item.number}. {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.shortTip}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div
            key={clue.id}
            className="ps-fade-up mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-sm"
          >
            <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{clue.explanation}</p>
            <p className="text-xs text-[#0F4C81] dark:text-sky-400 font-medium">
              Safer habit: {clue.whatToDo}
            </p>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
          <Link
            to="/sim/preview"
            className="ps-btn-primary group w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap"
          >
            <span>Open full practice walkthrough</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </div>
  );
}
