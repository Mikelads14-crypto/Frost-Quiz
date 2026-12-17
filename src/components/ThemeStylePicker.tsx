import React from 'react';
import { Flame, Snowflake, Trees } from 'lucide-react';
import { AppStyle } from '../types';
import { APP_STYLES } from '../data/appStyles';

interface ThemeStylePickerProps {
  value: AppStyle;
  onChange: (style: AppStyle) => void;
  compact?: boolean;
  className?: string;
}

export const AppStyleIcon: React.FC<{ styleId: AppStyle; className?: string }> = ({
  styleId,
  className = 'w-3.5 h-3.5',
}) => {
  if (styleId === 'flames') return <Flame className={className} />;
  if (styleId === 'christmas') return <Trees className={className} />;
  return <Snowflake className={className} />;
};

export const ThemeStylePicker: React.FC<ThemeStylePickerProps> = ({
  value,
  onChange,
  compact = false,
  className = '',
}) => {
  return (
    <div
      role="group"
      aria-label="App styling theme"
      className={`fq-frost-soft grid grid-cols-3 gap-1 p-1 rounded-xl ${className}`}
    >
      {APP_STYLES.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            title={`${opt.label} — ${opt.description}`}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center justify-center gap-1 rounded-lg font-medium transition-all whitespace-nowrap ${
              compact ? 'px-2 py-1.5 text-[11px] min-h-[34px]' : 'px-2 py-1.5 text-xs min-h-[36px]'
            } ${
              active
                ? 'bg-white dark:bg-slate-900/90 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/45 dark:hover:bg-white/5'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
              style={{
                background:
                  opt.id === 'christmas'
                    ? `linear-gradient(135deg, ${opt.primarySwatch} 0% 50%, ${opt.secondarySwatch} 50% 100%)`
                    : `linear-gradient(135deg, ${opt.secondarySwatch} 0%, ${opt.primarySwatch} 100%)`,
              }}
            />
            <span className="truncate">{opt.id === 'christmas' && compact ? 'Xmas' : opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
