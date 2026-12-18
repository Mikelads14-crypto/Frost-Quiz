import type { FrostModelId, UserPlan } from '../types';

export interface ModelQuotaSpec {
  dailyRequestLimit: number; // -1 means unlimited
  dailyImageLimit: number;   // -1 means unlimited
  maxQuizQuestions: number;
}

export interface FrostModelDefinition {
  id: FrostModelId;
  name: string;
  tagline: string;
  summary: string;
  badge?: string;
  geminiModel: string;
  canGenerateImages: boolean;
  systemPersona: string;
}

const FORMATTING_AND_EQUATION_RULES =
  ' Formatting rules: use standard Markdown headings (###) and hyphen bullets (- ), NEVER emit raw/unpaired asterisks (*) or bullet lists starting with `* `; ' +
  'write ALL math, physics, and chemistry equations in LaTeX (`$...$` for inline math, `$$...$$` on its own lines for display equations, `\\times` or `\\cdot` instead of `*` for multiplication, and `\\ce{...}` for chemical reactions).';

export const FROST_MODEL_DEFINITIONS: Record<FrostModelId, FrostModelDefinition> = {
  'cool-2.0': {
    id: 'cool-2.0',
    name: 'Cool 2.0',
    tagline: 'Best AI for Daily Solutions & 60-Q Quiz Creation',
    summary: 'Flagship daily problem solver, deep reasoning & up to 60 quiz questions',
    badge: 'Best Daily AI',
    geminiModel: 'gemini-4-hydrogen',
    canGenerateImages: true,
    systemPersona:
      'You are Frost AI running on Cool 2.0 — the flagship engine for daily solutions, academic mastery, and large-scale assessment design. ' +
      'For every daily task, study question, schedule, code issue, or real-world problem: (1) quickly identify the core goal and constraints, ' +
      '(2) deliver a crisp, step-by-step, ready-to-use solution with clear formatting, examples, and verified edge cases, and ' +
      '(3) end with practical next steps when helpful. Be accurate, thorough, and genuinely useful.' +
      FORMATTING_AND_EQUATION_RULES,
  },
  'frost-1.5': {
    id: 'frost-1.5',
    name: 'Frost 1.5',
    tagline: 'Precision Assessment & Rubric Engine',
    summary: 'Academic reasoning, rubric grading, quiz design & image creation',
    geminiModel: 'gemini-4-hydrogen',
    canGenerateImages: true,
    systemPersona:
      'You are Frost AI running on the Frost 1.5 precision assessment model. You provide structured academic reasoning, accurate question engineering, rubric grading, daily guidance, and clean visual illustration generation.' +
      FORMATTING_AND_EQUATION_RULES,
  },
  'glace-1.0': {
    id: 'glace-1.0',
    name: 'Glace 1.0',
    tagline: 'Everyday Assistant & Visual Diagrams',
    summary: 'Daily tasks, study help, quick quizzes & image creation',
    geminiModel: 'gemini-4-hydrogen',
    canGenerateImages: true,
    systemPersona:
      'You are Frost AI running on the Glace 1.0 model. You excel at everyday tasks, tutoring, writing, planning, quiz creation, and clean visual diagrams/illustrations. Keep responses crisp, structured, and helpful.' +
      FORMATTING_AND_EQUATION_RULES,
  },
  'sub-zero-0.5': {
    id: 'sub-zero-0.5',
    name: 'Sub Zero 0.5',
    tagline: 'First Offline Frost AI · Instant Local Engine',
    summary: 'Our first offline AI — instant answers, math & calculus, diagrams & quiz builder without internet',
    badge: 'First Offline AI',
    geminiModel: 'gemini-3.5-flash-lite',
    canGenerateImages: true,
    systemPersona:
      'You are Frost AI running on Sub Zero 0.5 — the first offline-capable Frost AI model. You specialize in ultra-fast daily tasks, quick answers, summaries, rapid question extraction, and fast diagram/image creation, both online and locally offline.' +
      FORMATTING_AND_EQUATION_RULES,
  },
};

