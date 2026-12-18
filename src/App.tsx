import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AppStyle,
  FrostChatThread,
  FrostMemoryEntry,
  FrostModelId,
  LiveProctorSession,
  QuizDocument,
  QuizQuestion,
  SubmissionDocument,
  UserPlan,
  UserProfileRecord,
} from './types';
import { DEFAULT_QUIZ_CONFIG, TOTAL_CONFIG_COUNT } from './data/quizConfigs';
import {
  APP_STYLES,
  APP_STYLE_STORAGE_KEY,
  getAppStyleOption,
  normalizeAppStyle,
} from './data/appStyles';
import { normalizeUserPlan, PLAN_LABELS } from './data/frostPlans';
import { createDefaultQuestion } from './data/questionTypes';
import {
  estimateJsonByteSize,
  generateSafeId,
  restoreFromFirestore,
  sanitizeForFirestore,
  sanitizeSlugId,
  sha256Hex,
  slugifyTitle,
} from './utils/sanitize';
import {
  archiveThreadMessagesToMemory,
  FROST_MEMORY_DOC_ID,
  markMessageDeletedInMemory,
  mergeMemoryEntries,
  recordUserMessageToMemory,
  sanitizeMemoryForFirestore,
  TrackMemoryMessageInput,
} from './utils/frostMemory';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthView } from './components/AuthView';
import { QuizBuilderView } from './components/QuizBuilderView';
import { FrostAIView } from './components/FrostAIView';
import { ExamRunnerView } from './components/ExamRunnerView';
import { LiveProctoringView } from './components/LiveProctoringView';
import { AnalyticsView } from './components/AnalyticsView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { FrostLogo } from './components/FrostLogo';
import { AppStyleIcon, ThemeStylePicker } from './components/ThemeStylePicker';
import { AmbientThemeBackdrop } from './components/AmbientThemeBackdrop';
import { checkActiveInternet, useOnlineStatus } from './hooks/useOnlineStatus';
import {
  flushPendingSubmissions,
  getCachedPublicQuiz,
  getPendingSubmissions,
  PENDING_SUBMISSIONS_EVENT,
  removeCachedPublicQuiz,
  removePendingSubmission,
  saveCachedPublicQuiz,
  saveCachedQuizzesBulk,
} from './utils/offlineQuizSync';
import {
  LayoutDashboard,
  FileText,
  Plus,
  Sparkles,
  Eye,
  BarChart3,
  LogOut,
  Sun,
  Moon,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Sliders,
  ShieldCheck,
  Menu,
  X,
  Wifi,
  WifiOff,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';

const ADMIN_EMAIL = 'mikelads14@gmail.com';

type WorkspaceTab = 'dashboard' | 'quizzes' | 'builder' | 'frost_ai' | 'proctoring' | 'analytics' | 'admin';

interface PendingQuizOp {
  quizId: string;
  type: 'upsert' | 'delete';
  quiz?: QuizDocument;
  updatedAt: number;
}

function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg =
    err instanceof Error
      ? `${err.message} ${(err as { code?: string }).code || ''}`
      : String(err || '');
  return /offline|unavailable|network|failed to get|client is offline|err_internet|fetch|deadline-exceeded|aborted|cancelled|timed out|load failed|could not reach|transport/i.test(msg);
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const t = new Date(val).getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof val === 'object') {
    const obj = val as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      const t = obj.toDate().getTime();
      return Number.isFinite(t) ? t : 0;
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  return 0;
}

function mergeQuizzesWithPending(remote: QuizDocument[], pending: PendingQuizOp[]): QuizDocument[] {
  if (pending.length === 0) return remote;
  const map = new Map<string, QuizDocument>();
  remote.forEach((q) => map.set(q.id, q));
  for (const op of pending) {
    if (op.type === 'delete') {
      map.delete(op.quizId);
    } else if (op.type === 'upsert' && op.quiz) {
      map.set(op.quizId, op.quiz);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const ta = toMs(b.updatedAt || b.createdAt);
    const tb = toMs(a.updatedAt || a.createdAt);
    return ta - tb;
  });
}

function getIncomingQuizCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const qParam = params.get('q') || params.get('take') || params.get('assessment');
  if (qParam) return qParam;
  const pathMatch = window.location.pathname.match(/^\/(?:q|take)\/([^/]+)/);
  return pathMatch ? decodeURIComponent(pathMatch[1]) : null;
}

