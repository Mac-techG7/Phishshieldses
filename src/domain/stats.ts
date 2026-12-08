export interface DailyActivityPoint {
  dateKey: string; // YYYY-MM-DD (UTC)
  label: string; // e.g. "Mon", "Tue"
  newUsers: number;
  lessonsDone: number;
  practiceEvents: number;
  total: number;
}

export interface LivePlatformStats {
  generatedAt: string;
  totals: {
    users: number;
    organisations: number;
    activeEnrolments: number;
    lessonsCompleted: number;
    practiceSent: number;
    practiceReported: number;
    practiceOpened: number;
    reflectionsCompleted: number;
    quizzesTaken: number;
    certificatesIssued: number;
  };
  catalog: {
    topics: number;
    lessons: number;
    templates: number;
    programmes: number;
  };
  rates: {
    participationPct: number;
    reportRatePct: number;
    interactionRatePct: number;
    learningCompletionPct: number;
  };
  categoryBreakdown: Array<{
    key: string;
    label: string;
    templates: number;
  }>;
  last7Days: DailyActivityPoint[];
}

export function safePercent(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const pct = Math.round((Math.max(0, numerator) / denominator) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function scaleBarPercent(value: number, maxValue: number, minVisiblePct = 0): number {
  if (!Number.isFinite(value) || value <= 0) return minVisiblePct;
  const safeMax = Math.max(maxValue, value, 1);
  return Math.max(minVisiblePct, Math.min(100, Math.round((value / safeMax) * 100)));
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function toUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildLast7DaysSeries(params: {
  now?: Date;
  userDates: Array<Date | string>;
  lessonDates: Array<Date | string>;
  practiceDates: Array<Date | string>;
}): DailyActivityPoint[] {
  const now = params.now ?? new Date();
  const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const buckets = new Map<string, DailyActivityPoint>();
  const orderedKeys: string[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(baseUtc - offset * 86_400_000);
    const key = toUtcDateKey(dt);
    orderedKeys.push(key);
    buckets.set(key, {
      dateKey: key,
      label: offset === 0 ? 'Today' : WEEKDAY_SHORT[dt.getUTCDay()],
      newUsers: 0,
      lessonsDone: 0,
      practiceEvents: 0,
      total: 0,
    });
  }

  const add = (
    items: Array<Date | string>,
    field: 'newUsers' | 'lessonsDone' | 'practiceEvents'
  ) => {
    for (const raw of items) {
      const dt = typeof raw === 'string' ? new Date(raw) : raw;
      if (Number.isNaN(dt.getTime())) continue;
      const point = buckets.get(toUtcDateKey(dt));
      if (!point) continue;
      point[field] += 1;
      point.total += 1;
    }
  };

  add(params.userDates, 'newUsers');
  add(params.lessonDates, 'lessonsDone');
  add(params.practiceDates, 'practiceEvents');

  return orderedKeys.map((k) => buckets.get(k)!);
}

export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return Math.round(n).toLocaleString('en-US');
}
