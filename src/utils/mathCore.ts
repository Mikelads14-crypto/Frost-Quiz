/**
 * Safe, zero-dependency symbolic math AST core for Sub Zero 0.5 (offline engine).
 * Strictly avoids eval / new Function and enforces recursion depth and size limits.
 */

export type Expr =
  | { type: 'num'; value: number }
  | { type: 'var'; name: string }
  | { type: 'const'; name: 'pi' | 'e' | 'inf' }
  | { type: 'add'; args: Expr[] }
  | { type: 'mul'; args: Expr[] }
  | { type: 'pow'; base: Expr; exp: Expr }
  | { type: 'fn'; name: string; arg: Expr };

export interface Rat {
  p: number; // integer numerator
  q: number; // positive integer denominator
}

export const MAX_EXPR_LENGTH = 520;
export const MAX_PARSE_DEPTH = 64;
export const MAX_SIMPLIFY_DEPTH = 90;
const MAX_RAT_INT = 1_000_000_000;

export const KNOWN_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'csc', 'sec', 'cot',
  'asin', 'acos', 'atan', 'acsc', 'asec', 'acot',
  'arcsin', 'arccos', 'arctan', 'arccsc', 'arcsec', 'arccot',
  'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth',
  'ln', 'log', 'log10', 'log2', 'exp',
  'sqrt', 'cbrt', 'abs', 'floor', 'ceil', 'round', 'sign',
  'fact',
]);

// Canonical function alias normalization
const FN_ALIASES: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  arccsc: 'acsc',
  arcsec: 'asec',
  arccot: 'acot',
  cosec: 'csc',
  ctg: 'cot',
  tg: 'tan',
  log: 'log10',
  sgn: 'sign',
};

// ---------------- Constructors ----------------

export const num = (value: number): Expr => ({ type: 'num', value: Object.is(value, -0) ? 0 : value });
export const vr = (name: string): Expr => ({ type: 'var', name });
export const cnst = (name: 'pi' | 'e' | 'inf'): Expr => ({ type: 'const', name });
export const add = (...args: Expr[]): Expr => ({ type: 'add', args });
export const mul = (...args: Expr[]): Expr => ({ type: 'mul', args });
export const pow = (base: Expr, exp: Expr): Expr => ({ type: 'pow', base, exp });
export const fn = (name: string, arg: Expr): Expr => ({ type: 'fn', name: FN_ALIASES[name] || name, arg });
export const neg = (a: Expr): Expr => mul(num(-1), a);
export const sub = (a: Expr, b: Expr): Expr => add(a, neg(b));
export const div = (a: Expr, b: Expr): Expr => mul(a, pow(b, num(-1)));

export const ZERO = num(0);
export const ONE = num(1);
export const NEG_ONE = num(-1);
export const TWO = num(2);

// ---------------- Exact Rational Helpers ----------------

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function lcm(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs(Math.round(a) / gcd(a, b) * Math.round(b));
}

export function makeRat(p: number, q = 1): Rat | null {
  if (!Number.isFinite(p) || !Number.isFinite(q) || q === 0) return null;
  if (!Number.isInteger(p) || !Number.isInteger(q)) return null;
  if (p === 0) return { p: 0, q: 1 };
  const sign = q < 0 ? -1 : 1;
  const g = gcd(p, q);
  const np = (sign * p) / g;
  const nq = Math.abs(q) / g;
  if (Math.abs(np) > MAX_RAT_INT || nq > MAX_RAT_INT) return null;
  return { p: np, q: nq };
}

export function ratToExpr(r: Rat): Expr {
  if (r.p === 0) return ZERO;
  if (r.q === 1) return num(r.p);
  return mul(num(r.p), pow(num(r.q), num(-1)));
}

export function ratAdd(a: Rat, b: Rat): Rat | null {
  return makeRat(a.p * b.q + b.p * a.q, a.q * b.q);
}

export function ratSub(a: Rat, b: Rat): Rat | null {
  return makeRat(a.p * b.q - b.p * a.q, a.q * b.q);
}

export function ratMul(a: Rat, b: Rat): Rat | null {
  return makeRat(a.p * b.p, a.q * b.q);
}

export function ratDiv(a: Rat, b: Rat): Rat | null {
  if (b.p === 0) return null;
  return makeRat(a.p * b.q, a.q * b.p);
}

export function ratPowInt(a: Rat, k: number): Rat | null {
  if (!Number.isInteger(k)) return null;
  if (k === 0) return a.p === 0 ? null : { p: 1, q: 1 };
  if (Math.abs(k) > 20) return null;
  if (k > 0) return makeRat(Math.pow(a.p, k), Math.pow(a.q, k));
  if (a.p === 0) return null;
  return makeRat(Math.pow(a.q, -k), Math.pow(a.p, -k));
}

export function asRat(e: Expr): Rat | null {
  if (e.type === 'num') {
    if (Number.isInteger(e.value)) return makeRat(e.value, 1);
    return null;
  }
  if (e.type === 'pow' && e.base.type === 'num' && e.exp.type === 'num') {
    if (Number.isInteger(e.base.value) && e.exp.value === -1 && e.base.value !== 0) {
      return makeRat(1, e.base.value);
    }
    if (Number.isInteger(e.base.value) && Number.isInteger(e.exp.value) && Math.abs(e.exp.value) <= 12) {
      const r = makeRat(e.base.value, 1);
      return r ? ratPowInt(r, e.exp.value) : null;
    }
  }
  if (e.type === 'mul' && e.args.length === 2) {
    const [a, b] = e.args;
    const ra = a.type === 'num' ? makeRat(a.value, 1) : null;
    if (ra && b.type === 'pow' && b.base.type === 'num' && b.exp.type === 'num' && b.exp.value === -1) {
      const rb = makeRat(1, b.base.value);
      return rb ? ratMul(ra, rb) : null;
    }
  }
  return null;
}

/**
 * Continued-fraction rational approximation for nice constant detection.
 */
export function approxRat(x: number, maxDen = 1000, tol = 1e-9): Rat | null {
  if (!Number.isFinite(x)) return null;
  if (Math.abs(x) < tol) return { p: 0, q: 1 };
  if (Math.abs(x) > 1e8) return null;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
  let b = ax;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(b);
    const h = a * h1 + h2;
    const k = a * k1 + k2;
    if (k > maxDen) break;
    h2 = h1; h1 = h;
    k2 = k1; k1 = k;
    if (Math.abs(ax - h1 / k1) <= tol * Math.max(1, ax)) {
      return makeRat(sign * h1, k1);
    }
    const rem = b - a;
    if (rem < 1e-12) break;
    b = 1 / rem;
  }
  if (k1 <= maxDen && Math.abs(ax - h1 / k1) <= tol * Math.max(1, ax)) {
    return makeRat(sign * h1, k1);
  }
  return null;
}

export function formatNumber(x: number, maxDecimals = 8): string {
  if (!Number.isFinite(x)) return x > 0 ? '\\infty' : x < 0 ? '-\\infty' : '\\text{undefined}';
  if (Math.abs(x) < 1e-12) return '0';
  if (Math.abs(x - Math.round(x)) < 1e-11 && Math.abs(x) < 1e14) {
    return String(Math.round(x));
  }
  if (Math.abs(x) >= 1e12 || (Math.abs(x) > 0 && Math.abs(x) < 1e-7)) {
    const expStr = x.toExponential(6);
    const [m, e] = expStr.split('e');
    return `${parseFloat(m)} \\times 10^{${parseInt(e, 10)}}`;
  }
  return String(Number(x.toFixed(maxDecimals)));
}

export function formatRatLatex(r: Rat): string {
  if (r.q === 1) return String(r.p);
  if (r.p < 0) return `-\\frac{${-r.p}}{${r.q}}`;
  return `\\frac{${r.p}}{${r.q}}`;
}

/**
 * Recognizes exact symbolic forms (rationals, multiples of pi, e, ln(2), sqrt(2), sqrt(3))
 * for displaying crisp calculus results alongside decimals.
 */
