import {
  QuestionCategory,
  QuestionGrade,
  QuestionTypeId,
  QuizConfig,
  QuizQuestion,
} from '../types';
import { generateSafeId, stripHtmlToText } from '../utils/sanitize';

export interface QuestionTypeDefinition {
  id: QuestionTypeId;
  label: string;
  category: QuestionCategory;
  categoryLabel: string;
  description: string;
  autoGradable: boolean;
}

export const QUESTION_CATEGORIES: { id: QuestionCategory; label: string }[] = [
  { id: 'choice', label: 'Choice & Selection' },
  { id: 'text', label: 'Text & Language' },
  { id: 'matching', label: 'Matching & Ordering' },
  { id: 'math_science', label: 'Math & Science' },
  { id: 'visual', label: 'Visual & Interactive' },
  { id: 'technical', label: 'Technical & Media' },
];

export const QUESTION_TYPES: QuestionTypeDefinition[] = [
  // 1. Choice & Selection (8)
  { id: 'multiple_choice', label: 'Multiple Choice', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Single-select radio buttons with vertical, horizontal, or grid layout.', autoGradable: true },
  { id: 'multiple_select', label: 'Checkboxes (Multi-Select)', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Select multiple correct options with per-option partial grading.', autoGradable: true },
  { id: 'true_false', label: 'True / False', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Binary factual verification question.', autoGradable: true },
  { id: 'yes_no', label: 'Yes / No / Unsure', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Three-state decision prompt.', autoGradable: true },
  { id: 'dropdown', label: 'Dropdown Select', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Compact single-choice dropdown selector.', autoGradable: true },
  { id: 'image_choice', label: 'Image Choice', category: 'choice', categoryLabel: 'Choice & Selection', description: 'Visual option cards supporting uploaded images per choice.', autoGradable: true },
  { id: 'likert_scale', label: 'Likert Agreement Scale', category: 'choice', categoryLabel: 'Choice & Selection', description: '5-point agreement scale from Strongly Disagree to Strongly Agree.', autoGradable: true },
  { id: 'nps_scale', label: '0–10 Scale Rating', category: 'choice', categoryLabel: 'Choice & Selection', description: '11-point numeric scale selector.', autoGradable: true },

  // 2. Text & Language (8)
  { id: 'short_answer', label: 'Short Answer', category: 'text', categoryLabel: 'Text & Language', description: 'Single-line response matched against accepted answer keys.', autoGradable: true },
  { id: 'long_essay', label: 'Long Essay', category: 'text', categoryLabel: 'Text & Language', description: 'Extended rich-text essay for Manual or Frost AI grading.', autoGradable: false },
  { id: 'fill_blank', label: 'Fill in the Blanks', category: 'text', categoryLabel: 'Text & Language', description: 'Inline [blank] slots embedded directly inside a sentence.', autoGradable: true },
  { id: 'cloze_dropdown', label: 'Cloze Inline Dropdowns', category: 'text', categoryLabel: 'Text & Language', description: 'Select missing words from inline dropdown menus inside a passage.', autoGradable: true },
  { id: 'sentence_correction', label: 'Sentence Correction', category: 'text', categoryLabel: 'Text & Language', description: 'Proofread and rewrite a flawed sentence accurately.', autoGradable: true },
  { id: 'word_bank', label: 'Word Bank Completion', category: 'text', categoryLabel: 'Text & Language', description: 'Place clickable word tokens from a word bank into blank slots.', autoGradable: true },
  { id: 'acronym_expansion', label: 'Acronym / Term Expansion', category: 'text', categoryLabel: 'Text & Language', description: 'Expand an abbreviation or technical acronym in full.', autoGradable: true },
  { id: 'translation', label: 'Language Translation', category: 'text', categoryLabel: 'Text & Language', description: 'Translate a phrase or sentence into the target language.', autoGradable: true },

  // 3. Matching, Ordering & Categorization (6)
  { id: 'matching', label: 'Pair Matching', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Connect each left-hand premise to its matching right-hand definition.', autoGradable: true },
  { id: 'ordering', label: 'Sequence Ordering', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Arrange steps or events into their exact chronological order.', autoGradable: true },
  { id: 'categorization', label: 'Bucket Categorization', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Classify each item into its appropriate category bucket.', autoGradable: true },
  { id: 'matrix_single', label: 'Matrix Grid (Single)', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Row-by-column radio matrix allowing one selection per row.', autoGradable: true },
  { id: 'matrix_multi', label: 'Matrix Grid (Multi)', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Row-by-column checkbox matrix allowing multiple selections per row.', autoGradable: true },
  { id: 'ranking_priority', label: 'Priority Ranking', category: 'matching', categoryLabel: 'Matching & Ordering', description: 'Assign unique priority ranks from 1 to N across items.', autoGradable: true },

  // 4. Math, Science & Quantitative (7)
  { id: 'numeric_input', label: 'Numeric Input', category: 'math_science', categoryLabel: 'Math & Science', description: 'Exact or tolerance-bounded numeric entry with decimal support.', autoGradable: true },
  { id: 'slider_value', label: 'Range Slider', category: 'math_science', categoryLabel: 'Math & Science', description: 'Interactive slider for selecting a numeric measurement.', autoGradable: true },
  { id: 'math_equation', label: 'Math Formula / Equation', category: 'math_science', categoryLabel: 'Math & Science', description: 'Equation input with built-in math symbol, superscript, and subscript pad.', autoGradable: true },
  { id: 'unit_conversion', label: 'Unit Conversion', category: 'math_science', categoryLabel: 'Math & Science', description: 'Enter both the converted numeric value and correct scientific unit.', autoGradable: true },
  { id: 'chemical_formula', label: 'Chemical Formula / Equation', category: 'math_science', categoryLabel: 'Math & Science', description: 'Chemistry equation input with subscript and reaction arrow helpers.', autoGradable: true },
  { id: 'fraction_ratio', label: 'Fraction / Ratio Input', category: 'math_science', categoryLabel: 'Math & Science', description: 'Structured numerator and denominator ratio comparison.', autoGradable: true },
  { id: 'date_time', label: 'Date / Historical Year', category: 'math_science', categoryLabel: 'Math & Science', description: 'Calendar date selection matched against an exact target date.', autoGradable: true },

  // 5. Visual, Spatial & Interactive (6)
  { id: 'hotspot_image', label: 'Image Hotspot', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Click directly on the target region of an uploaded diagram or map.', autoGradable: true },
  { id: 'image_labeling', label: 'Diagram Pin Labeling', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Identify numbered pin locations placed on an image.', autoGradable: true },
  { id: 'drawing_canvas', label: 'Drawing / Sketch Canvas', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Interactive freehand canvas for sketching diagrams or working out steps.', autoGradable: false },
  { id: 'color_picker', label: 'Color Identification', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Pick a color swatch or enter a matching hex color value.', autoGradable: true },
  { id: 'star_rating', label: 'Star Rating', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Interactive 5-star or 10-star rating selector.', autoGradable: true },
  { id: 'timeline_placement', label: 'Timeline Placement', category: 'visual', categoryLabel: 'Visual & Interactive', description: 'Assign historical events onto chronological timeline slots.', autoGradable: true },

  // 6. Technical, Media & Applied (5)
  { id: 'code_editor', label: 'Code Snippet Editor', category: 'technical', categoryLabel: 'Technical & Media', description: 'Monospace code editor with keyword verification and Frost AI grading.', autoGradable: true },
  { id: 'sql_query', label: 'SQL Query Builder', category: 'technical', categoryLabel: 'Technical & Media', description: 'Write and validate SQL statements against expected clauses.', autoGradable: true },
  { id: 'file_upload', label: 'File / Image Upload', category: 'technical', categoryLabel: 'Technical & Media', description: 'Allow candidates to upload supporting image or document evidence.', autoGradable: false },
  { id: 'audio_response', label: 'Spoken Audio / Transcript', category: 'technical', categoryLabel: 'Technical & Media', description: 'Record spoken verbal answers with live speech-to-text capture.', autoGradable: false },
  { id: 'case_study_multi', label: 'Multi-Part Case Study', category: 'technical', categoryLabel: 'Technical & Media', description: 'Scenario passage paired with multiple individually scored sub-questions.', autoGradable: true },
];

export const QUESTION_TYPE_MAP: Record<QuestionTypeId, QuestionTypeDefinition> =
  QUESTION_TYPES.reduce((acc, def) => {
    acc[def.id] = def;
    return acc;
  }, {} as Record<QuestionTypeId, QuestionTypeDefinition>);

export function createDefaultQuestion(type: QuestionTypeId, defaultPoints = 2): QuizQuestion {
  const base: QuizQuestion = {
    id: generateSafeId('q'),
    type,
    promptHtml: '<p>Enter your question prompt here...</p>',
    correctionHtml: '<p>Explain the correct answer and reasoning here.</p>',
    points: defaultPoints,
    required: true,
    section: 'Section 1',
    difficulty: 'medium',
    options: [],
  };

  switch (type) {
    case 'multiple_choice':
    case 'dropdown':
    case 'image_choice':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'Option A', isCorrect: true, points: defaultPoints },
          { id: generateSafeId('opt'), html: 'Option B', isCorrect: false, points: 0 },
          { id: generateSafeId('opt'), html: 'Option C', isCorrect: false, points: 0 },
          { id: generateSafeId('opt'), html: 'Option D', isCorrect: false, points: 0 },
        ],
      };
    case 'multiple_select':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'Correct Choice 1', isCorrect: true, points: defaultPoints / 2 },
          { id: generateSafeId('opt'), html: 'Correct Choice 2', isCorrect: true, points: defaultPoints / 2 },
          { id: generateSafeId('opt'), html: 'Distractor Option', isCorrect: false, points: 0 },
          { id: generateSafeId('opt'), html: 'Distractor Option 2', isCorrect: false, points: 0 },
        ],
      };
    case 'true_false':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'True', isCorrect: true, points: defaultPoints },
          { id: generateSafeId('opt'), html: 'False', isCorrect: false, points: 0 },
        ],
      };
    case 'yes_no':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'Yes', isCorrect: true, points: defaultPoints },
          { id: generateSafeId('opt'), html: 'No', isCorrect: false, points: 0 },
          { id: generateSafeId('opt'), html: 'Unsure', isCorrect: false, points: 0 },
        ],
      };
    case 'likert_scale':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'Strongly Disagree', isCorrect: false },
          { id: generateSafeId('opt'), html: 'Disagree', isCorrect: false },
          { id: generateSafeId('opt'), html: 'Neutral', isCorrect: false },
          { id: generateSafeId('opt'), html: 'Agree', isCorrect: true },
          { id: generateSafeId('opt'), html: 'Strongly Agree', isCorrect: false },
        ],
      };
    case 'nps_scale':
      return {
        ...base,
        numericAnswer: 8,
        numericTolerance: 2,
      };
    case 'short_answer':
    case 'sentence_correction':
    case 'acronym_expansion':
    case 'translation':
      return {
        ...base,
        acceptedAnswers: ['Expected Answer'],
        caseSensitive: false,
      };
    case 'long_essay':
    case 'drawing_canvas':
    case 'file_upload':
    case 'audio_response':
      return {
        ...base,
        manualGradingRequired: true,
      };
    case 'fill_blank':
      return {
        ...base,
        promptHtml: '<p>Water boils at [blank] degrees Celsius and freezes at [blank] degrees Celsius.</p>',
        acceptedAnswers: ['100', '0'],
        caseSensitive: false,
      };
    case 'cloze_dropdown':
      return {
        ...base,
        promptHtml: '<p>The powerhouse of the cell is the [blank] and photosynthesis occurs in the [blank].</p>',
        acceptedAnswers: ['mitochondria', 'chloroplast'],
        clozeOptions: [
          ['nucleus', 'mitochondria', 'ribosome'],
          ['chloroplast', 'vacuole', 'lysosome'],
        ],
      };
    case 'word_bank':
      return {
        ...base,
        promptHtml: '<p>Complete the statement: [blank] orbits the Earth while Earth orbits the [blank].</p>',
        acceptedAnswers: ['The Moon', 'The Sun'],
        wordBank: ['The Moon', 'The Sun', 'Mars', 'Jupiter'],
      };
    case 'matching':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'H<sub>2</sub>O', isCorrect: true, matchTarget: 'Water' },
          { id: generateSafeId('opt'), html: 'CO<sub>2</sub>', isCorrect: true, matchTarget: 'Carbon Dioxide' },
          { id: generateSafeId('opt'), html: 'NaCl', isCorrect: true, matchTarget: 'Table Salt' },
        ],
      };
    case 'ordering':
    case 'ranking_priority':
    case 'timeline_placement':
      return {
        ...base,
        options: [
          { id: generateSafeId('opt'), html: 'Step 1: Planning', isCorrect: true, orderIndex: 0 },
          { id: generateSafeId('opt'), html: 'Step 2: Execution', isCorrect: true, orderIndex: 1 },
          { id: generateSafeId('opt'), html: 'Step 3: Review', isCorrect: true, orderIndex: 2 },
        ],
      };
    case 'categorization':
      return {
        ...base,
        buckets: ['Category A', 'Category B'],
        options: [
          { id: generateSafeId('opt'), html: 'Item 1', isCorrect: true, categoryBucket: 'Category A' },
          { id: generateSafeId('opt'), html: 'Item 2', isCorrect: true, categoryBucket: 'Category B' },
          { id: generateSafeId('opt'), html: 'Item 3', isCorrect: true, categoryBucket: 'Category A' },
        ],
      };
    case 'matrix_single':
    case 'matrix_multi':
      return {
        ...base,
        matrixRows: ['Statement 1', 'Statement 2'],
        matrixCols: ['Column A', 'Column B', 'Column C'],
        matrixCorrect: {
          'Statement 1': ['Column A'],
          'Statement 2': ['Column B'],
        },
      };
    case 'numeric_input':
      return {
        ...base,
        numericAnswer: 42,
        numericTolerance: 0.01,
      };
    case 'slider_value':
      return {
        ...base,
        sliderMin: 0,
        sliderMax: 100,
        sliderStep: 1,
        numericAnswer: 50,
        numericTolerance: 5,
      };
    case 'math_equation':
      return {
        ...base,
        promptHtml: '<p>Solve for x: x<sup>2</sup> - 9 = 0 (positive root)</p>',
        acceptedAnswers: ['x=3', '3'],
      };
    case 'unit_conversion':
      return {
        ...base,
        promptHtml: '<p>Convert 2.5 kilometers into meters.</p>',
        numericAnswer: 2500,
        numericTolerance: 0.1,
        unitExpected: 'm',
        unitOptions: ['mm', 'cm', 'm', 'km'],
      };
    case 'chemical_formula':
      return {
        ...base,
        promptHtml: '<p>Write the chemical formula for sulfuric acid.</p>',
        acceptedAnswers: ['H2SO4'],
      };
    case 'fraction_ratio':
      return {
        ...base,
        promptHtml: '<p>Express 0.75 as a simplified fraction.</p>',
        fractionNumerator: 3,
        fractionDenominator: 4,
      };
    case 'date_time':
      return {
        ...base,
        expectedDate: '2026-01-01',
      };
    case 'hotspot_image':
    case 'image_labeling':
      return {
        ...base,
        mediaImageUrl: '/src/assets/images/quiz_cover_minimal_1796893547466.jpg',
        hotspots: [
          { id: generateSafeId('hs'), label: 'Primary Region', x: 50, y: 50, radius: 14 },
        ],
      };
    case 'color_picker':
      return {
        ...base,
        targetColorHex: '#0284c7',
      };
    case 'star_rating':
      return {
        ...base,
        maxStars: 5,
        expectedStars: 5,
      };
    case 'code_editor':
      return {
        ...base,
        codeLanguage: 'javascript',
        starterCode: 'function sum(a, b) {\n  // return the sum\n}',
        expectedCodeKeywords: ['return', 'a + b'],
      };
    case 'sql_query':
      return {
        ...base,
        codeLanguage: 'sql',
        starterCode: 'SELECT ',
        expectedCodeKeywords: ['SELECT', 'FROM'],
      };
    case 'case_study_multi':
      return {
        ...base,
        promptHtml: '<p>Read the scenario carefully and answer all sub-questions below.</p>',
        subQuestions: [
          { id: generateSafeId('sub'), prompt: 'Part A: Identify the primary cause.', expectedAnswer: 'Cause', points: defaultPoints / 2 },
          { id: generateSafeId('sub'), prompt: 'Part B: State the recommended remedy.', expectedAnswer: 'Remedy', points: defaultPoints / 2 },
        ],
      };
    default:
      return base;
  }
}

