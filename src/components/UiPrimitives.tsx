import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Shield,
  XCircle,
} from 'lucide-react';

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle = 'PhishShield',
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 ${className}`}
      >
        <Shield className="w-8 h-8 text-[#0F4C81] dark:text-sky-400 mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium tracking-tight">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] rounded-lg px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="ps-btn-primary mt-5 inline-flex items-center justify-center px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#0C3D68] text-white dark:bg-sky-400 dark:hover:bg-sky-300 dark:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-12 rounded-md bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
        />
      ))}
    </div>
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  message,
  actionLabel,
  onAction,
}: {
  tone?: 'info' | 'positive' | 'caution' | 'error';
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = {
    info: 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200',
    positive:
      'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200',
    caution:
      'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200',
    error:
      'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200',
  }[tone];

  const Icon = {
    info: Info,
    positive: CheckCircle2,
    caution: Clock,
    error: AlertCircle,
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-lg border p-4 text-sm ${styles}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
        <div>
          {title && <p className="font-semibold mb-0.5">{title}</p>}
          <p className="leading-relaxed">{message}</p>
        </div>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-3 py-1.5 text-xs font-medium rounded-md border border-current/25 hover:bg-black/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 self-start cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Semantic status indicator using clean unboxed text + icon (never rounded pill boxes or hue-only dots).
 */
export function StatusText({
  tone,
  label,
}: {
  tone: 'positive' | 'caution' | 'error' | 'neutral' | 'accent';
  label: string;
}) {
  const map = {
    positive: {
      cls: 'text-emerald-700 dark:text-emerald-400',
      Icon: CheckCircle2,
    },
    caution: {
      cls: 'text-amber-700 dark:text-amber-400',
      Icon: Clock,
    },
    error: {
      cls: 'text-red-700 dark:text-red-400',
      Icon: XCircle,
    },
    accent: {
      cls: 'text-[#0F4C81] dark:text-sky-400',
      Icon: Info,
    },
    neutral: {
      cls: 'text-slate-600 dark:text-slate-400',
      Icon: Info,
    },
  }[tone];

  const Icon = map.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${map.cls}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function MetricCell({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
}) {
  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
      <p className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
        {value}
      </p>
      {sublabel && (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{sublabel}</p>
      )}
    </div>
  );
}

export function formatShortDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
