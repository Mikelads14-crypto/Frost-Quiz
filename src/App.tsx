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
  FrostChatThread,
  FrostModelId,
  LiveProctorSession,
  QuizDocument,
  QuizQuestion,
  SubmissionDocument,
  UserProfileRecord,
} from './types';
import { DEFAULT_QUIZ_CONFIG } from './data/quizConfigs';
import { createDefaultQuestion } from './data/questionTypes';
import { generateSafeId, slugifyTitle } from './utils/sanitize';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthView } from './components/AuthView';
import { QuizBuilderView } from './components/QuizBuilderView';
import { FrostAIView } from './components/FrostAIView';
import { ExamRunnerView } from './components/ExamRunnerView';
import { LiveProctoringView } from './components/LiveProctoringView';
import { AnalyticsView } from './components/AnalyticsView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { FrostLogo } from './components/FrostLogo';
import {
  Snowflake,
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
} from 'lucide-react';

const ADMIN_EMAIL = 'mikelads14@gmail.com';

type WorkspaceTab = 'dashboard' | 'quizzes' | 'builder' | 'frost_ai' | 'proctoring' | 'analytics' | 'admin';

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

  const totalPoints = Number(questions.reduce((s, q) => s + q.points, 0).toFixed(2));
  return {
    id,
    ownerId,
    title,
    description: withSampleQuestions
      ? 'Starter proctored assessment demonstrating rich text formulas, partial grading, and decimal scoring.'
      : '',
    shortCode,
    longSlug: `${slugifyTitle(title)}-${shortCode}`,
    status: 'published',
    questions,
    config: { ...DEFAULT_QUIZ_CONFIG },
    totalPoints,
    submissionCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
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

  // Workspace Data
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [quizzes, setQuizzes] = useState<QuizDocument[]>([]);
  const [editingQuiz, setEditingQuiz] = useState<QuizDocument | null>(null);
  const [previewExamQuiz, setPreviewExamQuiz] = useState<QuizDocument | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionDocument[]>([]);
  const [analyticsQuizId, setAnalyticsQuizId] = useState<string>('all');
  const [frostThreads, setFrostThreads] = useState<FrostChatThread[]>([]);
  const [activeFrostThreadId, setActiveFrostThreadId] = useState<string | null>(null);
  const [liveSessions, setLiveSessions] = useState<LiveProctorSession[]>([]);
  const [adminAllChats, setAdminAllChats] = useState<FrostChatThread[]>([]);
  const [adminAllUsers, setAdminAllUsers] = useState<UserProfileRecord[]>([]);

  const isAdmin = Boolean(
    user?.email?.toLowerCase() === ADMIN_EMAIL && user?.emailVerified
  );

  // UI feedback
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedQuizId, setCopiedQuizId] = useState<string | null>(null);

  const quizzesRef = useRef<QuizDocument[]>([]);
  quizzesRef.current = quizzes;
  const knownLiveSessionsRef = useRef<Map<string, LiveProctorSession>>(new Map());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Apply dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('fq_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Listen for Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        const isAdminUser = Boolean(
          u.email?.toLowerCase() === ADMIN_EMAIL && u.emailVerified
        );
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
              preferredModel: 'glace-1.0',
              role: isAdminUser ? 'admin' : 'user',
              unlimitedAi: isAdminUser,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (isAdminUser) {
            const existingData = snap.data() || {};
            if (existingData.role !== 'admin' || existingData.unlimitedAi !== true) {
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
      }
    });
    return unsub;
  }, []);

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

  // Resolve direct public quiz link (/?q=..., /q/..., /?take=..., /?assessment=...) via Firestore
  useEffect(() => {
    if (!publicLinkCode) return;
    let cancelled = false;
    setPublicLoading(true);
    setPublicError(null);

    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const assessmentHint = params.get('assessment');
        const directId = assessmentHint || publicLinkCode;

        // 1. Direct Firestore get by quizId (published quiz)
        if (/^[a-zA-Z0-9_-]{1,128}$/.test(directId)) {
          try {
            const directSnap = await getDoc(doc(db, 'quizzes', directId));
            if (!cancelled && directSnap.exists()) {
              const qData = directSnap.data() as QuizDocument;
              setPublicQuiz({
                ...qData,
                id: directSnap.id,
                config: { ...DEFAULT_QUIZ_CONFIG, ...(qData.config || {}) },
              });
              setPublicLoading(false);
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
                const qData = quizSnap.data() as QuizDocument;
                setPublicQuiz({
                  ...qData,
                  id: quizSnap.id,
                  config: { ...DEFAULT_QUIZ_CONFIG, ...(qData.config || {}) },
                });
                setPublicLoading(false);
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
              setPublicQuiz({
                ...data.quiz,
                config: { ...DEFAULT_QUIZ_CONFIG, ...(data.quiz.config || {}) },
              });
              setPublicLoading(false);
              return;
            }
          }
        } catch {}

        if (!cancelled) {
          setPublicError('This quiz link could not be found or has been unpublished by its creator.');
        }
      } catch {
        if (!cancelled) {
          setPublicError('Unable to load this quiz link. Please ask the creator to verify it is published.');
        }
      } finally {
        if (!cancelled) setPublicLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [publicLinkCode]);



  // Refresh all submissions across the creator's quizzes
  const refreshSubmissions = useCallback(async (quizList: QuizDocument[], uid: string) => {
    const allSubs: SubmissionDocument[] = [];
    for (const qz of quizList) {
      try {
        const sQuery = query(
          collection(db, `quizzes/${qz.id}/submissions`),
          where('quizOwnerId', '==', uid),
          limit(100)
        );
        const sSnap = await getDocs(sQuery);
        sSnap.docs.forEach((sd) => {
          allSubs.push({ ...(sd.data() as SubmissionDocument), id: sd.id });
        });
      } catch (subErr) {
        console.warn('Sub load warning:', subErr);
      }
    }
    allSubs.sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime() || 0;
      const tb = new Date(b.createdAt || 0).getTime() || 0;
      return tb - ta;
    });
    setSubmissions(allSubs);
  }, []);

  // Load creator quizzes, submissions, and Frost AI chat history from Firestore
  const loadCreatorWorkspace = useCallback(async (uid: string) => {
    try {
      const qQuery = query(collection(db, 'quizzes'), where('ownerId', '==', uid), limit(60));
      const qSnap = await getDocs(qQuery);
      const loadedQuizzes: QuizDocument[] = qSnap.docs.map((d) => {
        const data = d.data() as QuizDocument;
        return {
          ...data,
          id: d.id,
          config: { ...DEFAULT_QUIZ_CONFIG, ...(data.config || {}) },
        };
      });
      setQuizzes(loadedQuizzes);

      // Ensure published quizzes have /quizLinks entries synced once per browser cache
      const linkCacheKey = `fq_synced_links_${uid}`;
      let syncedMap: Record<string, string> = {};
      try {
        syncedMap = JSON.parse(localStorage.getItem(linkCacheKey) || '{}');
      } catch {}
      for (const qz of loadedQuizzes) {
        const sig = `${qz.status}:${qz.shortCode}:${qz.longSlug}`;
        if (qz.status === 'published' && syncedMap[qz.id] !== sig) {
          syncQuizLinksToFirestore(qz);
          syncedMap[qz.id] = sig;
        }
      }
      try {
        localStorage.setItem(linkCacheKey, JSON.stringify(syncedMap));
      } catch {}

      await refreshSubmissions(loadedQuizzes, uid);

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
        if (chats.length > 0) setActiveFrostThreadId(chats[0].id);
      } catch (chatErr) {
        handleFirestoreError(chatErr, OperationType.LIST, `users/${uid}/frostChats`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'quizzes');
    }
  }, [refreshSubmissions, syncQuizLinksToFirestore]);

  useEffect(() => {
    if (!authReady || !user) return;
    loadCreatorWorkspace(user.uid);
  }, [authReady, user, loadCreatorWorkspace]);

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
          const hbMs = new Date(data.lastHeartbeatAt || data.startedAt || 0).getTime();
          const isStale = Number.isFinite(hbMs) && now - hbMs > 15 * 60_000;

          if (data.status === 'submitted') {
            sawNewSubmission = true;
            knownLiveSessionsRef.current.delete(d.id);
            // Clean up finished session doc after transition
            deleteDoc(doc(db, 'liveSessions', d.id)).catch(() => {});
            return;
          }
          if (isStale) {
            deleteDoc(doc(db, 'liveSessions', d.id)).catch(() => {});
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
        console.warn('Live proctoring listener warning:', err);
      }
    );

    return unsub;
  }, [authReady, user, refreshSubmissions, showToast]);

  // Quiz CRUD Operations
  const handleCreateNewQuiz = (withSample = false) => {
    if (!user) return;
    const fresh = buildStarterQuiz(user.uid, withSample);
    setEditingQuiz(fresh);
    setActiveTab('builder');
  };

  const handleSaveQuiz = async (quizToSave: QuizDocument) => {
    if (!user) return;
    setSavingQuiz(true);
    const path = 'quizzes';
    try {
      const ref = doc(db, path, quizToSave.id);
      const knownExisting = quizzes.some((q) => q.id === quizToSave.id);
      let docExists = knownExisting;
      if (!docExists) {
        try {
          const existingSnap = await getDoc(ref);
          docExists = existingSnap.exists();
        } catch {
          docExists = false;
        }
      }
      const totalPoints = Number(
        quizToSave.questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0).toFixed(2)
      );
      const cleanTitle = (quizToSave.title || 'Untitled Quiz').trim().slice(0, 240) || 'Untitled Quiz';
      const cleanQuiz: QuizDocument = {
        ...quizToSave,
        ownerId: user.uid,
        title: cleanTitle,
        description: (quizToSave.description || '').slice(0, 4000),
        shortCode: quizToSave.shortCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'quiz01',
        longSlug:
          (quizToSave.longSlug || slugifyTitle(cleanTitle)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160) ||
          quizToSave.id,
        totalPoints,
      };

      if (docExists) {
        await updateDoc(ref, {
          title: cleanQuiz.title,
          description: cleanQuiz.description,
          shortCode: cleanQuiz.shortCode,
          longSlug: cleanQuiz.longSlug,
          status: cleanQuiz.status,
          questions: cleanQuiz.questions.slice(0, 200),
          config: cleanQuiz.config,
          totalPoints: cleanQuiz.totalPoints,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: cleanQuiz.id,
          ownerId: user.uid,
          title: cleanQuiz.title,
          description: cleanQuiz.description,
          shortCode: cleanQuiz.shortCode,
          longSlug: cleanQuiz.longSlug,
          status: cleanQuiz.status,
          questions: cleanQuiz.questions.slice(0, 200),
          config: cleanQuiz.config,
          totalPoints: cleanQuiz.totalPoints,
          submissionCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync persistent shortCode & longSlug in Firestore /quizLinks
      await syncQuizLinksToFirestore(cleanQuiz);

      setQuizzes((prev) => {
        const exists = prev.some((q) => q.id === cleanQuiz.id);
        return exists
          ? prev.map((q) => (q.id === cleanQuiz.id ? cleanQuiz : q))
          : [cleanQuiz, ...prev];
      });
      setEditingQuiz(cleanQuiz);
      showToast('Quiz saved and share link updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${path}/${quizToSave.id}`);
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    const path = `quizzes/${quizId}`;
    const targetQuiz = quizzes.find((q) => q.id === quizId);
    try {
      await deleteDoc(doc(db, 'quizzes', quizId));
      if (targetQuiz) {
        const codes = Array.from(new Set([targetQuiz.shortCode, targetQuiz.longSlug].filter(Boolean)));
        for (const code of codes) {
          deleteDoc(doc(db, 'quizLinks', code)).catch(() => {});
        }
      }
      setQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      setSubmissions((prev) => prev.filter((s) => s.quizId !== quizId));
      if (editingQuiz?.id === quizId) setEditingQuiz(null);
      if (analyticsQuizId === quizId) setAnalyticsQuizId('all');
      showToast('Quiz deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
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
    try {
      await deleteDoc(doc(db, `quizzes/${quizId}/submissions`, submissionId));
      setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));
      showToast('Submission deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Frost AI Chat Persistence
  const handleCreateFrostThread = async (modelId: FrostModelId): Promise<FrostChatThread> => {
    if (!user) throw new Error('Sign in required');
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
      setFrostThreads((prev) => [thread, ...prev]);
      setActiveFrostThreadId(thread.id);
      return thread;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/frostChats/${thread.id}`);
    }
  };

  const handleSaveFrostThread = async (thread: FrostChatThread) => {
    if (!user) return;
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
      setFrostThreads((prev) =>
        prev.some((t) => t.id === thread.id)
          ? prev.map((t) =>
              t.id === thread.id
                ? { ...thread, title: safeTitle, userEmail: safeEmail, userDisplayName: safeDisplayName }
                : t
            )
          : [{ ...thread, title: safeTitle, userEmail: safeEmail, userDisplayName: safeDisplayName }, ...prev]
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/frostChats/${thread.id}`);
    }
  };

  const handleDeleteFrostThread = async (chatId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, `users/${user.uid}/frostChats`, chatId));
      setFrostThreads((prev) => prev.filter((t) => t.id !== chatId));
      if (activeFrostThreadId === chatId) setActiveFrostThreadId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/frostChats/${chatId}`);
    }
  };

  const handleAdminDeleteAnyChat = async (targetUserId: string, chatId: string) => {
    if (!isAdmin) return;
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

  const handleImportFrostQuestions = (
    title: string,
    description: string,
    questions: QuizQuestion[],
    createNew: boolean
  ) => {
    if (!user) return;
    if (createNew || !editingQuiz) {
      const base = buildStarterQuiz(user.uid, false);
      const totalPoints = Number(questions.reduce((s, q) => s + (Number(q.points) || 0), 0).toFixed(2));
      setEditingQuiz({
        ...base,
        title,
        description,
        longSlug: `${slugifyTitle(title)}-${base.shortCode}`,
        questions,
        totalPoints,
      });
    } else {
      const merged = [...editingQuiz.questions, ...questions];
      const totalPoints = Number(merged.reduce((s, q) => s + (Number(q.points) || 0), 0).toFixed(2));
      setEditingQuiz({
        ...editingQuiz,
        questions: merged,
        totalPoints,
      });
    }
    setActiveTab('builder');
    showToast(`Imported ${questions.length} Frost AI questions into Quiz Builder.`);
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
  // ROUTE 2: CREATOR TESTING / PREVIEWING AN EXAM DIRECTLY
  // =========================================================================
  if (previewExamQuiz) {
    return (
      <ExamRunnerView
        quiz={previewExamQuiz}
        currentUid={user?.uid}
        onExit={() => setPreviewExamQuiz(null)}
        onSubmitted={(sub) => {
          setSubmissions((prev) => (prev.some((s) => s.id === sub.id) ? prev : [sub, ...prev]));
        }}
      />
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
    return <AuthView darkMode={darkMode} onToggleDarkMode={() => setDarkMode((d) => !d)} />;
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

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 flex">
      {/* Left Frosted Workspace Sidebar */}
      <aside className="w-64 shrink-0 hidden lg:flex flex-col fq-frost-bar border-r sticky top-0 h-screen">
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
                onClick={() => {
                  if (item.id === 'builder' && !editingQuiz) {
                    handleCreateNewQuiz(false);
                  } else {
                    setActiveTab(item.id);
                    if ((item.id === 'analytics' || item.id === 'dashboard') && user && quizzes.length > 0) {
                      refreshSubmissions(quizzes, user.uid);
                    }
                  }
                }}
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
            {isAdmin && (
              <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                Unlimited AI Models Active
              </div>
            )}
          </div>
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
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Frosted Top Bar */}
        <header className="h-16 px-6 fq-frost-bar border-b flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-4 min-w-0">
            <div className="lg:hidden">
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

          {/* Mobile Quick Nav */}
          <div className="flex lg:hidden items-center gap-1 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'builder' && !editingQuiz) handleCreateNewQuiz(false);
                  else {
                    setActiveTab(item.id);
                    if ((item.id === 'analytics' || item.id === 'dashboard') && user && quizzes.length > 0) {
                      refreshSubmissions(quizzes, user.uid);
                    }
                  }
                }}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to Light Frost' : 'Switch to Dark Frost'}
              className="lg:hidden p-2 text-slate-700 dark:text-slate-200 fq-frost-soft rounded-xl"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-600" />}
            </button>
            <button
              type="button"
              onClick={() => handleCreateNewQuiz(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 shadow-sm shadow-sky-600/20 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Create New Quiz
            </button>
          </div>
        </header>

        {/* Floating Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900/90 dark:bg-sky-600/95 backdrop-blur-md border border-white/15 rounded-xl shadow-lg">
            {toast}
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {/* TAB: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Welcome back, {user.displayName || user.email?.split('@')[0]}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Build proctored assessments across 40 question types, configure 120 controls, or generate exams with Frost AI.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleCreateNewQuiz(true)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost rounded-xl hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap"
                  >
                    Create Sample Assessment
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('frost_ai')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-700 dark:text-sky-200 bg-sky-500/10 dark:bg-sky-400/15 border border-sky-500/25 rounded-xl hover:bg-sky-500/20 backdrop-blur-md transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Open Frost AI
                  </button>
                </div>
              </div>

              {/* 4-Column Frosted KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 fq-frost rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200/60 dark:divide-slate-800/70">
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total Quizzes</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {quizzes.length}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total Submissions</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {submissions.length}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Average Score</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {avgScoreAll}%
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Live Proctored Examinees</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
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

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => copyQuizQuickLink(qz)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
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
                              className="px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-200 bg-sky-500/12 dark:bg-sky-400/15 rounded-lg hover:bg-sky-500/20"
                            >
                              Edit &amp; Config
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAnalyticsQuizId(qz.id);
                                setActiveTab('analytics');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 fq-frost-soft rounded-lg hover:bg-white/80 dark:hover:bg-slate-800"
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
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-sm shadow-sky-600/20"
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

          {/* TAB: QUIZ BUILDER (40 QUESTION TYPES + 120 CONFIGS) */}
          {activeTab === 'builder' && editingQuiz && (
            <QuizBuilderView
              quiz={editingQuiz}
              onChange={setEditingQuiz}
              onSave={handleSaveQuiz}
              onOpenExamPreview={async (qz) => {
                await handleSaveQuiz(qz);
                setPreviewExamQuiz(qz);
              }}
              onJumpToFrostAI={() => setActiveTab('frost_ai')}
              saving={savingQuiz}
            />
          )}

          {/* TAB: FROST AI STUDIO */}
          {activeTab === 'frost_ai' && (
            <FrostAIView
              userId={user.uid}
              isAdmin={isAdmin}
              threads={frostThreads}
              activeThreadId={activeFrostThreadId}
              onSelectThread={setActiveFrostThreadId}
              onCreateThread={handleCreateFrostThread}
              onSaveThread={handleSaveFrostThread}
              onDeleteThread={handleDeleteFrostThread}
              onImportQuestionsToQuiz={handleImportFrostQuestions}
              hasActiveQuiz={Boolean(editingQuiz)}
            />
          )}

          {/* TAB: LIVE PROCTORING MONITOR */}
          {activeTab === 'proctoring' && (
            <LiveProctoringView
              sessions={liveSessions}
              onSendAction={handleProctorAction}
              onLaunchTestExam={() => {
                const targetQuiz = quizzes[0] || (user ? buildStarterQuiz(user.uid, true) : null);
                if (targetQuiz) {
                  setPreviewExamQuiz(targetQuiz);
                } else {
                  showToast('Please create a quiz first to test live proctoring.');
                }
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
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FrostQuizApp />
    </ErrorBoundary>
  );
}
