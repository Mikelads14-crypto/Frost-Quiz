import { QuizConfig, ThemePreset } from '../types';

export const THEME_PRESETS: Record<
  ThemePreset,
  {
    label: string;
    primaryAccentColor: string;
    secondaryAccentColor?: string;
    canvasBackgroundColor: string;
    cardSurfaceColor: string;
    textColor: string;
    radioCheckboxColor: string;
    radioCheckboxHoverTint?: string;
    ambientBackground?: string;
  }
> = {
  arctic_slate: {
    label: 'Arctic Slate',
    primaryAccentColor: '#0284c7',
    canvasBackgroundColor: '#f8fafc',
    cardSurfaceColor: '#ffffff',
    textColor: '#0f172a',
    radioCheckboxColor: '#0284c7',
    radioCheckboxHoverTint: '#e0f2fe',
    ambientBackground:
      'radial-gradient(at 14% 10%, rgba(125, 211, 252, 0.24) 0px, transparent 50%), radial-gradient(at 86% 88%, rgba(56, 189, 248, 0.16) 0px, transparent 50%)',
  },
  editorial_paper: {
    label: 'Editorial Paper',
    primaryAccentColor: '#1e293b',
    canvasBackgroundColor: '#f5f5f4',
    cardSurfaceColor: '#ffffff',
    textColor: '#1c1917',
    radioCheckboxColor: '#0f172a',
    radioCheckboxHoverTint: '#e7e5e4',
  },
  midnight_studio: {
    label: 'Midnight Studio',
    primaryAccentColor: '#0284c7',
    secondaryAccentColor: '#0369a1',
    canvasBackgroundColor: '#0b1120',
    cardSurfaceColor: '#111827',
    textColor: '#f8fafc',
    radioCheckboxColor: '#0284c7',
    radioCheckboxHoverTint: '#172554',
    ambientBackground:
      'radial-gradient(at 14% 10%, rgba(14, 165, 233, 0.2) 0px, transparent 48%), radial-gradient(at 86% 88%, rgba(56, 189, 248, 0.14) 0px, transparent 50%)',
  },
  emerald_academy: {
    label: 'Emerald Academy',
    primaryAccentColor: '#059669',
    canvasBackgroundColor: '#f8fafc',
    cardSurfaceColor: '#ffffff',
    textColor: '#064e3b',
    radioCheckboxColor: '#059669',
    radioCheckboxHoverTint: '#d1fae5',
  },
  cobalt_exam: {
    label: 'Cobalt Exam Hall',
    primaryAccentColor: '#2563eb',
    canvasBackgroundColor: '#f1f5f9',
    cardSurfaceColor: '#ffffff',
    textColor: '#0f172a',
    radioCheckboxColor: '#2563eb',
    radioCheckboxHoverTint: '#dbeafe',
  },
  warm_ivory: {
    label: 'Warm Ivory',
    primaryAccentColor: '#b45309',
    canvasBackgroundColor: '#fafaf9',
    cardSurfaceColor: '#ffffff',
    textColor: '#292524',
    radioCheckboxColor: '#b45309',
    radioCheckboxHoverTint: '#fef3c7',
  },
  ember_flames: {
    label: 'Flames (Ember Dark)',
    primaryAccentColor: '#d4460b',
    secondaryAccentColor: '#b91c1c',
    canvasBackgroundColor: '#120805',
    cardSurfaceColor: '#1e0e09',
    textColor: '#fff7ed',
    radioCheckboxColor: '#ea580c',
    radioCheckboxHoverTint: '#3b1509',
    ambientBackground:
      'radial-gradient(at 12% 10%, rgba(220, 38, 38, 0.24) 0px, transparent 46%), radial-gradient(at 88% 14%, rgba(234, 88, 12, 0.22) 0px, transparent 46%), radial-gradient(at 50% 98%, rgba(245, 158, 11, 0.26) 0px, transparent 52%)',
  },
  solar_flame: {
    label: 'Flames (Warm Light)',
    primaryAccentColor: '#c2410c',
    secondaryAccentColor: '#b91c1c',
    canvasBackgroundColor: '#fdf6f0',
    cardSurfaceColor: '#ffffff',
    textColor: '#231108',
    radioCheckboxColor: '#d4460b',
    radioCheckboxHoverTint: '#ffedd5',
    ambientBackground:
      'radial-gradient(at 10% 8%, rgba(251, 191, 36, 0.28) 0px, transparent 48%), radial-gradient(at 90% 12%, rgba(251, 146, 60, 0.26) 0px, transparent 46%), radial-gradient(at 50% 98%, rgba(239, 68, 68, 0.16) 0px, transparent 52%)',
  },
  christmas_classic: {
    label: 'Christmas (Red & Green)',
    primaryAccentColor: '#dc2626',
    secondaryAccentColor: '#15803d',
    canvasBackgroundColor: '#f3faf5',
    cardSurfaceColor: '#ffffff',
    textColor: '#0e2016',
    radioCheckboxColor: '#15803d',
    radioCheckboxHoverTint: '#dcfce7',
    ambientBackground:
      'radial-gradient(at 10% 8%, rgba(220, 38, 38, 0.2) 0px, transparent 48%), radial-gradient(at 90% 10%, rgba(21, 128, 61, 0.24) 0px, transparent 48%), radial-gradient(at 80% 92%, rgba(22, 163, 74, 0.18) 0px, transparent 50%), radial-gradient(at 16% 90%, rgba(220, 38, 38, 0.14) 0px, transparent 48%)',
  },
  christmas_night: {
    label: 'Christmas (Evergreen Night)',
    primaryAccentColor: '#dc2626',
    secondaryAccentColor: '#15803d',
    canvasBackgroundColor: '#06130c',
    cardSurfaceColor: '#0c2015',
    textColor: '#f0fdf4',
    radioCheckboxColor: '#16a34a',
    radioCheckboxHoverTint: '#143824',
    ambientBackground:
      'radial-gradient(at 10% 8%, rgba(220, 38, 38, 0.26) 0px, transparent 46%), radial-gradient(at 90% 12%, rgba(22, 163, 74, 0.26) 0px, transparent 48%), radial-gradient(at 50% 96%, rgba(21, 128, 61, 0.24) 0px, transparent 52%), radial-gradient(at 84% 88%, rgba(220, 38, 38, 0.16) 0px, transparent 48%)',
  },
};

