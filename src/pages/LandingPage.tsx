import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Chrome,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Mail,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { LivePlatformGraph } from '../components/LivePlatformGraph';
import { InteractivePracticeDemo } from '../components/InteractivePracticeDemo';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../context/AuthContext';
import { formatCompactCount, type LivePlatformStats } from '../domain/stats';

interface PublicCatalog {
  topics: Array<{ key: string; label: string; description: string }>;
  categories: Record<string, string>;
  programmes: Array<{
    id: number;
    slug: string;
    title: string;
    description: string;
    durationDays: number;
    minAssessmentScore: number;
    requiredLessonsCount: number;
    requiredSimReflections: number;
  }>;
  templates: Array<{
    id: number;
    slug: string;
    title: string;
    category: string;
    difficulty: string;
    senderDisplayName: string;
    subjectLine: string;
    previewSnippet: string;
  }>;
  lessons: Array<{ id: number; title: string; topicKey: string; estimatedMinutes: number }>;
  stats?: LivePlatformStats;
}

const ROTATING_PHRASES = ['emails', 'links', 'urgent alerts', 'payment requests'];

const FRIENDLY_CATEGORY: Record<string, string> = {
  doc_share: 'Shared files',
  payment: 'Payments',
  delivery: 'Deliveries',
  account_verify: 'Account checks',
  security_alert: 'Security alerts',
  meeting: 'Meetings',
  internal_comms: 'Workplace notes',
};

const SCAM_CHAIN = [
  {
    step: '01',
    title: 'Fake message arrives',
    summary: 'An email, SMS, or chat message pretends to come from someone familiar.',
    example: 'Examples: a school portal reminder, delivery notice, or payment update.',
  },
  {
    step: '02',
    title: 'Trust or pressure kicks in',
    summary: 'It pushes you to rush so you stop double-checking before you act.',
    example: 'Common lines: "act now", "your account expires today", or "payment failed".',
  },
  {
    step: '03',
    title: 'One wrong action',
    summary: 'Clicking a fake link, downloading a file, replying, or sending money.',
    example: 'One-off lectures are easy to forget weeks later when a realistic scam lands.',
  },
  {
    step: '04',
    title: 'Avoidable loss',
    summary: 'Stolen account access, lost money, or leaked school and business files.',
    example: 'Regular safe practice builds the pause-and-check habit that breaks this chain.',
  },
];

const JOURNEY_STEPS = [
  {
    step: '01',
    title: 'Admin sets it up',
    summary: 'With written permission, pick who joins, the dates, and an approved practice message.',
    outcome: 'Every test uses safe example addresses — never copying unrelated real banks.',
  },
  {
    step: '02',
    title: 'Safe test is sent',
    summary: 'Students or staff receive a realistic practice email in their inbox or training box.',
    outcome: 'You control how many go out each day so nobody gets flooded.',
  },
  {
    step: '03',
    title: 'User makes a choice',
    summary: 'They can report the suspicious message, ignore it, or click the demo link.',
    outcome: 'Reporting a fake message earns immediate positive credit on their progress chart.',
  },
  {
    step: '04',
    title: 'Instant lesson appears',
    summary: 'If they click, a calm page highlights the warning signs and what to check next time.',
    outcome: 'No real password is ever asked for or saved. No blame or shaming.',
  },
  {
    step: '05',
    title: 'Clear reports guide action',
    summary: 'Leaders see group progress and assign short follow-up lessons where needed.',
    outcome: 'Measure real improvement over time — not just who slipped up once.',
  },
];

