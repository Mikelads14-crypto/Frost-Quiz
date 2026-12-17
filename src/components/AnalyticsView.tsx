import React, { useMemo, useState } from 'react';
import {
  AiDetectionResult,
  QuestionGrade,
  QuizDocument,
  SubmissionDocument,
} from '../types';
import {
  getExpectedAnswerPreview,
  getUserAnswerPreview,
  roundScoreValue,
} from '../data/questionTypes';
import { stripHtmlToText } from '../utils/sanitize';
import { gradeSubZeroOfflineQuestion } from '../utils/subZeroOfflineEngine';
import {
  ANTI_GLACE_MODEL,
  buildTooShortResult,
  getAntiGlaceVerdictLabel,
  isLongAnswerEligible,
} from '../utils/antiGlace';
import { auth } from '../firebase';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Sliders,
  Trash2,
  Download,
  Search,
  Sparkles,
  CheckCircle2,
  Camera,
  Monitor,
  Mic,
  Globe,
  AlertTriangle,
  X,
  ClipboardCheck,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Loader2,
} from 'lucide-react';

interface AnalyticsViewProps {
  quizzes: QuizDocument[];
  submissions: SubmissionDocument[];
  selectedQuizId: string;
  onSelectQuizId: (id: string) => void;
  onConfigureQuiz: (quiz: QuizDocument) => void;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onUpdateSubmission: (sub: SubmissionDocument) => Promise<void>;
  onDeleteSubmission: (quizId: string, submissionId: string) => Promise<void>;
}

const CHART_COLORS = ['#0284c7', '#16a34a', '#d97706', '#dc2626', '#6366f1', '#0891b2'];

const FROST_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(15, 23, 42, 0.88)',
  borderColor: 'rgba(148, 163, 184, 0.28)',
  borderRadius: '12px',
  color: '#f8fafc',
  backdropFilter: 'blur(12px)',
  fontSize: '12px',
};

const METER_WIDTH_CLASSES = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-1/2',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-3/4',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

function getMeterWidthClass(percent: number): string {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const idx = Math.round(clamped / 5);
  return METER_WIDTH_CLASSES[idx] || 'w-0';
}

