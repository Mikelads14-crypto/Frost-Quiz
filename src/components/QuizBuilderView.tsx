import React, { useEffect, useMemo, useState } from 'react';
import {
  QuestionCategory,
  QuestionTypeId,
  QuizDocument,
  QuizQuestion,
} from '../types';
import {
  QUESTION_CATEGORIES,
  QUESTION_TYPES,
  QUESTION_TYPE_MAP,
  createDefaultQuestion,
} from '../data/questionTypes';
import { TOTAL_CONFIG_COUNT } from '../data/quizConfigs';
import { RichTextEditor } from './RichTextEditor';
import { QuizConfigPanel } from './QuizConfigPanel';
import { compressImageFile, generateSafeId, slugifyTitle, stripHtmlToText } from '../utils/sanitize';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  Plus,
  Save,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  Sliders,
  ListChecks,
  Link2,
  Sparkles,
  Search,
  ChevronUp,
  ChevronDown,
  Upload,
  X,
  WifiOff,
  AlertTriangle,
} from 'lucide-react';

interface QuizBuilderViewProps {
  quiz: QuizDocument;
  onChange: (next: QuizDocument) => void;
  onSave: (quizToSave: QuizDocument) => Promise<void>;
  onOpenExamPreview: (quiz: QuizDocument) => Promise<void> | void;
  onJumpToFrostAI: () => void;
  saving: boolean;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'offline' | 'error';
  saveError?: string | null;
}

