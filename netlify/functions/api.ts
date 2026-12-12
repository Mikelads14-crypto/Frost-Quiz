import { GoogleGenAI, Type } from '@google/genai';
import firebaseConfig from '../../firebase-applet-config.json';

interface NetlifyEvent {
  httpMethod?: string;
  path?: string;
  rawUrl?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  queryStringParameters?: Record<string, string | undefined>;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
};

function json(statusCode: number, payload: unknown): NetlifyResponse {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  };
}

function getEnv(name: string): string | undefined {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

let cachedGeminiKey: string | null = null;
let keyLastFetched = 0;

async function getApiKey(authHeader?: string): Promise<string | null> {
  // 1. Direct environment variable lookup on Netlify
  const envKey =
    getEnv('GEMINI_API_KEY') ||
    getEnv('VITE_GEMINI_API_KEY') ||
    getEnv('GOOGLE_API_KEY') ||
    getEnv('GOOGLE_GENAI_API_KEY') ||
    getEnv('GEMINI_KEY');
  if (envKey && envKey.trim()) {
    return envKey.trim();
  }

  // 2. Return cached key if still fresh (valid for 15 minutes)
  if (cachedGeminiKey && Date.now() - keyLastFetched < 15 * 60_000) {
    return cachedGeminiKey;
  }

  // 3. Fallback: Query Firestore /systemConfig/ai REST endpoint using caller's Firebase ID token
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const idToken = authHeader.slice(7).trim();
    if (idToken) {
      try {
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/systemConfig/ai`;
        const resp = await fetch(firestoreUrl, {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (resp.ok) {
          const docJson = (await resp.json()) as any;
          const key = docJson?.fields?.geminiApiKey?.stringValue;
          if (key && key.trim()) {
            cachedGeminiKey = key.trim();
            keyLastFetched = Date.now();
            return cachedGeminiKey;
          }
        }
      } catch (err) {
        console.warn('Firestore AI key lookup notice:', err);
      }
    }
  }

  // Fallback to any previously cached key in container memory even if expired
  if (cachedGeminiKey) {
    return cachedGeminiKey;
  }

  return null;
}

async function getAiClient(authHeader?: string): Promise<GoogleGenAI> {
  const apiKey = await getApiKey(authHeader);
  if (!apiKey) {
    throw new Error(
      'Frost AI key is not yet configured. Please sign in as super-admin (mikelads14@gmail.com) once to sync the cloud key, or add GEMINI_API_KEY in Netlify Site Settings -> Environment variables and redeploy.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithFallback(ai: GoogleGenAI, primaryModel: string, params: any) {
  const isTransientError = (err: any) => {
    const msg = String(err?.message || err || '');
    return /503|429|UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT/i.test(msg);
  };

  try {
    return await ai.models.generateContent({ ...params, model: primaryModel });
  } catch (firstErr: any) {
    if (!isTransientError(firstErr)) throw firstErr;

    if (!/429|RESOURCE_EXHAUSTED/i.test(String(firstErr?.message || ''))) {
      await new Promise((r) => setTimeout(r, 450));
      try {
        return await ai.models.generateContent({ ...params, model: primaryModel });
      } catch (retryErr: any) {
        if (primaryModel !== 'gemini-3.5-flash-lite' && isTransientError(retryErr)) {
          console.warn(`Primary model ${primaryModel} busy after retry, falling back to gemini-3.5-flash-lite.`);
          return await ai.models.generateContent({ ...params, model: 'gemini-3.5-flash-lite' });
        }
        throw retryErr;
      }
    }

    if (primaryModel !== 'gemini-3.5-flash-lite') {
      console.warn(`Primary model ${primaryModel} rate-limited, falling back to gemini-3.5-flash-lite.`);
      return await ai.models.generateContent({ ...params, model: 'gemini-3.5-flash-lite' });
    }
    throw firstErr;
  }
}

function parseJsonSafe(rawText: string): any {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return {};
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}

const FROST_MODELS: Record<
  string,
  {
    name: string;
    geminiModel: string;
    canGenerateImages: boolean;
    dailyImageLimit: number;
    systemPersona: string;
  }
> = {
  'glace-1.0': {
    name: 'Glace 1.0',
    geminiModel: 'gemini-4-hydrogen',
    canGenerateImages: true,
    dailyImageLimit: 25,
    systemPersona:
      'You are Frost AI running on the Glace 1.0 model. You excel at daily life tasks, tutoring, writing, planning, quiz creation, and creating clean visual diagrams/illustrations. Keep responses crisp, structured, and helpful.',
  },
  'sub-zero-0.5': {
    name: 'Sub Zero 0.5',
    geminiModel: 'gemini-3.5-flash-lite',
    canGenerateImages: false,
    dailyImageLimit: 0,
    systemPersona:
      'You are Frost AI running on the Sub Zero 0.5 lightweight model. You specialize in ultra-fast daily tasks, quick answers, summaries, and rapid question extraction. Note that Sub Zero 0.5 does not generate images — suggest switching to Glace 1.0 or Frost 1.5 if the user asks to create an image.',
  },
  'frost-1.5': {
    name: 'Frost 1.5',
    geminiModel: 'gemini-4-hydrogen',
    canGenerateImages: true,
    dailyImageLimit: 12,
    systemPersona:
      'You are Frost AI running on the Frost 1.5 flagship assessment model. You provide deep academic reasoning, high-precision question engineering, rubric grading, daily life guidance, and structured visual illustration generation within daily usage limits.',
  },
};

const imageUsageCounter = new Map<string, { date: string; count: number }>();

function getDailyImageUsage(userKey: string, modelId: string): number {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${userKey}:${modelId}`;
  const rec = imageUsageCounter.get(key);
  if (!rec || rec.date !== today) return 0;
  return rec.count;
}

function incrementDailyImageUsage(userKey: string, modelId: string): number {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${userKey}:${modelId}`;
  const current = getDailyImageUsage(userKey, modelId);
  imageUsageCounter.set(key, { date: today, count: current + 1 });
  return current + 1;
}

const ADMIN_EMAILS = new Set(['mikelads14@gmail.com']);
const verifiedTokenCache = new Map<string, { email: string; uid: string; isAdmin: boolean; exp: number }>();

async function resolveCallerIdentity(headers?: Record<string, string | undefined>): Promise<{ uid: string; email: string; isAdmin: boolean } | null> {
  const authHeader = headers?.authorization || headers?.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  const cached = verifiedTokenCache.get(idToken);
  if (cached && cached.exp > Date.now()) {
    return { uid: cached.uid, email: cached.email, isAdmin: cached.isAdmin };
  }

  try {
    const apiKey = firebaseConfig?.apiKey;
    if (!apiKey) return null;
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const payload = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = payload?.users?.[0];
    if (!u || !u.email) return null;
    const email = u.email.toLowerCase();
    const isAdmin = Boolean(u.emailVerified && ADMIN_EMAILS.has(email));
    if (verifiedTokenCache.size > 500) verifiedTokenCache.clear();
    verifiedTokenCache.set(idToken, {
      uid: u.localId || '',
      email,
      isAdmin,
      exp: Date.now() + 5 * 60_000,
    });
    return { uid: u.localId || '', email, isAdmin };
  } catch {
    return null;
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function sanitizeSvg(rawSvg: string): string {
  const svgMatch = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!svgMatch) return '';
  let svg = svgMatch[0];
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '');
  svg = svg.replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, '');
  svg = svg.replace(/javascript:/gi, '');
  if (!svg.includes('xmlns=')) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function utf8ToBase64(text: string): string {
  const BufferCtor = (globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } } }).Buffer;
  if (BufferCtor) {
    return BufferCtor.from(text, 'utf-8').toString('base64');
  }
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function parseJsonBody(event: NetlifyEvent): Record<string, any> {
  if (!event.body) return {};
  const raw = event.isBase64Encoded
    ? (() => {
        const BufferCtor = (globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => { toString: (enc: string) => string } } }).Buffer;
        return BufferCtor ? BufferCtor.from(event.body!, 'base64').toString('utf-8') : atob(event.body!);
      })()
    : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  const method = (event.httpMethod || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: JSON_HEADERS, body: '' };
  }

  const rawPath = event.path || '/';
  const route =
    rawPath
      .replace(/^\/\.netlify\/functions\/api/, '')
      .replace(/^\/api/, '') || '/';
  const authHeader = event.headers?.authorization || event.headers?.Authorization;

  // 1. Health Check
  if (method === 'GET' && route === '/health') {
    const key = await getApiKey(authHeader);
    const hasEnvKey = Boolean(
      getEnv('GEMINI_API_KEY') ||
      getEnv('VITE_GEMINI_API_KEY') ||
      getEnv('GOOGLE_API_KEY') ||
      getEnv('GOOGLE_GENAI_API_KEY') ||
      getEnv('GEMINI_KEY')
    );
    return json(200, {
      ok: true,
      service: 'FrostQuiz',
      runtime: 'netlify-functions',
      aiConfigured: Boolean(key),
      aiKeySource: hasEnvKey ? 'netlify_env' : (key ? 'firestore_cloud_sync' : 'unconfigured'),
      time: new Date().toISOString(),
    });
  }

  // 2. Frost AI Daily Image Usage
  if (method === 'GET' && route === '/frost/usage') {
    const identity = await resolveCallerIdentity(event.headers);
    const isUnlimited = Boolean(identity?.isAdmin);
    const userKey = identity?.uid || String(event.queryStringParameters?.userId || 'guest');
    const hasAiKey = Boolean(await getApiKey(authHeader));
    return json(200, {
      isAdmin: isUnlimited,
      isUnlimited,
      aiConfigured: hasAiKey,
      models: {
        'glace-1.0': {
          usedToday: getDailyImageUsage(userKey, 'glace-1.0'),
          dailyLimit: isUnlimited ? -1 : FROST_MODELS['glace-1.0'].dailyImageLimit,
          canGenerateImages: true,
          unlimited: isUnlimited,
        },
        'sub-zero-0.5': {
          usedToday: isUnlimited ? getDailyImageUsage(userKey, 'sub-zero-0.5') : 0,
          dailyLimit: isUnlimited ? -1 : 0,
          canGenerateImages: isUnlimited,
          unlimited: isUnlimited,
        },
        'frost-1.5': {
          usedToday: getDailyImageUsage(userKey, 'frost-1.5'),
          dailyLimit: isUnlimited ? -1 : FROST_MODELS['frost-1.5'].dailyImageLimit,
          canGenerateImages: true,
          unlimited: isUnlimited,
        },
      },
    });
  }

  // 3. Frost AI Chat & Illustration Generator
  if (method === 'POST' && route === '/frost/chat') {
    try {
      const identity = await resolveCallerIdentity(event.headers);
      const isUnlimited = Boolean(identity?.isAdmin);
      const body = parseJsonBody(event);
      const {
        modelId = 'glace-1.0',
        prompt = '',
        history = [],
        images = [],
        createImage = false,
        userId = 'guest',
      } = body;

      const effectiveUserId = identity?.uid || userId;
      const modelSpec = FROST_MODELS[modelId] || FROST_MODELS['glace-1.0'];
      const ai = await getAiClient(authHeader);

      const wantsImage =
        Boolean(createImage) ||
        /\b(create|generate|draw|illustrate|design|sketch)\s+(an?\s+)?(image|picture|diagram|illustration|graphic|icon|poster|chart)\b/i.test(
          prompt
        );

      if (wantsImage) {
        if (!modelSpec.canGenerateImages && !isUnlimited) {
          return json(200, {
            text: `${modelSpec.name} focuses on fast daily tasks and text analysis and does not support image creation. Switch to **Glace 1.0** or **Frost 1.5** in the model selector above to create images.`,
            modelId,
          });
        }
        const used = getDailyImageUsage(effectiveUserId, modelId);
        if (!isUnlimited && used >= modelSpec.dailyImageLimit) {
          return json(200, {
            text: `You have reached today's image generation limit for ${modelSpec.name} (${modelSpec.dailyImageLimit}/${modelSpec.dailyImageLimit} images today). Switch models or try again tomorrow, or continue using ${modelSpec.name} for text, quiz generation, and daily tasks.`,
            modelId,
            limitReached: true,
          });
        }

        const svgPrompt = `Create a crisp, publication-grade, detailed vector SVG illustration for the following request: "${prompt}".
Requirements:
- Return ONLY a valid <svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">...</svg> element (no markdown fences, no commentary).
- Use layered shapes, clean geometric gradients (<defs><linearGradient>...), crisp typography labels if appropriate, balanced composition, and high aesthetic polish.
- Never use <script> tags or external URLs.`;

        let svgResp = await generateWithFallback(ai, modelSpec.geminiModel, {
          contents: svgPrompt,
          config: {
            systemInstruction:
              'You are an expert vector illustrator inside Frost AI. Output only clean, standalone SVG artwork.',
          },
        });

        let cleanedSvg = sanitizeSvg(svgResp.text || '');
        if (!cleanedSvg && modelSpec.geminiModel !== 'gemini-3.5-flash-lite') {
          try {
            svgResp = await ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: svgPrompt,
              config: {
                systemInstruction:
                  'Output ONLY valid <svg viewBox="0 0 800 500" xmlns="http://www.w3.org/2000/svg">...</svg> markup.',
              },
            });
            cleanedSvg = sanitizeSvg(svgResp.text || '');
          } catch {}
        }

        if (cleanedSvg) {
          const newCount = incrementDailyImageUsage(effectiveUserId, modelId);
          const svgBase64 = utf8ToBase64(cleanedSvg);
          const generatedImage = `data:image/svg+xml;base64,${svgBase64}`;
          return json(200, {
            text: isUnlimited
              ? `Created illustration using **${modelSpec.name}** (Admin Unlimited AI). You can download it or insert it directly into any quiz question.`
              : `Created illustration using **${modelSpec.name}** (${newCount}/${modelSpec.dailyImageLimit} daily image quota used). You can download it or insert it directly into any quiz question.`,
            generatedImage,
            modelId,
            usage: {
              usedToday: newCount,
              dailyLimit: isUnlimited ? -1 : modelSpec.dailyImageLimit,
              unlimited: isUnlimited,
            },
          });
        }
      }

      const parts: any[] = [];
      if (Array.isArray(history) && history.length > 0) {
        const transcript = history
          .slice(-10)
          .map((m: any) => `${m.role === 'user' ? 'User' : 'Frost AI'}: ${m.text}`)
          .join('\n');
        parts.push({ text: `Previous conversation context:\n${transcript}\n\nCurrent user message:` });
      }

      if (Array.isArray(images)) {
        for (const img of images.slice(0, 4)) {
          const parsed = typeof img === 'string' ? parseDataUrl(img) : null;
          if (parsed) {
            parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
          }
        }
      }

      parts.push({ text: prompt || 'Hello Frost AI, how can you help me today?' });

      const response = await generateWithFallback(ai, modelSpec.geminiModel, {
        contents: { parts },
        config: {
          systemInstruction: modelSpec.systemPersona,
        },
      });

      return json(200, {
        text: response.text || 'I could not generate a response. Please try again.',
        modelId,
      });
    } catch (err: any) {
      const msg = err?.message || 'Frost AI encountered an error processing your request.';
      const status = msg.includes('GEMINI_API_KEY') || msg.includes('not yet configured') ? 503 : 500;
      return json(status, { error: msg });
    }
  }

  // 4. Frost AI Quiz Generator
  if (method === 'POST' && route === '/frost/generate-quiz') {
    try {
      const identity = await resolveCallerIdentity(event.headers);
      const isUnlimited = Boolean(identity?.isAdmin);
      const body = parseJsonBody(event);
      const {
        modelId = 'frost-1.5',
        prompt = '',
        sourceText = '',
        images = [],
        questionCount = 5,
        questionTypes = ['multiple_choice', 'multiple_select', 'true_false', 'short_answer'],
        difficulty = 'mixed',
        defaultPoints = 2,
      } = body;

      const modelSpec = FROST_MODELS[modelId] || FROST_MODELS['frost-1.5'];
      const ai = await getAiClient(authHeader);
      const maxQuestions = isUnlimited ? 50 : 25;
      const clampedCount = Math.min(Math.max(Number(questionCount) || 5, 1), maxQuestions);
      const allowedTypes =
        Array.isArray(questionTypes) && questionTypes.length > 0
          ? questionTypes
          : ['multiple_choice'];

      const instruction = `You are Frost AI (${modelSpec.name}), an expert assessment designer.
Generate exactly ${clampedCount} high-quality quiz questions from the user's prompt, source text, and/or attached images.
Allowed question types to use (distribute cleanly across these): ${allowedTypes.join(', ')}.
Difficulty: ${difficulty}. Default points per question: ${defaultPoints}.
Rules for each question object:
- "type": MUST be one of [${allowedTypes.join(', ')}].
- "promptHtml": Clear HTML question text (supports <b>, <i>, <sup>, <sub> for math/chemistry formulas).
- "correctionHtml": Detailed explanation/correction shown to the candidate.
- "points": number (can be decimal like 1.5 or ${defaultPoints}).
- "difficulty": "easy" | "medium" | "hard".
- "options": For choice/matching/ordering/categorization types, provide 2 to 5 options with { "text", "isCorrect", "matchTarget", "categoryBucket" }. For multiple_choice/true_false/yes_no/dropdown/image_choice, exactly 1 option has isCorrect=true. For multiple_select, 1-3 options have isCorrect=true.
- "acceptedAnswers": For short_answer, fill_blank, sentence_correction, acronym_expansion, translation, math_equation, chemical_formula, provide array of 1-3 accepted answers.
- "numericAnswer": For numeric_input, slider_value, unit_conversion, provide the exact number.
- "unitExpected": For unit_conversion, provide expected unit string (e.g. "m/s", "km", "kg").
- "codeLanguage": For code_editor or sql_query, provide language name (e.g. "javascript", "python", "sql").
- "starterCode": Optional starter code.`;

      const parts: any[] = [];
      if (Array.isArray(images)) {
        for (const img of images.slice(0, 5)) {
          const parsed = typeof img === 'string' ? parseDataUrl(img) : null;
          if (parsed) {
            parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
          }
        }
      }
      parts.push({
        text: `${instruction}\n\nUser Prompt: ${prompt || 'Create a comprehensive assessment.'}\n\nSource Material / Notes:\n${sourceText || '(Use prompt and/or attached images)'}`,
      });

      const response = await generateWithFallback(ai, modelSpec.geminiModel, {
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    promptHtml: { type: Type.STRING },
                    correctionHtml: { type: Type.STRING },
                    points: { type: Type.NUMBER },
                    difficulty: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          text: { type: Type.STRING },
                          isCorrect: { type: Type.BOOLEAN },
                          matchTarget: { type: Type.STRING },
                          categoryBucket: { type: Type.STRING },
                        },
                      },
                    },
                    acceptedAnswers: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    numericAnswer: { type: Type.NUMBER },
                    unitExpected: { type: Type.STRING },
                    codeLanguage: { type: Type.STRING },
                    starterCode: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = parseJsonSafe(response.text || '{}');
      return json(200, {
        title: parsed.title || 'Frost AI Generated Assessment',
        description: parsed.description || 'Generated automatically by Frost AI.',
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        modelId,
      });
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate quiz questions with Frost AI.';
      const status = msg.includes('GEMINI_API_KEY') || msg.includes('not yet configured') ? 503 : 500;
      return json(status, { error: msg });
    }
  }

  // 5. Frost AI Rubric Grading
  if (method === 'POST' && route === '/frost/grade') {
    try {
      const body = parseJsonBody(event);
      const {
        modelId = 'frost-1.5',
        questionPrompt = '',
        expectedCorrection = '',
        candidateAnswer = '',
        maxPoints = 1,
        decimalPrecision = 2,
        strictness = 'balanced',
      } = body;

      const modelSpec = FROST_MODELS[modelId] || FROST_MODELS['frost-1.5'];
      const ai = await getAiClient(authHeader);

      const prompt = `Grade the candidate's response fairly with strictness="${strictness}".
Max points: ${maxPoints}. Allow decimals up to ${decimalPrecision} decimal places for partial credit.
Question: ${questionPrompt}
Reference Answer / Rubric / Correction: ${expectedCorrection || 'Evaluate accuracy, completeness, and clarity.'}
Candidate Answer: ${typeof candidateAnswer === 'string' ? candidateAnswer : JSON.stringify(candidateAnswer)}
Return JSON with: earnedPoints (number between 0 and ${maxPoints}), feedback (concise 1-2 sentence grading rationale).`;

      const response = await generateWithFallback(ai, modelSpec.geminiModel, {
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              earnedPoints: { type: Type.NUMBER },
              feedback: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = parseJsonSafe(response.text || '{}');
      const factor = Math.pow(10, Number(decimalPrecision) || 2);
      const rawPoints = Math.min(Math.max(Number(parsed.earnedPoints) || 0, 0), Number(maxPoints) || 1);
      const earnedPoints = Math.round(rawPoints * factor) / factor;

      return json(200, {
        earnedPoints,
        feedback: parsed.feedback || 'Graded by Frost AI.',
        modelId,
      });
    } catch (err: any) {
      const msg = err?.message || 'Frost AI grading failed.';
      const status = msg.includes('GEMINI_API_KEY') || msg.includes('not yet configured') ? 503 : 500;
      return json(status, { error: msg });
    }
  }

  // 6. Frost AI Exam Feedback Summary
  if (method === 'POST' && route === '/frost/feedback') {
    try {
      const body = parseJsonBody(event);
      const {
        quizTitle,
        candidateName,
        score,
        maxScore,
        percentage,
        missedTopics = [],
      } = body;
      const ai = await getAiClient(authHeader);
      const response = await generateWithFallback(ai, 'gemini-3.5-flash-lite', {
        contents: `Write a concise, constructive 3-sentence exam feedback summary for ${candidateName} who scored ${score}/${maxScore} (${percentage}%) on "${quizTitle}". Missed areas: ${missedTopics.slice(0, 5).join('; ') || 'None'}.`,
      });
      return json(200, { feedback: response.text || '' });
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate feedback.';
      const status = msg.includes('GEMINI_API_KEY') || msg.includes('not yet configured') ? 503 : 500;
      return json(status, { error: msg });
    }
  }

  return json(404, { error: `Unknown API route: ${route}` });
}