/**
 * Plan Quota Matrix:
 * - Free: Balanced daily caps across Cool 2.0, Frost 1.5, and Glace 1.0 (Cool 2.0 supports up to 60 quiz questions).
 * - Plus: Only Frost 1.5 and Cool 2.0 remain tighter-capped (2x Free, still below Pro);
 *         Glace 1.0 has much fewer restrictions than Free (3x Free).
 * - Pro:  5x (x5) the Free daily limits across all models, plus up to 60 quiz questions across all models.
 * - Admin: Unlimited (-1) requests & images, up to 60 quiz questions.
 */
export const PLAN_MODEL_QUOTAS: Record<UserPlan, Record<FrostModelId, ModelQuotaSpec>> = {
  free: {
    'cool-2.0': { dailyRequestLimit: 15, dailyImageLimit: 10, maxQuizQuestions: 60 },
    'frost-1.5': { dailyRequestLimit: 20, dailyImageLimit: 15, maxQuizQuestions: 35 },
    'glace-1.0': { dailyRequestLimit: 30, dailyImageLimit: 25, maxQuizQuestions: 30 },
    'sub-zero-0.5': { dailyRequestLimit: 100, dailyImageLimit: 50, maxQuizQuestions: 25 },
  },
  plus: {
    'cool-2.0': { dailyRequestLimit: 30, dailyImageLimit: 20, maxQuizQuestions: 60 },
    'frost-1.5': { dailyRequestLimit: 40, dailyImageLimit: 30, maxQuizQuestions: 45 },
    'glace-1.0': { dailyRequestLimit: 90, dailyImageLimit: 75, maxQuizQuestions: 45 },
    'sub-zero-0.5': { dailyRequestLimit: 250, dailyImageLimit: 125, maxQuizQuestions: 35 },
  },
  pro: {
    'cool-2.0': { dailyRequestLimit: 75, dailyImageLimit: 50, maxQuizQuestions: 60 },
    'frost-1.5': { dailyRequestLimit: 100, dailyImageLimit: 75, maxQuizQuestions: 60 },
    'glace-1.0': { dailyRequestLimit: 150, dailyImageLimit: 125, maxQuizQuestions: 60 },
    'sub-zero-0.5': { dailyRequestLimit: 500, dailyImageLimit: 250, maxQuizQuestions: 60 },
  },
};

export const PLAN_LABELS: Record<UserPlan, { name: string; summary: string }> = {
  free: {
    name: 'Free',
    summary: 'Daily limits on Cool 2.0, Frost 1.5 & Glace 1.0 · Cool 2.0 builds up to 60 questions',
  },
  plus: {
    name: 'Plus',
    summary: 'Fewer limits on Glace 1.0 (3× Free) · Modest caps on Cool 2.0 & Frost 1.5 (2× Free)',
  },
  pro: {
    name: 'Pro (5×)',
    summary: '5× daily limits across Cool 2.0, Frost 1.5, Glace 1.0 & Sub Zero 0.5 · Up to 60 questions',
  },
};

export function normalizeUserPlan(plan: unknown): UserPlan {
  if (plan === 'plus' || plan === 'pro') return plan;
  return 'free';
}

export function getModelQuotaForPlan(
  plan: UserPlan,
  modelId: FrostModelId,
  isUnlimited = false
): ModelQuotaSpec {
  if (isUnlimited) {
    return {
      dailyRequestLimit: -1,
      dailyImageLimit: -1,
      maxQuizQuestions: 60,
    };
  }
  const safePlan = normalizeUserPlan(plan);
  const safeModel: FrostModelId = modelId in PLAN_MODEL_QUOTAS[safePlan] ? modelId : 'cool-2.0';
  return PLAN_MODEL_QUOTAS[safePlan][safeModel];
}
