import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { QuizDocument, SubmissionDocument } from '../types';
import { DEFAULT_QUIZ_CONFIG } from '../data/quizConfigs';
import { estimateJsonByteSize, restoreFromFirestore, sanitizeForFirestore } from './sanitize';

const PUBLIC_QUIZ_CACHE_KEY = 'fq_public_quiz_cache_v1';
const PENDING_SUBMISSIONS_KEY = 'fq_pending_submissions_v1';
export const PENDING_SUBMISSIONS_EVENT = 'fq-pending-submissions-updated';
const MAX_CACHED_QUIZZES = 25;

interface CachedQuizEntry {
  quiz: QuizDocument;
  cachedAt: number;
}

export interface PendingSubmissionRecord {
  submission: SubmissionDocument;
  queuedAt: number;
  attempts: number;
  lastError?: string;
}

export function isOfflineSyncError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg =
    err instanceof Error
      ? `${err.message} ${(err as { code?: string }).code || ''}`
      : String(err || '');
  return /offline|unavailable|network|failed to get|client is offline|err_internet|fetch|deadline-exceeded|aborted|cancelled|timed out|load failed|could not reach|transport/i.test(
    msg
  );
}

function normalizeCachedQuiz(raw: QuizDocument): QuizDocument {
  const restored = restoreFromFirestore(raw);
  return {
    ...restored,
    questions: Array.isArray(restored.questions) ? restored.questions : [],
    config: {
      ...DEFAULT_QUIZ_CONFIG,
      ...(restored.config || {}),
    },
  };
}

function readPublicQuizCacheEntries(): CachedQuizEntry[] {
  try {
    const raw = localStorage.getItem(PUBLIC_QUIZ_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is CachedQuizEntry =>
        Boolean(entry && entry.quiz && typeof entry.quiz.id === 'string')
    );
  } catch {
    return [];
  }
}

function writePublicQuizCacheEntries(entries: CachedQuizEntry[]): void {
  let slice = entries.slice(0, MAX_CACHED_QUIZZES);
  while (slice.length > 0) {
    try {
      localStorage.setItem(PUBLIC_QUIZ_CACHE_KEY, JSON.stringify(slice));
      return;
    } catch {
      slice = slice.slice(0, Math.max(0, slice.length - 3));
    }
  }
}

export function saveCachedPublicQuiz(quiz: QuizDocument): void {
  if (!quiz || !quiz.id) return;
  const normalized = normalizeCachedQuiz(sanitizeForFirestore(quiz));
  const existing = readPublicQuizCacheEntries().filter((e) => e.quiz.id !== normalized.id);
  writePublicQuizCacheEntries([{ quiz: normalized, cachedAt: Date.now() }, ...existing]);
}

export function saveCachedQuizzesBulk(quizzes: QuizDocument[]): void {
  if (!Array.isArray(quizzes) || quizzes.length === 0) return;
  const incomingIds = new Set(quizzes.map((q) => q.id));
  const existing = readPublicQuizCacheEntries().filter((e) => !incomingIds.has(e.quiz.id));
  const now = Date.now();
  const nextIncoming: CachedQuizEntry[] = quizzes
    .filter((q) => q && typeof q.id === 'string')
    .map((q, idx) => ({
      quiz: normalizeCachedQuiz(sanitizeForFirestore(q)),
      cachedAt: now - idx,
    }));
  writePublicQuizCacheEntries([...nextIncoming, ...existing]);
}

export function removeCachedPublicQuiz(quizId: string): void {
  const existing = readPublicQuizCacheEntries().filter((e) => e.quiz.id !== quizId);
  writePublicQuizCacheEntries(existing);
}

function matchQuizByCodeOrId(q: QuizDocument, targets: string[]): boolean {
  for (const target of targets) {
    if (!target) continue;
    if (q.id === target || q.shortCode === target || q.longSlug === target) {
      return true;
    }
    const lower = target.toLowerCase();
    if (
      q.shortCode?.toLowerCase() === lower ||
      q.longSlug?.toLowerCase() === lower ||
      q.config?.customLinkSlug?.toLowerCase() === lower
    ) {
      return true;
    }
  }
  return false;
}

