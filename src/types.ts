export type FrostModelId = 'glace-1.0' | 'sub-zero-0.5' | 'frost-1.5' | 'cool-2.0';
export type UserPlan = 'free' | 'plus' | 'pro';

export type QuestionCategory =
  | 'choice'
  | 'text'
  | 'matching'
  | 'math_science'
  | 'visual'
  | 'technical';

export type QuestionTypeId =
  // Choice & Selection (8)
  | 'multiple_choice'
  | 'multiple_select'
  | 'true_false'
  | 'yes_no'
  | 'dropdown'
  | 'image_choice'
  | 'likert_scale'
  | 'nps_scale'
  // Text & Language (8)
  | 'short_answer'
  | 'long_essay'
  | 'fill_blank'
  | 'cloze_dropdown'
  | 'sentence_correction'
  | 'word_bank'
  | 'acronym_expansion'
  | 'translation'
  // Matching, Ordering & Categorization (6)
  | 'matching'
  | 'ordering'
  | 'categorization'
  | 'matrix_single'
  | 'matrix_multi'
  | 'ranking_priority'
  // Math, Science & Quantitative (7)
  | 'numeric_input'
  | 'slider_value'
  | 'math_equation'
  | 'unit_conversion'
  | 'chemical_formula'
  | 'fraction_ratio'
  | 'date_time'
  // Visual, Spatial & Interactive (6)
  | 'hotspot_image'
  | 'image_labeling'
  | 'drawing_canvas'
  | 'color_picker'
  | 'star_rating'
  | 'timeline_placement'
  // Technical, Media & Applied (5)
  | 'code_editor'
  | 'sql_query'
  | 'file_upload'
  | 'audio_response'
  | 'case_study_multi';

export interface QuestionOption {
  id: string;
  html: string;
  isCorrect: boolean;
  points?: number;
  imageUrl?: string;
  matchTarget?: string;
  categoryBucket?: string;
  orderIndex?: number;
}

export interface HotspotRegion {
  id: string;
  label: string;
  x: number; // 0-100%
  y: number; // 0-100%
  radius: number; // 0-30%
}

export interface SubQuestionItem {
  id: string;
  prompt: string;
  expectedAnswer: string;
  points: number;
}

export interface QuizQuestion {
  id: string;
  type: QuestionTypeId;
  promptHtml: string;
  correctionHtml: string;
  points: number;
  required: boolean;
  section?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  perQuestionSeconds?: number;
  options: QuestionOption[];
  // Type-specific fields
  acceptedAnswers?: string[]; // short_answer, fill_blank, sentence_correction, acronym, translation, math_equation, chemical_formula
  caseSensitive?: boolean;
  numericAnswer?: number;
  numericTolerance?: number;
  sliderMin?: number;
  sliderMax?: number;
  sliderStep?: number;
  unitExpected?: string;
  unitOptions?: string[];
  fractionNumerator?: number;
  fractionDenominator?: number;
  expectedDate?: string;
  matrixRows?: string[];
  matrixCols?: string[];
  matrixCorrect?: Record<string, string[]>;
  buckets?: string[];
  mediaImageUrl?: string;
  hotspots?: HotspotRegion[];
  targetColorHex?: string;
  maxStars?: number;
  expectedStars?: number;
  codeLanguage?: string;
  starterCode?: string;
  expectedCodeKeywords?: string[];
  subQuestions?: SubQuestionItem[];
  wordBank?: string[];
  clozeOptions?: string[][];
  manualGradingRequired?: boolean;
}

export type AppStyle = 'frost' | 'flames' | 'christmas';

export type ThemePreset =
  | 'arctic_slate'
  | 'editorial_paper'
  | 'midnight_studio'
  | 'emerald_academy'
  | 'cobalt_exam'
  | 'warm_ivory'
  | 'ember_flames'
  | 'solar_flame'
  | 'christmas_classic'
  | 'christmas_night';

export type StartTemplateId =
  | 'minimal_gate'
  | 'academic_briefing'
  | 'split_editorial'
  | 'proctored_vault'
  | 'executive_card';

export type ScoreTemplateId =
  | 'precision_ledger'
  | 'radial_mastery'
  | 'certificate_award'
  | 'section_breakdown'
  | 'compact_transcript';

export interface QuizConfig {
  // 1. Timing & Expiry (13)
  enableTimer: boolean;
  totalTimeMinutes: number;
  perQuestionTimerEnabled: boolean;
  perQuestionSeconds: number;
  autoAdvanceOnQuestionTimeout: boolean;
  autoSubmitOnExpiry: boolean;
  scheduledStartAt: string;
  expiryDateAt: string;
  lateSubmissionGraceMinutes: number;
  showCountdownWarningAtSec: number;
  allowPauseTimer: boolean;
  trackTimePerQuestion: boolean;
  showElapsedTimeToCandidate: boolean;

