import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioTranscriptEntry,
  EvidenceSnapshotRef,
  ProctorWarningEvent,
  QuestionGrade,
  QuizDocument,
  QuizQuestion,
  SubmissionDocument,
  VisitedSiteLog,
} from '../types';
import {
  getExpectedAnswerPreview,
  getUserAnswerPreview,
  gradeQuestionAuto,
  isEmptyAnswer,
  roundScoreValue,
} from '../data/questionTypes';
import { THEME_PRESETS } from '../data/quizConfigs';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { QuestionInteractive } from './QuestionInteractive';
import { generateSafeId, sha256Hex, stripHtmlToText } from '../utils/sanitize';
import { renderRichHtmlWithMath } from '../utils/aiTextFormat';
import { gradeSubZeroOfflineQuestion } from '../utils/subZeroOfflineEngine';
import { checkActiveInternet, useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  flushPendingSubmissions,
  isOfflineSyncError,
  queuePendingSubmission,
  saveCachedPublicQuiz,
  writeSubmissionToFirestore,
} from '../utils/offlineQuizSync';
import {
  CandidateProctorRtcPublisher,
  getProctorWsUrl,
  RtcSignalMessage,
  RtcStreamKind,
} from '../utils/liveProctorRtc';
import {
  Clock,
  ShieldAlert,
  Flag,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Camera,
  Monitor,
  Mic,
  ArrowLeft,
  ArrowRight,
  Send,
  Printer,
  Award,
  Eye,
  Lock,
  WifiOff,
  RefreshCw,
  Maximize2,
  ShieldCheck,
} from 'lucide-react';
import { FrostLogo } from './FrostLogo';

interface ExamRunnerViewProps {
  quiz: QuizDocument;
  currentUid?: string | null;
  onExit?: () => void;
  onSubmitted?: (submission: SubmissionDocument) => Promise<void> | void;
}

