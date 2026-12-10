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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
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
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search all 120 settings..."
              className="pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-sky-600/30"
            />
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_QUIZ_CONFIG })}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Category Sidebar + Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {!search.trim() && (
          <div className="lg:col-span-3 space-y-1">
            {QUIZ_CONFIG_SECTIONS.map((sec, idx) => {
              const active = sec.id === activeSectionId;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-sky-600 text-white font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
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

            {/* Live Preview of Radio & Checkbox Custom Color */}
            <div className="mt-6 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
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
            <div className="p-8 text-center text-sm text-slate-500 border border-slate-200 dark:border-slate-800 rounded-lg">
              No configuration settings match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filteredSections.map((section) => (
              <div
                key={section.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    {section.title}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {section.description}
                  </p>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {section.fields.map((field) => {
                    const val = config[field.key];
                    return (
                      <div
                        key={field.key}
                        className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-0.5 max-w-xl">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {field.label}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {field.description}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {field.type === 'toggle' && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(val)}
                              onClick={() => updateField(field.key, !val as any)}
                              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                val ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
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
                              className="w-28 px-3 py-1.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-right"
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
                              className="w-60 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                                className="w-9 h-8 p-0.5 bg-white border border-slate-200 dark:border-slate-700 rounded cursor-pointer"
                              />
                              <input
                                type="text"
                                value={String(val || '')}
                                onChange={(e) => updateField(field.key, e.target.value as any)}
                                className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                              />
                            </div>
                          )}

                          {field.type === 'text' && (
                            <input
                              type="text"
                              value={String(val || '')}
                              placeholder={field.placeholder}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-64 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          )}

                          {field.type === 'textarea' && (
                            <textarea
                              rows={2}
                              value={String(val || '')}
                              placeholder={field.placeholder}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-72 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          )}

                          {field.type === 'datetime' && (
                            <input
                              type="datetime-local"
                              value={String(val || '')}
                              onChange={(e) => updateField(field.key, e.target.value as any)}
                              className="w-56 px-3 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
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
