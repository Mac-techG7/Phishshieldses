import React, { useEffect, useId, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  formatCompactCount,
  scaleBarPercent,
  type LivePlatformStats,
} from '../domain/stats';

type ChartTab = 'live' | 'goals' | 'library';

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = display;
    const end = value;
    if (start === end) return;
    const duration = 520;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return <span className="tabular-nums">{formatCompactCount(display)}</span>;
}

function RadialGoalRing({
  label,
  valuePct,
  detail,
  colorClass,
  strokeColor,
}: {
  label: string;
  valuePct: number;
  detail: string;
  colorClass: string;
  strokeColor: string;
}) {
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const safePct = Math.max(0, Math.min(100, valuePct));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const offset = mounted ? circumference - (safePct / 100) * circumference : circumference;

  return (
    <div className="ps-card-interactive ps-fade-up rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/55 p-3.5 flex items-center gap-3.5 hover:border-[#0F4C81]/40 dark:hover:border-sky-400/40">
      <div className="relative w-16 h-16 shrink-0">
        <svg viewBox="0 0 68 68" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-slate-200 dark:text-slate-800"
          />
          <circle
            cx="34"
            cy="34"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="ps-ring-transition"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`font-mono text-xs font-bold tabular-nums ${colorClass}`}>
            {safePct}%
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
          {label}
        </p>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">{detail}</p>
      </div>
    </div>
  );
}

