import React, { useMemo, useState } from 'react';
import { QuizConfig, ThemePreset } from '../types';
import {
  QUIZ_CONFIG_SECTIONS,
  THEME_PRESETS,
  TOTAL_CONFIG_COUNT,
} from '../data/quizConfigs';
import { Search, RotateCcw } from 'lucide-react';
import { DEFAULT_QUIZ_CONFIG } from '../data/quizConfigs';

interface QuizConfigPanelProps {
  config: QuizConfig;
  onChange: (next: QuizConfig) => void;
}

export const QuizConfigPanel: React.FC<QuizConfigPanelProps> = ({ config, onChange }) => {
  const [activeSectionId, setActiveSectionId] = useState<string>(QUIZ_CONFIG_SECTIONS[0].id);
  const [search, setSearch] = useState('');

  const updateField = <K extends keyof QuizConfig>(key: K, value: QuizConfig[K]) => {
    if (key === 'themePreset') {
      const preset = THEME_PRESETS[value as ThemePreset];
      if (preset) {
        onChange({
          ...config,
          themePreset: value as ThemePreset,
          primaryAccentColor: preset.primaryAccentColor,
          canvasBackgroundColor: preset.canvasBackgroundColor,
          cardSurfaceColor: preset.cardSurfaceColor,
          textColor: preset.textColor,
          radioCheckboxColor: preset.radioCheckboxColor,
          ...(preset.radioCheckboxHoverTint
            ? { radioCheckboxHoverTint: preset.radioCheckboxHoverTint }
            : {}),
        });
        return;
      }
    }
    onChange({ ...config, [key]: value });
  };

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return QUIZ_CONFIG_SECTIONS.filter((s) => s.id === activeSectionId);
    }
    return QUIZ_CONFIG_SECTIONS.map((s) => ({
      ...s,
      fields: s.fields.filter(
        (f) =>
          f.label.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          String(f.key).toLowerCase().includes(q)
      ),
    })).filter((s) => s.fields.length > 0);
  }, [activeSectionId, search]);

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            Quiz Configuration Engine
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
              {TOTAL_CONFIG_COUNT}
            </span>{' '}
            active settings across 10 categories · All settings apply live to the exam runner and analytics
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${TOTAL_CONFIG_COUNT} settings...`}
              className="pl-9 pr-3.5 py-2 text-sm bg-white/75 dark:bg-slate-950/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 rounded-xl w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_QUIZ_CONFIG })}
            className="fq-frost-soft inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Category Sidebar + Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {!search.trim() && (
          <div className="lg:col-span-3 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5 lg:gap-1">
              {QUIZ_CONFIG_SECTIONS.map((sec, idx) => {
                const active = sec.id === activeSectionId;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSectionId(sec.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm transition-colors flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-sky-600 text-white font-medium shadow-sm shadow-sky-600/20'
                        : 'fq-frost-soft lg:bg-transparent lg:border-0 lg:shadow-none text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/55'
                    }`}
                  >
                    <span className="truncate">
                      {String(idx + 1).padStart(2, '0')}. {sec.title}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums shrink-0 ${
                        active ? 'text-sky-100' : 'text-slate-400'
                      }`}
                    >
                      {sec.fields.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Live Preview of Radio & Checkbox Custom Color */}
            <div className="mt-6 p-4 rounded-2xl fq-frost-soft space-y-3">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Choice Control Preview
              </div>
              <div
                className="flex items-center gap-5"
                style={{ '--fq-choice-color': config.radioCheckboxColor } as React.CSSProperties}
              >
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input type="radio" checked readOnly className="fq-radio" />
                  <span>Radio</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked readOnly className="fq-checkbox" />
                  <span>Check</span>
                </label>
              </div>
            </div>
          </div>
        )}

        <div className={search.trim() ? 'lg:col-span-12 space-y-6' : 'lg:col-span-9 space-y-6'}>
          {filteredSections.length === 0 ? (
            <div className="fq-frost p-8 text-center text-sm text-slate-500 dark:text-slate-400 rounded-2xl">
              No configuration settings match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filteredSections.map((section) => (
              <div
                key={section.id}
                className="fq-frost rounded-2xl overflow-hidden"
              >
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/70 bg-white/40 dark:bg-slate-950/35">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    {section.title}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {section.description}
                  </p>
                </div>

                {section.id === 'theming' && !search.trim() && (
                  <div className="px-4 sm:px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/70">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                      {(Object.keys(THEME_PRESETS) as ThemePreset[]).map((presetId) => {
                        const preset = THEME_PRESETS[presetId];
                        const selected = config.themePreset === presetId;
                        return (
                          <button
                            key={presetId}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => updateField('themePreset', presetId)}
                            className={`text-left rounded-xl p-2 border transition-all min-w-0 ${
                              selected
                                ? 'border-sky-600 ring-2 ring-sky-500/25 bg-white/90 dark:bg-slate-900/90'
                                : 'border-slate-200/80 dark:border-slate-700/70 bg-white/55 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <div
                              className="h-9 rounded-lg border border-black/10 p-1.5 flex items-end justify-between overflow-hidden"
                              style={{
                                backgroundColor: preset.canvasBackgroundColor,
                                backgroundImage: preset.ambientBackground,
                              }}
                            >
                              <span
                                className="w-7 h-3.5 rounded-sm border border-black/10"
                                style={{ backgroundColor: preset.cardSurfaceColor }}
                              />
                              <span className="flex items-center gap-1">
                                <span
                                  className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15"
                                  style={{ backgroundColor: preset.primaryAccentColor }}
                                />
                                {preset.secondaryAccentColor && (
                                  <span
                                    className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15"
                                    style={{ backgroundColor: preset.secondaryAccentColor }}
                                  />
                                )}
                              </span>
                            </div>
                            <div className="mt-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                              {preset.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60">
                  {section.fields.map((field) => {
                    const val = config[field.key];
                    return (
                      <div
                        key={field.key}
                        className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                      >
                        <div className="space-y-0.5 max-w-xl">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {field.label}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {field.description}
                          </div>
                        </div>

                        <div className="w-full sm:w-auto shrink-0">
                          {field.type === 'toggle' && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(val)}
                              onClick={() => updateField(field.key, !val as any)}
                              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                val ? 'bg-sky-600' : 'bg-slate-300/90 dark:bg-slate-700'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                                  val ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </button>
                          )}

                          {(field.type === 'number' || field.type === 'decimal') && (
                            <input
                              type="number"
                              min={field.min}
                              max={field.max}
                              step={field.step ?? (field.type === 'decimal' ? 0.25 : 1)}
                              value={Number(val ?? 0)}
                              onChange={(e) =>
                                updateField(
                                  field.key,
                                  (field.type === 'decimal'
                                    ? parseFloat(e.target.value) || 0
                                    : parseInt(e.target.value, 10) || 0) as any
                                )
                              }
                              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl text-right focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                          )}

                          {field.type === 'select' && (
                            <select
                              value={String(val)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const isNumeric = field.key === 'decimalPrecision';
                                updateField(field.key, (isNumeric ? Number(raw) : raw) as any);
                              }}
                              className="w-full sm:w-60 px-3 py-1.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            >
                              {field.options?.map((opt) => (
                                <option key={String(opt.value)} value={String(opt.value)}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          {field.type === 'color' && (
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={String(val || '#0284c7')}
                                onChange={(e) => updateField(field.key, e.target.value as any)}
                                className="w-9 h-8 p-0.5 bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 rounded-lg cursor-pointer"
                              />
                              <input
                                type="text"
                                value={String(val || '')}
                                onChange={(e) => updateField(field.key, e.target.value as any)}
                                className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                              />
                            </div>
                          )}

                          {field.type === 'text' && (
                            <input
                              type="text"
                              value={String(val || '')}
                              placeholder={field.placeholder}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-full sm:w-64 px-3 py-1.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                          )}

                          {field.type === 'textarea' && (
                            <textarea
                              rows={2}
                              value={String(val || '')}
                              placeholder={field.placeholder}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-full sm:w-72 px-3 py-1.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                          )}

                          {field.type === 'datetime' && (
                            <input
                              type="datetime-local"
                              value={String(val || '')}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-full sm:w-56 px-3 py-1.5 text-sm font-mono bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