export function getCachedPublicQuiz(
  codeOrId: string,
  assessmentHint?: string | null
): QuizDocument | null {
  const targets = [assessmentHint || '', codeOrId].filter(Boolean);
  if (targets.length === 0) return null;

  const publicEntries = readPublicQuizCacheEntries();
  const exact = publicEntries.find((e) => matchQuizByCodeOrId(e.quiz, targets));
  if (exact) {
    return normalizeCachedQuiz(exact.quiz);
  }

  // Fallback: check any creator workspace quiz caches on this device
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('fq_quizzes_cache_')) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) continue;
      const matched = list.find(
        (item: QuizDocument) => item && typeof item.id === 'string' && matchQuizByCodeOrId(item, targets)
      );
      if (matched) {
        return normalizeCachedQuiz(matched);
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

export function getAllCachedOfflineQuizzes(): QuizDocument[] {
  const map = new Map<string, QuizDocument>();
  for (const entry of readPublicQuizCacheEntries()) {
    const q = normalizeCachedQuiz(entry.quiz);
    if (
      q.status === 'published' &&
      q.config.isPublished !== false &&
      q.config.allowOfflineAccess !== false &&
      q.questions.length > 0
    ) {
      map.set(q.id, q);
    }
  }
  return Array.from(map.values());
}

export function getPendingSubmissions(): PendingSubmissionRecord[] {
  try {
    const raw = localStorage.getItem(PENDING_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSubmissionRecord =>
        Boolean(item && item.submission && typeof item.submission.id === 'string')
    );
  } catch {
    return [];
  }
}

function writePendingSubmissions(records: PendingSubmissionRecord[]): void {
  try {
    localStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PENDING_SUBMISSIONS_EVENT));
  }
}

export function isSubmissionPendingSync(submissionId: string): boolean {
  if (!submissionId) return false;
  return getPendingSubmissions().some((rec) => rec.submission.id === submissionId);
}

export function queuePendingSubmission(submission: SubmissionDocument): void {
  const cleanSub = sanitizeForFirestore(submission);
  const existing = getPendingSubmissions().filter(
    (rec) => rec.submission.id !== cleanSub.id
  );
  existing.push({
    submission: cleanSub,
    queuedAt: Date.now(),
    attempts: 0,
  });
  writePendingSubmissions(existing);
}

export function removePendingSubmission(submissionId: string): void {
  if (!submissionId) return;
  const existing = getPendingSubmissions();
  const filtered = existing.filter((rec) => rec.submission.id !== submissionId);
  if (filtered.length !== existing.length) {
    writePendingSubmissions(filtered);
  }
}