export const DEFAULT_QUIZ_CONFIG: QuizConfig = {
  // 1. Timing & Expiry (13)
  enableTimer: true,
  totalTimeMinutes: 30,
  perQuestionTimerEnabled: false,
  perQuestionSeconds: 60,
  autoAdvanceOnQuestionTimeout: false,
  autoSubmitOnExpiry: true,
  scheduledStartAt: '',
  expiryDateAt: '',
  lateSubmissionGraceMinutes: 0,
  showCountdownWarningAtSec: 120,
  allowPauseTimer: false,
  trackTimePerQuestion: true,
  showElapsedTimeToCandidate: false,

  // 2. Proctoring & Surveillance (13)
  proctoringEnabled: true,
  requireWebcam: true,
  requireScreenShare: true,
  requireMicrophone: true,
  detectTabSwitch: true,
  detectFullscreenExit: true,
  detectCopyPaste: true,
  detectRightClick: true,
  detectDevTools: true,
  detectMultipleMonitors: false,
  logVisitedSitesAndUrls: true,
  liveStreamIntervalSec: 4,
  detectIdleInactivitySec: 0,

  // 3. Proctor Limits & Enforcement (13)
  maxProctorWarnings: 5,
  maxTabSwitches: 3,
  maxFullscreenExits: 2,
  maxFaceMissingSeconds: 4,
  maxAudioNoiseEvents: 5,
  actionOnProctorLimit: 'auto_submit',
  showWarningBannerToCandidate: true,
  requireIdVerificationCheck: false,
  captureEvidenceOnWarning: true,
  deductPointsPerWarning: 0,
  lockBrowserKeyboardShortcuts: true,
  allowCreatorLiveTerminate: true,
  playChimeOnProctorWarning: true,

  // 4. Theming & Visual Identity (13)
  themePreset: 'arctic_slate',
  primaryAccentColor: '#0284c7',
  canvasBackgroundColor: '#f8fafc',
  cardSurfaceColor: '#ffffff',
  textColor: '#0f172a',
  fontFamily: 'Plus Jakarta Sans',
  fontSizeScale: 'standard',
  borderRadiusStyle: 'rounded',
  radioCheckboxColor: '#0284c7',
  radioCheckboxHoverTint: '#e0f2fe',
  headerBannerImage: '',
  showQuizProgressBar: true,
  enableHighContrastMode: false,

  // 5. Layout, Pagination & Input Styles (13)
  paginationMode: 'one_per_page',
  questionsPerPage: 5,
  radioButtonLayout: 'vertical',
  checkboxLayout: 'vertical',
  allowBackNavigation: true,
  showQuestionNavigator: false,
  allowFlagForReview: true,
  askCrosscheckBeforeSubmit: true,
  requireAllAnsweredBeforeSubmit: false,
  showQuestionNumbers: true,
  showPointsPerQuestionBadge: true,
  compactOptionSpacing: false,
  requirePageAnsweredBeforeNext: false,
  showQuestionCardBox: true,
  questionAlignment: 'left',

  // 6. Question Pool & Randomization (13)
  useQuestionPool: false,
  questionPoolCount: 10,
  randomizeQuestions: false,
  randomizeOptions: false,
  keepLastOptionFixed: false,
  seedRandomByEmail: false,
  balanceDifficultyInPool: false,
  excludePreviouslySeen: false,
  shuffleSections: false,
  adaptiveDifficultyHint: false,
  minQuestionsRequired: 1,
  showPoolCountOnStart: true,
  showDifficultyBadgeToCandidate: false,

  // 7. Grading, Points & Decimals (13)
  gradingMode: 'hybrid',
  defaultPointsPerQuestion: 2,
  allowDecimalPoints: true,
  decimalPrecision: 2,
  partialGradingMode: 'per_option',
  negativeMarkingEnabled: false,
  negativeMarkingValue: 0.25,
  passingScorePercent: 60,
  roundFinalScore: 'none',
  aiGradingStrictness: 'balanced',
  aiGradingModel: 'frost-1.5',
  requireCreatorApprovalToRelease: false,
  clampMinimumScoreZero: true,

  // 8. Corrections & Feedback Timing (13)
  correctionTiming: 'at_end',
  showCorrectAnswerKey: true,
  showDetailedExplanation: true,
  showPerQuestionScoreInReview: true,
  lockAnswerAfterInlineCheck: false,
  showWrongAnswersOnly: false,
  allowAnswerChallengeNote: true,
  showAiFeedbackSummary: false,
  showPassFailVerdict: true,
  showTimeSpentBreakdown: true,
  allowCandidateDownloadSummary: true,
  customCompletionMessage: 'Your submission has been recorded and sent directly to the assessment creator.',
  showPointTotalOnScore: true,

  // 9. Templates: Start Screen & Score Display (13)
  startTemplate: 'minimal_gate',
  scoreTemplate: 'precision_ledger',
  startHeroTitle: '',
  startInstructions: 'Enter your full name and email address to begin. Read each question carefully before submitting.',
  requireNameField: true,
  requireEmailField: true,
  customStartButtonLabel: 'Start',
  showEstimatedTimeOnStart: true,
  showProctorNoticeOnStart: true,
  showGradeLetterOnScore: true,
  showPercentileRankOnScore: false,
  showCertificateSerial: true,
  requireHonorCodePledge: false,

  // 10. Access, Attempts & Link Sharing (13)
  maxResponsesPerUser: 1,
  maxTotalResponses: 0,
  linkFormatMode: 'short',
  customLinkSlug: '',
  requireAccessPasscode: false,
  accessPasscode: '',
  allowedEmailDomains: '',
  isPublished: true,
  instantSendToCreator: true,
  allowResumeOnRefresh: true,
  anonymizeCandidateInExport: false,
  collectBrowserEnvironmentMeta: true,
  warnOnPageUnloadDuringExam: true,
  allowOfflineAccess: true,
};