export function LivePlatformGraph({
  stats,
  loading,
  refreshing,
  onRefresh,
  onPickCategory,
}: {
  stats: LivePlatformStats | null;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onPickCategory?: (categoryKey: string) => void;
}) {
  const gradId = useId().replace(/:/g, '');
  const [activeTab, setActiveTab] = useState<ChartTab>('live');
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);
  const [hoveredMetric, setHoveredMetric] = useState<string | null>(null);

  const days = stats?.last7Days ?? [];
  const maxDayTotal = Math.max(1, ...days.map((d) => d.total));
  const activeDay = days[selectedDayIdx] ?? days[days.length - 1] ?? null;

  const totals = stats?.totals ?? {
    users: 0,
    organisations: 0,
    activeEnrolments: 0,
    lessonsCompleted: 0,
    practiceSent: 0,
    practiceReported: 0,
    practiceOpened: 0,
    reflectionsCompleted: 0,
    quizzesTaken: 0,
    certificatesIssued: 0,
  };

  const catalog = stats?.catalog ?? {
    topics: 10,
    lessons: 10,
    templates: 7,
    programmes: 3,
  };

  const metricBars = [
    {
      key: 'users',
      label: 'People joined',
      value: totals.users,
      hint: 'Real registered accounts on PhishShield',
      color: 'bg-[#0F4C81] dark:bg-sky-400',
      Icon: Users,
    },
    {
      key: 'orgs',
      label: 'Schools & businesses',
      value: totals.organisations,
      hint: 'Active group workspaces set up by admins',
      color: 'bg-sky-600 dark:bg-sky-300',
      Icon: Building2,
    },
    {
      key: 'lessons',
      label: 'Lessons finished',
      value: totals.lessonsCompleted,
      hint: 'Short scam-spotting lessons completed so far',
      color: 'bg-emerald-600 dark:bg-emerald-400',
      Icon: BookOpen,
    },
    {
      key: 'practice',
      label: 'Practice tests sent',
      value: totals.practiceSent,
      hint: 'Safe, approved emails tested inside the platform',
      color: 'bg-amber-600 dark:bg-amber-400',
      Icon: Mail,
    },
    {
      key: 'certs',
      label: 'Certificates earned',
      value: totals.certificatesIssued,
      hint: 'Verified completion certificates issued',
      color: 'bg-indigo-600 dark:bg-indigo-400',
      Icon: Award,
    },
  ];

  const maxMetric = Math.max(1, ...metricBars.map((m) => m.value));

  const updatedLabel = stats?.generatedAt
    ? new Date(stats.generatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const tabs: Array<{ id: ChartTab; label: string; shortLabel: string }> = [
    { id: 'live', label: 'Live Numbers', shortLabel: 'Live' },
    { id: 'goals', label: 'What We Measure', shortLabel: 'Key Rates' },
    { id: 'library', label: 'Ready Library', shortLabel: 'Library' },
  ];

  const svgW = 420;
  const svgH = 128;
  const padX = 26;
  const padTop = 16;
  const padBottom = 24;
  const chartH = svgH - padTop - padBottom;
  const stepX = days.length > 1 ? (svgW - padX * 2) / (days.length - 1) : 0;

  const coords = days.map((d, i) => {
    const x = padX + i * stepX;
    const ratio = d.total > 0 ? d.total / maxDayTotal : 0;
    const y = padTop + chartH - ratio * (chartH - 12);
    return { x, y, d, i };
  });

  const linePath =
    coords.length > 0
      ? coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
      : '';
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${padTop + chartH} L ${coords[0].x} ${
          padTop + chartH
        } Z`
      : '';

  const total7DayEvents = days.reduce((acc, item) => acc + item.total, 0);

  return (
    <div
      data-testid="live-platform-graph"
      className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-sm overflow-hidden flex flex-col"
    >
      {/* Top Header Strip */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0F4C81]/10 dark:bg-sky-400/15 flex items-center justify-center text-[#0F4C81] dark:text-sky-400 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight truncate">
              Real PhishShield Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {loading
                ? 'Reading live counts...'
                : `Actual numbers · updated ${updatedLabel ?? 'just now'}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh live numbers"
          className="ps-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#0F4C81]/50 dark:hover:border-sky-400/50 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Updating' : 'Refresh'}</span>
        </button>
      </div>

      {/* Interactive Segmented Tab Bar */}
      <div className="px-5 pt-4">
        <div
          role="tablist"
          aria-label="Choose visual graph view"
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 sm:px-2.5 py-2 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Tab Body */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        {activeTab === 'live' && (
          <div key="tab-live" className="ps-fade-up space-y-5">
            {/* Animated Real Count Horizontal Bar Graph */}
            <div
              className="space-y-2.5"
              role="img"
              aria-label="Live user and training counts bar chart"
            >
              {metricBars.map((bar) => {
                const Icon = bar.Icon;
                const pct = scaleBarPercent(bar.value, maxMetric, bar.value > 0 ? 14 : 4);
                const isHovered = hoveredMetric === bar.key;
                return (
                  <div
                    key={bar.key}
                    onMouseEnter={() => setHoveredMetric(bar.key)}
                    onMouseLeave={() => setHoveredMetric(null)}
                    className="group rounded-md px-2 py-1.5 -mx-2 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                        <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>{bar.label}</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        <AnimatedNumber value={bar.value} />
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`ps-bar-grow h-full rounded-full ${bar.color} ${
                          bar.value === 0 ? 'opacity-25' : 'opacity-100'
                        }`}
                      />
                    </div>
                    {isHovered && (
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {bar.hint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Real Last-7-Days Interactive Activity Graph */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Past 7 days activity
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {activeDay
                    ? `${activeDay.label}: ${activeDay.newUsers} joined · ${activeDay.lessonsDone} lessons · ${activeDay.practiceEvents} tests`
                    : `${total7DayEvents} total actions`}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-2.5">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-[116px] overflow-visible"
                  role="img"
                  aria-label="Interactive 7-day activity line and bar chart"
                >
                  <defs>
                    <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ps-accent)" stopOpacity="0.3" />
                      <stop offset="100%" stopColor="var(--ps-accent)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[0, 0.5, 1].map((t) => {
                    const y = padTop + chartH * t;
                    return (
                      <line
                        key={t}
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="currentColor"
                        strokeDasharray={t === 1 ? undefined : '3 4'}
                        className="text-slate-200 dark:text-slate-800"
                      />
                    );
                  })}

                  {areaPath && <path d={areaPath} fill={`url(#area-${gradId})`} />}

                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="var(--ps-accent)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="ps-line-draw"
                    />
                  )}

                  {coords.map(({ x, y, d, i }) => {
                    const selected = i === selectedDayIdx;
                    const barH = d.total > 0 ? Math.max(8, padTop + chartH - y) : 5;
                    return (
                      <g
                        key={d.dateKey}
                        className="cursor-pointer"
                        onMouseEnter={() => setSelectedDayIdx(i)}
                        onClick={() => setSelectedDayIdx(i)}
                      >
                        <rect
                          x={x - 22}
                          y={padTop}
                          width={44}
                          height={chartH + 20}
                          fill="transparent"
                        />
                        <rect
                          x={x - 8}
                          y={padTop + chartH - barH}
                          width={16}
                          height={barH}
                          rx={3}
                          fill="var(--ps-accent)"
                          opacity={selected ? 0.34 : 0.13}
                        />
                        <circle
                          cx={x}
                          cy={y}
                          r={selected ? 5.5 : 3.5}
                          fill="var(--ps-accent)"
                          stroke="var(--ps-surface)"
                          strokeWidth={2}
                        />
                        <text
                          x={x}
                          y={svgH - 4}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight={selected ? 700 : 500}
                          fill="currentColor"
                          className={
                            selected
                              ? 'text-[#0F4C81] dark:text-sky-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {d.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'goals' && (
          <div key="tab-goals" className="ps-fade-up space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              PhishShield measures real learning and improvement—not just who clicked a link. Every
              ring below is calculated directly from live accounts.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <RadialGoalRing
                label="Participation"
                valuePct={stats?.rates.participationPct ?? 0}
                detail={`${totals.activeEnrolments} of ${totals.users} user(s) in a study plan`}
                colorClass="text-[#0F4C81] dark:text-sky-400"
                strokeColor="var(--ps-accent)"
              />
              <RadialGoalRing
                label="Report rate"
                valuePct={stats?.rates.reportRatePct ?? 0}
                detail={`${totals.practiceReported} of ${totals.practiceSent} tests safely reported`}
                colorClass="text-emerald-700 dark:text-emerald-400"
                strokeColor="#10B981"
              />
              <RadialGoalRing
                label="Opened links"
                valuePct={stats?.rates.interactionRatePct ?? 0}
                detail={`${totals.practiceOpened} clicked a practice link to learn`}
                colorClass="text-amber-700 dark:text-amber-400"
                strokeColor="#F59E0B"
              />
              <RadialGoalRing
                label="Follow-up learning"
                valuePct={stats?.rates.learningCompletionPct ?? 0}
                detail={`${totals.reflectionsCompleted} reflection check(s) finished`}
                colorClass="text-indigo-700 dark:text-indigo-400"
                strokeColor="#6366F1"
              />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {totals.practiceSent === 0
                  ? 'Practice rates start honestly at zero. Sign in to send your first safe practice test and watch these rings fill up live.'
                  : `Live percentages update automatically as learners complete lessons, finish quizzes (${totals.quizzesTaken} taken), and report practice emails.`}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'library' && (
          <div key="tab-library" className="ps-fade-up space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                <p className="text-xl font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400">
                  {catalog.lessons}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Short lessons
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {catalog.templates}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Safe demo emails
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
                <p className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {catalog.programmes}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Study tracks
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Ready-made practice categories (click one to inspect)
              </p>
              {(stats?.categoryBreakdown ?? []).map((cat) => {
                const maxCat = Math.max(
                  1,
                  ...(stats?.categoryBreakdown ?? []).map((c) => c.templates)
                );
                const pct = scaleBarPercent(cat.templates, maxCat, 16);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => onPickCategory?.(cat.key)}
                    className="w-full text-left group rounded-md px-2 py-1.5 -mx-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-200 group-hover:text-[#0F4C81] dark:group-hover:text-sky-400 transition-colors">
                        {cat.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {cat.templates} ready
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className="ps-bar-grow h-full rounded-full bg-[#0F4C81] dark:bg-sky-400 group-hover:bg-sky-600 dark:group-hover:bg-sky-300 transition-colors"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Honest Footer Guarantee */}
        <div className="mt-5 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>100% real counts · Zero fake stats</span>
          </span>
          <span className="font-mono tabular-nums">0 passwords stored</span>
        </div>
      </div>
    </div>
  );
}
