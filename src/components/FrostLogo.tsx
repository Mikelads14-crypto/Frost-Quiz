import React, { useId } from 'react';

interface FrostLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  showWordmark?: boolean;
  className?: string;
  badge?: string;
}

const ARM_ANGLES = [0, 60, 120, 180, 240, 300] as const;

export const FrostLogo: React.FC<FrostLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
  badge,
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `fqBg-${uid}`;
  const auraId = `fqAura-${uid}`;
  const armId = `fqArm-${uid}`;
  const glowId = `fqGlow-${uid}`;
  const flameId = `fqFlame-${uid}`;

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
      {/* Adaptive Emblem Tile (Snowflake for Frost/Christmas, Flame for Flames) */}
      <div
        style={{ width: iconSize, height: iconSize }}
        className="relative shrink-0 flex items-center justify-center rounded-xl overflow-hidden shadow-sm shadow-sky-500/25 group"
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full transform transition-transform duration-300 group-hover:scale-105"
        >
          <defs>
            <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--fq-logo-start, #0ea5e9)" />
              <stop offset="48%" stopColor="var(--fq-logo-mid, #0284c7)" />
              <stop offset="100%" stopColor="var(--fq-logo-end, #0c4a6e)" />
            </linearGradient>

            <radialGradient id={auraId} cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="var(--fq-logo-aura, #e0f2fe)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--fq-logo-mid, #0284c7)" stopOpacity="0" />
            </radialGradient>

            <linearGradient id={armId} x1="24" y1="6" x2="24" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="50%" stopColor="var(--fq-logo-inner, #e0f2fe)" />
              <stop offset="100%" stopColor="var(--fq-logo-glow, #bae6fd)" />
            </linearGradient>

            <linearGradient id={flameId} x1="24" y1="7" x2="24" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#fed7aa" />
            </linearGradient>

            <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0.8" stdDeviation="1.2" floodColor="var(--fq-logo-glow, #bae6fd)" floodOpacity="0.5" />
            </filter>
          </defs>

          {/* Rounded Shield Tile */}
          <rect width="48" height="48" rx="12" fill={`url(#${bgId})`} />
          <circle cx="24" cy="24" r="20" fill={`url(#${auraId})`} />

          {/* Subtle Inner Rim */}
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

          {/* 6-Fold Symmetrical Dendritic Snowflake (Frost & Christmas) */}
          <g className="fq-glyph-snow" filter={`url(#${glowId})`}>
            {ARM_ANGLES.map((angle) => (
              <g key={angle} transform={`rotate(${angle} 24 24)`}>
                <line
                  x1="24"
                  y1="24"
                  x2="24"
                  y2="7.2"
                  stroke={`url(#${armId})`}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <path
                  d="M19.5 13.4L24 9.5L28.5 13.4"
                  stroke="#ffffff"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M20.3 18.2L24 14.9L27.7 18.2"
                  stroke="var(--fq-logo-glow, #bae6fd)"
                  strokeWidth="1.55"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M24 5.4L25.6 7.4L24 9.2L22.4 7.4Z"
                  fill="#ffffff"
                />
              </g>
            ))}

            <polygon
              points="24,18.2 29,21.1 29,26.9 24,29.8 19,26.9 19,21.1"
              fill="var(--fq-logo-core, rgba(12, 74, 110, 0.65))"
              stroke="#ffffff"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="24,21 26.6,22.5 26.6,25.5 24,27 21.4,25.5 21.4,22.5"
              fill="var(--fq-logo-inner, #e0f2fe)"
            />
            <circle cx="24" cy="24" r="1.4" fill="#ffffff" />
          </g>

          {/* Stylized Layered Flame Emblem (Flames style) */}
          <g className="fq-glyph-flames" filter={`url(#${glowId})`}>
            <path
              d="M24.6 7.5C25.2 13.2 20.5 16.5 18.7 20.4C17.8 22.3 17.6 24.4 18.2 26.2C16.7 24.9 16 22.9 16.1 20.8C12.7 23.6 11.4 28.5 13 32.8C14.7 37.3 19.1 40.3 24.1 40.3C30.8 40.3 36.1 35 36.1 28.3C36.1 21.2 31 16 27.6 11.7C26.5 10.3 25.5 8.9 24.6 7.5Z"
              fill={`url(#${flameId})`}
            />
            <path
              d="M24.2 21.8C24.5 25.3 21.4 27.4 20.4 30.1C19.6 32.4 20.6 35.1 22.8 36.2C25.7 37.6 29.2 35.6 29.5 32.2C29.8 28.5 26.3 25.6 24.2 21.8Z"
              fill="#ea580c"
              fillOpacity="0.82"
            />
            <path
              d="M24.3 29.2C24.1 30.9 22.7 32 22.6 33.4C22.5 34.7 23.6 35.6 24.8 35.4C26 35.2 26.7 34.1 26.5 32.8C26.2 31.4 24.9 30.4 24.3 29.2Z"
              fill="#ffffff"
            />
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
              className="font-semibold fq-wordmark-accent ml-0.5"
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
