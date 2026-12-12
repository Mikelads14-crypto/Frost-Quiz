import React from 'react';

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
      {/* Precision 6-Fold Crystalline Snowflake Emblem */}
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
            <linearGradient id="fqSnowBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0ea5e9" />
              <stop offset="48%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0c4a6e" />
            </linearGradient>

            <radialGradient id="fqSnowAura" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="fqCrystalArm" x1="24" y1="6" x2="24" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="50%" stopColor="#e0f2fe" />
              <stop offset="100%" stopColor="#bae6fd" />
            </linearGradient>

            <filter id="fqSnowGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0.8" stdDeviation="1.2" floodColor="#bae6fd" floodOpacity="0.5" />
            </filter>
          </defs>

          {/* Rounded Arctic Shield Tile */}
          <rect width="48" height="48" rx="12" fill="url(#fqSnowBg)" />
          <circle cx="24" cy="24" r="20" fill="url(#fqSnowAura)" />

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

          {/* 6-Fold Symmetrical Dendritic Snowflake */}
          <g filter="url(#fqSnowGlow)">
            {ARM_ANGLES.map((angle) => (
              <g key={angle} transform={`rotate(${angle} 24 24)`}>
                {/* Primary Spine */}
                <line
                  x1="24"
                  y1="24"
                  x2="24"
                  y2="7.2"
                  stroke="url(#fqCrystalArm)"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                {/* Outer V-Chevron Branches */}
                <path
                  d="M19.5 13.4L24 9.5L28.5 13.4"
                  stroke="#ffffff"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Inner V-Chevron Branches */}
                <path
                  d="M20.3 18.2L24 14.9L27.7 18.2"
                  stroke="#bae6fd"
                  strokeWidth="1.55"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Crystalline Tip Diamond */}
                <path
                  d="M24 5.4L25.6 7.4L24 9.2L22.4 7.4Z"
                  fill="#ffffff"
                />
              </g>
            ))}

            {/* Central Hexagonal Crystal Plate */}
            <polygon
              points="24,18.2 29,21.1 29,26.9 24,29.8 19,26.9 19,21.1"
              fill="rgba(12, 74, 110, 0.65)"
              stroke="#ffffff"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <polygon
              points="24,21 26.6,22.5 26.6,25.5 24,27 21.4,25.5 21.4,22.5"
              fill="#e0f2fe"
            />
            <circle cx="24" cy="24" r="1.4" fill="#ffffff" />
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