  // 2. Proctoring & Surveillance (13)
  proctoringEnabled: boolean;
  requireWebcam: boolean;
  requireScreenShare: boolean;
  requireMicrophone: boolean;
  detectTabSwitch: boolean;
  detectFullscreenExit: boolean;
  detectCopyPaste: boolean;
  detectRightClick: boolean;
  detectDevTools: boolean;
  detectMultipleMonitors: boolean;
  logVisitedSitesAndUrls: boolean;
  liveStreamIntervalSec: number;
  detectIdleInactivitySec: number;

  // 3. Proctor Limits & Enforcement (13)
  maxProctorWarnings: number;
  maxTabSwitches: number;
  maxFullscreenExits: number;
  maxFaceMissingSeconds: number;
  maxAudioNoiseEvents: number;
  actionOnProctorLimit: 'warn' | 'lock' | 'auto_submit' | 'disqualify';
  showWarningBannerToCandidate: boolean;
  requireIdVerificationCheck: boolean;
  captureEvidenceOnWarning: boolean;
  deductPointsPerWarning: number;
  lockBrowserKeyboardShortcuts: boolean;
  allowCreatorLiveTerminate: boolean;
  playChimeOnProctorWarning: boolean;

  // 4. Theming & Visual Identity (13)
  themePreset: ThemePreset;
  primaryAccentColor: string;
  canvasBackgroundColor: string;
  cardSurfaceColor: string;
  textColor: string;
  fontFamily: string;
  fontSizeScale: 'compact' | 'standard' | 'large' | 'accessible_xl';
  borderRadiusStyle: 'sharp' | 'subtle' | 'rounded' | 'soft';
  radioCheckboxColor: string;
  radioCheckboxHoverTint: string;
  headerBannerImage: string;
  showQuizProgressBar: boolean;
  enableHighContrastMode: boolean;

  // 5. Layout, Pagination & Input Styles (13)
  paginationMode: 'all_in_one' | 'one_per_page' | 'custom_per_page' | 'by_section';
  questionsPerPage: number;
  radioButtonLayout: 'vertical' | 'horizontal' | 'aligned' | 'grid_2' | 'grid_3' | 'grid_4';
  checkboxLayout: 'vertical' | 'horizontal' | 'aligned' | 'grid_2' | 'grid_3';
  allowBackNavigation: boolean;
  showQuestionNavigator: boolean;
  allowFlagForReview: boolean;
  askCrosscheckBeforeSubmit: boolean;
  requireAllAnsweredBeforeSubmit: boolean;
  showQuestionNumbers: boolean;
  showPointsPerQuestionBadge: boolean;
  compactOptionSpacing: boolean;
  requirePageAnsweredBeforeNext: boolean;
  showQuestionCardBox: boolean;
  questionAlignment: 'left' | 'center';

  // 6. Question Pool & Randomization (13)
  useQuestionPool: boolean;
  questionPoolCount: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  keepLastOptionFixed: boolean;
  seedRandomByEmail: boolean;
  balanceDifficultyInPool: boolean;
  excludePreviouslySeen: boolean;
  shuffleSections: boolean;
  adaptiveDifficultyHint: boolean;
  minQuestionsRequired: number;
  showPoolCountOnStart: boolean;
  showDifficultyBadgeToCandidate: boolean;

  // 7. Grading, Points & Decimals (13)
  gradingMode: 'auto' | 'manual' | 'ai_assisted' | 'hybrid';
  defaultPointsPerQuestion: number;
  allowDecimalPoints: boolean;
  decimalPrecision: 0 | 1 | 2;
  partialGradingMode: 'none' | 'by_question' | 'per_option';
  negativeMarkingEnabled: boolean;
  negativeMarkingValue: number;
  passingScorePercent: number;
  roundFinalScore: 'none' | 'nearest_half' | 'nearest_whole' | 'ceil';
  aiGradingStrictness: 'lenient' | 'balanced' | 'strict';
  aiGradingModel: FrostModelId;
  requireCreatorApprovalToRelease: boolean;
  clampMinimumScoreZero: boolean;

  // 8. Corrections & Feedback Timing (13)
  correctionTiming: 'never' | 'during_exam' | 'at_end' | 'after_manual_grade';
  showCorrectAnswerKey: boolean;
  showDetailedExplanation: boolean;
  showPerQuestionScoreInReview: boolean;
  lockAnswerAfterInlineCheck: boolean;
  showWrongAnswersOnly: boolean;
  allowAnswerChallengeNote: boolean;
  showAiFeedbackSummary: boolean;
  showPassFailVerdict: boolean;
  showTimeSpentBreakdown: boolean;
  allowCandidateDownloadSummary: boolean;
  customCompletionMessage: string;
  showPointTotalOnScore: boolean;

  // 9. Templates: Start Screen & Score Display (13)
  startTemplate: StartTemplateId;
  scoreTemplate: ScoreTemplateId;
  startHeroTitle: string;
  startInstructions: string;
  requireNameField: boolean;
  requireEmailField: boolean;
  customStartButtonLabel: string;
  showEstimatedTimeOnStart: boolean;
  showProctorNoticeOnStart: boolean;
  showGradeLetterOnScore: boolean;
  showPercentileRankOnScore: boolean;
  showCertificateSerial: boolean;
  requireHonorCodePledge: boolean;

