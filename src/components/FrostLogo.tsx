import React from 'react';

interface FrostLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  showWordmark?: boolean;
  className?: string;
  badge?: string;
}

export const FrostLogo: React.FC<FrostLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
  badge,
}) => {
  const pixelSize =
    typeof size === 'number'
      ? size
      : size === 'xs'
      ? 24
      : size === 'sm'
      ? 30
      : size === 'md'
      ? 36
      : size === 'lg'
      ? 44
      : 54;

  const iconSize = pixelSize;

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {/* Precision Geometric Glacial Emblem */}
      <div
        style={{ width: iconSize, height: iconSize }}
        className="relative shrink-0 flex items-center justify-center rounded-xl overflow-hidden shadow-sm shadow-sky-500/20 group"
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full transform transition-transform duration-300 group-hover:scale-105"
        >
          <defs>
            {/* Ambient Background Gradient */}
            <linearGradient id="fqBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="45%" stopColor="#0369a1" />
              <stop offset="100%" stopColor="#075985" />
            </linearGradient>

            {/* Northern Aurora Ice Shard Gradient */}
            <linearGradient id="fqShardTop" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.4" />
            </linearGradient>

            <linearGradient id="fqShardRight" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>

            <linearGradient id="fqShardLeft" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>

            <linearGradient id="fqCore" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.3" />
            </linearGradient>

            {/* Specular Rim Filter */}
            <filter id="fqGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#38bdf8" floodOpacity="0.4" />
            </filter>
          </defs>

          {/* Chamfered Outer Frosted Hex Shield */}
          <rect width="48" height="48" rx="12" fill="url(#fqBgGrad)" />

          {/* Inner Specular Border Highlight */}
          <rect
            x="1"
            y="1"
            width="46"
            height="46"
            rx="11"
            stroke="rgba(255, 255, 255, 0.35)"
            strokeWidth="1.2"
            fill="none"
          />

          {/* Faceted Crystalline Snowflake Star */}
          <g filter="url(#fqGlow)">
            {/* Top North Facet */}
            <path
              d="M24 7L28 17L24 21L20 17L24 7Z"
              fill="url(#fqShardTop)"
            />
            {/* Bottom South Facet */}
            <path
              d="M24 41L20 31L24 27L28 31L24 41Z"
              fill="url(#fqShardRight)"
              opacity="0.9"
            />
            {/* East Facet */}
            <path
              d="M41 24L31 28L27 24L31 20L41 24Z"
              fill="url(#fqShardRight)"
            />
            {/* West Facet */}
            <path
              d="M7 24L17 20L21 24L17 28L7 24Z"
              fill="url(#fqShardLeft)"
            />

            {/* Diagonals / Refraction Shards */}
            <path
              d="M36 12L28 18L24 24L30 20L36 12Z"
              fill="#7dd3fc"
              opacity="0.85"
            />
            <path
              d="M12 36L20 30L24 24L18 28L12 36Z"
              fill="#0284c7"
              opacity="0.75"
            />
            <path
              d="M12 12L20 18L24 24L18 20L12 12Z"
              fill="#e0f2fe"
              opacity="0.9"
            />
            <path
              d="M36 36L28 30L24 24L30 28L36 36Z"
              fill="#0369a1"
              opacity="0.8"
            />

            {/* Central Diamond Crystal Node */}
            <path
              d="M24 19L29 24L24 29L19 24L24 19Z"
              fill="url(#fqCore)"
              stroke="rgba(255,255,255,0.8)"
              strokeWidth="1"
            />

            {/* Core Specular Star Center */}
            <circle cx="24" cy="24" r="2" fill="#ffffff" />
          </g>
        </svg>
      </div>

      {/* Typography Wordmark */}
      {showWordmark && (
        <div className="flex items-baseline gap-1.5 min-w-0">
          <div className="flex items-center tracking-tight leading-none">
            <span
              style={{
                fontSize:
                  pixelSize >= 44
                    ? '1.35rem'
                    : pixelSize >= 34
                    ? '1.15rem'
                    : '1rem',
              }}
              className="font-semibold text-slate-900 dark:text-white"
            >
              Frost
            </span>
            <span
              style={{
                fontSize:
                  pixelSize >= 44
                    ? '1.35rem'
                    : pixelSize >= 34
                    ? '1.15rem'
                    : '1rem',
              }}
              className="font-semibold text-sky-600 dark:text-sky-400 ml-0.5"
            >
              Quiz
            </span>
          </div>
          {badge && (
            <span className="text-[10px] uppercase font-mono tracking-wider font-semibold px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/20">
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