export function recognizeNiceLatex(val: number): string | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-10) return '0';
  const r = approxRat(val, 240, 1e-9);
  if (r) return formatRatLatex(r);

  const basis: Array<{ label: string; v: number }> = [
    { label: '\\pi', v: Math.PI },
    { label: '\\pi^2', v: Math.PI * Math.PI },
    { label: 'e', v: Math.E },
    { label: '\\ln 2', v: Math.LN2 },
    { label: '\\ln 3', v: Math.log(3) },
    { label: '\\sqrt{2}', v: Math.SQRT2 },
    { label: '\\sqrt{3}', v: Math.sqrt(3) },
    { label: '\\sqrt{5}', v: Math.sqrt(5) },
  ];

  for (const b of basis) {
    const c = approxRat(val / b.v, 60, 1e-8);
    if (c && c.p !== 0) {
      const sign = c.p < 0 ? '-' : '';
      const ap = Math.abs(c.p);
      if (c.q === 1) {
        return ap === 1 ? `${sign}${b.label}` : `${sign}${ap}${b.label}`;
      }
      const numStr = ap === 1 ? b.label : `${ap}${b.label}`;
      return `${sign}\\frac{${numStr}}{${c.q}}`;
    }
  }

  // e + k (e.g. e - 1, e - 2)
  const eDiff = approxRat(val - Math.E, 24, 1e-8);
  if (eDiff && eDiff.p !== 0) {
    return eDiff.p > 0 ? `e + ${formatRatLatex(eDiff)}` : `e - ${formatRatLatex({ p: -eDiff.p, q: eDiff.q })}`;
  }

  return null;
}

// ---------------- Preprocessor & Tokenizer ----------------

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ˣ': 'x',
};

function findMatchingBrace(s: string, openIdx: number, openCh = '{', closeCh = '}'): number {
  let depth = 0;
  for (let i = openIdx; i < s.length; i++) {
    if (s[i] === openCh) depth++;
    else if (s[i] === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function replaceLatexFrac(input: string): string {
  let s = input;
  for (let iter = 0; iter < 30; iter++) {
    const idx = s.search(/\\(?:d|t)?frac\s*\{/);
    if (idx === -1) break;
    const b1 = s.indexOf('{', idx);
    const e1 = findMatchingBrace(s, b1);
    if (e1 === -1) break;
    let b2 = e1 + 1;
    while (b2 < s.length && /\s/.test(s[b2])) b2++;
    if (s[b2] !== '{') break;
    const e2 = findMatchingBrace(s, b2);
    if (e2 === -1) break;
    const top = s.slice(b1 + 1, e1);
    const bot = s.slice(b2 + 1, e2);
    s = `${s.slice(0, idx)}((${top})/(${bot}))${s.slice(e2 + 1)}`;
  }
  return s;
}

function replaceLatexSqrt(input: string): string {
  let s = input;
  // \sqrt[n]{x} -> (x)^(1/(n))
  for (let iter = 0; iter < 20; iter++) {
    const m = s.match(/\\sqrt\s*\[([^\]]+)\]\s*\{/);
    if (!m || m.index === undefined) break;
    const b = s.indexOf('{', m.index);
    const e = findMatchingBrace(s, b);
    if (e === -1) break;
    const inner = s.slice(b + 1, e);
    s = `${s.slice(0, m.index)}((${inner})^(1/(${m[1]})))${s.slice(e + 1)}`;
  }
  // \sqrt{x} -> sqrt(x)
  for (let iter = 0; iter < 20; iter++) {
    const idx = s.search(/\\sqrt\s*\{/);
    if (idx === -1) break;
    const b = s.indexOf('{', idx);
    const e = findMatchingBrace(s, b);
    if (e === -1) break;
    const inner = s.slice(b + 1, e);
    s = `${s.slice(0, idx)}sqrt(${inner})${s.slice(e + 1)}`;
  }
  return s;
}

function replaceAbsBars(input: string): string {
  // Replace simple matched |...| with abs(...)
  let s = input.replace(/\\left\s*\|/g, '|').replace(/\\right\s*\|/g, '|');
  let out = '';
  let open = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '|') {
      if (!open) {
        out += 'abs(';
        open = true;
      } else {
        out += ')';
        open = false;
      }
    } else {
      out += s[i];
    }
  }
  if (open) return input; // unbalanced, don't corrupt
  return out;
}

export function preprocessMathString(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';

  // Strip surrounding LaTeX delimiters
  s = s
    .replace(/^\$\$([\s\S]*)\$\$$/, '$1')
    .replace(/^\$([\s\S]*)\$$/, '$1')
    .replace(/^\\\(([\s\S]*)\\\)$/, '$1')
    .replace(/^\\\[([\s\S]*)\\\]$/, '$1')
    .trim();

  // Replace unicode operators & symbols
  s = s
    .replace(/[×·⋅∙]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/π/g, ' pi ')
    .replace(/θ/g, ' theta ')
    .replace(/∞/g, ' inf ')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([a-zA-Z0-9.]+)/g, 'sqrt($1)')
    .replace(/∛\s*\(/g, 'cbrt(')
    .replace(/∛\s*([a-zA-Z0-9.]+)/g, 'cbrt($1)')
    .replace(/\*\*/g, '^')
    .replace(/(\d+(?:\.\d+)?)\s*°/g, '(($1)*pi/180)')
    .replace(/(\d+(?:\.\d+)?)\s*\bdeg(?:rees?)?\b/gi, '(($1)*pi/180)');

  // Convert unicode superscripts (e.g. x² -> x^(2), x⁻³ -> x^(-3))
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁽⁾ⁿˣ]+/g, (seq) => {
    const mapped = seq.split('').map((ch) => SUPERSCRIPT_MAP[ch] || ch).join('');
    return `^(${mapped})`;
  });

  // LaTeX cleanup
  s = s
    .replace(/\\left\s*([([])/g, '(')
    .replace(/\\right\s*([)\]])/g, ')')
    .replace(/\\left\s*\{/g, '(')
    .replace(/\\right\s*\}/g, ')')
    .replace(/\\cdot|\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\pi\b/g, ' pi ')
    .replace(/\\infty\b/g, ' inf ')
    .replace(/\\theta\b/g, ' theta ')
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\quad|\\qquad/g, ' ')
    .replace(/\\mathrm\{([^}]+)\}/g, '$1')
    .replace(/\\operatorname\{([^}]+)\}/g, '$1');

  s = replaceLatexFrac(s);
  s = replaceLatexSqrt(s);

  // Strip backslash before known function names
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');

  // Replace remaining braces with parentheses
  s = s.replace(/\{/g, '(').replace(/\}/g, ')').replace(/\[/g, '(').replace(/\]/g, ')');

  // log_b(x) or log_(b)(x) -> (ln(x)/ln(b))
  s = s.replace(/\blog_\(?(\d+(?:\.\d+)?)\)?\s*\(/gi, '__logbase_$1__(');
  // Resolve __logbase_B__(inner)
  for (let iter = 0; iter < 12; iter++) {
    const m = s.match(/__logbase_(\d+(?:\.\d+)?)__\(/);
    if (!m || m.index === undefined) break;
    const open = m.index + m[0].length - 1;
    const close = findMatchingBrace(s, open, '(', ')');
    if (close === -1) break;
    const inner = s.slice(open + 1, close);
    const base = m[1];
    const replacement = base === '2' ? `log2(${inner})` : base === '10' ? `log10(${inner})` : `(ln(${inner})/ln(${base}))`;
    s = `${s.slice(0, m.index)}${replacement}${s.slice(close + 1)}`;
  }

  // Absolute value bars
  s = replaceAbsBars(s);

  // Remove trailing punctuation
  s = s.replace(/[?,;]+$/g, '').trim();

  // Common word aliases inside expressions
  s = s
    .replace(/\binfinity\b/gi, 'inf')
    .replace(/\bcosecant\b/gi, 'csc')
    .replace(/\bsecant\b/gi, 'sec')
    .replace(/\bcotangent\b/gi, 'cot')
    .replace(/\bsine\b/gi, 'sin')
    .replace(/\bcosine\b/gi, 'cos')
    .replace(/\btangent\b/gi, 'tan')
    .replace(/\bsquare\s+root\s+of\b/gi, 'sqrt')
    .replace(/\bcube\s+root\s+of\b/gi, 'cbrt');

  // Normalize comma inside large numbers like 1,000 -> 1000
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');

  return s.replace(/\s+/g, ' ').trim();
}

type Token =
  | { kind: 'num'; val: number }
  | { kind: 'id'; val: string }
  | { kind: 'op'; val: '+' | '-' | '*' | '/' | '^' | '!' }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < n && input[i + 1] >= '0' && input[i + 1] <= '9')) {
      let start = i;
      let seenDot = false;
      while (i < n) {
        const c = input[i];
        if (c >= '0' && c <= '9') i++;
        else if (c === '.' && !seenDot) { seenDot = true; i++; }
        else break;
      }
      // Scientific notation e.g. 1.5e-3 (only if exponent has digits)
      if (i < n && (input[i] === 'e' || input[i] === 'E')) {
        let j = i + 1;
        if (j < n && (input[j] === '+' || input[j] === '-')) j++;
        let digits = 0;
        while (j < n && input[j] >= '0' && input[j] <= '9') { j++; digits++; }
        if (digits > 0 && (input[i + 1] === '+' || input[i + 1] === '-')) {
          i = j;
        }
      }
      const val = parseFloat(input.slice(start, i));
      if (!Number.isFinite(val)) return null;
      tokens.push({ kind: 'num', val });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      let start = i;
      while (i < n && ((input[i] >= 'a' && input[i] <= 'z') || (input[i] >= 'A' && input[i] <= 'Z'))) {
        i++;
      }
      const word = input.slice(start, i);
      const lower = word.toLowerCase();

      if (lower === 'pi' || lower === 'inf' || lower === 'theta' || lower === 'e') {
        tokens.push({ kind: 'id', val: lower });
      } else if (lower === 'mod') {
        return null; // handled separately by number theory handler
      } else if (KNOWN_FUNCTIONS.has(lower)) {
        // Check for log10 / log2 followed by digits
        if (lower === 'log' && (input.slice(i, i + 2) === '10' || input[i] === '2')) {
          if (input.slice(i, i + 2) === '10') { tokens.push({ kind: 'id', val: 'log10' }); i += 2; continue; }
          if (input[i] === '2') { tokens.push({ kind: 'id', val: 'log2' }); i += 1; continue; }
        }
        tokens.push({ kind: 'id', val: lower });
      } else if (word.length === 1) {
        tokens.push({ kind: 'id', val: word.toLowerCase() });
      } else {
        // Try splitting attached prefix like "xsin", "sinx", "cosx", "lnx", "xy", "dx"
        let rem = lower;
        let safety = 0;
        let ok = true;
        while (rem.length > 0 && safety++ < 16) {
          if (rem.length <= 2 && /^[a-z]+$/.test(rem)) {
            if (rem === 'pi' || rem === 'ln' || rem === 'tg') {
              tokens.push({ kind: 'id', val: rem });
              rem = '';
              break;
            }
          }
          // Check longest known function/constant prefix first
          let matched = '';
          const candidates = [...KNOWN_FUNCTIONS, 'pi', 'inf', 'theta'].sort((a, b) => b.length - a.length);
          for (const cand of candidates) {
            if (rem.startsWith(cand)) {
              matched = cand;
              break;
            }
          }
          if (matched) {
            tokens.push({ kind: 'id', val: matched });
            rem = rem.slice(matched.length);
            continue;
          }
          // Single-letter variable followed by a known function/constant or another single variable (only allow short implicit products <= 3 chars total when no function found)
          const hasFnInside = candidates.some((c) => c.length >= 2 && rem.slice(1).startsWith(c));
          if (hasFnInside || (word.length <= 3 && /^[xyztabcuvnkrhwpq]+$/i.test(word))) {
            tokens.push({ kind: 'id', val: rem[0] });
            rem = rem.slice(1);
            continue;
          }
          ok = false;
          break;
        }
        if (!ok) return null;
      }
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '!') {
      tokens.push({ kind: 'op', val: ch });
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ kind: 'lparen' }); i++; continue; }
    if (ch === ')') { tokens.push({ kind: 'rparen' }); i++; continue; }
    return null;
  }

  return tokens;
}

