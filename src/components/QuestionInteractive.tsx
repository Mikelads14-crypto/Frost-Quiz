import React, { useEffect, useRef, useState } from 'react';
import { QuizConfig, QuizQuestion } from '../types';
import { compressImageFile } from '../utils/sanitize';
import { renderRichHtmlWithMath } from '../utils/aiTextFormat';
import {
  ArrowUp,
  ArrowDown,
  Star,
  Upload,
  Mic,
  MicOff,
  Trash2,
  Check,
  MapPin,
} from 'lucide-react';

interface QuestionInteractiveProps {
  question: QuizQuestion;
  config: QuizConfig;
  value: any;
  onChange: (val: any) => void;
  disabled?: boolean;
  shuffledOptions?: QuizQuestion['options'];
}

const MATH_SYMBOLS = ['²', '³', '√', 'π', '∑', '∫', '≤', '≥', '≠', '±', '∞', 'θ', 'Δ', '÷', '×'];
const CHEM_SYMBOLS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉', '⁺', '⁻', '→', '⇌', 'Δ'];

export const QuestionInteractive: React.FC<QuestionInteractiveProps> = ({
  question,
  config,
  value,
  onChange,
  disabled = false,
  shuffledOptions,
}) => {
  const options = shuffledOptions || question.options || [];
  const choiceColor = config.radioCheckboxColor || '#0284c7';

  const choiceStyleVars = {
    '--fq-choice-color': choiceColor,
    '--fq-choice-border': '#94a3b8',
  } as React.CSSProperties;

  const isCentered = config.questionAlignment === 'center';

  const getLayoutGridClass = (layout: string) => {
    const yGap = config.compactOptionSpacing ? 'gap-y-2' : 'gap-y-3.5';
    switch (layout) {
      case 'horizontal':
        return `flex flex-wrap items-center gap-x-3 sm:gap-x-6 ${yGap}${isCentered ? ' justify-center' : ''}`;
      case 'aligned':
      case 'grid_2':
        return `grid grid-cols-1 sm:grid-cols-2 gap-x-4 sm:gap-x-6 ${yGap} items-stretch${isCentered ? ' justify-items-center' : ''}`;
      case 'grid_3':
        return `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 sm:gap-x-6 ${yGap} items-stretch${isCentered ? ' justify-items-center' : ''}`;
      case 'grid_4':
        return `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-6 ${yGap} items-stretch${isCentered ? ' justify-items-center' : ''}`;
      case 'vertical':
      default:
        return `flex flex-col ${config.compactOptionSpacing ? 'gap-2' : 'gap-3'}${isCentered ? ' items-center' : ''}`;
    }
  };


  // Drawing canvas state
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (question.type !== 'drawing_canvas' || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    if (typeof value === 'string' && value.startsWith('data:image')) {
      const img = new Image();
      img.onload = () => {
        if (canvasRef.current) {
          const c = canvasRef.current.getContext('2d');
          c?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
          c?.drawImage(img, 0, 0);
        }
      };
      img.src = value;
    } else {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [question.id, question.type, value]);

  // Audio recording state
  const [recording, setRecording] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, [question.id]);

  const toggleAudioRecording = () => {
    if (disabled) return;
    setMediaError(null);
    if (recording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setRecording(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onChange((value ? value + ' ' : '') + '[Voice recording captured]');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            transcript += event.results[i][0].transcript + ' ';
          }
        }
        if (transcript.trim()) {
          onChange(((typeof value === 'string' ? value : '') + ' ' + transcript.trim()).trim());
        }
      };
      rec.onerror = () => {
        setRecording(false);
        setMediaError('Microphone speech capture failed or permission was denied. You can type your response below.');
      };
      rec.onend = () => setRecording(false);
      recognitionRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setRecording(false);
      setMediaError('Unable to start voice recording. Check microphone permissions or type your response below.');
    }
  };

  // Single-Choice Radio Types
  if (
    question.type === 'multiple_choice' ||
    question.type === 'true_false' ||
    question.type === 'yes_no' ||
    question.type === 'likert_scale'
  ) {
    const isHorizontal = config.radioButtonLayout === 'horizontal';
    return (
      <div className={getLayoutGridClass(config.radioButtonLayout)} style={choiceStyleVars}>
        {options.map((opt) => {
          const checked = value === opt.id;
          return (
            <label
              key={opt.id}
              className={`group ${
                isHorizontal ? 'inline-flex' : 'flex'
              } items-center gap-3 p-3 sm:p-3.5 min-h-[46px] rounded-xl border cursor-pointer select-none transition-all ${
                checked
                  ? 'border-sky-500/80 bg-sky-50/70 dark:bg-sky-950/30 shadow-xs'
                  : 'border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-slate-900/30 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white/70 dark:hover:bg-slate-900/50'
              } ${disabled ? 'opacity-70 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name={`q-${question.id}`}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(opt.id)}
                className="fq-radio shrink-0"
              />
              <div
                className={`fq-rich-content text-sm leading-relaxed flex-1 min-w-0 transition-colors ${
                  checked
                    ? 'font-medium text-slate-900 dark:text-slate-100'
                    : 'text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100'
                }`}
                dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
              />
            </label>
          );
        })}
      </div>
    );
  }

  // Multi-Select Checkboxes
  if (question.type === 'multiple_select') {
    const selected: string[] = Array.isArray(value) ? value : [];
    const toggle = (id: string) => {
      if (disabled) return;
      if (selected.includes(id)) {
        onChange(selected.filter((x) => x !== id));
      } else {
        onChange([...selected, id]);
      }
    };
    const isHorizontal = config.checkboxLayout === 'horizontal';
    return (
      <div className={getLayoutGridClass(config.checkboxLayout)} style={choiceStyleVars}>
        {options.map((opt) => {
          const checked = selected.includes(opt.id);
          return (
            <label
              key={opt.id}
              className={`group ${
                isHorizontal ? 'inline-flex' : 'flex'
              } items-center gap-3 p-3 sm:p-3.5 min-h-[46px] rounded-xl border cursor-pointer select-none transition-all ${
                checked
                  ? 'border-sky-500/80 bg-sky-50/70 dark:bg-sky-950/30 shadow-xs'
                  : 'border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-slate-900/30 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white/70 dark:hover:bg-slate-900/50'
              } ${disabled ? 'opacity-70 cursor-not-allowed' : ''}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggle(opt.id)}
                className="fq-checkbox shrink-0"
              />
              <div
                className={`fq-rich-content text-sm leading-relaxed flex-1 min-w-0 transition-colors ${
                  checked
                    ? 'font-medium text-slate-900 dark:text-slate-100'
                    : 'text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100'
                }`}
                dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
              />
            </label>
          );
        })}
      </div>
    );
  }

  // Dropdown Select
  if (question.type === 'dropdown') {
    return (
      <select
        disabled={disabled}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full max-w-md min-h-[44px] px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600/30 ${
          isCentered ? 'mx-auto text-center' : ''
        }`}
      >
        <option value="">Select an answer...</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.html.replace(/<[^>]*>/g, '')}
          </option>
        ))}
      </select>
    );
  }

  // Image Choice
  if (question.type === 'image_choice') {
    const isHorizontal = config.radioButtonLayout === 'horizontal';
    return (
      <div className={getLayoutGridClass(config.radioButtonLayout)} style={choiceStyleVars}>
        {options.map((opt) => {
          const checked = value === opt.id;
          return (
            <label
              key={opt.id}
              className={`group ${
                isHorizontal ? 'inline-flex' : 'flex'
              } flex-col sm:flex-row items-start gap-3.5 p-3 sm:p-3.5 rounded-xl border cursor-pointer select-none transition-all ${
                checked
                  ? 'border-sky-500/80 bg-sky-50/70 dark:bg-sky-950/30 shadow-xs'
                  : 'border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-slate-900/30 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white/70 dark:hover:bg-slate-900/50'
              } ${disabled ? 'opacity-70 cursor-not-allowed' : ''}`}
            >
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="radio"
                  name={`q-${question.id}`}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onChange(opt.id)}
                  className="fq-radio shrink-0"
                />
                <span className="sm:hidden text-xs font-semibold text-slate-500">Select Image</span>
              </div>
              <div className="flex flex-col gap-2 flex-1 min-w-0 w-full">
                {opt.imageUrl ? (
                  <img
                    src={opt.imageUrl}
                    alt="Option visual"
                    referrerPolicy="no-referrer"
                    className="w-full sm:w-44 h-32 sm:h-28 object-cover rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  />
                ) : (
                  <div className="w-full sm:w-44 h-24 bg-slate-100 dark:bg-slate-800 rounded-lg flex items-center justify-center text-xs text-slate-400">
                    Visual Choice
                  </div>
                )}
                <div
                  className={`fq-rich-content text-sm leading-relaxed transition-colors ${
                    checked
                      ? 'font-medium text-slate-900 dark:text-slate-100'
                      : 'text-slate-700 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100'
                  }`}
                  dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
                />
              </div>
            </label>
          );
        })}
      </div>
    );
  }

  // 0-10 NPS Scale
  if (question.type === 'nps_scale') {
    return (
      <div className={`space-y-2 ${isCentered ? 'w-full max-w-xl mx-auto' : ''}`}>
        <div className={`flex flex-wrap items-center gap-1.5 ${isCentered ? 'justify-center' : ''}`}>
          {Array.from({ length: 11 }, (_, n) => {
            const active = Number(value) === n && value !== '' && value !== undefined;
            return (
              <button
                type="button"
                key={n}
                disabled={disabled}
                onClick={() => onChange(n)}
                style={{
                  backgroundColor: active ? choiceColor : undefined,
                  borderColor: active ? choiceColor : undefined,
                }}
                className={`flex-1 min-w-[38px] min-h-[44px] py-2 px-1 text-sm font-mono tabular-nums font-medium rounded-xl border transition-colors ${
                  active
                    ? 'text-white'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
        <div className="flex justify-between text-xs text-slate-500">
          <span>0 — Lowest</span>
          <span>10 — Highest</span>
        </div>
      </div>
    );
  }

  // Short Text / Sentence Correction / Acronym / Translation
  if (
    question.type === 'short_answer' ||
    question.type === 'sentence_correction' ||
    question.type === 'acronym_expansion' ||
    question.type === 'translation'
  ) {
    return (
      <input
        type="text"
        disabled={disabled}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          question.type === 'translation'
            ? 'Enter translated text...'
            : question.type === 'acronym_expansion'
            ? 'Enter full expanded term...'
            : question.type === 'sentence_correction'
            ? 'Rewrite the corrected sentence...'
            : 'Type your answer...'
        }
        className={`w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/30 ${
          isCentered ? 'text-center max-w-xl mx-auto' : ''
        }`}
      />
    );
  }

  // Long Essay
  if (question.type === 'long_essay') {
    const textVal = String(value || '');
    const words = textVal.trim() ? textVal.trim().split(/\s+/).length : 0;
    return (
      <div className="space-y-1.5">
        <textarea
          rows={6}
          disabled={disabled}
          value={textVal}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Write your full structured response..."
          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/30"
        />
        <div className="text-xs text-slate-500 font-mono tabular-nums text-right">
          {words} words
        </div>
      </div>
    );
  }

  // Fill in the Blanks
  if (question.type === 'fill_blank') {
    const count = Math.max((question.acceptedAnswers || []).length, 1);
    const arr: string[] = Array.isArray(value) ? value : Array(count).fill('');
    return (
      <div className="space-y-3">
        {Array.from({ length: count }, (_, idx) => (
          <div key={idx} className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-500 w-16 shrink-0">Blank #{idx + 1}</span>
            <input
              type="text"
              disabled={disabled}
              value={arr[idx] || ''}
              onChange={(e) => {
                const next = [...arr];
                next[idx] = e.target.value;
                onChange(next);
              }}
              placeholder={`Enter blank ${idx + 1}...`}
              className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/30"
            />
          </div>
        ))}
      </div>
    );
  }

  // Cloze Inline Dropdowns
  if (question.type === 'cloze_dropdown') {
    const sets = question.clozeOptions && question.clozeOptions.length > 0
      ? question.clozeOptions
      : [question.acceptedAnswers || ['Option 1']];
    const arr: string[] = Array.isArray(value) ? value : Array(sets.length).fill('');
    return (
      <div className="space-y-3">
        {sets.map((choices, idx) => (
          <div key={idx} className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-500 w-16 shrink-0">Blank #{idx + 1}</span>
            <select
              disabled={disabled}
              value={arr[idx] || ''}
              onChange={(e) => {
                const next = [...arr];
                next[idx] = e.target.value;
                onChange(next);
              }}
              className="flex-1 max-w-sm px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">Choose word...</option>
              {choices.map((c, ci) => (
                <option key={ci} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  }

  // Word Bank Completion
  if (question.type === 'word_bank') {
    const slots = Math.max((question.acceptedAnswers || []).length, 1);
    const bank = question.wordBank || question.acceptedAnswers || [];
    const arr: string[] = Array.isArray(value) ? value : Array(slots).fill('');
    const assignWord = (word: string) => {
      if (disabled) return;
      const next = [...arr];
      const emptyIdx = next.findIndex((s) => !s);
      if (emptyIdx >= 0) {
        next[emptyIdx] = word;
        onChange(next);
      }
    };
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {bank.map((w, i) => (
            <button
              key={i}
              type="button"
              disabled={disabled}
              onClick={() => assignWord(w)}
              className="px-3 py-1.5 text-sm font-medium bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
            >
              {w}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {Array.from({ length: slots }, (_, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500 w-16">Slot #{idx + 1}</span>
              <input
                type="text"
                disabled={disabled}
                value={arr[idx] || ''}
                onChange={(e) => {
                  const next = [...arr];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
                placeholder="Click a word above or type..."
                className="flex-1 max-w-sm px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              {arr[idx] && !disabled && (
                <button
                  type="button"
                  onClick={() => {
                    const next = [...arr];
                    next[idx] = '';
                    onChange(next);
                  }}
                  className="text-xs text-slate-500 hover:text-red-600 px-2 py-1"
                >
                  Clear
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Pair Matching
  if (question.type === 'matching') {
    const targets = Array.from(new Set(options.map((o) => o.matchTarget || '').filter(Boolean)));
    const mapping: Record<string, string> = typeof value === 'object' && value ? value : {};
    return (
      <div className="space-y-3">
        {options.map((opt) => (
          <div
            key={opt.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <div
              className="fq-rich-content text-sm font-medium flex-1"
              dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
            />
            <select
              disabled={disabled}
              value={mapping[opt.id] || ''}
              onChange={(e) => onChange({ ...mapping, [opt.id]: e.target.value })}
              className="w-full sm:w-64 px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">Select match...</option>
              {targets.map((t, i) => (
                <option key={i} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  }

  // Ordering / Priority Ranking / Timeline Placement
  if (
    question.type === 'ordering' ||
    question.type === 'ranking_priority' ||
    question.type === 'timeline_placement'
  ) {
    const currentOrder: string[] =
      Array.isArray(value) && value.length === options.length
        ? value
        : options.map((o) => o.id);
    const optMap = new Map(options.map((o) => [o.id, o]));

    const move = (idx: number, dir: -1 | 1) => {
      if (disabled) return;
      const target = idx + dir;
      if (target < 0 || target >= currentOrder.length) return;
      const next = [...currentOrder];
      [next[idx], next[target]] = [next[target], next[idx]];
      onChange(next);
    };

    return (
      <div className="space-y-2">
        {currentOrder.map((id, idx) => {
          const opt = optMap.get(id);
          if (!opt) return null;
          return (
            <div
              key={id}
              className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <span className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <div
                className="fq-rich-content text-sm flex-1"
                dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
              />
              {!disabled && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => move(idx, -1)}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors"
                    title="Move up"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === currentOrder.length - 1}
                    onClick={() => move(idx, 1)}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors"
                    title="Move down"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Bucket Categorization
  if (question.type === 'categorization') {
    const buckets = question.buckets && question.buckets.length > 0 ? question.buckets : ['Category A', 'Category B'];
    const assignments: Record<string, string> = typeof value === 'object' && value ? value : {};
    return (
      <div className="space-y-2.5">
        {options.map((opt) => (
          <div
            key={opt.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <div
              className="fq-rich-content text-sm font-medium"
              dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(opt.html) }}
            />
            <select
              disabled={disabled}
              value={assignments[opt.id] || ''}
              onChange={(e) => onChange({ ...assignments, [opt.id]: e.target.value })}
              className="px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg sm:w-56"
            >
              <option value="">Assign category...</option>
              {buckets.map((b, bi) => (
                <option key={bi} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  }

  // Matrix Grid (Single or Multi)
  if (question.type === 'matrix_single' || question.type === 'matrix_multi') {
    const rows = question.matrixRows || ['Row 1', 'Row 2'];
    const cols = question.matrixCols || ['Col A', 'Col B'];
    const matrixVal: Record<string, string[]> = typeof value === 'object' && value ? value : {};
    const isMulti = question.type === 'matrix_multi';

    const toggleCell = (row: string, col: string) => {
      if (disabled) return;
      const cur = matrixVal[row] || [];
      if (isMulti) {
        const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col];
        onChange({ ...matrixVal, [row]: next });
      } else {
        onChange({ ...matrixVal, [row]: [col] });
      }
    };

    return (
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700" style={choiceStyleVars}>
        <table className="w-full min-w-[420px] text-sm border-collapse">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/70">
              <th className="p-3 text-left font-medium border-b border-slate-200 dark:border-slate-700">
                Statement
              </th>
              {cols.map((col, ci) => (
                <th
                  key={ci}
                  className="p-3 text-center font-medium border-b border-slate-200 dark:border-slate-700"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri} className="border-b border-slate-200 dark:border-slate-800">
                <td className="p-3 font-medium">{row}</td>
                {cols.map((col, ci) => {
                  const checked = (matrixVal[row] || []).includes(col);
                  return (
                    <td key={ci} className="p-3 text-center">
                      <input
                        type={isMulti ? 'checkbox' : 'radio'}
                        name={`matrix-${question.id}-${ri}`}
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleCell(row, col)}
                        className={isMulti ? 'fq-checkbox' : 'fq-radio'}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // Numeric Input
  if (question.type === 'numeric_input') {
    return (
      <input
        type="number"
        step="any"
        disabled={disabled}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Enter numeric value..."
        className={`w-full max-w-xs px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600/30 ${
          isCentered ? 'mx-auto text-center' : ''
        }`}
      />
    );
  }

  // Range Slider
  if (question.type === 'slider_value') {
    const min = question.sliderMin ?? 0;
    const max = question.sliderMax ?? 100;
    const step = question.sliderStep ?? 1;
    const current = value !== undefined && value !== '' ? Number(value) : Math.round((min + max) / 2);
    return (
      <div className={`space-y-3 w-full max-w-lg ${isCentered ? 'mx-auto' : ''}`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono text-slate-500">{min}</span>
          <span className="text-lg font-mono font-semibold tabular-nums" style={{ color: choiceColor }}>
            {current}
          </span>
          <span className="text-xs font-mono text-slate-500">{max}</span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={current}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ accentColor: choiceColor }}
          className="w-full cursor-pointer"
        />
      </div>
    );
  }

  // Math Equation / Chemical Formula with Symbol Pad
  if (question.type === 'math_equation' || question.type === 'chemical_formula') {
    const symbols = question.type === 'math_equation' ? MATH_SYMBOLS : CHEM_SYMBOLS;
    const strVal = String(value || '');
    return (
      <div className="space-y-2.5">
        <input
          type="text"
          disabled={disabled}
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            question.type === 'math_equation'
              ? 'e.g. x² + 2x - 3 = 0'
              : 'e.g. 2H₂ + O₂ → 2H₂O'
          }
          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600/30"
        />
        {!disabled && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {symbols.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => onChange(strVal + sym)}
                className="min-h-[44px] min-w-[42px] px-2.5 py-1.5 text-sm font-mono flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 rounded-lg border border-slate-200/80 dark:border-slate-700 transition-all"
              >
                {sym}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Unit Conversion
  if (question.type === 'unit_conversion') {
    const obj = typeof value === 'object' && value ? value : { value: '', unit: '' };
    const units = question.unitOptions && question.unitOptions.length > 0 ? question.unitOptions : ['mm', 'cm', 'm', 'km', 'g', 'kg', 's', 'min'];
    return (
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="number"
          step="any"
          disabled={disabled}
          value={obj.value ?? ''}
          onChange={(e) => onChange({ ...obj, value: e.target.value })}
          placeholder="Value"
          className="w-40 px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        />
        <select
          disabled={disabled}
          value={obj.unit || ''}
          onChange={(e) => onChange({ ...obj, unit: e.target.value })}
          className="w-36 px-3 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        >
          <option value="">Select unit...</option>
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
    );
  }

  // Fraction / Ratio Input
  if (question.type === 'fraction_ratio') {
    const obj = typeof value === 'object' && value ? value : { numerator: '', denominator: '' };
    return (
      <div className="inline-flex flex-col items-center gap-1.5 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
        <input
          type="number"
          disabled={disabled}
          value={obj.numerator ?? ''}
          onChange={(e) => onChange({ ...obj, numerator: e.target.value })}
          placeholder="Numerator"
          className="w-28 px-2.5 py-1.5 text-center text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
        />
        <div className="w-32 h-0.5 bg-slate-700 dark:bg-slate-300" />
        <input
          type="number"
          disabled={disabled}
          value={obj.denominator ?? ''}
          onChange={(e) => onChange({ ...obj, denominator: e.target.value })}
          placeholder="Denominator"
          className="w-28 px-2.5 py-1.5 text-center text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
        />
      </div>
    );
  }

  // Date / Time
  if (question.type === 'date_time') {
    return (
      <input
        type="date"
        disabled={disabled}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className="px-3.5 py-2.5 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
      />
    );
  }

  // Image Hotspot
  if (question.type === 'hotspot_image') {
    const pt = value as { x: number; y: number } | undefined;
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-500">Click directly on the target location on the image below.</p>
        <div
          className="relative inline-block max-w-xl w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 cursor-crosshair select-none"
          onClick={(e) => {
            if (disabled) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
            const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
            onChange({ x, y });
          }}
        >
          <img
            src={question.mediaImageUrl || '/src/assets/images/quiz_cover_minimal_1796893547466.jpg'}
            alt="Interactive hotspot diagram"
            referrerPolicy="no-referrer"
            className="w-full h-64 object-cover block"
          />
          {pt && (
            <div
              style={{ left: `${pt.x}%`, top: `${pt.y}%`, backgroundColor: choiceColor }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white"
            >
              <MapPin className="w-3.5 h-3.5" />
            </div>
          )}
        </div>
        {pt && (
          <div className="text-xs font-mono text-slate-500">
            Selected coordinates: ({pt.x}%, {pt.y}%)
          </div>
        )}
      </div>
    );
  }

  // Image Pin Labeling
  if (question.type === 'image_labeling') {
    const pins = question.hotspots || [];
    const answersMap: Record<string, string> = typeof value === 'object' && value ? value : {};
    return (
      <div className="space-y-4">
        <div className="relative max-w-xl w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
          <img
            src={question.mediaImageUrl || '/src/assets/images/quiz_cover_minimal_1796893547466.jpg'}
            alt="Labeled diagram"
            referrerPolicy="no-referrer"
            className="w-full h-64 object-cover block"
          />
          {pins.map((pin, idx) => (
            <div
              key={pin.id}
              style={{ left: `${pin.x}%`, top: `${pin.y}%`, backgroundColor: choiceColor }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white text-white text-xs font-mono font-semibold flex items-center justify-center shadow"
            >
              {idx + 1}
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2.5 max-w-xl">
          {pins.map((pin, idx) => (
            <div key={pin.id} className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-800 text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                {idx + 1}
              </span>
              <input
                type="text"
                disabled={disabled}
                value={answersMap[pin.id] || ''}
                onChange={(e) => onChange({ ...answersMap, [pin.id]: e.target.value })}
                placeholder={`Label for pin #${idx + 1}`}
                className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Drawing Canvas
  if (question.type === 'drawing_canvas') {
    const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
        y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
      };
    };
    const clearCanvas = () => {
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext('2d');
      ctx?.clearRect(0, 0, c.width, c.height);
      onChange('');
    };
    return (
      <div className="space-y-2 max-w-xl">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Draw or sketch your answer below</span>
          {!disabled && (
            <button
              type="button"
              onClick={clearCanvas}
              className="inline-flex items-center gap-1 text-red-600 hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Canvas
            </button>
          )}
        </div>
        <canvas
          ref={canvasRef}
          width={560}
          height={240}
          onPointerDown={(e) => {
            if (disabled) return;
            drawingRef.current = true;
            const ctx = canvasRef.current?.getContext('2d');
            if (!ctx) return;
            const pos = getPos(e);
            ctx.strokeStyle = choiceColor;
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(pos.x, pos.y);
          }}
          onPointerMove={(e) => {
            if (!drawingRef.current || disabled) return;
            const ctx = canvasRef.current?.getContext('2d');
            if (!ctx) return;
            const pos = getPos(e);
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
          }}
          onPointerUp={() => {
            if (!drawingRef.current) return;
            drawingRef.current = false;
            if (canvasRef.current) {
              onChange(canvasRef.current.toDataURL('image/png'));
            }
          }}
          className="w-full h-60 bg-white border border-slate-300 dark:border-slate-700 rounded-lg touch-none cursor-crosshair"
        />
      </div>
    );
  }

  // Color Picker
  if (question.type === 'color_picker') {
    const swatches = ['#0284c7', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0f172a', '#ffffff'];
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="color"
            disabled={disabled}
            value={value || '#0284c7'}
            onChange={(e) => onChange(e.target.value)}
            className="w-12 h-10 p-1 bg-white border border-slate-300 rounded-lg cursor-pointer"
          />
          <input
            type="text"
            disabled={disabled}
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="#0284c7"
            className="w-36 px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-2">
          {swatches.map((sw) => (
            <button
              key={sw}
              type="button"
              disabled={disabled}
              onClick={() => onChange(sw)}
              style={{ backgroundColor: sw }}
              className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-600 flex items-center justify-center"
              title={sw}
            >
              {value === sw && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Star Rating
  if (question.type === 'star_rating') {
    const maxStars = question.maxStars ?? 5;
    const current = Number(value || 0);
    return (
      <div className={`flex items-center gap-1.5 ${isCentered ? 'justify-center' : ''}`}>
        {Array.from({ length: maxStars }, (_, i) => {
          const n = i + 1;
          const active = n <= current;
          return (
            <button
              key={n}
              type="button"
              disabled={disabled}
              onClick={() => onChange(n)}
              className="p-1 transition-transform hover:scale-110"
            >
              <Star
                className={`w-7 h-7 ${active ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
              />
            </button>
          );
        })}
        <span className="ml-2 text-sm font-mono tabular-nums text-slate-500">
          {current} / {maxStars}
        </span>
      </div>
    );
  }

  // Code Editor & SQL Query
  if (question.type === 'code_editor' || question.type === 'sql_query') {
    return (
      <div className="space-y-1.5">
        <div className="text-xs font-mono text-slate-500">
          Language: {question.codeLanguage || (question.type === 'sql_query' ? 'sql' : 'javascript')}
        </div>
        <textarea
          rows={7}
          disabled={disabled}
          value={value ?? question.starterCode ?? ''}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          className="w-full px-4 py-3 text-sm font-mono bg-slate-950 text-sky-100 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/40"
        />
      </div>
    );
  }

  // File / Image Upload
  if (question.type === 'file_upload') {
    return (
      <div className="space-y-3">
        <label className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
          <Upload className="w-4 h-4" />
          <span>Upload Image or File</span>
          <input
            type="file"
            accept="image/*,.pdf,.txt,.doc,.docx"
            disabled={disabled}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setMediaError(null);
              try {
                if (file.type.startsWith('image/')) {
                  const compressed = await compressImageFile(file, 720, 0.75);
                  onChange({ name: file.name, dataUrl: compressed, type: file.type });
                } else {
                  onChange({ name: file.name, size: file.size, type: file.type });
                }
              } catch {
                setMediaError('Could not process that image file. Please choose another image.');
              }
            }}
          />
        </label>
        {mediaError && <p className="text-xs text-red-600">{mediaError}</p>}
        {value?.name && (
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2 max-w-md">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Attached: {value.name}
            </div>
            {value.dataUrl && (
              <img
                src={value.dataUrl}
                alt={value.name}
                referrerPolicy="no-referrer"
                className="max-h-44 rounded object-contain"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  // Spoken Audio Response
  if (question.type === 'audio_response') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={toggleAudioRecording}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              recording
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-sky-600 text-white hover:bg-sky-700'
            }`}
          >
            {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{recording ? 'Stop Recording' : 'Record Spoken Answer'}</span>
          </button>
          {recording && <span className="text-xs text-red-600 font-medium">Listening...</span>}
        </div>
        {mediaError && <p className="text-xs text-red-600">{mediaError}</p>}
        <textarea
          rows={3}
          disabled={disabled}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Spoken audio transcript appears here (or type notes)..."
          className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        />
      </div>
    );
  }

  // Case Study Multi-Part
  if (question.type === 'case_study_multi') {
    const subs = question.subQuestions || [];
    const answersMap: Record<string, string> = typeof value === 'object' && value ? value : {};
    return (
      <div className="space-y-4">
        {subs.map((sub, idx) => (
          <div key={sub.id} className="space-y-1.5">
            <div className="flex items-center justify-between text-sm font-medium">
              <span>
                {idx + 1}. {sub.prompt}
              </span>
              <span className="text-xs font-mono text-slate-500">{sub.points} pts</span>
            </div>
            <input
              type="text"
              disabled={disabled}
              value={answersMap[sub.id] || ''}
              onChange={(e) => onChange({ ...answersMap, [sub.id]: e.target.value })}
              placeholder="Enter response..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        ))}
      </div>
    );
  }

  return null;
};