export function roundScoreValue(val: number, config: QuizConfig): number {
  const precision = config.allowDecimalPoints ? config.decimalPrecision : 0;
  const factor = Math.pow(10, precision);
  let rounded = Math.round(val * factor) / factor;
  if (config.roundFinalScore === 'nearest_half') {
    rounded = Math.round(rounded * 2) / 2;
  } else if (config.roundFinalScore === 'nearest_whole') {
    rounded = Math.round(rounded);
  } else if (config.roundFinalScore === 'ceil') {
    rounded = Math.ceil(rounded);
  }
  return config.clampMinimumScoreZero !== false ? Math.max(0, rounded) : rounded;
}

export function isEmptyAnswer(answer: any): boolean {
  if (answer === undefined || answer === null) return true;
  if (typeof answer === 'boolean') return false;
  if (typeof answer === 'number') return Number.isNaN(answer);
  if (typeof answer === 'string') return answer.trim().length === 0;
  if (Array.isArray(answer)) {
    return answer.length === 0 || answer.every((item) => isEmptyAnswer(item));
  }
  if (typeof answer === 'object') {
    const vals = Object.values(answer);
    return vals.length === 0 || vals.every((v) => isEmptyAnswer(v));
  }
  return false;
}

function normalizeStr(s: string, caseSensitive?: boolean) {
  const trimmed = String(s || '').trim().replace(/\s+/g, ' ');
  return caseSensitive ? trimmed : trimmed.toLowerCase();
}