function isFnToken(t: Token | undefined): boolean {
  return Boolean(t && t.kind === 'id' && KNOWN_FUNCTIONS.has(t.val));
}

function isValueEnd(t: Token | undefined): boolean {
  if (!t) return false;
  if (t.kind === 'num' || t.kind === 'rparen') return true;
  if (t.kind === 'op' && t.val === '!') return true;
  if (t.kind === 'id' && !KNOWN_FUNCTIONS.has(t.val)) return true;
  return false;
}

function isValueStart(t: Token | undefined): boolean {
  if (!t) return false;
  return t.kind === 'num' || t.kind === 'id' || t.kind === 'lparen';
}

function insertImplicitMul(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    const prev = out[out.length - 1];
    if (prev && isValueEnd(prev) && isValueStart(cur)) {
      // Do NOT insert `*` between `fn^k` (or `fn^-k` / `fn^(k)`) and `(` in e.g. `sin^2(x)`
      let skipForFnPow = false;
      if (cur.kind === 'lparen') {
        let j = out.length - 1;
        if (out[j]?.kind === 'rparen') {
          let depth = 0;
          while (j >= 0) {
            if (out[j].kind === 'rparen') depth++;
            else if (out[j].kind === 'lparen') { depth--; if (depth === 0) break; }
            j--;
          }
          j--;
        } else {
          j--;
        }
        if (out[j]?.kind === 'op' && (out[j] as { val: string }).val === '-') j--;
        if (out[j]?.kind === 'op' && (out[j] as { val: string }).val === '^' && isFnToken(out[j - 1])) {
          skipForFnPow = true;
        }
      }
      if (!skipForFnPow) {
        out.push({ kind: 'op', val: '*' });
      }
    }
    out.push(cur);
  }
  return out;
}