export type ConfigFieldType =
  | 'toggle'
  | 'number'
  | 'decimal'
  | 'select'
  | 'color'
  | 'text'
  | 'textarea'
  | 'datetime';

export interface ConfigFieldSpec {
  key: keyof QuizConfig;
  label: string;
  description: string;
  type: ConfigFieldType;
  options?: { value: string | number; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

export interface ConfigSectionSpec {
  id: string;
  title: string;
  description: string;
  fields: ConfigFieldSpec[];
}

// 10 Sections of Complete Working Configurations
export const QUIZ_CONFIG_SECTIONS: ConfigSectionSpec[] = [
  {
    id: 'timing',
    title: 'Timing & Expiry',
    description: 'Exam duration, per-question timers, scheduled start times, and automatic expiration.',
    fields: [
      { key: 'enableTimer', label: 'Enable Exam Timer', description: 'Enforce a countdown clock for the overall quiz.', type: 'toggle' },
      { key: 'totalTimeMinutes', label: 'Total Duration (Minutes)', description: 'Total time allotted for the entire exam.', type: 'number', min: 1, max: 600 },
      { key: 'perQuestionTimerEnabled', label: 'Per-Question Timer', description: 'Apply an individual countdown limit to every question.', type: 'toggle' },
      { key: 'perQuestionSeconds', label: 'Due Time Per Question (Seconds)', description: 'Seconds allowed per question before timeout.', type: 'number', min: 5, max: 3600 },
      { key: 'autoAdvanceOnQuestionTimeout', label: 'Auto-Advance on Question Timeout', description: 'Automatically advance to the next question when per-question timer reaches 0.', type: 'toggle' },
      { key: 'autoSubmitOnExpiry', label: 'Auto-Submit on Expiry', description: 'Submit responses immediately when the total timer expires.', type: 'toggle' },
      { key: 'scheduledStartAt', label: 'Scheduled Due Start Time', description: 'Prevent starting before this date and time.', type: 'datetime' },
      { key: 'expiryDateAt', label: 'Quiz Expiry Date & Time', description: 'Close the quiz link automatically after this timestamp.', type: 'datetime' },
      { key: 'lateSubmissionGraceMinutes', label: 'Late Grace Window (Minutes)', description: 'Extra grace minutes allowed after expiry before hard lock.', type: 'number', min: 0, max: 120 },
      { key: 'showCountdownWarningAtSec', label: 'Low-Time Alert Threshold (Sec)', description: 'Highlight the clock when remaining seconds drop below this threshold.', type: 'number', min: 10, max: 1800 },
      { key: 'allowPauseTimer', label: 'Allow Timer Pause', description: 'Let examinees pause and resume the exam timer.', type: 'toggle' },
      { key: 'trackTimePerQuestion', label: 'Track Time Per Question', description: 'Capture exact time spent per item for creator analytics.', type: 'toggle' },
      { key: 'showElapsedTimeToCandidate', label: 'Show Elapsed Time Clock', description: 'Display a live elapsed stopwatch alongside the countdown timer during the exam.', type: 'toggle' },
    ],
  },
  {
    id: 'proctoring',
    title: 'Proctoring & Live Monitoring',
    description: 'Live face camera, screen display stream, microphone speech capture, and browser guards.',
    fields: [
      { key: 'proctoringEnabled', label: 'Enable Live Proctoring', description: 'Stream examinee activity live to the creator monitor and record proctor telemetry.', type: 'toggle' },
      { key: 'requireWebcam', label: 'Require Face Camera', description: 'Capture live face camera feed and warning snapshots.', type: 'toggle' },
      { key: 'requireScreenShare', label: 'Require Screen Display Share', description: 'Stream live screen display to the creator monitor.', type: 'toggle' },
      { key: 'requireMicrophone', label: 'Monitor Spoken Audio', description: 'Capture spoken audio transcripts during the exam.', type: 'toggle' },
      { key: 'detectTabSwitch', label: 'Detect Tab Switching', description: 'Flag whenever the examinee switches tabs or minimizes the window.', type: 'toggle' },
      { key: 'detectFullscreenExit', label: 'Enforce Fullscreen Mode', description: 'Warn whenever the examinee exits fullscreen during a proctored exam.', type: 'toggle' },
      { key: 'detectCopyPaste', label: 'Block Copy / Paste', description: 'Block clipboard copy, cut, and paste actions with a warning.', type: 'toggle' },
      { key: 'detectRightClick', label: 'Disable Right-Click Menu', description: 'Block context menu inspection and log attempts.', type: 'toggle' },
      { key: 'detectDevTools', label: 'Detect DevTools Shortcuts', description: 'Log attempts to open browser developer tools (F12 / Ctrl+Shift+I).', type: 'toggle' },
      { key: 'detectMultipleMonitors', label: 'Detect Extended Displays', description: 'Flag when multi-monitor screen configuration is detected.', type: 'toggle' },
      { key: 'logVisitedSitesAndUrls', label: 'Log External Site / Window Visits', description: 'Record away duration, window focus switches, and visited sites in analytics.', type: 'toggle' },
      { key: 'liveStreamIntervalSec', label: 'Live Stream Cadence (Seconds)', description: 'Frequency of live webcam and screen frame broadcasts to creator.', type: 'number', min: 1, max: 30 },
      { key: 'detectIdleInactivitySec', label: 'Idle Inactivity Alert (Sec)', description: 'Log an inactivity warning if no keyboard, mouse, or touch input occurs for N seconds (0 = Off).', type: 'number', min: 0, max: 600 },
    ],
  },
  {
    id: 'proctor_limits',
    title: 'Proctor Limits & Enforcement',
    description: 'Warning thresholds, automatic penalties, evidence capture, and remote termination.',
    fields: [
      { key: 'maxProctorWarnings', label: 'Max Total Proctor Warnings', description: 'Total violation limit before enforcement action triggers.', type: 'number', min: 1, max: 50 },
      { key: 'maxTabSwitches', label: 'Max Tab Switches Allowed', description: 'Maximum tab switches tolerated before limit enforcement.', type: 'number', min: 1, max: 25 },
      { key: 'maxFullscreenExits', label: 'Max Fullscreen Exits', description: 'Maximum fullscreen exits tolerated before enforcement.', type: 'number', min: 1, max: 25 },
      { key: 'maxFaceMissingSeconds', label: 'Face Absent Tolerance (Sec)', description: 'Seconds face camera can be occluded before warning.', type: 'number', min: 3, max: 120 },
      { key: 'maxAudioNoiseEvents', label: 'Max Spoken Audio Warnings', description: 'Speech events logged before escalating warning severity.', type: 'number', min: 1, max: 30 },
      {
        key: 'actionOnProctorLimit',
        label: 'Action When Limit Reached',
        description: 'Automated response once proctor warnings hit the limit.',
        type: 'select',
        options: [
          { value: 'warn', label: 'Flag & Continue' },
          { value: 'lock', label: 'Lock Exam & Notify Creator' },
          { value: 'auto_submit', label: 'Auto-Submit Immediately' },
          { value: 'disqualify', label: 'Disqualify Attempt (Score 0)' },
        ],
      },
      { key: 'showWarningBannerToCandidate', label: 'Show Warning Alert to Candidate', description: 'Display immediate violation banner on examinee screen.', type: 'toggle' },
      { key: 'requireIdVerificationCheck', label: 'Pre-Exam Face Snapshot', description: 'Capture initial face verification frame at exam start.', type: 'toggle' },
      { key: 'captureEvidenceOnWarning', label: 'Capture Evidence on Warning', description: 'Save face and screen snapshots automatically on every violation.', type: 'toggle' },
      { key: 'deductPointsPerWarning', label: 'Penalty Points Per Warning', description: 'Decimal points deducted from total score per warning.', type: 'decimal', min: 0, max: 50, step: 0.25 },
      { key: 'lockBrowserKeyboardShortcuts', label: 'Lock Browser Print / Save Keys', description: 'Intercept Ctrl+P, Ctrl+S, and PrintScreen shortcuts.', type: 'toggle' },
      { key: 'allowCreatorLiveTerminate', label: 'Allow Live Creator Termination', description: 'Enable creator to remotely end an examinee session from Live Monitor.', type: 'toggle' },
      { key: 'playChimeOnProctorWarning', label: 'Play Alert Chime on Warning', description: 'Sound a subtle audio tone when a proctoring violation is triggered.', type: 'toggle' },
    ],
  },
  {
    id: 'theming',
    title: 'Theming & Choice Controls',
    description: 'Visual presets, fonts, colors, and custom radio/checkbox colors with white dot/check.',
    fields: [
      {
        key: 'themePreset',
        label: 'Theme Preset',
        description: 'Curated visual theme applied to the exam environment.',
        type: 'select',
        options: [
          { value: 'arctic_slate', label: 'Arctic Slate' },
          { value: 'editorial_paper', label: 'Editorial Paper' },
          { value: 'midnight_studio', label: 'Midnight Studio' },
          { value: 'emerald_academy', label: 'Emerald Academy' },
          { value: 'cobalt_exam', label: 'Cobalt Exam Hall' },
          { value: 'warm_ivory', label: 'Warm Ivory' },
          { value: 'ember_flames', label: 'Flames (Ember Dark)' },
          { value: 'solar_flame', label: 'Flames (Warm Light)' },
          { value: 'christmas_classic', label: 'Christmas (Red & Green)' },
          { value: 'christmas_night', label: 'Christmas (Evergreen Night)' },
        ],
      },
      { key: 'primaryAccentColor', label: 'Primary Accent Color', description: 'Color for primary buttons, progress bar, and active indicators.', type: 'color' },
      { key: 'canvasBackgroundColor', label: 'Canvas Background Color', description: 'Page background color during the exam.', type: 'color' },
      { key: 'cardSurfaceColor', label: 'Question Surface Color', description: 'Surface color for question panels.', type: 'color' },
      { key: 'textColor', label: 'Primary Text Color', description: 'Main typography color on question cards.', type: 'color' },
      {
        key: 'fontFamily',
        label: 'Exam Font Family',
        description: 'Typography used throughout the candidate view.',
        type: 'select',
        options: [
          { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans' },
          { value: 'DM Sans', label: 'DM Sans' },
          { value: 'Georgia', label: 'Georgia (Serif)' },
          { value: 'JetBrains Mono', label: 'JetBrains Mono' },
          { value: 'system-ui', label: 'System Sans' },
        ],
      },
      {
        key: 'fontSizeScale',
        label: 'Typography Scale',
        description: 'Adjust overall text size for readability.',
        type: 'select',
        options: [
          { value: 'compact', label: 'Compact (14px)' },
          { value: 'standard', label: 'Standard (16px)' },
          { value: 'large', label: 'Large (18px)' },
          { value: 'accessible_xl', label: 'Accessible XL (20px)' },
        ],
      },
      {
        key: 'borderRadiusStyle',
        label: 'Corner Radius Style',
        description: 'Corner geometry of cards and buttons.',
        type: 'select',
        options: [
          { value: 'sharp', label: 'Sharp (4px)' },
          { value: 'subtle', label: 'Subtle (8px)' },
          { value: 'rounded', label: 'Rounded (12px)' },
          { value: 'soft', label: 'Soft (16px)' },
        ],
      },
      { key: 'radioCheckboxColor', label: 'Radio & Checkbox Color (White Dot/Check)', description: 'Active fill color for radio buttons and checkboxes — inner dot and checkmark are always crisp white.', type: 'color' },
      { key: 'radioCheckboxHoverTint', label: 'Option Hover Highlight Tint', description: 'Subtle background tint when hovering over selectable options.', type: 'color' },
      { key: 'headerBannerImage', label: 'Custom Header Banner URL', description: 'Optional cover image shown at the top of the quiz.', type: 'text', placeholder: '/src/assets/images/...' },
      { key: 'showQuizProgressBar', label: 'Show Exam Progress Bar', description: 'Display completion progress bar across the top of the exam.', type: 'toggle' },
      { key: 'enableHighContrastMode', label: 'High-Contrast Exam Borders', description: 'Boost border contrast and button emphasis for accessible exam readability.', type: 'toggle' },
    ],
  },
  {
    id: 'layout',
    title: 'Pagination, Question Card & Alignment',
    description: 'Pagination count, question card boxes, left/center alignment, radio styles, and crosscheck.',
    fields: [
      {
        key: 'showQuestionCardBox',
        label: 'Include Question Card Boxes',
        description: 'Wrap each question inside a styled surface card with borders and padding, or display cleanly unboxed.',
        type: 'toggle',
      },
      {
        key: 'questionAlignment',
        label: 'Question Content Alignment',
        description: 'Align question headers, prompts, and interactive answer controls to the left or centered.',
        type: 'select',
        options: [
          { value: 'left', label: 'Left Aligned' },
          { value: 'center', label: 'Center Aligned' },
        ],
      },
      {
        key: 'paginationMode',
        label: 'Pagination Mode',
        description: 'Choose one question per page, custom count per page, by section, or all in one.',
        type: 'select',
        options: [
          { value: 'one_per_page', label: 'One Question Per Page' },
          { value: 'custom_per_page', label: 'Custom Questions Per Page (Any)' },
          { value: 'all_in_one', label: 'All Questions on Single Page' },
          { value: 'by_section', label: 'Paginate by Section' },
        ],
      },
      { key: 'questionsPerPage', label: 'Questions Per Page (Custom)', description: 'Number of questions displayed per page when using Custom Pagination.', type: 'number', min: 1, max: 100 },
      {
        key: 'radioButtonLayout',
        label: 'Radiobutton Layout',
        description: 'Arrange radio options during quiz taking: vertical stack, horizontal row, or aligned columns (unboxed).',
        type: 'select',
        options: [
          { value: 'vertical', label: 'Vertical (Stacked)' },
          { value: 'horizontal', label: 'Horizontal (Inline Row)' },
          { value: 'aligned', label: 'Aligned (2 Columns)' },
          { value: 'grid_3', label: 'Aligned (3 Columns)' },
          { value: 'grid_4', label: 'Aligned (4 Columns)' },
        ],
      },
      {
        key: 'checkboxLayout',
        label: 'Checkbox Option Layout',
        description: 'Arrange multi-select checkboxes: vertical stack, horizontal row, or aligned columns (unboxed).',
        type: 'select',
        options: [
          { value: 'vertical', label: 'Vertical (Stacked)' },
          { value: 'horizontal', label: 'Horizontal (Inline Row)' },
          { value: 'aligned', label: 'Aligned (2 Columns)' },
          { value: 'grid_3', label: 'Aligned (3 Columns)' },
        ],
      },
      { key: 'allowBackNavigation', label: 'Allow Previous Page Navigation', description: 'Allow examinees to move backwards and revise earlier pages.', type: 'toggle' },
      { key: 'showQuestionNavigator', label: 'Show Question Navigator Grid', description: 'Display numbered jump palette for quick navigation.', type: 'toggle' },
      { key: 'allowFlagForReview', label: 'Allow Flagging for Review', description: 'Let examinees mark uncertain questions to revisit later.', type: 'toggle' },
      { key: 'askCrosscheckBeforeSubmit', label: 'Ask for Crosschecking Before Submit', description: 'Show a structured review checklist modal before final submission.', type: 'toggle' },
      { key: 'requireAllAnsweredBeforeSubmit', label: 'Require All Required Questions', description: 'Block final submission until every required item is answered.', type: 'toggle' },
      { key: 'showQuestionNumbers', label: 'Show Question Numbering', description: 'Display sequential Q1, Q2... indicators.', type: 'toggle' },
      { key: 'showPointsPerQuestionBadge', label: 'Display Points Per Question', description: 'Show how many points each question is worth.', type: 'toggle' },
      { key: 'compactOptionSpacing', label: 'Compact Option Density', description: 'Use tighter vertical padding between answer choices.', type: 'toggle' },
      { key: 'requirePageAnsweredBeforeNext', label: 'Require Page Completion Before Next', description: 'Require all required questions on the current page to be answered before advancing.', type: 'toggle' },
    ],
  },
  {
    id: 'pool_random',
    title: 'Question Pool & Randomization',
    description: 'Draw a fixed subset from the question bank and randomize question & option ordering.',
    fields: [
      { key: 'useQuestionPool', label: 'Enable Question Pool', description: 'Randomly draw a subset of questions from your full question bank.', type: 'toggle' },
      { key: 'questionPoolCount', label: 'No. of Questions Drawn (Pool Size)', description: 'Exact number of questions presented to each examinee from the pool.', type: 'number', min: 1, max: 200 },
      { key: 'randomizeQuestions', label: 'Randomize Question Order', description: 'Shuffle the order of questions for each candidate.', type: 'toggle' },
      { key: 'randomizeOptions', label: 'Randomize Answer Options', description: 'Shuffle answer choices within multiple-choice and checkbox items.', type: 'toggle' },
      { key: 'keepLastOptionFixed', label: 'Pin Final Option Last', description: 'Keep the last option (e.g. "All of the above") fixed when shuffling.', type: 'toggle' },
      { key: 'seedRandomByEmail', label: 'Deterministic Shuffle by Email', description: 'Ensure the same candidate sees a consistent shuffle order if resuming.', type: 'toggle' },
      { key: 'balanceDifficultyInPool', label: 'Balance Easy/Medium/Hard in Pool', description: 'Distribute drawn pool questions proportionally across difficulties.', type: 'toggle' },
      { key: 'excludePreviouslySeen', label: 'Prefer Unseen Questions on Retake', description: 'Prioritize questions the examinee did not receive in earlier attempts.', type: 'toggle' },
      { key: 'shuffleSections', label: 'Shuffle Section Order', description: 'Randomize the sequence of quiz sections.', type: 'toggle' },
      { key: 'adaptiveDifficultyHint', label: 'Highlight Hard Questions', description: 'Display difficulty indicator beside challenging questions.', type: 'toggle' },
      { key: 'minQuestionsRequired', label: 'Minimum Questions to Publish', description: 'Guardrail preventing empty quizzes from publishing.', type: 'number', min: 1, max: 100 },
      { key: 'showPoolCountOnStart', label: 'Show Question Count on Start', description: 'Display how many questions will be presented on the start screen.', type: 'toggle' },
      { key: 'showDifficultyBadgeToCandidate', label: 'Show Question Difficulty Badge', description: 'Display Easy, Medium, or Hard difficulty badge on each exam question.', type: 'toggle' },
    ],
  },
  {
    id: 'grading',
    title: 'Grading, Partial Credit & Decimals',
    description: 'Manual vs Frost AI grading, decimal points, per-option or per-question partial credit.',
    fields: [
      {
        key: 'gradingMode',
        label: 'Grading Engine Mode',
        description: 'Select automatic, manual, Frost AI-assisted, or hybrid grading.',
        type: 'select',
        options: [
          { value: 'auto', label: 'Automatic Only' },
          { value: 'manual', label: 'Manual Creator Grading' },
          { value: 'ai_assisted', label: 'Frost AI Grading (All Subjective)' },
          { value: 'hybrid', label: 'Hybrid (Auto + Manual / Frost AI)' },
        ],
      },
      { key: 'defaultPointsPerQuestion', label: 'Default Points Per Question', description: 'Default point value assigned to new questions (supports decimals).', type: 'decimal', min: 0.25, max: 1000, step: 0.25 },
      { key: 'allowDecimalPoints', label: 'Enable Decimal Points', description: 'Support fractional scores such as 1.25, 2.50, or 0.75 points.', type: 'toggle' },
      {
        key: 'decimalPrecision',
        label: 'Decimal Precision',
        description: 'Number of decimal places displayed for points and totals.',
        type: 'select',
        options: [
          { value: 0, label: 'Whole Numbers (0)' },
          { value: 1, label: '1 Decimal Place (0.0)' },
          { value: 2, label: '2 Decimal Places (0.00)' },
        ],
      },
      {
        key: 'partialGradingMode',
        label: 'Partial Grading Strategy',
        description: 'Award partial credit by overall question proportion or per individual option.',
        type: 'select',
        options: [
          { value: 'none', label: 'All-or-Nothing (No Partial)' },
          { value: 'by_question', label: 'Partial Grading by Question' },
          { value: 'per_option', label: 'Partial Grading per Option' },
        ],
      },
      { key: 'negativeMarkingEnabled', label: 'Enable Negative Marking', description: 'Deduct points for incorrect selections.', type: 'toggle' },
      { key: 'negativeMarkingValue', label: 'Negative Penalty Points', description: 'Decimal points subtracted for each wrong answer.', type: 'decimal', min: 0, max: 50, step: 0.25 },
      { key: 'passingScorePercent', label: 'Passing Score Threshold (%)', description: 'Minimum percentage required to pass the assessment.', type: 'number', min: 0, max: 100 },
      {
        key: 'roundFinalScore',
        label: 'Final Score Rounding',
        description: 'Optional rounding rule applied to the final total score.',
        type: 'select',
        options: [
          { value: 'none', label: 'Exact Decimal' },
          { value: 'nearest_half', label: 'Nearest 0.5' },
          { value: 'nearest_whole', label: 'Nearest Whole Number' },
          { value: 'ceil', label: 'Round Up (Ceiling)' },
        ],
      },
      {
        key: 'aiGradingStrictness',
        label: 'Frost AI Grading Strictness',
        description: 'Rubric strictness when Frost AI scores subjective answers.',
        type: 'select',
        options: [
          { value: 'lenient', label: 'Lenient' },
          { value: 'balanced', label: 'Balanced' },
          { value: 'strict', label: 'Strict' },
        ],
      },
      {
        key: 'aiGradingModel',
        label: 'Frost AI Grading Model',
        description: 'Choose which Frost AI model grades open-ended answers. Sub Zero 0.5 takes over automatically when offline.',
        type: 'select',
        options: [
          { value: 'frost-1.5', label: 'Frost 1.5 (Recommended)' },
          { value: 'cool-2.0', label: 'Cool 2.0 (Advanced Reasoning)' },
          { value: 'glace-1.0', label: 'Glace 1.0' },
          { value: 'sub-zero-0.5', label: 'Sub Zero 0.5 (First Offline AI)' },
        ],
      },
      { key: 'requireCreatorApprovalToRelease', label: 'Hold Scores Until Creator Releases', description: 'Hide numeric score until the creator reviews and marks it.', type: 'toggle' },
      { key: 'clampMinimumScoreZero', label: 'Floor Minimum Score at Zero', description: 'Prevent negative marking penalties from dropping final score below 0.', type: 'toggle' },
    ],
  },
  {
    id: 'corrections',
    title: 'Corrections & Feedback Timing',
    description: 'Control whether corrections appear during the exam, at the end, or after manual review.',
    fields: [
      {
        key: 'correctionTiming',
        label: 'Show Correction Timing',
        description: 'Decide when candidates see right/wrong status and explanations.',
        type: 'select',
        options: [
          { value: 'during_exam', label: 'During the Exam (Instant Check)' },
          { value: 'at_end', label: 'At the End (After Submission)' },
          { value: 'after_manual_grade', label: 'After Creator Grading' },
          { value: 'never', label: 'Never Show Corrections' },
        ],
      },
      { key: 'showCorrectAnswerKey', label: 'Reveal Correct Answer Key', description: 'Display the expected correct answer inside correction blocks.', type: 'toggle' },
      { key: 'showDetailedExplanation', label: 'Show Rich-Text Explanation', description: 'Display the creator-authored rich-text correction notes.', type: 'toggle' },
      { key: 'showPerQuestionScoreInReview', label: 'Show Per-Question Points Earned', description: 'Display exact earned/max score on each reviewed item.', type: 'toggle' },
      { key: 'lockAnswerAfterInlineCheck', label: 'Lock Answer After Checking', description: 'Prevent modifying a question once its correction is viewed during exam.', type: 'toggle' },
      { key: 'showWrongAnswersOnly', label: 'Highlight Missed Questions Only', description: 'Focus end-of-exam review strictly on incorrect or partial answers.', type: 'toggle' },
      { key: 'allowAnswerChallengeNote', label: 'Allow Candidate Feedback Note', description: 'Let candidates leave a note for the creator on disputed items.', type: 'toggle' },
      { key: 'showAiFeedbackSummary', label: 'Frost AI Personalized Study Summary', description: 'Generate a Frost AI narrative feedback summary on submission.', type: 'toggle' },
      { key: 'showPassFailVerdict', label: 'Display Pass / Fail Verdict', description: 'Clearly announce pass or fail status on the result screen.', type: 'toggle' },
      { key: 'showTimeSpentBreakdown', label: 'Show Completion Duration', description: 'Display total time elapsed on the result screen.', type: 'toggle' },
      { key: 'allowCandidateDownloadSummary', label: 'Allow Result Summary Print', description: 'Provide a print/save summary button on the result screen.', type: 'toggle' },
      { key: 'customCompletionMessage', label: 'Custom Completion Message', description: 'Closing note shown to candidates upon submission.', type: 'textarea', placeholder: 'Thank you for completing this assessment.' },
      { key: 'showPointTotalOnScore', label: 'Show Raw Points on Result Card', description: 'Display earned / maximum point totals alongside percentage on the score card.', type: 'toggle' },
    ],
  },
  {
    id: 'templates',
    title: 'Start Screen & Score Templates',
    description: 'Choose visual templates for how the quiz starts (Name, Email, Start) and how scores appear.',
    fields: [
      {
        key: 'startTemplate',
        label: 'Quiz Start Screen Template',
        description: 'Visual layout for the candidate entry screen (Your Name, Email, Start).',
        type: 'select',
        options: [
          { value: 'minimal_gate', label: 'Minimal Gate (Clean Centered)' },
          { value: 'academic_briefing', label: 'Academic Briefing (Structured Rules)' },
          { value: 'split_editorial', label: 'Split Editorial (Cover + Entry Form)' },
          { value: 'proctored_vault', label: 'Proctored Vault (Security Checklist)' },
          { value: 'executive_card', label: 'Executive Card (Compact High-Contrast)' },
        ],
      },
      {
        key: 'scoreTemplate',
        label: 'Score Display Template',
        description: 'Visual template controlling how final results are presented.',
        type: 'select',
        options: [
          { value: 'precision_ledger', label: 'Precision Ledger (Tabular Breakdown)' },
          { value: 'radial_mastery', label: 'Radial Mastery Ring' },
          { value: 'certificate_award', label: 'Certificate Award Card' },
          { value: 'section_breakdown', label: 'Category & Accuracy Breakdown' },
          { value: 'compact_transcript', label: 'Compact Transcript Receipt' },
        ],
      },
      { key: 'startHeroTitle', label: 'Custom Start Headline', description: 'Optional headline override on the quiz entry screen.', type: 'text', placeholder: 'Defaults to quiz title' },
      { key: 'startInstructions', label: 'Start Screen Instructions', description: 'Guidance shown right above the Name & Email fields.', type: 'textarea' },
      { key: 'requireNameField', label: 'Require "Your Name" Field', description: 'Prompt candidate for their full name before starting.', type: 'toggle' },
      { key: 'requireEmailField', label: 'Require "Email" Field', description: 'Prompt candidate for their email address before starting.', type: 'toggle' },
      { key: 'customStartButtonLabel', label: 'Start Button Label', description: 'Label text on the primary start button (default: Start).', type: 'text', placeholder: 'Start' },
      { key: 'showEstimatedTimeOnStart', label: 'Show Duration on Start Screen', description: 'Display allotted exam time on the entry screen.', type: 'toggle' },
      { key: 'showProctorNoticeOnStart', label: 'Show Proctoring Notice on Start', description: 'Inform candidates of camera, screen, and audio monitoring upfront.', type: 'toggle' },
      { key: 'showGradeLetterOnScore', label: 'Display Letter Grade (A–F)', description: 'Include a letter grade alongside numeric score and percentage.', type: 'toggle' },
      { key: 'showPercentileRankOnScore', label: 'Display Mastery Band', description: 'Show qualitative mastery band (Distinction / Proficient / Developing).', type: 'toggle' },
      { key: 'showCertificateSerial', label: 'Include Verification Serial ID', description: 'Print unique attempt verification code on result templates.', type: 'toggle' },
      { key: 'requireHonorCodePledge', label: 'Require Integrity Pledge on Start', description: 'Require examinees to check an academic honor code checkbox before starting.', type: 'toggle' },
    ],
  },
  {
    id: 'access_links',
    title: 'Attempts, Access & Link Sharing',
    description: 'Responses per user, shortened or lengthened quiz links, passcodes, and instant creator delivery.',
    fields: [
      { key: 'maxResponsesPerUser', label: 'No. of Responses Per User', description: 'Maximum attempts allowed per email address (0 = Unlimited).', type: 'number', min: 0, max: 100 },
      { key: 'maxTotalResponses', label: 'Max Total Responses (Global Cap)', description: 'Stop accepting entries after this total count (0 = Unlimited).', type: 'number', min: 0, max: 100000 },
      {
        key: 'linkFormatMode',
        label: 'Quiz Link Length Style',
        description: 'Generate a compact shortened link, standard link, or descriptive lengthened URL.',
        type: 'select',
        options: [
          { value: 'short', label: 'Shortened Link (/q/code)' },
          { value: 'standard', label: 'Standard Link (/take/id)' },
          { value: 'long_descriptive', label: 'Lengthened Link (/take/descriptive-slug-code)' },
        ],
      },
      { key: 'customLinkSlug', label: 'Custom Link Slug', description: 'Optional readable slug for your lengthened quiz link.', type: 'text', placeholder: 'e.g. biology-midterm-2026' },
      { key: 'requireAccessPasscode', label: 'Require Entry Passcode', description: 'Require an access code before the examinee can press Start.', type: 'toggle' },
      { key: 'accessPasscode', label: 'Access Passcode', description: 'Secret code shared with authorized candidates.', type: 'text', placeholder: 'e.g. FROST2026' },
      { key: 'allowedEmailDomains', label: 'Allowed Email Domains', description: 'Comma-separated domain whitelist (leave empty to allow all emails).', type: 'text', placeholder: 'e.g. university.edu, school.org' },
      { key: 'isPublished', label: 'Accepting Responses (Published)', description: 'Toggle whether candidates can currently open and take the quiz.', type: 'toggle' },
      { key: 'instantSendToCreator', label: 'Instant Result Push to Creator', description: 'Stream submitted grades and proctoring logs immediately to creator analytics.', type: 'toggle' },
      { key: 'allowResumeOnRefresh', label: 'Auto-Save Draft Progress', description: 'Preserve candidate answers locally if the browser refreshes.', type: 'toggle' },
      { key: 'anonymizeCandidateInExport', label: 'Mask Emails in CSV Exports', description: 'Partially redact candidate email addresses when downloading reports.', type: 'toggle' },
      { key: 'collectBrowserEnvironmentMeta', label: 'Record Browser Metadata', description: 'Include viewport and user-agent summary in submission telemetry.', type: 'toggle' },
      { key: 'warnOnPageUnloadDuringExam', label: 'Warn Before Closing Exam Tab', description: 'Prompt browser confirmation if the examinee tries to refresh or close mid-exam.', type: 'toggle' },
      { key: 'allowOfflineAccess', label: 'Allow Offline & Online Access', description: 'Allow candidates to start and finish cached quizzes offline, syncing submissions automatically when reconnected.', type: 'toggle' },
    ],
  },
];

export const TOTAL_CONFIG_COUNT = QUIZ_CONFIG_SECTIONS.reduce(
  (sum, section) => sum + section.fields.length,
  0
);