const ECOSYSTEM_PARTS = [
  {
    id: 'dashboard',
    label: 'Admin Dashboard',
    audience: 'For school & business leaders',
    Icon: LayoutDashboard,
    headline: 'Run approved practice tests and track group progress in minutes',
    description:
      'Set up safe campaigns, invite staff or students, choose local real-world examples, and view easy-to-read group reports without needing a large security team.',
    highlights: [
      'Choose from ready-made approved practice messages',
      'Require clear written permission before any test goes out',
      'See participation, report rates, and finished lessons together',
      'Protect individuals with group-level reporting',
    ],
    ctaLabel: 'Sign In to Get Started',
    ctaTo: '/auth/sign-in',
  },
  {
    id: 'portal',
    label: 'Learning Portal',
    audience: 'For students, staff & individuals',
    Icon: BookOpen,
    headline: 'Short lessons, quick quizzes, and certificates people actually finish',
    description:
      'No boring hour-long slides. Learners practise inside a safe inbox, read 3-minute plain-English guides, build streaks, and earn verifiable completion certificates.',
    highlights: [
      'Personal progress tracker, streak count, and smart next lessons',
      'Built-in safe practice inbox to spot fake emails hands-on',
      'Short quizzes with clear explanations after every answer',
      'Downloadable certificate anyone can verify by code',
    ],
    ctaLabel: 'Open Learning Portal',
    ctaTo: '/learn',
  },
  {
    id: 'extension',
    label: 'Browser Extension',
    audience: 'Planned next stage',
    Icon: Chrome,
    headline: 'Everyday link and webpage warnings while browsing',
    description:
      'Our planned browser add-on brings PhishShield beyond email—warning people calmly when a webpage or link looks suspicious and explaining why before they type anything.',
    highlights: [
      'Flags suspicious links and look-alike portal pages',
      'Explains the warning sign in simple everyday language',
      'One-click "report a concern" button to alert ICT staff',
      'Built with strict privacy — no full browsing history tracking',
    ],
    ctaLabel: 'Try the safe email demo',
    ctaTo: '/sim/preview',
  },
] as const;

const AUDIENCES = [
  {
    id: 'campus',
    label: 'Universities & Colleges',
    Icon: GraduationCap,
    headline: 'Protect students and staff from fake portal and fee alerts',
    body: 'Student portals, bursary messages, and exam updates are common scam targets. PhishShield gives campus ICT units an affordable, friendly way to train thousands of people without interrupting lectures.',
    groups: [
      'Undergraduate & postgraduate students',
      'Academic & office staff',
      'Campus ICT & security teams',
    ],
  },
  {
    id: 'sme',
    label: 'Small & Medium Businesses',
    Icon: Store,
    headline: 'Stop fake invoices, delivery scams, and account takeovers',
    body: 'Small shops, online vendors, and offices rarely have dedicated security trainers. Short weekly practice helps teams spot rushed payment requests before money leaves the account.',
    groups: [
      'Retailers & online vendors',
      'Accounting & law offices',
      'Logistics & service companies',
    ],
  },
  {
    id: 'enterprise',
    label: 'Larger Organisations',
    Icon: Building2,
    headline: 'Consistent habits across every department',
    body: 'Assign structured 30, 60, or 90-day tracks by department, require two-person approval before sending tests, and download clean completion records for leadership reviews.',
    groups: [
      'Financial & payment teams',
      'Corporate branches',
      'Public institutions & NGOs',
    ],
  },
] as const;