export function parseExpr(raw: string): Expr | null {
  if (!raw || raw.length > MAX_EXPR_LENGTH) return null;
  const prep = preprocessMathString(raw);
  if (!prep || prep.length > MAX_EXPR_LENGTH) return null;
  const rawTokens = tokenize(prep);
  if (!rawTokens || rawTokens.length === 0 || rawTokens.length > 260) return null;
  const tokens = insertImplicitMul(rawTokens);

  let pos = 0;
  let depth = 0;
  const peek = (offset = 0): Token | undefined => tokens[pos + offset];
  const consume = (): Token => tokens[pos++];

  const guard = <T>(work: () => T): T => {
    if (++depth > MAX_PARSE_DEPTH) throw new Error('DEPTH');
    try {
      return work();
    } finally {
      depth--;
    }
  };

  const parseAdd = (): Expr =>
    guard(() => {
      const terms: Expr[] = [parseMul()];
      while (peek()?.kind === 'op' && (peek() as any).val === '+' || (peek()?.kind === 'op' && (peek() as any).val === '-')) {
        const op = (consume() as { kind: 'op'; val: string }).val;
        const right = parseMul();
        terms.push(op === '+' ? right : neg(right));
      }
      return terms.length === 1 ? terms[0] : add(...terms);
    });

  const parseMul = (): Expr =>
    guard(() => {
      const factors: Expr[] = [parseUnary()];
      while (peek()?.kind === 'op' && ((peek() as any).val === '*' || (peek() as any).val === '/')) {
        const op = (consume() as { kind: 'op'; val: string }).val;
        const right = parseUnary();
        factors.push(op === '*' ? right : pow(right, NEG_ONE));
      }
      return factors.length === 1 ? factors[0] : mul(...factors);
    });

  const parseUnary = (): Expr =>
    guard(() => {
      const t = peek();
      if (t?.kind === 'op' && t.val === '+') {
        consume();
        return parseUnary();
      }
      if (t?.kind === 'op' && t.val === '-') {
        consume();
        return neg(parseUnary());
      }
      return parsePower();
    });

  const parsePower = (): Expr =>
    guard(() => {
      const base = parsePostfix();
      if (peek()?.kind === 'op' && (peek() as any).val === '^') {
        consume();
        const exp = parseUnary();
        return pow(base, exp);
      }
      return base;
    });

  const parsePostfix = (): Expr =>
    guard(() => {
      let node = parsePrimary();
      while (peek()?.kind === 'op' && (peek() as any).val === '!') {
        consume();
        node = fn('fact', node);
      }
      return node;
    });

  const parseBareFnArg = (): Expr =>
    guard(() => {
      // Allow sin 2x, sin x^2, sin -x, but stop before another function or + / - / /
      const t = peek();
      if (t?.kind === 'op' && t.val === '-') {
        consume();
        return neg(parseBareFnArg());
      }
      let node = parsePower();
      // Consume tight implicit scalar*var like sin 2x (number followed by * and var/const/power)
      if (node.type === 'num' && peek()?.kind === 'op' && (peek() as any).val === '*') {
        const after = peek(1);
        if (after && after.kind === 'id' && !KNOWN_FUNCTIONS.has(after.val)) {
          consume();
          const right = parsePower();
          node = mul(node, right);
        }
      }
      return node;
    });

  const parsePrimary = (): Expr =>
    guard(() => {
      const t = peek();
      if (!t) throw new Error('EOF');
      if (t.kind === 'num') {
        consume();
        return num(t.val);
      }
      if (t.kind === 'lparen') {
        consume();
        const inner = parseAdd();
        if (peek()?.kind !== 'rparen') throw new Error('RPAREN');
        consume();
        return inner;
      }
      if (isFnToken(t)) {
        const name = (consume() as { kind: 'id'; val: string }).val;
        const canonical = FN_ALIASES[name] || name;
        // Support sin^2(x), sin^-1(x), cos^3(2x)
        let fnPower: Expr | null = null;
        if (peek()?.kind === 'op' && (peek() as any).val === '^') {
          consume();
          fnPower = parseUnary();
        }
        let arg: Expr;
        if (peek()?.kind === 'lparen') {
          consume();
          arg = parseAdd();
          if (peek()?.kind !== 'rparen') throw new Error('RPAREN');
          consume();
        } else {
          arg = parseBareFnArg();
        }
        if (fnPower) {
          if (fnPower.type === 'mul' && fnPower.args.length === 2 && fnPower.args[0].type === 'num' && fnPower.args[0].value === -1 && fnPower.args[1].type === 'num' && fnPower.args[1].value === 1) {
            fnPower = NEG_ONE;
          }
          if (fnPower.type === 'num' && fnPower.value === -1 && ['sin', 'cos', 'tan', 'csc', 'sec', 'cot'].includes(canonical)) {
            return fn(`a${canonical}`, arg);
          }
          return pow(fn(canonical, arg), fnPower);
        }
        return fn(canonical, arg);
      }
      if (t.kind === 'id') {
        consume();
        if (t.val === 'pi') return cnst('pi');
        if (t.val === 'e') return cnst('e');
        if (t.val === 'inf') return cnst('inf');
        return vr(t.val);
      }
      throw new Error('TOKEN');
    });

  try {
    const ast = parseAdd();
    if (pos !== tokens.length) return null;
    return ast;
  } catch {
    return null;
  }
}

// ---------------- Inspection & Substitution ----------------

export function collectVars(e: Expr, out = new Set<string>()): Set<string> {
  switch (e.type) {
    case 'var': out.add(e.name); break;
    case 'add':
    case 'mul': e.args.forEach((a) => collectVars(a, out)); break;
    case 'pow': collectVars(e.base, out); collectVars(e.exp, out); break;
    case 'fn': collectVars(e.arg, out); break;
    default: break;
  }
  return out;
}

export function dependsOn(e: Expr, v: string): boolean {
  switch (e.type) {
    case 'var': return e.name === v;
    case 'add':
    case 'mul': return e.args.some((a) => dependsOn(a, v));
    case 'pow': return dependsOn(e.base, v) || dependsOn(e.exp, v);
    case 'fn': return dependsOn(e.arg, v);
    default: return false;
  }
}

export function substitute(e: Expr, v: string, replacement: Expr): Expr {
  switch (e.type) {
    case 'var': return e.name === v ? replacement : e;
    case 'add': return add(...e.args.map((a) => substitute(a, v, replacement)));
    case 'mul': return mul(...e.args.map((a) => substitute(a, v, replacement)));
    case 'pow': return pow(substitute(e.base, v, replacement), substitute(e.exp, v, replacement));
    case 'fn': return fn(e.name, substitute(e.arg, v, replacement));
    default: return e;
  }
}

export function exprKey(e: Expr): string {
  switch (e.type) {
    case 'num': return `N(${Object.is(e.value, -0) ? 0 : e.value})`;
    case 'var': return `V(${e.name})`;
    case 'const': return `C(${e.name})`;
    case 'add': return `+(${e.args.map(exprKey).join(',')})`;
    case 'mul': return `*(${e.args.map(exprKey).join(',')})`;
    case 'pow': return `^(${exprKey(e.base)},${exprKey(e.exp)})`;
    case 'fn': return `F(${e.name},${exprKey(e.arg)})`;
  }
}

export function exprEqual(a: Expr, b: Expr): boolean {
  return exprKey(a) === exprKey(b);
}

// ---------------- Numerical Evaluation ----------------

export function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n) || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

export function evaluate(e: Expr, env: Record<string, number> = {}, depth = 0): number {
  if (depth > 140) return NaN;
  switch (e.type) {
    case 'num': return e.value;
    case 'const':
      if (e.name === 'pi') return Math.PI;
      if (e.name === 'e') return Math.E;
      return Infinity;
    case 'var':
      return Object.prototype.hasOwnProperty.call(env, e.name) ? env[e.name] : NaN;
    case 'add': {
      let s = 0;
      for (const a of e.args) s += evaluate(a, env, depth + 1);
      return s;
    }
    case 'mul': {
      let p = 1;
      for (const a of e.args) p *= evaluate(a, env, depth + 1);
      return p;
    }
    case 'pow': {
      const b = evaluate(e.base, env, depth + 1);
      const ex = evaluate(e.exp, env, depth + 1);
      if (b < 0) {
        const r = approxRat(ex, 100, 1e-10);
        if (r && r.q % 2 === 1) {
          const sign = r.p % 2 === 0 ? 1 : -1;
          return sign * Math.pow(-b, r.p / r.q);
        }
      }
      if (b === 0 && ex < 0) return Infinity;
      return Math.pow(b, ex);
    }
    case 'fn': {
      const x = evaluate(e.arg, env, depth + 1);
      switch (e.name) {
        case 'sin': return Math.sin(x);
        case 'cos': return Math.cos(x);
        case 'tan': return Math.abs(Math.cos(x)) < 1e-14 ? NaN : Math.tan(x);
        case 'csc': return Math.abs(Math.sin(x)) < 1e-14 ? NaN : 1 / Math.sin(x);
        case 'sec': return Math.abs(Math.cos(x)) < 1e-14 ? NaN : 1 / Math.cos(x);
        case 'cot': return Math.abs(Math.sin(x)) < 1e-14 ? NaN : Math.cos(x) / Math.sin(x);
        case 'asin': return Math.asin(x);
        case 'acos': return Math.acos(x);
        case 'atan': return Math.atan(x);
        case 'acsc': return Math.abs(x) < 1 ? NaN : Math.asin(1 / x);
        case 'asec': return Math.abs(x) < 1 ? NaN : Math.acos(1 / x);
        case 'acot': return x === 0 ? Math.PI / 2 : Math.atan(1 / x);
        case 'sinh': return Math.sinh(x);
        case 'cosh': return Math.cosh(x);
        case 'tanh': return Math.tanh(x);
        case 'csch': return x === 0 ? NaN : 1 / Math.sinh(x);
        case 'sech': return 1 / Math.cosh(x);
        case 'coth': return x === 0 ? NaN : 1 / Math.tanh(x);
        case 'ln': return x <= 0 ? NaN : Math.log(x);
        case 'log10': return x <= 0 ? NaN : Math.log10(x);
        case 'log2': return x <= 0 ? NaN : Math.log2(x);
        case 'exp': return Math.exp(x);
        case 'sqrt': return x < 0 ? NaN : Math.sqrt(x);
        case 'cbrt': return Math.cbrt(x);
        case 'abs': return Math.abs(x);
        case 'floor': return Math.floor(x);
        case 'ceil': return Math.ceil(x);
        case 'round': return Math.round(x);
        case 'sign': return Math.sign(x);
        case 'fact': return factorial(x);
        default: return NaN;
      }
    }
  }
}