function seededShuffle<T>(arr: T[], seedStr: string): T[] {
  const out = [...arr];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function letterGrade(pct: number): string {
  if (pct >= 90) return 'A';
  if (pct >= 80) return 'B';
  if (pct >= 70) return 'C';
  if (pct >= 60) return 'D';
  return 'F';
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function hexToRgba(hex: string, alpha: number, fallback = `rgba(2, 132, 199, ${alpha})`): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallback;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function getContrastTextColor(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

function masteryBandLabel(pct: number, passingPct: number): string {
  if (pct >= 90) return 'Distinction';
  if (pct >= passingPct) return 'Proficient';
  if (pct >= Math.max(0, passingPct - 15)) return 'Developing';
  return 'Needs Review';
}


export const ExamRunnerView: React.FC<ExamRunnerViewProps> = ({
  quiz,
  currentUid,
  onExit,
  onSubmitted,
}) => {
  const config = quiz.config;
  const [phase, setPhase] = useState<'start' | 'exam' | 'submitted'>('start');

  // Start form
  const [candidateName, setCandidateName] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [honorPledgeAccepted, setHonorPledgeAccepted] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Active exam state
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [shuffledOptionsMap, setShuffledOptionsMap] = useState<
    Record<string, QuizQuestion['options']>
  >({});
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [checkedInline, setCheckedInline] = useState<Record<string, QuestionGrade>>({});
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(0);
  const [showCrosscheckModal, setShowCrosscheckModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [examLockedMessage, setExamLockedMessage] = useState<string | null>(null);

  // Timers
  const [totalSecondsLeft, setTotalSecondsLeft] = useState(config.totalTimeMinutes * 60);
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(config.perQuestionSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);

  // Proctoring runtime state (WebRTC live video + serverless Firestore + optional WS relay)
  const sessionIdRef = useRef<string>(generateSafeId('sess'));
  const liveUnsubRef = useRef<(() => void) | null>(null);
  const liveSessionActiveRef = useRef<boolean>(false);
  const rtcPublisherRef = useRef<CandidateProctorRtcPublisher | null>(null);
  const proctorWsRef = useRef<WebSocket | null>(null);
  const rtcFaceConnectedRef = useRef<boolean>(false);
  const rtcScreenConnectedRef = useRef<boolean>(false);
  const terminatedByCreatorRef = useRef<boolean>(false);
  const examStartedAtMsRef = useRef<number>(0);
  const enteredFullscreenRef = useRef<boolean>(false);
  const lastFallbackFramePushAtRef = useRef<number>(0);
  const lastCommandNonceRef = useRef<number>(0);
  const initialEvidenceCapturedRef = useRef<boolean>(false);
  const faceVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const combinedFaceStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioMonitorTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRecRef = useRef<any>(null);
  const blurStartedAtRef = useRef<number | null>(null);

  const isOnline = useOnlineStatus();
  const allowOffline = config.allowOfflineAccess !== false;
  const supportsDisplayMedia =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
  const [startingExam, setStartingExam] = useState(false);
  const [savedOfflinePending, setSavedOfflinePending] = useState(false);
  const [syncingPendingNow, setSyncingPendingNow] = useState(false);
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const [savedDraftMeta, setSavedDraftMeta] = useState<{
    candidateName: string;
    candidateEmail: string;
    activeQuestionIds: string[];
    answers: Record<string, any>;
    flaggedIds: string[];
    currentPage: number;
    elapsedSeconds: number;
    totalSecondsLeft: number;
    warnings: ProctorWarningEvent[];
    visitedSites: VisitedSiteLog[];
    audioTranscripts: AudioTranscriptEntry[];
  } | null>(() => {
    if (config.allowResumeOnRefresh === false) return null;
    try {
      const raw = localStorage.getItem(`fq_exam_draft_${quiz.id}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.activeQuestionIds)) {
        return {
          candidateName: String(parsed.candidateName || ''),
          candidateEmail: String(parsed.candidateEmail || ''),
          activeQuestionIds: parsed.activeQuestionIds,
          answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
          flaggedIds: Array.isArray(parsed.flaggedIds) ? parsed.flaggedIds : [],
          currentPage: Math.max(0, Number(parsed.currentPage) || 0),
          elapsedSeconds: Math.max(0, Number(parsed.elapsedSeconds) || 0),
          totalSecondsLeft: Math.max(0, Number(parsed.totalSecondsLeft) || config.totalTimeMinutes * 60),
          warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
          visitedSites: Array.isArray(parsed.visitedSites) ? parsed.visitedSites : [],
          audioTranscripts: Array.isArray(parsed.audioTranscripts) ? parsed.audioTranscripts : [],
        };
      }
    } catch {}
    return null;
  });

  const [faceReady, setFaceReady] = useState(false);
  const [faceInFrame, setFaceInFrame] = useState(true);
  const [screenReady, setScreenReady] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExtendedDisplay, setIsExtendedDisplay] = useState(false);
  const [rtcFaceLive, setRtcFaceLive] = useState(false);
  const [warnings, setWarnings] = useState<ProctorWarningEvent[]>([]);
  const [visitedSites, setVisitedSites] = useState<VisitedSiteLog[]>([]);
  const [audioTranscripts, setAudioTranscripts] = useState<AudioTranscriptEntry[]>([]);
  const [evidenceUrls, setEvidenceUrls] = useState<EvidenceSnapshotRef[]>([]);
  const [liveBanner, setLiveBanner] = useState<string | null>(null);
  const [proctorFeedMinimized, setProctorFeedMinimized] = useState(false);

  const faceCheckCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceDetectorRef = useRef<any>(null);
  const faceDetectorBrokenRef = useRef<boolean>(false);
  const consecutiveMissingChecksRef = useRef<number>(0);
  const lastFaceMissingWarnAtRef = useRef<number>(0);
  const lastMultiMonitorWarnAtRef = useRef<number>(0);
  const wasOnlineRef = useRef<boolean>(isOnline);

  // Final result state
  const [finalSubmission, setFinalSubmission] = useState<SubmissionDocument | null>(null);
  const [aiFeedbackText, setAiFeedbackText] = useState<string>('');

  const activeQuestionsRef = useRef(activeQuestions);
  activeQuestionsRef.current = activeQuestions;
  const submittingRef = useRef(submitting);
  submittingRef.current = submitting;
  const liveBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalizeSubmissionRef = useRef<(disqualified?: boolean) => Promise<void>>(async () => {});
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastInactivityWarnAtRef = useRef<number>(0);

  const warningsRef = useRef(warnings);
  warningsRef.current = warnings;
  const visitedSitesRef = useRef(visitedSites);
  visitedSitesRef.current = visitedSites;
  const audioRef = useRef(audioTranscripts);
  audioRef.current = audioTranscripts;
  const evidenceRef = useRef(evidenceUrls);
  evidenceRef.current = evidenceUrls;
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const elapsedRef = useRef(elapsedSeconds);
  elapsedRef.current = elapsedSeconds;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const totalSecondsLeftRef = useRef(totalSecondsLeft);
  totalSecondsLeftRef.current = totalSecondsLeft;

  const showLiveBanner = useCallback((msg: string | null, durationMs = 5000) => {
    if (liveBannerTimerRef.current) {
      clearTimeout(liveBannerTimerRef.current);
      liveBannerTimerRef.current = null;
    }
    setLiveBanner(msg);
    if (msg && durationMs > 0) {
      liveBannerTimerRef.current = setTimeout(() => {
        setLiveBanner(null);
        liveBannerTimerRef.current = null;
      }, durationMs);
    }
  }, []);

  // Pagination calculation
  const pages = useMemo(() => {
    if (activeQuestions.length === 0) return [];
    if (config.paginationMode === 'all_in_one') {
      return [activeQuestions];
    }
    if (config.paginationMode === 'one_per_page') {
      return activeQuestions.map((q) => [q]);
    }
    if (config.paginationMode === 'by_section') {
      const map = new Map<string, QuizQuestion[]>();
      activeQuestions.forEach((q) => {
        const sec = q.section || 'Section 1';
        if (!map.has(sec)) map.set(sec, []);
        map.get(sec)!.push(q);
      });
      return Array.from(map.values());
    }
    const perPage = Math.max(1, config.questionsPerPage || 5);
    const chunks: QuizQuestion[][] = [];
    for (let i = 0; i < activeQuestions.length; i += perPage) {
      chunks.push(activeQuestions.slice(i, i + perPage));
    }
    return chunks;
  }, [activeQuestions, config.paginationMode, config.questionsPerPage]);

  const currentPageQuestions = pages[currentPage] || [];

  // Capture JPEG snapshot from a video element
  const captureFrame = (videoEl: HTMLVideoElement | null, width = 320, quality = 0.5): string | null => {
    if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return null;
    const ratio = videoEl.videoHeight / videoEl.videoWidth;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.max(1, Math.round(width * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  // Generate real-time telemetry frame for examinee monitor if screen-sharing is restricted
  const generateTelemetryScreenFrame = (
    qIndex: number,
    totalQ: number,
    secondsRemain: number,
    warnCount: number
  ): string => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 360;
      canvas.height = 225;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      // Deep frosted canvas background
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 360, 225);

      // Gradient frosted header bar
      const grad = ctx.createLinearGradient(0, 0, 360, 0);
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(1, '#0369a1');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 360, 32);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.fillText('LIVE EXAM VIEWPORT · CANDIDATE FEED', 12, 21);

      // Inner card
      ctx.fillStyle = '#111827';
      ctx.fillRect(12, 42, 336, 134);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.strokeRect(12, 42, 336, 134);

      // Question indicator
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Question ${qIndex + 1} of ${Math.max(1, totalQ)}`, 24, 72);

      // Question meta
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      const mins = Math.floor(secondsRemain / 60);
      const secs = Math.max(0, secondsRemain % 60);
      ctx.fillText(`Timer: ${mins}:${secs < 10 ? '0' : ''}${secs} remaining`, 24, 98);
      ctx.fillText(`Proctor status: Active (${warnCount} warnings logged)`, 24, 122);
      ctx.fillText(`Candidate: Active in exam environment`, 24, 146);

      // Progress bar
      const progressWidth = Math.max(12, (336 * (qIndex + 1)) / Math.max(1, totalQ));
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(12, 186, progressWidth, 5);

      // Heartbeat watermark
      ctx.fillStyle = '#64748b';
      ctx.font = '9px monospace';
      ctx.fillText(`FROSTQUIZ SECURE STREAM · ${new Date().toLocaleTimeString()}`, 12, 212);

      return canvas.toDataURL('image/jpeg', 0.5);
    } catch {
      return '';
    }
  };

  const uploadEvidenceSnapshot = async (kind: 'face' | 'screen', label: string) => {
    const dataUrl = captureFrame(
      kind === 'face' ? faceVideoRef.current : screenVideoRef.current,
      320,
      0.5
    );
    if (!dataUrl || dataUrl.length > 90_000) return null;
    const ref: EvidenceSnapshotRef = {
      id: generateSafeId('ev'),
      kind,
      url: dataUrl,
      label,
      timestamp: new Date().toISOString(),
    };
    setEvidenceUrls((prev) => {
      const merged = [ref, ...prev];
      const priority = merged.filter((item) => !item.label.startsWith('Offline Audit'));
      const periodic = merged.filter((item) => item.label.startsWith('Offline Audit'));
      const kept: EvidenceSnapshotRef[] = [];
      let totalChars = 0;

      for (const item of [...priority, ...periodic]) {
        if (kept.length >= 22) break;
        const size = item.url.length + 128;
        if (totalChars + size > 380_000 && kept.length >= 4) continue;
        kept.push(item);
        totalChars += size;
      }
      return kept;
    });
    return ref;
  };

  const getRtcStreamForKind = useCallback((kind: RtcStreamKind): MediaStream | null => {
    if (kind === 'screen') {
      const scr = screenStreamRef.current;
      if (!scr || scr.getVideoTracks().every((t) => t.readyState !== 'live')) return null;
      return scr;
    }
    const videoTracks = faceStreamRef.current?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
    const audioTracks = micStreamRef.current?.getAudioTracks().filter((t) => t.readyState === 'live') || [];
    if (videoTracks.length === 0) return null;
    const stream = new MediaStream([...videoTracks, ...audioTracks]);
    combinedFaceStreamRef.current = stream;
    return stream;
  }, []);

  const cleanupProctoring = useCallback((submitted: boolean) => {
    if (rtcPublisherRef.current) {
      rtcPublisherRef.current.stop();
      rtcPublisherRef.current = null;
    }
    rtcFaceConnectedRef.current = false;
    rtcScreenConnectedRef.current = false;
    setRtcFaceLive(false);

    if (proctorWsRef.current) {
      try {
        if (proctorWsRef.current.readyState === WebSocket.OPEN) {
          proctorWsRef.current.send(
            JSON.stringify({ type: 'student:leave', submitted })
          );
        }
        proctorWsRef.current.close();
      } catch {}
      proctorWsRef.current = null;
    }

    if (liveUnsubRef.current) {
      liveUnsubRef.current();
      liveUnsubRef.current = null;
    }
    if (liveSessionActiveRef.current) {
      liveSessionActiveRef.current = false;
      if (!terminatedByCreatorRef.current) {
        updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
          status: submitted ? 'submitted' : 'terminated',
          lastHeartbeatAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
    if (audioMonitorTimerRef.current) {
      clearInterval(audioMonitorTimerRef.current);
      audioMonitorTimerRef.current = null;
    }
    try {
      audioCtxRef.current?.close().catch(() => {});
    } catch {}
    audioCtxRef.current = null;
    faceStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    faceStreamRef.current = null;
    screenStreamRef.current = null;
    micStreamRef.current = null;
    combinedFaceStreamRef.current = null;
    try {
      speechRecRef.current?.stop();
    } catch {}
    speechRecRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (liveBannerTimerRef.current) {
        clearTimeout(liveBannerTimerRef.current);
      }
      cleanupProctoring(false);
    };
  }, [cleanupProctoring]);

  // Cache quiz locally whenever allowed so it remains accessible offline
  useEffect(() => {
    if (allowOffline) {
      saveCachedPublicQuiz(quiz);
    }
  }, [quiz, allowOffline]);

  // Persist local draft progress + proctor state during active exam when allowResumeOnRefresh is enabled
  useEffect(() => {
    if (phase !== 'exam' || config.allowResumeOnRefresh === false || activeQuestions.length === 0) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          `fq_exam_draft_${quiz.id}`,
          JSON.stringify({
            candidateName,
            candidateEmail,
            activeQuestionIds: activeQuestions.map((q) => q.id),
            answers,
            flaggedIds: Array.from(flaggedIds),
            currentPage,
            elapsedSeconds,
            totalSecondsLeft,
            warnings: warnings.slice(0, 50),
            visitedSites: visitedSites.slice(0, 40),
            audioTranscripts: audioTranscripts.slice(0, 50),
            updatedAt: Date.now(),
          })
        );
      } catch {
        // Ignore quota errors
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [
    phase,
    config.allowResumeOnRefresh,
    quiz.id,
    candidateName,
    candidateEmail,
    activeQuestions,
    answers,
    flaggedIds,
    currentPage,
    elapsedSeconds,
    totalSecondsLeft,
    warnings,
    visitedSites,
    audioTranscripts,
  ]);

  // Automatically flush queued offline submission if connectivity returns on the Score Screen
  useEffect(() => {
    if (phase !== 'submitted' || !savedOfflinePending || !isOnline || !finalSubmission) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const internetOk = await checkActiveInternet();
      if (!internetOk || cancelled) return;
      const res = await flushPendingSubmissions((syncedSub) => {
        if (!cancelled && syncedSub.id === finalSubmission.id) {
          setSavedOfflinePending(false);
          setSyncErrorMessage(null);
          void onSubmitted?.(syncedSub);
        }
      });
      if (!cancelled && res.firstError) {
        setSyncErrorMessage(res.firstError);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, savedOfflinePending, isOnline, finalSubmission, onSubmitted]);

  // Finalize and submit exam (online direct write, or offline local queue + auto-sync when allowed)
  const finalizeSubmission = useCallback(
    async (disqualified = false) => {
      if (submittingRef.current || phaseRef.current === 'submitted') return;

      const onlineNow = await checkActiveInternet();
      if (!onlineNow && !allowOffline) {
        setShowCrosscheckModal(false);
        showLiveBanner(
          'Internet connection required to finish and submit your exam. Your answers are preserved on screen — reconnect to submit.',
          6000
        );
        return;
      }

      submittingRef.current = true;
      setSubmitting(true);
      setShowCrosscheckModal(false);

      try {
        // Capture closing proctor evidence snapshot before tearing down streams
        let closingEvidence = evidenceRef.current;
        if (config.proctoringEnabled) {
          const added: EvidenceSnapshotRef[] = [];
          const faceCloseUrl = captureFrame(faceVideoRef.current, 320, 0.5);
          if (faceCloseUrl && faceCloseUrl.length <= 90_000) {
            added.push({
              id: generateSafeId('ev'),
              kind: 'face',
              url: faceCloseUrl,
              label: 'Exam Finish Face Check',
              timestamp: new Date().toISOString(),
            });
          }
          const screenCloseUrl = captureFrame(screenVideoRef.current, 320, 0.5);
          if (screenCloseUrl && screenCloseUrl.length <= 90_000) {
            added.push({
              id: generateSafeId('ev'),
              kind: 'screen',
              url: screenCloseUrl,
              label: 'Exam Finish Screen Display',
              timestamp: new Date().toISOString(),
            });
          }
          if (added.length > 0) {
            closingEvidence = [...added, ...closingEvidence].slice(0, 24);
            setEvidenceUrls(closingEvidence);
          }
        }

        let authHeaders: Record<string, string> = {};
        try {
          const token = await auth.currentUser?.getIdToken();
          if (token) authHeaders = { Authorization: `Bearer ${token}` };
        } catch {}

        const currentAnswers = answersRef.current;
        const grades: Record<string, QuestionGrade> = {};
        let rawTotal = 0;
        let maxTotal = 0;
        let hasPendingManual = false;

        const examQuestions = activeQuestionsRef.current;
        for (const q of examQuestions) {
          const g = gradeQuestionAuto(q, currentAnswers[q.id], config);
          // Optional Frost AI grading for subjective items if gradingMode === 'ai_assisted' and online
          if (onlineNow && g.needsManualReview && config.gradingMode === 'ai_assisted' && !isEmptyAnswer(currentAnswers[q.id])) {
            try {
              const aiRes = await fetch('/api/frost/grade', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders },
                body: JSON.stringify({
                  modelId: config.aiGradingModel || 'frost-1.5',
                  questionPrompt: stripHtmlToText(q.promptHtml),
                  expectedCorrection: stripHtmlToText(q.correctionHtml),
                  candidateAnswer: currentAnswers[q.id],
                  maxPoints: q.points,
                  decimalPrecision: config.allowDecimalPoints ? config.decimalPrecision : 0,
                  strictness: config.aiGradingStrictness,
                }),
              });
              if (aiRes.ok) {
                const aiData = await aiRes.json();
                const earned = Number(aiData.earnedPoints) || 0;
                grades[q.id] = {
                  earnedPoints: earned,
                  maxPoints: q.points,
                  isCorrect: earned >= q.points * 0.99,
                  isPartial: earned > 0 && earned < q.points * 0.99,
                  gradedBy: 'ai',
                  feedback: aiData.feedback,
                  needsManualReview: false,
                };
              } else {
                grades[q.id] = g;
                hasPendingManual = true;
              }
            } catch {
              const offlineGrade = gradeSubZeroOfflineQuestion(
                stripHtmlToText(q.correctionHtml),
                currentAnswers[q.id],
                q.points,
                q.acceptedAnswers
              );
              grades[q.id] = {
                earnedPoints: offlineGrade.earnedPoints,
                maxPoints: q.points,
                isCorrect: offlineGrade.isCorrect,
                isPartial: offlineGrade.isPartial,
                gradedBy: 'ai',
                feedback: offlineGrade.feedback,
                needsManualReview: false,
              };
            }
          } else if (!onlineNow && g.needsManualReview && config.gradingMode === 'ai_assisted' && !isEmptyAnswer(currentAnswers[q.id])) {
            const offlineGrade = gradeSubZeroOfflineQuestion(
              stripHtmlToText(q.correctionHtml),
              currentAnswers[q.id],
              q.points,
              q.acceptedAnswers
            );
            grades[q.id] = {
              earnedPoints: offlineGrade.earnedPoints,
              maxPoints: q.points,
              isCorrect: offlineGrade.isCorrect,
              isPartial: offlineGrade.isPartial,
              gradedBy: 'ai',
              feedback: offlineGrade.feedback,
              needsManualReview: false,
            };
          } else {
            grades[q.id] = g;
            if (g.needsManualReview) hasPendingManual = true;
          }
          rawTotal += grades[q.id].earnedPoints;
          maxTotal += grades[q.id].maxPoints;
        }

        // Proctor penalty deduction or disqualification
        if (config.deductPointsPerWarning > 0 && warningsRef.current.length > 0) {
          const deducted = rawTotal - warningsRef.current.length * config.deductPointsPerWarning;
          rawTotal = config.clampMinimumScoreZero !== false ? Math.max(0, deducted) : deducted;
        }
        if (disqualified) {
          rawTotal = 0;
        }

        const finalScore = roundScoreValue(rawTotal, config);
        const roundedMax = roundScoreValue(maxTotal, config);
        const pct =
          roundedMax > 0
            ? Math.max(0, Math.min(100, Math.round((finalScore / roundedMax) * 10000) / 100))
            : 0;
        const passed = !disqualified && pct >= config.passingScorePercent;

        const submission: SubmissionDocument = {
          id: generateSafeId('sub'),
          quizId: quiz.id,
          quizOwnerId: quiz.ownerId,
          candidateName: candidateName.trim() || 'Candidate',
          candidateEmail: candidateEmail.trim() || 'candidate@example.com',
          ...(currentUid ? { submittedByUid: currentUid } : {}),
          answers: currentAnswers,
          grades,
          score: finalScore,
          maxScore: roundedMax,
          percentage: pct,
          passed,
          gradingStatus: hasPendingManual ? 'pending_manual' : 'auto_graded',
          proctorWarningsCount: warningsRef.current.length,
          proctorWarnings: warningsRef.current.slice(0, 100),
          visitedSites: visitedSitesRef.current.slice(0, 80),
          audioTranscripts: audioRef.current.slice(0, 120),
          evidenceUrls: closingEvidence.slice(0, 24),
          timeSpentSeconds: elapsedRef.current,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        // Record attempt ID + count locally for maxResponsesPerUser enforcement
        try {
          const emailLower = candidateEmail.trim().toLowerCase();
          const attemptKey = `fq_attempts_${quiz.id}_${emailLower}`;
          const attemptIdsKey = `fq_attempt_ids_${quiz.id}_${emailLower}`;
          const attemptLegacyAtKey = `fq_attempt_legacy_at_${quiz.id}_${emailLower}`;
          const nowMs = Date.now();
          let existingIds: Array<{ id: string; at: number }> = [];
          try {
            const parsed = JSON.parse(localStorage.getItem(attemptIdsKey) || '[]');
            if (Array.isArray(parsed)) {
              existingIds = parsed.filter((x) => x && typeof x.id === 'string');
            }
          } catch {}
          const nextIds = [...existingIds, { id: submission.id, at: nowMs }];
          localStorage.setItem(attemptIdsKey, JSON.stringify(nextIds));
          localStorage.setItem(attemptKey, String(nextIds.length));
          localStorage.setItem(attemptLegacyAtKey, String(nowMs));
        } catch {}

        // Clear saved progress draft upon submission
        try {
          localStorage.removeItem(`fq_exam_draft_${quiz.id}`);
          setSavedDraftMeta(null);
        } catch {}

        // 1. Persist submission + non-PII attemptReceipt atomically to Firestore (or queue offline)
        let queuedOffline = false;
        if (onlineNow) {
          try {
            await writeSubmissionToFirestore(submission);
          } catch (fsErr: any) {
            console.warn('Firestore submission write notice:', fsErr);
            if (allowOffline && isOfflineSyncError(fsErr)) {
              queuePendingSubmission(submission);
              queuedOffline = true;
            } else if (!allowOffline && isOfflineSyncError(fsErr)) {
              showLiveBanner(
                'Unable to finish exam while offline. Please reconnect to the internet and click Submit Exam again.',
                6000
              );
              return;
            } else if (allowOffline) {
              queuePendingSubmission(submission);
              queuedOffline = true;
            }
          }
        } else {
          queuePendingSubmission(submission);
          queuedOffline = true;
        }
        setSavedOfflinePending(queuedOffline);

        // 2. Notify parent workspace callback (updates local state immediately in preview)
        await onSubmitted?.(submission);

        cleanupProctoring(true);
        setFinalSubmission(submission);
        setPhase('submitted');

        // Optional Frost AI personalized summary (online only)
        if (onlineNow && config.showAiFeedbackSummary) {
          const missed = examQuestions
            .filter((q) => !grades[q.id]?.isCorrect)
            .map((q) => stripHtmlToText(q.promptHtml).slice(0, 60));
          fetch('/api/frost/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              quizTitle: quiz.title,
              candidateName: submission.candidateName,
              score: finalScore,
              maxScore: roundedMax,
              percentage: pct,
              missedTopics: missed,
            }),
          })
            .then((r) => r.json())
            .then((d) => {
              if (d?.feedback) setAiFeedbackText(d.feedback);
            })
            .catch(() => {});
        }
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [allowOffline, candidateEmail, candidateName, cleanupProctoring, config, currentUid, onSubmitted, quiz.id, quiz.ownerId, quiz.title, showLiveBanner]
  );

  finalizeSubmissionRef.current = finalizeSubmission;

  // Trigger a proctor warning & check limits
  const logProctorWarning = useCallback(
    async (
      type: ProctorWarningEvent['type'],
      message: string,
      severity: ProctorWarningEvent['severity'] = 'medium',
      siteInfo?: VisitedSiteLog
    ) => {
      if (phaseRef.current !== 'exam' || !config.proctoringEnabled) return;

      let evidenceId: string | undefined;
      if (config.captureEvidenceOnWarning) {
        const faceEv = await uploadEvidenceSnapshot('face', `Warning: ${type}`);
        await uploadEvidenceSnapshot('screen', `Screen on ${type}`);
        evidenceId = faceEv?.id;
      }

      const evt: ProctorWarningEvent = {
        id: generateSafeId('warn'),
        type,
        message,
        severity,
        timestamp: new Date().toISOString(),
        ...(evidenceId ? { evidenceId } : {}),
      };

      const nextWarnings = [evt, ...warningsRef.current].slice(0, 50);
      const nextCount = nextWarnings.length;
      setWarnings(nextWarnings);

      const nextSites = siteInfo ? [siteInfo, ...visitedSitesRef.current].slice(0, 40) : visitedSitesRef.current;
      if (siteInfo) {
        setVisitedSites(nextSites);
      }

      if (config.playChimeOnProctorWarning) {
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.16);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.19);
            setTimeout(() => ctx.close().catch(() => {}), 300);
          }
        } catch {}
      }

      if (config.showWarningBannerToCandidate) {
        showLiveBanner(`Proctor Warning (${nextCount}/${config.maxProctorWarnings}): ${message}`, 5000);
      }

      if (liveSessionActiveRef.current) {
        const faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
        let screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
        if (!screenFrame) {
          screenFrame = generateTelemetryScreenFrame(
            currentPageRef.current,
            activeQuestionsRef.current.length,
            totalSecondsLeftRef.current,
            nextCount
          );
        }
        updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
          warnings: nextWarnings,
          warningsCount: nextCount,
          visitedSites: nextSites,
          status: 'warning',
          ...(faceFrame && faceFrame.length < 200_000 ? { latestFaceFrame: faceFrame } : {}),
          ...(screenFrame && screenFrame.length < 300_000 ? { latestScreenFrame: screenFrame } : {}),
          lastHeartbeatAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      const tabSwitchCount = nextWarnings.filter(
        (w) => w.type === 'tab_switch' || w.type === 'window_blur'
      ).length;
      const fullscreenExitCount = nextWarnings.filter((w) => w.type === 'fullscreen_exit').length;
      const audioEventCount = nextWarnings.filter((w) => w.type === 'audio_speech').length;

      const hitLimit =
        nextCount >= config.maxProctorWarnings ||
        (config.maxTabSwitches > 0 && tabSwitchCount >= config.maxTabSwitches) ||
        (config.maxFullscreenExits > 0 && fullscreenExitCount >= config.maxFullscreenExits) ||
        (config.maxAudioNoiseEvents > 0 && audioEventCount >= config.maxAudioNoiseEvents);

      if (hitLimit) {
        if (config.actionOnProctorLimit === 'auto_submit') {
          finalizeSubmissionRef.current(false);
        } else if (config.actionOnProctorLimit === 'disqualify') {
          finalizeSubmissionRef.current(true);
        } else if (config.actionOnProctorLimit === 'lock') {
          setExamLockedMessage('Exam locked: Maximum proctor warning limit reached. Contact your proctor or submit now.');
        }
      }
    },
    [config, showLiveBanner]
  );

  // Reusable media acquisition helpers for initial start & live widget re-enable
  const startWebcamProctoring = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      faceStreamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setFaceReady(false);
          rtcPublisherRef.current?.notifyStreamUpdated('face');
          if (phaseRef.current === 'exam' && config.proctoringEnabled) {
            logProctorWarning('face_missing', 'Camera feed disconnected during exam.', 'high');
          }
        };
      }
      if (faceVideoRef.current) {
        faceVideoRef.current.srcObject = stream;
        faceVideoRef.current.play().catch(() => {});
      }
      setFaceReady(true);
      rtcPublisherRef.current?.notifyStreamUpdated('face');
      return true;
    } catch {
      setFaceReady(false);
      return false;
    }
  }, [config.proctoringEnabled, logProctorWarning]);

  const startScreenProctoring = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    try {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 24 } },
      });
      screenStreamRef.current = screenStream;
      const track = screenStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setScreenReady(false);
          rtcPublisherRef.current?.notifyStreamUpdated('screen');
          if (phaseRef.current === 'exam' && config.proctoringEnabled) {
            logProctorWarning(
              'screen_share_stopped',
              'Candidate stopped screen sharing during exam.',
              'high'
            );
          }
        };
      }
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = screenStream;
        screenVideoRef.current.play().catch(() => {});
      }
      setScreenReady(true);
      rtcPublisherRef.current?.notifyStreamUpdated('screen');
      return true;
    } catch {
      setScreenReady(false);
      return false;
    }
  }, [config.proctoringEnabled, logProctorWarning]);

  const startMicProctoring = useCallback(async () => {
    let gotAudio = false;
    let lastSpeechAt = 0;

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        micStreamRef.current?.getTracks().forEach((t) => t.stop());
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        micStreamRef.current = audioStream;
        const audioTrack = audioStream.getAudioTracks()[0];
        if (audioTrack) {
          audioTrack.onended = () => {
            setMicReady(false);
            if (phaseRef.current === 'exam' && config.proctoringEnabled) {
              logProctorWarning('audio_speech', 'Microphone disconnected during exam.', 'high');
            }
          };
        }
        gotAudio = true;

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          try {
            audioCtxRef.current?.close().catch(() => {});
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const source = ctx.createMediaStreamSource(audioStream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            const dataArr = new Uint8Array(analyser.frequencyBinCount);
            let highFrames = 0;
            let lastNoiseLogAt = 0;

            if (audioMonitorTimerRef.current) clearInterval(audioMonitorTimerRef.current);
            audioMonitorTimerRef.current = setInterval(() => {
              if (phaseRef.current !== 'exam') return;
              analyser.getByteTimeDomainData(dataArr);
              let sumSq = 0;
              for (let i = 0; i < dataArr.length; i++) {
                const v = (dataArr[i] - 128) / 128;
                sumSq += v * v;
              }
              const rms = Math.sqrt(sumSq / dataArr.length);
              if (rms > 0.08) {
                highFrames += 1;
              } else {
                highFrames = Math.max(0, highFrames - 1);
              }
              const now = Date.now();
              if (highFrames >= 4 && now - lastSpeechAt > 7000 && now - lastNoiseLogAt > 9000) {
                lastNoiseLogAt = now;
                highFrames = 0;
                const entry: AudioTranscriptEntry = {
                  id: generateSafeId('aud'),
                  text: '[Voice / sustained microphone audio detected]',
                  timestamp: new Date().toISOString(),
                  flagged: true,
                };
                const nextAudio = [entry, ...audioRef.current].slice(0, 50);
                setAudioTranscripts((prev) => [entry, ...prev].slice(0, 120));
                if (liveSessionActiveRef.current) {
                  updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
                    audioTranscripts: nextAudio,
                    lastHeartbeatAt: new Date().toISOString(),
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});
                }
                if (config.maxAudioNoiseEvents > 0) {
                  logProctorWarning('audio_speech', 'Sustained microphone speech or noise detected.', 'medium');
                }
              }
            }, 400);
          } catch {}
        }
      } catch {}
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        speechRecRef.current?.stop();
      } catch {}
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = 'en-US';
        rec.onresult = (event: any) => {
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              const spoken = String(event.results[i][0].transcript || '').trim();
              if (!spoken) continue;
              lastSpeechAt = Date.now();
              const entry: AudioTranscriptEntry = {
                id: generateSafeId('aud'),
                text: spoken,
                timestamp: new Date().toISOString(),
                flagged: spoken.split(' ').length >= 3,
              };
              const nextAudio = [entry, ...audioRef.current].slice(0, 50);
              setAudioTranscripts((prev) => [entry, ...prev].slice(0, 120));
              if (liveSessionActiveRef.current) {
                updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
                  audioTranscripts: nextAudio,
                  lastHeartbeatAt: new Date().toISOString(),
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            }
          }
        };
        rec.onstart = () => {
          setMicReady(true);
        };
        rec.onerror = () => {
          if (!micStreamRef.current) setMicReady(false);
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {}
    }

    setMicReady(gotAudio);
    if (gotAudio) {
      rtcPublisherRef.current?.notifyStreamUpdated('face');
    }
    return gotAudio;
  }, [config.maxAudioNoiseEvents, config.proctoringEnabled, logProctorWarning]);

  // Start exam handler (validates online/offline policy, Name, Email, Expiry, Passcode, Pool, and initiates Proctoring)
  const beginExamSession = async (resumeDraft = false) => {
    setStartError(null);
    setStartingExam(true);
    try {
      const onlineNow = await checkActiveInternet();
      if (!onlineNow && !allowOffline) {
        setStartError(
          'Internet connection is required to start this exam. Please connect to Wi-Fi or mobile data and try again.'
        );
        return;
      }

      const activeName = resumeDraft && savedDraftMeta?.candidateName
        ? savedDraftMeta.candidateName
        : candidateName;
      const activeEmail = resumeDraft && savedDraftMeta?.candidateEmail
        ? savedDraftMeta.candidateEmail
        : candidateEmail;
      if (resumeDraft && savedDraftMeta) {
        if (!candidateName && savedDraftMeta.candidateName) setCandidateName(savedDraftMeta.candidateName);
        if (!candidateEmail && savedDraftMeta.candidateEmail) setCandidateEmail(savedDraftMeta.candidateEmail);
      }

      if (config.requireNameField && !activeName.trim()) {
        setStartError('Please enter your full name.');
        return;
      }
      if (config.requireEmailField && !activeEmail.trim()) {
        setStartError('Please enter your email address.');
        return;
      }
    if (!config.isPublished || quiz.status === 'archived') {
      setStartError('This assessment is currently closed and not accepting responses.');
      return;
    }
    if (config.scheduledStartAt && new Date(config.scheduledStartAt).getTime() > Date.now()) {
      setStartError(`This assessment opens at ${new Date(config.scheduledStartAt).toLocaleString()}.`);
      return;
    }
    if (config.expiryDateAt) {
      const graceMs = (config.lateSubmissionGraceMinutes || 0) * 60_000;
      if (new Date(config.expiryDateAt).getTime() + graceMs < Date.now()) {
        setStartError('This assessment link has expired.');
        return;
      }
    }
    if (config.requireAccessPasscode && passcodeInput.trim() !== config.accessPasscode.trim()) {
      setStartError('Invalid access passcode.');
      return;
    }
    if (config.allowedEmailDomains.trim()) {
      const allowed = config.allowedEmailDomains
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
      const emailLower = activeEmail.trim().toLowerCase();
      if (!allowed.some((domain) => emailLower.endsWith(domain))) {
        setStartError(`Only emails from ${allowed.join(', ')} are allowed.`);
        return;
      }
    }
      if (config.requireHonorCodePledge && !honorPledgeAccepted && !resumeDraft) {
        setStartError('Please accept the Academic Honor Code pledge before starting.');
        return;
      }
    if (config.maxResponsesPerUser > 0 && activeEmail.trim()) {
      try {
        const emailLower = activeEmail.trim().toLowerCase();
        const attemptKey = `fq_attempts_${quiz.id}_${emailLower}`;
        const attemptIdsKey = `fq_attempt_ids_${quiz.id}_${emailLower}`;
        const attemptLegacyAtKey = `fq_attempt_legacy_at_${quiz.id}_${emailLower}`;

        let records: Array<{ id: string; at: number }> = [];
        try {
          const parsed = JSON.parse(localStorage.getItem(attemptIdsKey) || '[]');
          if (Array.isArray(parsed)) {
            records = parsed.filter((x) => x && typeof x.id === 'string');
          }
        } catch {}

        let legacyUsed = Number(localStorage.getItem(attemptKey) || '0');
        const legacyAt = Number(localStorage.getItem(attemptLegacyAtKey) || '0');

        if (onlineNow) {
          // Check creator retakeGrant (written whenever a response is deleted)
          let grantedAtMs = 0;
          try {
            const emailHash = await sha256Hex(`${quiz.id}:${emailLower}`);
            const grantSnap = await getDoc(doc(db, `quizzes/${quiz.id}/retakeGrants`, emailHash));
            if (grantSnap.exists()) {
              grantedAtMs = Number(grantSnap.data()?.grantedAtMs || 0);
            }
          } catch {}

          // Prune tracked submission IDs whose receipts were deleted or invalidated by retakeGrant
          if (records.length > 0) {
            const surviving: Array<{ id: string; at: number }> = [];
            for (const rec of records) {
              if (grantedAtMs > 0 && Number(rec.at || 0) <= grantedAtMs) {
                continue;
              }
              try {
                const receiptSnap = await getDoc(doc(db, `quizzes/${quiz.id}/attemptReceipts`, rec.id));
                if (receiptSnap.exists()) {
                  surviving.push(rec);
                }
              } catch {
                surviving.push(rec);
              }
            }
            records = surviving;
            localStorage.setItem(attemptIdsKey, JSON.stringify(records));
            localStorage.setItem(attemptKey, String(records.length));
            legacyUsed = records.length;
          } else if (legacyUsed > 0 && grantedAtMs > 0 && (legacyAt === 0 || legacyAt <= grantedAtMs)) {
            // Legacy local attempt counter cleared because creator deleted the candidate's response
            legacyUsed = 0;
            localStorage.setItem(attemptKey, '0');
            localStorage.removeItem(attemptLegacyAtKey);
          }
        }

        const effectiveUsed = records.length > 0 ? records.length : legacyUsed;
        if (effectiveUsed >= config.maxResponsesPerUser) {
          setStartError(
            `Attempt limit reached (${effectiveUsed}/${config.maxResponsesPerUser} allowed response(s) for this email).`
          );
          return;
        }
      } catch {}
    }
    if (quiz.questions.length === 0) {
      setStartError('This quiz has no questions yet.');
      return;
    }

    // Prepare Question Pool & Randomization (or restore saved draft)
    let pool: QuizQuestion[] = [];
    if (resumeDraft && savedDraftMeta && savedDraftMeta.activeQuestionIds.length > 0) {
      const qById = new Map<string, QuizQuestion>(quiz.questions.map((q) => [q.id, q]));
      pool = savedDraftMeta.activeQuestionIds
        .map((qid) => qById.get(qid))
        .filter((q): q is QuizQuestion => Boolean(q));
    }
    if (pool.length === 0) {
      const seedKey = config.seedRandomByEmail
        ? `${quiz.id}:${activeEmail.trim().toLowerCase()}`
        : `${quiz.id}:${Date.now()}`;
      pool = [...quiz.questions];
      if (config.randomizeQuestions) {
        pool = seededShuffle(pool, seedKey);
      }
      if (config.useQuestionPool && config.questionPoolCount > 0 && pool.length > config.questionPoolCount) {
        pool = pool.slice(0, config.questionPoolCount);
      }
    }

    const optSeedKey = config.seedRandomByEmail
      ? `${quiz.id}:${activeEmail.trim().toLowerCase()}`
      : `${quiz.id}:${Date.now()}`;
    const optMap: Record<string, QuizQuestion['options']> = {};
    pool.forEach((q) => {
      if (config.randomizeOptions && q.options.length > 1) {
        if (config.keepLastOptionFixed) {
          const head = seededShuffle(q.options.slice(0, -1), `${optSeedKey}:${q.id}`);
          optMap[q.id] = [...head, q.options[q.options.length - 1]];
        } else {
          optMap[q.id] = seededShuffle(q.options, `${optSeedKey}:${q.id}`);
        }
      } else {
        optMap[q.id] = q.options;
      }
    });

    setActiveQuestions(pool);
    setShuffledOptionsMap(optMap);
    if (resumeDraft && savedDraftMeta) {
      setAnswers(savedDraftMeta.answers);
      setFlaggedIds(new Set(savedDraftMeta.flaggedIds));
      setTotalSecondsLeft(savedDraftMeta.totalSecondsLeft);
      setElapsedSeconds(savedDraftMeta.elapsedSeconds);
      setCurrentPage(savedDraftMeta.currentPage);
      setQuestionSecondsLeft(pool[0]?.perQuestionSeconds || config.perQuestionSeconds);
      if (savedDraftMeta.warnings?.length) setWarnings(savedDraftMeta.warnings);
      if (savedDraftMeta.visitedSites?.length) setVisitedSites(savedDraftMeta.visitedSites);
      if (savedDraftMeta.audioTranscripts?.length) setAudioTranscripts(savedDraftMeta.audioTranscripts);
    } else {
      setTotalSecondsLeft(config.totalTimeMinutes * 60);
      setQuestionSecondsLeft(pool[0]?.perQuestionSeconds || config.perQuestionSeconds);
      setElapsedSeconds(0);
      setCurrentPage(0);
    }

    // Initialize strict proctoring checks, media, WebRTC publisher, & Firestore session
    if (config.proctoringEnabled) {
      terminatedByCreatorRef.current = false;
      enteredFullscreenRef.current = false;
      rtcFaceConnectedRef.current = false;
      rtcScreenConnectedRef.current = false;
      setRtcFaceLive(false);

      const extendedMonitor = Boolean((window.screen as any)?.isExtended);
      setIsExtendedDisplay(extendedMonitor);
      if (config.detectMultipleMonitors && extendedMonitor) {
        setStartError(
          'Strict Proctoring blocked entry: Multiple/extended displays detected. Please disconnect secondary monitors and try again.'
        );
        return;
      }

      let camOk = !config.requireWebcam;
      let scrOk = !config.requireScreenShare || !supportsDisplayMedia;
      let micOk = !config.requireMicrophone;

      if (config.requireScreenShare && supportsDisplayMedia) {
        scrOk = await startScreenProctoring();
        if (!scrOk) {
          cleanupProctoring(false);
          setStartError(
            'Strict Proctoring requires screen display sharing before entering this exam. Click Start and select your entire screen to continue.'
          );
          return;
        }
      }
      if (config.requireWebcam) {
        camOk = await startWebcamProctoring();
        if (!camOk) {
          cleanupProctoring(false);
          setStartError(
            'Strict Proctoring requires live webcam access before entering this exam. Please grant camera permission and try again.'
          );
          return;
        }
      }
      if (config.requireMicrophone) {
        micOk = await startMicProctoring();
        if (!micOk) {
          cleanupProctoring(false);
          setStartError(
            'Strict Proctoring requires microphone access before entering this exam. Please grant microphone permission and try again.'
          );
          return;
        }
      }

      if (config.detectFullscreenExit && document.documentElement.requestFullscreen) {
        try {
          await document.documentElement.requestFullscreen();
          if (document.fullscreenElement) {
            enteredFullscreenRef.current = true;
            setIsFullscreen(true);
          }
        } catch {
          setIsFullscreen(Boolean(document.fullscreenElement));
        }
      }

      if (!onlineNow) {
        const offlineNoticeLog: VisitedSiteLog = {
          id: generateSafeId('site'),
          site: 'Offline Exam Session Started',
          reason: 'Monitored under Strict Offline Audit (local visual evidence & sensor enforcement active)',
          awaySeconds: 0,
          timestamp: new Date().toISOString(),
        };
        setVisitedSites((prev) => [offlineNoticeLog, ...prev].slice(0, 40));
      }

      const sid = sessionIdRef.current;
      const safeName = (activeName.trim() || 'Candidate').slice(0, 160);
      const safeEmail = (activeEmail.trim() || 'candidate@frostquiz.local').slice(0, 200);
      const safeQuizTitle = (quiz.title || 'Quiz').slice(0, 240);
      const safeTotalQ = Math.max(0, Math.floor(pool.length));

      if (onlineNow) {
        // Connect optional /ws/proctor WebSocket for instant signaling & low-latency fallback stream
        const wsUrl = getProctorWsUrl();
        if (wsUrl && typeof WebSocket !== 'undefined') {
          try {
            const ws = new WebSocket(wsUrl);
            proctorWsRef.current = ws;
          ws.onopen = () => {
            try {
              ws.send(
                JSON.stringify({
                  type: 'student:join',
                  sessionId: sid,
                  quizId: quiz.id,
                  quizTitle: safeQuizTitle,
                  ownerId: quiz.ownerId,
                  candidateName: safeName,
                  candidateEmail: safeEmail,
                  totalQuestions: safeTotalQ,
                })
              );
            } catch {}
          };
          ws.onmessage = (ev) => {
            try {
              const msg = JSON.parse(String(ev.data || '{}'));
              if (msg?.type === 'rtc:signal') {
                rtcPublisherRef.current?.handleWsSignal(msg as RtcSignalMessage);
              } else if (msg?.type === 'proctor:command') {
                if (msg.action === 'warn' && msg.message) {
                  showLiveBanner(`Message from Proctor: ${msg.message}`, 6000);
                } else if (msg.action === 'terminate' && config.allowCreatorLiveTerminate) {
                  terminatedByCreatorRef.current = true;
                  setExamLockedMessage('Session terminated live by the quiz creator.');
                  finalizeSubmissionRef.current(false);
                }
              }
            } catch {}
          };
          ws.onerror = () => {};
          } catch {}
        }
      }

      // Register live proctoring session in Firestore when online (works on Netlify & cross-device)
      if (onlineNow) {
        const sessionRef = doc(db, 'liveSessions', sid);
        const nowIso = new Date().toISOString();
        try {
          await setDoc(sessionRef, {
            sessionId: sid,
            quizId: quiz.id,
            quizTitle: safeQuizTitle,
            ownerId: quiz.ownerId,
            candidateName: safeName,
            candidateEmail: safeEmail,
            startedAt: nowIso,
            lastHeartbeatAt: nowIso,
            currentQuestionIndex: 0,
            totalQuestions: safeTotalQ,
            elapsedSeconds: 0,
            warningsCount: 0,
            warnings: [],
            visitedSites: [],
            audioTranscripts: [],
            latestFaceFrame: '',
            latestScreenFrame: '',
            status: 'active',
            commandAction: 'none',
            commandMessage: '',
            commandNonce: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          liveSessionActiveRef.current = true;

          rtcPublisherRef.current?.stop();
          rtcPublisherRef.current = new CandidateProctorRtcPublisher({
            sessionId: sid,
            quizId: quiz.id,
            ownerId: quiz.ownerId,
            getStream: getRtcStreamForKind,
            onConnectionChange: (kind, connected) => {
              if (kind === 'face') {
                rtcFaceConnectedRef.current = connected;
                setRtcFaceLive(connected);
              } else {
                rtcScreenConnectedRef.current = connected;
              }
            },
            sendWs: (msg) => {
              if (proctorWsRef.current?.readyState === WebSocket.OPEN) {
                proctorWsRef.current.send(JSON.stringify(msg));
              }
            },
          });

          const unsub = onSnapshot(
            sessionRef,
            (snap) => {
              if (!snap.exists()) return;
              const data = snap.data() as any;
              const nonce = Number(data?.commandNonce || 0);
              if (nonce > lastCommandNonceRef.current) {
                lastCommandNonceRef.current = nonce;
                if (data.commandAction === 'warn' && data.commandMessage) {
                  showLiveBanner(`Message from Proctor: ${data.commandMessage}`, 6000);
                } else if (data.commandAction === 'terminate' && config.allowCreatorLiveTerminate) {
                  terminatedByCreatorRef.current = true;
                  setExamLockedMessage('Session terminated live by the quiz creator.');
                  finalizeSubmissionRef.current(false);
                }
              }
            },
            () => {}
          );
          liveUnsubRef.current = unsub;
        } catch (err) {
          console.warn('Live proctor session registration warning:', err);
          if (!isOfflineSyncError(err)) {
            showLiveBanner(
              'Live proctoring cloud sync failed — save/publish the quiz first so live video can connect.',
              7000
            );
          }
        }
      }

      if (!camOk && config.requireWebcam) {
        showLiveBanner(
          'Camera access is required before answering questions.',
          6500
        );
      } else if (!scrOk && config.requireScreenShare && supportsDisplayMedia) {
        showLiveBanner(
          'Screen share is required before answering questions.',
          5500
        );
      }
    }

    examStartedAtMsRef.current = Date.now();
    setPhase('exam');
    } finally {
      setStartingExam(false);
    }
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    await beginExamSession(false);
  };

  const pushLiveFrameNow = useCallback(() => {
    const faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
    let screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
    if (!screenFrame) {
      screenFrame = generateTelemetryScreenFrame(
        currentPageRef.current,
        activeQuestionsRef.current.length,
        totalSecondsLeftRef.current,
        warningsRef.current.length
      );
    }

    if (proctorWsRef.current?.readyState === WebSocket.OPEN) {
      try {
        proctorWsRef.current.send(
          JSON.stringify({
            type: 'student:frame',
            currentQuestionIndex: Math.max(0, Math.floor(currentPageRef.current)),
            elapsedSeconds: Math.max(0, Math.floor(elapsedRef.current)),
            ...(faceFrame ? { faceFrame } : {}),
            ...(screenFrame ? { screenFrame } : {}),
          })
        );
      } catch {}
    }

    if (!liveSessionActiveRef.current) return;
    lastFallbackFramePushAtRef.current = Date.now();
    updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
      currentQuestionIndex: Math.max(0, Math.floor(currentPageRef.current)),
      elapsedSeconds: Math.max(0, Math.floor(elapsedRef.current)),
      ...(faceFrame && faceFrame.length < 200_000 ? { latestFaceFrame: faceFrame } : {}),
      ...(screenFrame && screenFrame.length < 300_000 ? { latestScreenFrame: screenFrame } : {}),
      lastHeartbeatAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, []);

  // Attach media streams once video elements mount
  useEffect(() => {
    if (phase !== 'exam') return;
    if (faceVideoRef.current && faceStreamRef.current) {
      faceVideoRef.current.srcObject = faceStreamRef.current;
      faceVideoRef.current.play().catch(() => {});
    }
    if (screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [phase, faceReady, screenReady]);

  // Live proctoring periodic heartbeat, WebRTC fallback relay, & telemetry sync
  useEffect(() => {
    if (phase !== 'exam' || !config.proctoringEnabled) return;
    const intervalMs = Math.max(2, config.liveStreamIntervalSec || 4) * 1000;

    // Initial verification snapshot (runs once per exam session)
    const initTimer = setTimeout(() => {
      if (!initialEvidenceCapturedRef.current) {
        initialEvidenceCapturedRef.current = true;
        uploadEvidenceSnapshot('face', 'Exam Start Face Check');
        uploadEvidenceSnapshot('screen', 'Exam Start Screen Display');
      }
      pushLiveFrameNow();
    }, 1000);

    // Fast WebSocket frame pump (1s) ONLY while WebRTC P2P is connecting or on strict firewall fallback
    const wsRelayTimer = setInterval(() => {
      if (proctorWsRef.current?.readyState !== WebSocket.OPEN) return;
      if (rtcFaceConnectedRef.current && (rtcScreenConnectedRef.current || !screenStreamRef.current)) {
        return;
      }
      const faceFrame = !rtcFaceConnectedRef.current
        ? captureFrame(faceVideoRef.current, 260, 0.5)
        : null;
      let screenFrame: string | null = null;
      if (!rtcScreenConnectedRef.current) {
        screenFrame = captureFrame(screenVideoRef.current, 380, 0.45);
        if (!screenFrame) {
          screenFrame = generateTelemetryScreenFrame(
            currentPageRef.current,
            activeQuestionsRef.current.length,
            totalSecondsLeftRef.current,
            warningsRef.current.length
          );
        }
      }
      try {
        proctorWsRef.current.send(
          JSON.stringify({
            type: 'student:frame',
            currentQuestionIndex: Math.max(0, Math.floor(currentPageRef.current)),
            elapsedSeconds: Math.max(0, Math.floor(elapsedRef.current)),
            ...(faceFrame ? { faceFrame } : {}),
            ...(screenFrame ? { screenFrame } : {}),
          })
        );
      } catch {}
    }, 1000);

    const timer = setInterval(() => {
      if (!liveSessionActiveRef.current) return;
      const now = Date.now();
      const shouldIncludeSnapshots =
        !rtcFaceConnectedRef.current ||
        (!rtcScreenConnectedRef.current && !screenStreamRef.current) ||
        now - lastFallbackFramePushAtRef.current >= 20_000;

      let faceFrame: string | null = null;
      let screenFrame: string | null = null;
      if (shouldIncludeSnapshots) {
        lastFallbackFramePushAtRef.current = now;
        faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
        screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
        if (!screenFrame) {
          screenFrame = generateTelemetryScreenFrame(
            currentPageRef.current,
            activeQuestionsRef.current.length,
            totalSecondsLeftRef.current,
            warningsRef.current.length
          );
        }
      }

      updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
        currentQuestionIndex: Math.max(0, Math.floor(currentPageRef.current)),
        elapsedSeconds: Math.max(0, Math.floor(elapsedRef.current)),
        ...(faceFrame && faceFrame.length < 200_000 ? { latestFaceFrame: faceFrame } : {}),
        ...(screenFrame && screenFrame.length < 300_000 ? { latestScreenFrame: screenFrame } : {}),
        lastHeartbeatAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }, intervalMs);

    return () => {
      clearTimeout(initTimer);
      clearInterval(wsRelayTimer);
      clearInterval(timer);
    };
  }, [phase, config.proctoringEnabled, config.liveStreamIntervalSec, pushLiveFrameNow]);

  // Strict Offline Proctoring: Periodic local visual audit captures, mid-exam network drop logging, & sensor/display watchdog
  useEffect(() => {
    const prevOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (phase !== 'exam' || !config.proctoringEnabled) return;

    if (prevOnline && !isOnline) {
      const dropLog: VisitedSiteLog = {
        id: generateSafeId('site'),
        site: 'Network Connection Dropped Mid-Exam',
        reason: 'Switched to Strict Offline Audit Mode',
        awaySeconds: 0,
        timestamp: new Date().toISOString(),
      };
      setVisitedSites((prev) => [dropLog, ...prev].slice(0, 40));
      showLiveBanner(
        'Connection lost — Strict Offline Proctoring Audit is active. Keep camera, screen share, and fullscreen enabled.',
        6000
      );
    }
  }, [isOnline, phase, config.proctoringEnabled, showLiveBanner]);

  useEffect(() => {
    if (phase !== 'exam' || !config.proctoringEnabled) return;

    const offlineAuditTimer = !isOnline
      ? setInterval(() => {
          if (phaseRef.current !== 'exam') return;
          uploadEvidenceSnapshot('face', 'Offline Audit Face Check');
          uploadEvidenceSnapshot('screen', 'Offline Audit Screen Check');
        }, 35_000)
      : null;

    const watchdogTimer = setInterval(() => {
      if (phaseRef.current !== 'exam') return;

      if (config.requireWebcam) {
        const liveFace = faceStreamRef.current
          ?.getVideoTracks()
          .some((t) => t.readyState === 'live' && t.enabled);
        if (!liveFace && faceReady) {
          setFaceReady(false);
          logProctorWarning('face_missing', 'Camera feed became inactive or disabled.', 'high');
        }
      }

      if (config.requireScreenShare && supportsDisplayMedia) {
        const liveScreen = screenStreamRef.current
          ?.getVideoTracks()
          .some((t) => t.readyState === 'live' && t.enabled);
        if (!liveScreen && screenReady) {
          setScreenReady(false);
          logProctorWarning('screen_share_stopped', 'Screen display share ended.', 'high');
        }
      }

      if (config.requireMicrophone) {
        const liveMic = micStreamRef.current
          ?.getAudioTracks()
          .some((t) => t.readyState === 'live' && t.enabled);
        if (!liveMic && micReady) {
          setMicReady(false);
          logProctorWarning('audio_speech', 'Microphone feed stopped during exam.', 'high');
        }
      }

      if (config.detectMultipleMonitors) {
        const ext = Boolean((window.screen as any)?.isExtended);
        setIsExtendedDisplay(ext);
        const now = Date.now();
        if (ext && now - lastMultiMonitorWarnAtRef.current >= 25_000) {
          lastMultiMonitorWarnAtRef.current = now;
          logProctorWarning(
            'window_blur',
            'Multiple or extended displays detected during proctored exam.',
            'high'
          );
        }
      }
    }, 2000);

    return () => {
      if (offlineAuditTimer) clearInterval(offlineAuditTimer);
      clearInterval(watchdogTimer);
    };
  }, [
    phase,
    isOnline,
    config.proctoringEnabled,
    config.requireWebcam,
    config.requireScreenShare,
    config.requireMicrophone,
    config.detectMultipleMonitors,
    supportsDisplayMedia,
    faceReady,
    screenReady,
    micReady,
    logProctorWarning,
  ]);

  // Real-time webcam face-in-frame presence detection (counts leaving camera frame as violation)
  useEffect(() => {
    if (phase !== 'exam' || !config.proctoringEnabled || !faceReady) {
      setFaceInFrame(true);
      consecutiveMissingChecksRef.current = 0;
      return;
    }

    const checkPresence = async () => {
      const videoEl = faceVideoRef.current;
      if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

      let canvas = faceCheckCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        faceCheckCanvasRef.current = canvas;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(videoEl, 0, 0, 160, 120);

      let faceDetected = false;

      // 1. Native FaceDetector API when available
      const FaceDetectorCtor = (window as any).FaceDetector;
      if (FaceDetectorCtor && !faceDetectorBrokenRef.current) {
        try {
          if (!faceDetectorRef.current) {
            faceDetectorRef.current = new FaceDetectorCtor({
              fastMode: true,
              maxDetectedFaces: 2,
            });
          }
          const faces = await faceDetectorRef.current.detect(canvas);
          if (Array.isArray(faces) && faces.length > 0) {
            faceDetected = true;
          }
        } catch {
          faceDetectorBrokenRef.current = true;
        }
      }

      // 2. Pixel luminance, contrast & YCbCr skin-tone center-frame analysis
      const imgData = ctx.getImageData(0, 0, 160, 120).data;
      let sumY = 0;
      let sumY2 = 0;
      let totalCenterPixels = 0;
      let skinPixels = 0;

      for (let y = 10; y < 112; y += 2) {
        for (let x = 24; x < 136; x += 2) {
          const i = (y * 160 + x) * 4;
          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];

          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          sumY += luma;
          sumY2 += luma * luma;
          totalCenterPixels++;

          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          const chromaDiff = Math.max(r, g, b) - Math.min(r, g, b);

          if (
            luma > 28 &&
            cb >= 74 &&
            cb <= 135 &&
            cr >= 130 &&
            cr <= 178 &&
            r > 40 &&
            r >= b * 0.85 &&
            chromaDiff > 8
          ) {
            skinPixels++;
          }
        }
      }

      const meanY = totalCenterPixels > 0 ? sumY / totalCenterPixels : 0;
      const varianceY = totalCenterPixels > 0 ? Math.max(0, sumY2 / totalCenterPixels - meanY * meanY) : 0;
      const stdY = Math.sqrt(varianceY);
      const skinRatio = totalCenterPixels > 0 ? skinPixels / totalCenterPixels : 0;

      const cameraBlocked = meanY < 14 || stdY < 8;
      const present = !cameraBlocked && (faceDetected || (stdY >= 10 && skinRatio >= 0.025));

      const configuredChecks = Math.max(2, Math.min(Number(config.maxFaceMissingSeconds) || 4, 30));
      const warnAfterChecks = !isOnline ? Math.min(configuredChecks, 4) : configuredChecks;

      if (present) {
        consecutiveMissingChecksRef.current = 0;
        setFaceInFrame(true);
      } else {
        consecutiveMissingChecksRef.current += 1;
        if (cameraBlocked || consecutiveMissingChecksRef.current >= 2) {
          setFaceInFrame(false);
        }
        if (consecutiveMissingChecksRef.current >= warnAfterChecks) {
          const now = Date.now();
          if (now - lastFaceMissingWarnAtRef.current >= 10_000) {
            lastFaceMissingWarnAtRef.current = now;
            logProctorWarning(
              'face_missing',
              'Candidate left the camera frame or obscured the webcam.',
              'high'
            );
          }
        }
      }
    };

    const presenceTimer = setInterval(checkPresence, 1000);
    return () => clearInterval(presenceTimer);
  }, [phase, isOnline, config.proctoringEnabled, config.maxFaceMissingSeconds, faceReady, logProctorWarning]);

  // Browser proctoring event listeners (tab switch, blur/site visit, fullscreen exit, copy/paste, right-click, devtools)
  useEffect(() => {
    if (phase !== 'exam' || !config.proctoringEnabled) return;

    const withinStartupGrace = () => Date.now() - examStartedAtMsRef.current < 2000;

    const onVisibilityChange = () => {
      if (document.hidden && config.detectTabSwitch) {
        if (withinStartupGrace()) return;
        blurStartedAtRef.current = Date.now();
        logProctorWarning('tab_switch', 'Candidate switched away from the exam tab.', 'high');
      } else if (!document.hidden && blurStartedAtRef.current) {
        const awaySec = Math.max(1, Math.round((Date.now() - blurStartedAtRef.current) / 1000));
        blurStartedAtRef.current = null;
        if (config.logVisitedSitesAndUrls) {
          const siteLog: VisitedSiteLog = {
            id: generateSafeId('site'),
            site: document.referrer || 'External Browser Tab / Application Window',
            reason: 'Tab / Window Switch Detected',
            awaySeconds: awaySec,
            timestamp: new Date().toISOString(),
          };
          const nextSites = [siteLog, ...visitedSitesRef.current].slice(0, 40);
          setVisitedSites(nextSites);
          if (liveSessionActiveRef.current) {
            updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
              visitedSites: nextSites,
              lastHeartbeatAt: new Date().toISOString(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    };

    const onWindowBlur = () => {
      if (!document.hidden && config.detectTabSwitch) {
        if (withinStartupGrace()) return;
        blurStartedAtRef.current = Date.now();
        logProctorWarning('window_blur', 'Exam window lost focus (external app or site opened).', 'medium');
      }
    };

    const onWindowFocus = () => {
      if (blurStartedAtRef.current && config.detectTabSwitch) {
        const awaySec = Math.max(1, Math.round((Date.now() - blurStartedAtRef.current) / 1000));
        blurStartedAtRef.current = null;
        if (config.logVisitedSitesAndUrls) {
          const siteLog: VisitedSiteLog = {
            id: generateSafeId('site'),
            site: 'External Application / Side Window',
            reason: 'Exam Window Focus Lost',
            awaySeconds: awaySec,
            timestamp: new Date().toISOString(),
          };
          const nextSites = [siteLog, ...visitedSitesRef.current].slice(0, 40);
          setVisitedSites(nextSites);
          if (liveSessionActiveRef.current) {
            updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
              visitedSites: nextSites,
              lastHeartbeatAt: new Date().toISOString(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    };

    const onFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        enteredFullscreenRef.current = true;
      } else if (config.detectFullscreenExit && enteredFullscreenRef.current && !withinStartupGrace()) {
        logProctorWarning('fullscreen_exit', 'Candidate exited fullscreen mode.', 'medium');
      }
    };

    const onCopyPaste = (e: ClipboardEvent) => {
      if (config.detectCopyPaste) {
        e.preventDefault();
        logProctorWarning('copy_paste', `Blocked ${e.type} attempt during exam.`, 'medium');
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (config.detectRightClick) {
        e.preventDefault();
        logProctorWarning('right_click', 'Blocked right-click context menu.', 'low');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const upperKey = e.key.toUpperCase();
      const lowerKey = e.key.toLowerCase();
      if (
        config.detectDevTools &&
        (e.key === 'F12' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && ['I', 'J', 'C', 'K'].includes(upperKey)) ||
          (e.metaKey && e.altKey && ['I', 'J', 'C', 'U'].includes(upperKey)) ||
          ((e.ctrlKey || e.metaKey) && lowerKey === 'u'))
      ) {
        e.preventDefault();
        logProctorWarning('devtools', 'Blocked developer tools / inspect shortcut.', 'high');
      }
      if (e.key === 'PrintScreen' && (config.detectCopyPaste || config.lockBrowserKeyboardShortcuts)) {
        e.preventDefault();
        logProctorWarning('copy_paste', 'Blocked screen capture key during exam.', 'high');
      }
      if (
        config.lockBrowserKeyboardShortcuts &&
        (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && ['p', 's', 'r'].includes(lowerKey)))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('cut', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('cut', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase, config, logProctorWarning]);

  // Warn before closing/refreshing tab mid-exam
  useEffect(() => {
    if (phase !== 'exam' || config.warnOnPageUnloadDuringExam === false) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [phase, config.warnOnPageUnloadDuringExam]);

  // Idle inactivity alert monitor
  useEffect(() => {
    const idleLimitSec = Number(config.detectIdleInactivitySec) || 0;
    if (phase !== 'exam' || !config.proctoringEnabled || idleLimitSec <= 0) return;
    lastActivityAtRef.current = Date.now();
    const bumpActivity = () => {
      lastActivityAtRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, bumpActivity, { passive: true }));

    const idleTimer = setInterval(() => {
      if (phaseRef.current !== 'exam' || timerPaused) return;
      const now = Date.now();
      const idleMs = now - lastActivityAtRef.current;
      const cooldownMs = Math.max(10_000, idleLimitSec * 1000);
      if (idleMs >= idleLimitSec * 1000 && now - lastInactivityWarnAtRef.current >= cooldownMs) {
        lastInactivityWarnAtRef.current = now;
        logProctorWarning(
          'inactivity',
          `No examinee input detected for ${idleLimitSec} seconds.`,
          'medium'
        );
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bumpActivity));
      clearInterval(idleTimer);
    };
  }, [phase, timerPaused, config.proctoringEnabled, config.detectIdleInactivitySec, logProctorWarning]);

  // Total & Per-Question Countdown Timers
  useEffect(() => {
    if (phase !== 'exam' || timerPaused) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);

      if (config.enableTimer) {
        setTotalSecondsLeft((prev) => {
          if (prev <= 1) {
            if (config.autoSubmitOnExpiry) {
              finalizeSubmissionRef.current(false);
            }
            return 0;
          }
          return prev - 1;
        });
      }

      if (config.perQuestionTimerEnabled) {
        setQuestionSecondsLeft((prev) => {
          if (prev <= 1) {
            if (config.autoAdvanceOnQuestionTimeout && currentPage < pages.length - 1) {
              setCurrentPage((p) => p + 1);
              return config.perQuestionSeconds;
            }
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, timerPaused, config, currentPage, pages.length]);

  useEffect(() => {
    if (phase === 'exam' && config.perQuestionTimerEnabled) {
      const qSec = currentPageQuestions[0]?.perQuestionSeconds || config.perQuestionSeconds;
      setQuestionSecondsLeft(qSec);
    }
  }, [currentPage, phase, config.perQuestionTimerEnabled, config.perQuestionSeconds]);

  const radiusClass =
    config.borderRadiusStyle === 'sharp'
      ? 'rounded'
      : config.borderRadiusStyle === 'subtle'
      ? 'rounded-lg'
      : config.borderRadiusStyle === 'soft'
      ? 'rounded-2xl'
      : 'rounded-xl';

  const fontSizeClass =
    config.fontSizeScale === 'compact'
      ? 'text-sm'
      : config.fontSizeScale === 'large'
      ? 'text-lg'
      : config.fontSizeScale === 'accessible_xl'
      ? 'text-xl'
      : 'text-base';

  const answeredCount = activeQuestions.filter((q) => !isEmptyAnswer(answers[q.id])).length;

  const handleNextPage = () => {
    if (config.requirePageAnsweredBeforeNext) {
      const missingOnPage = currentPageQuestions.filter((q) => q.required && isEmptyAnswer(answers[q.id]));
      if (missingOnPage.length > 0) {
        showLiveBanner(
          `Please answer all required questions on this page before proceeding (${missingOnPage.length} remaining).`,
          4000
        );
        return;
      }
    }
    setCurrentPage((p) => Math.min(pages.length - 1, p + 1));
  };

  const triggerSubmitFlow = () => {
    if (!isOnline && !allowOffline) {
      showLiveBanner(
        'Internet connection required to finish and submit your exam. Your answers are preserved on screen — reconnect to submit.',
        6000
      );
      return;
    }
    if (config.requireAllAnsweredBeforeSubmit) {
      const missingReq = activeQuestions.filter((q) => q.required && isEmptyAnswer(answers[q.id]));
      if (missingReq.length > 0) {
        showLiveBanner(`Please answer all required questions (${missingReq.length} remaining).`, 4000);
        return;
      }
    }
    if (config.askCrosscheckBeforeSubmit) {
      setShowCrosscheckModal(true);
    } else {
      finalizeSubmission(false);
    }
  };

  // =========================================================================
  // PHASE 1: START SCREEN (5 TEMPLATES — ALL SHOW YOUR NAME, EMAIL, START)
  // =========================================================================
  if (phase === 'start') {
    const startForm = (
      <form onSubmit={handleStartExam} className="space-y-4">
        {config.requireNameField && (
          <div className="space-y-1.5">
            <label htmlFor="candidate-name" className="block text-sm font-medium">
              Your Name
            </label>
            <input
              id="candidate-name"
              type="text"
              required
              value={candidateName}
              onChange={(e) => setCandidateName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-slate-900/75 text-slate-900 dark:text-slate-100 border border-slate-300/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        )}

        {config.requireEmailField && (
          <div className="space-y-1.5">
            <label htmlFor="candidate-email" className="block text-sm font-medium">
              Email
            </label>
            <input
              id="candidate-email"
              type="email"
              required
              value={candidateEmail}
              onChange={(e) => setCandidateEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-slate-900/75 text-slate-900 dark:text-slate-100 border border-slate-300/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        )}

        {config.requireAccessPasscode && (
          <div className="space-y-1.5">
            <label htmlFor="candidate-passcode" className="block text-sm font-medium">
              Access Passcode
            </label>
            <input
              id="candidate-passcode"
              type="password"
              required
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Enter passcode provided by creator"
              className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-slate-900/75 text-slate-900 dark:text-slate-100 border border-slate-300/80 dark:border-slate-700/70 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        )}

        {config.requireHonorCodePledge && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white/60 dark:bg-slate-900/40 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={honorPledgeAccepted}
              onChange={(e) => setHonorPledgeAccepted(e.target.checked)}
              className="mt-0.5 fq-checkbox"
            />
            <span>
              I agree to complete this assessment honestly without unauthorized assistance, external sources, or impersonation.
            </span>
          </label>
        )}

        {!isOnline && !allowOffline && (
          <div className="p-3 text-xs text-red-700 bg-red-50/95 border border-red-200 rounded-xl flex items-start gap-2">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              You are offline. Quiz takers must have an active internet connection to start and finish this exam.
            </span>
          </div>
        )}

        {!isOnline && allowOffline && (
          <div className="p-3 text-xs text-amber-800 bg-amber-50/95 border border-amber-200 rounded-xl flex items-start gap-2">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {config.proctoringEnabled
                ? 'Offline Mode (Strict Proctoring Audit) — Camera, screen share, microphone, and fullscreen rules are strictly enforced before entry and throughout the exam. Evidence snapshots upload automatically when reconnected.'
                : 'Offline Mode — You can start and complete this assessment offline. Your score is shown right away and your submission will sync automatically when reconnected.'}
            </span>
          </div>
        )}

        {savedDraftMeta && Object.keys(savedDraftMeta.answers).length > 0 && (
          <div className="p-3 text-xs text-sky-900 bg-sky-50/95 border border-sky-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <span>
              Saved progress found ({Object.keys(savedDraftMeta.answers).length} answered).
            </span>
            <button
              type="button"
              onClick={() => void beginExamSession(true)}
              disabled={startingExam || (!isOnline && !allowOffline)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-50"
            >
              Resume Saved Attempt
            </button>
          </div>
        )}

        {startError && (
          <div className="p-3 text-xs text-red-700 bg-red-50/90 border border-red-200 rounded-xl">
            {startError}
          </div>
        )}

        <button
          type="submit"
          disabled={(!isOnline && !allowOffline) || startingExam}
          style={{ backgroundColor: config.primaryAccentColor }}
          className="w-full min-h-[44px] py-3 px-5 text-sm font-semibold text-white rounded-xl hover:opacity-95 transition-opacity shadow-sm disabled:opacity-50"
        >
          {!isOnline && !allowOffline
            ? 'Internet Required to Start'
            : startingExam
            ? 'Verifying Proctoring & Starting...'
            : !isOnline && allowOffline
            ? `${config.customStartButtonLabel || 'Start'} (Offline Mode)`
            : config.customStartButtonLabel || 'Start'}
        </button>
      </form>
    );

    const metaLine = (
      <div className="flex flex-wrap items-center gap-2 text-xs opacity-75">
        {config.showPoolCountOnStart && (
          <span className="font-mono tabular-nums">
            {config.useQuestionPool
              ? Math.min(config.questionPoolCount, quiz.questions.length)
              : quiz.questions.length}{' '}
            questions
          </span>
        )}
        {config.showEstimatedTimeOnStart && config.enableTimer && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span className="font-mono tabular-nums">{config.totalTimeMinutes} minutes</span>
          </>
        )}
        {config.proctoringEnabled && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span>{!isOnline ? 'Strict Offline Proctoring' : 'Live Proctoring Enabled'}</span>
          </>
        )}
      </div>
    );

    const proctorNotice = config.proctoringEnabled && config.showProctorNoticeOnStart && (
      <div className="p-3.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs space-y-1">
        <div className="font-semibold flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {!isOnline ? 'Strict Offline Proctoring Active' : 'Strict Proctoring Active'}
        </div>
        <p>
          Camera, screen display, microphone, fullscreen mode, and window activity are strictly enforced. Any sensor interruption immediately pauses question access and captures evidence. Limit: {config.maxProctorWarnings} warnings.
        </p>
      </div>
    );

    const startPreset = THEME_PRESETS[config.themePreset];
    const startAccent = config.primaryAccentColor || '#0284c7';
    const startAmbientBg =
      startPreset?.ambientBackground ||
      `radial-gradient(at 14% 10%, ${hexToRgba(startAccent, 0.22)} 0px, transparent 50%), radial-gradient(at 86% 88%, ${hexToRgba(startAccent, 0.14)} 0px, transparent 50%)`;
    const startCardBorder = hexToRgba(config.textColor || '#0f172a', 0.16);

    return (
      <div
        style={{
          backgroundColor: config.canvasBackgroundColor,
          backgroundImage: startAmbientBg,
          color: config.textColor,
          fontFamily: config.fontFamily,
        }}
        className="relative z-10 min-h-screen flex flex-col justify-center p-4 sm:p-6"
      >
        <div className="max-w-5xl w-full mx-auto mb-5 sm:mb-6 flex items-center justify-between">
          {onExit ? (
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 text-xs font-medium opacity-70 hover:opacity-100 min-h-[40px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Workspace
            </button>
          ) : (
            <div />
          )}
          <FrostLogo size="xs" />
        </div>

        {config.startTemplate === 'split_editorial' ? (
          <div
            style={{ backgroundColor: config.cardSurfaceColor, borderColor: startCardBorder }}
            className={`max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 overflow-hidden border ${radiusClass}`}
          >
            <div className="lg:col-span-5 relative min-h-[220px] sm:min-h-[260px]">
              <img
                src={config.headerBannerImage || '/src/assets/images/quiz_cover_minimal_1796893547466.jpg'}
                alt="Assessment cover"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent p-6 sm:p-8 flex flex-col justify-end text-white">
                <h1 className="text-xl sm:text-2xl font-semibold leading-tight">
                  {config.startHeroTitle || quiz.title}
                </h1>
                {quiz.description && <p className="text-xs text-slate-200 mt-2">{quiz.description}</p>}
              </div>
            </div>
            <div className="lg:col-span-7 p-5 sm:p-10 space-y-5">
              {metaLine}
              <p className="text-sm opacity-80 leading-relaxed">{config.startInstructions}</p>
              {proctorNotice}
              {startForm}
            </div>
          </div>
        ) : config.startTemplate === 'proctored_vault' ? (
          <div
            style={{ backgroundColor: config.cardSurfaceColor, borderColor: startCardBorder }}
            className={`max-w-xl w-full mx-auto p-5 sm:p-10 border space-y-6 ${radiusClass}`}
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200/60">
              <Lock className="w-5 h-5 shrink-0" style={{ color: config.primaryAccentColor }} />
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-semibold">{config.startHeroTitle || quiz.title}</h1>
                {metaLine}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 text-xs">
              <div className="p-2.5 sm:p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Camera className="w-4 h-4 opacity-70" />
                <div className="font-medium">Face Feed</div>
              </div>
              <div className="p-2.5 sm:p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Monitor className="w-4 h-4 opacity-70" />
                <div className="font-medium">Screen Share</div>
              </div>
              <div className="p-2.5 sm:p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Mic className="w-4 h-4 opacity-70" />
                <div className="font-medium">Audio Check</div>
              </div>
            </div>
            {proctorNotice}
            {startForm}
          </div>
        ) : config.startTemplate === 'academic_briefing' ? (
          <div
            style={{ backgroundColor: config.cardSurfaceColor, borderColor: startCardBorder }}
            className={`max-w-2xl w-full mx-auto p-5 sm:p-10 border space-y-6 ${radiusClass}`}
          >
            <div className="space-y-2 pb-4 border-b border-slate-200/60">
              <div className="text-xs font-medium opacity-60">Formal Assessment Briefing</div>
              <h1 className="text-xl sm:text-2xl font-semibold">{config.startHeroTitle || quiz.title}</h1>
              {metaLine}
            </div>
            <div className="text-sm opacity-80 leading-relaxed space-y-2">
              <p>{config.startInstructions}</p>
              <ul className="list-disc pl-5 text-xs space-y-1 opacity-85">
                <li>Passing threshold: {config.passingScorePercent}%</li>
                <li>Grading mode: {config.gradingMode.replace(/_/g, ' ')}</li>
                {config.askCrosscheckBeforeSubmit && (
                  <li>You will be asked to crosscheck your answers before final submission.</li>
                )}
              </ul>
            </div>
            {proctorNotice}
            {startForm}
          </div>
        ) : (
          /* minimal_gate & executive_card */
          <div
            style={{ backgroundColor: config.cardSurfaceColor, borderColor: startCardBorder }}
            className={`max-w-lg w-full mx-auto p-5 sm:p-10 border space-y-6 ${radiusClass}`}
          >
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {config.startHeroTitle || quiz.title}
              </h1>
              {metaLine}
              {config.startInstructions && (
                <p className="text-sm opacity-75 pt-1 leading-relaxed">{config.startInstructions}</p>
              )}
            </div>
            {proctorNotice}
            {startForm}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: ACTIVE PROCTORED EXAM RUNNER
  // =========================================================================
  if (phase === 'exam') {
    const progressPct =
      activeQuestions.length > 0 ? Math.round((answeredCount / activeQuestions.length) * 100) : 0;
    const isLowTime =
      config.enableTimer && totalSecondsLeft <= (config.showCountdownWarningAtSec || 120);

    const missingCam = config.proctoringEnabled && config.requireWebcam && !faceReady;
    const missingScreen =
      config.proctoringEnabled && config.requireScreenShare && supportsDisplayMedia && !screenReady;
    const missingMic = config.proctoringEnabled && config.requireMicrophone && !micReady;
    const missingFullscreen =
      config.proctoringEnabled && config.detectFullscreenExit && !isFullscreen;
    const multiMonitorViolation =
      config.proctoringEnabled && config.detectMultipleMonitors && isExtendedDisplay;
    const faceMissingViolation =
      config.proctoringEnabled && config.requireWebcam && faceReady && !faceInFrame;

    const proctorBlockReasons: string[] = [];
    if (missingCam) proctorBlockReasons.push('Webcam feed is required and currently disconnected.');
    if (missingScreen) proctorBlockReasons.push('Screen sharing is required and was stopped.');
    if (missingMic) proctorBlockReasons.push('Microphone monitoring is required and disconnected.');
    if (missingFullscreen) proctorBlockReasons.push('Fullscreen mode is required while answering.');
    if (multiMonitorViolation) proctorBlockReasons.push('Secondary/extended monitor detected — disconnect extra displays.');
    if (faceMissingViolation) proctorBlockReasons.push('Face is missing from the camera frame or camera lens is obscured.');

    const isStrictProctorPaused =
      !examLockedMessage && config.proctoringEnabled && proctorBlockReasons.length > 0;

    const examPreset = THEME_PRESETS[config.themePreset];
    const examAccent = config.primaryAccentColor || '#0284c7';
    const examAmbientBg =
      examPreset?.ambientBackground ||
      `radial-gradient(at 14% 10%, ${hexToRgba(examAccent, 0.22)} 0px, transparent 50%), radial-gradient(at 86% 88%, ${hexToRgba(examAccent, 0.14)} 0px, transparent 50%)`;
    const examHeaderBorder = hexToRgba(config.textColor || '#0f172a', 0.14);
    const examProgressBackground = examPreset?.secondaryAccentColor
      ? `linear-gradient(90deg, ${examAccent} 0%, ${examPreset.secondaryAccentColor} 100%)`
      : examAccent;

    return (
      <div
        style={{
          backgroundColor: config.canvasBackgroundColor,
          backgroundImage: examAmbientBg,
          color: config.textColor,
          fontFamily: config.fontFamily,
        }}
        className={`relative z-10 min-h-screen flex flex-col ${fontSizeClass}`}
      >
        {/* Sticky Exam Header */}
        <header
          style={{
            backgroundColor: config.cardSurfaceColor,
            ...(config.enableHighContrastMode ? {} : { borderBottomColor: examHeaderBorder }),
          }}
          className={`sticky top-0 z-30 backdrop-blur-md px-3 sm:px-6 py-2 sm:py-3 shadow-xs ${
            config.enableHighContrastMode
              ? 'border-b-2 border-slate-900 dark:border-white'
              : 'border-b'
          }`}
        >
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial sm:max-w-[45%]">
              <FrostLogo size="xs" showWordmark={false} />
              <div className="min-w-0">
                <h1 className="text-xs sm:text-base font-semibold truncate">{quiz.title}</h1>
                <div className="text-[10px] sm:text-xs opacity-70 truncate">
                  <span className="hidden sm:inline">{candidateName} &middot; </span>
                  {answeredCount}/{activeQuestions.length} answered
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 ml-auto">
              {config.proctoringEnabled && (
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs">
                  <span
                    className={`hidden sm:inline-flex items-center gap-1 font-medium ${
                      !isOnline ? 'text-amber-600' : 'text-emerald-700'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {!isOnline ? 'Strict Offline Audit' : 'Proctored'}
                  </span>
                  <span className="hidden sm:inline" aria-hidden="true">&middot;</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      warnings.length > 0 ? 'text-red-600' : 'opacity-70'
                    }`}
                  >
                    Warn {warnings.length}/{config.maxProctorWarnings}
                  </span>
                </div>
              )}

              {config.showElapsedTimeToCandidate && (
                <div className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono tabular-nums px-2 py-1 rounded-md border border-slate-200/80 opacity-85">
                  <span className="hidden sm:inline">Elapsed:</span>
                  <span>{formatClock(elapsedSeconds)}</span>
                </div>
              )}

              {config.perQuestionTimerEnabled && (
                <div className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-mono tabular-nums px-2 py-1 rounded-md border border-slate-200/80">
                  <span className="hidden sm:inline">Q:</span>
                  <span className={questionSecondsLeft <= 10 ? 'text-red-600 font-semibold' : ''}>
                    {formatClock(questionSecondsLeft)}
                  </span>
                </div>
              )}

              {config.enableTimer && (
                <div
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-mono tabular-nums font-semibold px-2.5 py-1 rounded-md border ${
                    isLowTime
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-slate-200/80'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>{formatClock(totalSecondsLeft)}</span>
                  {config.allowPauseTimer && (
                    <button
                      type="button"
                      onClick={() => setTimerPaused((p) => !p)}
                      className="ml-1 text-[11px] underline font-sans font-medium"
                    >
                      {timerPaused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={submitting || (!isOnline && !allowOffline) || isStrictProctorPaused}
                onClick={triggerSubmitFlow}
                style={{ backgroundColor: config.primaryAccentColor }}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[38px] py-1.5 text-xs font-semibold text-white rounded-lg hover:opacity-95 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {!isOnline && !allowOffline
                  ? 'Offline'
                  : submitting
                  ? 'Submitting...'
                  : !isOnline && allowOffline
                  ? 'Save Offline'
                  : 'Submit'}
              </button>
            </div>
          </div>

          {config.showQuizProgressBar && (
            <div className="max-w-4xl mx-auto mt-2.5">
              <div className="h-1.5 w-full bg-slate-200/70 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${progressPct}%`,
                    background: examProgressBackground,
                  }}
                  className="h-full transition-all duration-300"
                />
              </div>
            </div>
          )}
        </header>

        {/* Live Offline / Warning / Fullscreen Prompt Banner */}
        {((!isOnline && !allowOffline) || liveBanner || examLockedMessage || (config.proctoringEnabled && config.detectFullscreenExit && !isFullscreen)) && (
          <div className="sticky top-[52px] sm:top-[60px] z-30 bg-red-600 text-white px-3.5 py-2 text-xs font-medium text-center flex flex-wrap items-center justify-center gap-2 shadow-md">
            {!isOnline && !allowOffline ? <WifiOff className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>
              {!isOnline && !allowOffline
                ? 'Connection lost. Internet is required to finish and submit your exam — answers remain safe on screen.'
                : examLockedMessage || liveBanner || 'Fullscreen proctoring is enabled for this assessment.'}
            </span>
            {config.proctoringEnabled && config.detectFullscreenExit && !isFullscreen && !examLockedMessage && (
              <button
                type="button"
                onClick={() => {
                  document.documentElement
                    .requestFullscreen?.()
                    .then(() => {
                      enteredFullscreenRef.current = true;
                      setIsFullscreen(true);
                    })
                    .catch(() => {});
                }}
                className="px-2.5 py-0.5 rounded bg-white text-red-700 font-semibold hover:bg-red-50 transition-colors"
              >
                Enter Fullscreen
              </button>
            )}
          </div>
        )}

        {!isOnline && allowOffline && (
          <div className="bg-amber-500/95 text-slate-950 px-4 py-1.5 text-xs font-medium text-center flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>
              {config.proctoringEnabled
                ? 'Offline Strict Proctoring Active — Sensors, fullscreen guards, and local visual evidence capture remain active and sync automatically upon reconnection.'
                : 'Offline Mode — Answers are saved locally. Submit anytime and your attempt will sync automatically once back online.'}
            </span>
          </div>
        )}

        {/* Offscreen-Decoded Screen Capture Video + Collapsible Self-View Proctor Feed */}
        {config.proctoringEnabled && (
          <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-50 flex flex-col items-end gap-1.5">
            <video
              ref={screenVideoRef}
              autoPlay
              muted
              playsInline
              onLoadedData={pushLiveFrameNow}
              className="fixed -left-[9999px] top-0 w-64 h-40 pointer-events-none"
            />
            {proctorFeedMinimized && (
              <button
                type="button"
                onClick={() => setProctorFeedMinimized(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-[11px] font-medium shadow-lg backdrop-blur-md border ${
                  faceReady && !faceInFrame
                    ? 'bg-red-600 text-white border-red-400 animate-pulse'
                    : 'bg-slate-900/92 text-slate-100 border-white/20'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${faceReady && faceInFrame ? 'bg-emerald-400' : 'bg-red-400'}`} />
                <span className="whitespace-nowrap">{faceReady && faceInFrame ? 'Proctor Active' : 'Face Alert'}</span>
                <span className="text-[10px] opacity-75 whitespace-nowrap">Show</span>
              </button>
            )}
            <div
              aria-hidden={proctorFeedMinimized}
              className={
                proctorFeedMinimized
                  ? 'fixed -left-[9999px] top-0 w-32 h-20 opacity-0 pointer-events-none'
                  : `w-32 sm:w-40 rounded-xl overflow-hidden border bg-slate-900 shadow-xl transition-colors ${
                      faceReady && !faceInFrame ? 'border-red-500 ring-2 ring-red-500/40' : 'border-slate-300/80 dark:border-slate-700'
                    }`
              }
            >
              <div className="relative">
                <video
                  ref={faceVideoRef}
                  autoPlay
                  muted
                  playsInline
                  onLoadedData={pushLiveFrameNow}
                  className="w-full h-20 sm:h-24 object-cover"
                />
                {faceReady && (
                  <span
                    className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                      faceInFrame ? 'bg-emerald-950/80 text-emerald-300' : 'bg-red-600 text-white'
                    }`}
                  >
                    {faceInFrame ? (rtcFaceLive ? 'LIVE' : 'In Frame') : 'Left Frame!'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setProctorFeedMinimized(true)}
                  aria-label="Minimize proctor camera view"
                  className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded bg-black/65 text-white hover:bg-black/90 text-xs leading-none"
                  title="Minimize proctor camera view"
                >
                  &minus;
                </button>
              </div>
              <div className="px-2 py-1 text-[10px] text-slate-200 flex items-center justify-between gap-1 bg-slate-950/90">
                <button
                  type="button"
                  onClick={() => {
                    if (!faceReady) startWebcamProctoring();
                  }}
                  className={faceReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={faceReady ? 'Camera active' : 'Click to enable camera'}
                >
                  {faceReady ? 'Cam' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!screenReady) startScreenProctoring();
                  }}
                  className={screenReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={screenReady ? 'Screen sharing active' : 'Click to share screen'}
                >
                  {screenReady ? 'Scr' : 'Share'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!micReady) startMicProctoring();
                  }}
                  className={micReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={micReady ? 'Microphone active' : 'Click to enable mic'}
                >
                  {micReady ? 'Mic' : 'Mic Off'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Exam Layout (Clean Single-Column Flow without Grid Boxes) */}
        <main className={`flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 pb-32 sm:pb-12 transition-all ${
          isStrictProctorPaused ? 'blur-sm pointer-events-none select-none opacity-40' : ''
        }`}>
          <div className="space-y-5 sm:space-y-6">
            {currentPageQuestions.map((q) => {
              const globalIdx = activeQuestions.findIndex((item) => item.id === q.id);
              const inlineGrade = checkedInline[q.id];
              const isLocked =
                Boolean(examLockedMessage) ||
                isStrictProctorPaused ||
                (Boolean(inlineGrade) && config.lockAnswerAfterInlineCheck);
              const isFlagged = flaggedIds.has(q.id);

              return (
                <div
                  key={q.id}
                  style={{
                    backgroundColor: config.showQuestionCardBox !== false ? config.cardSurfaceColor : 'transparent',
                    borderColor:
                      config.showQuestionCardBox !== false && !config.enableHighContrastMode
                        ? hexToRgba(config.textColor, 0.16)
                        : undefined,
                  }}
                  className={`space-y-5 ${radiusClass} ${
                    config.showQuestionCardBox === false
                      ? 'border-0 shadow-none bg-transparent px-0 py-3'
                      : `p-4 sm:p-7 ${
                          config.enableHighContrastMode
                            ? 'border-2 border-slate-900 dark:border-white shadow-sm'
                            : 'border'
                        }`
                  } ${config.questionAlignment === 'center' ? 'text-center' : ''}`}
                >
                  {/* Question Header */}
                  <div
                    style={{ borderColor: hexToRgba(config.textColor, 0.14) }}
                    className={`flex flex-wrap items-center gap-2 pb-3 border-b ${
                      config.questionAlignment === 'center' ? 'justify-center flex-col sm:flex-row' : 'justify-between'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs opacity-70">
                      {config.showQuestionNumbers && (
                        <span className="font-mono font-semibold opacity-100">
                          Question {globalIdx + 1} of {activeQuestions.length}
                        </span>
                      )}
                      {config.showPointsPerQuestionBadge && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span className="font-mono tabular-nums">{q.points} pts</span>
                        </>
                      )}
                      {config.showDifficultyBadgeToCandidate && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span className="capitalize font-medium">{q.difficulty || 'medium'}</span>
                        </>
                      )}
                      {config.adaptiveDifficultyHint && q.difficulty === 'hard' && (
                        <>
                          <span aria-hidden="true">&middot;</span>
                          <span className="text-amber-600 font-medium">Challenging</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {config.correctionTiming === 'during_exam' && (
                        <button
                          type="button"
                          onClick={() => {
                            const grade = gradeQuestionAuto(q, answers[q.id], config);
                            setCheckedInline((prev) => ({ ...prev, [q.id]: grade }));
                          }}
                          style={{
                            color: config.primaryAccentColor,
                            borderColor: hexToRgba(config.primaryAccentColor, 0.35),
                          }}
                          className="px-2.5 py-1 text-xs font-medium border rounded-md hover:opacity-90"
                        >
                          Check Answer
                        </button>
                      )}
                      {config.allowFlagForReview && (
                        <button
                          type="button"
                          onClick={() =>
                            setFlaggedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(q.id)) next.delete(q.id);
                              else next.add(q.id);
                              return next;
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors ${
                            isFlagged
                              ? 'bg-amber-50 border-amber-300 text-amber-800 font-medium'
                              : 'border-slate-200/80 opacity-70 hover:opacity-100'
                          }`}
                        >
                          <Flag className="w-3 h-3" />
                          {isFlagged ? 'Flagged' : 'Flag'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Rich Text Question Prompt */}
                  <div
                    className={`fq-rich-content font-medium leading-relaxed ${
                      config.questionAlignment === 'center' ? 'text-center flex flex-col items-center' : ''
                    }`}
                    dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.promptHtml) }}
                  />

                  {/* Interactive Question Control */}
                  <div className={config.questionAlignment === 'center' ? 'w-full flex flex-col items-center justify-center' : ''}>
                  <QuestionInteractive
                    question={q}
                    config={config}
                    value={answers[q.id]}
                    onChange={(val) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [q.id]: val,
                      }))
                    }
                    disabled={isLocked}
                    shuffledOptions={shuffledOptionsMap[q.id]}
                  />
                  </div>

                  {/* Inline Correction During Exam */}
                  {inlineGrade && config.correctionTiming === 'during_exam' && (
                    <div
                      className={`p-4 rounded-lg border text-sm space-y-2 ${
                        inlineGrade.isCorrect
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : inlineGrade.isPartial
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-red-50 border-red-200 text-red-900'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          {inlineGrade.isCorrect ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <XCircle className="w-4 h-4" />
                          )}
                          {inlineGrade.isCorrect
                            ? 'Correct'
                            : inlineGrade.isPartial
                            ? 'Partially Correct'
                            : 'Incorrect'}
                        </span>
                        <span className="font-mono tabular-nums">
                          {inlineGrade.earnedPoints} / {inlineGrade.maxPoints} pts
                        </span>
                      </div>
                      <div className="text-xs flex flex-wrap items-baseline gap-1.5">
                        <strong>Your Answer:</strong>
                        <span
                          className={`font-medium ${
                            inlineGrade.isCorrect
                              ? 'text-emerald-800'
                              : inlineGrade.isPartial
                              ? 'text-amber-800'
                              : 'text-red-800'
                          }`}
                        >
                          {getUserAnswerPreview(q, answers[q.id])}
                        </span>
                      </div>
                      {config.showCorrectAnswerKey && (
                        <div className="text-xs flex flex-wrap items-baseline gap-1.5">
                          <strong>Correct Answer:</strong>
                          <span
                            className="font-medium text-emerald-900"
                            dangerouslySetInnerHTML={{
                              __html: renderRichHtmlWithMath(getExpectedAnswerPreview(q)),
                            }}
                          />
                        </div>
                      )}
                      {config.showDetailedExplanation && q.correctionHtml && (
                        <div
                          className="fq-rich-content text-xs opacity-90 pt-1 border-t border-current/15"
                          dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.correctionHtml) }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination Controls */}
            <div className="flex items-center justify-between gap-2.5 pt-3 pb-4">
              <button
                type="button"
                disabled={currentPage === 0 || !config.allowBackNavigation || isStrictProctorPaused || Boolean(examLockedMessage)}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[44px] py-2 text-xs sm:text-sm font-medium border border-slate-300/80 dark:border-slate-700 rounded-xl disabled:opacity-40 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Previous</span>
                <span className="sm:hidden">Prev</span>
              </button>

              <span className="text-xs font-mono tabular-nums opacity-75 font-medium px-2 py-1 bg-black/5 dark:bg-white/5 rounded-lg">
                Page {currentPage + 1} of {Math.max(1, pages.length)}
              </span>

              {currentPage < pages.length - 1 ? (
                <button
                  type="button"
                  disabled={isStrictProctorPaused || Boolean(examLockedMessage)}
                  onClick={handleNextPage}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="inline-flex items-center gap-1.5 px-4 sm:px-5 min-h-[44px] py-2 text-xs sm:text-sm font-semibold text-white rounded-xl shadow-xs disabled:opacity-40 hover:opacity-95 transition-opacity"
                >
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || (!isOnline && !allowOffline) || isStrictProctorPaused}
                  onClick={triggerSubmitFlow}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="inline-flex items-center gap-1.5 px-4 sm:px-5 min-h-[44px] py-2 text-xs sm:text-sm font-semibold text-white rounded-xl shadow-xs disabled:opacity-50 hover:opacity-95 transition-opacity"
                >
                  <Send className="w-4 h-4" />
                  {!isOnline && !allowOffline
                    ? 'Reconnect to Submit'
                    : submitting
                    ? 'Submitting...'
                    : !isOnline && allowOffline
                    ? 'Finish & Save Offline'
                    : 'Finish & Submit'}
                </button>
              )}
            </div>
          </div>
        </main>

        {/* STRICT PROCTORING ENFORCEMENT OVERLAY (BLOCKS QUESTIONS UNTIL SENSORS & FULLSCREEN ARE RESTORED) */}
        {isStrictProctorPaused && (
          <div className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="fq-frost text-slate-900 dark:text-white border border-red-400/50 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold">
                    {!isOnline ? 'Strict Offline Proctoring Paused Exam' : 'Strict Proctoring Paused Exam'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Questions are locked and your exam clock remains active until all required proctoring checks are restored:
                  </p>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-400/30 rounded-xl p-3">
                {proctorBlockReasons.map((reason, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {missingCam && (
                  <button
                    type="button"
                    onClick={() => void startWebcamProctoring()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Enable Camera
                  </button>
                )}
                {missingScreen && (
                  <button
                    type="button"
                    onClick={() => void startScreenProctoring()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Share Screen
                  </button>
                )}
                {missingMic && (
                  <button
                    type="button"
                    onClick={() => void startMicProctoring()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Enable Mic
                  </button>
                )}
                {missingFullscreen && (
                  <button
                    type="button"
                    onClick={() => {
                      document.documentElement
                        .requestFullscreen?.()
                        .then(() => {
                          enteredFullscreenRef.current = true;
                          setIsFullscreen(true);
                        })
                        .catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Enter Fullscreen
                  </button>
                )}
                {!missingCam && !missingScreen && !missingMic && !missingFullscreen && faceMissingViolation && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4" />
                    Center your face clearly in the bottom-right webcam preview to resume.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* CROSSCHECKING BEFORE SUBMISSION MODAL */}
        {showCrosscheckModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="fq-frost text-slate-900 dark:text-white rounded-2xl max-w-xl w-full p-6 space-y-5">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">Crosscheck Before Submission</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Review your answered, unanswered, and flagged questions before finalizing your submission.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="fq-frost-soft p-3 rounded-xl">
                  <div className="text-xl font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {answeredCount}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Answered</div>
                </div>
                <div className="fq-frost-soft p-3 rounded-xl">
                  <div className="text-xl font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {activeQuestions.length - answeredCount}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Unanswered</div>
                </div>
                <div className="fq-frost-soft p-3 rounded-xl">
                  <div className="text-xl font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                    {flaggedIds.size}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Flagged</div>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200/50 dark:divide-slate-800/60 border border-slate-200/70 dark:border-slate-800/70 rounded-xl bg-white/40 dark:bg-slate-950/40">
                {activeQuestions.map((q, idx) => {
                  const hasAns = !isEmptyAnswer(answers[q.id]);
                  const flagged = flaggedIds.has(q.id);
                  const targetPage = pages.findIndex((pg) => pg.some((item) => item.id === q.id));
                  return (
                    <div
                      key={q.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="truncate flex-1">
                        <span className="font-mono font-semibold mr-2">Q{idx + 1}</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {stripHtmlToText(q.promptHtml).slice(0, 56)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={hasAns ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-red-600 dark:text-red-400 font-medium'}>
                          {hasAns ? 'Answered' : 'Missing'}
                        </span>
                        {flagged && <span className="text-amber-600 dark:text-amber-400 font-medium">Flagged</span>}
                        <button
                          type="button"
                          onClick={() => {
                            if (targetPage >= 0) setCurrentPage(targetPage);
                            setShowCrosscheckModal(false);
                          }}
                          className="text-sky-600 dark:text-sky-400 hover:underline font-medium"
                        >
                          Review
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCrosscheckModal(false)}
                  className="fq-frost-soft px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl"
                >
                  Continue Checking
                </button>
                <button
                  type="button"
                  disabled={submitting || (!isOnline && !allowOffline)}
                  onClick={() => finalizeSubmission(false)}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="px-4 min-h-[40px] py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-50"
                >
                  {!isOnline && !allowOffline
                    ? 'Reconnect to Submit'
                    : submitting
                    ? 'Submitting...'
                    : !isOnline && allowOffline
                    ? 'Save Offline Submission'
                    : 'Confirm Final Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PHASE 3: SCORE DISPLAY (5 TEMPLATES + END-OF-EXAM CORRECTIONS)
  // =========================================================================
  if (!finalSubmission) return null;

  const heldForApproval = config.requireCreatorApprovalToRelease;
  const pct = finalSubmission.percentage;
  const gradeLetter = letterGrade(pct);
  const masteryBand = masteryBandLabel(pct, config.passingScorePercent);
  const accentColor = config.primaryAccentColor || '#0284c7';
  const accentContrastText = getContrastTextColor(accentColor);
  const accentSoftBg = hexToRgba(accentColor, 0.1);
  const accentSoftBorder = hexToRgba(accentColor, 0.28);
  const subtleThemeBorder = hexToRgba(config.textColor || '#0f172a', 0.14);
  const scorePreset = THEME_PRESETS[config.themePreset];
  const scoreAmbientBg =
    scorePreset?.ambientBackground ||
    `radial-gradient(at 14% 10%, ${hexToRgba(accentColor, 0.22)} 0px, transparent 52%), radial-gradient(at 86% 88%, ${hexToRgba(accentColor, 0.13)} 0px, transparent 52%)`;
  const scoreHeroGradient = scorePreset?.secondaryAccentColor
    ? `linear-gradient(135deg, ${accentColor} 0%, ${scorePreset.secondaryAccentColor} 100%)`
    : `linear-gradient(135deg, ${accentColor} 0%, ${hexToRgba(accentColor, 0.84)} 100%)`;

  const mainScoreHeroBanner = (
    <div
      style={{
        background: scoreHeroGradient,
        color: accentContrastText,
      }}
      className={`p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${radiusClass}`}
    >
      <div className="space-y-1">
        <div className="text-xs font-medium uppercase tracking-wider opacity-85">
          Main Assessment Score
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-4xl sm:text-5xl font-mono font-bold tabular-nums tracking-tight">
            {pct}%
          </span>
          {config.showPointTotalOnScore !== false && (
            <span className="text-sm sm:text-base font-mono tabular-nums opacity-90">
              ({finalSubmission.score} / {finalSubmission.maxScore} pts)
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {config.showGradeLetterOnScore && (
          <div
            style={{
              backgroundColor: hexToRgba(accentContrastText, 0.14),
              borderColor: hexToRgba(accentContrastText, 0.28),
            }}
            className="px-3.5 py-2 rounded-xl border text-center"
          >
            <div className="text-[10px] uppercase tracking-wider opacity-80">Grade</div>
            <div className="text-xl font-mono font-bold leading-tight">{gradeLetter}</div>
          </div>
        )}
        {config.showPercentileRankOnScore && (
          <div
            style={{
              backgroundColor: hexToRgba(accentContrastText, 0.14),
              borderColor: hexToRgba(accentContrastText, 0.28),
            }}
            className="px-3.5 py-2 rounded-xl border text-center"
          >
            <div className="text-[10px] uppercase tracking-wider opacity-80">Mastery</div>
            <div className="text-sm font-semibold leading-tight mt-0.5">{masteryBand}</div>
          </div>
        )}
        {config.showPassFailVerdict && (
          <div
            style={{
              backgroundColor: hexToRgba(accentContrastText, 0.18),
              borderColor: hexToRgba(accentContrastText, 0.35),
            }}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold uppercase tracking-wide"
          >
            {finalSubmission.passed ? 'Passed' : 'Not Passed'}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      style={{
        backgroundColor: config.canvasBackgroundColor,
        backgroundImage: scoreAmbientBg,
        color: config.textColor,
        fontFamily: config.fontFamily,
      }}
      className="min-h-screen py-6 sm:py-10 px-4 sm:px-6"
    >
      <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
        {/* Score Display Card by Configured Template */}
        <div
          style={{
            backgroundColor: config.cardSurfaceColor,
            borderColor: accentColor,
          }}
          className={`p-5 sm:p-8 border-2 shadow-md space-y-6 ${radiusClass}`}
        >
          {heldForApproval ? (
            <div className="text-center space-y-3 py-6">
              <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: accentColor }} />
              <h2 className="text-2xl font-semibold">Submission Sent to Creator</h2>
              <p className="text-sm opacity-75 max-w-md mx-auto">
                {config.customCompletionMessage} Final grades will be released after creator review.
              </p>
            </div>
          ) : config.scoreTemplate === 'certificate_award' ? (
            <div
              className={`border-2 p-6 sm:p-8 text-center space-y-5 ${radiusClass}`}
              style={{ borderColor: accentColor, backgroundColor: hexToRgba(accentColor, 0.04) }}
            >
              <div
                className="w-14 h-14 mx-auto rounded-full flex items-center justify-center"
                style={{ backgroundColor: accentSoftBg, color: accentColor }}
              >
                <Award className="w-8 h-8" />
              </div>
              <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: accentColor }}>
                Certificate of Assessment Completion
              </div>
              <h2 className="text-3xl font-semibold tracking-tight">{finalSubmission.candidateName}</h2>
              <p className="text-sm opacity-80">
                Completed <strong>{quiz.title}</strong>
              </p>
              <div
                style={{
                  background: `linear-gradient(135deg, ${accentColor} 0%, ${hexToRgba(accentColor, 0.85)} 100%)`,
                  color: accentContrastText,
                }}
                className={`max-w-md mx-auto px-6 py-4 shadow-sm space-y-1 ${radiusClass}`}
              >
                <div className="text-[11px] uppercase tracking-wider opacity-85">Official Score</div>
                <div className="text-3xl sm:text-4xl font-mono font-bold tabular-nums">
                  {config.showPointTotalOnScore !== false
                    ? `${finalSubmission.score} / ${finalSubmission.maxScore} (${pct}%)`
                    : `${pct}%`}
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 pt-2 text-xs font-mono opacity-85">
                {config.showGradeLetterOnScore && <span>Grade: {gradeLetter}</span>}
                {config.showPercentileRankOnScore && <span>Mastery: {masteryBand}</span>}
                {config.showPassFailVerdict && (
                  <span>Verdict: {finalSubmission.passed ? 'PASSED' : 'NOT PASSED'}</span>
                )}
                {config.showCertificateSerial && <span className="break-all">ID: {finalSubmission.id}</span>}
              </div>
            </div>
          ) : config.scoreTemplate === 'radial_mastery' ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: subtleThemeBorder }}>
                <div>
                  <h2 className="text-2xl font-semibold">{quiz.title}</h2>
                  <p className="text-xs opacity-75 mt-1">
                    {finalSubmission.candidateName} &middot; {finalSubmission.candidateEmail}
                  </p>
                </div>
                {config.showPassFailVerdict && (
                  <div
                    style={{
                      backgroundColor: accentSoftBg,
                      color: accentColor,
                      borderColor: accentSoftBorder,
                    }}
                    className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                  >
                    {finalSubmission.passed ? 'Passed Assessment' : 'Below Passing Threshold'}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
                <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      stroke={hexToRgba(config.textColor || '#0f172a', 0.14)}
                      strokeWidth="10"
                      fill="none"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      stroke={accentColor}
                      strokeWidth="10"
                      fill="none"
                      strokeDasharray={`${(pct / 100) * 326.7} 326.7`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-3xl font-mono font-bold tabular-nums" style={{ color: accentColor }}>
                      {pct}%
                    </span>
                    {config.showGradeLetterOnScore && (
                      <span className="text-xs font-semibold opacity-75">Grade {gradeLetter}</span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    background: `linear-gradient(135deg, ${accentColor} 0%, ${hexToRgba(accentColor, 0.85)} 100%)`,
                    color: accentContrastText,
                  }}
                  className={`flex-1 w-full p-5 sm:p-6 space-y-3 shadow-sm ${radiusClass}`}
                >
                  <div className="text-xs uppercase tracking-wider opacity-85">Main Score Summary</div>
                  {config.showPointTotalOnScore !== false && (
                    <div className="text-3xl font-mono font-bold tabular-nums">
                      {finalSubmission.score} / {finalSubmission.maxScore} pts
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono opacity-90">
                    {config.showTimeSpentBreakdown && (
                      <span>Time: {formatClock(finalSubmission.timeSpentSeconds)}</span>
                    )}
                    {config.showPercentileRankOnScore && <span>&middot; Mastery: {masteryBand}</span>}
                    {config.showCertificateSerial && <span>&middot; ID: {finalSubmission.id}</span>}
                  </div>
                </div>
              </div>
              <p className="text-xs opacity-75">{config.customCompletionMessage}</p>
            </div>
          ) : config.scoreTemplate === 'section_breakdown' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-semibold">{quiz.title}</h2>
                  <p className="text-xs opacity-75 mt-1">
                    {finalSubmission.candidateName} &middot; {finalSubmission.candidateEmail}
                  </p>
                </div>
                {config.showTimeSpentBreakdown && (
                  <div
                    style={{ borderColor: subtleThemeBorder }}
                    className="px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums opacity-85"
                  >
                    Time: {formatClock(finalSubmission.timeSpentSeconds)}
                  </div>
                )}
              </div>

              {mainScoreHeroBanner}

              <div className="space-y-2.5 pt-1">
                <div className="text-xs font-semibold uppercase tracking-wider opacity-70">
                  Item-by-Item Accuracy Breakdown
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {activeQuestions.map((q, idx) => {
                    const g = finalSubmission.grades[q.id];
                    const earned = g?.earnedPoints ?? 0;
                    const max = g?.maxPoints || q.points || 1;
                    const itemPct = Math.max(0, Math.min(100, Math.round((earned / max) * 100)));
                    return (
                      <div
                        key={q.id}
                        style={{ backgroundColor: accentSoftBg, borderColor: accentSoftBorder }}
                        className="p-3 rounded-xl border space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium truncate">
                            Q{idx + 1}. {stripHtmlToText(q.promptHtml).slice(0, 65) || 'Question'}
                          </span>
                          <span className="font-mono font-semibold tabular-nums shrink-0" style={{ color: accentColor }}>
                            {earned} / {max} pts
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full rounded-full overflow-hidden"
                          style={{ backgroundColor: hexToRgba(config.textColor || '#0f172a', 0.12) }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${itemPct}%`, backgroundColor: accentColor }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <p className="text-xs opacity-75">{config.customCompletionMessage}</p>
            </div>
          ) : config.scoreTemplate === 'compact_transcript' ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b" style={{ borderColor: subtleThemeBorder }}>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider" style={{ color: accentColor }}>
                    Assessment Transcript Receipt
                  </div>
                  <h2 className="text-xl font-semibold mt-0.5">{quiz.title}</h2>
                </div>
                {config.showCertificateSerial && (
                  <span className="text-xs font-mono opacity-70">Ref: {finalSubmission.id}</span>
                )}
              </div>

              {mainScoreHeroBanner}

              <div
                style={{ borderColor: subtleThemeBorder, backgroundColor: hexToRgba(accentColor, 0.05) }}
                className={`border divide-y text-xs ${radiusClass}`}
              >
                <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-2" style={{ borderColor: subtleThemeBorder }}>
                  <span className="opacity-70">Candidate</span>
                  <span className="font-medium break-words sm:text-right">{finalSubmission.candidateName} ({finalSubmission.candidateEmail})</span>
                </div>
                {config.showPointTotalOnScore !== false && (
                  <div className="px-4 py-2.5 flex justify-between gap-2" style={{ borderColor: subtleThemeBorder }}>
                    <span className="opacity-70">Points Earned</span>
                    <span className="font-mono font-semibold" style={{ color: accentColor }}>
                      {finalSubmission.score} / {finalSubmission.maxScore}
                    </span>
                  </div>
                )}
                <div className="px-4 py-2.5 flex justify-between gap-2" style={{ borderColor: subtleThemeBorder }}>
                  <span className="opacity-70">Percentage</span>
                  <span className="font-mono font-semibold" style={{ color: accentColor }}>{pct}%</span>
                </div>
                {config.showTimeSpentBreakdown && (
                  <div className="px-4 py-2.5 flex justify-between gap-2" style={{ borderColor: subtleThemeBorder }}>
                    <span className="opacity-70">Elapsed Duration</span>
                    <span className="font-mono">{formatClock(finalSubmission.timeSpentSeconds)}</span>
                  </div>
                )}
              </div>

              <p className="text-xs opacity-75">{config.customCompletionMessage}</p>
            </div>
          ) : (
            /* precision_ledger (default) */
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: subtleThemeBorder }}>
                <div>
                  <h2 className="text-2xl font-semibold">{quiz.title}</h2>
                  <p className="text-xs opacity-75 mt-1">
                    {finalSubmission.candidateName} &middot; {finalSubmission.candidateEmail}
                  </p>
                </div>
                {config.showCertificateSerial && (
                  <span
                    style={{ backgroundColor: accentSoftBg, color: accentColor, borderColor: accentSoftBorder }}
                    className="px-2.5 py-1 rounded-md border text-[11px] font-mono break-all"
                  >
                    ID: {finalSubmission.id}
                  </span>
                )}
              </div>

              {mainScoreHeroBanner}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {config.showPointTotalOnScore !== false && (
                  <div
                    style={{ backgroundColor: accentSoftBg, borderColor: accentSoftBorder }}
                    className={`p-3.5 border ${radiusClass}`}
                  >
                    <div className="text-xs opacity-70">Final Score</div>
                    <div className="text-xl font-mono font-semibold tabular-nums mt-0.5" style={{ color: accentColor }}>
                      {finalSubmission.score} / {finalSubmission.maxScore}
                    </div>
                  </div>
                )}
                <div
                  style={{ backgroundColor: accentSoftBg, borderColor: accentSoftBorder }}
                  className={`p-3.5 border ${radiusClass}`}
                >
                  <div className="text-xs opacity-70">Percentage</div>
                  <div className="text-xl font-mono font-semibold tabular-nums mt-0.5" style={{ color: accentColor }}>
                    {pct}%
                  </div>
                </div>
                {config.showGradeLetterOnScore && (
                  <div
                    style={{ backgroundColor: accentSoftBg, borderColor: accentSoftBorder }}
                    className={`p-3.5 border ${radiusClass}`}
                  >
                    <div className="text-xs opacity-70">Grade</div>
                    <div className="text-xl font-mono font-semibold mt-0.5" style={{ color: accentColor }}>
                      {gradeLetter}
                    </div>
                  </div>
                )}
                {config.showTimeSpentBreakdown && (
                  <div
                    style={{ backgroundColor: accentSoftBg, borderColor: accentSoftBorder }}
                    className={`p-3.5 border ${radiusClass}`}
                  >
                    <div className="text-xs opacity-70">Time Spent</div>
                    <div className="text-xl font-mono font-semibold tabular-nums mt-0.5">
                      {formatClock(finalSubmission.timeSpentSeconds)}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-xs opacity-75 pt-1">{config.customCompletionMessage}</p>
            </div>
          )}

          {aiFeedbackText && (
            <div
              style={{
                backgroundColor: accentSoftBg,
                borderColor: accentSoftBorder,
                color: config.textColor,
              }}
              className={`p-4 border text-sm space-y-1 ${radiusClass}`}
            >
              <div className="text-xs font-semibold" style={{ color: accentColor }}>
                Frost AI Performance Summary
              </div>
              <p className="leading-relaxed">{aiFeedbackText}</p>
            </div>
          )}

          {savedOfflinePending && (
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Saved Offline on This Device:</strong> Your score is finalized locally and your responses are queued to upload automatically once internet returns.
                  </span>
                </div>
                {isOnline && (
                  <button
                    type="button"
                    disabled={syncingPendingNow}
                    onClick={async () => {
                      setSyncingPendingNow(true);
                      setSyncErrorMessage(null);
                      try {
                        const onlineNow = await checkActiveInternet();
                        if (!onlineNow) {
                          setSyncErrorMessage('Still offline — please verify your internet connection.');
                          return;
                        }
                        const res = await flushPendingSubmissions((syncedSub) => {
                          if (syncedSub.id === finalSubmission.id) {
                            setSavedOfflinePending(false);
                            setSyncErrorMessage(null);
                            void onSubmitted?.(syncedSub);
                          }
                        });
                        if (res.firstError) {
                          setSyncErrorMessage(res.firstError);
                        }
                      } finally {
                        setSyncingPendingNow(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingPendingNow ? 'animate-spin' : ''}`} />
                    {syncingPendingNow ? 'Syncing...' : 'Sync Now'}
                  </button>
                )}
              </div>
              {syncErrorMessage && (
                <div className="text-[11px] text-red-700 font-medium">
                  Sync error: {syncErrorMessage}
                </div>
              )}
            </div>
          )}

          <div
            style={{ borderColor: subtleThemeBorder }}
            className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t"
          >
            <div className="text-xs opacity-65">
              {savedOfflinePending
                ? 'Queued offline — will deliver to creator analytics automatically when back online.'
                : 'Results delivered immediately to quiz creator analytics.'}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {config.allowCandidateDownloadSummary && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ borderColor: subtleThemeBorder }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-medium border rounded-xl hover:opacity-80"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Summary
                </button>
              )}
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  style={{ backgroundColor: accentColor, color: accentContrastText }}
                  className="flex-1 sm:flex-none px-4 py-2 min-h-[44px] text-xs font-semibold rounded-xl hover:opacity-95"
                >
                  Return to Dashboard
                </button>
              )}
            </div>
          </div>
        </div>

        {/* END-OF-EXAM CORRECTIONS & EXPLANATIONS */}
        {!heldForApproval &&
          (config.correctionTiming === 'at_end' || config.correctionTiming === 'during_exam') && (
            <div className="space-y-4">
              <h3 className="text-base font-semibold">Answer Review &amp; Corrections</h3>
              {activeQuestions
                .filter((q) => !config.showWrongAnswersOnly || !finalSubmission.grades[q.id]?.isCorrect)
                .map((q, idx) => {
                  const g = finalSubmission.grades[q.id];
                  return (
                    <div
                      key={q.id}
                      style={{
                        backgroundColor: config.cardSurfaceColor,
                        borderColor: subtleThemeBorder,
                      }}
                      className={`p-5 border space-y-3 ${radiusClass}`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold" style={{ color: accentColor }}>
                          Q{idx + 1} · {g?.isCorrect ? 'Correct' : g?.isPartial ? 'Partial Credit' : g?.needsManualReview ? 'Pending Review' : 'Incorrect'}
                        </span>
                        {config.showPerQuestionScoreInReview && g && (
                          <span className="font-mono tabular-nums font-semibold" style={{ color: accentColor }}>
                            {g.earnedPoints} / {g.maxPoints} pts
                          </span>
                        )}
                      </div>
                      <div
                        className="fq-rich-content text-sm font-medium"
                        dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.promptHtml) }}
                      />
                      <div className="text-xs flex flex-wrap items-baseline gap-1.5 pt-1">
                        <strong className="text-slate-700 dark:text-slate-300">Your Answer:</strong>
                        <span
                          className={`font-medium ${
                            g?.isCorrect
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : g?.isPartial
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {getUserAnswerPreview(q, finalSubmission.answers?.[q.id])}
                        </span>
                      </div>
                      {config.showCorrectAnswerKey && (
                        <div className="text-xs flex flex-wrap items-baseline gap-1.5">
                          <strong className="text-slate-700 dark:text-slate-300">Correct Answer:</strong>
                          <span
                            className="font-medium text-emerald-700 dark:text-emerald-400"
                            dangerouslySetInnerHTML={{
                              __html: renderRichHtmlWithMath(getExpectedAnswerPreview(q)),
                            }}
                          />
                        </div>
                      )}
                      {config.showDetailedExplanation && q.correctionHtml && (
                        <div
                          style={{ borderColor: subtleThemeBorder }}
                          className="fq-rich-content text-xs opacity-85 pt-2 border-t"
                          dangerouslySetInnerHTML={{ __html: renderRichHtmlWithMath(q.correctionHtml) }}
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          )}
      </div>
    </div>
  );
};
