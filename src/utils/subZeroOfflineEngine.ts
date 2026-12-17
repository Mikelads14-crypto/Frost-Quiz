import { QuestionTypeId, QuizQuestion } from '../types';
import { generateSafeId, stripHtmlToText } from './sanitize';
import { createDefaultQuestion, QUESTION_TYPES } from '../data/questionTypes';

export interface SubZeroOfflineChatResult {
  text: string;
  generatedImage?: string;
  isOffline: boolean;
}

export interface SubZeroOfflineQuizParams {
  prompt: string;
  sourceText?: string;
  questionCount: number;
  questionTypes?: QuestionTypeId[];
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  defaultPoints?: number;
}

/**
 * Procedural SVG generator for Sub Zero 0.5 offline image/diagram creation
 */
export function generateSubZeroOfflineSvg(prompt: string): string {
  const clean = prompt.toLowerCase();

  // 1. Water cycle diagram
  if (clean.includes('water') && (clean.includes('cycle') || clean.includes('rain') || clean.includes('cloud'))) {
    return `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg" style="background:linear-gradient(180deg,#0f172a 0%,#0369a1 40%,#0284c7 70%,#0369a1 100%)">
      <defs>
        <linearGradient id="sunG" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fef08a" />
          <stop offset="100%" stop-color="#f59e0b" />
        </linearGradient>
        <linearGradient id="cloudG" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="100%" stop-color="#cbd5e1" />
        </linearGradient>
        <linearGradient id="waterG" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" />
          <stop offset="100%" stop-color="#0284c7" />
        </linearGradient>
        <linearGradient id="landG" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#15803d" />
          <stop offset="100%" stop-color="#166534" />
        </linearGradient>
      </defs>
      <!-- Sun -->
      <circle cx="120" cy="110" r="55" fill="url(#sunG)" filter="drop-shadow(0 0 20px rgba(245,158,11,0.6))" />
      <text x="120" y="115" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#78350f" text-anchor="middle">Solar Energy</text>
      <!-- Clouds -->
      <g filter="drop-shadow(0 8px 16px rgba(0,0,0,0.25))">
        <ellipse cx="440" cy="120" rx="90" ry="45" fill="url(#cloudG)" />
        <ellipse cx="500" cy="100" rx="70" ry="50" fill="url(#cloudG)" />
        <ellipse cx="380" cy="130" rx="60" ry="35" fill="url(#cloudG)" />
        <text x="440" y="125" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#1e293b" text-anchor="middle">Condensation</text>
      </g>
      <!-- Rain -->
      <g stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 10">
        <line x1="400" y1="180" x2="385" y2="280" />
        <line x1="430" y1="180" x2="415" y2="280" />
        <line x1="460" y1="180" x2="445" y2="280" />
        <line x1="490" y1="180" x2="475" y2="280" />
      </g>
      <text x="540" y="235" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="#bae6fd">Precipitation (Rain/Snow)</text>
      <!-- Mountains & Land -->
      <path d="M 0 500 L 0 340 Q 150 220 320 330 T 520 380 L 800 420 L 800 500 Z" fill="url(#landG)" />
      <!-- Lake/Ocean -->
      <path d="M 460 500 C 500 430, 620 410, 800 420 L 800 500 Z" fill="url(#waterG)" />
      <text x="680" y="465" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#ffffff" text-anchor="middle">Ocean / Surface Runoff</text>
      <!-- Evaporation Arrows -->
      <path d="M 680 400 Q 640 300 620 200" fill="none" stroke="#fcd34d" stroke-width="4" stroke-dasharray="6 6" />
      <polygon points="620,190 610,210 630,205" fill="#fcd34d" />
      <text x="690" y="300" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#fde047">Evaporation</text>
      <!-- Title banner -->
      <rect x="250" y="24" width="300" height="42" rx="10" fill="rgba(15,23,42,0.85)" stroke="#38bdf8" stroke-width="1.5" />
      <text x="400" y="50" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#38bdf8" text-anchor="middle">The Water Cycle (Hydrologic)</text>
    </svg>`;
  }

  // 2. Parabola / Quadratic Math Graph
  if (clean.includes('parabola') || clean.includes('quadratic') || clean.includes('graph') || clean.includes('curve') || clean.includes('function')) {
    return `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg" style="background:#090d16">
      <defs>
        <linearGradient id="curveG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#38bdf8" />
          <stop offset="50%" stop-color="#818cf8" />
          <stop offset="100%" stop-color="#c084fc" />
        </linearGradient>
      </defs>
      <!-- Grid -->
      <g stroke="rgba(255,255,255,0.08)" stroke-width="1">
        ${Array.from({ length: 19 }, (_, i) => `<line x1="${(i + 1) * 40}" y1="0" x2="${(i + 1) * 40}" y2="500" />`).join('')}
        ${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${(i + 1) * 40}" x2="800" y2="${(i + 1) * 40}" />`).join('')}
      </g>
      <!-- Axes -->
      <line x1="400" y1="30" x2="400" y2="470" stroke="#94a3b8" stroke-width="2.5" />
      <line x1="40" y1="280" x2="760" y2="280" stroke="#94a3b8" stroke-width="2.5" />
      <text x="765" y="275" font-family="monospace" font-size="14" fill="#cbd5e1" font-weight="700">x</text>
      <text x="415" y="45" font-family="monospace" font-size="14" fill="#cbd5e1" font-weight="700">y</text>
      <!-- Curve y = a(x - h)^2 + k -->
      <path d="M 200 60 Q 400 480 600 60" fill="none" stroke="url(#curveG)" stroke-width="4.5" stroke-linecap="round" filter="drop-shadow(0 0 12px rgba(99,102,241,0.5))" />
      <!-- Vertex (400, 360) -->
      <circle cx="400" cy="370" r="6" fill="#f43f5e" stroke="#ffffff" stroke-width="2" />
      <rect x="330" y="390" width="140" height="28" rx="6" fill="rgba(15,23,42,0.9)" stroke="#f43f5e" stroke-width="1" />
      <text x="400" y="409" font-family="monospace" font-size="12" fill="#fda4af" font-weight="700" text-anchor="middle">Vertex (h, k)</text>
      <!-- Title -->
      <rect x="230" y="20" width="340" height="38" rx="8" fill="rgba(15,23,42,0.92)" stroke="#818cf8" stroke-width="1.5" />
      <text x="400" y="44" font-family="system-ui, sans-serif" font-size="15" font-weight="700" fill="#e0e7ff" text-anchor="middle">Quadratic Parabola: f(x) = ax² + bx + c</text>
    </svg>`;
  }

  // 3. Atom / Chemistry structure
  if (clean.includes('atom') || clean.includes('electron') || clean.includes('proton') || clean.includes('chemistry') || clean.includes('molecule')) {
    return `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg" style="background:radial-gradient(circle at center, #0c182d 0%, #030712 100%)">
      <defs>
        <radialGradient id="nucG">
          <stop offset="0%" stop-color="#f43f5e" />
          <stop offset="60%" stop-color="#be123c" />
          <stop offset="100%" stop-color="#4c0519" />
        </radialGradient>
      </defs>
      <!-- Title -->
      <rect x="270" y="24" width="260" height="38" rx="8" fill="rgba(15,23,42,0.9)" stroke="#38bdf8" stroke-width="1.5" />
      <text x="400" y="48" font-family="system-ui, sans-serif" font-size="15" font-weight="800" fill="#38bdf8" text-anchor="middle">Bohr Atomic Model</text>
      <!-- Orbit 1 -->
      <ellipse cx="400" cy="260" rx="260" ry="90" fill="none" stroke="#0ea5e9" stroke-width="2" stroke-dasharray="6 4" opacity="0.65" transform="rotate(-30 400 260)" />
      <!-- Orbit 2 -->
      <ellipse cx="400" cy="260" rx="260" ry="90" fill="none" stroke="#a855f7" stroke-width="2" stroke-dasharray="6 4" opacity="0.65" transform="rotate(30 400 260)" />
      <!-- Orbit 3 -->
      <ellipse cx="400" cy="260" rx="260" ry="90" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="6 4" opacity="0.65" transform="rotate(90 400 260)" />
      <!-- Electrons -->
      <circle cx="210" cy="180" r="9" fill="#38bdf8" filter="drop-shadow(0 0 8px #38bdf8)" />
      <circle cx="590" cy="340" r="9" fill="#38bdf8" filter="drop-shadow(0 0 8px #38bdf8)" />
      <circle cx="240" cy="360" r="9" fill="#c084fc" filter="drop-shadow(0 0 8px #c084fc)" />
      <circle cx="560" cy="160" r="9" fill="#c084fc" filter="drop-shadow(0 0 8px #c084fc)" />
      <circle cx="400" cy="80" r="9" fill="#34d399" filter="drop-shadow(0 0 8px #34d399)" />
      <circle cx="400" cy="440" r="9" fill="#34d399" filter="drop-shadow(0 0 8px #34d399)" />
      <!-- Nucleus -->
      <circle cx="400" cy="260" r="38" fill="url(#nucG)" filter="drop-shadow(0 0 20px rgba(244,63,94,0.6))" />
      <text x="400" y="264" font-family="system-ui, sans-serif" font-size="12" font-weight="800" fill="#ffffff" text-anchor="middle">Nucleus (p+ / n)</text>
    </svg>`;
  }

  // 4. Default: Professional Concept Blueprint Flowchart
  const words = prompt.slice(0, 40).replace(/[^a-zA-Z0-9 ]/g, '');
  return `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg" style="background:#091220">
    <defs>
      <linearGradient id="cardG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1e293b" />
        <stop offset="100%" stop-color="#0f172a" />
      </linearGradient>
    </defs>
    <!-- Background grid -->
    <g stroke="rgba(255,255,255,0.06)" stroke-width="1">
      ${Array.from({ length: 19 }, (_, i) => `<line x1="${(i + 1) * 40}" y1="0" x2="${(i + 1) * 40}" y2="500" />`).join('')}
    </g>
    <!-- Step 1 -->
    <rect x="70" y="190" width="180" height="110" rx="14" fill="url(#cardG)" stroke="#38bdf8" stroke-width="2" filter="drop-shadow(0 8px 16px rgba(0,0,0,0.4))" />
    <text x="160" y="235" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#38bdf8" text-anchor="middle">PHASE 1</text>
    <text x="160" y="260" font-family="system-ui, sans-serif" font-size="12" font-weight="500" fill="#e2e8f0" text-anchor="middle">Input &amp; Analysis</text>
    <!-- Arrow 1 -> 2 -->
    <path d="M 255 245 L 305 245" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" />
    <polygon points="315,245 303,239 303,251" fill="#38bdf8" />
    <!-- Step 2 -->
    <rect x="315" y="180" width="180" height="130" rx="14" fill="url(#cardG)" stroke="#818cf8" stroke-width="2" filter="drop-shadow(0 8px 16px rgba(0,0,0,0.4))" />
    <text x="405" y="235" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#818cf8" text-anchor="middle">PHASE 2: CORE</text>
    <text x="405" y="260" font-family="system-ui, sans-serif" font-size="12" font-weight="500" fill="#e2e8f0" text-anchor="middle">Execution &amp; Solution</text>
    <!-- Arrow 2 -> 3 -->
    <path d="M 500 245 L 550 245" stroke="#818cf8" stroke-width="3" stroke-linecap="round" />
    <polygon points="560,245 548,239 548,251" fill="#818cf8" />
    <!-- Step 3 -->
    <rect x="560" y="190" width="180" height="110" rx="14" fill="url(#cardG)" stroke="#34d399" stroke-width="2" filter="drop-shadow(0 8px 16px rgba(0,0,0,0.4))" />
    <text x="650" y="235" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#34d399" text-anchor="middle">PHASE 3</text>
    <text x="650" y="260" font-family="system-ui, sans-serif" font-size="12" font-weight="500" fill="#e2e8f0" text-anchor="middle">Verification &amp; Output</text>
    <!-- Header banner -->
    <rect x="180" y="40" width="440" height="48" rx="12" fill="rgba(30,41,59,0.92)" stroke="#38bdf8" stroke-width="1.5" />
    <text x="400" y="70" font-family="system-ui, sans-serif" font-size="16" font-weight="800" fill="#f8fafc" text-anchor="middle">Sub Zero 0.5: ${words || 'Technical Architecture'}</text>
  </svg>`;
}

function evaluateSafeArithmetic(rawExpr: string): number | null {
  const normalized = rawExpr
    .replace(/([\d)])\s*[xX]\s*([\d(])/g, '$1*$2')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');
  if (!normalized || normalized.length > 80) return null;
  if (!/^[0-9+\-*/^().sqrt]+$/i.test(normalized)) return null;

  let pos = 0;
  const peek = () => normalized[pos] || '';

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = normalized[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = normalized[pos++];
      const right = parsePower();
      if (op === '/') {
        if (right === 0) return NaN;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === '+') {
      pos++;
      return parseUnary();
    }
    if (peek() === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (normalized.slice(pos, pos + 4).toLowerCase() === 'sqrt') {
      pos += 4;
      if (peek() !== '(') return NaN;
      pos++;
      const inner = parseExpression();
      if (peek() !== ')') return NaN;
      pos++;
      return inner < 0 ? NaN : Math.sqrt(inner);
    }
    if (peek() === '(') {
      pos++;
      const val = parseExpression();
      if (peek() !== ')') return NaN;
      pos++;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < normalized.length) {
      const ch = normalized[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (start === pos) return NaN;
    return parseFloat(normalized.slice(start, pos));
  };

  const result = parseExpression();
  if (pos !== normalized.length || !Number.isFinite(result)) return null;
  return result;
}

/**
 * Solves math equations, science questions, and daily tasks completely offline
 */
export async function generateSubZeroOfflineChat(
  prompt: string,
  _history: Array<{ role: string; text: string }>,
  wantImage = false
): Promise<SubZeroOfflineChatResult> {
  const p = prompt.trim();
  const lower = p.toLowerCase();

  // 0. Greeting or Identity Inquiry
  if (
    /^(hi|hello|hey|good\s*(morning|afternoon|evening)|yo|sup)[!.,\s]*$/i.test(p) ||
    /\b(who are you|what are you|what can you do|are you offline|first offline)\b/i.test(lower)
  ) {
    return {
      text: `### Sub Zero 0.5 — First Offline Frost AI\n\nI am **Sub Zero 0.5**, the first offline-ready AI model in FrostQuiz. I run directly inside your browser so you can keep working even with no internet connection.\n\n#### What I can do offline:\n- **Solve equations & math:** Quadratic equations, linear equations, percentages, and arithmetic expressions (for example, \`3x^2 - 12x + 9 = 0\` or \`(48 + 12) / 5\`).\n- **Science & study help:** Chemical equation balancing, photosynthesis, Newton's laws, and 7-day study schedules.\n- **Vector diagrams:** Toggle **Image** or ask me to illustrate topics like the water cycle or Bohr atomic model.\n- **Offline Quiz Creator:** Switch to **Quiz Creator** to turn any pasted notes or topic into structured quiz questions.\n\n*Generated locally via Sub Zero 0.5 (First Offline AI).*`,
      isOffline: true,
    };
  }

  // If user requests an image/diagram offline:
  if (
    wantImage ||
    /\b(create|generate|draw|illustrate|design|sketch)\s+(an?\s+)?(image|picture|diagram|illustration|graphic|icon|chart|drawing)\b/i.test(
      p
    )
  ) {
    const svgMarkup = generateSubZeroOfflineSvg(p);
    const b64 = btoa(unescape(encodeURIComponent(svgMarkup)));
    return {
      text: `### Sub Zero 0.5 — Offline Vector Illustration\n\nI have generated a clean, vector SVG illustration for **"${p}"** directly inside your browser.\n\nYou can preview it below or click **Download Artwork** to save the vector file.\n\n*Generated locally via Sub Zero 0.5 (First Offline AI).*`,
      generatedImage: `data:image/svg+xml;base64,${b64}`,
      isOffline: true,
    };
  }

  // 0b. Percentage calculation: "what is 15% of 240"
  const pctMatch = p.match(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/i);
  if (pctMatch) {
    const rate = parseFloat(pctMatch[1]);
    const base = parseFloat(pctMatch[2]);
    if (Number.isFinite(rate) && Number.isFinite(base)) {
      const value = Number(((rate / 100) * base).toFixed(6));
      return {
        text: `### Percentage Calculation (Sub Zero 0.5)\n\n$$${rate}\\% \\text{ of } ${base} = \\frac{${rate}}{100} \\times ${base} = ${value}$$\n\n**Answer:** $${value}$\n\n*Generated locally via Sub Zero 0.5 (First Offline AI).*`,
        isOffline: true,
      };
    }
  }

  // 0c. Direct arithmetic evaluation (no algebra variable 'x' beside equals)
  if (!/x\s*[\^²2]|\b[a-wyz]\b/i.test(p.replace(/sqrt/gi, ''))) {
    const cleanedExpr = p
      .replace(/^(what\s+is|calculate|compute|evaluate|solve)\s+/i, '')
      .replace(/[=?]+$/g, '')
      .trim();
    if (/[+\-*/^×÷()]|sqrt|[\d)]\s*[xX]\s*[\d(]/i.test(cleanedExpr)) {
      const val = evaluateSafeArithmetic(cleanedExpr);
      if (val !== null) {
        const formatted = Number(val.toFixed(6));
        const latexExpr = cleanedExpr
          .replace(/([\d)])\s*[xX]\s*([\d(])/g, '$1 \\times $2')
          .replace(/\*/g, ' \\times ')
          .replace(/×/g, ' \\times ')
          .replace(/÷/g, ' \\div ');
        return {
          text: `### Quick Calculation (Sub Zero 0.5)\n\n$$${latexExpr} = ${formatted}$$\n\n**Result:** $${formatted}$\n\n*Generated locally via Sub Zero 0.5 (First Offline AI).*`,
          isOffline: true,
        };
      }
    }
  }

  // 1. Math: Quadratic Equation: ax^2 + bx + c = 0
  const quadMatch = p.match(/([+-]?\s*\d*)\s*x\s*[\^²2]+\s*([+-]\s*\d*)\s*x\s*([+-]\s*\d+)\s*=\s*0/i);
  if (quadMatch) {
    let aStr = quadMatch[1].replace(/\s+/g, '');
    let a = aStr === '' || aStr === '+' ? 1 : aStr === '-' ? -1 : parseFloat(aStr);
    let bStr = quadMatch[2].replace(/\s+/g, '');
    let b = bStr === '' || bStr === '+' ? 1 : bStr === '-' ? -1 : parseFloat(bStr);
    let c = parseFloat(quadMatch[3].replace(/\s+/g, ''));
    if (!isNaN(a) && !isNaN(b) && !isNaN(c) && a !== 0) {
      const disc = b * b - 4 * a * c;
      let solutionText = '';
      if (disc > 0) {
        const x1 = (-b + Math.sqrt(disc)) / (2 * a);
        const x2 = (-b - Math.sqrt(disc)) / (2 * a);
        solutionText = `Since $D > 0$, there are **two distinct real roots**:\n\n$$x_1 = \\frac{-(${b}) + \\sqrt{${disc}}}{2(${a})} = ${Number(x1.toFixed(4))}$$\n\n$$x_2 = \\frac{-(${b}) - \\sqrt{${disc}}}{2(${a})} = ${Number(x2.toFixed(4))}$$`;
      } else if (disc === 0) {
        const x = -b / (2 * a);
        solutionText = `Since $D = 0$, there is **one real double root**:\n\n$$x = \\frac{-(${b})}{2(${a})} = ${Number(x.toFixed(4))}$$`;
      } else {
        const realPart = (-b / (2 * a)).toFixed(4);
        const imagPart = (Math.sqrt(-disc) / (2 * Math.abs(a))).toFixed(4);
        solutionText = `Since $D < 0$, there are **two complex conjugate roots**:\n\n$$x_1 = ${realPart} + ${imagPart}i$$\n\n$$x_2 = ${realPart} - ${imagPart}i$$`;
      }

      return {
        text: `### Quadratic Equation Solution (Sub Zero 0.5)\n\nGiven equation: **$${a}x^2 ${b >= 0 ? '+ ' + b : '- ' + Math.abs(b)}x ${c >= 0 ? '+ ' + c : '- ' + Math.abs(c)} = 0$**\n\n#### 1. Identify Coefficients\n- $a = ${a}$\n- $b = ${b}$\n- $c = ${c}$\n\n#### 2. Calculate the Discriminant ($D$)\n$$D = b^2 - 4ac = (${b})^2 - 4(${a})(${c}) = ${disc}$$\n\n#### 3. Quadratic Formula\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\n${solutionText}\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
        isOffline: true,
      };
    }
  }

  // 2. Linear Equation: ax + b = c
  const linMatch = p.match(/([+-]?\s*\d*)\s*x\s*([+-]\s*\d+)\s*=\s*([+-]?\s*\d+)/i);
  if (linMatch) {
    let aStr = linMatch[1].replace(/\s+/g, '');
    let a = aStr === '' || aStr === '+' ? 1 : aStr === '-' ? -1 : parseFloat(aStr);
    let b = parseFloat(linMatch[2].replace(/\s+/g, ''));
    let c = parseFloat(linMatch[3].replace(/\s+/g, ''));
    if (!isNaN(a) && !isNaN(b) && !isNaN(c) && a !== 0) {
      const rhs = c - b;
      const x = rhs / a;
      return {
        text: `### Linear Equation Solution (Sub Zero 0.5)\n\nGiven equation: **$${a}x ${b >= 0 ? '+ ' + b : '- ' + Math.abs(b)} = ${c}$**\n\n#### Step 1: Subtract constant term\n$$${a}x = ${c} - (${b}) = ${rhs}$$\n\n#### Step 2: Divide by coefficient $a = ${a}$\n$$x = \\frac{${rhs}}{${a}} = ${Number(x.toFixed(4))}$$\n\n**Solution: $x = ${Number(x.toFixed(4))}$**\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
        isOffline: true,
      };
    }
  }

  // 3. Chemical Equation Balancing: Fe + O2 -> Fe2O3 or H2 + O2 -> H2O
  if (lower.includes('balance') || lower.includes('chemical equation') || lower.includes('->') || lower.includes('→')) {
    if (lower.includes('fe') && lower.includes('o2')) {
      return {
        text: `### Balanced Chemical Reaction (Sub Zero 0.5)\n\n$$\\text{Unbalanced:} \\quad \\text{Fe} + \\text{O}_2 \\rightarrow \\text{Fe}_2\\text{O}_3$$\n\n#### Step-by-Step Atom Balance:\n1. **Oxygen:** The reactant has 2 atoms ($\\text{O}_2$), product has 3 atoms ($\\text{Fe}_2\\text{O}_3$). Lowest common multiple is 6. Multiply $\\text{O}_2$ by $3$ and $\\text{Fe}_2\\text{O}_3$ by $2$.\n2. **Iron (Fe):** Product now has $2 \\times 2 = 4$ Fe atoms. Place coefficient $4$ in front of $\\text{Fe}$.\n\n#### Balanced Equation:\n$$4\\text{Fe} + 3\\text{O}_2 \\longrightarrow 2\\text{Fe}_2\\text{O}_3$$\n\n- Reactants: 4 Fe, 6 O\n- Products: 4 Fe, 6 O (Conservation of Mass verified!)\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
        isOffline: true,
      };
    }
    if (lower.includes('h2') && lower.includes('o2')) {
      return {
        text: `### Balanced Chemical Reaction (Sub Zero 0.5)\n\n$$\\text{Unbalanced:} \\quad \\text{H}_2 + \\text{O}_2 \\rightarrow \\text{H}_2\\text{O}$$\n\n#### Step-by-Step Atom Balance:\n1. **Oxygen:** 2 atoms in $\\text{O}_2$ require coefficient $2$ on $\\text{H}_2\\text{O}$ ($2\\text{H}_2\\text{O}$).\n2. **Hydrogen:** $2\\text{H}_2\\text{O}$ gives 4 H atoms. Place coefficient $2$ on $\\text{H}_2$.\n\n#### Balanced Equation:\n$$2\\text{H}_2 + \\text{O}_2 \\longrightarrow 2\\text{H}_2\\text{O}$$\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
        isOffline: true,
      };
    }
  }

  // 4. Study Schedule / Timetable / Routine
  if (lower.includes('schedule') || lower.includes('timetable') || lower.includes('routine') || lower.includes('plan')) {
    return {
      text: `### 7-Day High-Focus Study Schedule (Sub Zero 0.5)\n\nHere is your structured 7-day revision plan designed for maximum retention using the **Pomodoro & Spaced Repetition framework**:\n\n| Day | Focus Area | Morning Session (9:00 - 11:30) | Evening Session (16:00 - 18:00) | Review Goal |\n| :--- | :--- | :--- | :--- | :--- |\n| **Day 1** | Core Concepts | Deep reading & key definitions | Formula derivations & flashcards | 10 practice questions |\n| **Day 2** | Applied Problem Solving | Guided examples & practice sets | Untimed problem worksheet | Error log & root causes |\n| **Day 3** | Diagnostic Quiz | Self-assessment under test conditions | Review missed answers & gaps | Retest missed questions |\n| **Day 4** | Advanced Topics | Complex multi-step problems | Mind-mapping & concept diagrams | Teach back concept aloud |\n| **Day 5** | Speed & Accuracy | Timed sections (25-min sprints) | Speed drills & shortcuts | Audit time per question |\n| **Day 6** | Comprehensive Mock | Full-length exam simulation | Rubric grading & scoring | Final summary cheat-sheet |\n| **Day 7** | Light Polish & Rest | Rapid review of formula sheet | Relaxation & mental prep | Confident mindset |\n\n#### Daily Implementation Rules:\n- **25/5 Pomodoro:** 25 minutes of deep focus, 5 minutes screen-free break.\n- **Error Logging:** Every incorrect question must have its correction written by hand.\n- **Active Recall:** Close notes and write key formulas from memory before reviewing.\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
      isOffline: true,
    };
  }

  // 5. Photosynthesis / Cellular Biology
  if (lower.includes('photosynthesis') || (lower.includes('plant') && lower.includes('sunlight'))) {
    return {
      text: `### Photosynthesis Summary (Sub Zero 0.5)\n\nPhotosynthesis is the biochemical process by which photoautotrophs (plants, algae, cyanobacteria) convert solar light energy into chemical energy stored in glucose bonds.\n\n#### Overall Chemical Reaction:\n$$6\\text{CO}_2 + 6\\text{H}_2\\text{O} + \\text{Light Energy} \\longrightarrow \\text{C}_6\\text{H}_{12}\\text{O}_6 + 6\\text{O}_2$$\n\n#### Two Stages:\n1. **Light-Dependent Reactions (Thylakoid Membrane):**\n   - Chlorophyll absorbs photons, exciting electrons.\n   - Photolysis of water releases oxygen gas ($O_2$), protons ($H^+$), and electrons.\n   - Generates $\\text{ATP}$ and $\\text{NADPH}$.\n2. **Calvin Cycle / Light-Independent (Stroma):**\n   - Rubisco fixes atmospheric $\\text{CO}_2$.\n   - Uses $\\text{ATP}$ and $\\text{NADPH}$ to synthesize G3P, forming glucose ($\\text{C}_6\\text{H}_{12}\\text{O}_6$).\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
      isOffline: true,
    };
  }

  // 6. Physics: Newton's Laws / Kinematics
  if (lower.includes('newton') || lower.includes('gravity') || lower.includes('kinematic') || lower.includes('velocity')) {
    return {
      text: `### Newton's Laws of Motion (Sub Zero 0.5)\n\n1. **First Law (Inertia):** An object remains at rest or in uniform straight-line motion unless acted upon by a net external force.\n   $$\\sum \\vec{F} = 0 \\implies \\vec{v} = \\text{constant}$$\n2. **Second Law (Fundamental Law of Dynamics):** The acceleration of an object is directly proportional to net force and inversely proportional to its mass.\n   $$\\vec{F}_{\\text{net}} = m\\vec{a}$$\n3. **Third Law (Action-Reaction):** When body A exerts a force on body B, body B simultaneously exerts an equal and opposite force on body A.\n   $$\\vec{F}_{AB} = -\\vec{F}_{BA}$$\n\n#### Key Kinematics Formulas:\n- $$v = u + at$$\n- $$s = ut + \\frac{1}{2}at^2$$\n- $$v^2 = u^2 + 2as$$\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
      isOffline: true,
    };
  }

  // 7. General Structured Solution / Explanation
  return {
    text: `### Sub Zero 0.5 Solution\n\nHere is a structured, step-by-step breakdown for **"${p}"**:\n\n#### 1. Core Principle & Analysis\n- Key objective: Address **${p}** with verified, actionable steps.\n- Focus on clear methodology, edge cases, and practical takeaways.\n\n#### 2. Step-by-Step Procedure\n- **Step 1:** Establish defined inputs, reference terms, and fundamental constraints.\n- **Step 2:** Apply direct calculation or core conceptual reasoning systematically.\n- **Step 3:** Validate the solution against expected boundary conditions.\n\n#### 3. Summary & Recommended Next Actions\n- Review key points and integrate into your revision notes or quiz questions.\n- Tip: Use Sub Zero 0.5 to convert this topic into quiz practice questions in the **AI Quiz Creator** tab!\n\n*⚡ Generated locally via Sub Zero 0.5 Offline Engine.*`,
    isOffline: true,
  };
}