// ---------------- Simplifier ----------------

function splitCoeff(e: Expr): { rat: Rat | null; coeff: number; rest: Expr } {
  const r = asRat(e);
  if (r) return { rat: r, coeff: r.p / r.q, rest: ONE };
  if (e.type === 'num') return { rat: null, coeff: e.value, rest: ONE };
  if (e.type === 'mul') {
    let rat: Rat | null = { p: 1, q: 1 };
    let coeff = 1;
    const rest: Expr[] = [];
    for (const f of e.args) {
      const fr = asRat(f);
      if (fr && rat) {
        const prod = ratMul(rat, fr);
        if (prod) { rat = prod; coeff = prod.p / prod.q; continue; }
      }
      if (f.type === 'num') {
        rat = null;
        coeff *= f.value;
        continue;
      }
      if (f.type === 'pow' && f.base.type === 'num' && f.exp.type === 'num' && f.exp.value === -1 && f.base.value !== 0) {
        rat = null;
        coeff /= f.base.value;
        continue;
      }
      rest.push(f);
    }
    const restExpr = rest.length === 0 ? ONE : rest.length === 1 ? rest[0] : mul(...rest);
    return { rat, coeff, rest: restExpr };
  }
  return { rat: { p: 1, q: 1 }, coeff: 1, rest: e };
}

function addSortRank(e: Expr): number {
  // Higher degree polynomial terms first, constants last
  const { rest } = splitCoeff(e);
  if (rest.type === 'num') return -1000;
  if (rest.type === 'pow' && rest.base.type === 'var' && rest.exp.type === 'num') return 100 + rest.exp.value;
  if (rest.type === 'var') return 101;
  if (rest.type === 'mul') {
    let deg = 0;
    for (const f of rest.args) {
      if (f.type === 'var') deg += 1;
      else if (f.type === 'pow' && f.base.type === 'var' && f.exp.type === 'num') deg += f.exp.value;
    }
    return deg > 0 ? 100 + deg + 0.1 : 50;
  }
  if (rest.type === 'fn') return 40;
  if (rest.type === 'pow') return 60;
  return 10;
}

function mulSortRank(e: Expr): number {
  if (e.type === 'num') return 0;
  if (e.type === 'const') return 1;
  if (e.type === 'var') return 2;
  if (e.type === 'pow' && e.base.type === 'var') return 2;
  if (e.type === 'fn') return 3;
  if (e.type === 'pow') return 4;
  return 5;
}

