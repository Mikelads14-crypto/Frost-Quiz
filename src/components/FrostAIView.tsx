import React, { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase';
import {
  FrostChatThread,
  FrostMessage,
  FrostModelId,
  QuestionTypeId,
  QuizQuestion,
} from '../types';
import { QUESTION_TYPES, createDefaultQuestion } from '../data/questionTypes';
import { compressImageFile, generateSafeId, stripHtmlToText } from '../utils/sanitize';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  Send,
  ImagePlus,
  Plus,
  Trash2,
  Sparkles,
  FileQuestion,
  MessageSquare,
  Download,
  X,
  CheckCircle2,
  Snowflake,
  Wand2,
  Infinity as InfinityIcon,
  WifiOff,
} from 'lucide-react';

interface FrostAIViewProps {
  userId: string;
  isAdmin?: boolean;
  threads: FrostChatThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onCreateThread: (modelId: FrostModelId) => Promise<FrostChatThread>;
  onSaveThread: (thread: FrostChatThread) => Promise<void>;
  onDeleteThread: (id: string) => Promise<void>;
  onImportQuestionsToQuiz: (
    title: string,
    description: string,
    questions: QuizQuestion[],
    createNew: boolean
  ) => void;
  hasActiveQuiz: boolean;
}

const FROST_MODEL_CARDS: {
  id: FrostModelId;
  name: string;
  summary: string;
  capabilities: string;
  canCreateImages: boolean;
}[] = [
  {
    id: 'glace-1.0',
    name: 'Glace 1.0',
    summary: 'Daily tasks, study help & image creation',
    capabilities: 'Daily tasks · Image creation (50/day) · Quiz generation',
    canCreateImages: true,
  },
  {
    id: 'sub-zero-0.5',
    name: 'Sub Zero 0.5',
    summary: 'Ultra-fast daily tasks, extraction & image creation',
    capabilities: 'Ultra-fast chat · Image creation (50/day) · Quiz extraction',
    canCreateImages: true,
  },
  {
    id: 'frost-1.5',
    name: 'Frost 1.5',
    summary: 'Flagship reasoning, quiz design & image creation',
    capabilities: 'Deep reasoning · Image creation (50/day) · Rubric AI',
    canCreateImages: true,
  },
  {
    id: 'cool-2.0',
    name: 'Cool 2.0',
    summary: 'Creative design, reasoning & image creation',
    capabilities: 'Advanced reasoning · Image creation (50/day) · Creative chat',
    canCreateImages: true,
  },
];

const DEFAULT_FROST_USAGE: Record<
  string,
  { usedToday: number; dailyLimit: number; canGenerateImages: boolean; unlimited?: boolean }
> = {
  'glace-1.0': { usedToday: 0, dailyLimit: 50, canGenerateImages: true, unlimited: false },
  'sub-zero-0.5': { usedToday: 0, dailyLimit: 50, canGenerateImages: true, unlimited: false },
  'frost-1.5': { usedToday: 0, dailyLimit: 50, canGenerateImages: true, unlimited: false },
  'cool-2.0': { usedToday: 0, dailyLimit: 50, canGenerateImages: true, unlimited: false },
};