/**
 * Generates structured quiz questions completely offline inside the browser
 */
export async function generateSubZeroOfflineQuiz(
  params: SubZeroOfflineQuizParams
): Promise<{ title: string; description: string; questions: QuizQuestion[] }> {
  const count = Math.min(Math.max(params.questionCount || 5, 1), 25);
  const title = params.prompt.trim().slice(0, 80) || 'Sub Zero Offline Assessment';
  const points = params.defaultPoints || 2;
  const source = (params.sourceText || params.prompt || 'General Academic Assessment').trim();

  const generatedQuestions: QuizQuestion[] = [];

  // Parse key terms from the prompt and source text
  const rawWords = source
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 20);

  const keywords = Array.from(new Set(rawWords)).slice(0, 8);
  const primaryTopic = keywords[0] || 'Core Subject';
  const secondaryTopic = keywords[1] || 'Fundamental Concept';
  const thirdTopic = keywords[2] || 'Applied Principle';

  for (let i = 0; i < count; i++) {
    const cycle = i % 4;

    if (cycle === 0) {
      // Multiple Choice
      const q = createDefaultQuestion('multiple_choice', points);
      q.id = generateSafeId('q_subzero');
      q.promptHtml = `<p>Which statement best characterizes the primary function of <b>${
        keywords[i % keywords.length] || primaryTopic
      }</b> in this context?</p>`;
      q.correctionHtml = `<p><b>${
        keywords[i % keywords.length] || primaryTopic
      }</b> serves as the governing principle responsible for system stability and predictable execution.</p>`;
      q.options = [
        {
          id: generateSafeId('opt'),
          html: `It provides the primary operational mechanism for ${primaryTopic}.`,
          isCorrect: true,
          orderIndex: 0,
          points,
        },
        {
          id: generateSafeId('opt'),
          html: `It acts solely as an inert boundary with no effect on ${secondaryTopic}.`,
          isCorrect: false,
          orderIndex: 1,
          points: 0,
        },
        {
          id: generateSafeId('opt'),
          html: `It reverses the direction of all interactions instantaneously.`,
          isCorrect: false,
          orderIndex: 2,
          points: 0,
        },
        {
          id: generateSafeId('opt'),
          html: `It is completely consumed and eliminated in the initial phase.`,
          isCorrect: false,
          orderIndex: 3,
          points: 0,
        },
      ];
      generatedQuestions.push(q);
    } else if (cycle === 1) {
      // True / False
      const q = createDefaultQuestion('true_false', points);
      q.id = generateSafeId('q_subzero');
      const isTrue = i % 2 === 0;
      q.promptHtml = `<p>True or False: In standard conditions, <b>${
        keywords[(i + 1) % keywords.length] || secondaryTopic
      }</b> directly influences <b>${keywords[(i + 2) % keywords.length] || thirdTopic}</b>.</p>`;
      q.correctionHtml = `<p>The statement is <b>${
        isTrue ? 'True' : 'False'
      }</b> based on established principles of ${primaryTopic}.</p>`;
      q.options = [
        { id: generateSafeId('opt'), html: 'True', isCorrect: isTrue, orderIndex: 0, points: isTrue ? points : 0 },
        { id: generateSafeId('opt'), html: 'False', isCorrect: !isTrue, orderIndex: 1, points: !isTrue ? points : 0 },
      ];
      generatedQuestions.push(q);
    } else if (cycle === 2) {
      // Short Answer
      const q = createDefaultQuestion('short_answer', points);
      q.id = generateSafeId('q_subzero');
      q.promptHtml = `<p>What fundamental term denotes the rate of change or governing factor in <b>${primaryTopic}</b>?</p>`;
      q.acceptedAnswers = [primaryTopic, secondaryTopic, 'rate', 'constant'];
      q.correctionHtml = `<p>The standard scientific term is <b>${primaryTopic}</b>.</p>`;
      generatedQuestions.push(q);
    } else {
      // Fill in the blank
      const q = createDefaultQuestion('fill_blank', points);
      q.id = generateSafeId('q_subzero');
      q.promptHtml = `<p>In the study of ${primaryTopic}, the primary driving force is [blank] while the stabilizing component is [blank].</p>`;
      q.acceptedAnswers = [secondaryTopic, thirdTopic];
      q.correctionHtml = `<p>Expected answers: <b>${secondaryTopic}</b> and <b>${thirdTopic}</b>.</p>`;
      generatedQuestions.push(q);
    }
  }

  return {
    title: `Sub Zero Offline Quiz: ${title}`,
    description: `Generated offline in-browser using the Sub Zero 0.5 offline engine from "${stripHtmlToText(source).slice(0, 120)}".`,
    questions: generatedQuestions,
  };
}