function simplifyOnce(e: Expr, depth: number): Expr {
  if (depth > MAX_SIMPLIFY_DEPTH) return e;
  switch (e.type) {
    case 'num':
      return num(e.value);
    case 'var':
    case 'const':
      return e;
    case 'fn': {
      const arg = simplifyOnce(e.arg, depth + 1);
      const name = FN_ALIASES[e.name] || e.name;
      if (name === 'exp') return simplifyOnce(pow(cnst('e'), arg), depth + 1);
      if (name === 'abs') {
        if (arg.type === 'num') return num(Math.abs(arg.value));
        const r = asRat(arg);
        if (r) return ratToExpr({ p: Math.abs(r.p), q: r.q });
        if (arg.type === 'const') return arg;
        if (arg.type === 'fn' && arg.name === 'abs') return arg;
        if (arg.type === 'pow' && arg.exp.type === 'num' && Number.isInteger(arg.exp.value) && arg.exp.value % 2 === 0) return arg;
        if (arg.type === 'pow' && arg.base.type === 'const' && arg.base.name === 'e') return arg;
      }
      if (name === 'ln') {
        if (arg.type === 'num' && arg.value === 1) return ZERO;
        if (arg.type === 'const' && arg.name === 'e') return ONE;
        if (arg.type === 'pow' && arg.base.type === 'const' && arg.base.name === 'e') return arg.exp;
        if (arg.type === 'fn' && arg.name === 'abs' && arg.arg.type === 'const' && arg.arg.name === 'e') return ONE;
        if (arg.type === 'fn' && arg.name === 'abs' && arg.arg.type === 'num' && Math.abs(arg.arg.value) === 1) return ZERO;
      }
      if (name === 'log10') {
        if (arg.type === 'num' && arg.value === 1) return ZERO;
        if (arg.type === 'num' && arg.value > 0) {
          const v = Math.log10(arg.value);
          if (Number.isInteger(v)) return num(v);
        }
      }
      if (name === 'log2') {
        if (arg.type === 'num' && arg.value === 1) return ZERO;
        if (arg.type === 'num' && arg.value > 0) {
          const v = Math.log2(arg.value);
          if (Number.isInteger(v)) return num(v);
        }
      }
      if (name === 'sqrt') {
        const r = asRat(arg);
        if (r && r.p >= 0) {
          const sp = Math.round(Math.sqrt(r.p));
          const sq = Math.round(Math.sqrt(r.q));
          if (sp * sp === r.p && sq * sq === r.q) return ratToExpr({ p: sp, q: sq });
        }
        if (arg.type === 'num' && arg.value === 0) return ZERO;
        if (arg.type === 'num' && arg.value === 1) return ONE;
      }
      if (name === 'cbrt') {
        if (arg.type === 'num') {
          const c = Math.round(Math.cbrt(arg.value));
          if (c * c * c === arg.value) return num(c);
        }
      }
      if (name === 'fact' && arg.type === 'num' && Number.isInteger(arg.value) && arg.value >= 0 && arg.value <= 20) {
        return num(factorial(arg.value));
      }
      // Exact trig at 0 and multiples of pi
      if (arg.type === 'num' && arg.value === 0) {
        if (name === 'sin' || name === 'tan' || name === 'sinh' || name === 'tanh' || name === 'asin' || name === 'atan') return ZERO;
        if (name === 'cos' || name === 'sec' || name === 'cosh' || name === 'sech') return ONE;
      }
      if (arg.type === 'const' && arg.name === 'pi') {
        if (name === 'sin' || name === 'tan') return ZERO;
        if (name === 'cos' || name === 'sec') return NEG_ONE;
      }
      // sin(-u) = -sin(u), cos(-u) = cos(u), tan(-u) = -tan(u)
      const { coeff: ac } = splitCoeff(arg);
      if (ac < 0) {
        if (name === 'cos' || name === 'sec' || name === 'cosh' || name === 'sech') {
          return fn(name, simplifyOnce(neg(arg), depth + 1));
        }
        if (name === 'sin' || name === 'tan' || name === 'csc' || name === 'cot' || name === 'sinh' || name === 'tanh') {
          return simplifyOnce(neg(fn(name, simplifyOnce(neg(arg), depth + 1))), depth + 1);
        }
      }
      return fn(name, arg);
    }
    case 'pow': {
      let base = simplifyOnce(e.base, depth + 1);
      let exp = simplifyOnce(e.exp, depth + 1);
      const er = asRat(exp);
      const br = asRat(base);

      if (er && er.p === 0) {
        if (br && br.p === 0) return pow(ZERO, ZERO);
        return ONE;
      }
      if (er && er.p === 1 && er.q === 1) return base;
      if (br && br.p === 1 && br.q === 1) return ONE;
      if (br && br.p === 0 && exp.type === 'num' && exp.value > 0) return ZERO;
      if (br && br.p === 0 && er && er.p > 0) return ZERO;

      // Exact rational ^ integer
      if (br && er && er.q === 1) {
        const rp = ratPowInt(br, er.p);
        if (rp) return ratToExpr(rp);
      }
      // Numeric float ^ integer
      if (base.type === 'num' && exp.type === 'num' && Number.isInteger(exp.value) && Math.abs(exp.value) <= 12) {
        const v = Math.pow(base.value, exp.value);
        if (Number.isFinite(v) && (!Number.isInteger(base.value) || exp.value >= 0)) return num(v);
      }
      // (a^b)^c -> a^(b*c) when c is integer or b is integer > 0 and c is -1
      if (base.type === 'pow') {
        const outerInt = er && er.q === 1;
        const innerRat = asRat(base.exp);
        if (outerInt || (base.base.type === 'const' && base.base.name === 'e') || (innerRat && er && innerRat.p % 2 === 1 && er.q % 2 === 1)) {
          return simplifyOnce(pow(base.base, simplifyOnce(mul(base.exp, exp), depth + 1)), depth + 1);
        }
      }
      // (a*b)^k -> a^k * b^k when k is integer (and small or -1)
      if (base.type === 'mul' && er && er.q === 1 && (er.p === -1 || Math.abs(er.p) <= 6)) {
        return simplifyOnce(mul(...base.args.map((f) => pow(f, exp))), depth + 1);
      }
      // e^(k * ln(u)) -> u^k
      if (base.type === 'const' && base.name === 'e') {
        if (exp.type === 'fn' && exp.name === 'ln') return exp.arg;
      }
      // sqrt(u)^2 -> u (when integer even power)
      if (base.type === 'fn' && base.name === 'sqrt' && er && er.q === 1 && er.p % 2 === 0) {
        return simplifyOnce(pow(base.arg, num(er.p / 2)), depth + 1);
      }
      return pow(base, exp);
    }
    case 'mul': {
      const flat: Expr[] = [];
      for (const a of e.args) {
        const s = simplifyOnce(a, depth + 1);
        if (s.type === 'mul') flat.push(...s.args);
        else flat.push(s);
      }

      let rat: Rat | null = { p: 1, q: 1 };
      let floatCoeff = 1;
      const powerMap = new Map<string, { base: Expr; expTerms: Expr[] }>();

      for (const f of flat) {
        const fr = asRat(f);
        if (fr) {
          if (fr.p === 0) return ZERO;
          if (rat) {
            const next = ratMul(rat, fr);
            if (next) { rat = next; continue; }
            floatCoeff *= rat.p / rat.q;
            rat = null;
          }
          floatCoeff *= fr.p / fr.q;
          continue;
        }
        if (f.type === 'num') {
          if (f.value === 0) return ZERO;
          if (rat) { floatCoeff *= rat.p / rat.q; rat = null; }
          floatCoeff *= f.value;
          continue;
        }
        let b: Expr = f;
        let ex: Expr = ONE;
        if (f.type === 'pow') {
          b = f.base;
          ex = f.exp;
        } else if (f.type === 'fn' && f.name === 'sqrt') {
          // Keep sqrt as power 1/2 only if same base already exists
          const baseKey = exprKey(f.arg);
          if (powerMap.has(baseKey)) {
            b = f.arg;
            ex = ratToExpr({ p: 1, q: 2 });
          }
        }
        const key = exprKey(b);
        const existing = powerMap.get(key);
        if (existing) {
          existing.expTerms.push(ex);
        } else {
          powerMap.set(key, { base: b, expTerms: [ex] });
        }
      }

      const factors: Expr[] = [];
      const hasZero = (rat && rat.p === 0) || (!rat && floatCoeff === 0);
      if (hasZero) return ZERO;

      const entries = Array.from(powerMap.values());
      for (const entry of entries) {
        const totalExp =
          entry.expTerms.length === 1
            ? entry.expTerms[0]
            : simplifyOnce(add(...entry.expTerms), depth + 1);
        const er = asRat(totalExp);
        if (er && er.p === 0) continue;
        if (er && er.p === 1 && er.q === 1) {
          factors.push(entry.base);
        } else {
          factors.push(simplifyOnce(pow(entry.base, totalExp), depth + 1));
        }
      }

      factors.sort((a, b) => {
        const ra = mulSortRank(a);
        const rb = mulSortRank(b);
        if (ra !== rb) return ra - rb;
        return exprKey(a).localeCompare(exprKey(b));
      });

      // Distribute pure -1 into a sum if it's the only factor? Keep clean: -1 * (a + b) -> -a - b only for small sums
      if (factors.length === 1 && factors[0].type === 'add' && factors[0].args.length <= 4) {
        if (rat && rat.p === -1 && rat.q === 1) {
          return simplifyOnce(add(...factors[0].args.map((t) => mul(NEG_ONE, t))), depth + 1);
        }
      }

      const out: Expr[] = [];
      if (rat) {
        if (!(rat.p === 1 && rat.q === 1)) {
          if (rat.p !== 1) out.push(num(rat.p));
          if (rat.q !== 1) out.push(pow(num(rat.q), NEG_ONE));
        }
      } else if (floatCoeff !== 1) {
        out.push(num(floatCoeff));
      }
      out.push(...factors);

      if (out.length === 0) return ONE;
      if (out.length === 1) return out[0];
      return mul(...out);
    }
    case 'add': {
      const flat: Expr[] = [];
      for (const a of e.args) {
        const s = simplifyOnce(a, depth + 1);
        if (s.type === 'add') flat.push(...s.args);
        else flat.push(s);
      }

      let constRat: Rat | null = { p: 0, q: 1 };
      let constFloat = 0;
      const groups = new Map<string, { rest: Expr; rat: Rat | null; flt: number }>();

      for (const t of flat) {
        const { rat, coeff, rest } = splitCoeff(t);
        if (rest.type === 'num' && rest.value === 1) {
          if (rat && constRat) {
            const sum = ratAdd(constRat, rat);
            if (sum) { constRat = sum; continue; }
            constFloat += constRat.p / constRat.q;
            constRat = null;
          }
          constFloat += coeff;
          continue;
        }
        const key = exprKey(rest);
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, { rest, rat, flt: rat ? 0 : coeff });
        } else if (existing.rat && rat) {
          const sum = ratAdd(existing.rat, rat);
          if (sum) {
            existing.rat = sum;
          } else {
            existing.flt = existing.rat.p / existing.rat.q + coeff;
            existing.rat = null;
          }
        } else {
          if (existing.rat) {
            existing.flt = existing.rat.p / existing.rat.q;
            existing.rat = null;
          }
          existing.flt += coeff;
        }
      }

      const terms: Expr[] = [];
      for (const g of groups.values()) {
        if (g.rat) {
          if (g.rat.p === 0) continue;
          if (g.rat.p === 1 && g.rat.q === 1) terms.push(g.rest);
          else terms.push(simplifyOnce(mul(ratToExpr(g.rat), g.rest), depth + 1));
        } else {
          if (Math.abs(g.flt) < 1e-13) continue;
          if (Math.abs(g.flt - 1) < 1e-13) terms.push(g.rest);
          else terms.push(simplifyOnce(mul(num(g.flt), g.rest), depth + 1));
        }
      }

      if (constRat) {
        if (constRat.p !== 0) terms.push(ratToExpr(constRat));
      } else if (Math.abs(constFloat) >= 1e-13) {
        terms.push(num(constFloat));
      }

      if (terms.length === 0) return ZERO;
      if (terms.length === 1) return terms[0];

      terms.sort((a, b) => {
        const ra = addSortRank(a);
        const rb = addSortRank(b);
        if (ra !== rb) return rb - ra;
        return exprKey(a).localeCompare(exprKey(b));
      });
      return add(...terms);
    }
  }
}