export function LandingPage() {
  const { navigate } = useRouter();
  const { firebaseUser } = useAuth();
  const [catalog, setCatalog] = useState<PublicCatalog | null>(null);
  const [stats, setStats] = useState<LivePlatformStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [refreshingStats, setRefreshingStats] = useState(false);

  const [phraseIdx, setPhraseIdx] = useState(0);
  const [storyMode, setStoryMode] = useState<'solution' | 'problem'>('solution');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activePart, setActivePart] = useState<(typeof ECOSYSTEM_PARTS)[number]['id']>('dashboard');
  const [activeAudience, setActiveAudience] = useState<(typeof AUDIENCES)[number]['id']>('campus');

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % ROTATING_PHRASES.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/public/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicCatalog | null) => {
        if (!active || !data) return;
        setCatalog(data);
        if (data.stats) setStats(data.stats);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStats(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshLiveStats = useCallback(async () => {
    setRefreshingStats(true);
    try {
      const res = await fetch('/api/v1/public/stats', { cache: 'no-store' });
      if (res.ok) {
        const fresh = (await res.json()) as LivePlatformStats;
        setStats(fresh);
      }
    } catch {
      // keep previous visible stats if offline
    } finally {
      setRefreshingStats(false);
    }
  }, []);

  const handlePickCategoryFromGraph = (categoryKey: string) => {
    setSelectedCategory(categoryKey);
    const el = document.getElementById('scenarios');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const filteredTemplates =
    catalog?.templates.filter((t) =>
      selectedCategory === 'all' ? true : t.category === selectedCategory
    ) ?? [];

  const categoryTabs = [
    { key: 'all', label: 'All examples' },
    { key: 'doc_share', label: 'Shared files' },
    { key: 'payment', label: 'Payments' },
    { key: 'delivery', label: 'Deliveries' },
    { key: 'account_verify', label: 'Account checks' },
    { key: 'security_alert', label: 'Security alerts' },
    { key: 'meeting', label: 'Meetings' },
    { key: 'internal_comms', label: 'Workplace' },
  ];

  const currentPart = ECOSYSTEM_PARTS.find((p) => p.id === activePart) ?? ECOSYSTEM_PARTS[0];
  const currentAudience = AUDIENCES.find((a) => a.id === activeAudience) ?? AUDIENCES[0];
  const steps = storyMode === 'solution' ? JOURNEY_STEPS : SCAM_CHAIN;
  const activeStep = steps[activeStepIdx] ?? steps[0];

  const liveTotals = stats?.totals;
  const liveCatalog = stats?.catalog;

  return (
    <PublicLayout>
      {/* 1. HERO SPLIT — Plain English Promise + Live Database Visual Chart */}
      <section className="relative ps-grid-backdrop border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center ps-fade-up">
              <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                Phishing Awareness · Safe Practice Training
              </p>

              <h1 className="mt-3 text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.14]">
                Helping people spot fake{' '}
                <span
                  key={ROTATING_PHRASES[phraseIdx]}
                  className="inline-block ps-text-gradient ps-word-enter"
                >
                  {ROTATING_PHRASES[phraseIdx]}
                </span>{' '}
                before harm happens.
              </h1>

              <p className="mt-5 text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                A practical safety service focused on people, not only computers. Turn once-a-year
                talks into a simple, measurable habit with safe practice tests, short lessons, and
                clear progress reports.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate(firebaseUser ? '/learn' : '/auth/sign-in')}
                  className="ps-btn-primary group w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap cursor-pointer"
                >
                  <span>{firebaseUser ? 'Open My Portal' : 'Start Free Today'}</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
                <a
                  href="#try-demo"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('try-demo')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="ps-btn-secondary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 hover:border-[#0F4C81] dark:hover:border-sky-400 whitespace-nowrap cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#0F4C81] dark:text-sky-400" />
                  <span>Try Live Email Demo</span>
                </a>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <span>For schools, businesses & individuals</span>
                <span aria-hidden="true">·</span>
                <span>Never asks for real passwords</span>
                <span aria-hidden="true">·</span>
                <span>Permission required first</span>
              </div>
            </div>

            <div className="lg:col-span-6 ps-fade-up">
              <LivePlatformGraph
                stats={stats}
                loading={loadingStats}
                refreshing={refreshingStats}
                onRefresh={refreshLiveStats}
                onPickCategory={handlePickCategoryFromGraph}
              />
            </div>
          </div>

          {/* 4-column Real Numbers Summary Strip */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Actual users signed up',
                value: formatCompactCount(liveTotals?.users ?? 0),
                sub: `${formatCompactCount(liveTotals?.organisations ?? 0)} organisation workspace(s)`,
              },
              {
                label: 'Short lessons ready',
                value: formatCompactCount(liveCatalog?.lessons ?? catalog?.lessons.length ?? 10),
                sub: `${liveCatalog?.topics ?? 10} everyday scam topics covered`,
              },
              {
                label: 'Safe practice emails',
                value: formatCompactCount(liveCatalog?.templates ?? catalog?.templates.length ?? 7),
                sub: `${formatCompactCount(liveTotals?.practiceSent ?? 0)} practice test(s) sent so far`,
              },
              {
                label: 'Real passwords collected',
                value: '0',
                sub: 'We never ask for or store passwords',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="ps-card-interactive bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-[#0F4C81]/40 dark:hover:border-sky-400/40 rounded-xl p-5"
              >
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {item.value}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {item.label}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. HOW IT WORKS — Interactive Story Switcher */}
      <section
        id="how-it-works"
        className="scroll-mt-20 bg-white dark:bg-[#111827] py-16 border-b border-slate-200 dark:border-slate-800"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                Simple step-by-step flow
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {storyMode === 'solution'
                  ? 'From safe practice to stronger everyday habits'
                  : 'How one convincing message starts a costly incident'}
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300">
                {storyMode === 'solution'
                  ? 'Click any step below to see how PhishShield teaches without blaming people or touching real passwords.'
                  : 'Scammers rely on ordinary messages and rush. Click each stage to see why yearly talks alone are not enough.'}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Choose story view"
              className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start md:self-auto shrink-0"
            >
              {[
                { id: 'solution', label: 'How PhishShield Works' },
                { id: 'problem', label: 'How Scams Happen' },
              ].map((m) => {
                const active = storyMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setStoryMode(m.id as 'solution' | 'problem');
                      setActiveStepIdx(0);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`mt-10 grid grid-cols-1 sm:grid-cols-2 ${
              storyMode === 'solution' ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
            } gap-4`}
          >
            {steps.map((s, idx) => {
              const isSelected = idx === activeStepIdx;
              return (
                <button
                  key={`${storyMode}-${s.step}`}
                  type="button"
                  onClick={() => setActiveStepIdx(idx)}
                  className={`ps-card-interactive text-left rounded-xl p-5 border cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/[0.04] dark:bg-sky-400/10 shadow-sm'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div>
                    <span
                      className={`font-mono text-xs font-bold ${
                        isSelected
                          ? 'text-[#0F4C81] dark:text-sky-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {s.step}.
                    </span>
                    <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                      {s.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {s.summary}
                    </p>
                  </div>
                  <div className="mt-4 h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{
                        transform: `scaleX(${idx <= activeStepIdx ? 1 : 0})`,
                        transformOrigin: 'left center',
                      }}
                      className={`h-full w-full rounded-full transition-transform duration-300 ${
                        storyMode === 'solution'
                          ? 'bg-[#0F4C81] dark:bg-sky-400'
                          : 'bg-amber-600 dark:bg-amber-400'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div
            key={`${storyMode}-${activeStep.step}`}
            className="ps-fade-up mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Step {activeStep.step}: {activeStep.title}
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {'outcome' in activeStep ? activeStep.outcome : activeStep.example}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveStepIdx((prev) => (prev + 1) % steps.length)}
              className="ps-btn-secondary group inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
            >
              <span>Next step</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 3. LIVE INTERACTIVE SAFE PRACTICE DEMO + APPROVED SCENARIO LIBRARY */}
      <section id="try-demo" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
            Hands-on demonstration
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Try a safe practice email right now
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Click the highlighted clues, report the email, or test the safe demo link to see the
            exact friendly teaching feedback learners receive.
          </p>
        </div>

        <InteractivePracticeDemo />

        {/* Real Ready-to-Use Library from Database */}
        <div id="scenarios" className="scroll-mt-24 mt-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                More ready-made practice examples
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Filter by everyday situation and open any example to practise spotting warning signs.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter practice emails"
            className="mt-5 flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit max-w-full"
          >
            {categoryTabs.map((tab) => {
              const active = selectedCategory === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(tab.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="mt-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.slug}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/90 dark:hover:bg-slate-800/35 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span>{FRIENDLY_CATEGORY[tpl.category] ?? tpl.category}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="capitalize">{tpl.difficulty}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span>From: {tpl.senderDisplayName}</span>
                  </p>
                  <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                    {tpl.title}
                  </h4>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400 line-clamp-1">
                    Subject: {tpl.subjectLine}
                  </p>
                </div>
                <Link
                  to={`/sim/preview/${tpl.slug}`}
                  className="ps-btn-secondary group inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-[#0F4C81] dark:hover:border-sky-400 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <span>Inspect clues</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </div>
            ))}
            {!catalog && (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading safe practice examples...
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. ONE SERVICE, THREE CONNECTED PARTS */}
      <section className="bg-white dark:bg-[#111827] border-y border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
              One service, three connected parts
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Everything your school or business needs in one place
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300">
              Each part has one clear job. Start with the web dashboard and learning portal today,
              and add everyday browser warnings next.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-4 flex flex-col gap-3">
              {ECOSYSTEM_PARTS.map((part) => {
                const Icon = part.Icon;
                const active = part.id === activePart;
                return (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => setActivePart(part.id)}
                    className={`ps-card-interactive text-left rounded-xl p-4 border cursor-pointer ${
                      active
                        ? 'border-[#0F4C81] dark:border-sky-400 bg-[#0F4C81]/[0.05] dark:bg-sky-400/10 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-[#0F4C81] text-white dark:bg-sky-400 dark:text-slate-950'
                            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {part.label}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {part.audience}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8">
              <div
                key={currentPart.id}
                className="ps-fade-up h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-6 sm:p-8 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                    {currentPart.audience}
                  </p>
                  <h3 className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    {currentPart.headline}
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {currentPart.description}
                  </p>
                  <ul className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700 dark:text-slate-200">
                    {currentPart.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Connected securely so settings, lessons, and reports stay in sync.
                  </span>
                  <Link
                    to={
                      currentPart.ctaTo === '/sim/preview' || firebaseUser
                        ? currentPart.ctaTo
                        : '/auth/sign-in'
                    }
                    className="ps-btn-primary group inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap"
                  >
                    <span>{currentPart.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. WHO IT'S FOR, STUDY TRACKS VISUAL CHART & SIMPLE PLANS */}
      <section id="plans" className="scroll-mt-20 max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-7">
            <div>
              <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                Who PhishShield serves
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Built for real everyday people
              </h2>

              <div
                role="tablist"
                aria-label="Choose customer group"
                className="mt-5 flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
              >
                {AUDIENCES.map((aud) => {
                  const active = aud.id === activeAudience;
                  return (
                    <button
                      key={aud.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveAudience(aud.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {aud.label}
                    </button>
                  );
                })}
              </div>

              <div key={currentAudience.id} className="ps-fade-up mt-5 space-y-3">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {currentAudience.headline}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentAudience.body}
                </p>
                <ul className="pt-2 space-y-2 text-sm text-slate-700 dark:text-slate-200">
                  {currentAudience.groups.map((g) => (
                    <li key={g} className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                      <span>{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              Individual learners can also join on their own — no organisation required.
            </div>
          </div>

          {/* Visual Study Track Duration Bar Graph */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
                  Study plans & certificates
                </p>
                <BarChart3 className="w-4 h-4 text-slate-400 dark:text-slate-500" />
              </div>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Learn at a pace that fits
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Pick a 30, 60, or 90-day plan — or set a custom length. Certificates are earned only
                after finishing lessons, reflections, and the quiz.
              </p>

              <div className="mt-6 space-y-4">
                {(catalog?.programmes ?? []).map((p, idx) => {
                  const widthPct = Math.min(
                    100,
                    Math.max(32, Math.round((p.durationDays / 90) * 100))
                  );
                  const colors = [
                    'bg-sky-500 dark:bg-sky-400',
                    'bg-[#0F4C81] dark:bg-sky-300',
                    'bg-emerald-600 dark:bg-emerald-400',
                  ];
                  return (
                    <div
                      key={p.slug}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {p.title}
                        </h3>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#0F4C81] dark:text-sky-400">
                          {p.durationDays} days
                        </span>
                      </div>
                      <div className="mt-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${widthPct}%` }}
                          className={`ps-bar-grow h-full rounded-full ${colors[idx % colors.length]}`}
                        />
                      </div>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                        {p.requiredLessonsCount} lessons · {p.requiredSimReflections} practice
                        check(s) · {p.minAssessmentScore}% pass mark
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                <span>Every certificate has a unique check code</span>
              </span>
              <Link
                to="/verify"
                className="font-semibold text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
              >
                Verify a certificate →
              </Link>
            </div>
          </div>
        </div>

        {/* Simple Plans */}
        <div>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#0F4C81] dark:text-sky-400">
              Simple, predictable plans
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Start free, then scale when ready
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Start with a free demo or pilot group first. Final subscription pricing is confirmed
              together with pilot schools and businesses.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                name: 'Free Starter',
                tag: 'Best for trying it out',
                desc: 'A limited baseline awareness check for individuals or a small consenting team.',
                items: [
                  'Safe in-app practice inbox',
                  'Short scam-spotting lessons',
                  'Personal dashboard & quiz',
                  'Completion certificate check',
                ],
                featured: false,
                cta: 'Start Free Now',
              },
              {
                name: 'Business Plan',
                tag: 'Monthly or annual · Per team size',
                desc: 'Designed for small and medium businesses, shops, online vendors, and offices.',
                items: [
                  'Approved email practice campaigns',
                  'Local payment & delivery examples',
                  'Department-level progress reports',
                  'Guided onboarding & support',
                ],
                featured: true,
                cta: 'Set Up Workspace',
              },
              {
                name: 'Campus Licence',
                tag: 'Annual institutional plan',
                desc: 'Built for universities and colleges covering chosen faculties or the whole campus.',
                items: [
                  'Student portal & fee-alert examples',
                  'Department & ICT admin roles',
                  'Bulk invites & study schedules',
                  'Periodic campus awareness reports',
                ],
                featured: false,
                cta: 'Start a Campus Pilot',
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`ps-card-interactive rounded-xl p-6 flex flex-col justify-between border ${
                  plan.featured
                    ? 'border-[#0F4C81] dark:border-sky-400 bg-white dark:bg-[#111827] shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]'
                }`}
              >
                <div>
                  <p className="text-xs font-medium text-[#0F4C81] dark:text-sky-400">{plan.tag}</p>
                  <h3 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white">
                    {plan.name}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {plan.desc}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                    {plan.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(firebaseUser ? '/learn' : '/auth/sign-in')}
                  className={`group mt-7 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer ${
                    plan.featured
                      ? 'ps-btn-primary bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950'
                      : 'ps-btn-secondary border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-[#0F4C81] dark:hover:border-sky-400'
                  }`}
                >
                  <span>{plan.cta}</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 4-Part Safety Promise */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Our promise: safe, private, and built to help people
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                A phishing practice service must never act like a real scam tool.
              </p>
            </div>
            <Link
              to="/privacy"
              className="ps-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Lock className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400" />
              <span>Read our safety promise</span>
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
            {[
              {
                title: 'Written permission',
                body: 'Tests only run for organisations that have approved the exercise and who should receive it.',
              },
              {
                title: 'No real passwords',
                body: 'Practice pages never ask for, store, or share anyone’s actual account password.',
              },
              {
                title: 'Private by design',
                body: 'We collect only the basics needed for training progress and let you download or delete your data.',
              },
              {
                title: 'Learning, not punishment',
                body: 'Supportive feedback and group-level reports — never embarrassing anyone for clicking.',
              },
            ].map((rule) => (
              <div key={rule.title}>
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0F4C81] dark:text-sky-400 shrink-0" />
                  <span>{rule.title}</span>
                </p>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {rule.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