export const QuizBuilderView: React.FC<QuizBuilderViewProps> = ({
  quiz,
  onChange,
  onSave,
  onOpenExamPreview,
  onJumpToFrostAI,
  saving,
  saveStatus = 'idle',
  saveError = null,
}) => {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<'questions' | 'configs' | 'share'>('questions');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(quiz.questions[0]?.id || '');
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [typeCategoryFilter, setTypeCategoryFilter] = useState<QuestionCategory | 'all'>('all');
  const [typeSearch, setTypeSearch] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'editor' | 'bank'>('editor');

  useEffect(() => {
    if (quiz.questions.length === 0) {
      if (selectedQuestionId) setSelectedQuestionId('');
      return;
    }
    if (!quiz.questions.some((q) => q.id === selectedQuestionId)) {
      setSelectedQuestionId(quiz.questions[0].id);
    }
  }, [quiz.id, quiz.questions, selectedQuestionId]);

  const selectedQuestion = useMemo(
    () => quiz.questions.find((q) => q.id === selectedQuestionId) || quiz.questions[0] || null,
    [quiz.questions, selectedQuestionId]
  );

  const updateQuizField = <K extends keyof QuizDocument>(key: K, val: QuizDocument[K]) => {
    const next: QuizDocument = { ...quiz, [key]: val };
    if (key === 'title' && !quiz.config.customLinkSlug) {
      next.longSlug = `${slugifyTitle(String(val))}-${quiz.shortCode}`;
    }
    onChange(next);
  };

  const updateQuestion = (updated: QuizQuestion) => {
    const nextQuestions = quiz.questions.map((q) => (q.id === updated.id ? updated : q));
    const totalPoints = Number(
      nextQuestions.reduce((sum, q) => sum + (Number(q.points) || 0), 0).toFixed(2)
    );
    onChange({ ...quiz, questions: nextQuestions, totalPoints });
  };

  const addQuestionOfType = (type: QuestionTypeId) => {
    const q = createDefaultQuestion(type, quiz.config.defaultPointsPerQuestion || 2);
    const nextQuestions = [...quiz.questions, q];
    const totalPoints = Number(
      nextQuestions.reduce((sum, item) => sum + (Number(item.points) || 0), 0).toFixed(2)
    );
    onChange({ ...quiz, questions: nextQuestions, totalPoints });
    setSelectedQuestionId(q.id);
    setShowTypePicker(false);
    setActiveTab('questions');
    setMobilePanel('editor');
  };

  const duplicateQuestion = (q: QuizQuestion) => {
    const copy: QuizQuestion = {
      ...JSON.parse(JSON.stringify(q)),
      id: generateSafeId('q'),
    };
    const nextQuestions = [...quiz.questions, copy];
    const totalPoints = Number(
      nextQuestions.reduce((sum, item) => sum + (Number(item.points) || 0), 0).toFixed(2)
    );
    onChange({ ...quiz, questions: nextQuestions, totalPoints });
    setSelectedQuestionId(copy.id);
  };

  const removeQuestion = (id: string) => {
    const nextQuestions = quiz.questions.filter((q) => q.id !== id);
    const totalPoints = Number(
      nextQuestions.reduce((sum, item) => sum + (Number(item.points) || 0), 0).toFixed(2)
    );
    onChange({ ...quiz, questions: nextQuestions, totalPoints });
    if (selectedQuestionId === id) {
      setSelectedQuestionId(nextQuestions[0]?.id || '');
    }
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= quiz.questions.length) return;
    const next = [...quiz.questions];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange({ ...quiz, questions: next });
  };

  const buildShareLink = (mode: 'short' | 'standard' | 'long_descriptive') => {
    const origin = window.location.origin;
    const customSlug = quiz.config.customLinkSlug
      ? slugifyTitle(quiz.config.customLinkSlug)
      : quiz.longSlug || `${slugifyTitle(quiz.title)}-${quiz.shortCode}`;
    if (mode === 'short') {
      return `${origin}/?q=${encodeURIComponent(quiz.shortCode)}`;
    }
    if (mode === 'long_descriptive') {
      return `${origin}/?take=${encodeURIComponent(customSlug)}&assessment=${encodeURIComponent(quiz.id)}&mode=proctored-exam`;
    }
    return `${origin}/?take=${encodeURIComponent(quiz.id)}`;
  };

  const currentShareLink = buildShareLink(quiz.config.linkFormatMode);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentShareLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback
    }
  };

  const filteredTypes = useMemo(() => {
    const q = typeSearch.trim().toLowerCase();
    return QUESTION_TYPES.filter((t) => {
      if (typeCategoryFilter !== 'all' && t.category !== typeCategoryFilter) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [typeCategoryFilter, typeSearch]);

  const choiceColor = quiz.config.radioCheckboxColor || '#0284c7';

  return (
    <div className="space-y-6">
      {/* Top Quiz Header & Mode Switcher */}
      <div className="fq-frost rounded-2xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-1.5">
            <input
              type="text"
              value={quiz.title}
              onChange={(e) => updateQuizField('title', e.target.value)}
              placeholder="Untitled Assessment"
              className="w-full text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white bg-transparent border-b border-transparent hover:border-slate-300/70 dark:hover:border-slate-700 focus:border-sky-500 focus:outline-none pb-1"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{quiz.questions.length} questions</span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums">{quiz.totalPoints} total points</span>
              <span aria-hidden="true">&middot;</span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...quiz,
                    config: {
                      ...quiz.config,
                      proctoringEnabled: !quiz.config.proctoringEnabled,
                    },
                  })
                }
                className={`inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline ${
                  quiz.config.proctoringEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                title="Click to toggle Live Proctoring for this quiz"
              >
                {quiz.config.proctoringEnabled ? 'Live Proctoring On' : 'Proctoring Off (Click to Enable)'}
              </button>
              <span aria-hidden="true">&middot;</span>
              <span>Status: {quiz.status === 'published' ? 'Published' : quiz.status === 'archived' ? 'Archived' : 'Draft'}</span>
              {!isOnline ? (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                    <WifiOff className="w-3 h-3" />
                    Offline · Saved Locally
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span
                    className={`font-medium ${
                      saveStatus === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : saveStatus === 'saved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {saving || saveStatus === 'saving'
                      ? 'Saving to cloud...'
                      : saveStatus === 'saved'
                      ? 'Saved to cloud'
                      : saveStatus === 'offline'
                      ? 'Saved locally'
                      : saveStatus === 'error'
                      ? 'Cloud save failed (kept locally)'
                      : 'Auto-saving draft...'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Quiz status"
              value={quiz.status}
              onChange={(e) => {
                const st = e.target.value as QuizDocument['status'];
                onChange({
                  ...quiz,
                  status: st,
                  config: { ...quiz.config, isPublished: st === 'published' },
                });
              }}
              className="px-3 py-2 text-xs font-medium bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
            >
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>

            <button
              type="button"
              onClick={onJumpToFrostAI}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/20 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Frost AI Generate
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  await onOpenExamPreview(quiz);
                } catch {
                  // Handled in workspace save handler
                }
              }}
              className="fq-frost-soft inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/70 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Test Quiz Link
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                try {
                  await onSave(quiz);
                } catch {
                  // Error toast and status banner handled by parent
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : isOnline ? 'Save Quiz' : 'Save Offline'}
            </button>
          </div>
        </div>

        {saveError && (
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 bg-red-50/90 dark:bg-red-950/45 border border-red-200/80 dark:border-red-900/70 rounded-xl">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{saveError}</span>
          </div>
        )}

        {/* Sub-Navigation Tabs */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 pt-3 border-t border-slate-200/60 dark:border-slate-800/70">
          <div className="fq-frost-soft flex items-center gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'questions'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              Questions ({quiz.questions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('configs')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'configs'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Configurations ({TOTAL_CONFIG_COUNT})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('share')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTab === 'share'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Share Link (Short / Long)
            </button>
          </div>

          {/* Quick Inline Copy Link Control */}
          <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
            <div className="fq-frost-soft inline-flex items-center rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...quiz,
                    config: { ...quiz.config, linkFormatMode: 'short' },
                  })
                }
                className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  quiz.config.linkFormatMode === 'short'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Shorten
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...quiz,
                    config: { ...quiz.config, linkFormatMode: 'long_descriptive' },
                  })
                }
                className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  quiz.config.linkFormatMode === 'long_descriptive'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Lengthen
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="fq-frost-soft inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 whitespace-nowrap shrink-0 transition-colors"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Copied' : 'Copy Quiz Link'}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: QUESTIONS AUTHORING */}
      {activeTab === 'questions' && (
        <div className="space-y-4">
          {/* Mobile Panel Toggle: Question Bank vs Question Editor */}
          <div className="lg:hidden fq-frost-soft rounded-xl p-1 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setMobilePanel('bank')}
              className={`flex-1 py-2 px-3 min-h-[38px] text-xs font-semibold rounded-lg transition-all ${
                mobilePanel === 'bank'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-slate-800/50'
              }`}
            >
              Question List ({quiz.questions.length})
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('editor')}
              className={`flex-1 py-2 px-3 min-h-[38px] text-xs font-semibold rounded-lg transition-all ${
                mobilePanel === 'editor'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-slate-800/50'
              }`}
            >
              Question Editor {selectedQuestion ? `(Q${quiz.questions.findIndex((q) => q.id === selectedQuestion.id) + 1})` : ''}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Question Outline */}
            <div className={`lg:col-span-4 xl:col-span-3 fq-frost rounded-2xl overflow-hidden ${
              mobilePanel === 'editor' ? 'hidden lg:block' : 'block'
            }`}>
              <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Question Bank
                </span>
                <button
                  type="button"
                  onClick={() => setShowTypePicker(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add (40 Types)
                </button>
              </div>

              <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60 max-h-72 lg:max-h-[680px] overflow-y-auto">
                {quiz.questions.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">No questions added yet.</p>
                    <button
                      type="button"
                      onClick={() => setShowTypePicker(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-sky-600 rounded-xl"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Choose from 40 Question Types
                    </button>
                  </div>
                ) : (
                  quiz.questions.map((q, idx) => {
                    const active = selectedQuestion?.id === q.id;
                    const typeDef = QUESTION_TYPE_MAP[q.type];
                    return (
                      <div
                        key={q.id}
                        onClick={() => {
                          setSelectedQuestionId(q.id);
                          setMobilePanel('editor');
                        }}
                        className={`p-3.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-sky-500/10 dark:bg-sky-500/15'
                            : 'hover:bg-white/60 dark:hover:bg-slate-800/45'
                        }`}
                      >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              Q{idx + 1}
                            </span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="truncate">{typeDef?.label || q.type}</span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                            {stripHtmlToText(q.promptHtml) || 'Untitled question'}
                          </p>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            {q.points} pts &middot; {q.difficulty || 'medium'}
                          </div>
                        </div>
                        <div className="flex flex-col gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveQuestion(idx, -1)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                            title="Move up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === quiz.questions.length - 1}
                            onClick={() => moveQuestion(idx, 1)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-25"
                            title="Move down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Active Question Editor */}
          <div className={`lg:col-span-8 xl:col-span-9 ${mobilePanel === 'bank' ? 'hidden lg:block' : 'block'}`}>
            <button
              type="button"
              onClick={() => setMobilePanel('bank')}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 mb-3 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 dark:bg-sky-400/15 border border-sky-500/25 rounded-lg"
            >
              <span>&larr; Switch to Question Bank ({quiz.questions.length})</span>
            </button>
            {!selectedQuestion ? (
              <div className="fq-frost rounded-2xl p-12 text-center space-y-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Add your first question
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Choose from 40 working question types — from rich multiple choice and matrices to math equations, image hotspots, code editors, and spoken audio responses.
                </p>
                <button
                  type="button"
                  onClick={() => setShowTypePicker(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-sm shadow-sky-600/20"
                >
                  <Plus className="w-4 h-4" />
                  Browse All 40 Question Types
                </button>
              </div>
            ) : (
              <div className="fq-frost rounded-2xl p-4 sm:p-6 space-y-6">
                {/* Question Metadata Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/60 dark:border-slate-800/70">
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Question Type"
                      value={selectedQuestion.type}
                      onChange={(e) => {
                        const fresh = createDefaultQuestion(
                          e.target.value as QuestionTypeId,
                          selectedQuestion.points
                        );
                        updateQuestion({
                          ...fresh,
                          id: selectedQuestion.id,
                          promptHtml: selectedQuestion.promptHtml,
                          correctionHtml: selectedQuestion.correctionHtml,
                          required: selectedQuestion.required,
                          difficulty: selectedQuestion.difficulty,
                          section: selectedQuestion.section,
                        });
                      }}
                      className="w-full sm:w-auto min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                    >
                      {QUESTION_CATEGORIES.map((cat) => (
                        <optgroup key={cat.id} label={cat.label}>
                          {QUESTION_TYPES.filter((t) => t.category === cat.id).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>

                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <span>Points</span>
                      <input
                        type="number"
                        step={quiz.config.allowDecimalPoints ? 0.25 : 1}
                        min={0}
                        value={selectedQuestion.points}
                        onChange={(e) =>
                          updateQuestion({
                            ...selectedQuestion,
                            points: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-lg"
                      />
                    </label>

                    <select
                      aria-label="Difficulty"
                      value={selectedQuestion.difficulty || 'medium'}
                      onChange={(e) =>
                        updateQuestion({
                          ...selectedQuestion,
                          difficulty: e.target.value as 'easy' | 'medium' | 'hard',
                        })
                      }
                      className="px-2.5 py-1 text-xs bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-lg"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>

                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={selectedQuestion.required}
                        onChange={(e) =>
                          updateQuestion({ ...selectedQuestion, required: e.target.checked })
                        }
                        style={{ '--fq-choice-color': choiceColor } as React.CSSProperties}
                        className="fq-checkbox"
                      />
                      <span>Required</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => duplicateQuestion(selectedQuestion)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70 rounded-lg transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => removeQuestion(selectedQuestion.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50/80 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Rich Text Question Prompt */}
                <RichTextEditor
                  label="Question Prompt (supports fonts, colors, superscript, subscript, and inline images)"
                  value={selectedQuestion.promptHtml}
                  onChange={(html) => updateQuestion({ ...selectedQuestion, promptHtml: html })}
                  placeholder="Write your question here..."
                />

                {/* Type-Specific Answer Key Editor */}
                <div className="space-y-4 pt-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Answer Options &amp; Grading Key — {QUESTION_TYPE_MAP[selectedQuestion.type]?.label}
                  </div>

                  {/* Choice-Based Options Editor (Rich Text per Answer!) */}
                  {[
                    'multiple_choice',
                    'multiple_select',
                    'true_false',
                    'yes_no',
                    'dropdown',
                    'image_choice',
                    'likert_scale',
                  ].includes(selectedQuestion.type) && (
                    <div className="space-y-3" style={{ '--fq-choice-color': choiceColor } as React.CSSProperties}>
                      {selectedQuestion.options.map((opt, idx) => {
                        const isMulti = selectedQuestion.type === 'multiple_select';
                        return (
                          <div
                            key={opt.id}
                            className="fq-frost-soft p-3.5 rounded-xl space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                                <input
                                  type={isMulti ? 'checkbox' : 'radio'}
                                  name={`correct-${selectedQuestion.id}`}
                                  checked={opt.isCorrect}
                                  onChange={() => {
                                    const nextOpts = selectedQuestion.options.map((o) =>
                                      isMulti
                                        ? o.id === opt.id
                                          ? { ...o, isCorrect: !o.isCorrect }
                                          : o
                                        : { ...o, isCorrect: o.id === opt.id }
                                    );
                                    updateQuestion({ ...selectedQuestion, options: nextOpts });
                                  }}
                                  className={isMulti ? 'fq-checkbox' : 'fq-radio'}
                                />
                                <span>Option {idx + 1} — {opt.isCorrect ? 'Correct Answer' : 'Mark as Correct'}</span>
                              </label>

                              <div className="flex items-center gap-2">
                                {isMulti && (
                                  <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                                    <span>Per-Option Pts</span>
                                    <input
                                      type="number"
                                      step="0.25"
                                      value={opt.points ?? 0}
                                      onChange={(e) => {
                                        const val = parseFloat(e.target.value) || 0;
                                        updateQuestion({
                                          ...selectedQuestion,
                                          options: selectedQuestion.options.map((o) =>
                                            o.id === opt.id ? { ...o, points: val } : o
                                          ),
                                        });
                                      }}
                                      className="w-16 px-2 py-1 text-xs font-mono bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/70 rounded-lg"
                                    />
                                  </label>
                                )}
                                {selectedQuestion.type === 'image_choice' && (
                                  <label className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    <span>Upload Image</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (!f) return;
                                        const url = await compressImageFile(f, 520, 0.75);
                                        updateQuestion({
                                          ...selectedQuestion,
                                          options: selectedQuestion.options.map((o) =>
                                            o.id === opt.id ? { ...o, imageUrl: url } : o
                                          ),
                                        });
                                      }}
                                    />
                                  </label>
                                )}
                                {selectedQuestion.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuestion({
                                        ...selectedQuestion,
                                        options: selectedQuestion.options.filter((o) => o.id !== opt.id),
                                      })
                                    }
                                    className="p-1 text-slate-400 hover:text-red-600"
                                    title="Remove option"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {opt.imageUrl && (
                              <img
                                src={opt.imageUrl}
                                alt="Option"
                                referrerPolicy="no-referrer"
                                className="h-24 rounded-lg object-cover border border-slate-200/70 dark:border-slate-700/70"
                              />
                            )}

                            <RichTextEditor
                              compact
                              value={opt.html}
                              onChange={(html) =>
                                updateQuestion({
                                  ...selectedQuestion,
                                  options: selectedQuestion.options.map((o) =>
                                    o.id === opt.id ? { ...o, html } : o
                                  ),
                                })
                              }
                              placeholder={`Answer option ${idx + 1}...`}
                            />
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion({
                            ...selectedQuestion,
                            options: [
                              ...selectedQuestion.options,
                              {
                                id: generateSafeId('opt'),
                                html: `Option ${selectedQuestion.options.length + 1}`,
                                isCorrect: false,
                                points: 0,
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 border border-sky-500/25 bg-sky-500/10 rounded-xl hover:bg-sky-500/15 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Option
                      </button>
                    </div>
                  )}

                  {/* Accepted Answers Editor */}
                  {[
                    'short_answer',
                    'fill_blank',
                    'sentence_correction',
                    'acronym_expansion',
                    'translation',
                    'math_equation',
                    'chemical_formula',
                    'word_bank',
                    'cloze_dropdown',
                  ].includes(selectedQuestion.type) && (
                    <div className="fq-frost-soft space-y-3 p-4 rounded-xl">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          {selectedQuestion.type === 'fill_blank' || selectedQuestion.type === 'word_bank' || selectedQuestion.type === 'cloze_dropdown'
                            ? 'Expected Answers (one per blank, in order, separated by commas)'
                            : 'Accepted Correct Answers (comma-separated variations)'}
                        </label>
                        <input
                          type="text"
                          value={(selectedQuestion.acceptedAnswers || []).join(', ')}
                          onChange={(e) =>
                            updateQuestion({
                              ...selectedQuestion,
                              acceptedAnswers: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full px-3 py-2 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                        />
                      </div>

                      {selectedQuestion.type === 'word_bank' && (
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Word Bank Choices (comma-separated, include distractors)
                          </label>
                          <input
                            type="text"
                            value={(selectedQuestion.wordBank || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                wordBank: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                          />
                        </div>
                      )}

                      {selectedQuestion.type === 'cloze_dropdown' && (
                        <div className="space-y-2">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Dropdown Choices per Blank (one line per blank, comma-separated)
                          </label>
                          <textarea
                            rows={3}
                            value={(selectedQuestion.clozeOptions || []).map((arr) => arr.join(', ')).join('\n')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                clozeOptions: e.target.value
                                  .split('\n')
                                  .filter(Boolean)
                                  .map((line) => line.split(',').map((s) => s.trim()).filter(Boolean)),
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl font-mono"
                          />
                        </div>
                      )}

                      <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedQuestion.caseSensitive)}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, caseSensitive: e.target.checked })
                          }
                          style={{ '--fq-choice-color': choiceColor } as React.CSSProperties}
                          className="fq-checkbox"
                        />
                        <span>Case-sensitive matching</span>
                      </label>
                    </div>
                  )}

                  {/* Pair Matching / Ordering / Categorization */}
                  {['matching', 'ordering', 'ranking_priority', 'timeline_placement', 'categorization'].includes(
                    selectedQuestion.type
                  ) && (
                    <div className="space-y-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      {selectedQuestion.type === 'categorization' && (
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Category Buckets (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={(selectedQuestion.buckets || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                buckets: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      )}

                      {selectedQuestion.options.map((opt, idx) => (
                        <div key={opt.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <span className="sm:col-span-1 text-xs font-mono text-slate-400">#{idx + 1}</span>
                          <input
                            type="text"
                            value={stripHtmlToText(opt.html)}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                options: selectedQuestion.options.map((o) =>
                                  o.id === opt.id ? { ...o, html: e.target.value } : o
                                ),
                              })
                            }
                            placeholder="Item label..."
                            className="sm:col-span-5 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          {selectedQuestion.type === 'matching' && (
                            <input
                              type="text"
                              value={opt.matchTarget || ''}
                              onChange={(e) =>
                                updateQuestion({
                                  ...selectedQuestion,
                                  options: selectedQuestion.options.map((o) =>
                                    o.id === opt.id ? { ...o, matchTarget: e.target.value } : o
                                  ),
                                })
                              }
                              placeholder="Correct match target..."
                              className="sm:col-span-5 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          )}
                          {selectedQuestion.type === 'categorization' && (
                            <select
                              value={opt.categoryBucket || ''}
                              onChange={(e) =>
                                updateQuestion({
                                  ...selectedQuestion,
                                  options: selectedQuestion.options.map((o) =>
                                    o.id === opt.id ? { ...o, categoryBucket: e.target.value } : o
                                  ),
                                })
                              }
                              className="sm:col-span-5 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            >
                              <option value="">Correct bucket...</option>
                              {(selectedQuestion.buckets || []).map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion({
                                ...selectedQuestion,
                                options: selectedQuestion.options.filter((o) => o.id !== opt.id),
                              })
                            }
                            className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 justify-self-end"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion({
                            ...selectedQuestion,
                            options: [
                              ...selectedQuestion.options,
                              {
                                id: generateSafeId('opt'),
                                html: `Item ${selectedQuestion.options.length + 1}`,
                                isCorrect: true,
                                matchTarget: 'Match Target',
                                categoryBucket: (selectedQuestion.buckets || [])[0] || '',
                                orderIndex: selectedQuestion.options.length,
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Item
                      </button>
                    </div>
                  )}

                  {/* Matrix Grid Editor */}
                  {(selectedQuestion.type === 'matrix_single' || selectedQuestion.type === 'matrix_multi') && (
                    <div className="space-y-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Rows (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={(selectedQuestion.matrixRows || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                matrixRows: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Columns (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={(selectedQuestion.matrixCols || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                matrixCols: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                              })
                            }
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="text-xs text-slate-500">Select correct column(s) per row:</div>
                      {(selectedQuestion.matrixRows || []).map((row) => (
                        <div key={row} className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="font-medium w-36 truncate">{row}:</span>
                          {(selectedQuestion.matrixCols || []).map((col) => {
                            const cur = selectedQuestion.matrixCorrect?.[row] || [];
                            const checked = cur.includes(col);
                            return (
                              <label key={col} className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const nextRow =
                                      selectedQuestion.type === 'matrix_multi'
                                        ? checked
                                          ? cur.filter((c) => c !== col)
                                          : [...cur, col]
                                        : [col];
                                    updateQuestion({
                                      ...selectedQuestion,
                                      matrixCorrect: {
                                        ...(selectedQuestion.matrixCorrect || {}),
                                        [row]: nextRow,
                                      },
                                    });
                                  }}
                                />
                                <span>{col}</span>
                              </label>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Numeric / Slider / NPS / Unit Conversion / Fraction / Date */}
                  {['numeric_input', 'slider_value', 'nps_scale', 'unit_conversion'].includes(
                    selectedQuestion.type
                  ) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          Expected Numeric Answer
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={selectedQuestion.numericAnswer ?? 0}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, numericAnswer: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          Tolerance (± Margin)
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={selectedQuestion.numericTolerance ?? 0.01}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, numericTolerance: parseFloat(e.target.value) || 0 })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      {selectedQuestion.type === 'unit_conversion' && (
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Expected Unit
                          </label>
                          <input
                            type="text"
                            value={selectedQuestion.unitExpected || ''}
                            onChange={(e) =>
                              updateQuestion({ ...selectedQuestion, unitExpected: e.target.value })
                            }
                            placeholder="e.g. m, kg, m/s"
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      )}
                      {selectedQuestion.type === 'slider_value' && (
                        <>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Min</label>
                            <input
                              type="number"
                              value={selectedQuestion.sliderMin ?? 0}
                              onChange={(e) =>
                                updateQuestion({ ...selectedQuestion, sliderMin: Number(e.target.value) })
                              }
                              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Max</label>
                            <input
                              type="number"
                              value={selectedQuestion.sliderMax ?? 100}
                              onChange={(e) =>
                                updateQuestion({ ...selectedQuestion, sliderMax: Number(e.target.value) })
                              }
                              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {selectedQuestion.type === 'fraction_ratio' && (
                    <div className="grid grid-cols-2 gap-3 max-w-sm p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Numerator</label>
                        <input
                          type="number"
                          value={selectedQuestion.fractionNumerator ?? 3}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, fractionNumerator: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Denominator</label>
                        <input
                          type="number"
                          value={selectedQuestion.fractionDenominator ?? 4}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, fractionDenominator: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {selectedQuestion.type === 'date_time' && (
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 max-w-xs space-y-1">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        Expected Target Date
                      </label>
                      <input
                        type="date"
                        value={selectedQuestion.expectedDate || ''}
                        onChange={(e) => updateQuestion({ ...selectedQuestion, expectedDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  )}

                  {/* Image Hotspot & Image Labeling */}
                  {(selectedQuestion.type === 'hotspot_image' || selectedQuestion.type === 'image_labeling') && (
                    <div className="space-y-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">
                          Click on the image to add target regions / pins.
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 rounded-lg cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          Upload Diagram
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              const url = await compressImageFile(f, 800, 0.78);
                              updateQuestion({ ...selectedQuestion, mediaImageUrl: url });
                            }}
                          />
                        </label>
                      </div>

                      <div
                        className="relative max-w-lg rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 cursor-crosshair"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                          const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                          const nextHs = [
                            ...(selectedQuestion.hotspots || []),
                            {
                              id: generateSafeId('hs'),
                              label: `Pin ${(selectedQuestion.hotspots || []).length + 1}`,
                              x,
                              y,
                              radius: 12,
                            },
                          ];
                          updateQuestion({ ...selectedQuestion, hotspots: nextHs });
                        }}
                      >
                        <img
                          src={
                            selectedQuestion.mediaImageUrl ||
                            '/src/assets/images/quiz_cover_minimal_1796893547466.jpg'
                          }
                          alt="Hotspot target"
                          referrerPolicy="no-referrer"
                          className="w-full h-52 object-cover block"
                        />
                        {(selectedQuestion.hotspots || []).map((hs, i) => (
                          <div
                            key={hs.id}
                            style={{ left: `${hs.x}%`, top: `${hs.y}%` }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-sky-600 text-white text-xs font-mono font-semibold flex items-center justify-center border-2 border-white"
                          >
                            {i + 1}
                          </div>
                        ))}
                      </div>

                      <div className="space-y-2">
                        {(selectedQuestion.hotspots || []).map((hs, i) => (
                          <div key={hs.id} className="flex items-center gap-2">
                            <span className="text-xs font-mono w-10">#{i + 1}</span>
                            <input
                              type="text"
                              value={hs.label}
                              onChange={(e) =>
                                updateQuestion({
                                  ...selectedQuestion,
                                  hotspots: (selectedQuestion.hotspots || []).map((item) =>
                                    item.id === hs.id ? { ...item, label: e.target.value } : item
                                  ),
                                })
                              }
                              className="flex-1 max-w-xs px-2.5 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                            />
                            <span className="text-xs font-mono text-slate-400">
                              ({hs.x}%, {hs.y}%)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion({
                                  ...selectedQuestion,
                                  hotspots: (selectedQuestion.hotspots || []).filter((item) => item.id !== hs.id),
                                })
                              }
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Color Picker / Star Rating */}
                  {selectedQuestion.type === 'color_picker' && (
                    <div className="flex items-center gap-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800 max-w-xs">
                      <input
                        type="color"
                        value={selectedQuestion.targetColorHex || '#0284c7'}
                        onChange={(e) =>
                          updateQuestion({ ...selectedQuestion, targetColorHex: e.target.value })
                        }
                        className="w-10 h-9 rounded border border-slate-200 cursor-pointer"
                      />
                      <span className="text-xs font-mono">{selectedQuestion.targetColorHex}</span>
                    </div>
                  )}

                  {selectedQuestion.type === 'star_rating' && (
                    <div className="grid grid-cols-2 gap-3 max-w-xs p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Max Stars</label>
                        <input
                          type="number"
                          min={3}
                          max={10}
                          value={selectedQuestion.maxStars ?? 5}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, maxStars: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Expected Stars</label>
                        <input
                          type="number"
                          min={1}
                          max={selectedQuestion.maxStars ?? 5}
                          value={selectedQuestion.expectedStars ?? 5}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, expectedStars: Number(e.target.value) })
                          }
                          className="w-full px-3 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                        />
                      </div>
                    </div>
                  )}

                  {/* Code Editor / SQL Query */}
                  {(selectedQuestion.type === 'code_editor' || selectedQuestion.type === 'sql_query') && (
                    <div className="space-y-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Language</label>
                          <input
                            type="text"
                            value={selectedQuestion.codeLanguage || 'javascript'}
                            onChange={(e) =>
                              updateQuestion({ ...selectedQuestion, codeLanguage: e.target.value })
                            }
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Required Keywords (comma-separated for auto-check)
                          </label>
                          <input
                            type="text"
                            value={(selectedQuestion.expectedCodeKeywords || []).join(', ')}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                expectedCodeKeywords: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Starter Code</label>
                        <textarea
                          rows={4}
                          value={selectedQuestion.starterCode || ''}
                          onChange={(e) =>
                            updateQuestion({ ...selectedQuestion, starterCode: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs font-mono bg-slate-950 text-sky-100 border border-slate-800 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  {/* Case Study Multi-Part */}
                  {selectedQuestion.type === 'case_study_multi' && (
                    <div className="space-y-3 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                      {(selectedQuestion.subQuestions || []).map((sub, i) => (
                        <div key={sub.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={sub.prompt}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                subQuestions: (selectedQuestion.subQuestions || []).map((s) =>
                                  s.id === sub.id ? { ...s, prompt: e.target.value } : s
                                ),
                              })
                            }
                            placeholder={`Sub-question ${i + 1}`}
                            className="sm:col-span-6 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                          />
                          <input
                            type="text"
                            value={sub.expectedAnswer}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                subQuestions: (selectedQuestion.subQuestions || []).map((s) =>
                                  s.id === sub.id ? { ...s, expectedAnswer: e.target.value } : s
                                ),
                              })
                            }
                            placeholder="Expected keyword"
                            className="sm:col-span-4 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                          />
                          <input
                            type="number"
                            step="0.25"
                            value={sub.points}
                            onChange={(e) =>
                              updateQuestion({
                                ...selectedQuestion,
                                subQuestions: (selectedQuestion.subQuestions || []).map((s) =>
                                  s.id === sub.id ? { ...s, points: parseFloat(e.target.value) || 0 } : s
                                ),
                              })
                            }
                            className="sm:col-span-2 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion({
                            ...selectedQuestion,
                            subQuestions: [
                              ...(selectedQuestion.subQuestions || []),
                              {
                                id: generateSafeId('sub'),
                                prompt: `Part ${(selectedQuestion.subQuestions || []).length + 1}`,
                                expectedAnswer: 'Answer',
                                points: 1,
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Sub-Question
                      </button>
                    </div>
                  )}

                  {/* Subjective Types Note */}
                  {['long_essay', 'drawing_canvas', 'file_upload', 'audio_response'].includes(
                    selectedQuestion.type
                  ) && (
                    <div className="fq-frost-soft p-3.5 rounded-xl text-xs text-slate-600 dark:text-slate-300">
                      This question type supports Manual Grading or one-click Frost AI Rubric Grading in the Analytics Dashboard. Provide your grading rubric in the Correction / Explanation box below.
                    </div>
                  )}
                </div>

                {/* Rich Text Correction / Explanation Input */}
                <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                  <RichTextEditor
                    label="Correction & Explanation (shown during exam or at the end based on your config)"
                    value={selectedQuestion.correctionHtml}
                    onChange={(html) => updateQuestion({ ...selectedQuestion, correctionHtml: html })}
                    placeholder="Provide step-by-step solution, formulas (x², H₂O), or reference diagrams..."
                  />
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* TAB 2: 130 CONFIGURATIONS */}
      {activeTab === 'configs' && (
        <QuizConfigPanel
          config={quiz.config}
          onChange={(nextConfig) =>
            onChange({
              ...quiz,
              config: nextConfig,
              status: nextConfig.isPublished ? 'published' : 'draft',
            })
          }
        />
      )}

      {/* TAB 3: SHARE LINK (SHORTEN / LENGTHEN) */}
      {activeTab === 'share' && (
        <div className="fq-frost rounded-2xl p-6 space-y-6 max-w-3xl">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Share Assessment Link
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Switch between shortened, standard, or descriptive lengthened links. Remember to save your quiz so the link stays synced.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'short', title: 'Shortened Link', desc: 'Compact code for quick sharing' },
                { id: 'standard', title: 'Standard Link', desc: 'Direct canonical assessment ID' },
                { id: 'long_descriptive', title: 'Lengthened Link', desc: 'Full descriptive slug & parameters' },
              ] as const
            ).map((opt) => {
              const active = quiz.config.linkFormatMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onChange({ ...quiz, config: { ...quiz.config, linkFormatMode: opt.id } })
                  }
                  className={`p-4 text-left rounded-xl border transition-colors ${
                    active
                      ? 'border-sky-500/80 bg-sky-50/75 dark:bg-sky-950/45 ring-1 ring-sky-500/25'
                      : 'border-slate-200/80 dark:border-slate-800/70 bg-white/45 dark:bg-slate-950/35 hover:bg-white/75 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {opt.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{opt.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Custom Readable Slug (for Lengthened Link)
            </label>
            <input
              type="text"
              value={quiz.config.customLinkSlug}
              onChange={(e) =>
                onChange({
                  ...quiz,
                  config: { ...quiz.config, customLinkSlug: e.target.value },
                  longSlug: slugifyTitle(e.target.value || quiz.title) + '-' + quiz.shortCode,
                })
              }
              placeholder={slugifyTitle(quiz.title)}
              className="w-full px-3.5 py-2 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Active Quiz URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={currentShareLink}
                className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl text-slate-700 dark:text-slate-200"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl whitespace-nowrap shrink-0"
              >
                {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedLink ? 'Copied Link' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => onOpenExamPreview(quiz)}
                className="fq-frost-soft inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
                Launch Exam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 40 QUESTION TYPES PICKER MODAL */}
      {showTypePicker && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="fq-frost rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Choose Question Type (40 Working Types)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every type includes full interactive answering, rich text prompts, and grading logic.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTypePicker(false)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-3 border-b border-slate-200/50 dark:border-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full pb-0.5 sm:pb-0 sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => setTypeCategoryFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    typeCategoryFilter === 'all'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/65 dark:hover:bg-slate-800/60'
                  }`}
                >
                  All (40)
                </button>
                {QUESTION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTypeCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      typeCategoryFilter === cat.id
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/65 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={typeSearch}
                  onChange={(e) => setTypeSearch(e.target.value)}
                  placeholder="Filter 40 types..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl w-full sm:w-48 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredTypes.map((def, idx) => (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => addQuestionOfType(def.id)}
                  className="fq-frost-soft text-left p-3.5 rounded-xl hover:border-sky-500/70 hover:bg-sky-500/10 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {def.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {def.description}
                  </p>
                  <div className="text-[11px] text-slate-400 pt-0.5">
                    {def.categoryLabel} &middot; {def.autoGradable ? 'Auto-gradable' : 'Manual / Frost AI'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