export function simplify(e: Expr): Expr {
  let cur = e;
  for (let i = 0; i < 3; i++) {
    const next = simplifyOnce(cur, 0);
    if (exprKey(next) === exprKey(cur)) return next;
    cur = next;
  }
  return cur;
}

// ---------------- Polynomial Helpers ----------------

export function toPolynomial(e: Expr, v: string, maxDeg = 12): number[] | null {
  const s = simplify(e);
  if (!dependsOn(s, v)) {
    const val = evaluate(s);
    return Number.isFinite(val) ? [val] : null;
  }
  if (s.type === 'var' && s.name === v) return [0, 1];
  if (s.type === 'add') {
    let acc: number[] = [0];
    for (const a of s.args) {
      const p = toPolynomial(a, v, maxDeg);
      if (!p) return null;
      acc = polyAdd(acc, p);
    }
    return polyTrim(acc);
  }
  if (s.type === 'mul') {
    let acc: number[] = [1];
    for (const f of s.args) {
      const p = toPolynomial(f, v, maxDeg);
      if (!p) return null;
      if (acc.length - 1 + p.length - 1 > maxDeg) return null;
      acc = polyMul(acc, p);
    }
    return polyTrim(acc);
  }
  if (s.type === 'pow') {
    const er = asRat(s.exp);
    if (!er || er.q !== 1 || er.p < 0 || er.p > maxDeg) return null;
    const base = toPolynomial(s.base, v, maxDeg);
    if (!base) return null;
    if ((base.length - 1) * er.p > maxDeg) return null;
    let acc: number[] = [1];
    for (let i = 0; i < er.p; i++) acc = polyMul(acc, base);
    return polyTrim(acc);
  }
  return null;
}

export function polyTrim(c: number[]): number[] {
  const out = [...c];
  while (out.length > 1 && Math.abs(out[out.length - 1]) < 1e-11) out.pop();
  return out.map((x) => (Math.abs(x) < 1e-11 ? 0 : x));
}

export function polyAdd(a: number[], b: number[]): number[] {
  const len = Math.max(a.length, b.length);
  const out = new Array<number>(len).fill(0);
  for (let i = 0; i < a.length; i++) out[i] += a[i];
  for (let i = 0; i < b.length; i++) out[i] += b[i];
  return polyTrim(out);
}

export function polyMul(a: number[], b: number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      out[i + j] += a[i] * b[j];
    }
  }
  return polyTrim(out);
}

export function polyDiv(a: number[], b: number[]): { q: number[]; r: number[] } | null {
  const dividend = polyTrim(a);
  const divisor = polyTrim(b);
  if (divisor.length === 1 && Math.abs(divisor[0]) < 1e-12) return null;
  const r = [...dividend];
  const dDeg = divisor.length - 1;
  const dLead = divisor[dDeg];
  const qLen = Math.max(1, dividend.length - dDeg);
  const q = new Array<number>(qLen).fill(0);

  for (let i = r.length - 1; i >= dDeg; i--) {
    const coef = r[i] / dLead;
    q[i - dDeg] = coef;
    for (let j = 0; j <= dDeg; j++) {
      r[i - dDeg + j] -= coef * divisor[j];
    }
  }
  return { q: polyTrim(q), r: polyTrim(r) };
}

export function polyToExpr(coeffs: number[], v: string): Expr {
  const c = polyTrim(coeffs);
  const terms: Expr[] = [];
  for (let i = c.length - 1; i >= 0; i--) {
    if (Math.abs(c[i]) < 1e-11) continue;
    const r = approxRat(c[i], 1000, 1e-9);
    const ce = r ? ratToExpr(r) : num(Number(c[i].toFixed(8)));
    if (i === 0) terms.push(ce);
    else if (i === 1) terms.push(mul(ce, vr(v)));
    else terms.push(mul(ce, pow(vr(v), num(i))));
  }
  if (terms.length === 0) return ZERO;
  return simplify(add(...terms));
}

function multiplyTermLists(a: Expr[], b: Expr[]): Expr[] | null {
  if (a.length * b.length > 64) return null;
  const next: Expr[] = [];
  for (const t1 of a) {
    for (const t2 of b) {
      next.push(simplify(mul(t1, t2)));
    }
  }
  const combined = simplify(add(...next));
  return combined.type === 'add' ? combined.args : [combined];
}

export function expandExpr(e: Expr, depth = 0): Expr {
  if (depth > 18) return e;
  const s = simplify(e);
  if (s.type === 'add') return simplify(add(...s.args.map((a) => expandExpr(a, depth + 1))));
  if (s.type === 'pow') {
    const er = asRat(s.exp);
    const base = expandExpr(s.base, depth + 1);
    if (er && er.q === 1 && er.p >= 2 && er.p <= 8 && base.type === 'add' && base.args.length <= 5) {
      const baseTerms = base.args;
      let acc: Expr[] = baseTerms;
      for (let i = 1; i < er.p; i++) {
        const next = multiplyTermLists(acc, baseTerms);
        if (!next) return pow(base, s.exp);
        acc = next;
      }
      return simplify(add(...acc));
    }
    return pow(base, s.exp);
  }
  if (s.type === 'mul') {
    const factors = s.args.map((f) => expandExpr(f, depth + 1));
    let terms: Expr[] = [ONE];
    for (const f of factors) {
      const fTerms = f.type === 'add' ? f.args : [f];
      const next = multiplyTermLists(terms, fTerms);
      if (!next) return s;
      terms = next;
    }
    return simplify(add(...terms));
  }
  return s;
}

/**
 * Checks if `e` is linear in `v`: e = a * v + b, returning { a, b } as Exprs independent of v.
 */
export function matchLinear(e: Expr, v: string): { a: Expr; b: Expr } | null {
  const s = simplify(e);
  if (!dependsOn(s, v)) return null;
  if (s.type === 'var' && s.name === v) return { a: ONE, b: ZERO };
  if (s.type === 'mul') {
    let vCount = 0;
    const rest: Expr[] = [];
    for (const f of s.args) {
      if (f.type === 'var' && f.name === v) vCount++;
      else if (dependsOn(f, v)) return null;
      else rest.push(f);
    }
    if (vCount === 1) return { a: rest.length ? simplify(mul(...rest)) : ONE, b: ZERO };
    return null;
  }
  if (s.type === 'add') {
    const aTerms: Expr[] = [];
    const bTerms: Expr[] = [];
    for (const t of s.args) {
      if (!dependsOn(t, v)) {
        bTerms.push(t);
      } else {
        const m = matchLinear(t, v);
        if (!m) return null;
        aTerms.push(m.a);
        bTerms.push(m.b);
      }
    }
    if (aTerms.length === 0) return null;
    const a = simplify(add(...aTerms));
    const b = bTerms.length ? simplify(add(...bTerms)) : ZERO;
    const ar = asRat(a);
    if (ar && ar.p === 0) return null;
    return { a, b };
  }
  return null;
}

// ---------------- Clean LaTeX Formatter ----------------

const FN_LATEX: Record<string, string> = {
  sin: '\\sin', cos: '\\cos', tan: '\\tan',
  csc: '\\csc', sec: '\\sec', cot: '\\cot',
  asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan',
  acsc: '\\operatorname{arccsc}', asec: '\\operatorname{arcsec}', acot: '\\operatorname{arccot}',
  sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
  csch: '\\operatorname{csch}', sech: '\\operatorname{sech}', coth: '\\coth',
  ln: '\\ln', log10: '\\log', log2: '\\log_2',
  exp: '\\exp',
};