export async function writeSubmissionToFirestore(submission: SubmissionDocument): Promise<void> {
  const batch = writeBatch(db);
  const subRef = doc(db, `quizzes/${submission.quizId}/submissions`, submission.id);
  const receiptRef = doc(db, `quizzes/${submission.quizId}/attemptReceipts`, submission.id);

  // Only include submittedByUid when the active authenticated user matches it;
  // if the user signed out or changed accounts while offline, omit it so public submission rules allow sync.
  const signedInUid = auth.currentUser?.uid || null;
  const includeSubmittedByUid = Boolean(
    submission.submittedByUid && signedInUid && signedInUid === submission.submittedByUid
  );

  const safeGradingStatus = ['auto_graded', 'pending_manual', 'graded'].includes(
    submission.gradingStatus
  )
    ? submission.gradingStatus
    : 'auto_graded';

  const cleanWarnings = sanitizeForFirestore((submission.proctorWarnings || []).slice(0, 150));
  const cleanSites = sanitizeForFirestore((submission.visitedSites || []).slice(0, 100));
  const cleanAudio = sanitizeForFirestore((submission.audioTranscripts || []).slice(0, 150));
  let cleanEvidence = sanitizeForFirestore((submission.evidenceUrls || []).slice(0, 24));

  const buildPayload = () => ({
    id: submission.id,
    quizId: submission.quizId,
    quizOwnerId: submission.quizOwnerId,
    candidateName: String(submission.candidateName || 'Candidate').slice(0, 160) || 'Candidate',
    candidateEmail:
      String(submission.candidateEmail || 'candidate@example.com').slice(0, 200) ||
      'candidate@example.com',
    ...(includeSubmittedByUid ? { submittedByUid: submission.submittedByUid } : {}),
    answers: sanitizeForFirestore(submission.answers || {}),
    grades: sanitizeForFirestore(submission.grades || {}),
    score: Number.isFinite(Number(submission.score)) ? Number(submission.score) : 0,
    maxScore: Number.isFinite(Number(submission.maxScore))
      ? Math.max(0, Number(submission.maxScore))
      : 0,
    percentage: Number.isFinite(Number(submission.percentage))
      ? Math.min(100, Math.max(0, Number(submission.percentage)))
      : 0,
    passed: Boolean(submission.passed),
    gradingStatus: safeGradingStatus,
    proctorWarningsCount: Math.max(
      0,
      Math.floor(Number(submission.proctorWarningsCount) || 0)
    ),
    proctorWarnings: cleanWarnings,
    visitedSites: cleanSites,
    audioTranscripts: cleanAudio,
    evidenceUrls: cleanEvidence,
    timeSpentSeconds: Math.max(0, Math.floor(Number(submission.timeSpentSeconds) || 0)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Ensure document payload stays safely beneath Firestore's 1 MB document limit
  let payload = buildPayload();
  while (cleanEvidence.length > 0 && estimateJsonByteSize(payload) > 900_000) {
    // Drop periodic audit checkpoints first before warning snapshots
    const auditIdx = cleanEvidence.findIndex((e) =>
      String(e?.label || '').startsWith('Offline Audit')
    );
    if (auditIdx >= 0) {
      cleanEvidence = cleanEvidence.filter((_, i) => i !== auditIdx);
    } else {
      cleanEvidence = cleanEvidence.slice(0, cleanEvidence.length - 1);
    }
    payload = buildPayload();
  }

  batch.set(subRef, payload);

  batch.set(receiptRef, {
    id: submission.id,
    quizId: submission.quizId,
    quizOwnerId: submission.quizOwnerId,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

let flushInFlightPromise: Promise<{
  syncedCount: number;
  remainingCount: number;
  firstError?: string;
}> | null = null;

export async function flushPendingSubmissions(
  onSynced?: (submission: SubmissionDocument) => void
): Promise<{ syncedCount: number; remainingCount: number; firstError?: string }> {
  if (flushInFlightPromise) {
    return flushInFlightPromise;
  }

  flushInFlightPromise = (async () => {
    const queue = getPendingSubmissions();
    if (queue.length === 0) {
      return { syncedCount: 0, remainingCount: 0 };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { syncedCount: 0, remainingCount: queue.length };
    }

    // Ensure Auth ID token is fresh before syncing after an offline interval
    if (auth.currentUser) {
      try {
        await auth.currentUser.getIdToken();
      } catch {
        // Non-blocking
      }
    }

    const remaining: PendingSubmissionRecord[] = [];
    let syncedCount = 0;
    let firstError: string | undefined;

    for (let i = 0; i < queue.length; i++) {
      const record = queue[i];
      try {
        await writeSubmissionToFirestore(record.submission);
        syncedCount++;
        try {
          onSynced?.(restoreFromFirestore(record.submission));
        } catch {
          // Non-blocking callback error
        }
      } catch (err) {
        if (isOfflineSyncError(err)) {
          remaining.push(record, ...queue.slice(i + 1));
          break;
        }

        // Check if this submission was already delivered in an earlier interrupted retry
        try {
          const receiptSnap = await getDoc(
            doc(
              db,
              `quizzes/${record.submission.quizId}/attemptReceipts`,
              record.submission.id
            )
          );
          if (receiptSnap.exists()) {
            syncedCount++;
            try {
              onSynced?.(restoreFromFirestore(record.submission));
            } catch {}
            continue;
          }
        } catch {}

        const errMsg =
          err instanceof Error ? err.message : String(err || 'Unable to sync submission.');
        if (!firstError) {
          firstError = errMsg;
        }
        remaining.push({
          ...record,
          attempts: (record.attempts || 0) + 1,
          lastError: errMsg,
        });
      }
    }

    writePendingSubmissions(remaining);
    return { syncedCount, remainingCount: remaining.length, firstError };
  })().finally(() => {
    flushInFlightPromise = null;
  });

  return flushInFlightPromise;
}
