import React, { useMemo, useState } from 'react';
import {
  QuestionGrade,
  QuizDocument,
  SubmissionDocument,
} from '../types';
import { roundScoreValue } from '../data/questionTypes';
import { stripHtmlToText } from '../utils/sanitize';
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
    setInspectTab('grading');
  };

  const handleAiGradeQuestion = async (sub: SubmissionDocument, questionId: string) => {
    const parentQuiz = quizMap.get(sub.quizId);
    const q = parentQuiz?.questions.find((item) => item.id === questionId);
    if (!parentQuiz || !q) return;

    setAiGradingId(questionId);
    try {
      const res = await fetch('/api/frost/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const data = await res.json();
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
          },
        }));
      }
    } finally {
      setAiGradingId(null);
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
        finalMax > 0 ? Math.min(100, Math.round((finalScore / finalMax) * 10000) / 100) : 0;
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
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
            className="px-3.5 py-2 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg min-w-[220px]"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                Configure Quiz
              </button>
              <button
                type="button"
                onClick={() => onDeleteQuiz(selectedQuiz.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Quiz
              </button>
            </>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* 5-Column Clean KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <div className="text-xs text-slate-500">Total Submissions</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.total}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Average Score</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.avgPct}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Pass Rate</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-emerald-600 mt-1">
            {kpis.passRate}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Pending Manual Marks</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-amber-600 mt-1">
            {kpis.pendingManual}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500">Proctor Warnings</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-red-600 mt-1">
            {kpis.totalWarnings}
          </div>
        </div>
      </div>

      {/* Graphical Representations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Score Distribution
            </h3>
            <p className="text-xs text-slate-500">Candidate counts grouped by percentage band</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distributionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Score Trend Over Submissions
            </h3>
            <p className="text-xs text-slate-500">Chronological percentage progression across recent attempts</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="attempt" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="#0284c7"
                  fill="#0284c7"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {selectedQuiz && questionAccuracyData.length > 0 && (
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Per-Question Accuracy (%) — {selectedQuiz.title}
              </h3>
              <p className="text-xs text-slate-500">Identify high-difficulty questions where candidates struggle</p>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={questionAccuracyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="accuracy" fill="#16a34a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div
          className={
            selectedQuiz && questionAccuracyData.length > 0
              ? 'lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4'
              : 'lg:col-span-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4'
          }
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Proctor Warnings Breakdown
            </h3>
            <p className="text-xs text-slate-500">Violation categories logged across monitored sessions</p>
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
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Submissions Table with Search & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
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
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate name or email..."
              className="pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4 font-medium">Candidate</th>
                <th className="py-3 px-4 font-medium">Quiz</th>
                <th className="py-3 px-4 font-medium text-right">Score</th>
                <th className="py-3 px-4 font-medium">Grading Status</th>
                <th className="py-3 px-4 font-medium text-right">Proctor Warnings</th>
                <th className="py-3 px-4 font-medium text-right">Time</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {scopedSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-500">
                    No submissions yet. Share a published quiz link and results will appear here immediately upon submission.
                  </td>
                </tr>
              ) : (
                scopedSubmissions.map((sub) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {sub.candidateName}
                      </div>
                      <div className="text-xs text-slate-500">{sub.candidateEmail}</div>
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
                          sub.passed ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {sub.percentage}% · {sub.passed ? 'Pass' : 'Fail'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          sub.gradingStatus === 'pending_manual'
                            ? 'text-amber-600 font-medium'
                            : 'text-emerald-600 font-medium'
                        }
                      >
                        {sub.gradingStatus === 'pending_manual'
                          ? 'Needs Manual Mark'
                          : sub.gradingStatus === 'graded'
                          ? 'Graded'
                          : 'Auto-Graded'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      <span
                        className={
                          sub.proctorWarningsCount > 0
                            ? 'text-red-600 font-semibold'
                            : 'text-slate-500'
                        }
                      >
                        {sub.proctorWarningsCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                      {Math.floor(sub.timeSpentSeconds / 60)}m {sub.timeSpentSeconds % 60}s
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openInspector(sub)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 rounded-md whitespace-nowrap"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          Mark &amp; Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSubmission(sub.quizId, sub.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          title="Delete submission"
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
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {inspectingSub.candidateName} &middot; {inspectedQuiz?.title || 'Submission'}
                </h3>
                <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                  <span>{inspectingSub.candidateEmail}</span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums">
                    Score: {inspectingSub.score}/{inspectingSub.maxScore} ({inspectingSub.percentage}%)
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span className="font-mono tabular-nums text-red-600">
                    {inspectingSub.proctorWarningsCount} proctor warnings
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSub(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Inspector Tabs */}
            <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setInspectTab('grading')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
                    inspectTab === 'grading'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Manual &amp; Frost AI Grading
                </button>
                <button
                  type="button"
                  onClick={() => setInspectTab('proctoring')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${
                    inspectTab === 'proctoring'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Proctor Evidence: Screen, Face, Sites &amp; Audio
                </button>
              </div>

              {inspectTab === 'grading' && (
                <button
                  type="button"
                  disabled={savingGrades}
                  onClick={handleSaveManualGrades}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingGrades ? 'Saving Marks...' : 'Save Final Marks'}
                </button>
              )}
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5">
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
                    const formattedAns =
                      rawAns === undefined || rawAns === null || rawAns === ''
                        ? '(No response)'
                        : typeof rawAns === 'string'
                        ? rawAns.startsWith('data:image')
                          ? '[Canvas Drawing Image]'
                          : rawAns
                        : JSON.stringify(rawAns);

                    return (
                      <div
                        key={q.id}
                        className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 flex-1 min-w-0">
                            <div className="text-xs font-mono text-slate-500">
                              Q{idx + 1} &middot; {q.type.replace(/_/g, ' ')} &middot; Max {q.points} pts
                            </div>
                            <div className="text-sm font-medium text-slate-900 dark:text-white">
                              {stripHtmlToText(q.promptHtml)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={aiGradingId === q.id}
                              onClick={() => handleAiGradeQuestion(inspectingSub, q.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-md hover:bg-sky-100 disabled:opacity-50"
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
                                className="w-20 px-2 py-1 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-right"
                              />
                              <span className="text-xs font-mono text-slate-500">/ {q.points}</span>
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded bg-slate-50 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                          <div>
                            <strong>Candidate Response:</strong> {formattedAns}
                          </div>
                          {typeof rawAns === 'string' && rawAns.startsWith('data:image') && (
                            <img
                              src={rawAns}
                              alt="Candidate sketch"
                              referrerPolicy="no-referrer"
                              className="max-h-40 rounded border border-slate-200 bg-white"
                            />
                          )}
                          {rawAns?.dataUrl && (
                            <img
                              src={rawAns.dataUrl}
                              alt="Candidate upload"
                              referrerPolicy="no-referrer"
                              className="max-h-40 rounded border border-slate-200"
                            />
                          )}
                        </div>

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
                          className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                        <Camera className="w-4 h-4 text-sky-600" />
                        Face Camera Captures
                      </div>
                      {(inspectingSub.evidenceUrls || []).filter((e) => e.kind === 'face').length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                          No face camera snapshots recorded for this attempt.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {(inspectingSub.evidenceUrls || [])
                            .filter((e) => e.kind === 'face')
                            .map((ev) => (
                              <div
                                key={ev.id}
                                className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800"
                              >
                                <img
                                  src={ev.url}
                                  alt={ev.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-32 object-cover bg-slate-950"
                                />
                                <div className="p-2 text-[11px] text-slate-500">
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
                        <Monitor className="w-4 h-4 text-sky-600" />
                        Screen Display Captures
                      </div>
                      {(inspectingSub.evidenceUrls || []).filter((e) => e.kind === 'screen').length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg">
                          No screen display captures recorded for this attempt.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {(inspectingSub.evidenceUrls || [])
                            .filter((e) => e.kind === 'screen')
                            .map((ev) => (
                              <div
                                key={ev.id}
                                className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800"
                              >
                                <img
                                  src={ev.url}
                                  alt={ev.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-32 object-cover bg-slate-950"
                                />
                                <div className="p-2 text-[11px] text-slate-500">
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
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <Globe className="w-4 h-4 text-amber-600" />
                        Sites / External Tabs Visited ({(inspectingSub.visitedSites || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.visitedSites || []).length === 0 ? (
                          <p className="text-slate-400">No external site or window switches detected.</p>
                        ) : (
                          inspectingSub.visitedSites.map((st) => (
                            <div key={st.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
                              <div className="font-medium text-slate-800 dark:text-slate-200">{st.site}</div>
                              <div className="text-[11px] text-slate-500">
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

                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <Mic className="w-4 h-4 text-sky-600" />
                        Audio Spoken During Exam ({(inspectingSub.audioTranscripts || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.audioTranscripts || []).length === 0 ? (
                          <p className="text-slate-400">No spoken audio recorded during this exam.</p>
                        ) : (
                          inspectingSub.audioTranscripts.map((a) => (
                            <div key={a.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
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

                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <AlertTriangle className="w-4 h-4 text-red-600" />
                        Proctor Warnings ({(inspectingSub.proctorWarnings || []).length})
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                        {(inspectingSub.proctorWarnings || []).length === 0 ? (
                          <p className="text-slate-400">Clean session — 0 proctor warnings.</p>
                        ) : (
                          inspectingSub.proctorWarnings.map((w) => (
                            <div key={w.id} className="pb-2 border-b border-slate-100 dark:border-slate-800">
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
