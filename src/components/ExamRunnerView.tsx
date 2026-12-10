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
  gradeQuestionAuto,
  roundScoreValue,
} from '../data/questionTypes';
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { QuestionInteractive } from './QuestionInteractive';
import { generateSafeId, sanitizeRichHtml, stripHtmlToText } from '../utils/sanitize';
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

  // Proctoring runtime state (serverless Firestore real-time sync)
  const sessionIdRef = useRef<string>(generateSafeId('sess'));
  const liveUnsubRef = useRef<(() => void) | null>(null);
  const liveSessionActiveRef = useRef<boolean>(false);
  const lastCommandNonceRef = useRef<number>(0);
  const initialEvidenceCapturedRef = useRef<boolean>(false);
  const faceVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioMonitorTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speechRecRef = useRef<any>(null);
  const blurStartedAtRef = useRef<number | null>(null);

  const [faceReady, setFaceReady] = useState(false);
  const [screenReady, setScreenReady] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [warnings, setWarnings] = useState<ProctorWarningEvent[]>([]);
  const [visitedSites, setVisitedSites] = useState<VisitedSiteLog[]>([]);
  const [audioTranscripts, setAudioTranscripts] = useState<AudioTranscriptEntry[]>([]);
  const [evidenceUrls, setEvidenceUrls] = useState<EvidenceSnapshotRef[]>([]);
  const [liveBanner, setLiveBanner] = useState<string | null>(null);

  // Final result state
  const [finalSubmission, setFinalSubmission] = useState<SubmissionDocument | null>(null);
  const [aiFeedbackText, setAiFeedbackText] = useState<string>('');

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
    setEvidenceUrls((prev) => [ref, ...prev].slice(0, 12));
    return ref;
  };

  const cleanupProctoring = useCallback((submitted: boolean) => {
    if (liveUnsubRef.current) {
      liveUnsubRef.current();
      liveUnsubRef.current = null;
    }
    if (liveSessionActiveRef.current) {
      liveSessionActiveRef.current = false;
      updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
        status: submitted ? 'submitted' : 'terminated',
        lastHeartbeatAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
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
    try {
      speechRecRef.current?.stop();
    } catch {}
    speechRecRef.current = null;
  }, []);

  useEffect(() => {
    return () => cleanupProctoring(false);
  }, [cleanupProctoring]);

  // Finalize and submit exam
  const finalizeSubmission = useCallback(
    async (disqualified = false) => {
      if (submitting || phaseRef.current === 'submitted') return;
      setSubmitting(true);
      setShowCrosscheckModal(false);

      try {
        const currentAnswers = answersRef.current;
        const grades: Record<string, QuestionGrade> = {};
        let rawTotal = 0;
        let maxTotal = 0;
        let hasPendingManual = false;

        for (const q of activeQuestions) {
          const g = gradeQuestionAuto(q, currentAnswers[q.id], config);
          // Optional Frost AI grading for subjective items if gradingMode === 'ai_assisted'
          if (g.needsManualReview && config.gradingMode === 'ai_assisted' && currentAnswers[q.id]) {
            try {
              const aiRes = await fetch('/api/frost/grade', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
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
              grades[q.id] = g;
              hasPendingManual = true;
            }
          } else {
            grades[q.id] = g;
            if (g.needsManualReview) hasPendingManual = true;
          }
          rawTotal += grades[q.id].earnedPoints;
          maxTotal += grades[q.id].maxPoints;
        }

        // Proctor penalty deduction or disqualification
        if (config.deductPointsPerWarning > 0 && warningsRef.current.length > 0) {
          rawTotal = Math.max(0, rawTotal - warningsRef.current.length * config.deductPointsPerWarning);
        }
        if (disqualified) {
          rawTotal = 0;
        }

        const finalScore = roundScoreValue(rawTotal, config);
        const roundedMax = roundScoreValue(maxTotal, config);
        const pct = roundedMax > 0 ? Math.min(100, Math.round((finalScore / roundedMax) * 10000) / 100) : 0;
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
          evidenceUrls: evidenceRef.current.slice(0, 30),
          timeSpentSeconds: elapsedRef.current,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        // Record attempt count locally for maxResponsesPerUser enforcement
        const attemptKey = `fq_attempts_${quiz.id}_${candidateEmail.trim().toLowerCase()}`;
        const prevAttempts = Number(localStorage.getItem(attemptKey) || '0');
        localStorage.setItem(attemptKey, String(prevAttempts + 1));

        // 1. Persist directly to Firestore so submissions work on Netlify without a Node server
        try {
          await setDoc(doc(db, `quizzes/${quiz.id}/submissions`, submission.id), {
            id: submission.id,
            quizId: submission.quizId,
            quizOwnerId: submission.quizOwnerId,
            candidateName: submission.candidateName.slice(0, 160),
            candidateEmail: submission.candidateEmail.slice(0, 200),
            ...(submission.submittedByUid ? { submittedByUid: submission.submittedByUid } : {}),
            answers: submission.answers || {},
            grades: submission.grades || {},
            score: Number(submission.score) || 0,
            maxScore: Number(submission.maxScore) || 0,
            percentage: Math.min(100, Math.max(0, Number(submission.percentage) || 0)),
            passed: Boolean(submission.passed),
            gradingStatus: submission.gradingStatus || 'auto_graded',
            proctorWarningsCount: Math.max(0, Math.floor(Number(submission.proctorWarningsCount) || 0)),
            proctorWarnings: (submission.proctorWarnings || []).slice(0, 150),
            visitedSites: (submission.visitedSites || []).slice(0, 100),
            audioTranscripts: (submission.audioTranscripts || []).slice(0, 150),
            evidenceUrls: (submission.evidenceUrls || []).slice(0, 12),
            timeSpentSeconds: Math.max(0, Math.floor(Number(submission.timeSpentSeconds) || 0)),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          console.warn('Firestore submission write notice:', fsErr);
        }

        // 2. Notify parent workspace callback (updates local state immediately in preview)
        await onSubmitted?.(submission);

        cleanupProctoring(true);
        setFinalSubmission(submission);
        setPhase('submitted');

        // Optional Frost AI personalized summary
        if (config.showAiFeedbackSummary) {
          const missed = activeQuestions
            .filter((q) => !grades[q.id]?.isCorrect)
            .map((q) => stripHtmlToText(q.promptHtml).slice(0, 60));
          fetch('/api/frost/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
        setSubmitting(false);
      }
    },
    [activeQuestions, candidateEmail, candidateName, cleanupProctoring, config, currentUid, onSubmitted, quiz.id, quiz.ownerId, quiz.title, submitting]
  );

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
        evidenceId,
      };

      const nextWarnings = [evt, ...warningsRef.current].slice(0, 50);
      const nextCount = nextWarnings.length;
      setWarnings(nextWarnings);

      const nextSites = siteInfo ? [siteInfo, ...visitedSitesRef.current].slice(0, 40) : visitedSitesRef.current;
      if (siteInfo) {
        setVisitedSites(nextSites);
      }

      if (config.showWarningBannerToCandidate) {
        setLiveBanner(`Proctor Warning (${nextCount}/${config.maxProctorWarnings}): ${message}`);
        setTimeout(() => setLiveBanner(null), 5000);
      }

      if (liveSessionActiveRef.current) {
        const faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
        let screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
        if (!screenFrame) {
          screenFrame = generateTelemetryScreenFrame(
            currentPageRef.current,
            activeQuestions.length,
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
          finalizeSubmission(false);
        } else if (config.actionOnProctorLimit === 'disqualify') {
          finalizeSubmission(true);
        } else if (config.actionOnProctorLimit === 'lock') {
          setExamLockedMessage('Exam locked: Maximum proctor warning limit reached. Contact your proctor or submit now.');
        }
      }
    },
    [config, finalizeSubmission]
  );

  // Reusable media acquisition helpers for initial start & live widget re-enable
  const startWebcamProctoring = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      faceStreamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setFaceReady(false);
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
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = screenStream;
      const track = screenStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setScreenReady(false);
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
        rec.start();
        speechRecRef.current = rec;
        gotAudio = true;
      } catch {}
    }

    setMicReady(gotAudio);
    return gotAudio;
  }, [config.maxAudioNoiseEvents, logProctorWarning]);

  // Start exam handler (validates Name, Email, Expiry, Passcode, Pool, and initiates Proctoring)
  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setStartError(null);

    if (config.requireNameField && !candidateName.trim()) {
      setStartError('Please enter your full name.');
      return;
    }
    if (config.requireEmailField && !candidateEmail.trim()) {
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
      const emailLower = candidateEmail.trim().toLowerCase();
      if (!allowed.some((domain) => emailLower.endsWith(domain))) {
        setStartError(`Only emails from ${allowed.join(', ')} are allowed.`);
        return;
      }
    }
    if (config.maxResponsesPerUser > 0 && candidateEmail.trim()) {
      const attemptKey = `fq_attempts_${quiz.id}_${candidateEmail.trim().toLowerCase()}`;
      const used = Number(localStorage.getItem(attemptKey) || '0');
      if (used >= config.maxResponsesPerUser) {
        setStartError(
          `Attempt limit reached (${used}/${config.maxResponsesPerUser} allowed response(s) for this email).`
        );
        return;
      }
    }
    if (quiz.questions.length === 0) {
      setStartError('This quiz has no questions yet.');
      return;
    }

    // Prepare Question Pool & Randomization
    const seedKey = config.seedRandomByEmail
      ? `${quiz.id}:${candidateEmail.trim().toLowerCase()}`
      : `${quiz.id}:${Date.now()}`;
    let pool = [...quiz.questions];
    if (config.randomizeQuestions) {
      pool = seededShuffle(pool, seedKey);
    }
    if (config.useQuestionPool && config.questionPoolCount > 0 && pool.length > config.questionPoolCount) {
      pool = pool.slice(0, config.questionPoolCount);
    }

    const optMap: Record<string, QuizQuestion['options']> = {};
    pool.forEach((q) => {
      if (config.randomizeOptions && q.options.length > 1) {
        if (config.keepLastOptionFixed) {
          const head = seededShuffle(q.options.slice(0, -1), `${seedKey}:${q.id}`);
          optMap[q.id] = [...head, q.options[q.options.length - 1]];
        } else {
          optMap[q.id] = seededShuffle(q.options, `${seedKey}:${q.id}`);
        }
      } else {
        optMap[q.id] = q.options;
      }
    });

    setActiveQuestions(pool);
    setShuffledOptionsMap(optMap);
    setTotalSecondsLeft(config.totalTimeMinutes * 60);
    setQuestionSecondsLeft(pool[0]?.perQuestionSeconds || config.perQuestionSeconds);
    setElapsedSeconds(0);
    setCurrentPage(0);

    // Initialize live proctoring media & Firestore live session if enabled
    if (config.proctoringEnabled) {
      if (config.requireScreenShare) {
        await startScreenProctoring();
      }
      if (config.requireWebcam) {
        await startWebcamProctoring();
      }
      if (config.requireMicrophone) {
        await startMicProctoring();
      }
      if (config.detectFullscreenExit && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      // Register live proctoring session in Firestore (works for published exams & creator previews)
      const sid = sessionIdRef.current;
      const sessionRef = doc(db, 'liveSessions', sid);
      const nowIso = new Date().toISOString();
      try {
        await setDoc(sessionRef, {
          sessionId: sid,
          quizId: quiz.id,
          quizTitle: (quiz.title || 'Quiz').slice(0, 240),
          ownerId: quiz.ownerId,
          candidateName: (candidateName.trim() || 'Candidate').slice(0, 160),
          candidateEmail: (candidateEmail.trim() || 'candidate@frostquiz.local').slice(0, 200),
          startedAt: nowIso,
          lastHeartbeatAt: nowIso,
          currentQuestionIndex: 0,
          totalQuestions: pool.length,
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
        const unsub = onSnapshot(
          sessionRef,
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data() as any;
            const nonce = Number(data?.commandNonce || 0);
            if (nonce > lastCommandNonceRef.current) {
              lastCommandNonceRef.current = nonce;
              if (data.commandAction === 'warn' && data.commandMessage) {
                setLiveBanner(`Message from Proctor: ${data.commandMessage}`);
                setTimeout(() => setLiveBanner(null), 6000);
              } else if (data.commandAction === 'terminate' && config.allowCreatorLiveTerminate) {
                setExamLockedMessage('Session terminated live by the quiz creator.');
                finalizeSubmission(false);
              }
            }
          },
          () => {}
        );
        liveUnsubRef.current = unsub;
      } catch (err) {
        console.warn('Live proctor session registration note (ensure quiz is saved first):', err);
      }
    }

    setPhase('exam');
  };

  const pushLiveFrameNow = useCallback(() => {
    if (!liveSessionActiveRef.current) return;
    const faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
    let screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
    if (!screenFrame) {
      screenFrame = generateTelemetryScreenFrame(
        currentPageRef.current,
        activeQuestions.length,
        totalSecondsLeftRef.current,
        warningsRef.current.length
      );
    }
    updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
      currentQuestionIndex: currentPageRef.current,
      elapsedSeconds: elapsedRef.current,
      ...(faceFrame && faceFrame.length < 200_000 ? { latestFaceFrame: faceFrame } : {}),
      ...(screenFrame && screenFrame.length < 300_000 ? { latestScreenFrame: screenFrame } : {}),
      lastHeartbeatAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, [activeQuestions.length]);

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

  // Live proctoring periodic heartbeat & frame broadcast to creator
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
    }, 1500);

    const timer = setInterval(() => {
      if (liveSessionActiveRef.current) {
        const faceFrame = captureFrame(faceVideoRef.current, 240, 0.45);
        let screenFrame = captureFrame(screenVideoRef.current, 360, 0.45);
        if (!screenFrame) {
          screenFrame = generateTelemetryScreenFrame(
            currentPageRef.current,
            activeQuestions.length,
            totalSecondsLeftRef.current,
            warningsRef.current.length
          );
        }
        updateDoc(doc(db, 'liveSessions', sessionIdRef.current), {
          currentQuestionIndex: currentPageRef.current,
          elapsedSeconds: elapsedRef.current,
          ...(faceFrame && faceFrame.length < 200_000 ? { latestFaceFrame: faceFrame } : {}),
          ...(screenFrame && screenFrame.length < 300_000 ? { latestScreenFrame: screenFrame } : {}),
          lastHeartbeatAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }, intervalMs);

    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [phase, config.proctoringEnabled, config.liveStreamIntervalSec, pushLiveFrameNow]);

  // Browser proctoring event listeners (tab switch, blur/site visit, fullscreen exit, copy/paste, right-click, devtools)
  useEffect(() => {
    if (phase !== 'exam' || !config.proctoringEnabled) return;

    const onVisibilityChange = () => {
      if (document.hidden && config.detectTabSwitch) {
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
        blurStartedAtRef.current = Date.now();
        logProctorWarning('window_blur', 'Exam window lost focus (external app or site opened).', 'medium');
      }
    };

    const onFullscreenChange = () => {
      if (config.detectFullscreenExit && !document.fullscreenElement) {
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
      if (
        config.detectDevTools &&
        (e.key === 'F12' || (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key.toUpperCase())))
      ) {
        e.preventDefault();
        logProctorWarning('devtools', 'Blocked developer tools shortcut.', 'high');
      }
      if (
        config.lockBrowserKeyboardShortcuts &&
        (e.ctrlKey || e.metaKey) &&
        ['p', 's'].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase, config, logProctorWarning]);

  // Total & Per-Question Countdown Timers
  useEffect(() => {
    if (phase !== 'exam' || timerPaused) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);

      if (config.enableTimer) {
        setTotalSecondsLeft((prev) => {
          if (prev <= 1) {
            if (config.autoSubmitOnExpiry) {
              finalizeSubmission(false);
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
  }, [phase, timerPaused, config, currentPage, pages.length, finalizeSubmission]);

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

  const answeredCount = activeQuestions.filter((q) => {
    const a = answers[q.id];
    if (a === undefined || a === null || a === '') return false;
    if (Array.isArray(a) && a.length === 0) return false;
    return true;
  }).length;

  const triggerSubmitFlow = () => {
    if (config.requireAllAnsweredBeforeSubmit) {
      const missingReq = activeQuestions.filter((q) => q.required && !answers[q.id]);
      if (missingReq.length > 0) {
        setLiveBanner(`Please answer all required questions (${missingReq.length} remaining).`);
        setTimeout(() => setLiveBanner(null), 4000);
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

        {startError && (
          <div className="p-3 text-xs text-red-700 bg-red-50/90 border border-red-200 rounded-xl">
            {startError}
          </div>
        )}

        <button
          type="submit"
          style={{ backgroundColor: config.primaryAccentColor }}
          className="w-full py-3 px-5 text-sm font-semibold text-white rounded-xl hover:opacity-95 transition-opacity shadow-sm"
        >
          {config.customStartButtonLabel || 'Start'}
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
            <span>Live Proctoring Enabled</span>
          </>
        )}
      </div>
    );

    const proctorNotice = config.proctoringEnabled && config.showProctorNoticeOnStart && (
      <div className="p-3.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs space-y-1">
        <div className="font-semibold flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          Live Proctoring Active
        </div>
        <p>
          Camera, screen display, spoken audio, and tab activity are monitored live by the quiz creator. Limit: {config.maxProctorWarnings} warnings.
        </p>
      </div>
    );

    return (
      <div
        style={{
          backgroundColor: config.canvasBackgroundColor,
          backgroundImage:
            'radial-gradient(at 14% 10%, rgba(125, 211, 252, 0.22) 0px, transparent 50%), radial-gradient(at 86% 88%, rgba(56, 189, 248, 0.14) 0px, transparent 50%)',
          color: config.textColor,
          fontFamily: config.fontFamily,
        }}
        className="min-h-screen flex flex-col justify-center p-6"
      >
        <div className="max-w-5xl w-full mx-auto mb-6 flex items-center justify-between">
          {onExit ? (
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 text-xs font-medium opacity-70 hover:opacity-100"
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
            style={{ backgroundColor: config.cardSurfaceColor }}
            className={`max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 overflow-hidden border border-slate-200/80 ${radiusClass}`}
          >
            <div className="lg:col-span-5 relative min-h-[260px]">
              <img
                src={config.headerBannerImage || '/src/assets/images/quiz_cover_minimal_1796893547466.jpg'}
                alt="Assessment cover"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent p-8 flex flex-col justify-end text-white">
                <h1 className="text-2xl font-semibold leading-tight">
                  {config.startHeroTitle || quiz.title}
                </h1>
                {quiz.description && <p className="text-xs text-slate-200 mt-2">{quiz.description}</p>}
              </div>
            </div>
            <div className="lg:col-span-7 p-8 sm:p-10 space-y-5">
              {metaLine}
              <p className="text-sm opacity-80 leading-relaxed">{config.startInstructions}</p>
              {proctorNotice}
              {startForm}
            </div>
          </div>
        ) : config.startTemplate === 'proctored_vault' ? (
          <div
            style={{ backgroundColor: config.cardSurfaceColor }}
            className={`max-w-xl w-full mx-auto p-8 sm:p-10 border border-slate-200/80 space-y-6 ${radiusClass}`}
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200/60">
              <Lock className="w-5 h-5" style={{ color: config.primaryAccentColor }} />
              <div>
                <h1 className="text-xl font-semibold">{config.startHeroTitle || quiz.title}</h1>
                {metaLine}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Camera className="w-4 h-4 opacity-70" />
                <div className="font-medium">Face Feed</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Monitor className="w-4 h-4 opacity-70" />
                <div className="font-medium">Screen Share</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200/70 space-y-1">
                <Mic className="w-4 h-4 opacity-70" />
                <div className="font-medium">Audio Check</div>
              </div>
            </div>
            {proctorNotice}
            {startForm}
          </div>
        ) : config.startTemplate === 'academic_briefing' ? (
          <div
            style={{ backgroundColor: config.cardSurfaceColor }}
            className={`max-w-2xl w-full mx-auto p-8 sm:p-10 border border-slate-200/80 space-y-6 ${radiusClass}`}
          >
            <div className="space-y-2 pb-4 border-b border-slate-200/60">
              <div className="text-xs font-medium opacity-60">Formal Assessment Briefing</div>
              <h1 className="text-2xl font-semibold">{config.startHeroTitle || quiz.title}</h1>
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
            style={{ backgroundColor: config.cardSurfaceColor }}
            className={`max-w-lg w-full mx-auto p-8 sm:p-10 border border-slate-200/80 space-y-6 ${radiusClass}`}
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

    return (
      <div
        style={{
          backgroundColor: config.canvasBackgroundColor,
          backgroundImage:
            'radial-gradient(at 14% 10%, rgba(125, 211, 252, 0.22) 0px, transparent 50%), radial-gradient(at 86% 88%, rgba(56, 189, 248, 0.14) 0px, transparent 50%)',
          color: config.textColor,
          fontFamily: config.fontFamily,
        }}
        className={`min-h-screen flex flex-col ${fontSizeClass}`}
      >
        {/* Sticky Exam Header */}
        <header
          style={{ backgroundColor: config.cardSurfaceColor }}
          className="sticky top-0 z-30 border-b border-slate-200/70 backdrop-blur-md px-6 py-3.5 shadow-xs"
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <FrostLogo size="xs" showWordmark={false} />
              <div className="min-w-0">
                <h1 className="text-base font-semibold truncate">{quiz.title}</h1>
                <div className="text-xs opacity-70 truncate">
                  {candidateName} &middot; {candidateEmail}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {config.proctoringEnabled && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <Eye className="w-3.5 h-3.5" />
                    Proctored
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      warnings.length > 0 ? 'text-red-600' : 'opacity-70'
                    }`}
                  >
                    Warnings: {warnings.length}/{config.maxProctorWarnings}
                  </span>
                </div>
              )}

              {config.perQuestionTimerEnabled && (
                <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums px-2.5 py-1 rounded-md border border-slate-200/80">
                  <span>Question:</span>
                  <span className={questionSecondsLeft <= 10 ? 'text-red-600 font-semibold' : ''}>
                    {formatClock(questionSecondsLeft)}
                  </span>
                </div>
              )}

              {config.enableTimer && (
                <div
                  className={`inline-flex items-center gap-1.5 text-sm font-mono tabular-nums font-semibold px-3 py-1 rounded-md border ${
                    isLowTime
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-slate-200/80'
                  }`}
                >
                  <Clock className="w-4 h-4" />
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
                disabled={submitting}
                onClick={triggerSubmitFlow}
                style={{ backgroundColor: config.primaryAccentColor }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Submit Exam'}
              </button>
            </div>
          </div>

          {config.showQuizProgressBar && (
            <div className="max-w-6xl mx-auto mt-3">
              <div className="h-1.5 w-full bg-slate-200/70 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: config.primaryAccentColor,
                  }}
                  className="h-full transition-all duration-300"
                />
              </div>
            </div>
          )}
        </header>

        {/* Live Warning Banner */}
        {(liveBanner || examLockedMessage) && (
          <div className="sticky top-[68px] z-30 bg-red-600 text-white px-6 py-2.5 text-xs font-medium text-center flex items-center justify-center gap-2 shadow-md">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{examLockedMessage || liveBanner}</span>
          </div>
        )}

        {/* Offscreen-Decoded Screen Capture Video + Compact Self-View Proctor Feed */}
        {config.proctoringEnabled && (
          <div className="fixed bottom-4 right-4 z-40 flex items-end gap-2">
            <video
              ref={screenVideoRef}
              muted
              playsInline
              onLoadedData={pushLiveFrameNow}
              className="w-px h-px opacity-0 pointer-events-none fixed bottom-0 right-0"
            />
            <div className="w-40 rounded-xl overflow-hidden border border-slate-300/80 bg-slate-900 shadow-lg">
              <video
                ref={faceVideoRef}
                muted
                playsInline
                onLoadedData={pushLiveFrameNow}
                className="w-full h-24 object-cover"
              />
              <div className="px-2 py-1.5 text-[10px] text-slate-200 flex items-center justify-between gap-1 bg-slate-950/90">
                <button
                  type="button"
                  onClick={() => {
                    if (!faceReady) startWebcamProctoring();
                  }}
                  className={faceReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={faceReady ? 'Camera active' : 'Click to enable camera'}
                >
                  {faceReady ? 'Cam Live' : 'Enable Cam'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!screenReady) startScreenProctoring();
                  }}
                  className={screenReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={screenReady ? 'Screen sharing active' : 'Click to share screen'}
                >
                  {screenReady ? 'Scr On' : 'Share Scr'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!micReady) startMicProctoring();
                  }}
                  className={micReady ? 'text-emerald-400 font-medium' : 'text-amber-300 underline'}
                  title={micReady ? 'Microphone active' : 'Click to enable mic'}
                >
                  {micReady ? 'Mic On' : 'Mic'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Exam Layout */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Questions Column */}
          <div className={config.showQuestionNavigator ? 'lg:col-span-9 space-y-6' : 'lg:col-span-12 space-y-6'}>
            {currentPageQuestions.map((q) => {
              const globalIdx = activeQuestions.findIndex((item) => item.id === q.id);
              const inlineGrade = checkedInline[q.id];
              const isLocked =
                Boolean(examLockedMessage) ||
                (Boolean(inlineGrade) && config.lockAnswerAfterInlineCheck);
              const isFlagged = flaggedIds.has(q.id);

              return (
                <div
                  key={q.id}
                  style={{ backgroundColor: config.cardSurfaceColor }}
                  className={`p-6 sm:p-7 border border-slate-200/80 space-y-5 ${radiusClass}`}
                >
                  {/* Question Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/50">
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
                          className="px-2.5 py-1 text-xs font-medium text-sky-700 border border-sky-200 rounded-md hover:bg-sky-50"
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
                    className="fq-rich-content font-medium leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(q.promptHtml) }}
                  />

                  {/* Interactive Question Control */}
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
                      {config.showCorrectAnswerKey && (
                        <div className="text-xs">
                          <strong>Answer Key:</strong> {getExpectedAnswerPreview(q)}
                        </div>
                      )}
                      {config.showDetailedExplanation && q.correctionHtml && (
                        <div
                          className="fq-rich-content text-xs opacity-90 pt-1 border-t border-current/15"
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(q.correctionHtml) }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination Controls */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={currentPage === 0 || !config.allowBackNavigation}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border border-slate-300/80 rounded-lg disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
                Previous
              </button>

              <span className="text-xs font-mono tabular-nums opacity-70">
                Page {currentPage + 1} of {Math.max(1, pages.length)}
              </span>

              {currentPage < pages.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(pages.length - 1, p + 1))}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white rounded-lg"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={triggerSubmitFlow}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white rounded-lg"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Submitting...' : 'Finish & Submit'}
                </button>
              )}
            </div>
          </div>

          {/* Right Question Navigator Sidebar */}
          {config.showQuestionNavigator && (
            <aside
              style={{ backgroundColor: config.cardSurfaceColor }}
              className={`lg:col-span-3 p-5 border border-slate-200/80 space-y-4 sticky top-24 ${radiusClass}`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Question Navigator</span>
                <span className="font-mono tabular-nums opacity-70">
                  {answeredCount}/{activeQuestions.length}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {activeQuestions.map((q, idx) => {
                  const answered =
                    answers[q.id] !== undefined &&
                    answers[q.id] !== '' &&
                    (!Array.isArray(answers[q.id]) || answers[q.id].length > 0);
                  const flagged = flaggedIds.has(q.id);
                  const targetPage = pages.findIndex((pg) => pg.some((item) => item.id === q.id));
                  const isCurrent = targetPage === currentPage;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={!config.allowBackNavigation && targetPage < currentPage}
                      onClick={() => {
                        if (targetPage >= 0) setCurrentPage(targetPage);
                      }}
                      style={{
                        backgroundColor: answered ? config.primaryAccentColor : undefined,
                        borderColor: isCurrent ? config.primaryAccentColor : undefined,
                      }}
                      className={`h-9 text-xs font-mono font-medium rounded-md border transition-colors relative ${
                        answered
                          ? 'text-white border-transparent'
                          : 'border-slate-200/80 opacity-85 hover:opacity-100'
                      } ${isCurrent ? 'ring-2 ring-offset-1 ring-sky-500/40' : ''}`}
                    >
                      {idx + 1}
                      {flagged && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-white" />
                      )}
                    </button>
                  );
                })}
              </div>
            </aside>
          )}
        </main>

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
                  const hasAns =
                    answers[q.id] !== undefined &&
                    answers[q.id] !== '' &&
                    (!Array.isArray(answers[q.id]) || answers[q.id].length > 0);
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
                  disabled={submitting}
                  onClick={() => finalizeSubmission(false)}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-xl"
                >
                  {submitting ? 'Submitting...' : 'Confirm Final Submit'}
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

  return (
    <div
      style={{
        backgroundColor: config.canvasBackgroundColor,
        backgroundImage:
          'radial-gradient(at 14% 10%, rgba(125, 211, 252, 0.22) 0px, transparent 50%), radial-gradient(at 86% 88%, rgba(56, 189, 248, 0.14) 0px, transparent 50%)',
        color: config.textColor,
        fontFamily: config.fontFamily,
      }}
      className="min-h-screen py-10 px-6"
    >
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Score Display Card by Configured Template */}
        <div
          style={{ backgroundColor: config.cardSurfaceColor }}
          className={`p-8 border border-slate-200/80 space-y-6 ${radiusClass}`}
        >
          {heldForApproval ? (
            <div className="text-center space-y-3 py-6">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600" />
              <h2 className="text-2xl font-semibold">Submission Sent to Creator</h2>
              <p className="text-sm opacity-75 max-w-md mx-auto">
                {config.customCompletionMessage} Final grades will be released after creator review.
              </p>
            </div>
          ) : config.scoreTemplate === 'certificate_award' ? (
            <div className="border-2 border-slate-300/80 rounded-xl p-8 text-center space-y-5">
              <Award className="w-10 h-10 mx-auto" style={{ color: config.primaryAccentColor }} />
              <div className="text-xs font-medium opacity-60">Certificate of Assessment Completion</div>
              <h2 className="text-3xl font-semibold tracking-tight">{finalSubmission.candidateName}</h2>
              <p className="text-sm opacity-75">
                Completed <strong>{quiz.title}</strong> with a score of{' '}
                <span className="font-mono font-semibold">
                  {finalSubmission.score} / {finalSubmission.maxScore} ({pct}%)
                </span>
              </p>
              <div className="flex flex-wrap justify-center gap-6 pt-3 text-xs font-mono opacity-75">
                {config.showGradeLetterOnScore && <span>Grade: {gradeLetter}</span>}
                {config.showPassFailVerdict && (
                  <span>Verdict: {finalSubmission.passed ? 'PASSED' : 'NOT PASSED'}</span>
                )}
                {config.showCertificateSerial && <span>ID: {finalSubmission.id}</span>}
              </div>
            </div>
          ) : config.scoreTemplate === 'radial_mastery' ? (
            <div className="flex flex-col sm:flex-row items-center gap-8">
              <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" stroke="#e2e8f0" strokeWidth="10" fill="none" />
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    stroke={config.primaryAccentColor}
                    strokeWidth="10"
                    fill="none"
                    strokeDasharray={`${(pct / 100) * 326.7} 326.7`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-mono font-semibold tabular-nums">{pct}%</span>
                  {config.showGradeLetterOnScore && (
                    <span className="text-xs font-semibold opacity-70">Grade {gradeLetter}</span>
                  )}
                </div>
              </div>
              <div className="space-y-2 flex-1">
                <h2 className="text-2xl font-semibold">{quiz.title}</h2>
                <p className="text-sm opacity-75">
                  {finalSubmission.candidateName} &middot; {finalSubmission.candidateEmail}
                </p>
                <div className="text-sm font-mono tabular-nums pt-1">
                  Score: <strong>{finalSubmission.score}</strong> / {finalSubmission.maxScore} pts
                  {config.showTimeSpentBreakdown && (
                    <> &middot; Time: {formatClock(finalSubmission.timeSpentSeconds)}</>
                  )}
                </div>
                {config.showPassFailVerdict && (
                  <div
                    className={`text-sm font-semibold ${
                      finalSubmission.passed ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {finalSubmission.passed ? 'Passed Assessment' : 'Below Passing Threshold'}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* precision_ledger, section_breakdown, compact_transcript */
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200/60">
                <div>
                  <h2 className="text-2xl font-semibold">{quiz.title}</h2>
                  <p className="text-xs opacity-70 mt-1">
                    {finalSubmission.candidateName} &middot; {finalSubmission.candidateEmail}
                  </p>
                </div>
                {config.showPassFailVerdict && (
                  <div
                    className={`text-sm font-semibold ${
                      finalSubmission.passed ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {finalSubmission.passed ? 'Passed' : 'Not Passed'}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-xs opacity-65">Final Score</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-0.5">
                    {finalSubmission.score} / {finalSubmission.maxScore}
                  </div>
                </div>
                <div>
                  <div className="text-xs opacity-65">Percentage</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-0.5">{pct}%</div>
                </div>
                {config.showGradeLetterOnScore && (
                  <div>
                    <div className="text-xs opacity-65">Grade</div>
                    <div className="text-2xl font-mono font-semibold mt-0.5">{gradeLetter}</div>
                  </div>
                )}
                {config.showTimeSpentBreakdown && (
                  <div>
                    <div className="text-xs opacity-65">Time Spent</div>
                    <div className="text-2xl font-mono font-semibold tabular-nums mt-0.5">
                      {formatClock(finalSubmission.timeSpentSeconds)}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-xs opacity-75 pt-2">{config.customCompletionMessage}</p>
            </div>
          )}

          {aiFeedbackText && (
            <div className="p-4 rounded-lg bg-sky-50 text-sky-950 border border-sky-200 text-sm space-y-1">
              <div className="text-xs font-semibold">Frost AI Performance Summary</div>
              <p className="leading-relaxed">{aiFeedbackText}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200/60">
            <div className="text-xs opacity-65">
              Results delivered immediately to quiz creator analytics.
            </div>
            <div className="flex items-center gap-2.5">
              {config.allowCandidateDownloadSummary && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300/80 rounded-lg"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Summary
                </button>
              )}
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  style={{ backgroundColor: config.primaryAccentColor }}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-lg"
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
                      style={{ backgroundColor: config.cardSurfaceColor }}
                      className={`p-5 border border-slate-200/80 space-y-3 ${radiusClass}`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold">
                          Q{idx + 1} · {g?.isCorrect ? 'Correct' : g?.isPartial ? 'Partial Credit' : g?.needsManualReview ? 'Pending Review' : 'Incorrect'}
                        </span>
                        {config.showPerQuestionScoreInReview && g && (
                          <span className="font-mono tabular-nums font-semibold">
                            {g.earnedPoints} / {g.maxPoints} pts
                          </span>
                        )}
                      </div>
                      <div
                        className="fq-rich-content text-sm font-medium"
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(q.promptHtml) }}
                      />
                      {config.showCorrectAnswerKey && (
                        <div className="text-xs opacity-80">
                          <strong>Expected Key:</strong> {getExpectedAnswerPreview(q)}
                        </div>
                      )}
                      {config.showDetailedExplanation && q.correctionHtml && (
                        <div
                          className="fq-rich-content text-xs opacity-85 pt-2 border-t border-slate-200/60"
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(q.correctionHtml) }}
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