function hexDistance(h1: string, h2: string): number {
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [0, 0, 0];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const [r1, g1, b1] = parse(h1);
  const [r2, g2, b2] = parse(h2);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

export function gradeQuestionAuto(
  q: QuizQuestion,
  answer: any,
  config: QuizConfig
): QuestionGrade {
  const maxPoints = Number(q.points) || config.defaultPointsPerQuestion || 1;
  const precision = config.allowDecimalPoints ? config.decimalPrecision : 0;
  const roundPts = (n: number) => {
    const clamped = Math.min(Math.max(n, 0), maxPoints);
    const f = Math.pow(10, precision);
    return Math.round(clamped * f) / f;
  };

  if (config.gradingMode === 'manual' || q.manualGradingRequired || ['long_essay', 'drawing_canvas', 'file_upload', 'audio_response'].includes(q.type)) {
    return {
      earnedPoints: 0,
      maxPoints,
      isCorrect: false,
      isPartial: false,
      gradedBy: 'manual',
      needsManualReview: true,
      feedback: 'Pending manual or Frost AI grading.',
    };
  }

  if (isEmptyAnswer(answer)) {
    return {
      earnedPoints: 0,
      maxPoints,
      isCorrect: false,
      isPartial: false,
      gradedBy: 'auto',
      feedback: 'No response provided.',
    };
  }

  const applyNegativeIfWrong = (earned: number) => {
    if (earned <= 0 && config.negativeMarkingEnabled && config.negativeMarkingValue > 0) {
      const f = Math.pow(10, precision);
      return -(Math.round(Math.abs(config.negativeMarkingValue) * f) / f);
    }
    return roundPts(earned);
  };

  switch (q.type) {
    case 'multiple_choice':
    case 'true_false':
    case 'yes_no':
    case 'dropdown':
    case 'image_choice':
    case 'likert_scale': {
      const correctOpt = q.options.find((o) => o.isCorrect);
      const isCorrect = Boolean(correctOpt && answer === correctOpt.id);
      const earned = isCorrect ? maxPoints : applyNegativeIfWrong(0);
      return {
        earnedPoints: earned,
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'multiple_select': {
      const selected: string[] = Array.isArray(answer) ? answer : [];
      const correctOpts = q.options.filter((o) => o.isCorrect);
      const correctIds = new Set(correctOpts.map((o) => o.id));
      const hits = selected.filter((id) => correctIds.has(id)).length;
      const wrongPicks = selected.filter((id) => !correctIds.has(id)).length;
      const exactMatch = hits === correctIds.size && wrongPicks === 0 && correctIds.size > 0;

      if (exactMatch) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode === 'per_option' && correctIds.size > 0) {
        // Per-option points (custom option points or equal split) minus wrong pick penalty
        let pts = 0;
        const unit = maxPoints / correctIds.size;
        for (const opt of q.options) {
          if (selected.includes(opt.id)) {
            if (opt.isCorrect) {
              pts += opt.points && opt.points > 0 ? opt.points : unit;
            } else {
              pts -= unit * 0.5;
            }
          }
        }
        const earned = roundPts(pts);
        return {
          earnedPoints: earned <= 0 ? applyNegativeIfWrong(0) : earned,
          maxPoints,
          isCorrect: earned >= maxPoints,
          isPartial: earned > 0 && earned < maxPoints,
          gradedBy: 'auto',
        };
      }
      if (config.partialGradingMode === 'by_question' && correctIds.size > 0) {
        const ratio = Math.max(0, (hits - wrongPicks) / correctIds.size);
        const earned = roundPts(maxPoints * ratio);
        return {
          earnedPoints: earned <= 0 ? applyNegativeIfWrong(0) : earned,
          maxPoints,
          isCorrect: earned >= maxPoints,
          isPartial: earned > 0 && earned < maxPoints,
          gradedBy: 'auto',
        };
      }
      return {
        earnedPoints: applyNegativeIfWrong(0),
        maxPoints,
        isCorrect: false,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'short_answer':
    case 'sentence_correction':
    case 'acronym_expansion':
    case 'translation':
    case 'math_equation':
    case 'chemical_formula': {
      const accepted = (q.acceptedAnswers || []).map((a) => normalizeStr(a, q.caseSensitive));
      const given = normalizeStr(String(answer), q.caseSensitive);
      const strippedGiven = given.replace(/\s+/g, '');
      const isCorrect = accepted.some(
        (acc) => acc === given || acc.replace(/\s+/g, '') === strippedGiven
      );
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'fill_blank':
    case 'cloze_dropdown':
    case 'word_bank': {
      const expected = q.acceptedAnswers || [];
      const givenArr: string[] = Array.isArray(answer) ? answer : [String(answer)];
      let hits = 0;
      expected.forEach((exp, idx) => {
        if (normalizeStr(givenArr[idx] || '', q.caseSensitive) === normalizeStr(exp, q.caseSensitive)) {
          hits++;
        }
      });
      const total = Math.max(expected.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        const earned = roundPts((hits / total) * maxPoints);
        return { earnedPoints: earned, maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'matching': {
      const mapping: Record<string, string> = typeof answer === 'object' ? answer : {};
      let hits = 0;
      q.options.forEach((opt) => {
        if (mapping[opt.id] && normalizeStr(mapping[opt.id]) === normalizeStr(opt.matchTarget || '')) {
          hits++;
        }
      });
      const total = Math.max(q.options.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        const earned = roundPts((hits / total) * maxPoints);
        return { earnedPoints: earned, maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'ordering':
    case 'ranking_priority':
    case 'timeline_placement': {
      const expectedIds = q.options.map((o) => o.id);
      const givenIds: string[] = Array.isArray(answer) ? answer : [];
      let hits = 0;
      expectedIds.forEach((id, idx) => {
        if (givenIds[idx] === id) hits++;
      });
      const total = Math.max(expectedIds.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        const earned = roundPts((hits / total) * maxPoints);
        return { earnedPoints: earned, maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'categorization': {
      const assignments: Record<string, string> = typeof answer === 'object' ? answer : {};
      let hits = 0;
      q.options.forEach((opt) => {
        if (assignments[opt.id] === opt.categoryBucket) hits++;
      });
      const total = Math.max(q.options.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        const earned = roundPts((hits / total) * maxPoints);
        return { earnedPoints: earned, maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'matrix_single':
    case 'matrix_multi': {
      const rows = q.matrixRows || [];
      const correctMap = q.matrixCorrect || {};
      const givenMap: Record<string, string[]> = typeof answer === 'object' ? answer : {};
      let hits = 0;
      rows.forEach((row) => {
        const exp = [...(correctMap[row] || [])].sort().join('|');
        const giv = [...(Array.isArray(givenMap[row]) ? givenMap[row] : givenMap[row] ? [String(givenMap[row])] : [])].sort().join('|');
        if (exp === giv && exp.length > 0) hits++;
      });
      const total = Math.max(rows.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        const earned = roundPts((hits / total) * maxPoints);
        return { earnedPoints: earned, maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'numeric_input':
    case 'slider_value':
    case 'nps_scale': {
      const num = Number(answer);
      const expected = Number(q.numericAnswer ?? 0);
      const tol = Number(q.numericTolerance ?? 0.01);
      const isCorrect = !Number.isNaN(num) && Math.abs(num - expected) <= tol;
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'unit_conversion': {
      const val = Number(answer?.value);
      const unit = String(answer?.unit || '').trim().toLowerCase();
      const expectedVal = Number(q.numericAnswer ?? 0);
      const tol = Number(q.numericTolerance ?? 0.1);
      const expectedUnit = String(q.unitExpected || '').trim().toLowerCase();
      const valOk = !Number.isNaN(val) && Math.abs(val - expectedVal) <= tol;
      const unitOk = !expectedUnit || unit === expectedUnit;
      if (valOk && unitOk) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && (valOk || unitOk)) {
        return { earnedPoints: roundPts(maxPoints * 0.5), maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'fraction_ratio': {
      const n = Number(answer?.numerator);
      const d = Number(answer?.denominator);
      const expN = Number(q.fractionNumerator ?? 1);
      const expD = Number(q.fractionDenominator ?? 1);
      const isCorrect = !Number.isNaN(n) && !Number.isNaN(d) && d !== 0 && Math.abs(n / d - expN / expD) < 0.0001;
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'date_time': {
      const isCorrect = String(answer).slice(0, 10) === String(q.expectedDate || '').slice(0, 10);
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'hotspot_image': {
      const pt = answer as { x: number; y: number };
      const regions = q.hotspots || [];
      const hit = regions.some((r) => Math.hypot((pt?.x ?? -100) - r.x, (pt?.y ?? -100) - r.y) <= r.radius);
      return {
        earnedPoints: hit ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect: hit,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'image_labeling': {
      const regions = q.hotspots || [];
      const given: Record<string, string> = typeof answer === 'object' ? answer : {};
      let hits = 0;
      regions.forEach((r) => {
        if (normalizeStr(given[r.id] || '') === normalizeStr(r.label)) hits++;
      });
      const total = Math.max(regions.length, 1);
      if (hits === total) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        return { earnedPoints: roundPts((hits / total) * maxPoints), maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'color_picker': {
      const dist = hexDistance(String(answer), q.targetColorHex || '#0284c7');
      const isCorrect = dist < 45;
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'star_rating': {
      const isCorrect = Number(answer) === Number(q.expectedStars ?? 5);
      return {
        earnedPoints: isCorrect ? roundPts(maxPoints) : applyNegativeIfWrong(0),
        maxPoints,
        isCorrect,
        isPartial: false,
        gradedBy: 'auto',
      };
    }

    case 'code_editor':
    case 'sql_query': {
      const code = String(answer || '').toLowerCase();
      const keywords = q.expectedCodeKeywords || [];
      if (keywords.length === 0) {
        return { earnedPoints: 0, maxPoints, isCorrect: false, isPartial: false, gradedBy: 'manual', needsManualReview: true };
      }
      let hits = 0;
      keywords.forEach((kw) => {
        if (code.includes(kw.toLowerCase())) hits++;
      });
      if (hits === keywords.length) {
        return { earnedPoints: roundPts(maxPoints), maxPoints, isCorrect: true, isPartial: false, gradedBy: 'auto' };
      }
      if (config.partialGradingMode !== 'none' && hits > 0) {
        return { earnedPoints: roundPts((hits / keywords.length) * maxPoints), maxPoints, isCorrect: false, isPartial: true, gradedBy: 'auto' };
      }
      return { earnedPoints: applyNegativeIfWrong(0), maxPoints, isCorrect: false, isPartial: false, gradedBy: 'auto' };
    }

    case 'case_study_multi': {
      const subs = q.subQuestions || [];
      const given: Record<string, string> = typeof answer === 'object' ? answer : {};
      let earned = 0;
      let allRight = true;
      subs.forEach((sub) => {
        const expectedSub = normalizeStr(sub.expectedAnswer);
        const ok = Boolean(expectedSub) && normalizeStr(given[sub.id] || '').includes(expectedSub);
        if (ok) {
          earned += Number(sub.points) || maxPoints / Math.max(subs.length, 1);
        } else {
          allRight = false;
        }
      });
      const finalPts = roundPts(earned);
      return {
        earnedPoints: finalPts <= 0 && subs.length > 0 ? applyNegativeIfWrong(0) : finalPts,
        maxPoints,
        isCorrect: allRight && subs.length > 0,
        isPartial: !allRight && finalPts > 0,
        gradedBy: 'auto',
      };
    }

    default:
      return {
        earnedPoints: 0,
        maxPoints,
        isCorrect: false,
        isPartial: false,
        gradedBy: 'manual',
        needsManualReview: true,
      };
  }
}

export function getExpectedAnswerPreview(q: QuizQuestion): string {
  switch (q.type) {
    case 'multiple_choice':
    case 'multiple_select':
    case 'true_false':
    case 'yes_no':
    case 'dropdown':
    case 'image_choice':
    case 'likert_scale': {
      const correctOpts = q.options.filter((o) => Boolean(o.isCorrect));
      if (correctOpts.length > 0) {
        return correctOpts.map((o) => stripHtmlToText(o.html) || 'Option').join(', ');
      }
      if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
        return q.acceptedAnswers.join(', ');
      }
      return stripHtmlToText(q.correctionHtml) || 'Correct option';
    }

    case 'short_answer':
    case 'sentence_correction':
    case 'acronym_expansion':
    case 'translation':
    case 'math_equation':
    case 'chemical_formula': {
      if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
        return q.acceptedAnswers.filter(Boolean).join(' | ');
      }
      return stripHtmlToText(q.correctionHtml) || 'Expected solution';
    }

    case 'fill_blank':
    case 'cloze_dropdown':
    case 'word_bank': {
      if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
        return q.acceptedAnswers.map((a, i) => `[Blank ${i + 1}]: ${a}`).join('; ');
      }
      return stripHtmlToText(q.correctionHtml) || 'Expected fill-in answers';
    }

    case 'numeric_input':
    case 'slider_value':
    case 'nps_scale':
      return `${q.numericAnswer ?? 0}${q.numericTolerance ? ` (±${q.numericTolerance})` : ''}`;

    case 'unit_conversion':
      return `${q.numericAnswer ?? 0} ${q.unitExpected || ''}`.trim();

    case 'fraction_ratio':
      return `${q.fractionNumerator ?? 1}/${q.fractionDenominator ?? 1}`;

    case 'date_time':
      return q.expectedDate || 'Valid date/time';

    case 'matching':
      return q.options
        .map((o) => `${stripHtmlToText(o.html)} → ${o.matchTarget || '(Match target)'}`)
        .join('; ');

    case 'ordering':
    case 'ranking_priority':
    case 'timeline_placement': {
      const sorted = [...q.options].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
      return sorted.map((o, i) => `${i + 1}. ${stripHtmlToText(o.html)}`).join(' → ');
    }

    case 'categorization':
      return q.options
        .map((o) => `${stripHtmlToText(o.html)} → [${o.categoryBucket || 'Category'}]`)
        .join('; ');

    case 'matrix_single':
    case 'matrix_multi': {
      if (q.matrixCorrect && typeof q.matrixCorrect === 'object') {
        const rows = Object.entries(q.matrixCorrect);
        if (rows.length > 0) {
          return rows
            .map(([r, c]) => `${r}: ${Array.isArray(c) ? c.join(', ') : c}`)
            .join('; ');
        }
      }
      return stripHtmlToText(q.correctionHtml) || 'Correct matrix mapping';
    }

    case 'hotspot_image':
    case 'image_labeling':
      if (Array.isArray(q.hotspots) && q.hotspots.length > 0) {
        return q.hotspots.map((h) => `${h.label || 'Target'} (${h.x}%, ${h.y}%)`).join('; ');
      }
      return stripHtmlToText(q.correctionHtml) || 'Designated image region';

    case 'case_study_multi':
      if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
        return q.subQuestions
          .map((sq, i) => `Part ${i + 1}: ${sq.expectedAnswer || 'Completed'}`)
          .join('; ');
      }
      return stripHtmlToText(q.correctionHtml) || 'Multi-part response';

    case 'color_picker':
      return q.targetColorHex ? `${q.targetColorHex.toUpperCase()} (within tolerance)` : '#000000';

    case 'star_rating':
      return `${q.expectedStars ?? 5} / ${q.maxStars ?? 5} stars`;

    case 'code_editor':
    case 'sql_query':
      if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0) {
        return q.acceptedAnswers.join(' | ');
      }
      if (Array.isArray(q.expectedCodeKeywords) && q.expectedCodeKeywords.length > 0) {
        return `Required keywords: ${q.expectedCodeKeywords.join(', ')}`;
      }
      return stripHtmlToText(q.correctionHtml) || 'Accurate executable code implementation';

    case 'long_essay':
    case 'drawing_canvas':
    case 'file_upload':
    case 'audio_response':
      return stripHtmlToText(q.correctionHtml) || 'Subjective response evaluated by teacher or Frost AI rubric';

    default:
      return stripHtmlToText(q.correctionHtml) || 'Correct answer';
  }
}

export function getUserAnswerPreview(q: QuizQuestion, answer: any): string {
  if (isEmptyAnswer(answer)) {
    return '(No answer provided)';
  }

  switch (q.type) {
    case 'multiple_choice':
    case 'true_false':
    case 'yes_no':
    case 'dropdown':
    case 'image_choice':
    case 'likert_scale': {
      if (typeof answer === 'string') {
        const opt = q.options.find((o) => o.id === answer);
        if (opt) {
          return stripHtmlToText(opt.html) || 'Selected option';
        }
        const optByText = q.options.find((o) => stripHtmlToText(o.html) === answer);
        if (optByText) {
          return stripHtmlToText(optByText.html);
        }
        return answer;
      }
      return String(answer);
    }

    case 'multiple_select': {
      const selectedIds: string[] = Array.isArray(answer) ? answer : [String(answer)];
      if (selectedIds.length === 0) return '(No answer provided)';
      const labels = selectedIds.map((id) => {
        const opt = q.options.find((o) => o.id === id);
        return opt ? stripHtmlToText(opt.html) : id;
      });
      return labels.join(', ');
    }

    case 'matching': {
      if (typeof answer === 'object' && answer !== null) {
        return Object.entries(answer)
          .map(([optId, target]) => {
            const opt = q.options.find((o) => o.id === optId);
            const source = opt ? stripHtmlToText(opt.html) : optId;
            return `${source} → ${target || '(Empty)'}`;
          })
          .join('; ');
      }
      return String(answer);
    }

    case 'ordering':
    case 'ranking_priority':
    case 'timeline_placement': {
      if (Array.isArray(answer)) {
        return answer
          .map((optId, idx) => {
            const opt = q.options.find((o) => o.id === optId);
            const label = opt ? stripHtmlToText(opt.html) : optId;
            return `${idx + 1}. ${label}`;
          })
          .join(' → ');
      }
      return String(answer);
    }

    case 'categorization': {
      if (typeof answer === 'object' && answer !== null) {
        return Object.entries(answer)
          .map(([optId, bucket]) => {
            const opt = q.options.find((o) => o.id === optId);
            const label = opt ? stripHtmlToText(opt.html) : optId;
            return `${label} → [${bucket || 'None'}]`;
          })
          .join('; ');
      }
      return String(answer);
    }

    case 'matrix_single':
    case 'matrix_multi': {
      if (typeof answer === 'object' && answer !== null) {
        return Object.entries(answer)
          .map(([row, col]) => {
            const val = Array.isArray(col) ? col.join(', ') : col;
            return `${row}: ${val || '(Empty)'}`;
          })
          .join('; ');
      }
      return String(answer);
    }

    case 'unit_conversion': {
      if (typeof answer === 'object' && answer !== null) {
        return `${answer.value ?? ''} ${answer.unit ?? ''}`.trim() || '(No answer provided)';
      }
      return String(answer);
    }

    case 'fraction_ratio': {
      if (typeof answer === 'object' && answer !== null) {
        return `${answer.numerator ?? ''}/${answer.denominator ?? ''}`;
      }
      return String(answer);
    }

    case 'fill_blank':
    case 'cloze_dropdown':
    case 'word_bank': {
      if (Array.isArray(answer)) {
        return answer.map((a, i) => `[Blank ${i + 1}]: ${a || '(Empty)'}`).join('; ');
      }
      return String(answer);
    }

    case 'drawing_canvas': {
      if (typeof answer === 'string' && answer.startsWith('data:image')) {
        return '[Submitted Drawing / Sketch]';
      }
      return String(answer);
    }

    case 'file_upload': {
      if (typeof answer === 'object' && answer !== null) {
        return (answer as any).name || (answer as any).fileName || '[Uploaded File]';
      }
      if (typeof answer === 'string' && answer.startsWith('data:')) {
        return '[Uploaded File Data]';
      }
      return String(answer);
    }

    case 'audio_response': {
      return '[Submitted Audio Recording]';
    }

    case 'hotspot_image':
    case 'image_labeling': {
      if (typeof answer === 'object' && answer !== null && 'x' in answer && 'y' in answer) {
        return `Selected (${Math.round((answer as any).x)}%, ${Math.round((answer as any).y)}%)`;
      }
      return String(answer);
    }

    case 'case_study_multi': {
      if (typeof answer === 'object' && answer !== null) {
        return Object.entries(answer)
          .map(([k, v], i) => `Part ${i + 1}: ${v || '(Empty)'}`)
          .join('; ');
      }
      return String(answer);
    }

    default:
      if (typeof answer === 'object' && answer !== null) {
        return JSON.stringify(answer);
      }
      return String(answer);
  }
}