async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export const FrostAIView: React.FC<FrostAIViewProps> = ({
  userId,
  isAdmin = false,
  threads,
  activeThreadId,
  onSelectThread,
  onCreateThread,
  onSaveThread,
  onDeleteThread,
  onImportQuestionsToQuiz,
  hasActiveQuiz,
}) => {
  const isOnline = useOnlineStatus();
  const [mode, setMode] = useState<'chat' | 'quiz_generator'>('chat');
  const [selectedModel, setSelectedModel] = useState<FrostModelId>('glace-1.0');
  const [usage, setUsage] = useState<
    Record<string, { usedToday: number; dailyLimit: number; canGenerateImages: boolean; unlimited?: boolean }>
  >(DEFAULT_FROST_USAGE);

  // Chat state
  const [promptInput, setPromptInput] = useState('');
  const [chatImages, setChatImages] = useState<string[]>([]);
  const [createImageToggle, setCreateImageToggle] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Quiz generator state
  const [genPrompt, setGenPrompt] = useState('');
  const [genSourceText, setGenSourceText] = useState('');
  const [genImages, setGenImages] = useState<string[]>([]);
  const [genCount, setGenCount] = useState(5);
  const [genDifficulty, setGenDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const [genPoints, setGenPoints] = useState(2);
  const [genTypes, setGenTypes] = useState<QuestionTypeId[]>([
    'multiple_choice',
    'multiple_select',
    'true_false',
    'short_answer',
  ]);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [generatedDraft, setGeneratedDraft] = useState<{
    title: string;
    description: string;
    questions: QuizQuestion[];
  } | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0] || null;

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    const localKey = `fq_frost_usage_${userId}_${today}`;
    try {
      const cached = localStorage.getItem(localKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          setUsage((prev) => ({
            'glace-1.0': {
              ...(prev['glace-1.0'] || DEFAULT_FROST_USAGE['glace-1.0']),
              usedToday: Math.max(prev['glace-1.0']?.usedToday || 0, Number(parsed['glace-1.0'] || 0)),
            },
            'sub-zero-0.5': prev['sub-zero-0.5'] || DEFAULT_FROST_USAGE['sub-zero-0.5'],
            'frost-1.5': {
              ...(prev['frost-1.5'] || DEFAULT_FROST_USAGE['frost-1.5']),
              usedToday: Math.max(prev['frost-1.5']?.usedToday || 0, Number(parsed['frost-1.5'] || 0)),
            },
          }));
        }
      }
    } catch {}

    let cancelled = false;
    (async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const authHeaders = await getAuthHeaders();
        const r = await fetch(`/api/frost/usage?userId=${encodeURIComponent(userId)}`, {
          headers: authHeaders,
        });
        const text = await r.text();
        const d = text ? JSON.parse(text) : {};
        if (!cancelled && d?.models) {
          setUsage((prev) => ({
            'glace-1.0': {
              ...(d.models['glace-1.0'] || prev['glace-1.0'] || DEFAULT_FROST_USAGE['glace-1.0']),
              usedToday: Math.max(prev['glace-1.0']?.usedToday || 0, Number(d.models['glace-1.0']?.usedToday || 0)),
            },
            'sub-zero-0.5': d.models['sub-zero-0.5'] || prev['sub-zero-0.5'] || DEFAULT_FROST_USAGE['sub-zero-0.5'],
            'frost-1.5': {
              ...(d.models['frost-1.5'] || prev['frost-1.5'] || DEFAULT_FROST_USAGE['frost-1.5']),
              usedToday: Math.max(prev['frost-1.5']?.usedToday || 0, Number(d.models['frost-1.5']?.usedToday || 0)),
            },
          }));
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, isAdmin]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  const currentModelSpec = FROST_MODEL_CARDS.find((m) => m.id === selectedModel) || FROST_MODEL_CARDS[0];
  const currentUsage =
    usage[selectedModel] || DEFAULT_FROST_USAGE[selectedModel] || DEFAULT_FROST_USAGE['glace-1.0'];

  const handleAttachImages = async (
    files: FileList | null,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (!files) return;
    const added: string[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      const compressed = await compressImageFile(file, 960, 0.8);
      added.push(compressed);
    }
    setter((prev) => [...prev, ...added].slice(0, 5));
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!promptInput.trim() && chatImages.length === 0) || sending) return;
    if (!isOnline) {
      setChatError('Frost AI requires an active internet connection.');
      return;
    }

    setChatError(null);
    setSending(true);
    try {
      let thread = activeThread;
      if (!thread) {
        thread = await onCreateThread(selectedModel);
      }

      const userMsg: FrostMessage = {
        id: generateSafeId('msg'),
        role: 'user',
        text: promptInput.trim() || (createImageToggle ? 'Create an illustration' : 'Analyze attached image'),
        modelId: selectedModel,
        timestamp: new Date().toISOString(),
        attachedImages: chatImages.length > 0 ? chatImages : undefined,
      };

      const optimisticMessages = [...thread.messages, userMsg];
      const nextTitle =
        thread.messages.length === 0
          ? (promptInput.trim() || 'Image Analysis').slice(0, 56)
          : thread.title;

      const updatedUserThread: FrostChatThread = {
        ...thread,
        title: nextTitle,
        modelId: selectedModel,
        messages: optimisticMessages,
      };
      await onSaveThread(updatedUserThread);

      const sentPrompt = promptInput.trim();
      const sentImages = [...chatImages];
      const wantImg = createImageToggle;
      setPromptInput('');
      setChatImages([]);

      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/frost/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          modelId: selectedModel,
          prompt: sentPrompt,
          history: optimisticMessages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          images: sentImages,
          createImage: wantImg,
          userId,
        }),
      });
      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          res.ok
            ? 'Frost AI returned an unexpected response.'
            : `Frost AI service error (${res.status}). Ensure GEMINI_API_KEY is configured in Netlify Environment Variables.`
        );
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Frost AI request failed.');
      }

      if (data.usage) {
        const nextUsed = Number(data.usage.usedToday) || 0;
        setUsage((prev) => {
          const curModelUsage =
            prev[selectedModel] || DEFAULT_FROST_USAGE[selectedModel] || DEFAULT_FROST_USAGE['glace-1.0'];
          const mergedCount = Math.max(
            (curModelUsage?.usedToday || 0) + (data.generatedImage ? 1 : 0),
            nextUsed
          );
          const today = new Date().toISOString().slice(0, 10);
          try {
            const localKey = `fq_frost_usage_${userId}_${today}`;
            const cur = JSON.parse(localStorage.getItem(localKey) || '{}');
            localStorage.setItem(localKey, JSON.stringify({ ...cur, [selectedModel]: mergedCount }));
          } catch {}
          return {
            ...prev,
            [selectedModel]: {
              ...curModelUsage,
              usedToday: mergedCount,
              dailyLimit: data.usage.dailyLimit ?? curModelUsage.dailyLimit,
            },
          };
        });
      }

      const aiMsg: FrostMessage = {
        id: generateSafeId('msg'),
        role: 'assistant',
        text: data.text || 'Done.',
        modelId: selectedModel,
        timestamp: new Date().toISOString(),
        generatedImage: data.generatedImage,
      };

      await onSaveThread({
        ...updatedUserThread,
        messages: [...optimisticMessages, aiMsg],
      });
    } catch (err: any) {
      setChatError(err?.message || 'Unable to reach Frost AI.');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setGenError('Frost AI quiz generation requires an active internet connection.');
      return;
    }
    if (!genPrompt.trim() && !genSourceText.trim() && genImages.length === 0) {
      setGenError('Provide a prompt, paste text notes, or upload at least one image.');
      return;
    }
    setGenError(null);
    setGeneratingQuiz(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/frost/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          modelId: selectedModel,
          prompt: genPrompt,
          sourceText: genSourceText,
          images: genImages,
          questionCount: genCount,
          questionTypes: genTypes,
          difficulty: genDifficulty,
          defaultPoints: genPoints,
        }),
      });
      const rawGenText = await res.text();
      let data: any = {};
      try {
        data = rawGenText ? JSON.parse(rawGenText) : {};
      } catch {
        throw new Error(
          `Frost AI quiz generator error (${res.status}). Verify GEMINI_API_KEY is set in Netlify Environment Variables.`
        );
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to generate questions.');
      }

      const normalized: QuizQuestion[] = (data.questions || []).map((raw: any) => {
        const typeId = (QUESTION_TYPES.some((t) => t.id === raw.type)
          ? raw.type
          : 'multiple_choice') as QuestionTypeId;
        const base = createDefaultQuestion(typeId, Number(raw.points) || genPoints);
        const mappedOptions =
          Array.isArray(raw.options) && raw.options.length > 0
            ? raw.options.map((o: any, idx: number) => ({
                id: generateSafeId('opt'),
                html: o.text || o.html || `Option ${idx + 1}`,
                isCorrect: Boolean(o.isCorrect),
                ...(o.matchTarget !== undefined ? { matchTarget: String(o.matchTarget) } : {}),
                ...(o.categoryBucket !== undefined ? { categoryBucket: String(o.categoryBucket) } : {}),
                orderIndex: idx,
                points: o.isCorrect ? Number(raw.points) || genPoints : 0,
              }))
            : base.options;

        const acceptedAnswers =
          Array.isArray(raw.acceptedAnswers) && raw.acceptedAnswers.length > 0
            ? raw.acceptedAnswers
            : base.acceptedAnswers;
        const numericAnswer =
          typeof raw.numericAnswer === 'number' && Number.isFinite(raw.numericAnswer)
            ? raw.numericAnswer
            : base.numericAnswer;
        const unitExpected = raw.unitExpected || base.unitExpected;
        const codeLanguage = raw.codeLanguage || base.codeLanguage;
        const starterCode = raw.starterCode || base.starterCode;

        return {
          ...base,
          promptHtml: raw.promptHtml || base.promptHtml,
          correctionHtml: raw.correctionHtml || base.correctionHtml,
          points: Number(raw.points) || genPoints,
          difficulty: ['easy', 'medium', 'hard'].includes(raw.difficulty) ? raw.difficulty : 'medium',
          options: mappedOptions,
          ...(acceptedAnswers !== undefined ? { acceptedAnswers } : {}),
          ...(numericAnswer !== undefined ? { numericAnswer } : {}),
          ...(unitExpected !== undefined ? { unitExpected } : {}),
          ...(codeLanguage !== undefined ? { codeLanguage } : {}),
          ...(starterCode !== undefined ? { starterCode } : {}),
        };
      });

      setGeneratedDraft({
        title: data.title || 'Frost AI Quiz',
        description: data.description || '',
        questions: normalized,
      });
    } catch (err: any) {
      setGenError(err?.message || 'Frost AI failed to generate questions.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const toggleGenType = (id: QuestionTypeId) => {
    setGenTypes((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((t) => t !== id) : prev) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            You are currently offline. Frost AI requires an internet connection — your quizzes can still be built offline in Quiz Builder.
          </span>
        </div>
      )}

      {/* Header + Model Selector */}
      <div className="fq-frost rounded-2xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-600/25 flex items-center justify-center shrink-0">
              <Snowflake className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Frost AI Studio</h2>
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    <InfinityIcon className="w-3 h-3" />
                    Admin Unlimited
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily life assistant with chat history, image creation, images-to-questions, and text-to-questions
              </p>
            </div>
          </div>

          <div className="fq-frost-soft inline-flex flex-wrap items-center gap-1 p-1 rounded-xl self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'chat'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Frost Chat &amp; Daily Tasks
            </button>
            <button
              type="button"
              onClick={() => setMode('quiz_generator')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'quiz_generator'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileQuestion className="w-3.5 h-3.5" />
              AI Quiz Creator (Text &amp; Images)
            </button>
          </div>
        </div>

        {/* 3 Frost AI Models */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {FROST_MODEL_CARDS.map((m) => {
            const active = selectedModel === m.id;
            const modelUse = usage[m.id];
            const modelUnlimited = isAdmin || Boolean(modelUse?.unlimited) || modelUse?.dailyLimit === -1;
            const canCreateForCard = m.canCreateImages || modelUnlimited;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedModel(m.id);
                  if (!canCreateForCard) setCreateImageToggle(false);
                }}
                className={`text-left p-3.5 rounded-xl border transition-colors space-y-1 ${
                  active
                    ? 'border-sky-500/80 bg-sky-50/75 dark:bg-sky-950/45 ring-1 ring-sky-500/25'
                    : 'border-slate-200/80 dark:border-slate-800/70 bg-white/45 dark:bg-slate-950/35 hover:bg-white/75 dark:hover:bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{m.name}</span>
                  {modelUnlimited ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      <InfinityIcon className="w-3 h-3" />
                      Unlimited
                    </span>
                  ) : (
                    m.canCreateImages &&
                    modelUse && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {modelUse.usedToday}/{modelUse.dailyLimit} imgs
                      </span>
                    )
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{m.summary}</p>
                <p className="text-[11px] text-slate-400">
                  {modelUnlimited
                    ? 'Unlimited chat · Unlimited image creation · Max quiz gen'
                    : m.capabilities}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* MODE 1: CHAT & DAILY LIFE ASSISTANT WITH HISTORY */}
      {mode === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* History Sidebar */}
          <div className="lg:col-span-3 fq-frost rounded-2xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Frost AI History ({threads.length})
              </span>
              <button
                type="button"
                onClick={async () => {
                  setChatError(null);
                  try {
                    await onCreateThread(selectedModel);
                  } catch (err: any) {
                    setChatError(err?.message || 'Unable to start a new conversation.');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Chat
              </button>
            </div>
            <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60 max-h-48 lg:max-h-[540px] overflow-y-auto">
              {threads.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                  Start a conversation to save your Frost AI history.
                </div>
              ) : (
                threads.map((t) => {
                  const active = activeThread?.id === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => onSelectThread(t.id)}
                      className={`p-3 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'bg-sky-500/10 dark:bg-sky-500/15'
                          : 'hover:bg-white/60 dark:hover:bg-slate-800/45'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {t.modelId} &middot; {t.messages.length} msgs
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          setChatError(null);
                          try {
                            await onDeleteThread(t.id);
                          } catch (err: any) {
                            setChatError(err?.message || 'Unable to delete conversation.');
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                        title="Delete chat"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Chat Workspace */}
          <div className="lg:col-span-9 fq-frost rounded-2xl flex flex-col h-[500px] sm:h-[620px] overflow-hidden">
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-5">
              {!activeThread || activeThread.messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <Snowflake className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Ask Frost AI ({currentModelSpec.name})
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Get help with daily planning, homework, writing, image analysis, or create custom visual diagrams and illustrations.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full pt-2">
                    {[
                      'Plan a 7-day study schedule for finals',
                      'Draft a professional parent-teacher email',
                      'Create an illustration of the water cycle',
                      'Explain photosynthesis in simple steps',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setPromptInput(sample)}
                        className="fq-frost-soft p-2.5 text-left text-xs text-slate-700 dark:text-slate-300 rounded-xl hover:border-sky-500/60 transition-colors"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeThread.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-3 space-y-2.5 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                          : 'fq-frost-soft text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="text-[11px] opacity-75">
                        {m.role === 'user' ? 'You' : `Frost AI · ${m.modelId}`}
                      </div>
                      {m.attachedImages && m.attachedImages.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {m.attachedImages.map((img, i) => (
                            <img
                              key={i}
                              src={img}
                              alt="Uploaded"
                              referrerPolicy="no-referrer"
                              className="h-28 rounded-lg object-cover border border-white/20"
                            />
                          ))}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.text}</div>
                      {m.generatedImage && (
                        <div className="space-y-2 pt-1">
                          <img
                            src={m.generatedImage}
                            alt="Frost AI generated illustration"
                            referrerPolicy="no-referrer"
                            className="w-full max-w-lg rounded-xl border border-slate-200/70 dark:border-slate-700/70 bg-white"
                          />
                          <a
                            href={m.generatedImage}
                            download={`frost-ai-${m.id}.${
                              m.generatedImage.startsWith('data:image/png')
                                ? 'png'
                                : m.generatedImage.startsWith('data:image/jpeg') ||
                                  m.generatedImage.startsWith('data:image/jpg')
                                ? 'jpg'
                                : m.generatedImage.startsWith('data:image/webp')
                                ? 'webp'
                                : 'svg'
                            }`}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download Artwork
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
              {sending && (
                <div className="flex justify-start">
                  <div className="fq-frost-soft rounded-2xl px-4 py-3 text-sm flex items-center gap-3 text-slate-700 dark:text-slate-300 shadow-sm animate-pulse">
                    <div className="w-4 h-4 rounded-full border-2 border-sky-500 border-t-transparent animate-spin shrink-0" />
                    <span className="font-medium">Frost AI ({currentModelSpec.name}) is thinking and generating...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {chatError && (
              <div className="mx-4 mb-2 px-3.5 py-2 text-xs text-red-700 bg-red-50/90 dark:bg-red-950/50 dark:text-red-300 border border-red-200/80 dark:border-red-900 rounded-xl">
                {chatError}
              </div>
            )}

            {/* Chat Input Form */}
            <form
              onSubmit={handleSendChat}
              className="p-4 border-t border-slate-200/60 dark:border-slate-800/70 space-y-3 bg-white/45 dark:bg-slate-950/45"
            >
              {chatImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chatImages.map((img, i) => (
                    <div key={i} className="relative">
                      <img
                        src={img}
                        alt="Attached preview"
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 object-cover rounded-xl border border-slate-200/80 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => setChatImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <label
                  title="Attach image(s)"
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center p-2.5 text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 rounded-xl cursor-pointer shrink-0 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleAttachImages(e.target.files, setChatImages)}
                  />
                </label>

                {(currentModelSpec.canCreateImages || isAdmin || currentUsage?.unlimited) && (
                  <button
                    type="button"
                    onClick={() => setCreateImageToggle(!createImageToggle)}
                    className={`min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                      createImageToggle
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white/75 dark:bg-slate-900/65 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Create Image
                    {isAdmin || currentUsage?.unlimited || currentUsage?.dailyLimit === -1 ? (
                      <span className="font-mono text-[10px] opacity-85">(∞)</span>
                    ) : (
                      currentUsage && (
                        <span className="font-mono text-[10px] opacity-80">
                          ({Math.max(0, currentUsage.dailyLimit - currentUsage.usedToday)} left)
                        </span>
                      )
                    )}
                  </button>
                )}

                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder={
                    createImageToggle
                      ? `Describe an image or diagram for ${currentModelSpec.name} to create...`
                      : `Message Frost AI (${currentModelSpec.name})...`
                  }
                  className="order-first sm:order-none w-full sm:w-auto sm:flex-1 px-3.5 py-2.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />

                <button
                  type="submit"
                  disabled={sending || !isOnline}
                  className="ml-auto sm:ml-0 min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Thinking...' : 'Send'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODE 2: AI QUIZ CREATOR (PROMPT, TEXT-TO-QUESTIONS, IMAGES-TO-QUESTIONS) */}
      {mode === 'quiz_generator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleGenerateQuiz}
            className="lg:col-span-6 fq-frost rounded-2xl p-4 sm:p-6 space-y-5"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Generate Quiz with Frost AI ({currentModelSpec.name})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Type a prompt, paste text material, or upload worksheet/textbook images to automatically build structured questions.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Topic Prompt
              </label>
              <input
                type="text"
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                placeholder="e.g. Organic Chemistry functional groups with reaction formulas and explanations"
                className="w-full px-3.5 py-2.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Text to Questions (Optional Source Notes / Passage)
              </label>
              <textarea
                rows={4}
                value={genSourceText}
                onChange={(e) => setGenSourceText(e.target.value)}
                placeholder="Paste lecture notes, syllabus excerpts, or reading passages here..."
                className="w-full px-3.5 py-2.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Images to Questions (Upload Textbook Pages, Diagrams, Notes)
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/20 rounded-xl cursor-pointer transition-colors">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Images
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleAttachImages(e.target.files, setGenImages)}
                  />
                </label>
              </div>
              {genImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {genImages.map((img, i) => (
                    <div key={i} className="relative">
                      <img
                        src={img}
                        alt="Quiz source"
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 object-cover rounded-xl border border-slate-200/80 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => setGenImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Questions
                </label>
                <input
                  type="number"
                  min={1}
                  max={isAdmin ? 50 : 25}
                  value={genCount}
                  onChange={(e) => setGenCount(Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Difficulty
                </label>
                <select
                  value={genDifficulty}
                  onChange={(e) => setGenDifficulty(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                >
                  <option value="mixed">Mixed</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Points Each
                </label>
                <input
                  type="number"
                  step="0.25"
                  min={0.25}
                  value={genPoints}
                  onChange={(e) => setGenPoints(parseFloat(e.target.value) || 2)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Question Types ({genTypes.length} selected)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800/70 bg-white/40 dark:bg-slate-950/40">
                {QUESTION_TYPES.map((t) => {
                  const selected = genTypes.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleGenType(t.id)}
                      className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                        selected
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white/75 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70 hover:border-slate-400'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {genError && (
              <div className="p-3 text-xs text-red-700 bg-red-50/90 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900 rounded-xl">
                {genError}
              </div>
            )}

            <button
              type="submit"
              disabled={generatingQuiz || !isOnline}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50 shadow-sm shadow-sky-600/20"
            >
              <Sparkles className="w-4 h-4" />
              {generatingQuiz ? 'Frost AI is generating questions...' : 'Generate Quiz Questions'}
            </button>
          </form>

          {/* Preview Generated Questions */}
          <div className="lg:col-span-6 fq-frost rounded-2xl p-4 sm:p-6 space-y-4">
            {generatingQuiz ? (
              <div className="py-20 text-center space-y-3">
                <div className="w-8 h-8 mx-auto rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Frost AI is thinking and drafting quiz questions...
                </p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Analyzing prompt, text notes, and attached images to engineer structured questions.
                </p>
              </div>
            ) : !generatedDraft ? (
              <div className="py-16 text-center space-y-2 text-slate-500 dark:text-slate-400">
                <FileQuestion className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Generated questions preview will appear here
                </p>
                <p className="text-xs max-w-sm mx-auto">
                  Upload a photo of lecture notes, paste study text, or enter any topic prompt and let Frost AI draft ready-to-publish questions.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-slate-800/70">
                  <div>
                    <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                      {generatedDraft.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {generatedDraft.questions.length} generated questions ready to import
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasActiveQuiz && (
                      <button
                        type="button"
                        onClick={() =>
                          onImportQuestionsToQuiz(
                            generatedDraft.title,
                            generatedDraft.description,
                            generatedDraft.questions,
                            false
                          )
                        }
                        className="fq-frost-soft px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 whitespace-nowrap"
                      >
                        Append to Current Quiz
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onImportQuestionsToQuiz(
                          generatedDraft.title,
                          generatedDraft.description,
                          generatedDraft.questions,
                          true
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Create New Quiz
                    </button>
                  </div>
                </div>

                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                  {generatedDraft.questions.map((q, i) => (
                    <div
                      key={q.id}
                      className="fq-frost-soft p-4 rounded-xl space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          Q{i + 1} · {q.type.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono tabular-nums">{q.points} pts</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {stripHtmlToText(q.promptHtml)}
                      </p>
                      {q.options.length > 0 && (
                        <ul className="space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300 list-disc">
                          {q.options.map((o) => (
                            <li key={o.id} className={o.isCorrect ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}>
                              {stripHtmlToText(o.html)} {o.isCorrect ? '(Correct)' : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                      {q.acceptedAnswers && q.acceptedAnswers.length > 0 && (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">
                          Expected: {q.acceptedAnswers.join(', ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