function getSubmissionAiFlagCounts(sub: SubmissionDocument): { likelyAi: number; mixed: number } {
  let likelyAi = 0;
  let mixed = 0;
  Object.values(sub.grades || {}).forEach((g) => {
    if (g?.aiDetection?.verdict === 'likely_ai') likelyAi += 1;
    else if (g?.aiDetection?.verdict === 'mixed_uncertain') mixed += 1;
  });
  return { likelyAi, mixed };
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  quizzes,
  submissions,
  selectedQuizId,
  onSelectQuizId,
  onConfigureQuiz,
  onDeleteQuiz,
  onUpdateSubmission,
  onDeleteSubmission,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_manual' | 'flagged'>('all');
  const [inspectingSub, setInspectingSub] = useState<SubmissionDocument | null>(null);
  const [inspectTab, setInspectTab] = useState<'grading' | 'proctoring'>('grading');
  const [draftGrades, setDraftGrades] = useState<Record<string, QuestionGrade>>({});
  const [aiGradingId, setAiGradingId] = useState<string | null>(null);
  const [detectingId, setDetectingId] = useState<string | null>(null);
  const [scanningAllAi, setScanningAllAi] = useState(false);
  const [detectErrors, setDetectErrors] = useState<Record<string, string>>({});
  const [savingGrades, setSavingGrades] = useState(false);

  const selectedQuiz = useMemo(
    () => quizzes.find((q) => q.id === selectedQuizId) || null,
    [quizzes, selectedQuizId]
  );

  const quizMap = useMemo(() => {
    const m = new Map<string, QuizDocument>();
    quizzes.forEach((q) => m.set(q.id, q));
    return m;
  }, [quizzes]);

  const scopedSubmissions = useMemo(() => {
    let list =
      selectedQuizId === 'all'
        ? submissions
        : submissions.filter((s) => s.quizId === selectedQuizId);
    if (statusFilter === 'pending_manual') {
      list = list.filter((s) => s.gradingStatus === 'pending_manual');
    } else if (statusFilter === 'flagged') {
      list = list.filter((s) => s.proctorWarningsCount > 0);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.candidateName.toLowerCase().includes(q) ||
          s.candidateEmail.toLowerCase().includes(q)
      );
    }
    return list;
  }, [submissions, selectedQuizId, statusFilter, search]);

  // KPI metrics
  const kpis = useMemo(() => {
    const total = scopedSubmissions.length;
    const avgPct =
      total > 0
        ? Math.round(
            (scopedSubmissions.reduce((sum, s) => sum + (Number(s.percentage) || 0), 0) / total) *
              10
          ) / 10
        : 0;
    const passCount = scopedSubmissions.filter((s) => s.passed).length;
    const passRate = total > 0 ? Math.round((passCount / total) * 100) : 0;
    const pendingManual = scopedSubmissions.filter((s) => s.gradingStatus === 'pending_manual').length;
    const totalWarnings = scopedSubmissions.reduce(
      (sum, s) => sum + (Number(s.proctorWarningsCount) || 0),
      0
    );
    return { total, avgPct, passRate, pendingManual, totalWarnings };
  }, [scopedSubmissions]);

  // Chart 1: Score Distribution Histogram
  const distributionData = useMemo(() => {
    const buckets = [
      { range: '0–19%', count: 0 },
      { range: '20–39%', count: 0 },
      { range: '40–59%', count: 0 },
      { range: '60–79%', count: 0 },
      { range: '80–100%', count: 0 },
    ];
    scopedSubmissions.forEach((s) => {
      const p = Number(s.percentage) || 0;
      if (p < 20) buckets[0].count++;
      else if (p < 40) buckets[1].count++;
      else if (p < 60) buckets[2].count++;
      else if (p < 80) buckets[3].count++;
      else buckets[4].count++;
    });
    return buckets;
  }, [scopedSubmissions]);

  // Chart 2: Score Trend Across Submissions
  const trendData = useMemo(() => {
    return [...scopedSubmissions]
      .reverse()
      .slice(-20)
      .map((s, idx) => ({
        attempt: `#${idx + 1}`,
        name: s.candidateName,
        score: Number(s.percentage) || 0,
        warnings: s.proctorWarningsCount || 0,
      }));
  }, [scopedSubmissions]);

  // Chart 3: Proctor Warning Breakdown
  const warningBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    scopedSubmissions.forEach((s) => {
      (s.proctorWarnings || []).forEach((w) => {
        const label = w.type.replace(/_/g, ' ');
        counts.set(label, (counts.get(label) || 0) + 1);
      });
    });
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [scopedSubmissions]);

  // Chart 4: Per-Question Accuracy (when single quiz selected)
  const questionAccuracyData = useMemo(() => {
    if (!selectedQuiz) return [];
    return selectedQuiz.questions.map((q, idx) => {
      let correct = 0;
      let total = 0;
      scopedSubmissions.forEach((s) => {
        const g = s.grades?.[q.id];
        if (g) {
          total++;
          if (g.isCorrect) correct++;
        }
      });
      return {
        label: `Q${idx + 1}`,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
      };
    });
  }, [selectedQuiz, scopedSubmissions]);

  const openInspector = (sub: SubmissionDocument) => {
    setInspectingSub(sub);
    setDraftGrades(JSON.parse(JSON.stringify(sub.grades || {})));
    setDetectErrors({});
    setDetectingId(null);
    setScanningAllAi(false);
    setInspectTab('grading');
  };

  const handleAiGradeQuestion = async (sub: SubmissionDocument, questionId: string) => {
    const parentQuiz = quizMap.get(sub.quizId);
    const q = parentQuiz?.questions.find((item) => item.id === questionId);
    if (!parentQuiz || !q) return;

    const applySubZeroOfflineGrade = () => {
      const offlineGrade = gradeSubZeroOfflineQuestion(
        stripHtmlToText(q.correctionHtml),
        sub.answers?.[questionId] ?? '',
        q.points,
        q.acceptedAnswers
      );
      setDraftGrades((prev) => ({
        ...prev,
        [questionId]: {
          earnedPoints: offlineGrade.earnedPoints,
          maxPoints: q.points,
          isCorrect: offlineGrade.isCorrect,
          isPartial: offlineGrade.isPartial,
          gradedBy: 'ai',
          feedback: offlineGrade.feedback,
          needsManualReview: false,
          ...(prev[questionId]?.aiDetection ? { aiDetection: prev[questionId].aiDetection } : {}),
        },
      }));
    };

    setAiGradingId(questionId);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        applySubZeroOfflineGrade();
        return;
      }
      const token = await auth.currentUser?.getIdToken().catch(() => '');
      const res = await fetch('/api/frost/grade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          modelId: parentQuiz.config.aiGradingModel || 'frost-1.5',
          questionPrompt: stripHtmlToText(q.promptHtml),
          expectedCorrection: stripHtmlToText(q.correctionHtml),
          candidateAnswer: sub.answers?.[questionId] ?? '',
          maxPoints: q.points,
          decimalPrecision: parentQuiz.config.allowDecimalPoints
            ? parentQuiz.config.decimalPrecision
            : 0,
          strictness: parentQuiz.config.aiGradingStrictness || 'balanced',
        }),
      });
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (res.ok) {
        const earned = Number(data.earnedPoints) || 0;
        setDraftGrades((prev) => ({
          ...prev,
          [questionId]: {
            earnedPoints: earned,
            maxPoints: q.points,
            isCorrect: earned >= q.points * 0.99,
            isPartial: earned > 0 && earned < q.points * 0.99,
            gradedBy: 'ai',
            feedback: data.feedback || 'Graded by Frost AI.',
            needsManualReview: false,
            ...(prev[questionId]?.aiDetection ? { aiDetection: prev[questionId].aiDetection } : {}),
          },
        }));
      } else if (res.status >= 500 || res.status === 0) {
        applySubZeroOfflineGrade();
      }
    } catch {
      applySubZeroOfflineGrade();
    } finally {
      setAiGradingId(null);
    }
  };

  const handleDetectAiAnswer = async (sub: SubmissionDocument, questionId: string) => {
    const parentQuiz = quizMap.get(sub.quizId);
    const q = parentQuiz?.questions.find((item) => item.id === questionId);
    if (!parentQuiz || !q) return;

    const { eligible, text, wordCount } = isLongAnswerEligible(q.type, sub.answers?.[questionId]);
    if (!eligible) return;

    setDetectErrors((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });

    const saveDetectionToDraft = (result: AiDetectionResult) => {
      setDraftGrades((prev) => {
        const existing = prev[questionId] || {
          earnedPoints: 0,
          maxPoints: q.points,
          isCorrect: false,
          isPartial: false,
          gradedBy: 'manual' as const,
        };
        return {
          ...prev,
          [questionId]: {
            ...existing,
            aiDetection: result,
          },
        };
      });
    };

    if (wordCount < ANTI_GLACE_MODEL.minWords) {
      saveDetectionToDraft(buildTooShortResult(wordCount));
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setDetectErrors((prev) => ({
        ...prev,
        [questionId]: 'Anti-Glace requires an internet connection to scan long answers.',
      }));
      return;
    }

    setDetectingId(questionId);
    try {
      const token = await auth.currentUser?.getIdToken().catch(() => '');
      if (!token) {
        setDetectErrors((prev) => ({
          ...prev,
          [questionId]: 'Please sign in again to run Anti-Glace.',
        }));
        return;
      }

      const res = await fetch('/api/frost/anti-glace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          answerText: text,
          questionPrompt: stripHtmlToText(q.promptHtml),
        }),
      });
      const raw = await res.text();
      let data: any = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setDetectErrors((prev) => ({
          ...prev,
          [questionId]: data?.error || 'Anti-Glace scan failed. Please try again.',
        }));
        return;
      }
      saveDetectionToDraft(data as AiDetectionResult);
    } catch {
      setDetectErrors((prev) => ({
        ...prev,
        [questionId]: 'Could not reach Anti-Glace. Check your connection and try again.',
      }));
    } finally {
      setDetectingId((cur) => (cur === questionId ? null : cur));
    }
  };

  const handleScanAllLongAnswers = async (sub: SubmissionDocument) => {
    const parentQuiz = quizMap.get(sub.quizId);
    if (!parentQuiz) return;
    const targets = parentQuiz.questions.filter((q) => {
      const check = isLongAnswerEligible(q.type, sub.answers?.[q.id]);
      return check.eligible && check.wordCount >= ANTI_GLACE_MODEL.minWords;
    });
    if (targets.length === 0) return;

    setScanningAllAi(true);
    try {
      for (const q of targets) {
        await handleDetectAiAnswer(sub, q.id);
      }
    } finally {
      setScanningAllAi(false);
    }
  };

  const handleSaveManualGrades = async () => {
    if (!inspectingSub) return;
    setSavingGrades(true);
    try {
      const parentQuiz = quizMap.get(inspectingSub.quizId);
      let rawSum = 0;
      let maxSum = 0;
      Object.values(draftGrades).forEach((g) => {
        rawSum += Number(g.earnedPoints) || 0;
        maxSum += Number(g.maxPoints) || 0;
      });
      const finalScore = parentQuiz
        ? roundScoreValue(rawSum, parentQuiz.config)
        : Math.round(rawSum * 100) / 100;
      const finalMax = parentQuiz
        ? roundScoreValue(maxSum, parentQuiz.config)
        : Math.round(maxSum * 100) / 100;
      const pct =
        finalMax > 0
          ? Math.max(0, Math.min(100, Math.round((finalScore / finalMax) * 10000) / 100))
          : 0;
      const passThreshold = parentQuiz?.config.passingScorePercent ?? 60;

      const updated: SubmissionDocument = {
        ...inspectingSub,
        grades: draftGrades,
        score: finalScore,
        maxScore: finalMax,
        percentage: pct,
        passed: pct >= passThreshold,
        gradingStatus: 'graded',
        updatedAt: new Date().toISOString(),
      };
      await onUpdateSubmission(updated);
      setInspectingSub(updated);
    } finally {
      setSavingGrades(false);
    }
  };

  const exportCsv = () => {
    const maskEmail = selectedQuiz?.config.anonymizeCandidateInExport;
    const rows = [
      ['Submission ID', 'Quiz', 'Candidate Name', 'Email', 'Score', 'Max Score', 'Percentage', 'Status', 'Warnings', 'Time (s)'],
      ...scopedSubmissions.map((s) => [
        s.id,
        quizMap.get(s.quizId)?.title || s.quizId,
        s.candidateName,
        maskEmail ? s.candidateEmail.replace(/(^.).+(@.*$)/, '$1***$2') : s.candidateEmail,
        String(s.score),
        String(s.maxScore),
        `${s.percentage}%`,
        s.passed ? 'Passed' : 'Failed',
        String(s.proctorWarningsCount),
        String(s.timeSpentSeconds),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `frostquiz-analytics-${selectedQuizId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inspectedQuiz = inspectingSub ? quizMap.get(inspectingSub.quizId) : null;

  return (
    <div className="space-y-6">
      {/* Top Per-Quiz Filter & Actions Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-slate-800/70">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            Assessment Analytics &amp; Grading
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Inspect per-quiz graphs, manual &amp; Frost AI grades, face/screen captures, visited sites, and spoken audio logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter analytics by quiz"
            value={selectedQuizId}
            onChange={(e) => onSelectQuizId(e.target.value)}
            className="px-3.5 py-2 text-sm font-medium bg-white/75 dark:bg-slate-950/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 rounded-xl w-full sm:w-auto sm:min-w-[220px] focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          >
            <option value="all">All Quizzes ({quizzes.length})</option>
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>

          {selectedQuiz && (
            <>
              <button
                type="button"
                onClick={() => onConfigureQuiz(selectedQuiz)}
                className="fq-frost-soft inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-xl hover:bg-white/80 dark:hover:bg-slate-800/70 whitespace-nowrap shrink-0 transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                Configure Quiz
              </button>
              <button
                type="button"
                onClick={() => onDeleteQuiz(selectedQuiz.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 bg-white/75 dark:bg-slate-950/60 border border-red-200/80 dark:border-red-900/60 rounded-xl hover:bg-red-50/80 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Quiz
              </button>
            </>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-xl whitespace-nowrap shrink-0 shadow-sm shadow-sky-600/20"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 5-Column Clean KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="fq-frost rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Submissions</div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.total}
          </div>
        </div>
        <div className="fq-frost rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Score</div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.avgPct}%
          </div>
        </div>
        <div className="fq-frost rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pass Rate</div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {kpis.passRate}%
          </div>
        </div>
        <div className="fq-frost rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Marks</div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {kpis.pendingManual}
          </div>
        </div>
        <div className="fq-frost rounded-2xl p-4 sm:p-5 col-span-2 sm:col-span-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Proctor Warnings</div>
          <div className="text-2xl sm:text-3xl font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 mt-1">
            {kpis.totalWarnings}
          </div>
        </div>
      </div>

      {/* Graphical Representations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 fq-frost rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Score Distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Candidate counts grouped by percentage band</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distributionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" vertical={false} />
                <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={FROST_TOOLTIP_STYLE} cursor={{ fill: 'var(--fq-chart-cursor, rgba(56, 189, 248, 0.1))' }} />
                <Bar dataKey="count" fill="var(--color-sky-600, #0284c7)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 fq-frost rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Score Trend Over Submissions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Chronological percentage progression across recent attempts</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" vertical={false} />
                <XAxis dataKey="attempt" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={FROST_TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="var(--color-sky-600, #0284c7)"
                  fill="var(--color-sky-600, #0284c7)"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {selectedQuiz && questionAccuracyData.length > 0 && (
          <div className="lg:col-span-7 fq-frost rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Per-Question Accuracy (%) — {selectedQuiz.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Identify high-difficulty questions where candidates struggle</p>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionAccuracyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={FROST_TOOLTIP_STYLE} cursor={{ fill: 'rgba(22, 163, 74, 0.08)' }} />
                  <Bar dataKey="accuracy" fill="#16a34a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div
          className={
            selectedQuiz && questionAccuracyData.length > 0
              ? 'lg:col-span-5 fq-frost rounded-2xl p-5 space-y-4'
              : 'lg:col-span-12 fq-frost rounded-2xl p-5 space-y-4'
          }
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Proctor Warnings Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Violation categories logged across monitored sessions</p>
          </div>
          {warningBreakdown.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              No proctor warnings recorded in this view.
            </div>
          ) : (
            <div className="h-56 w-full flex items-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={warningBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={78}
                    label={({ name, value }) => `${name} (${value})`}
                  >
                    {warningBreakdown.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={FROST_TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Submissions Table with Search & Filters */}
      <div className="fq-frost rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200/60 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-3">
          <div className="fq-frost-soft flex flex-wrap items-center gap-1 p-1 rounded-xl">
            {(
              [
                { id: 'all', label: 'All Results' },
                { id: 'pending_manual', label: 'Needs Manual Grade' },
                { id: 'flagged', label: 'Proctor Warnings' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-auto">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate name or email..."
              className="pl-9 pr-3.5 py-1.5 text-xs bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        </div>

        {/* Mobile Card View for Submissions */}
        <div className="md:hidden divide-y divide-slate-200/60 dark:divide-slate-800/70">
          {scopedSubmissions.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
              No submissions yet. Share a published quiz link and results will appear here immediately upon submission.
            </div>
          ) : (
            scopedSubmissions.map((sub) => (
              <div key={sub.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {sub.candidateName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {sub.candidateEmail}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {quizMap.get(sub.quizId)?.title || sub.quizId}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {sub.score} / {sub.maxScore}
                    </div>
                    <div className={`text-xs font-medium ${sub.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {sub.percentage}% · {sub.passed ? 'Pass' : 'Fail'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className={sub.gradingStatus === 'pending_manual' ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                    {sub.gradingStatus === 'pending_manual' ? 'Needs Manual Mark' : sub.gradingStatus === 'graded' ? 'Graded' : 'Auto-Graded'}
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span className={`font-mono tabular-nums ${sub.proctorWarningsCount > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}`}>
                    {sub.proctorWarningsCount} warn
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums">
                    {Math.floor(sub.timeSpentSeconds / 60)}m {sub.timeSpentSeconds % 60}s
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openInspector(sub)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/20 rounded-xl transition-colors"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Mark &amp; Inspect
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteSubmission(sub.quizId, sub.id);
                      if (inspectingSub?.id === sub.id) {
                        setInspectingSub(null);
                      }
                    }}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-red-600 fq-frost-soft rounded-xl"
                    title="Delete submission and allow user to retake"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/60 dark:border-slate-800/70 text-xs text-slate-500 dark:text-slate-400 bg-white/40 dark:bg-slate-950/40">
                <th className="py-3 px-4 font-medium">Candidate</th>
                <th className="py-3 px-4 font-medium">Quiz</th>
                <th className="py-3 px-4 font-medium text-right">Score</th>
                <th className="py-3 px-4 font-medium">Grading Status</th>
                <th className="py-3 px-4 font-medium text-right">Proctor Warnings</th>
                <th className="py-3 px-4 font-medium text-right">Time</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/60 text-sm">
              {scopedSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    No submissions yet. Share a published quiz link and results will appear here immediately upon submission.
                  </td>
                </tr>
              ) : (
                scopedSubmissions.map((sub) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-white/60 dark:hover:bg-slate-800/45 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {sub.candidateName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{sub.candidateEmail}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {quizMap.get(sub.quizId)?.title || sub.quizId}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {sub.score} / {sub.maxScore}
                      </div>
                      <div
                        className={`text-xs ${
                          sub.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {sub.percentage}% · {sub.passed ? 'Pass' : 'Fail'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          sub.gradingStatus === 'pending_manual'
                            ? 'text-amber-600 dark:text-amber-400 font-medium'
                            : 'text-emerald-600 dark:text-emerald-400 font-medium'
                        }
                      >
                        {sub.gradingStatus === 'pending_manual'
                          ? 'Needs Manual Mark'
                          : sub.gradingStatus === 'graded'
                          ? 'Graded'
                          : 'Auto-Graded'}
                      </span>
                      {(() => {
                        const flags = getSubmissionAiFlagCounts(sub);
                        if (flags.likelyAi > 0) {
                          return (
                            <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-0.5">
                              {ANTI_GLACE_MODEL.name}: {flags.likelyAi} likely AI
                            </div>
                          );
                        }
                        if (flags.mixed > 0) {
                          return (
                            <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                              {ANTI_GLACE_MODEL.name}: {flags.mixed} mixed
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <span
                        className={
                          sub.proctorWarningsCount > 0
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {sub.proctorWarningsCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {Math.floor(sub.timeSpentSeconds / 60)}m {sub.timeSpentSeconds % 60}s
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openInspector(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/20 rounded-lg whitespace-nowrap transition-colors"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          Mark &amp; Inspect
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteSubmission(sub.quizId, sub.id);
                            if (inspectingSub?.id === sub.id) {
                              setInspectingSub(null);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          title="Delete submission and allow user to retake"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SUBMISSION INSPECTOR MODAL: MANUAL/AI GRADING + FULL PROCTOR EVIDENCE */}
      {inspectingSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="fq-frost rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/60 dark:border-slate-800/70 flex items-start sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                  {inspectingSub.candidateName} &middot; {inspectedQuiz?.title || 'Submission'}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="truncate">{inspectingSub.candidateEmail}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums">
                    Score: {inspectingSub.score}/{inspectingSub.maxScore} ({inspectingSub.percentage}%)
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums text-red-600 dark:text-red-400">
                    {inspectingSub.proctorWarningsCount} proctor warnings
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSub(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Inspector Tabs */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200/50 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-3">
              <div className="fq-frost-soft inline-flex flex-wrap items-center gap-1 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setInspectTab('grading')}
                  className={`px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    inspectTab === 'grading'
                      ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Manual &amp; Frost AI Grading
                </button>
                <button
                  type="button"
                  onClick={() => setInspectTab('proctoring')}
                  className={`px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    inspectTab === 'proctoring'
                      ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Proctor Evidence: Screen, Face, Sites &amp; Audio
                </button>
              </div>

              {inspectTab === 'grading' && (
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const scannableCount = (inspectedQuiz?.questions || []).filter((q) => {
                      const check = isLongAnswerEligible(q.type, inspectingSub.answers?.[q.id]);
                      return check.eligible && check.wordCount >= ANTI_GLACE_MODEL.minWords;
                    }).length;
                    if (scannableCount === 0) return null;
                    return (
                      <button
                        type="button"
                        disabled={scanningAllAi || detectingId !== null}
                        onClick={() => handleScanAllLongAnswers(inspectingSub)}
                        title="Run Anti-Glace AI detector across all long answers (grading only)"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/20 rounded-xl disabled:opacity-50 transition-colors"
                      >
                        {scanningAllAi ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ScanSearch className="w-3.5 h-3.5" />
                        )}
                        {scanningAllAi
                          ? `Scanning with ${ANTI_GLACE_MODEL.name}...`
                          : `${ANTI_GLACE_MODEL.name} Scan (${scannableCount})`}
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    disabled={savingGrades}
                    onClick={handleSaveManualGrades}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {savingGrades ? 'Saving Marks...' : 'Save Final Marks'}
                  </button>
                </div>
              )}
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {inspectTab === 'grading' ? (
                <div className="space-y-4">
                  {(inspectedQuiz?.questions || []).map((q, idx) => {
                    const g = draftGrades[q.id] || {
                      earnedPoints: 0,
                      maxPoints: q.points,
                      isCorrect: false,
                      isPartial: false,
                      gradedBy: 'manual' as const,
                    };
                    const rawAns = inspectingSub.answers?.[q.id];
                    const formattedAns = getUserAnswerPreview(q, rawAns);
                    const longCheck = isLongAnswerEligible(q.type, rawAns);
                    const detection = g.aiDetection;
                    const detectError = detectErrors[q.id];

                    return (
                      <div
                        key={q.id}
                        className="fq-frost-soft p-4 rounded-xl space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              Q{idx + 1} &middot; {q.type.replace(/_/g, ' ')} &middot; Max {q.points} pts
                              {longCheck.eligible && longCheck.wordCount > 0 ? ` · ${longCheck.wordCount} words` : ''}
                            </div>
                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                              {stripHtmlToText(q.promptHtml)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {longCheck.eligible && (
                              <button
                                type="button"
                                disabled={detectingId === q.id || scanningAllAi || longCheck.wordCount === 0}
                                onClick={() => handleDetectAiAnswer(inspectingSub, q.id)}
                                title={
                                  longCheck.wordCount === 0
                                    ? 'No written response to scan'
                                    : `${ANTI_GLACE_MODEL.tagline} — scan this response`
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 rounded-lg hover:bg-indigo-500/15 disabled:opacity-50 transition-colors"
                              >
                                {detectingId === q.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ScanSearch className="w-3.5 h-3.5" />
                                )}
                                {detectingId === q.id
                                  ? 'Scanning...'
                                  : detection
                                  ? 'Re-scan'
                                  : ANTI_GLACE_MODEL.name}
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={aiGradingId === q.id}
                              onClick={() => handleAiGradeQuestion(inspectingSub, q.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg hover:bg-sky-500/15 disabled:opacity-50"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {aiGradingId === q.id ? 'Grading...' : 'Frost AI Grade'}
                            </button>

                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.25"
                                min={0}
                                max={q.points}
                                value={g.earnedPoints}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  setDraftGrades((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      ...g,
                                      earnedPoints: val,
                                      maxPoints: q.points,
                                      isCorrect: val >= q.points * 0.99,
                                      isPartial: val > 0 && val < q.points * 0.99,
                                      gradedBy: 'manual',
                                      needsManualReview: false,
                                    },
                                  }));
                                }}
                                className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-lg text-right"
                              />
                              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">/ {q.points}</span>
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-white/55 dark:bg-slate-950/55 border border-slate-200/50 dark:border-slate-800/60 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <strong>Candidate Response:</strong>{' '}
                            <span
                              className={`font-medium whitespace-pre-wrap break-words ${
                                g.isCorrect
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : g.isPartial
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {formattedAns}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <strong>Correct Answer / Key:</strong>{' '}
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              {getExpectedAnswerPreview(q)}
                            </span>
                          </div>
                          {q.correctionHtml && (
                            <div className="text-[11px] opacity-85 pt-1.5 border-t border-slate-200/50 dark:border-slate-800/50">
                              <strong>Explanation / Solution:</strong> {stripHtmlToText(q.correctionHtml)}
                            </div>
                          )}
                          {typeof rawAns === 'string' && rawAns.startsWith('data:image') && (
                            <img
                              src={rawAns}
                              alt="Candidate sketch"
                              referrerPolicy="no-referrer"
                              className="max-h-40 rounded-lg border border-slate-200 bg-white"
                            />
                          )}
                          {rawAns?.dataUrl && (
                            <img
                              src={rawAns.dataUrl}
                              alt="Candidate upload"
                              referrerPolicy="no-referrer"
                              className="max-h-40 rounded-lg border border-slate-200"
                            />
                          )}
                        </div>

                        {detectError && (
                          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            <span>{detectError}</span>
                          </div>
                        )}

                        {detection && !detectError && (() => {
                          const isAi = detection.verdict === 'likely_ai';
                          const isMixed = detection.verdict === 'mixed_uncertain';
                          const isHuman = detection.verdict === 'likely_human';
                          const toneBox = isAi
                            ? 'bg-rose-500/[0.07] border-rose-500/25'
                            : isMixed
                            ? 'bg-amber-500/[0.07] border-amber-500/25'
                            : isHuman
                            ? 'bg-emerald-500/[0.07] border-emerald-500/25'
                            : 'bg-slate-500/[0.06] border-slate-300/60 dark:border-slate-700/70';
                          const toneText = isAi
                            ? 'text-rose-700 dark:text-rose-300'
                            : isMixed
                            ? 'text-amber-700 dark:text-amber-300'
                            : isHuman
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-600 dark:text-slate-300';
                          const toneBar = isAi
                            ? 'bg-rose-500'
                            : isMixed
                            ? 'bg-amber-500'
                            : isHuman
                            ? 'bg-emerald-500'
                            : 'bg-slate-400';
                          const Icon = isAi ? ShieldAlert : isHuman ? ShieldCheck : ShieldQuestion;

                          return (
                            <div className={`p-3 rounded-xl border text-xs space-y-2 ${toneBox}`}>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <Icon className={`w-4 h-4 shrink-0 ${toneText}`} />
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {ANTI_GLACE_MODEL.name}
                                  </span>
                                  <span className="text-slate-400" aria-hidden="true">&middot;</span>
                                  <span className={`font-semibold ${toneText}`}>
                                    {getAntiGlaceVerdictLabel(detection.verdict)}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    (Grading only)
                                  </span>
                                </div>
                                {detection.verdict !== 'too_short' && (
                                  <div className="flex items-center gap-2 font-mono tabular-nums">
                                    <span className={`font-semibold ${toneText}`}>
                                      {detection.aiLikelihood}% AI likelihood
                                    </span>
                                    <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 capitalize">
                                      {detection.confidence} confidence
                                    </span>
                                  </div>
                                )}
                              </div>

                              {detection.verdict !== 'too_short' && (
                                <div
                                  role="progressbar"
                                  aria-label="Estimated AI writing likelihood"
                                  aria-valuenow={detection.aiLikelihood}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800/90 overflow-hidden"
                                >
                                  <div
                                    className={`h-full rounded-full transition-all ${toneBar} ${getMeterWidthClass(detection.aiLikelihood)}`}
                                  />
                                </div>
                              )}

                              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                                {detection.summary}
                              </p>

                              {detection.signals.length > 0 && (
                                <ul className="space-y-1 pl-4 list-disc text-[11px] text-slate-600 dark:text-slate-300">
                                  {detection.signals.map((signal, sIdx) => (
                                    <li key={sIdx}>{signal}</li>
                                  ))}
                                </ul>
                              )}

                              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                Estimate for grader review only — not definitive proof.
                              </div>
                            </div>
                          );
                        })()}

                        <input
                          type="text"
                          value={g.feedback || ''}
                          onChange={(e) =>
                            setDraftGrades((prev) => ({
                              ...prev,
                              [q.id]: { ...g, feedback: e.target.value },
                            }))
                          }
                          placeholder="Add grader feedback or rationale..."
                          className="w-full px-3 py-1.5 text-xs bg-white/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 rounded-xl"
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* PROCTORING EVIDENCE PANEL: SCREEN DISPLAY, FACE, VISITED SITES, AUDIO TRANSCRIPTS */
                <div className="space-y-6">
                  {/* Face & Screen Captures */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                        <Camera className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        Face Camera Captures
                      </div>
                      {(inspectingSub.evidenceUrls || []).filter((e) => e.kind === 'face').length === 0 ? (
                        <div className="fq-frost-soft p-6 text-center text-xs text-slate-400 rounded-xl">
                          No face camera snapshots recorded for this attempt.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {(inspectingSub.evidenceUrls || [])
                            .filter((e) => e.kind === 'face')
                            .map((ev) => (
                              <div
                                key={ev.id}
                                className="fq-frost-soft rounded-xl overflow-hidden"
                              >
                                <img
                                  src={ev.url}
                                  alt={ev.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-32 object-cover bg-slate-950"
                                />
                                <div className="p-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  <div className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                    {ev.label}
                                  </div>
                                  <div className="font-mono">
                                    {new Date(ev.timestamp).toLocaleTimeString()}
                                  </div>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                        <Monitor className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        Screen Display Captures
                      </div>
                      {(inspectingSub.evidenceUrls || []).filter((e) => e.kind === 'screen').length === 0 ? (
                        <div className="fq-frost-soft p-6 text-center text-xs text-slate-400 rounded-xl">
                          No screen display captures recorded for this attempt.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {(inspectingSub.evidenceUrls || [])
                            .filter((e) => e.kind === 'screen')
                            .map((ev) => (
                              <div
                                key={ev.id}
                                className="fq-frost-soft rounded-xl overflow-hidden"
                              >
                                <img
                                  src={ev.url}
                                  alt={ev.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-32 object-cover bg-slate-950"
                                />
                                <div className="p-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  <div className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                    {ev.label}
                                  </div>
                                  <div className="font-mono">
                                    {new Date(ev.timestamp).toLocaleTimeString()}
                                  </div>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sites Visited, Audio Spoken, & Proctor Warning Log */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="fq-frost-soft p-4 rounded-xl space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <Globe className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        Sites / External Tabs Visited ({(inspectingSub.visitedSites || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.visitedSites || []).length === 0 ? (
                          <p className="text-slate-400">No external site or window switches detected.</p>
                        ) : (
                          inspectingSub.visitedSites.map((st) => (
                            <div key={st.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                              <div className="font-medium text-slate-800 dark:text-slate-200">{st.site}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {st.reason} &middot; Away {st.awaySeconds}s
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {new Date(st.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="fq-frost-soft p-4 rounded-xl space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <Mic className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        Audio Spoken During Exam ({(inspectingSub.audioTranscripts || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.audioTranscripts || []).length === 0 ? (
                          <p className="text-slate-400">No spoken audio recorded during this exam.</p>
                        ) : (
                          inspectingSub.audioTranscripts.map((a) => (
                            <div key={a.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                              <div className="text-slate-800 dark:text-slate-200">
                                &ldquo;{a.text}&rdquo;
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {new Date(a.timestamp).toLocaleTimeString()}
                                {a.flagged ? ' · Flagged speech' : ''}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="fq-frost-soft p-4 rounded-xl space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                        Proctor Warnings ({(inspectingSub.proctorWarnings || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.proctorWarnings || []).length === 0 ? (
                          <p className="text-slate-400">Clean session — 0 proctor warnings.</p>
                        ) : (
                          inspectingSub.proctorWarnings.map((w) => (
                            <div key={w.id} className="pb-2 border-b border-slate-200/50 dark:border-slate-800/60">
                              <div className="font-medium text-red-700 dark:text-red-400">{w.message}</div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {w.type} &middot; {w.severity} &middot; {new Date(w.timestamp).toLocaleTimeString()}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