  // 10. Access, Attempts & Link Sharing (13)
  maxResponsesPerUser: number;
  maxTotalResponses: number;
  linkFormatMode: 'short' | 'standard' | 'long_descriptive';
  customLinkSlug: string;
  requireAccessPasscode: boolean;
  accessPasscode: string;
  allowedEmailDomains: string;
  isPublished: boolean;
  instantSendToCreator: boolean;
  allowResumeOnRefresh: boolean;
  anonymizeCandidateInExport: boolean;
  collectBrowserEnvironmentMeta: boolean;
  warnOnPageUnloadDuringExam: boolean;
  allowOfflineAccess: boolean;
}

export interface QuizDocument {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  shortCode: string;
  longSlug: string;
  status: 'draft' | 'published' | 'archived';
  questions: QuizQuestion[];
  config: QuizConfig;
  totalPoints: number;
  submissionCount: number;
  createdAt: any;
  updatedAt: any;
}

export interface ProctorWarningEvent {
  id: string;
  type:
    | 'tab_switch'
    | 'window_blur'
    | 'fullscreen_exit'
    | 'copy_paste'
    | 'right_click'
    | 'devtools'
    | 'audio_speech'
    | 'face_missing'
    | 'screen_share_stopped'
    | 'site_visit'
    | 'creator_warning'
    | 'inactivity';
  message: string;
  timestamp: string;
  severity: 'low' | 'medium' | 'high';
  evidenceId?: string;
}

export interface VisitedSiteLog {
  id: string;
  site: string;
  reason: string;
  awaySeconds: number;
  timestamp: string;
}

export interface AudioTranscriptEntry {
  id: string;
  text: string;
  timestamp: string;
  flagged?: boolean;
}

export interface EvidenceSnapshotRef {
  id: string;
  kind: 'face' | 'screen';
  url: string;
  label: string;
  timestamp: string;
}

export type AiDetectionVerdict = 'likely_human' | 'mixed_uncertain' | 'likely_ai' | 'too_short';

export interface AiDetectionResult {
  model: 'anti-glace';
  aiLikelihood: number; // 0-100
  verdict: AiDetectionVerdict;
  confidence: 'low' | 'medium' | 'high';
  summary: string;
  signals: string[];
  wordCount: number;
  checkedAt: string;
}

export interface QuestionGrade {
  earnedPoints: number;
  maxPoints: number;
  isCorrect: boolean;
  isPartial: boolean;
  gradedBy: 'auto' | 'manual' | 'ai';
  feedback?: string;
  needsManualReview?: boolean;
  aiDetection?: AiDetectionResult;
}

export interface SubmissionDocument {
  id: string;
  quizId: string;
  quizOwnerId: string;
  candidateName: string;
  candidateEmail: string;
  submittedByUid?: string;
  answers: Record<string, any>;
  grades: Record<string, QuestionGrade>;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  gradingStatus: 'auto_graded' | 'pending_manual' | 'graded';
  proctorWarningsCount: number;
  proctorWarnings: ProctorWarningEvent[];
  visitedSites: VisitedSiteLog[];
  audioTranscripts: AudioTranscriptEntry[];
  evidenceUrls: EvidenceSnapshotRef[];
  timeSpentSeconds: number;
  createdAt: any;
  updatedAt: any;
}

export interface LiveProctorSession {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  ownerId: string;
  candidateName: string;
  candidateEmail: string;
  startedAt: string;
  lastHeartbeatAt: string;
  currentQuestionIndex: number;
  totalQuestions: number;
  elapsedSeconds: number;
  warningsCount: number;
  warnings: ProctorWarningEvent[];
  visitedSites: VisitedSiteLog[];
  audioTranscripts: AudioTranscriptEntry[];
  latestFaceFrame?: string;
  latestScreenFrame?: string;
  status: 'active' | 'warning' | 'terminated' | 'submitted';
}

export interface FrostMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  modelId: FrostModelId;
  timestamp: string;
  attachedImages?: string[];
  generatedImage?: string;
  generatedQuestions?: QuizQuestion[];
}

export interface FrostChatThread {
  id: string;
  userId: string;
  userEmail?: string;
  userDisplayName?: string;
  title: string;
  modelId: FrostModelId;
  messages: FrostMessage[];
  createdAt: any;
  updatedAt: any;
}

export type FrostMemoryKind = 'fact' | 'message';

export interface FrostMemoryEntry {
  id: string;
  kind: FrostMemoryKind;
  text: string;
  messageId?: string;
  chatId?: string;
  chatTitle?: string;
  sourceDeleted?: boolean;
  createdAt: string;
}

export interface FrostMemoryPromptItem {
  kind: FrostMemoryKind;
  text: string;
  sourceDeleted?: boolean;
  createdAt?: string;
}

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  preferredModel?: FrostModelId;
  role?: 'user' | 'admin';
  plan?: UserPlan;
  unlimitedAi?: boolean;
  createdAt: any;
  updatedAt: any;
}
