import React, { useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../firebase';
import {
  FrostChatThread,
  FrostMemoryEntry,
  FrostMessage,
  FrostModelId,
  QuestionTypeId,
  QuizQuestion,
  UserPlan,
} from '../types';
import {
  FROST_MODEL_DEFINITIONS,
  PLAN_LABELS,
  PLAN_MODEL_QUOTAS,
  getModelQuotaForPlan,
} from '../data/frostPlans';
import { QUESTION_TYPES, createDefaultQuestion } from '../data/questionTypes';
import { compressImageFile, generateSafeId } from '../utils/sanitize';
import { convertInlineMarkdownToHtml, renderRichHtmlWithMath } from '../utils/aiTextFormat';
import { FrostMarkdown } from './FrostMarkdown';
import { generateSubZeroOfflineChat, generateSubZeroOfflineQuiz } from '../utils/subZeroOfflineEngine';
import { selectRelevantMemories, TrackMemoryMessageInput } from '../utils/frostMemory';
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
  Crown,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Sigma,
  Zap,
  History,
  Brain,
  Search,
} from 'lucide-react';

interface FrostAIViewProps {
  userId: string;
  isAdmin?: boolean;
  userPlan?: UserPlan;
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
  offlineOnly?: boolean;
  memoryEntries?: FrostMemoryEntry[];
  onTrackMemoryMessage?: (input: TrackMemoryMessageInput) => Promise<void> | void;
  onMarkMemoryDeleted?: (messageId: string, fallback?: TrackMemoryMessageInput) => Promise<void> | void;
  onRemoveMemoryEntry?: (entryId: string) => Promise<void> | void;
  onClearAllMemory?: () => Promise<void> | void;
}

const ORDERED_MODEL_IDS: FrostModelId[] = ['cool-2.0', 'frost-1.5', 'glace-1.0', 'sub-zero-0.5'];
const OFFLINE_ORDERED_MODEL_IDS: FrostModelId[] = ['sub-zero-0.5', 'cool-2.0', 'frost-1.5', 'glace-1.0'];

function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /failed to fetch|networkerror|network request failed|load failed|err_internet|offline|econnrefused|aborted/i.test(msg);
}

interface ModelUsageEntry {
  usedToday: number;
  dailyLimit: number;
  usedRequestsToday: number;
  dailyRequestLimit: number;
  maxQuizQuestions: number;
  canGenerateImages: boolean;
  unlimited?: boolean;
}

