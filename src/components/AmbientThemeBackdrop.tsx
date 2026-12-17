import React from 'react';
import { AppStyle } from '../types';

interface AmbientThemeBackdropProps {
  styleId: AppStyle;
}

const EMBER_SPECS = [
  { left: '8%', size: 5, dur: '6.8s', delay: '-1.2s', drift: '22px', color: '#f97316' },
  { left: '19%', size: 4, dur: '8.2s', delay: '-4.5s', drift: '-18px', color: '#fbbf24' },
  { left: '31%', size: 6, dur: '7.4s', delay: '-2.8s', drift: '28px', color: '#ef4444' },
  { left: '44%', size: 4, dur: '9.1s', delay: '-6.0s', drift: '-24px', color: '#fb923c' },
  { left: '57%', size: 5, dur: '6.5s', delay: '-0.7s', drift: '16px', color: '#f59e0b' },
  { left: '68%', size: 4, dur: '7.9s', delay: '-3.4s', drift: '-20px', color: '#f97316' },
  { left: '79%', size: 6, dur: '8.6s', delay: '-5.1s', drift: '26px', color: '#dc2626' },
  { left: '91%', size: 4, dur: '7.1s', delay: '-2.0s', drift: '-16px', color: '#fbbf24' },
];

const SNOW_SPECS = [
  { left: '6%', size: 5, dur: '13s', delay: '-2s', drift: '26px', opacity: 0.52 },
  { left: '15%', size: 3, dur: '16s', delay: '-9s', drift: '-20px', opacity: 0.38 },
  { left: '24%', size: 6, dur: '11.5s', delay: '-5s', drift: '32px', opacity: 0.48 },
  { left: '33%', size: 4, dur: '14.5s', delay: '-11s', drift: '-16px', opacity: 0.42 },
  { left: '43%', size: 5, dur: '12.5s', delay: '-3.5s', drift: '22px', opacity: 0.5 },
  { left: '53%', size: 3, dur: '17s', delay: '-7.5s', drift: '-24px', opacity: 0.36 },
  { left: '62%', size: 6, dur: '11s', delay: '-1.2s', drift: '28px', opacity: 0.5 },
  { left: '72%', size: 4, dur: '15s', delay: '-10s', drift: '-18px', opacity: 0.42 },
  { left: '82%', size: 5, dur: '13.2s', delay: '-4.2s', drift: '20px', opacity: 0.46 },
  { left: '93%', size: 4, dur: '14s', delay: '-8.3s', drift: '-22px', opacity: 0.4 },
];

export const AmbientThemeBackdrop: React.FC<AmbientThemeBackdropProps> = ({ styleId }) => {
  if (styleId === 'frost') return null;

  if (styleId === 'flames') {
    return (
      <div
        aria-hidden="true"
        className="fq-ambient-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        {/* Subtle breathing warm hearth glow along bottom edge */}
        <div
          className="fq-hearth-glow absolute inset-x-0 bottom-0 h-56 sm:h-72"
          style={{
            background:
              'radial-gradient(ellipse 68% 75% at 50% 108%, rgba(234, 88, 12, 0.24) 0%, rgba(220, 38, 38, 0.12) 48%, transparent 78%)',
          }}
        />
        {EMBER_SPECS.map((e, idx) => (
          <span
            key={idx}
            className="fq-ember-particle absolute -bottom-2 rounded-full"
            style={
              {
                left: e.left,
                width: `${e.size}px`,
                height: `${e.size}px`,
                backgroundColor: e.color,
                boxShadow: `0 0 ${e.size * 2.4}px ${e.color}`,
                '--fq-dur': e.dur,
                '--fq-delay': e.delay,
                '--fq-drift': e.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fq-ambient-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Gentle drifting winter snowfall paired with crimson & evergreen glow */}
      {SNOW_SPECS.map((s, idx) => (
        <span
          key={idx}
          className="fq-snow-particle absolute -top-2 rounded-full bg-emerald-700/20 dark:bg-white/80"
          style={
            {
              left: s.left,
              width: `${s.size}px`,
              height: `${s.size}px`,
              '--fq-dur': s.dur,
              '--fq-delay': s.delay,
              '--fq-drift': s.drift,
              '--fq-snow-opacity': s.opacity,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