function buildStarterQuiz(ownerId: string, withSampleQuestions: boolean): QuizDocument {
  const id = generateSafeId('quiz');
  const shortCode = Math.random().toString(36).slice(2, 8);
  const title = withSampleQuestions ? 'General Science & Logic Assessment' : 'Untitled Quiz';
  const questions: QuizQuestion[] = withSampleQuestions
    ? [
        {
          ...createDefaultQuestion('multiple_choice', 2),
          promptHtml: '<p>What is the chemical formula of water (H<sub>2</sub>O) when frozen into ice?</p>',
          correctionHtml: '<p>Ice is solid water, retaining the exact molecular formula H<sub>2</sub>O.</p>',
          options: [
            { id: generateSafeId('opt'), html: 'H<sub>2</sub>O', isCorrect: true, points: 2 },
            { id: generateSafeId('opt'), html: 'H<sub>2</sub>O<sub>2</sub>', isCorrect: false, points: 0 },
            { id: generateSafeId('opt'), html: 'CO<sub>2</sub>', isCorrect: false, points: 0 },
            { id: generateSafeId('opt'), html: 'O<sub>3</sub>', isCorrect: false, points: 0 },
          ],
        },
        {
          ...createDefaultQuestion('multiple_select', 2),
          promptHtml: '<p>Select <b>all</b> prime numbers from the list below (partial credit enabled per option).</p>',
          correctionHtml: '<p>2 and 7 are prime numbers; 4 and 9 are composite.</p>',
          options: [
            { id: generateSafeId('opt'), html: '2', isCorrect: true, points: 1 },
            { id: generateSafeId('opt'), html: '7', isCorrect: true, points: 1 },
            { id: generateSafeId('opt'), html: '4', isCorrect: false, points: 0 },
            { id: generateSafeId('opt'), html: '9', isCorrect: false, points: 0 },
          ],
        },
        {
          ...createDefaultQuestion('math_equation', 2.5),
          promptHtml: '<p>Solve for positive x: x<sup>2</sup> = 25</p>',
          correctionHtml: '<p>Taking the positive square root of 25 yields x = 5.</p>',
          acceptedAnswers: ['5', 'x=5'],
        },
      ]
    : [createDefaultQuestion('multiple_choice', 2)];

  const totalPoints = Number(questions.reduce((s, q) => s + (Number(q.points) || 0), 0).toFixed(2));
  const safeLongSlug = sanitizeSlugId(`${slugifyTitle(title)}-${shortCode}`, `${id}-${shortCode}`, 160);
  return {
    id,
    ownerId,
    title,
    description: withSampleQuestions
      ? 'Starter proctored assessment demonstrating rich text formulas, partial grading, and decimal scoring.'
      : '',
    shortCode,
    longSlug: safeLongSlug,
    status: 'published',
    questions,
    config: { ...DEFAULT_QUIZ_CONFIG },
    totalPoints,
    submissionCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function isFirestoreNotFoundError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return code === 'not-found' || /no document to update/i.test(msg);
}

function prepareQuizForSave(quizToSave: QuizDocument, ownerId: string) {
  const safeId = sanitizeSlugId(quizToSave.id, generateSafeId('quiz'), 128);
  const cleanTitle = (quizToSave.title || '').trim().slice(0, 240) || 'Untitled Quiz';
  const cleanDescription = String(quizToSave.description || '').slice(0, 4000);
  const safeShortCode = sanitizeSlugId(
    quizToSave.shortCode,
    sanitizeSlugId(safeId.slice(-8), 'quiz01', 32),
    32
  );
  const safeLongSlug = sanitizeSlugId(
    quizToSave.longSlug || `${slugifyTitle(cleanTitle)}-${safeShortCode}`,
    `${safeId}-${safeShortCode}`,
    160
  );
  const safeStatus: QuizDocument['status'] = ['draft', 'published', 'archived'].includes(
    quizToSave.status
  )
    ? quizToSave.status
    : 'published';

  const rawQuestions: QuizQuestion[] = Array.isArray(quizToSave.questions)
    ? quizToSave.questions.slice(0, 200).map((q) => {
        const pts = Number(q.points);
        return {
          ...q,
          id: sanitizeSlugId(q.id, generateSafeId('q'), 128),
          promptHtml: String(q.promptHtml ?? ''),
          correctionHtml: String(q.correctionHtml ?? ''),
          points: Number.isFinite(pts) && pts >= 0 ? pts : 0,
          required: Boolean(q.required),
          options: Array.isArray(q.options) ? q.options : [],
        };
      })
    : [];

  const totalPointsRaw = rawQuestions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
  const totalPoints = Number.isFinite(totalPointsRaw)
    ? Math.max(0, Number(totalPointsRaw.toFixed(2)))
    : 0;

  const cleanConfig = sanitizeForFirestore({
    ...DEFAULT_QUIZ_CONFIG,
    ...(quizToSave.config || {}),
    isPublished: safeStatus === 'published',
  });

  const cleanQuestionsForFirestore = sanitizeForFirestore(rawQuestions);
  const safeSubmissionCount = Math.max(0, Math.floor(Number(quizToSave.submissionCount) || 0));

  const cleanQuiz: QuizDocument = {
    ...quizToSave,
    id: safeId,
    ownerId,
    title: cleanTitle,
    description: cleanDescription,
    shortCode: safeShortCode,
    longSlug: safeLongSlug,
    status: safeStatus,
    questions: rawQuestions,
    config: {
      ...DEFAULT_QUIZ_CONFIG,
      ...(quizToSave.config || {}),
      isPublished: safeStatus === 'published',
    },
    totalPoints,
    submissionCount: safeSubmissionCount,
    updatedAt: new Date().toISOString(),
  };

  return {
    cleanQuiz,
    cleanQuestionsForFirestore,
    cleanConfig,
  };
}

function FrostQuizApp() {
  // Public quiz link runner state (works without requiring login!)
  const [publicLinkCode, setPublicLinkCode] = useState<string | null>(() =>
    getIncomingQuizCodeFromUrl()
  );
  const [publicQuiz, setPublicQuiz] = useState<QuizDocument | null>(null);
  const [publicLoading, setPublicLoading] = useState<boolean>(Boolean(publicLinkCode));
  const [publicError, setPublicError] = useState<string | null>(null);

  // Auth & Theme
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('fq_theme') === 'dark';
  });
  const [appStyle, setAppStyle] = useState<AppStyle>(() => {
    return normalizeAppStyle(localStorage.getItem(APP_STYLE_STORAGE_KEY));
  });
  const [mobileStyleMenuOpen, setMobileStyleMenuOpen] = useState(false);
  const [offlineAiOpen, setOfflineAiOpen] = useState(false);
  const [offlineGuestThreads, setOfflineGuestThreads] = useState<FrostChatThread[]>(() =>
    readLocalJson<FrostChatThread[]>('fq_offline_guest_chats_v1', [])
  );
  const [activeOfflineGuestThreadId, setActiveOfflineGuestThreadId] = useState<string | null>(null);
  const [offlineGuestMemory, setOfflineGuestMemory] = useState<FrostMemoryEntry[]>(() =>
    readLocalJson<FrostMemoryEntry[]>('fq_offline_guest_memory_v1', [])
  );
  const offlineGuestThreadsRef = useRef<FrostChatThread[]>([]);
  offlineGuestThreadsRef.current = offlineGuestThreads;

  // Workspace Data
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [quizzes, setQuizzes] = useState<QuizDocument[]>([]);
  const [editingQuiz, setEditingQuiz] = useState<QuizDocument | null>(null);
  const [previewExamQuiz, setPreviewExamQuiz] = useState<QuizDocument | null>(null);
  const [splitMonitorPreview, setSplitMonitorPreview] = useState<boolean>(false);
  const [submissions, setSubmissions] = useState<SubmissionDocument[]>([]);
  const [analyticsQuizId, setAnalyticsQuizId] = useState<string>('all');
  const [frostThreads, setFrostThreads] = useState<FrostChatThread[]>([]);
  const frostThreadsRef = useRef<FrostChatThread[]>([]);
  frostThreadsRef.current = frostThreads;
  const [activeFrostThreadId, setActiveFrostThreadId] = useState<string | null>(null);
  const [frostMemory, setFrostMemory] = useState<FrostMemoryEntry[]>([]);
  const frostMemoryRef = useRef<FrostMemoryEntry[]>([]);
  frostMemoryRef.current = frostMemory;
  const [liveSessions, setLiveSessions] = useState<LiveProctorSession[]>([]);
  const [adminAllChats, setAdminAllChats] = useState<FrostChatThread[]>([]);
  const [adminAllUsers, setAdminAllUsers] = useState<UserProfileRecord[]>([]);
  const [userPlan, setUserPlan] = useState<UserPlan>('free');
  const [userUnlimitedAi, setUserUnlimitedAi] = useState<boolean>(false);

  const isAdmin = Boolean(
    user?.email?.toLowerCase() === ADMIN_EMAIL && user?.emailVerified
  );

  // UI feedback & connectivity
  const isOnline = useOnlineStatus();
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [saveQuizStatus, setSaveQuizStatus] = useState<'idle' | 'saving' | 'saved' | 'offline' | 'error'>('idle');
  const [saveQuizError, setSaveQuizError] = useState<string | null>(null);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [pendingOpsCount, setPendingOpsCount] = useState(0);
  const [pendingSubsCount, setPendingSubsCount] = useState(() => getPendingSubmissions().length);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedQuizId, setCopiedQuizId] = useState<string | null>(null);

  const quizzesRef = useRef<QuizDocument[]>([]);
  quizzesRef.current = quizzes;
  const editingQuizRef = useRef<QuizDocument | null>(null);
  editingQuizRef.current = editingQuiz;
  const saveInFlightRef = useRef(false);
  const queuedSaveRef = useRef<{ quiz: QuizDocument; silent: boolean } | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncInFlightRef = useRef(false);
  const knownLiveSessionsRef = useRef<Map<string, LiveProctorSession>>(new Map());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    const flushPendingBuilderEditToOfflineQueue = () => {
      if (!autoSaveTimerRef.current || !editingQuizRef.current || !auth.currentUser) return;
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
      const uid = auth.currentUser.uid;
      const pendingOpsKey = `fq_pending_quiz_ops_${uid}`;
      const { cleanQuiz } = prepareQuizForSave(editingQuizRef.current, uid);
      const queue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []).filter(
        (op) => op.quizId !== cleanQuiz.id
      );
      queue.push({ quizId: cleanQuiz.id, type: 'upsert', quiz: cleanQuiz, updatedAt: Date.now() });
      writeLocalJson(pendingOpsKey, queue);
      setPendingOpsCount(queue.length);
    };
    window.addEventListener('offline', flushPendingBuilderEditToOfflineQueue);
    window.addEventListener('beforeunload', flushPendingBuilderEditToOfflineQueue);
    return () => {
      window.removeEventListener('offline', flushPendingBuilderEditToOfflineQueue);
      window.removeEventListener('beforeunload', flushPendingBuilderEditToOfflineQueue);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  // Apply dark mode class, visual style attribute, and browser theme-color
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.dataset.style = appStyle;
    localStorage.setItem('fq_theme', darkMode ? 'dark' : 'light');
    localStorage.setItem(APP_STYLE_STORAGE_KEY, appStyle);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const opt = getAppStyleOption(appStyle);
      meta.setAttribute('content', darkMode ? opt.themeColorDark : opt.themeColorLight);
    }
  }, [darkMode, appStyle]);

  // Listen for Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        const isAdminUser = Boolean(
          u.email?.toLowerCase() === ADMIN_EMAIL && u.emailVerified
        );
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        // Ensure private user profile doc exists in Firestore & sync admin privileges
        const profileRef = doc(db, 'users', u.uid);
        try {
          const snap = await getDoc(profileRef);
          if (!snap.exists()) {
            const safeDisplayName = (u.displayName || u.email?.split('@')[0] || 'Creator').trim().slice(0, 120) || 'Creator';
            const safeEmail = (u.email || 'user@example.com').trim().slice(0, 200) || 'user@example.com';
            const safePhotoUrl = (u.photoURL || '').slice(0, 500);
            await setDoc(profileRef, {
              uid: u.uid,
              displayName: safeDisplayName,
              email: safeEmail,
              photoURL: safePhotoUrl,
              preferredModel: 'cool-2.0',
              role: isAdminUser ? 'admin' : 'user',
              plan: 'free',
              unlimitedAi: isAdminUser,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingData = snap.data() || {};
            setUserPlan(normalizeUserPlan(existingData.plan));
            setUserUnlimitedAi(Boolean(isAdminUser || existingData.unlimitedAi));
            if (isAdminUser && (existingData.role !== 'admin' || existingData.unlimitedAi !== true)) {
              await updateDoc(profileRef, {
                role: 'admin',
                unlimitedAi: true,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          console.warn('Profile sync notice:', err);
        }
      } else {
        setAdminAllChats([]);
        setAdminAllUsers([]);
        setUserPlan('free');
        setUserUnlimitedAi(false);
      }
    });
    return unsub;
  }, []);

  // Live subscription to current user's plan & AI quota privileges
  useEffect(() => {
    if (!authReady || !user || !isOnline) return;
    const profileRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(
      profileRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() || {};
        setUserPlan(normalizeUserPlan(data.plan));
        setUserUnlimitedAi(Boolean(isAdmin || data.unlimitedAi));
      },
      () => {}
    );
    return unsub;
  }, [authReady, user, isOnline, isAdmin]);

  // Automatically sync server Gemini API key to Firestore /systemConfig/ai when Super Admin is online
  useEffect(() => {
    if (!authReady || !user || !isAdmin || !isOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/frost/ai-sync-key', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.configured && data?.geminiApiKey) {
          await setDoc(
            doc(db, 'systemConfig', 'ai'),
            {
              id: 'ai',
              geminiApiKey: String(data.geminiApiKey).trim(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch {
        // Non-blocking on static Netlify host where /api/frost/ai-sync-key is unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isAdmin, isOnline]);

  // Sync shortCode & longSlug to Firestore /quizLinks/{code} so links work permanently on Netlify
  const syncQuizLinksToFirestore = useCallback(async (qz: QuizDocument) => {
    if (!auth.currentUser) return;
    const codes = Array.from(new Set([qz.shortCode, qz.longSlug].filter(Boolean)));
    for (const code of codes) {
      if (!/^[a-zA-Z0-9_-]{1,160}$/.test(code)) continue;
      const linkRef = doc(db, 'quizLinks', code);
      try {
        if (qz.status === 'published') {
          const snap = await getDoc(linkRef);
          if (!snap.exists()) {
            await setDoc(linkRef, {
              code,
              quizId: qz.id,
              ownerId: qz.ownerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (snap.data()?.quizId !== qz.id && snap.data()?.ownerId === qz.ownerId) {
            await updateDoc(linkRef, {
              quizId: qz.id,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const snap = await getDoc(linkRef);
          if (snap.exists() && snap.data()?.ownerId === qz.ownerId) {
            await deleteDoc(linkRef);
          }
        }
      } catch {
        // Non-blocking link index sync
      }
    }
  }, []);

  // Resolve direct public quiz link (/?q=..., /q/..., /?take=..., /?assessment=...) via Firestore or offline cache
  useEffect(() => {
    if (!publicLinkCode) return;
    let cancelled = false;
    setPublicLoading(true);
    setPublicError(null);

    const params = new URLSearchParams(window.location.search);
    const assessmentHint = params.get('assessment');
    const directId = assessmentHint || publicLinkCode;

    const tryResolveFromOfflineCache = (): boolean => {
      const cached = getCachedPublicQuiz(publicLinkCode, assessmentHint);
      if (!cached || cancelled) return false;
      if (cached.config?.allowOfflineAccess === false) {
        setPublicError(
          'Offline access is disabled for this assessment. An active internet connection is required to start and finish it.'
        );
        setPublicLoading(false);
        return true;
      }
      setPublicQuiz(cached);
      setPublicLoading(false);
      return true;
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (!tryResolveFromOfflineCache() && !cancelled) {
        setPublicError(
          'You are currently offline and this assessment has not been cached on this device yet. Open this link once while online to enable offline access.'
        );
        setPublicLoading(false);
      }
      return;
    }

    (async () => {
      const acceptResolvedQuiz = (raw: QuizDocument, overrideId?: string) => {
        const qData = restoreFromFirestore(raw);
        const normalized: QuizDocument = {
          ...qData,
          ...(overrideId ? { id: overrideId } : {}),
          questions: Array.isArray(qData.questions) ? qData.questions : [],
          config: { ...DEFAULT_QUIZ_CONFIG, ...(qData.config || {}) },
        };
        if (normalized.config.allowOfflineAccess !== false) {
          saveCachedPublicQuiz(normalized);
        }
        if (!cancelled) {
          setPublicQuiz(normalized);
          setPublicLoading(false);
        }
      };

      try {
        // 1. Direct Firestore get by quizId (published quiz)
        if (/^[a-zA-Z0-9_-]{1,128}$/.test(directId)) {
          try {
            const directSnap = await getDoc(doc(db, 'quizzes', directId));
            if (!cancelled && directSnap.exists()) {
              acceptResolvedQuiz(directSnap.data() as QuizDocument, directSnap.id);
              return;
            }
          } catch {}
        }

        // 2. Persistent Firestore /quizLinks/{code} lookup (resolves shortCode & longSlug on Netlify)
        if (/^[a-zA-Z0-9_-]{1,160}$/.test(publicLinkCode)) {
          try {
            const linkSnap = await getDoc(doc(db, 'quizLinks', publicLinkCode));
            const targetQuizId = linkSnap.exists() ? String(linkSnap.data()?.quizId || '') : '';
            if (targetQuizId && /^[a-zA-Z0-9_-]{1,128}$/.test(targetQuizId)) {
              const quizSnap = await getDoc(doc(db, 'quizzes', targetQuizId));
              if (!cancelled && quizSnap.exists()) {
                acceptResolvedQuiz(quizSnap.data() as QuizDocument, quizSnap.id);
                return;
              }
            }
          } catch {}
        }

        // 3. Fallback: local Express registry if running in Node dev mode
        try {
          const res = await fetch(`/api/public/quiz/${encodeURIComponent(publicLinkCode)}`);
          if (res.ok) {
            const data = await res.json();
            if (!cancelled && data?.quiz) {
              acceptResolvedQuiz(data.quiz as QuizDocument);
              return;
            }
          }
        } catch {}

        // 4. Fallback to offline cache if connectivity dropped mid-request
        if (tryResolveFromOfflineCache()) return;

        if (!cancelled) {
          setPublicError(
            !navigator.onLine
              ? 'You are currently offline and this assessment has not been cached on this device yet. Open this link once while online to enable offline access.'
              : 'This quiz link could not be found or has been unpublished by its creator.'
          );
        }
      } catch {
        if (tryResolveFromOfflineCache()) return;
        if (!cancelled) {
          setPublicError(
            !navigator.onLine
              ? 'You are currently offline and this assessment has not been cached on this device yet. Open this link once while online to enable offline access.'
              : 'Unable to load this quiz link. Please ask the creator to verify it is published.'
          );
        }
      } finally {
        if (!cancelled) setPublicLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [publicLinkCode]);

  // Keep queued offline submission counter reactive across tabs/events
  useEffect(() => {
    const refreshPendingCount = () => {
      setPendingSubsCount(getPendingSubmissions().length);
    };
    window.addEventListener(PENDING_SUBMISSIONS_EVENT, refreshPendingCount);
    window.addEventListener('storage', refreshPendingCount);
    return () => {
      window.removeEventListener(PENDING_SUBMISSIONS_EVENT, refreshPendingCount);
      window.removeEventListener('storage', refreshPendingCount);
    };
  }, []);

  // Automatically flush queued offline submissions for unauthenticated public candidates when online.
  // Signed-in creators flush through syncPendingOfflineQuizzes so newly created offline quizzes sync first.
  useEffect(() => {
    if (!authReady || user || !isOnline) return;
    let cancelled = false;
    (async () => {
      const internetOk = await checkActiveInternet();
      if (!internetOk || cancelled) return;
      const { syncedCount } = await flushPendingSubmissions();
      if (!cancelled && syncedCount > 0) {
        showToast(
          `Synced ${syncedCount} offline exam submission${syncedCount === 1 ? '' : 's'} to cloud.`
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, isOnline, showToast]);

  // Refresh all submissions across the creator's quizzes (including queued offline items)
  const refreshSubmissions = useCallback(async (quizList: QuizDocument[], uid: string) => {
    const hasPendingQuizzes = readLocalJson<PendingQuizOp[]>(`fq_pending_quiz_ops_${uid}`, []).length > 0;
    if (!hasPendingQuizzes && (typeof navigator === 'undefined' || navigator.onLine)) {
      await flushPendingSubmissions();
    }
    const allSubs: SubmissionDocument[] = [];
    const seenIds = new Set<string>();
    for (const qz of quizList) {
      try {
        const sQuery = query(
          collection(db, `quizzes/${qz.id}/submissions`),
          where('quizOwnerId', '==', uid),
          limit(100)
        );
        const sSnap = await getDocs(sQuery);
        sSnap.docs.forEach((sd) => {
          seenIds.add(sd.id);
          allSubs.push({ ...restoreFromFirestore(sd.data() as SubmissionDocument), id: sd.id });
        });
      } catch (subErr) {
        console.warn('Sub load warning:', subErr);
      }
    }
    // Include any queued offline submissions for this owner not yet pushed
    for (const rec of getPendingSubmissions()) {
      if (rec.submission.quizOwnerId === uid && !seenIds.has(rec.submission.id)) {
        allSubs.push(restoreFromFirestore(rec.submission));
      }
    }
    allSubs.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
    setSubmissions(allSubs);
  }, []);

  // Load creator quizzes, submissions, and Frost AI chat history (with offline localStorage cache)
  const loadCreatorWorkspace = useCallback(async (uid: string) => {
    const quizCacheKey = `fq_quizzes_cache_${uid}`;
    const pendingOpsKey = `fq_pending_quiz_ops_${uid}`;
    const chatsCacheKey = `fq_chats_cache_${uid}`;
    const pendingOps = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []);
    setPendingOpsCount(pendingOps.length);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cachedQuizzes = mergeQuizzesWithPending(
        readLocalJson<QuizDocument[]>(quizCacheKey, []),
        pendingOps
      );
      const cachedChats = readLocalJson<FrostChatThread[]>(chatsCacheKey, []);
      setQuizzes(cachedQuizzes);
      saveCachedQuizzesBulk(cachedQuizzes.filter((q) => q.config?.allowOfflineAccess !== false));
      setFrostThreads(cachedChats);
      const cachedMemory = readLocalJson<FrostMemoryEntry[]>(`fq_frost_memory_v1_${uid}`, []);
      setFrostMemory(cachedMemory);
      if (cachedChats.length > 0) setActiveFrostThreadId((prev) => prev || cachedChats[0].id);
      await refreshSubmissions(cachedQuizzes, uid);
      return;
    }

    try {
      const qQuery = query(collection(db, 'quizzes'), where('ownerId', '==', uid), limit(60));
      const qSnap = await getDocs(qQuery);
      const remoteQuizzes: QuizDocument[] = qSnap.docs.map((d) => {
        const data = restoreFromFirestore(d.data() as QuizDocument);
        return {
          ...data,
          id: d.id,
          questions: Array.isArray(data.questions) ? data.questions : [],
          config: { ...DEFAULT_QUIZ_CONFIG, ...(data.config || {}) },
        };
      });
      const mergedQuizzes = mergeQuizzesWithPending(remoteQuizzes, pendingOps);
      setQuizzes(mergedQuizzes);
      writeLocalJson(quizCacheKey, mergedQuizzes);
      saveCachedQuizzesBulk(mergedQuizzes.filter((q) => q.config?.allowOfflineAccess !== false));

      // Ensure published quizzes have /quizLinks entries synced once per browser cache
      const linkCacheKey = `fq_synced_links_${uid}`;
      let syncedMap: Record<string, string> = {};
      try {
        syncedMap = JSON.parse(localStorage.getItem(linkCacheKey) || '{}');
      } catch {}
      for (const qz of mergedQuizzes) {
        const sig = `${qz.status}:${qz.shortCode}:${qz.longSlug}`;
        if (qz.status === 'published' && syncedMap[qz.id] !== sig) {
          syncQuizLinksToFirestore(qz);
          syncedMap[qz.id] = sig;
        }
      }
      try {
        localStorage.setItem(linkCacheKey, JSON.stringify(syncedMap));
      } catch {}

      await refreshSubmissions(mergedQuizzes, uid);

      // Load Frost AI chat history
      try {
        const chatQuery = query(
          collection(db, `users/${uid}/frostChats`),
          where('userId', '==', uid),
          limit(40)
        );
        const cSnap = await getDocs(chatQuery);
        const chats: FrostChatThread[] = cSnap.docs.map((cd) => ({
          ...(cd.data() as FrostChatThread),
          id: cd.id,
        }));
        setFrostThreads(chats);
        writeLocalJson(chatsCacheKey, chats);
        if (chats.length > 0) setActiveFrostThreadId((prev) => prev || chats[0].id);
      } catch (chatErr) {
        if (isOfflineOrNetworkError(chatErr)) {
          const cachedChats = readLocalJson<FrostChatThread[]>(chatsCacheKey, []);
          setFrostThreads(cachedChats);
        } else {
          handleFirestoreError(chatErr, OperationType.LIST, `users/${uid}/frostChats`);
        }
      }
      // Load persistent Frost AI memory (survives deleted chats and messages)
      const memCacheKey = `fq_frost_memory_v1_${uid}`;
      const memDirtyKey = `fq_frost_memory_dirty_v1_${uid}`;
      const localMem = readLocalJson<FrostMemoryEntry[]>(memCacheKey, []);
      try {
        const memRef = doc(db, 'users', uid, 'frostMemory', FROST_MEMORY_DOC_ID);
        const mSnap = await getDoc(memRef);
        const cloudMem: FrostMemoryEntry[] = mSnap.exists()
          ? (Array.isArray(mSnap.data()?.entries) ? (mSnap.data()?.entries as FrostMemoryEntry[]) : [])
          : [];
        const isDirty = (() => {
          try {
            return localStorage.getItem(memDirtyKey) === '1';
          } catch {
            return false;
          }
        })();
        const merged = isDirty ? localMem : mergeMemoryEntries(localMem, cloudMem);
        setFrostMemory(merged);
        writeLocalJson(memCacheKey, merged);
        if ((isDirty || merged.length > cloudMem.length) && (typeof navigator === 'undefined' || navigator.onLine)) {
          const cleanEntries = sanitizeMemoryForFirestore(merged);
          try {
            if (!mSnap.exists()) {
              await setDoc(memRef, {
                id: FROST_MEMORY_DOC_ID,
                userId: uid,
                entries: cleanEntries,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              await updateDoc(memRef, {
                entries: cleanEntries,
                updatedAt: serverTimestamp(),
              });
            }
            try {
              localStorage.removeItem(memDirtyKey);
            } catch {}
          } catch {
            // Keep local dirty flag for next reconnect sync
          }
        }
      } catch (memErr) {
        if (isOfflineOrNetworkError(memErr)) {
          setFrostMemory(localMem);
        } else {
          handleFirestoreError(memErr, OperationType.GET, `users/${uid}/frostMemory/${FROST_MEMORY_DOC_ID}`);
        }
      }
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        const cachedQuizzes = mergeQuizzesWithPending(
          readLocalJson<QuizDocument[]>(quizCacheKey, []),
          pendingOps
        );
        const cachedChats = readLocalJson<FrostChatThread[]>(chatsCacheKey, []);
        setQuizzes(cachedQuizzes);
        setFrostThreads(cachedChats);
        setFrostMemory(readLocalJson<FrostMemoryEntry[]>(`fq_frost_memory_v1_${uid}`, []));
      } else {
        handleFirestoreError(err, OperationType.LIST, 'quizzes');
      }
    }
  }, [refreshSubmissions, syncQuizLinksToFirestore]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setFrostMemory([]);
      return;
    }
    loadCreatorWorkspace(user.uid);
  }, [authReady, user, loadCreatorWorkspace]);

  const writeQuizDocumentToFirestore = useCallback(
    async (quizToSave: QuizDocument, ownerId: string) => {
      const prepared = prepareQuizForSave(quizToSave, ownerId);
      const { cleanQuiz, cleanQuestionsForFirestore, cleanConfig } = prepared;

      const sizeCheckPayload = {
        id: cleanQuiz.id,
        ownerId,
        title: cleanQuiz.title,
        description: cleanQuiz.description,
        shortCode: cleanQuiz.shortCode,
        longSlug: cleanQuiz.longSlug,
        status: cleanQuiz.status,
        questions: cleanQuestionsForFirestore,
        config: cleanConfig,
        totalPoints: cleanQuiz.totalPoints,
        submissionCount: cleanQuiz.submissionCount,
      };
      const approxBytes = estimateJsonByteSize(sizeCheckPayload);
      if (approxBytes > 960_000) {
        throw new Error(
          'Quiz exceeds the 1 MB cloud limit (reduce or remove oversized embedded images). Your edits remain saved locally.'
        );
      }

      const ref = doc(db, 'quizzes', cleanQuiz.id);
      let existingSnap;
      try {
        existingSnap = await getDoc(ref);
      } catch (getErr) {
        if (isOfflineOrNetworkError(getErr)) {
          throw getErr;
        }
        existingSnap = null;
      }

      const existingData = existingSnap?.exists() ? existingSnap.data() : null;
      const canUpdateExisting = Boolean(
        existingSnap?.exists() &&
          existingData?.ownerId === ownerId &&
          existingData?.createdAt &&
          typeof existingData?.submissionCount === 'number'
      );

      const writeFreshSetDoc = async () => {
        await setDoc(ref, {
          id: cleanQuiz.id,
          ownerId,
          title: cleanQuiz.title,
          description: cleanQuiz.description,
          shortCode: cleanQuiz.shortCode,
          longSlug: cleanQuiz.longSlug,
          status: cleanQuiz.status,
          questions: cleanQuestionsForFirestore,
          config: cleanConfig,
          totalPoints: cleanQuiz.totalPoints,
          submissionCount: cleanQuiz.submissionCount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      };

      if (canUpdateExisting) {
        try {
          await updateDoc(ref, {
            title: cleanQuiz.title,
            description: cleanQuiz.description,
            shortCode: cleanQuiz.shortCode,
            longSlug: cleanQuiz.longSlug,
            status: cleanQuiz.status,
            questions: cleanQuestionsForFirestore,
            config: cleanConfig,
            totalPoints: cleanQuiz.totalPoints,
            updatedAt: serverTimestamp(),
          });
        } catch (updateErr) {
          if (isFirestoreNotFoundError(updateErr)) {
            await writeFreshSetDoc();
          } else {
            throw updateErr;
          }
        }
      } else {
        await writeFreshSetDoc();
      }

      await syncQuizLinksToFirestore(cleanQuiz);
      return cleanQuiz;
    },
    [syncQuizLinksToFirestore]
  );

  // Flush queued offline quiz creations, edits, deletions, and pending submissions whenever internet returns
  const syncPendingOfflineQuizzes = useCallback(
    async (manualTrigger = false) => {
      if (!user || !isOnline || syncInFlightRef.current) return;
      const pendingOpsKey = `fq_pending_quiz_ops_${user.uid}`;
      const quizCacheKey = `fq_quizzes_cache_${user.uid}`;
      const queue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []);
      const pendingSubsBefore = getPendingSubmissions().length;
      if (queue.length === 0 && pendingSubsBefore === 0) {
        setPendingOpsCount(0);
        return;
      }

      syncInFlightRef.current = true;
      setSyncingOffline(true);

      try {
        // Confirm real internet & ensure Firebase Auth token is fresh before writing
        const internetOk = await checkActiveInternet();
        if (!internetOk) {
          if (manualTrigger) {
            showToast('Still offline — your changes remain safely queued locally.');
          }
          return;
        }

        try {
          await user.getIdToken();
        } catch {
          // Proceed cleanly; Firestore will reject if unauthenticated
        }

        const remaining: PendingQuizOp[] = [];
        let syncedCount = 0;
        let firstSyncError: string | null = null;

        for (let i = 0; i < queue.length; i++) {
          const op = queue[i];
          try {
            if (op.type === 'delete') {
              const docRef = doc(db, 'quizzes', op.quizId);
              const existing = await getDoc(docRef);
              if (existing.exists()) {
                await deleteDoc(docRef);
              }
              if (op.quiz) {
                const codes = Array.from(
                  new Set([op.quiz.shortCode, op.quiz.longSlug].filter(Boolean))
                );
                for (const code of codes) {
                  deleteDoc(doc(db, 'quizLinks', code)).catch(() => {});
                }
              }
              syncedCount++;
            } else if (op.type === 'upsert' && op.quiz) {
              const savedClean = await writeQuizDocumentToFirestore(op.quiz, user.uid);
              const nextList = quizzesRef.current.some((q) => q.id === savedClean.id)
                ? quizzesRef.current.map((q) => (q.id === savedClean.id ? savedClean : q))
                : [savedClean, ...quizzesRef.current];
              setQuizzes(nextList);
              if (savedClean.config?.allowOfflineAccess !== false) {
                saveCachedPublicQuiz(savedClean);
              } else {
                removeCachedPublicQuiz(savedClean.id);
              }
              syncedCount++;
            }
          } catch (err) {
            if (isOfflineOrNetworkError(err)) {
              remaining.push(op, ...queue.slice(i + 1));
              break;
            }
            remaining.push(op);
            if (!firstSyncError) {
              firstSyncError =
                err instanceof Error ? err.message : 'Unable to sync one or more quizzes.';
            }
          }
        }

        // Preserve any new local ops queued while sync was in progress
        const latestQueue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []);
        const processedIds = new Set(queue.map((op) => op.quizId));
        const newlyQueued = latestQueue.filter((op) => !processedIds.has(op.quizId));
        const finalQueue = [...remaining, ...newlyQueued];

        writeLocalJson(pendingOpsKey, finalQueue);
        writeLocalJson(quizCacheKey, quizzesRef.current);
        setPendingOpsCount(finalQueue.length);

        const { syncedCount: syncedSubs, firstError: firstSubError } =
          await flushPendingSubmissions((syncedSub) => {
            if (syncedSub.quizOwnerId === user.uid) {
              setSubmissions((prev) =>
                prev.some((s) => s.id === syncedSub.id) ? prev : [syncedSub, ...prev]
              );
            }
          });

        const totalSynced = syncedCount + syncedSubs;
        const issueMessage = firstSyncError || firstSubError || null;
        if (totalSynced > 0 && !issueMessage) {
          showToast(`Synced ${totalSynced} offline item${totalSynced === 1 ? '' : 's'} to cloud.`);
        } else if (totalSynced > 0 && issueMessage) {
          showToast(`Synced ${totalSynced} item(s). Remaining issue: ${issueMessage}`);
        } else if (issueMessage) {
          showToast(`Offline sync issue: ${issueMessage}`);
        }
      } finally {
        syncInFlightRef.current = false;
        setSyncingOffline(false);
      }
    },
    [user, isOnline, writeQuizDocumentToFirestore, showToast]
  );

  useEffect(() => {
    if (!authReady || !user || !isOnline) return;
    const timer = setTimeout(() => {
      void syncPendingOfflineQuizzes(false);
    }, 350);
    return () => clearTimeout(timer);
  }, [authReady, user, isOnline, syncPendingOfflineQuizzes]);

  // Admin Real-Time Subscription to ALL app chats and ALL user profiles
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setAdminAllChats([]);
      setAdminAllUsers([]);
      return;
    }

    const chatsQuery = query(collectionGroup(db, 'frostChats'), limit(150));
    const unsubChats = onSnapshot(
      chatsQuery,
      (snapshot) => {
        const list: FrostChatThread[] = snapshot.docs.map((d) => ({
          ...(d.data() as FrostChatThread),
          id: d.id,
        }));
        setAdminAllChats(list);
      },
      (err) => {
        console.warn('Admin all-chats listener warning:', err);
      }
    );

    const usersQuery = query(collection(db, 'users'), limit(100));
    const unsubUsers = onSnapshot(
      usersQuery,
      (snapshot) => {
        const usersList: UserProfileRecord[] = snapshot.docs.map((d) => ({
          ...(d.data() as UserProfileRecord),
          uid: d.id,
        }));
        setAdminAllUsers(usersList);
      },
      (err) => {
        console.warn('Admin users listener warning:', err);
      }
    );

    return () => {
      unsubChats();
      unsubUsers();
    };
  }, [authReady, user, isAdmin]);

  // Creator Live Proctoring Real-Time Firestore Subscription (works on Netlify without WebSockets)
  useEffect(() => {
    if (!authReady || !user) return;
    const cleanupLiveSessionArtifacts = async (sid: string) => {
      const signalIds = ['creator_face', 'candidate_face', 'creator_screen', 'candidate_screen'];
      await Promise.all(
        signalIds.map((sig) =>
          deleteDoc(doc(db, 'liveSessions', sid, 'rtcSignals', sig)).catch(() => {})
        )
      );
      deleteDoc(doc(db, 'liveSessions', sid)).catch(() => {});
    };

    const liveQuery = query(
      collection(db, 'liveSessions'),
      where('ownerId', '==', user.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      liveQuery,
      (snapshot) => {
        const now = Date.now();
        const active: LiveProctorSession[] = [];
        let sawNewSubmission = false;

        snapshot.docs.forEach((d) => {
          const data = d.data() as LiveProctorSession;
          const hbMs = toMs(data.lastHeartbeatAt || data.startedAt);
          const isStale = hbMs > 0 && now - hbMs > 3 * 60_000;

          if (data.status === 'submitted') {
            sawNewSubmission = true;
            knownLiveSessionsRef.current.delete(d.id);
            void cleanupLiveSessionArtifacts(d.id);
            return;
          }
          if (data.status === 'terminated' || isStale) {
            knownLiveSessionsRef.current.delete(d.id);
            void cleanupLiveSessionArtifacts(d.id);
            return;
          }
          active.push({ ...data, sessionId: d.id });
          knownLiveSessionsRef.current.set(d.id, data);
        });

        setLiveSessions(active);
        if (sawNewSubmission && quizzesRef.current.length > 0) {
          refreshSubmissions(quizzesRef.current, user.uid);
          showToast('A candidate just submitted their proctored exam.');
        }
      },
      (err) => {
        if (!isOfflineOrNetworkError(err)) {
          console.warn('Live proctoring listener warning:', err);
        }
      }
    );

    return unsub;
  }, [authReady, user, refreshSubmissions, showToast]);

  const upsertQuizLocally = useCallback(
    (cleanQuiz: QuizDocument, queueForSync: boolean, syncEditingState = false) => {
      if (!user) return;
      const quizCacheKey = `fq_quizzes_cache_${user.uid}`;
      const pendingOpsKey = `fq_pending_quiz_ops_${user.uid}`;
      const nextList = quizzesRef.current.some((q) => q.id === cleanQuiz.id)
        ? quizzesRef.current.map((q) => (q.id === cleanQuiz.id ? cleanQuiz : q))
        : [cleanQuiz, ...quizzesRef.current];
      setQuizzes(nextList);
      writeLocalJson(quizCacheKey, nextList);
      if (cleanQuiz.config?.allowOfflineAccess !== false) {
        saveCachedPublicQuiz(cleanQuiz);
      } else {
        removeCachedPublicQuiz(cleanQuiz.id);
      }
      if (syncEditingState && editingQuizRef.current?.id === cleanQuiz.id) {
        setEditingQuiz(cleanQuiz);
      }

      if (queueForSync) {
        const queue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []).filter(
          (op) => op.quizId !== cleanQuiz.id
        );
        queue.push({ quizId: cleanQuiz.id, type: 'upsert', quiz: cleanQuiz, updatedAt: Date.now() });
        writeLocalJson(pendingOpsKey, queue);
        setPendingOpsCount(queue.length);
      }
    },
    [user]
  );

  const handleSaveQuiz = useCallback(
    async (quizToSave: QuizDocument, options?: { silent?: boolean }) => {
      if (!user) return;
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      const silent = Boolean(options?.silent);

      // Serialize concurrent saves so newer edits are never overwritten by an older in-flight save
      if (saveInFlightRef.current) {
        queuedSaveRef.current = { quiz: quizToSave, silent };
        return;
      }

      saveInFlightRef.current = true;
      setSavingQuiz(true);
      setSaveQuizStatus('saving');
      setSaveQuizError(null);

      const path = 'quizzes';
      const pendingOpsKey = `fq_pending_quiz_ops_${user.uid}`;
      const { cleanQuiz } = prepareQuizForSave(quizToSave, user.uid);

      // Always persist locally first so user edits can never be lost
      upsertQuizLocally(cleanQuiz, false, !silent);

      const saveLocallyOffline = (toastMsg?: string) => {
        upsertQuizLocally(cleanQuiz, true, !silent);
        setSaveQuizStatus('offline');
        setSaveQuizError(null);
        if (!silent || toastMsg) {
          showToast(toastMsg || 'Saved locally offline. It will sync to cloud once you are back online.');
        }
      };

      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          saveLocallyOffline();
          return;
        }

        try {
          await writeQuizDocumentToFirestore(cleanQuiz, user.uid);

          // Only mark synced if no newer edit arrived while writing
          const queued = queuedSaveRef.current;
          if (!queued || queued.quiz.id !== cleanQuiz.id) {
            const remainingQueue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []).filter(
              (op) => op.quizId !== cleanQuiz.id
            );
            writeLocalJson(pendingOpsKey, remainingQueue);
            setPendingOpsCount(remainingQueue.length);
            setSaveQuizStatus('saved');
            setSaveQuizError(null);
            if (!silent) {
              showToast('Quiz saved and share link updated.');
            }
          }
        } catch (err) {
          if (isOfflineOrNetworkError(err)) {
            saveLocallyOffline();
          } else {
            // Preserve locally in sync queue even if cloud rejected it
            upsertQuizLocally(cleanQuiz, true);
            const rawMsg = err instanceof Error ? err.message : String(err || 'Failed to save quiz.');
            setSaveQuizStatus('error');
            setSaveQuizError(rawMsg);
            showToast(`Cloud save failed (kept locally): ${rawMsg}`);
            if (rawMsg.includes('1 MB cloud limit')) {
              return;
            }
            handleFirestoreError(err, OperationType.WRITE, `${path}/${cleanQuiz.id}`);
          }
        }
      } finally {
        saveInFlightRef.current = false;
        setSavingQuiz(false);
        const queued = queuedSaveRef.current;
        if (queued) {
          queuedSaveRef.current = null;
          void handleSaveQuiz(queued.quiz, { silent: queued.silent });
        }
      }
    },
    [user, upsertQuizLocally, writeQuizDocumentToFirestore, showToast]
  );

  // Quiz CRUD Operations
  const handleCreateNewQuiz = (withSample = false) => {
    if (!user) return;
    const fresh = buildStarterQuiz(user.uid, withSample);
    setSaveQuizError(null);
    setEditingQuiz(fresh);
    upsertQuizLocally(fresh, true);
    setActiveTab('builder');
    void handleSaveQuiz(fresh, { silent: true }).catch(() => {});
  };

  const handleBuilderQuizChange = useCallback(
    (next: QuizDocument) => {
      if (!user) return;
      const updated: QuizDocument = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      setEditingQuiz(updated);
      setSaveQuizError(null);

      const quizCacheKey = `fq_quizzes_cache_${user.uid}`;
      const nextList = quizzesRef.current.some((q) => q.id === updated.id)
        ? quizzesRef.current.map((q) => (q.id === updated.id ? updated : q))
        : [updated, ...quizzesRef.current];
      setQuizzes(nextList);
      writeLocalJson(quizCacheKey, nextList);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        upsertQuizLocally(updated, true);
        setSaveQuizStatus('offline');
        return;
      }

      setSaveQuizStatus('idle');
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = setTimeout(() => {
        autoSaveTimerRef.current = null;
        void handleSaveQuiz(updated, { silent: true }).catch(() => {});
      }, 1500);
    },
    [user, upsertQuizLocally, handleSaveQuiz]
  );

  const handleDeleteQuiz = async (quizId: string) => {
    const path = `quizzes/${quizId}`;
    const targetQuiz = quizzes.find((q) => q.id === quizId);

    const deleteLocallyOffline = () => {
      if (!user) return;
      const quizCacheKey = `fq_quizzes_cache_${user.uid}`;
      const pendingOpsKey = `fq_pending_quiz_ops_${user.uid}`;
      const nextList = quizzesRef.current.filter((q) => q.id !== quizId);
      setQuizzes(nextList);
      writeLocalJson(quizCacheKey, nextList);
      removeCachedPublicQuiz(quizId);
      setSubmissions((prev) => prev.filter((s) => s.quizId !== quizId));
      if (editingQuiz?.id === quizId) setEditingQuiz(null);
      if (analyticsQuizId === quizId) setAnalyticsQuizId('all');

      const queue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []).filter(
        (op) => op.quizId !== quizId
      );
      queue.push({ quizId, type: 'delete', quiz: targetQuiz, updatedAt: Date.now() });
      writeLocalJson(pendingOpsKey, queue);
      setPendingOpsCount(queue.length);
      showToast('Quiz removed locally. Deletion will sync when online.');
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      deleteLocallyOffline();
      return;
    }

    try {
      const quizDocRef = doc(db, 'quizzes', quizId);
      const existingSnap = await getDoc(quizDocRef);
      if (existingSnap.exists()) {
        await deleteDoc(quizDocRef);
      }
      if (targetQuiz) {
        const codes = Array.from(new Set([targetQuiz.shortCode, targetQuiz.longSlug].filter(Boolean)));
        for (const code of codes) {
          deleteDoc(doc(db, 'quizLinks', code)).catch(() => {});
        }
      }
      const nextList = quizzesRef.current.filter((q) => q.id !== quizId);
      setQuizzes(nextList);
      if (user) {
        writeLocalJson(`fq_quizzes_cache_${user.uid}`, nextList);
        const pendingOpsKey = `fq_pending_quiz_ops_${user.uid}`;
        const cleanedQueue = readLocalJson<PendingQuizOp[]>(pendingOpsKey, []).filter(
          (op) => op.quizId !== quizId
        );
        writeLocalJson(pendingOpsKey, cleanedQueue);
        setPendingOpsCount(cleanedQueue.length);
      }
      removeCachedPublicQuiz(quizId);
      setSubmissions((prev) => prev.filter((s) => s.quizId !== quizId));
      if (editingQuiz?.id === quizId) setEditingQuiz(null);
      if (analyticsQuizId === quizId) setAnalyticsQuizId('all');
      showToast('Quiz deleted.');
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        deleteLocallyOffline();
      } else {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
  };

  // Submission Grading & Deletion
  const handleUpdateSubmission = async (sub: SubmissionDocument) => {
    const path = `quizzes/${sub.quizId}/submissions/${sub.id}`;
    try {
      await updateDoc(doc(db, `quizzes/${sub.quizId}/submissions`, sub.id), {
        grades: sub.grades,
        score: sub.score,
        maxScore: sub.maxScore,
        percentage: sub.percentage,
        passed: sub.passed,
        gradingStatus: sub.gradingStatus,
        updatedAt: serverTimestamp(),
      });
      setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? sub : s)));
      showToast('Marks saved and updated in analytics.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteSubmission = async (quizId: string, submissionId: string) => {
    const path = `quizzes/${quizId}/submissions/${submissionId}`;
    const targetSub = submissions.find((s) => s.id === submissionId && s.quizId === quizId);
    removePendingSubmission(submissionId);
    try {
      await deleteDoc(doc(db, `quizzes/${quizId}/submissions`, submissionId));
      deleteDoc(doc(db, `quizzes/${quizId}/attemptReceipts`, submissionId)).catch(() => {});

      const emailLower = (targetSub?.candidateEmail || '').trim().toLowerCase();
      if (emailLower && user) {
        try {
          const emailHash = await sha256Hex(`${quizId}:${emailLower}`);
          const grantRef = doc(db, `quizzes/${quizId}/retakeGrants`, emailHash);
          const grantSnap = await getDoc(grantRef).catch(() => null);
          const grantedAtMs = Date.now();
          if (grantSnap?.exists()) {
            await updateDoc(grantRef, {
              grantedAtMs,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(grantRef, {
              id: emailHash,
              quizId,
              quizOwnerId: user.uid,
              grantedAtMs,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (grantErr) {
          console.warn('Retake grant sync notice:', grantErr);
        }

        try {
          const attemptKey = `fq_attempts_${quizId}_${emailLower}`;
          const attemptIdsKey = `fq_attempt_ids_${quizId}_${emailLower}`;
          const attemptLegacyAtKey = `fq_attempt_legacy_at_${quizId}_${emailLower}`;
          const rawIds = localStorage.getItem(attemptIdsKey);
          if (rawIds) {
            const parsed = JSON.parse(rawIds);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((x: any) => x?.id !== submissionId);
              localStorage.setItem(attemptIdsKey, JSON.stringify(filtered));
              localStorage.setItem(attemptKey, String(filtered.length));
            }
          } else {
            const prevCount = Number(localStorage.getItem(attemptKey) || '0');
            if (prevCount > 0) {
              localStorage.setItem(attemptKey, String(Math.max(0, prevCount - 1)));
            }
            localStorage.removeItem(attemptLegacyAtKey);
          }
        } catch {}
      }

      setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
      showToast('Response deleted — user now has access to retake the quiz.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Frost AI Chat Persistence (offline-resilient localStorage fallback)
  const handleCreateFrostThread = async (modelId: FrostModelId): Promise<FrostChatThread> => {
    if (!user) throw new Error('Sign in required');
    const chatsCacheKey = `fq_chats_cache_${user.uid}`;
    const safeEmail = (user.email || '').slice(0, 200);
    const safeDisplayName = (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120);
    const thread: FrostChatThread = {
      id: generateSafeId('chat'),
      userId: user.uid,
      userEmail: safeEmail,
      userDisplayName: safeDisplayName,
      title: 'New Frost AI Conversation',
      modelId,
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const commitLocal = () => {
      setFrostThreads((prev) => {
        const next = [thread, ...prev];
        writeLocalJson(chatsCacheKey, next);
        return next;
      });
      setActiveFrostThreadId(thread.id);
    };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      commitLocal();
      return thread;
    }
    try {
      await setDoc(doc(db, `users/${user.uid}/frostChats`, thread.id), {
        id: thread.id,
        userId: user.uid,
        userEmail: safeEmail,
        userDisplayName: safeDisplayName,
        title: thread.title,
        modelId: thread.modelId,
        messages: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      commitLocal();
      return thread;
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        commitLocal();
        return thread;
      }
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/frostChats/${thread.id}`);
    }
  };

  const handleSaveFrostThread = async (thread: FrostChatThread) => {
    if (!user) return;
    const chatsCacheKey = `fq_chats_cache_${user.uid}`;
    const safeEmail = (user.email || '').slice(0, 200);
    const safeDisplayName = (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120);
    const safeTitle = (thread.title || '').trim().slice(0, 200) || 'Frost AI Conversation';
    // Strip oversized inline images from Firestore history messages to stay well under 1MB limit
    const compactMessages = thread.messages.slice(-40).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text.slice(0, 12000),
      modelId: m.modelId,
      timestamp: m.timestamp,
      ...(m.generatedImage && m.generatedImage.length < 180_000
        ? { generatedImage: m.generatedImage }
        : {}),
    }));
    const savedThread: FrostChatThread = {
      ...thread,
      title: safeTitle,
      userEmail: safeEmail,
      userDisplayName: safeDisplayName,
      updatedAt: new Date().toISOString(),
    };
    const commitLocal = () => {
      setFrostThreads((prev) => {
        const next = prev.some((t) => t.id === thread.id)
          ? prev.map((t) => (t.id === thread.id ? savedThread : t))
          : [savedThread, ...prev];
        writeLocalJson(chatsCacheKey, next);
        return next;
      });
    };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      commitLocal();
      return;
    }
    const chatRef = doc(db, `users/${user.uid}/frostChats`, thread.id);
    try {
      const snap = await getDoc(chatRef);
      if (!snap.exists()) {
        await setDoc(chatRef, {
          id: thread.id,
          userId: user.uid,
          userEmail: safeEmail,
          userDisplayName: safeDisplayName,
          title: safeTitle,
          modelId: thread.modelId,
          messages: compactMessages,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(chatRef, {
          title: safeTitle,
          modelId: thread.modelId,
          messages: compactMessages,
          userEmail: safeEmail,
          userDisplayName: safeDisplayName,
          updatedAt: serverTimestamp(),
        });
      }
      commitLocal();
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        commitLocal();
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/frostChats/${thread.id}`);
      }
    }
  };

  const persistFrostMemory = useCallback(async (uid: string, nextEntries: FrostMemoryEntry[]) => {
    const memCacheKey = `fq_frost_memory_v1_${uid}`;
    const memDirtyKey = `fq_frost_memory_dirty_v1_${uid}`;
    frostMemoryRef.current = nextEntries;
    setFrostMemory(nextEntries);
    writeLocalJson(memCacheKey, nextEntries);

    const markDirty = () => {
      try {
        localStorage.setItem(memDirtyKey, '1');
      } catch {}
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      markDirty();
      return;
    }

    const memRef = doc(db, 'users', uid, 'frostMemory', FROST_MEMORY_DOC_ID);
    const cleanEntries = sanitizeMemoryForFirestore(nextEntries);
    try {
      const snap = await getDoc(memRef);
      if (!snap.exists()) {
        await setDoc(memRef, {
          id: FROST_MEMORY_DOC_ID,
          userId: uid,
          entries: cleanEntries,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(memRef, {
          entries: cleanEntries,
          updatedAt: serverTimestamp(),
        });
      }
      try {
        localStorage.removeItem(memDirtyKey);
      } catch {}
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        markDirty();
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/frostMemory/${FROST_MEMORY_DOC_ID}`);
      }
    }
  }, []);

  // Flush any offline-queued Frost AI memory changes when connectivity returns
  useEffect(() => {
    if (!authReady || !user || !isOnline) return;
    const memDirtyKey = `fq_frost_memory_dirty_v1_${user.uid}`;
    const isDirty = (() => {
      try {
        return localStorage.getItem(memDirtyKey) === '1';
      } catch {
        return false;
      }
    })();
    if (!isDirty) return;
    const localMem = readLocalJson<FrostMemoryEntry[]>(`fq_frost_memory_v1_${user.uid}`, frostMemoryRef.current);
    persistFrostMemory(user.uid, localMem).catch(() => {});
  }, [authReady, user, isOnline, persistFrostMemory]);

  const handleTrackMemoryMessage = async (input: TrackMemoryMessageInput) => {
    if (!user) return;
    const next = recordUserMessageToMemory(frostMemoryRef.current, input, generateSafeId);
    if (next === frostMemoryRef.current) return;
    await persistFrostMemory(user.uid, next);
  };

  const handleMarkMemoryDeleted = async (messageId: string, fallback?: TrackMemoryMessageInput) => {
    if (!user) return;
    const next = markMessageDeletedInMemory(frostMemoryRef.current, messageId, fallback, generateSafeId);
    await persistFrostMemory(user.uid, next);
  };

  const handleRemoveMemoryEntry = async (entryId: string) => {
    if (!user) return;
    const next = frostMemoryRef.current.filter((e) => e.id !== entryId);
    await persistFrostMemory(user.uid, next);
  };

  const handleClearAllMemory = async () => {
    if (!user) return;
    await persistFrostMemory(user.uid, []);
    showToast('Frost AI memory cleared.');
  };

  const handleDeleteFrostThread = async (chatId: string) => {
    if (!user) return;
    // Preserve every user message from this thread in persistent AI memory before deleting
    const targetThread = frostThreadsRef.current.find((t) => t.id === chatId);
    const preservedMemory = archiveThreadMessagesToMemory(
      frostMemoryRef.current,
      targetThread,
      chatId,
      generateSafeId
    );
    persistFrostMemory(user.uid, preservedMemory).catch(() => {});

    const chatsCacheKey = `fq_chats_cache_${user.uid}`;
    const commitLocal = () => {
      setFrostThreads((prev) => {
        const next = prev.filter((t) => t.id !== chatId);
        writeLocalJson(chatsCacheKey, next);
        return next;
      });
      if (activeFrostThreadId === chatId) setActiveFrostThreadId(null);
    };
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      commitLocal();
      return;
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/frostChats`, chatId));
      commitLocal();
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        commitLocal();
      } else {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/frostChats/${chatId}`);
      }
    }
  };

  const handleAdminDeleteAnyChat = async (targetUserId: string, chatId: string) => {
    if (!isAdmin) return;
    if (user && targetUserId === user.uid) {
      const targetThread = frostThreadsRef.current.find((t) => t.id === chatId);
      const preservedMemory = archiveThreadMessagesToMemory(
        frostMemoryRef.current,
        targetThread,
        chatId,
        generateSafeId
      );
      persistFrostMemory(user.uid, preservedMemory).catch(() => {});
    }
    try {
      await deleteDoc(doc(db, `users/${targetUserId}/frostChats`, chatId));
      setAdminAllChats((prev) => prev.filter((c) => !(c.userId === targetUserId && c.id === chatId)));
      if (user && targetUserId === user.uid) {
        setFrostThreads((prev) => prev.filter((t) => t.id !== chatId));
        if (activeFrostThreadId === chatId) setActiveFrostThreadId(null);
      }
      showToast('Chat thread removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${targetUserId}/frostChats/${chatId}`);
    }
  };

  const handleAdminUpdateUserPlan = async (
    targetUserId: string,
    nextPlan: UserPlan,
    nextUnlimitedAi?: boolean
  ) => {
    if (!isAdmin) return;
    const payload: Record<string, any> = {
      plan: nextPlan,
      updatedAt: serverTimestamp(),
    };
    if (typeof nextUnlimitedAi === 'boolean') {
      payload.unlimitedAi = nextUnlimitedAi;
    }
    try {
      await updateDoc(doc(db, 'users', targetUserId), payload);
      setAdminAllUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUserId
            ? {
                ...u,
                plan: nextPlan,
                ...(typeof nextUnlimitedAi === 'boolean' ? { unlimitedAi: nextUnlimitedAi } : {}),
              }
            : u
        )
      );
      showToast(`Updated account plan to ${PLAN_LABELS[nextPlan].name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUserId}`);
    }
  };

  const handleImportFrostQuestions = (
    title: string,
    description: string,
    questions: QuizQuestion[],
    createNew: boolean
  ) => {
    if (!user) return;
    let targetQuiz: QuizDocument;
    if (createNew || !editingQuiz) {
      const base = buildStarterQuiz(user.uid, false);
      const totalPoints = Number(questions.reduce((s, q) => s + (Number(q.points) || 0), 0).toFixed(2));
      targetQuiz = {
        ...base,
        title,
        description,
        longSlug: sanitizeSlugId(`${slugifyTitle(title)}-${base.shortCode}`, `${base.id}-${base.shortCode}`, 160),
        questions,
        totalPoints,
      };
    } else {
      const merged = [...editingQuiz.questions, ...questions];
      const totalPoints = Number(merged.reduce((s, q) => s + (Number(q.points) || 0), 0).toFixed(2));
      targetQuiz = {
        ...editingQuiz,
        questions: merged,
        totalPoints,
      };
    }
    setSaveQuizError(null);
    setEditingQuiz(targetQuiz);
    upsertQuizLocally(targetQuiz, true);
    setActiveTab('builder');
    showToast(`Imported ${questions.length} Frost AI questions and saved quiz.`);
    void handleSaveQuiz(targetQuiz, { silent: true }).catch(() => {});
  };

  const handleProctorAction = async (
    sessionId: string,
    action: 'warn' | 'terminate',
    message?: string
  ) => {
    try {
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        commandAction: action,
        commandMessage: (message || 'Proctor notice received.').slice(0, 500),
        commandNonce: Date.now(),
        ...(action === 'terminate' ? { status: 'terminated' } : {}),
        updatedAt: serverTimestamp(),
      });
      showToast(action === 'warn' ? 'Live warning sent to candidate.' : 'Termination command sent.');
    } catch {
      showToast('Unable to send command to live session.');
    }
  };

  const copyQuizQuickLink = async (qz: QuizDocument) => {
    const url =
      qz.config.linkFormatMode === 'long_descriptive'
        ? `${window.location.origin}/?take=${encodeURIComponent(qz.longSlug)}&assessment=${encodeURIComponent(qz.id)}`
        : `${window.location.origin}/?q=${encodeURIComponent(qz.shortCode)}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedQuizId(qz.id);
    setTimeout(() => setCopiedQuizId(null), 2000);
  };

  // =========================================================================
  // ROUTE 1: DIRECT PUBLIC QUIZ LINK VIEW (NO LOGIN REQUIRED FOR CANDIDATES)
  // =========================================================================
  if (publicLinkCode) {
    if (publicLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          Loading assessment...
        </div>
      );
    }
    if (publicError || !publicQuiz) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md w-full fq-frost rounded-2xl p-8 text-center space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Assessment Unavailable
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{publicError}</p>
            <button
              type="button"
              onClick={() => {
                window.history.replaceState({}, '', '/');
                setPublicLinkCode(null);
                setPublicQuiz(null);
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
            >
              Go to FrostQuiz Home
            </button>
          </div>
        </div>
      );
    }
    return (
      <ExamRunnerView
        quiz={publicQuiz}
        currentUid={user?.uid}
      />
    );
  }

  // =========================================================================
  // ROUTE 2: CREATOR TESTING / PREVIEWING AN EXAM DIRECTLY (WITH SPLIT MONITOR)
  // =========================================================================
  if (previewExamQuiz) {
    if (splitMonitorPreview) {
      return (
        <div className="min-h-screen grid grid-cols-1 xl:grid-cols-12 bg-slate-950/5 dark:bg-slate-950">
          <div className="xl:col-span-7 min-w-0 border-b xl:border-b-0 xl:border-r border-slate-200/70 dark:border-slate-800/80">
            <ExamRunnerView
              quiz={previewExamQuiz}
              currentUid={user?.uid}
              onExit={() => {
                setPreviewExamQuiz(null);
                setSplitMonitorPreview(false);
              }}
              onSubmitted={(sub) => {
                setSubmissions((prev) => (prev.some((s) => s.id === sub.id) ? prev : [sub, ...prev]));
              }}
            />
          </div>
          <aside className="xl:col-span-5 min-w-0 p-4 sm:p-6 overflow-y-auto xl:max-h-screen xl:sticky xl:top-0">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 uppercase tracking-wider">
                Creator Split-View Live Monitor
              </span>
              <button
                type="button"
                onClick={() => setSplitMonitorPreview(false)}
                className="px-2.5 py-1 text-xs font-medium fq-frost-soft rounded-lg text-slate-700 dark:text-slate-200"
              >
                Full-Screen Exam Only
              </button>
            </div>
            <LiveProctoringView
              sessions={liveSessions}
              ownerId={user?.uid}
              onSendAction={handleProctorAction}
              compactSplit
            />
          </aside>
        </div>
      );
    }

    return (
      <div className="relative">
        {previewExamQuiz.config.proctoringEnabled && (
          <button
            type="button"
            onClick={() => setSplitMonitorPreview(true)}
            className="fixed bottom-3 left-3 sm:bottom-4 sm:left-4 z-50 inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] max-w-[calc(100vw-11rem)] text-xs font-semibold text-white bg-sky-600/95 hover:bg-sky-500 rounded-xl shadow-lg backdrop-blur-md"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate hidden sm:inline">Show Live Proctor Video Monitor</span>
            <span className="truncate sm:hidden">Proctor Monitor</span>
          </button>
        )}
        <ExamRunnerView
          quiz={previewExamQuiz}
          currentUid={user?.uid}
          onExit={() => {
            setPreviewExamQuiz(null);
            setSplitMonitorPreview(false);
          }}
          onSubmitted={(sub) => {
            setSubmissions((prev) => (prev.some((s) => s.id === sub.id) ? prev : [sub, ...prev]));
          }}
        />
      </div>
    );
  }

  // =========================================================================
  // ROUTE 3: AUTHENTICATION GATE
  // =========================================================================
  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
        <FrostLogo size="md" />
        <div className="text-xs font-mono tracking-wider animate-pulse opacity-75">Initializing workspace...</div>
      </div>
    );
  }

  if (!user) {
    if (offlineAiOpen) {
      return (
        <>
          <AmbientThemeBackdrop styleId={appStyle} />
          <div className="relative z-10 min-h-screen flex flex-col">
            <header className="h-14 sm:h-16 px-3.5 sm:px-6 fq-frost-bar fq-festive-ribbon border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3 sticky top-0 z-20">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setOfflineAiOpen(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isOnline ? 'Sign In' : 'Back to Sign In'}</span>
                </button>
                <div className="hidden sm:flex items-center">
                  <FrostLogo size="xs" />
                </div>
              </div>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 truncate">
                {isOnline ? 'Sub Zero 0.5 · Sign in for cloud models' : 'Sub Zero 0.5 · Local Offline Mode'}
              </span>
            </header>

            {toast && (
              <div className="fixed bottom-5 right-4 left-4 sm:left-auto sm:max-w-sm z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900/95 dark:bg-sky-600/95 backdrop-blur-md border border-white/15 rounded-xl shadow-xl">
                {toast}
              </div>
            )}

            <main className="flex-1 max-w-6xl w-full mx-auto p-3.5 sm:p-6">
              <FrostAIView
                userId="offline_guest"
                offlineOnly
                threads={offlineGuestThreads}
                activeThreadId={activeOfflineGuestThreadId}
                onSelectThread={setActiveOfflineGuestThreadId}
                onCreateThread={async (): Promise<FrostChatThread> => {
                  const now = new Date().toISOString();
                  const thread: FrostChatThread = {
                    id: generateSafeId('offline_chat'),
                    userId: 'offline_guest',
                    userEmail: '',
                    userDisplayName: 'Offline Guest',
                    title: 'New Sub Zero 0.5 Conversation',
                    modelId: 'sub-zero-0.5',
                    messages: [],
                    createdAt: now,
                    updatedAt: now,
                  };
                  setOfflineGuestThreads((prev) => {
                    const next = [thread, ...prev];
                    writeLocalJson('fq_offline_guest_chats_v1', next);
                    return next;
                  });
                  setActiveOfflineGuestThreadId(thread.id);
                  return thread;
                }}
                onSaveThread={async (thread: FrostChatThread) => {
                  const saved: FrostChatThread = {
                    ...thread,
                    title: (thread.title || '').trim().slice(0, 200) || 'Sub Zero 0.5 Conversation',
                    updatedAt: new Date().toISOString(),
                  };
                  setOfflineGuestThreads((prev) => {
                    const next = prev.some((t) => t.id === saved.id)
                      ? prev.map((t) => (t.id === saved.id ? saved : t))
                      : [saved, ...prev];
                    writeLocalJson('fq_offline_guest_chats_v1', next);
                    return next;
                  });
                }}
                onDeleteThread={async (id: string) => {
                  const target = offlineGuestThreadsRef.current.find((t) => t.id === id);
                  setOfflineGuestMemory((prev) => {
                    const nextMem = archiveThreadMessagesToMemory(prev, target, id, generateSafeId);
                    writeLocalJson('fq_offline_guest_memory_v1', nextMem);
                    return nextMem;
                  });
                  setOfflineGuestThreads((prev) => {
                    const next = prev.filter((t) => t.id !== id);
                    writeLocalJson('fq_offline_guest_chats_v1', next);
                    return next;
                  });
                  setActiveOfflineGuestThreadId((cur) => (cur === id ? null : cur));
                }}
                memoryEntries={offlineGuestMemory}
                onTrackMemoryMessage={async (input) => {
                  setOfflineGuestMemory((prev) => {
                    const nextMem = recordUserMessageToMemory(prev, input, generateSafeId);
                    if (nextMem !== prev) writeLocalJson('fq_offline_guest_memory_v1', nextMem);
                    return nextMem;
                  });
                }}
                onMarkMemoryDeleted={async (messageId, fallback) => {
                  setOfflineGuestMemory((prev) => {
                    const nextMem = markMessageDeletedInMemory(prev, messageId, fallback, generateSafeId);
                    writeLocalJson('fq_offline_guest_memory_v1', nextMem);
                    return nextMem;
                  });
                }}
                onRemoveMemoryEntry={async (entryId) => {
                  setOfflineGuestMemory((prev) => {
                    const nextMem = prev.filter((e) => e.id !== entryId);
                    writeLocalJson('fq_offline_guest_memory_v1', nextMem);
                    return nextMem;
                  });
                }}
                onClearAllMemory={async () => {
                  setOfflineGuestMemory([]);
                  writeLocalJson('fq_offline_guest_memory_v1', []);
                  showToast('Local Frost AI memory cleared.');
                }}
                onImportQuestionsToQuiz={() =>
                  showToast('Sign in once back online to save generated quizzes to your workspace.')
                }
                hasActiveQuiz={false}
              />
            </main>
          </div>
        </>
      );
    }

    return (
      <>
        <AmbientThemeBackdrop styleId={appStyle} />
        <AuthView
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          appStyle={appStyle}
          onChangeAppStyle={setAppStyle}
          onOpenOfflineQuiz={(quiz) => setPreviewExamQuiz(quiz)}
          onOpenOfflineAi={() => setOfflineAiOpen(true)}
        />
      </>
    );
  }

  // =========================================================================
  // ROUTE 4: MAIN CREATOR WORKSPACE SHELL
  // =========================================================================
  const navItems: { id: WorkspaceTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'quizzes', label: 'My Quizzes', icon: <FileText className="w-4 h-4" />, badge: quizzes.length },
    { id: 'builder', label: 'Quiz Builder', icon: <Sliders className="w-4 h-4" /> },
    { id: 'frost_ai', label: 'Frost AI', icon: <Sparkles className="w-4 h-4" /> },
    {
      id: 'proctoring',
      label: 'Live Proctoring',
      icon: <Eye className="w-4 h-4" />,
      badge: liveSessions.length,
    },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    ...(isAdmin
      ? [
          {
            id: 'admin' as WorkspaceTab,
            label: 'Admin Chats',
            icon: <ShieldCheck className="w-4 h-4" />,
            badge: adminAllChats.length,
          },
        ]
      : []),
  ];

  const avgScoreAll =
    submissions.length > 0
      ? Math.round(
          (submissions.reduce((sum, s) => sum + (Number(s.percentage) || 0), 0) /
            submissions.length) *
            10
        ) / 10
      : 0;

  const selectNavTab = (tabId: WorkspaceTab) => {
    setMobileNavOpen(false);
    if (activeTab === 'builder' && tabId !== 'builder' && editingQuizRef.current) {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
        void handleSaveQuiz(editingQuizRef.current, { silent: true }).catch(() => {});
      }
    }
    if (tabId === 'builder' && !editingQuiz) {
      handleCreateNewQuiz(false);
    } else {
      setActiveTab(tabId);
      if ((tabId === 'analytics' || tabId === 'dashboard') && user && quizzes.length > 0 && isOnline) {
        refreshSubmissions(quizzes, user.uid);
      }
    }
  };

  const activeStyleOption = getAppStyleOption(appStyle);

  return (
    <>
      <AmbientThemeBackdrop styleId={appStyle} />
      <div className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[84vw] fq-frost-bar border-r flex flex-col h-full shadow-2xl">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800/70">
              <FrostLogo size="sm" badge="Studio" />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-2 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-white/60 dark:hover:bg-slate-800/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectNavTab(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-xl transition-all whitespace-nowrap ${
                      active
                        ? 'bg-sky-600/95 text-white shadow-sm shadow-sky-600/25'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          active ? 'text-sky-100' : 'text-slate-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-200/60 dark:border-slate-800/70 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {isOnline ? (
                    <>
                      <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-300">Online &amp; Synced</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="text-amber-700 dark:text-amber-300">Offline Creator Mode</span>
                    </>
                  )}
                </span>
                {pendingOpsCount + pendingSubsCount > 0 && (
                  <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                    {pendingOpsCount + pendingSubsCount} pending
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user.displayName || 'Creator Account'}
                  </div>
                  {isAdmin && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 shrink-0">
                      Admin
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
              </div>

              <div className="space-y-2">
                <ThemeStylePicker value={appStyle} onChange={setAppStyle} compact />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl"
                  >
                    {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-600" />}
                    {darkMode ? 'Light' : 'Dark'}
                  </button>
                  <button
                    type="button"
                    onClick={() => signOut(auth)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Left Frosted Workspace Sidebar (Desktop) */}
      <aside className="w-64 shrink-0 hidden lg:flex flex-col fq-frost-bar fq-festive-ribbon border-r sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-slate-200/60 dark:border-slate-800/70">
          <FrostLogo size="sm" badge="Studio" />
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectNavTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-xl transition-all whitespace-nowrap ${
                  active
                    ? 'bg-sky-600/95 text-white shadow-sm shadow-sky-600/25'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-sky-100' : 'text-slate-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/60 dark:border-slate-800/70 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300">Online</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span className="text-amber-700 dark:text-amber-300">Offline Mode</span>
                </>
              )}
            </span>
            {pendingOpsCount + pendingSubsCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => void syncPendingOfflineQuizzes(true)}
                disabled={syncingOffline}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                <RefreshCw className={`w-3 h-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                Sync ({pendingOpsCount + pendingSubsCount})
              </button>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.displayName || 'Creator Account'}
              </div>
              {isAdmin && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 shrink-0">
                  Admin
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
            {isAdmin || userUnlimitedAi ? (
              <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                Unlimited AI Models Active
              </div>
            ) : (
              <div className="text-[10px] font-mono text-sky-600 dark:text-sky-400 mt-0.5">
                {PLAN_LABELS[userPlan].name} Plan
              </div>
            )}
          </div>
          <div className="space-y-2">
            <ThemeStylePicker value={appStyle} onChange={setAppStyle} compact />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-600" />}
                {darkMode ? 'Light' : 'Dark'}
              </button>
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Frosted Top Bar */}
        <header className="h-14 sm:h-16 px-3.5 sm:px-6 fq-frost-bar fq-festive-ribbon border-b flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="lg:hidden shrink-0">
              <FrostLogo size="xs" />
            </div>
            <div className="hidden sm:flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <span>Workspace</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-white capitalize">
                {activeTab.replace('_', ' ')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/25 rounded-lg whitespace-nowrap">
                <WifiOff className="w-3 h-3" />
                <span className="hidden sm:inline">Offline Mode</span>
              </span>
            )}
            {pendingOpsCount + pendingSubsCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => void syncPendingOfflineQuizzes(true)}
                disabled={syncingOffline}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/12 border border-sky-500/25 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                Sync ({pendingOpsCount + pendingSubsCount})
              </button>
            )}
            <div className="relative lg:hidden">
              <button
                type="button"
                aria-label="Choose app styling theme"
                aria-expanded={mobileStyleMenuOpen}
                onClick={() => setMobileStyleMenuOpen((v) => !v)}
                title={`Style: ${activeStyleOption.label}`}
                className="p-2 text-sky-600 dark:text-sky-400 fq-frost-soft rounded-xl inline-flex items-center justify-center"
              >
                <AppStyleIcon styleId={appStyle} className="w-4 h-4" />
              </button>
              {mobileStyleMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMobileStyleMenuOpen(false)}
                  />
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 fq-frost rounded-2xl p-1.5 z-50 shadow-xl space-y-0.5"
                  >
                    <div className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      App Styling
                    </div>
                    {APP_STYLES.map((opt) => {
                      const selected = appStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            setAppStyle(opt.id);
                            setMobileStyleMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 min-h-[40px] rounded-xl text-left text-xs transition-colors ${
                            selected
                              ? 'bg-sky-500/12 text-slate-900 dark:text-white font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/20"
                              style={{
                                background:
                                  opt.id === 'christmas'
                                    ? `linear-gradient(135deg, ${opt.primarySwatch} 0% 50%, ${opt.secondarySwatch} 50% 100%)`
                                    : `linear-gradient(135deg, ${opt.secondarySwatch} 0%, ${opt.primarySwatch} 100%)`,
                              }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </span>
                          {selected && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                        </button>
                      );
                    })}
                    <div className="border-t border-slate-200/60 dark:border-slate-700/60 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setDarkMode((d) => !d);
                        setMobileStyleMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 min-h-[40px] rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/5"
                    >
                      {darkMode ? (
                        <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <Moon className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      )}
                      <span>Switch to {darkMode ? 'Light' : 'Dark'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleCreateNewQuiz(false)}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 shadow-sm shadow-sky-600/20 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Create New Quiz</span>
              <span className="sm:hidden">New Quiz</span>
            </button>
          </div>
        </header>

        {/* Floating Toast */}
        {toast && (
          <div className="fixed bottom-[4.75rem] lg:bottom-5 right-4 left-4 sm:left-auto sm:max-w-sm z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900/95 dark:bg-sky-600/95 backdrop-blur-md border border-white/15 rounded-xl shadow-xl">
            {toast}
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {/* TAB: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-5 sm:space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Welcome back, {user.displayName || user.email?.split('@')[0]}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Build proctored assessments across 40 question types, configure {TOTAL_CONFIG_COUNT} controls, or generate exams with Frost AI.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleCreateNewQuiz(true)}
                    className="flex-1 sm:flex-none px-3.5 py-2 min-h-[38px] text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost rounded-xl hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap"
                  >
                    Create Sample Assessment
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('frost_ai')}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-sky-700 dark:text-sky-200 bg-sky-500/10 dark:bg-sky-400/15 border border-sky-500/25 rounded-xl hover:bg-sky-500/20 backdrop-blur-md transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Open Frost AI
                  </button>
                </div>
              </div>

              {/* 4-Column Frosted KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="fq-frost rounded-2xl p-4 sm:p-5 transition-shadow">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Quizzes</div>
                  <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {quizzes.length}
                  </div>
                </div>
                <div className="fq-frost rounded-2xl p-4 sm:p-5 transition-shadow">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Submissions</div>
                  <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {submissions.length}
                  </div>
                </div>
                <div className="fq-frost rounded-2xl p-4 sm:p-5 transition-shadow">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Average Score</div>
                  <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {avgScoreAll}%
                  </div>
                </div>
                <div className="fq-frost rounded-2xl p-4 sm:p-5 transition-shadow">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Live Examinees</div>
                  <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                    {liveSessions.length}
                  </div>
                </div>
              </div>

              {/* Recent Quizzes Table */}
              <div className="fq-frost rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200/60 dark:border-slate-800/70 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Your Assessments
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('quizzes')}
                    className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    View all
                  </button>
                </div>
                {quizzes.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      You have not created any quizzes yet.
                    </p>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleCreateNewQuiz(true)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
                      >
                        Create Sample Quiz
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('frost_ai')}
                        className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl"
                      >
                        Generate with Frost AI
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                    {quizzes.slice(0, 6).map((qz) => {
                      const subCount = submissions.filter((s) => s.quizId === qz.id).length;
                      return (
                        <div
                          key={qz.id}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/45 dark:hover:bg-slate-800/35 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {qz.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                              <span className="font-mono tabular-nums">{qz.questions.length} questions</span>
                              <span aria-hidden="true">&middot;</span>
                              <span className="font-mono tabular-nums">{subCount} submissions</span>
                              <span aria-hidden="true">&middot;</span>
                              <span>{qz.config.proctoringEnabled ? 'Proctored' : 'Standard'}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span className="capitalize">{qz.status}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyQuizQuickLink(qz)}
                              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl sm:rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                            >
                              {copiedQuizId === qz.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedQuizId === qz.id ? 'Copied' : 'Copy Link'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewExamQuiz(qz)}
                              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl sm:rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open Exam
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuiz(qz);
                                setActiveTab('builder');
                              }}
                              className="inline-flex items-center justify-center px-2.5 py-2 sm:py-1.5 text-xs font-medium text-sky-700 dark:text-sky-200 bg-sky-500/12 dark:bg-sky-400/15 border border-sky-500/20 rounded-xl sm:rounded-lg hover:bg-sky-500/20 transition-colors"
                            >
                              Edit &amp; Config
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAnalyticsQuizId(qz.id);
                                setActiveTab('analytics');
                              }}
                              className="inline-flex items-center justify-center px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl sm:rounded-lg hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                            >
                              Analytics
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: MY QUIZZES */}
          {activeTab === 'quizzes' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                    My Quizzes ({quizzes.length})
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Manage, configure, copy shortened/lengthened links, or inspect analytics per quiz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCreateNewQuiz(false)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-sm shadow-sky-600/20 self-start sm:self-auto whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  New Quiz
                </button>
              </div>

              {quizzes.length === 0 ? (
                <div className="fq-frost rounded-2xl p-12 text-center space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">No quizzes created yet.</p>
                  <button
                    type="button"
                    onClick={() => handleCreateNewQuiz(true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-xl"
                  >
                    Create Starter Quiz
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {quizzes.map((qz) => {
                    const subCount = submissions.filter((s) => s.quizId === qz.id).length;
                    return (
                      <div
                        key={qz.id}
                        className="fq-frost rounded-2xl p-5 flex flex-col justify-between gap-4 transition-transform duration-150 hover:-translate-y-0.5"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                              {qz.title}
                            </h3>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuiz(qz.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              title="Delete quiz"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          {qz.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{qz.description}</p>
                          )}
                          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 flex flex-wrap items-center gap-2">
                            <span className="font-mono tabular-nums">{qz.questions.length} Qs</span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono tabular-nums">{qz.totalPoints} pts</span>
                            <span aria-hidden="true">&middot;</span>
                            <span className="font-mono tabular-nums">{subCount} results</span>
                            <span aria-hidden="true">&middot;</span>
                            <span>{qz.config.proctoringEnabled ? 'Proctored' : 'Standard'}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-800/70">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuiz(qz);
                              setActiveTab('builder');
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg"
                          >
                            Edit &amp; Configure
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewExamQuiz(qz)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
                          >
                            Launch Link
                          </button>
                          <button
                            type="button"
                            onClick={() => copyQuizQuickLink(qz)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
                          >
                            {copiedQuizId === qz.id ? 'Copied' : 'Copy Link'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAnalyticsQuizId(qz.id);
                              setActiveTab('analytics');
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
                          >
                            Analytics
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: QUIZ BUILDER (40 QUESTION TYPES + 130 CONFIGS) */}
          {activeTab === 'builder' && editingQuiz && (
            <QuizBuilderView
              quiz={editingQuiz}
              onChange={handleBuilderQuizChange}
              onSave={(qz) => handleSaveQuiz(qz)}
              onOpenExamPreview={async (qz) => {
                try {
                  await handleSaveQuiz(qz, { silent: true });
                } catch {
                  // Still allow preview of locally cached quiz
                }
                setPreviewExamQuiz(qz);
              }}
              onJumpToFrostAI={() => setActiveTab('frost_ai')}
              saving={savingQuiz}
              saveStatus={saveQuizStatus}
              saveError={saveQuizError}
            />
          )}

          {/* TAB: FROST AI STUDIO */}
          {activeTab === 'frost_ai' && (
            <FrostAIView
              userId={user.uid}
              isAdmin={isAdmin || userUnlimitedAi}
              userPlan={userPlan}
              threads={frostThreads}
              activeThreadId={activeFrostThreadId}
              onSelectThread={setActiveFrostThreadId}
              onCreateThread={handleCreateFrostThread}
              onSaveThread={handleSaveFrostThread}
              onDeleteThread={handleDeleteFrostThread}
              memoryEntries={frostMemory}
              onTrackMemoryMessage={handleTrackMemoryMessage}
              onMarkMemoryDeleted={handleMarkMemoryDeleted}
              onRemoveMemoryEntry={handleRemoveMemoryEntry}
              onClearAllMemory={handleClearAllMemory}
              onImportQuestionsToQuiz={handleImportFrostQuestions}
              hasActiveQuiz={Boolean(editingQuiz)}
            />
          )}

          {/* TAB: LIVE PROCTORING MONITOR */}
          {activeTab === 'proctoring' && (
            <LiveProctoringView
              sessions={liveSessions}
              ownerId={user.uid}
              onSendAction={handleProctorAction}
              testQuizUrl={
                quizzes[0]?.shortCode
                  ? `${window.location.origin}/?q=${encodeURIComponent(quizzes[0].shortCode)}`
                  : null
              }
              onLaunchTestExam={async () => {
                if (!user) {
                  showToast('Please sign in first to test live proctoring.');
                  return;
                }
                const baseQuiz = quizzes[0] || buildStarterQuiz(user.uid, true);
                const testQuiz: QuizDocument = {
                  ...baseQuiz,
                  status: 'published',
                  config: {
                    ...DEFAULT_QUIZ_CONFIG,
                    ...baseQuiz.config,
                    proctoringEnabled: true,
                    isPublished: true,
                  },
                };
                try {
                  if (navigator.onLine) {
                    await handleSaveQuiz(testQuiz, { silent: true });
                  }
                } catch {}
                setSplitMonitorPreview(true);
                setPreviewExamQuiz(testQuiz);
              }}
            />
          )}

          {/* TAB: FULL ANALYTICS & GRADING DASHBOARD */}
          {activeTab === 'analytics' && (
            <AnalyticsView
              quizzes={quizzes}
              submissions={submissions}
              selectedQuizId={analyticsQuizId}
              onSelectQuizId={setAnalyticsQuizId}
              onConfigureQuiz={(qz) => {
                setEditingQuiz(qz);
                setActiveTab('builder');
              }}
              onDeleteQuiz={handleDeleteQuiz}
              onUpdateSubmission={handleUpdateSubmission}
              onDeleteSubmission={handleDeleteSubmission}
            />
          )}

          {/* TAB: SUPER ADMIN ALL-CHATS MONITOR */}
          {activeTab === 'admin' && isAdmin && (
            <AdminConsoleView
              adminEmail={user.email || ADMIN_EMAIL}
              allChats={adminAllChats}
              allUsers={adminAllUsers}
              onDeleteAnyChat={handleAdminDeleteAnyChat}
              onUpdateUserPlan={handleAdminUpdateUserPlan}
            />
          )}
        </main>

        {/* Mobile Frosted Bottom Navigation Bar (5 crisp items for >=320px viewports) */}
        <nav
          aria-label="Mobile Bottom Navigation"
          className="fixed bottom-0 left-0 right-0 z-30 lg:hidden fq-frost-bar border-t border-slate-200/75 dark:border-slate-800/75 px-1 pt-1.5 grid grid-cols-5 items-center safe-bottom"
        >
          {navItems.slice(0, 4).map((item) => {
            const active = activeTab === item.id;
            const shortLabel =
              item.id === 'dashboard'
                ? 'Home'
                : item.id === 'quizzes'
                ? 'Quizzes'
                : item.id === 'builder'
                ? 'Builder'
                : 'Frost AI';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectNavTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] px-1 py-0.5 rounded-xl text-[10px] font-medium transition-colors ${
                  active
                    ? 'text-sky-600 dark:text-sky-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <div className="relative">
                  {item.icon}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[14px] h-[14px] flex items-center justify-center rounded-full text-[9px] font-mono font-bold bg-sky-600 text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="truncate max-w-full mt-0.5 leading-tight">{shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open full workspace navigation"
            className={`flex flex-col items-center justify-center min-h-[44px] px-1 py-0.5 rounded-xl text-[10px] font-medium transition-colors ${
              activeTab === 'proctoring' || activeTab === 'analytics' || activeTab === 'admin'
                ? 'text-sky-600 dark:text-sky-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <Menu className="w-4 h-4" />
              {liveSessions.length > 0 && (
                <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
              )}
            </div>
            <span className="mt-0.5 leading-tight">More</span>
          </button>
        </nav>
      </div>
    </div>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FrostQuizApp />
    </ErrorBoundary>
  );
}