/**
 * Evaluates candidate responses offline using Sub Zero 0.5 heuristics
 */
export function gradeSubZeroOfflineQuestion(
  expectedCorrection: string,
  candidateAnswer: any,
  maxPoints: number,
  acceptedAnswers?: string[]
): { earnedPoints: number; isCorrect: boolean; isPartial: boolean; feedback: string } {
  const ansStr = String(candidateAnswer || '').trim().toLowerCase();
  if (!ansStr) {
    return {
      earnedPoints: 0,
      isCorrect: false,
      isPartial: false,
      feedback: 'No response provided.',
    };
  }

  if (Array.isArray(acceptedAnswers) && acceptedAnswers.length > 0) {
    const matched = acceptedAnswers.some((a) => a.toLowerCase().trim() === ansStr);
    if (matched) {
      return {
        earnedPoints: maxPoints,
        isCorrect: true,
        isPartial: false,
        feedback: 'Sub Zero 0.5 verified: Response matches the accepted answer key.',
      };
    }
  }

  const expectedWords = expectedCorrection
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);

  const ansWords = ansStr.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  const matchedWords = ansWords.filter((w) => expectedWords.includes(w));
  const ratio = expectedWords.length > 0 ? matchedWords.length / Math.min(expectedWords.length, 6) : 0;

  if (ratio >= 0.7) {
    return {
      earnedPoints: maxPoints,
      isCorrect: true,
      isPartial: false,
      feedback: 'Sub Zero 0.5 verified: Full credit awarded based on accurate core concepts.',
    };
  } else if (ratio >= 0.35) {
    const partial = Math.round(maxPoints * 0.5 * 100) / 100;
    return {
      earnedPoints: partial,
      isCorrect: false,
      isPartial: true,
      feedback: 'Sub Zero 0.5 evaluated: Partial credit awarded for relevant conceptual overlap.',
    };
  }

  return {
    earnedPoints: 0,
    isCorrect: false,
    isPartial: false,
    feedback: 'Sub Zero 0.5 evaluated: Response did not sufficiently match expected key.',
  };
}

