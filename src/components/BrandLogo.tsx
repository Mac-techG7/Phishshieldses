import React, { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  align?: 'center' | 'start';
  className?: string;
}

/**
 * Animated PhishShield faceted shield crest stacked above the wordmark.
 * Uses GPU-composited transforms/opacity and honours prefers-reduced-motion.
 */
export function BrandLogo({
  size = 'md',
  showWordmark = true,
  align = 'center',
  className = '',
}: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ps-grad-${uid}`;
  const clipId = `ps-clip-${uid}`;

  const iconSize = {
    sm: 'w-7 h-7',
    md: 'w-8 h-8',
    lg: 'w-12 h-12',
  }[size];

  const textClass = {
    sm: 'text-[11px] leading-none tracking-tight font-bold',
    md: 'text-xs leading-none tracking-tight font-bold',
    lg: 'text-base leading-none tracking-tight font-bold',
  }[size];

  const alignClass = align === 'center' ? 'items-center text-center' : 'items-start text-left';

  return (
    <span
      className={`group inline-flex flex-col ${alignClass} justify-center gap-1 select-none shrink-0 ${className}`}
    >
      <span className={`relative inline-flex items-center justify-center ${iconSize}`}>
        {/* Expanding subtle protective ring behind the shield */}
        <svg
          viewBox="0 0 44 44"
          aria-hidden="true"
          className="ps-logo-ring absolute inset-0 w-full h-full pointer-events-none text-[#0F4C81]/45 dark:text-sky-400/50"
        >
          <path
            d="M22 4 L36 9.5 V21 C36 30.2 29.9 37.3 22 40.2 C14.1 37.3 8 30.2 8 21 V9.5 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>

        {/* Floating faceted shield crest */}
        <svg
          viewBox="0 0 44 44"
          aria-hidden="true"
          className="ps-logo-float relative w-full h-full transition-transform duration-300 group-hover:scale-110"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" className="[stop-color:#1565A8] dark:[stop-color:#7DD3FC]" />
              <stop offset="55%" className="[stop-color:#0F4C81] dark:[stop-color:#38BDF8]" />
              <stop offset="100%" className="[stop-color:#093154] dark:[stop-color:#0284C7]" />
            </linearGradient>
            <clipPath id={clipId}>
              <path d="M22 5.5 L35 10.6 V21.2 C35 29.4 29.4 35.8 22 38.6 C14.6 35.8 9 29.4 9 21.2 V10.6 Z" />
            </clipPath>
          </defs>

          {/* Outer faceted shield body */}
          <path
            d="M22 5.5 L35 10.6 V21.2 C35 29.4 29.4 35.8 22 38.6 C14.6 35.8 9 29.4 9 21.2 V10.6 Z"
            fill={`url(#${gradId})`}
          />

          {/* Right prism facet highlight */}
          <path
            d="M22 5.5 L35 10.6 V21.2 C35 29.4 29.4 35.8 22 38.6 Z"
            className="fill-white/14 dark:fill-slate-950/15"
          />

          {/* Sweeping glass sheen clipped strictly inside the shield */}
          <g clipPath={`url(#${clipId})`}>
            <rect
              x="6"
              y="0"
              width="11"
              height="44"
              className="ps-logo-sheen fill-white/55 dark:fill-white/45"
            />
          </g>

          {/* Inner crisp bezel outline */}
          <path
            d="M22 8.2 L32.4 12.3 V21 C32.4 27.8 27.9 33.1 22 35.5 C16.1 33.1 11.6 27.8 11.6 21 V12.3 Z"
            fill="none"
            className="stroke-white/30 dark:stroke-slate-950/25"
            strokeWidth="1"
          />

          {/* Verified shield checkmark with subtle periodic redraw */}
          <path
            d="M16.2 22.1 L20.2 26.1 L28.2 17.8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.8"
            className="ps-logo-check stroke-white dark:stroke-slate-950"
          />
        </svg>
      </span>

      {showWordmark && (
        <span
          className={`${textClass} text-slate-900 dark:text-white whitespace-nowrap transition-colors group-hover:text-[#0F4C81] dark:group-hover:text-sky-300`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          PhishShield
        </span>
      )}
    </span>
  );
}