function buildInitialUsage(plan: UserPlan, isUnlimited: boolean): Record<FrostModelId, ModelUsageEntry> {
  const out = {} as Record<FrostModelId, ModelUsageEntry>;
  for (const id of ORDERED_MODEL_IDS) {
    const q = getModelQuotaForPlan(plan, id, isUnlimited);
    out[id] = {
      usedToday: 0,
      dailyLimit: q.dailyImageLimit,
      usedRequestsToday: 0,
      dailyRequestLimit: q.dailyRequestLimit,
      maxQuizQuestions: q.maxQuizQuestions,
      canGenerateImages: true,
      unlimited: isUnlimited,
    };
  }
  return out;
}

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
  userPlan = 'free',
  threads,
  activeThreadId,
  onSelectThread,
  onCreateThread,
  onSaveThread,
  onDeleteThread,
  onImportQuestionsToQuiz,
  hasActiveQuiz,
  offlineOnly = false,
  memoryEntries = [],
  onTrackMemoryMessage,
  onMarkMemoryDeleted,
  onRemoveMemoryEntry,
  onClearAllMemory,
}) => {
  const networkOnline = useOnlineStatus();
  const isOnline = offlineOnly ? false : networkOnline;
  const [mode, setMode] = useState<'chat' | 'quiz_generator'>('chat');
  const [selectedModel, setSelectedModel] = useState<FrostModelId>(() =>
    offlineOnly || (typeof navigator !== 'undefined' && !navigator.onLine) ? 'sub-zero-0.5' : 'cool-2.0'
  );
  const previousOnlineModelRef = useRef<FrostModelId>('cool-2.0');
  const autoSwitchedOfflineRef = useRef<boolean>(false);
  const [showPlanMatrix, setShowPlanMatrix] = useState(false);
  const [showMemoryPanel, setShowMemoryPanel] = useState(false);
  const [memorySearch, setMemorySearch] = useState('');
  const [confirmClearMemory, setConfirmClearMemory] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [usage, setUsage] = useState<Record<FrostModelId, ModelUsageEntry>>(() =>
    buildInitialUsage(userPlan, isAdmin)
  );

  // Chat state
  const [promptInput, setPromptInput] = useState('');
  const [chatImages, setChatImages] = useState<string[]>([]);
  const [createImageToggle, setCreateImageToggle] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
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

  const filteredMemories = useMemo(() => {
    const q = memorySearch.trim().toLowerCase();
    if (!q) return memoryEntries;
    return memoryEntries.filter(
      (entry) =>
        entry.text.toLowerCase().includes(q) ||
        (entry.chatTitle ? entry.chatTitle.toLowerCase().includes(q) : false)
    );
  }, [memoryEntries, memorySearch]);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    const localKey = `fq_frost_usage_v2_${userId}_${today}`;
    const baseline = buildInitialUsage(userPlan, isAdmin);

    try {
      const cached = localStorage.getItem(localKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          for (const id of ORDERED_MODEL_IDS) {
            const rec = parsed[id];
            if (rec && typeof rec === 'object') {
              baseline[id] = {
                ...baseline[id],
                usedToday: Math.max(0, Number(rec.usedToday || 0)),
                usedRequestsToday: Math.max(0, Number(rec.usedRequestsToday || 0)),
              };
            }
          }
        }
      }
    } catch {}
    setUsage(baseline);

    let cancelled = false;
    (async () => {
      if (offlineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      try {
        const authHeaders = await getAuthHeaders();
        const r = await fetch(`/api/frost/usage?userId=${encodeURIComponent(userId)}&refresh=1`, {
          headers: authHeaders,
        });
        const text = await r.text();
        const d = text ? JSON.parse(text) : {};
        if (!cancelled && d?.models) {
          setUsage((prev) => {
            const next = { ...prev };
            for (const id of ORDERED_MODEL_IDS) {
              const serverEntry = d.models[id];
              const q = getModelQuotaForPlan(userPlan, id, isAdmin || Boolean(d.isUnlimited));
              next[id] = {
                usedToday: Math.max(prev[id]?.usedToday || 0, Number(serverEntry?.usedToday || 0)),
                dailyLimit: serverEntry?.dailyLimit ?? q.dailyImageLimit,
                usedRequestsToday: Math.max(
                  prev[id]?.usedRequestsToday || 0,
                  Number(serverEntry?.usedRequestsToday ?? serverEntry?.requestsUsedToday ?? 0)
                ),
                dailyRequestLimit: serverEntry?.dailyRequestLimit ?? q.dailyRequestLimit,
                maxQuizQuestions: serverEntry?.maxQuizQuestions ?? q.maxQuizQuestions,
                canGenerateImages: true,
                unlimited: isAdmin || Boolean(d.isUnlimited) || Boolean(serverEntry?.unlimited),
              };
            }
            return next;
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, isAdmin, userPlan, offlineOnly]);

  // Automatically switch to Sub Zero 0.5 (first offline AI) whenever connectivity drops
  useEffect(() => {
    if (!isOnline) {
      setChatError(null);
      setGenError(null);
      setSelectedModel((prev) => {
        if (prev !== 'sub-zero-0.5') {
          previousOnlineModelRef.current = prev;
          autoSwitchedOfflineRef.current = true;
        }
        return 'sub-zero-0.5';
      });
    } else if (autoSwitchedOfflineRef.current) {
      autoSwitchedOfflineRef.current = false;
      setSelectedModel(previousOnlineModelRef.current || 'cool-2.0');
    }
  }, [isOnline]);

  const displayModelIds = useMemo(
    () => (isOnline ? ORDERED_MODEL_IDS : OFFLINE_ORDERED_MODEL_IDS),
    [isOnline]
  );

  const recordSubZeroOfflineUsage = (usedImage: boolean) => {
    setUsage((prev) => {
      const cur = prev['sub-zero-0.5'];
      const nextReqUsed = (cur?.usedRequestsToday || 0) + 1;
      const nextImgUsed = (cur?.usedToday || 0) + (usedImage ? 1 : 0);
      const today = new Date().toISOString().slice(0, 10);
      try {
        const localKey = `fq_frost_usage_v2_${userId}_${today}`;
        const stored = JSON.parse(localStorage.getItem(localKey) || '{}');
        localStorage.setItem(
          localKey,
          JSON.stringify({
            ...stored,
            'sub-zero-0.5': { usedToday: nextImgUsed, usedRequestsToday: nextReqUsed },
          })
        );
      } catch {}
      return {
        ...prev,
        'sub-zero-0.5': {
          ...cur,
          usedRequestsToday: nextReqUsed,
          usedToday: nextImgUsed,
        },
      };
    });
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  const currentModelSpec = FROST_MODEL_DEFINITIONS[selectedModel] || FROST_MODEL_DEFINITIONS['cool-2.0'];
  const currentUsage = usage[selectedModel] || buildInitialUsage(userPlan, isAdmin)[selectedModel];
  const maxQuestionsAllowed = useMemo(() => {
    return currentUsage?.maxQuizQuestions || getModelQuotaForPlan(userPlan, selectedModel, isAdmin).maxQuizQuestions;
  }, [currentUsage?.maxQuizQuestions, userPlan, selectedModel, isAdmin]);

  useEffect(() => {
    if (genCount > maxQuestionsAllowed) {
      setGenCount(maxQuestionsAllowed);
    }
  }, [genCount, maxQuestionsAllowed]);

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

  const handleDeleteSingleMessage = async (msg: FrostMessage) => {
    if (!activeThread || sending) return;
    setChatError(null);
    try {
      if (msg.role === 'user') {
        await Promise.resolve(
          onMarkMemoryDeleted?.(msg.id, {
            text: msg.text,
            messageId: msg.id,
            chatId: activeThread.id,
            chatTitle: activeThread.title,
            createdAt: msg.timestamp,
          })
        ).catch(() => {});
      }
      const nextMessages = activeThread.messages.filter((m) => m.id !== msg.id);
      await onSaveThread({
        ...activeThread,
        messages: nextMessages,
      });
    } catch (err: any) {
      setChatError(err?.message || 'Unable to delete message.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!promptInput.trim() && chatImages.length === 0) || sending) return;

    const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    // Sub Zero 0.5 is the first offline AI and runs locally inside the browser
    const effectiveModel: FrostModelId = offlineNow ? 'sub-zero-0.5' : selectedModel;
    if (offlineNow && selectedModel !== 'sub-zero-0.5') {
      previousOnlineModelRef.current = selectedModel;
      autoSwitchedOfflineRef.current = true;
      setSelectedModel('sub-zero-0.5');
    }

    const sentPrompt = promptInput.trim();
    const sentImages = [...chatImages];
    const wantImg = createImageToggle;
    const priorMemorySnapshot = memoryEntries;
    const relevantMemories = selectRelevantMemories(priorMemorySnapshot, sentPrompt);
    let pendingUserThread: FrostChatThread | null = null;
    let pendingMessages: FrostMessage[] = [];

    const respondWithSubZeroOffline = async (fallbackNotice = false) => {
      if (!pendingUserThread) return;
      await new Promise((r) => setTimeout(r, 320));
      const offlineResult = await generateSubZeroOfflineChat(
        sentPrompt,
        pendingMessages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        wantImg,
        priorMemorySnapshot
      );
      const textWithNotice = fallbackNotice
        ? `> Connection unavailable — **Sub Zero 0.5** (first offline AI) responded locally.\n\n${offlineResult.text}`
        : offlineResult.text;

      const aiMsg: FrostMessage = {
        id: generateSafeId('msg'),
        role: 'assistant',
        text: textWithNotice,
        modelId: 'sub-zero-0.5',
        timestamp: new Date().toISOString(),
        generatedImage: offlineResult.generatedImage,
      };

      await onSaveThread({
        ...pendingUserThread,
        modelId: 'sub-zero-0.5',
        messages: [...pendingMessages, aiMsg],
      });
      recordSubZeroOfflineUsage(Boolean(offlineResult.generatedImage));
    };

    setChatError(null);
    setSending(true);
    try {
      let thread = activeThread;
      if (!thread) {
        thread = await onCreateThread(effectiveModel);
      }

      const userMsg: FrostMessage = {
        id: generateSafeId('msg'),
        role: 'user',
        text: sentPrompt || (wantImg ? 'Create an illustration' : 'Analyze attached image'),
        modelId: effectiveModel,
        timestamp: new Date().toISOString(),
        attachedImages: sentImages.length > 0 ? sentImages : undefined,
      };

      pendingMessages = [...thread.messages, userMsg];
      const nextTitle =
        thread.messages.length === 0
          ? (sentPrompt || 'Image Analysis').slice(0, 56)
          : thread.title;

      pendingUserThread = {
        ...thread,
        title: nextTitle,
        modelId: effectiveModel,
        messages: pendingMessages,
      };
      await onSaveThread(pendingUserThread);
      Promise.resolve(
        onTrackMemoryMessage?.({
          text: userMsg.text,
          messageId: userMsg.id,
          chatId: pendingUserThread.id,
          chatTitle: pendingUserThread.title,
          createdAt: userMsg.timestamp,
        })
      ).catch(() => {});

      setPromptInput('');
      setChatImages([]);

      if (offlineNow) {
        await respondWithSubZeroOffline(false);
        return;
      }

      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/frost/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          modelId: effectiveModel,
          prompt: sentPrompt,
          history: pendingMessages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          memoryContext: relevantMemories,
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

      if (data.usage || data.requestUsage) {
        setUsage((prev) => {
          const curModelUsage = prev[effectiveModel];
          const nextImgUsed = data.usage
            ? Math.max((curModelUsage?.usedToday || 0) + (data.generatedImage ? 1 : 0), Number(data.usage.usedToday) || 0)
            : curModelUsage.usedToday;
          const nextReqUsed = data.requestUsage
            ? Math.max(curModelUsage?.usedRequestsToday || 0, Number(data.requestUsage.usedToday) || 0)
            : curModelUsage.usedRequestsToday + (data.limitReached ? 0 : 1);
          const updatedEntry: ModelUsageEntry = {
            ...curModelUsage,
            usedToday: nextImgUsed,
            dailyLimit: data.usage?.dailyLimit ?? curModelUsage.dailyLimit,
            usedRequestsToday: nextReqUsed,
            dailyRequestLimit: data.requestUsage?.dailyLimit ?? curModelUsage.dailyRequestLimit,
          };
          const today = new Date().toISOString().slice(0, 10);
          try {
            const localKey = `fq_frost_usage_v2_${userId}_${today}`;
            const cur = JSON.parse(localStorage.getItem(localKey) || '{}');
            localStorage.setItem(
              localKey,
              JSON.stringify({
                ...cur,
                [effectiveModel]: { usedToday: nextImgUsed, usedRequestsToday: nextReqUsed },
              })
            );
          } catch {}
          return {
            ...prev,
            [effectiveModel]: updatedEntry,
          };
        });
      }

      const aiMsg: FrostMessage = {
        id: generateSafeId('msg'),
        role: 'assistant',
        text: data.text || 'Done.',
        modelId: effectiveModel,
        timestamp: new Date().toISOString(),
        generatedImage: data.generatedImage,
      };

      await onSaveThread({
        ...pendingUserThread,
        messages: [...pendingMessages, aiMsg],
      });
    } catch (err: any) {
      if (isNetworkOfflineError(err) && pendingUserThread) {
        if (selectedModel !== 'sub-zero-0.5') {
          previousOnlineModelRef.current = selectedModel;
          autoSwitchedOfflineRef.current = true;
          setSelectedModel('sub-zero-0.5');
        }
        try {
          await respondWithSubZeroOffline(true);
          return;
        } catch (offlineErr: any) {
          setChatError(offlineErr?.message || 'Unable to reach Frost AI.');
        }
      } else {
        setChatError(err?.message || 'Unable to reach Frost AI.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genPrompt.trim() && !genSourceText.trim() && genImages.length === 0) {
      setGenError('Provide a prompt, paste text notes, or upload at least one image.');
      return;
    }

    const offlineNow = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
    const effectiveModel: FrostModelId = offlineNow ? 'sub-zero-0.5' : selectedModel;
    if (offlineNow && selectedModel !== 'sub-zero-0.5') {
      previousOnlineModelRef.current = selectedModel;
      autoSwitchedOfflineRef.current = true;
      setSelectedModel('sub-zero-0.5');
    }

    const targetCount = Math.min(Math.max(Math.round(Number(genCount) || 5), 1), maxQuestionsAllowed);
    setGenError(null);
    setGeneratingQuiz(true);

    const runOfflineQuizGeneration = async () => {
      await new Promise((r) => setTimeout(r, 380));
      const offlineQuiz = await generateSubZeroOfflineQuiz({
        prompt: genPrompt,
        sourceText: genSourceText,
        questionCount: targetCount,
        questionTypes: genTypes,
        difficulty: genDifficulty,
        defaultPoints: genPoints,
      });
      setGeneratedDraft(offlineQuiz);
      recordSubZeroOfflineUsage(false);
    };

    if (offlineNow) {
      try {
        await runOfflineQuizGeneration();
      } catch (err: any) {
        setGenError(err?.message || 'Failed to generate offline quiz questions.');
      } finally {
        setGeneratingQuiz(false);
      }
      return;
    }
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/frost/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          modelId: effectiveModel,
          prompt: genPrompt,
          sourceText: genSourceText,
          images: genImages,
          questionCount: targetCount,
          questionTypes: genTypes,
          difficulty: genDifficulty,
          defaultPoints: genPoints,
          userId,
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

      if (data.requestUsage) {
        setUsage((prev) => {
          const curModelUsage = prev[effectiveModel];
          const nextReqUsed = Math.max(curModelUsage?.usedRequestsToday || 0, Number(data.requestUsage.usedToday) || 0);
          const today = new Date().toISOString().slice(0, 10);
          try {
            const localKey = `fq_frost_usage_v2_${userId}_${today}`;
            const cur = JSON.parse(localStorage.getItem(localKey) || '{}');
            localStorage.setItem(
              localKey,
              JSON.stringify({
                ...cur,
                [effectiveModel]: {
                  usedToday: curModelUsage.usedToday,
                  usedRequestsToday: nextReqUsed,
                },
              })
            );
          } catch {}
          return {
            ...prev,
            [effectiveModel]: {
              ...curModelUsage,
              usedRequestsToday: nextReqUsed,
              dailyRequestLimit: data.requestUsage.dailyLimit ?? curModelUsage.dailyRequestLimit,
            },
          };
        });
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
                html: convertInlineMarkdownToHtml(o.text || o.html || `Option ${idx + 1}`),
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
          promptHtml: convertInlineMarkdownToHtml(raw.promptHtml || base.promptHtml),
          correctionHtml: convertInlineMarkdownToHtml(raw.correctionHtml || base.correctionHtml),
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
      if (isNetworkOfflineError(err)) {
        if (selectedModel !== 'sub-zero-0.5') {
          previousOnlineModelRef.current = selectedModel;
          autoSwitchedOfflineRef.current = true;
          setSelectedModel('sub-zero-0.5');
        }
        try {
          await runOfflineQuizGeneration();
          return;
        } catch (offlineErr: any) {
          setGenError(offlineErr?.message || 'Frost AI failed to generate questions.');
        }
      } else {
        setGenError(err?.message || 'Frost AI failed to generate questions.');
      }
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
      {/* Offline Banner & Model Status */}
      {!isOnline && (
        <div className="p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2.5">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>Sub Zero 0.5 · First Offline AI Active:</strong> You are offline. Sub Zero 0.5 is selected automatically for chat, math &amp; calculus (derivatives, integrals, limits, equations), function graphs, SVG diagrams, and quiz building right in your browser.
            </span>
          </div>
          {selectedModel !== 'sub-zero-0.5' && (
            <button
              type="button"
              onClick={() => setSelectedModel('sub-zero-0.5')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              Use Sub Zero 0.5
            </button>
          )}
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
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    <InfinityIcon className="w-3 h-3" />
                    Admin Unlimited
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md border ${
                      userPlan === 'pro'
                        ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30'
                        : userPlan === 'plus'
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
                        : 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-400/25'
                    }`}
                  >
                    <Crown className="w-3 h-3" />
                    {PLAN_LABELS[userPlan].name} Plan
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowPlanMatrix((v) => {
                      const next = !v;
                      if (next) {
                        setShowMemoryPanel(false);
                        setConfirmClearMemory(false);
                      }
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  {showPlanMatrix ? 'Hide Plan Limits' : 'View Plan Limits'}
                  {showPlanMatrix ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMemoryPanel((v) => {
                      const next = !v;
                      if (next) setShowPlanMatrix(false);
                      setConfirmClearMemory(false);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  title="Inspect messages and key facts Frost AI remembers, including deleted chats"
                >
                  <Brain className="w-3 h-3" />
                  Memory ({memoryEntries.length})
                  {showMemoryPanel ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sub Zero 0.5 is our first offline AI · Cool 2.0 leads daily solutions · {PLAN_LABELS[userPlan].summary}
              </p>
            </div>
          </div>

          <div className="fq-frost-soft grid grid-cols-2 lg:inline-flex items-center gap-1 p-1 rounded-xl w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'chat'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Frost Chat &amp; Daily Solutions</span>
              <span className="sm:hidden">Frost Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('quiz_generator')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'quiz_generator'
                  ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileQuestion className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">AI Quiz Creator (Up to 60 Qs)</span>
              <span className="sm:hidden">Quiz Creator</span>
            </button>
          </div>
        </div>

        {/* Plan Comparison Matrix */}
        {showPlanMatrix && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/55 dark:bg-slate-950/45 p-3.5 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 px-3 font-medium">Free</th>
                  <th className="py-2 px-3 font-medium">Plus</th>
                  <th className="py-2 px-3 font-medium">Pro (5× Free)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/60 font-mono text-[11px]">
                {ORDERED_MODEL_IDS.map((id) => {
                  const def = FROST_MODEL_DEFINITIONS[id];
                  const f = PLAN_MODEL_QUOTAS.free[id];
                  const pl = PLAN_MODEL_QUOTAS.plus[id];
                  const pr = PLAN_MODEL_QUOTAS.pro[id];
                  return (
                    <tr key={id}>
                      <td className="py-2 pr-3 font-sans font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {def.name}
                        {id === 'sub-zero-0.5' && (
                          <span className="ml-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            · First Offline AI
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {f.dailyRequestLimit} req/d · {f.dailyImageLimit} img/d · {f.maxQuizQuestions} Qs
                      </td>
                      <td className="py-2 px-3 text-sky-700 dark:text-sky-300">
                        {pl.dailyRequestLimit} req/d · {pl.dailyImageLimit} img/d · {pl.maxQuizQuestions} Qs
                      </td>
                      <td className="py-2 px-3 text-violet-700 dark:text-violet-300 font-semibold">
                        {pr.dailyRequestLimit} req/d · {pr.dailyImageLimit} img/d · {pr.maxQuizQuestions} Qs
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Persistent AI Memory Panel */}
        {showMemoryPanel && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/55 dark:bg-slate-950/45 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <Brain className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  Frost AI Memory
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tracks your messages and key details — even after you delete a chat or message.
                </p>
              </div>
              {memoryEntries.length > 0 && onClearAllMemory && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {confirmClearMemory ? (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmClearMemory(false);
                          setMemorySearch('');
                          await Promise.resolve(onClearAllMemory()).catch(() => {});
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors"
                      >
                        Confirm Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearMemory(false)}
                        className="px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearMemory(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 border border-red-500/20 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear All
                    </button>
                  )}
                </div>
              )}
            </div>

            {memoryEntries.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={memorySearch}
                  onChange={(e) => setMemorySearch(e.target.value)}
                  placeholder="Search remembered details or messages..."
                  aria-label="Search Frost AI memory"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/35"
                />
                {memorySearch && (
                  <button
                    type="button"
                    onClick={() => setMemorySearch('')}
                    aria-label="Clear memory search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {memoryEntries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                No tracked memories yet. Messages you send in Frost Chat are saved here automatically.
              </p>
            ) : filteredMemories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                No memories match &ldquo;{memorySearch.trim()}&rdquo;.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {filteredMemories.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2 flex items-start justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                        <span
                          className={
                            entry.kind === 'fact'
                              ? 'font-semibold text-indigo-700 dark:text-indigo-300'
                              : 'font-medium text-slate-500 dark:text-slate-400'
                          }
                        >
                          {entry.kind === 'fact' ? 'Fact' : 'Message'}
                        </span>
                        {entry.sourceDeleted && (
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            · Deleted
                          </span>
                        )}
                        <span className="font-mono text-slate-400">
                          {entry.createdAt.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 break-words leading-snug">
                        {entry.text}
                      </p>
                    </div>
                    {onRemoveMemoryEntry && (
                      <button
                        type="button"
                        onClick={() => {
                          Promise.resolve(onRemoveMemoryEntry(entry.id)).catch(() => {});
                        }}
                        title="Forget this memory"
                        aria-label="Forget this memory"
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4 Frost AI Models (Sub Zero 0.5 moves first automatically when offline) */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-3">
          {displayModelIds.map((id) => {
            const m = FROST_MODEL_DEFINITIONS[id];
            const active = selectedModel === id;
            const modelUse = usage[id];
            const modelUnlimited = isAdmin || Boolean(modelUse?.unlimited) || modelUse?.dailyRequestLimit === -1;
            const isSubZero = id === 'sub-zero-0.5';
            const unavailableOffline = !isOnline && !isSubZero;
            return (
              <button
                key={id}
                type="button"
                disabled={unavailableOffline}
                title={
                  unavailableOffline
                    ? `${m.name} requires an internet connection. Sub Zero 0.5 is active offline.`
                    : m.tagline
                }
                onClick={() => {
                  autoSwitchedOfflineRef.current = false;
                  if (isOnline) {
                    previousOnlineModelRef.current = id;
                  }
                  setSelectedModel(id);
                }}
                className={`text-left p-2.5 sm:p-3.5 rounded-xl border transition-all space-y-1 sm:space-y-1.5 min-w-0 ${
                  unavailableOffline
                    ? 'opacity-60 cursor-not-allowed border-slate-200/70 dark:border-slate-800/60 bg-white/30 dark:bg-slate-950/20'
                    : active
                    ? isSubZero && !isOnline
                      ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/45 ring-1 ring-emerald-500/35 shadow-xs'
                      : 'border-sky-500/80 bg-sky-50/75 dark:bg-sky-950/45 ring-1 ring-sky-500/25 shadow-xs'
                    : isSubZero && !isOnline
                    ? 'border-emerald-300/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200/80 dark:border-slate-800/70 bg-white/45 dark:bg-slate-950/35 hover:bg-white/75 dark:hover:bg-slate-900/60'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {m.name}
                    </span>
                    {isSubZero ? (
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 inline-flex items-center gap-0.5 whitespace-nowrap">
                        <Zap className="w-2.5 h-2.5" />
                        <span className="hidden sm:inline">1st Offline</span>
                        <span className="sm:hidden">Offline</span>
                      </span>
                    ) : unavailableOffline ? (
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
                        Online only
                      </span>
                    ) : m.badge ? (
                      <span className="hidden sm:inline text-[10px] font-semibold text-sky-700 dark:text-sky-300 shrink-0 whitespace-nowrap">
                        · {m.badge}
                      </span>
                    ) : null}
                  </div>
                  {unavailableOffline ? (
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">Paused</span>
                  ) : modelUnlimited ? (
                    <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      <InfinityIcon className="w-3 h-3" />
                      Unlimited
                    </span>
                  ) : (
                    modelUse && (
                      <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {modelUse.usedRequestsToday}/{modelUse.dailyRequestLimit} req
                      </span>
                    )
                  )}
                </div>
                <p className="hidden sm:line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{m.summary}</p>
                <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  <span className="truncate">
                    {isSubZero && !isOnline
                      ? 'Active · No internet needed'
                      : `Up to ${modelUse?.maxQuizQuestions ?? 60} Qs`}
                  </span>
                  <span className="shrink-0 hidden sm:inline">
                    {modelUnlimited
                      ? '∞ imgs/day'
                      : `${modelUse?.usedToday ?? 0}/${modelUse?.dailyLimit ?? 10} imgs`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* MODE 1: CHAT & DAILY LIFE ASSISTANT WITH HISTORY */}
      {mode === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* History Sidebar (Desktop always visible; Mobile collapsible drawer) */}
          <div className={`lg:col-span-3 fq-frost rounded-2xl overflow-hidden ${mobileHistoryOpen ? 'block' : 'hidden lg:block'}`}>
            <div className="p-3.5 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Frost AI History ({threads.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    setChatError(null);
                    try {
                      await onCreateThread(selectedModel);
                      setMobileHistoryOpen(false);
                    } catch (err: any) {
                      setChatError(err?.message || 'Unable to start a new conversation.');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Chat
                </button>
                <button
                  type="button"
                  onClick={() => setMobileHistoryOpen(false)}
                  aria-label="Close chat history"
                  className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-200/50 dark:divide-slate-800/60 max-h-60 lg:max-h-[540px] overflow-y-auto">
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
                      onClick={() => {
                        onSelectThread(t.id);
                        setMobileHistoryOpen(false);
                      }}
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
                        className="p-1.5 text-slate-400 hover:text-red-600 shrink-0"
                        title="Delete chat (AI still remembers your messages)"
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
          <div className="lg:col-span-9 fq-frost rounded-2xl flex flex-col h-[calc(100dvh-310px)] min-h-[420px] max-h-[680px] lg:h-[620px] overflow-hidden min-w-0">
            {/* Mobile Compact Thread Bar */}
            <div className="lg:hidden px-3 py-2 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between gap-2 bg-white/40 dark:bg-slate-950/35">
              <button
                type="button"
                onClick={() => setMobileHistoryOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg truncate max-w-[68%]"
              >
                <History className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="truncate">
                  {mobileHistoryOpen ? 'Hide History' : `History (${threads.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  setChatError(null);
                  try {
                    await onCreateThread(selectedModel);
                    setMobileHistoryOpen(false);
                  } catch (err: any) {
                    setChatError(err?.message || 'Unable to start a new conversation.');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-5">
              {!activeThread || activeThread.messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                      selectedModel === 'sub-zero-0.5' && !isOnline
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    {selectedModel === 'sub-zero-0.5' && !isOnline ? (
                      <Zap className="w-6 h-6" />
                    ) : (
                      <Snowflake className="w-6 h-6" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {selectedModel === 'sub-zero-0.5' && !isOnline
                        ? 'Sub Zero 0.5 · First Offline AI'
                        : `Ask Frost AI (${currentModelSpec.name})`}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {selectedModel === 'sub-zero-0.5' && !isOnline
                        ? 'Running locally in your browser with no internet required — solve algebra & calculus (derivatives, integrals, limits, Taylor series), plot functions, generate diagrams, and build quizzes offline.'
                        : `${currentModelSpec.tagline} — get step-by-step daily solutions, study breakdowns, code fixes, image analysis, and custom diagrams.`}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full pt-2">
                    {(selectedModel === 'sub-zero-0.5' && !isOnline
                      ? [
                          'Differentiate 3x^3 - 5x^2 + sin(2x)',
                          'Integrate x * e^x dx',
                          'Find limit of (1 - cos(x)) / x^2 as x -> 0',
                          'Integrate x^2 from 0 to 3',
                        ]
                      : [
                          'Build a focused 7-day study & daily routine schedule',
                          'Solve 3x^2 - 12x + 9 = 0 step-by-step with the quadratic formula',
                          'Balance the chemical equation: Fe + O2 -> Fe2O3',
                          'Create an illustration of the water cycle',
                        ]
                    ).map((sample) => (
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
                      className={`max-w-[92%] sm:max-w-[85%] min-w-0 rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 space-y-2 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                          : 'fq-frost-soft text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px] opacity-75">
                        <span>{m.role === 'user' ? 'You' : `Frost AI · ${m.modelId}`}</span>
                        <div className="flex items-center gap-1">
                          {m.role !== 'user' && m.text && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(m.text).then(() => {
                                  setCopiedMsgId(m.id);
                                  setTimeout(() => setCopiedMsgId((prev) => (prev === m.id ? null : prev)), 1500);
                                }).catch(() => {});
                              }}
                              title="Copy response"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                            >
                              {copiedMsgId === m.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  <span className="text-[10px]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span className="text-[10px]">Copy</span>
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => handleDeleteSingleMessage(m)}
                            title={
                              m.role === 'user'
                                ? 'Delete message (AI still remembers what you said)'
                                : 'Delete message'
                            }
                            aria-label="Delete message"
                            className={`inline-flex items-center p-1 rounded transition-colors disabled:opacity-40 ${
                              m.role === 'user'
                                ? 'hover:bg-white/15'
                                : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60 hover:text-red-600 dark:hover:text-red-400'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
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
                      <FrostMarkdown text={m.text} isUser={m.role === 'user'} />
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
              className="p-2.5 sm:p-4 border-t border-slate-200/60 dark:border-slate-800/70 space-y-2.5 bg-white/45 dark:bg-slate-950/45"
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

                <button
                  type="button"
                  title="Insert LaTeX equation ($...$)"
                  onClick={() =>
                    setPromptInput((prev) =>
                      prev ? `${prev}${prev.endsWith(' ') ? '' : ' '}$ $` : '$ $'
                    )
                  }
                  className="min-h-[42px] min-w-[42px] flex items-center justify-center p-2.5 text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70 rounded-xl shrink-0 transition-colors"
                >
                  <Sigma className="w-4 h-4" />
                </button>

                {(currentModelSpec.canGenerateImages || isAdmin || currentUsage?.unlimited) && (
                  <button
                    type="button"
                    onClick={() => setCreateImageToggle(!createImageToggle)}
                    className={`min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                      createImageToggle
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white/75 dark:bg-slate-900/65 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Create Image</span>
                    <span className="sm:hidden">Image</span>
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
                      : !isOnline && selectedModel === 'sub-zero-0.5'
                      ? `Message Sub Zero 0.5 (Offline Engine)... (equations, daily tasks, study plan)`
                      : `Message Frost AI (${currentModelSpec.name})...`
                  }
                  className="order-first sm:order-none w-full sm:w-auto sm:flex-1 px-3.5 py-2.5 text-sm bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />

                <button
                  type="submit"
                  disabled={sending || (!isOnline && selectedModel !== 'sub-zero-0.5')}
                  className="ml-auto sm:ml-0 min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Thinking...' : !isOnline && selectedModel === 'sub-zero-0.5' ? 'Send (Offline)' : 'Send'}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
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

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Questions (max {maxQuestionsAllowed})
                    </label>
                    {selectedModel !== 'cool-2.0' && maxQuestionsAllowed < 60 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedModel('cool-2.0');
                          setGenCount(60);
                        }}
                        className="text-[10px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        Use Cool 2.0 (60)
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={maxQuestionsAllowed}
                    value={genCount}
                    onChange={(e) =>
                      setGenCount(Math.min(Math.max(Number(e.target.value) || 1, 1), maxQuestionsAllowed))
                    }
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

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Quick count:</span>
                {[5, 15, 30, 45, 60].map((preset) => {
                  const allowed = preset <= maxQuestionsAllowed;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={!allowed}
                      onClick={() => setGenCount(preset)}
                      className={`px-2.5 py-1 text-[11px] font-mono rounded-lg border transition-colors ${
                        genCount === preset
                          ? 'bg-sky-600 text-white border-sky-600'
                          : allowed
                          ? 'bg-white/70 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70 hover:border-sky-400'
                          : 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-900/30 text-slate-400 border-slate-200/50 dark:border-slate-800/50'
                      }`}
                    >
                      {preset} Qs
                    </button>
                  );
                })}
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
              disabled={generatingQuiz || (!isOnline && selectedModel !== 'sub-zero-0.5')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50 shadow-sm shadow-sky-600/20"
            >
              <Sparkles className="w-4 h-4" />
              {generatingQuiz
                ? `${currentModelSpec.name} is generating ${genCount} questions...`
                : !isOnline && selectedModel === 'sub-zero-0.5'
                ? `Generate ${genCount} Questions (Offline Sub Zero 0.5)`
                : `Generate ${genCount} Quiz Questions`}
            </button>
          </form>

          {/* Preview Generated Questions */}
          <div className="lg:col-span-6 fq-frost rounded-2xl p-4 sm:p-6 space-y-4">
            {generatingQuiz ? (
              <div className="py-20 text-center space-y-3">
                <div className="w-8 h-8 mx-auto rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {currentModelSpec.name} is thinking and drafting {genCount} quiz questions...
                </p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {genCount > 25
                    ? 'Running parallel concept + applied question batches so all questions complete reliably.'
                    : 'Analyzing prompt, text notes, and attached images to engineer structured questions.'}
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
                  <div className="flex flex-wrap items-center gap-2">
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
                      <div
                        className="fq-rich-content text-sm font-medium text-slate-900 dark:text-white"
                        dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.promptHtml) }}
                      />
                      {q.options.length > 0 && (
                        <ul className="space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300 list-disc">
                          {q.options.map((o) => (
                            <li key={o.id} className={o.isCorrect ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}>
                              <span
                                className="fq-rich-content inline"
                                dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(o.html) }}
                              />{' '}
                              {o.isCorrect ? '(Correct)' : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                      {q.acceptedAnswers && q.acceptedAnswers.length > 0 && (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">
                          Expected: {q.acceptedAnswers.join(', ')}
                        </div>
                      )}
                      {q.correctionHtml && (
                        <div
                          className="fq-rich-content text-xs text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200/60 dark:border-slate-800/60"
                          dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.correctionHtml) }}
                        />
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