function isSimpleAtom(e: Expr): boolean {
  if (e.type === 'num') return e.value >= 0;
  if (e.type === 'var' || e.type === 'const') return true;
  return false;
}

function splitNumDen(e: Expr): { sign: number; numFactors: Expr[]; denFactors: Expr[] } {
  let sign = 1;
  const numFactors: Expr[] = [];
  const denFactors: Expr[] = [];
  const items = e.type === 'mul' ? e.args : [e];

  for (const f of items) {
    if (f.type === 'num') {
      if (f.value < 0) sign *= -1;
      const av = Math.abs(f.value);
      if (av !== 1) numFactors.push(num(av));
      continue;
    }
    if (f.type === 'pow') {
      const er = asRat(f.exp);
      if (er && er.p < 0) {
        const posExp = { p: -er.p, q: er.q };
        if (posExp.p === 1 && posExp.q === 1) {
          denFactors.push(f.base);
        } else {
          denFactors.push(pow(f.base, ratToExpr(posExp)));
        }
        continue;
      }
      if (f.exp.type === 'num' && f.exp.value < 0) {
        const av = -f.exp.value;
        denFactors.push(av === 1 ? f.base : pow(f.base, num(av)));
        continue;
      }
    }
    numFactors.push(f);
  }
  return { sign, numFactors, denFactors };
}

function formatFactorList(factors: Expr[], wrapSingleAdd = true): string {
  if (factors.length === 0) return '1';
  if (factors.length === 1 && factors[0].type === 'add' && !wrapSingleAdd) {
    return toLatex(factors[0]);
  }
  let out = '';
  for (let i = 0; i < factors.length; i++) {
    const f = factors[i];
    const prev = i > 0 ? factors[i - 1] : null;
    let piece = toLatex(f);
    if (f.type === 'add') piece = `\\left(${piece}\\right)`;
    else if (f.type === 'num' && f.value < 0) piece = `\\left(${piece}\\right)`;

    if (prev) {
      const prevEndsDigit = /\d$/.test(out) || prev.type === 'num';
      const curStartsDigit = f.type === 'num' || (f.type === 'pow' && f.base.type === 'num');
      const prevIsFn = prev.type === 'fn' && prev.name !== 'sqrt' && prev.name !== 'cbrt' && prev.name !== 'abs';
      const curIsVarOrFn = f.type === 'var' || f.type === 'fn' || f.type === 'const';
      const prevIsConstOrVar = prev.type === 'var' || prev.type === 'const' || (prev.type === 'pow' && (prev.base.type === 'var' || prev.base.type === 'const'));
      if (prevEndsDigit && curStartsDigit) {
        out += ` \\cdot ${piece}`;
      } else if (prev.type === 'pow' && prev.base.type === 'num' && curStartsDigit) {
        out += ` \\cdot ${piece}`;
      } else if (prevIsFn && (curIsVarOrFn || f.type === 'pow')) {
        out += ` ${piece}`;
      } else if (prev.type === 'const' && prev.name === 'pi' && f.type === 'var') {
        out += ` ${piece}`;
      } else if (prevIsConstOrVar && f.type === 'pow' && f.base.type === 'num') {
        out += ` \\cdot ${piece}`;
      } else if (prev.type === 'fn' && f.type === 'add') {
        out += piece;
      } else {
        out += piece.startsWith('\\') && /[a-zA-Z]$/.test(out) ? ` ${piece}` : piece;
      }
    } else {
      out = piece;
    }
  }
  return out;
}

export function toLatex(e: Expr): string {
  switch (e.type) {
    case 'num':
      return formatNumber(e.value);
    case 'var':
      return e.name === 'theta' ? '\\theta' : e.name;
    case 'const':
      if (e.name === 'pi') return '\\pi';
      if (e.name === 'inf') return '\\infty';
      return 'e';
    case 'add': {
      if (e.args.length === 0) return '0';
      let out = '';
      for (let i = 0; i < e.args.length; i++) {
        const term = e.args[i];
        const { sign } = splitNumDen(term);
        if (i === 0) {
          out += toLatex(term);
        } else if (sign < 0) {
          const posTerm = simplify(neg(term));
          const s = toLatex(posTerm);
          out += s.startsWith('-') ? ` + ${s.slice(1)}` : ` - ${s}`;
        } else {
          out += ` + ${toLatex(term)}`;
        }
      }
      return out;
    }
    case 'mul': {
      const { sign, numFactors, denFactors } = splitNumDen(e);
      const prefix = sign < 0 ? '-' : '';
      if (denFactors.length === 0) {
        return `${prefix}${formatFactorList(numFactors)}`;
      }
      const top = formatFactorList(numFactors, false);
      const bot = formatFactorList(denFactors, false);
      return `${prefix}\\frac{${top}}{${bot}}`;
    }
    case 'pow': {
      const er = asRat(e.exp);
      if (er && er.p === 1 && er.q === 2) {
        return `\\sqrt{${toLatex(e.base)}}`;
      }
      if (er && er.p === 1 && er.q === 3) {
        return `\\sqrt[3]{${toLatex(e.base)}}`;
      }
      if (er && er.p < 0) {
        const posExp = { p: -er.p, q: er.q };
        const bot = posExp.p === 1 && posExp.q === 1 ? toLatex(e.base) : toLatex(pow(e.base, ratToExpr(posExp)));
        return `\\frac{1}{${bot}}`;
      }
      // Pretty trig power: sin(x)^2 -> \sin^{2}(x)
      if (e.base.type === 'fn' && er && er.q === 1 && er.p >= 2 && ['sin', 'cos', 'tan', 'csc', 'sec', 'cot', 'sinh', 'cosh', 'tanh'].includes(e.base.name)) {
        return `${FN_LATEX[e.base.name]}^{${er.p}}\\left(${toLatex(e.base.arg)}\\right)`;
      }
      const baseStr = isSimpleAtom(e.base) ? toLatex(e.base) : `\\left(${toLatex(e.base)}\\right)`;
      const expStr = er && er.q !== 1 ? `${er.p}/${er.q}` : toLatex(e.exp);
      return `${baseStr}^{${expStr}}`;
    }
    case 'fn': {
      if (e.name === 'sqrt') return `\\sqrt{${toLatex(e.arg)}}`;
      if (e.name === 'cbrt') return `\\sqrt[3]{${toLatex(e.arg)}}`;
      if (e.name === 'abs') return `\\left|${toLatex(e.arg)}\\right|`;
      if (e.name === 'fact') {
        const a = isSimpleAtom(e.arg) ? toLatex(e.arg) : `\\left(${toLatex(e.arg)}\\right)`;
        return `${a}!`;
      }
      if (e.name === 'ln' && e.arg.type === 'fn' && e.arg.name === 'abs') {
        return `\\ln\\left|${toLatex(e.arg.arg)}\\right|`;
      }
      if (e.name === 'floor') return `\\lfloor ${toLatex(e.arg)} \\rfloor`;
      if (e.name === 'ceil') return `\\lceil ${toLatex(e.arg)} \\rceil`;
      const cmd = FN_LATEX[e.name] || `\\operatorname{${e.name}}`;
      const argStr = toLatex(e.arg);
      if (isSimpleAtom(e.arg) && (e.name === 'ln' || e.name === 'log10')) {
        return `${cmd}(${argStr})`;
      }
      return `${cmd}\\left(${argStr}\\right)`;
    }
  }
}

export function pickPrimaryVar(e: Expr, preferred?: string): string {
  if (preferred && dependsOn(e, preferred)) return preferred;
  const vars = Array.from(collectVars(e));
  if (vars.length === 0) return preferred || 'x';
  for (const cand of ['x', 't', 'u', 'y', 'n', 'theta', 's', 'r', 'z']) {
    if (vars.includes(cand)) return cand;
  }
  return vars[0];
}
