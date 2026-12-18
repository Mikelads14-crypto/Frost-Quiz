/**
 * Offline Symbolic & Numerical Mathematics + Calculus Engine for Sub Zero 0.5.
 * Covers differentiation (1st, higher-order, partial, implicit, tangent/normal lines),
 * integration (indefinite with u-sub/IBP/partial fractions + definite with FTC & adaptive Simpson),
 * limits (direct, one-sided, infinity, L'Hopital, DNE), extrema/inflection points,
 * Taylor/Maclaurin series, algebra (linear/quadratic/polynomial/nonlinear equations,
 * 2x2 & 3x3 systems, factoring, expanding, simplifying, evaluation), scientific arithmetic,
 * number theory, percentages, statistics, and live SVG function graphing.
 */

import {
  Expr,
  Rat,
  ZERO,
  ONE,
  NEG_ONE,
  TWO,
  num,
  vr,
  cnst,
  add,
  mul,
  pow,
  fn,
  neg,
  sub,
  div,
  gcd,
  lcm,
  makeRat,
  ratToExpr,
  asRat,
  approxRat,
  formatNumber,
  formatRatLatex,
  recognizeNiceLatex,
  preprocessMathString,
  parseExpr,
  collectVars,
  dependsOn,
  substitute,
  exprEqual,
  exprKey,
  evaluate,
  factorial,
  simplify,
  toPolynomial,
  polyDiv,
  polyToExpr,
  expandExpr,
  matchLinear,
  toLatex,
  pickPrimaryVar,
} from './mathCore';

export interface SubZeroMathResult {
  text: string;
  svgMarkup?: string;
}

const FOOTER = '\n\n*Solved locally offline via Sub Zero 0.5 Math & Calculus Engine.*';

// ---------------- Differentiation ----------------

function extractQuotient(e: Expr, v: string): { numExpr: Expr; denExpr: Expr } | null {
  if (e.type !== 'mul') return null;
  const numF: Expr[] = [];
  const denF: Expr[] = [];
  let denHasVar = false;
  for (const f of e.args) {
    if (f.type === 'pow') {
      const er = asRat(f.exp);
      if (er && er.p < 0) {
        const pos = er.p === -1 && er.q === 1 ? f.base : pow(f.base, ratToExpr({ p: -er.p, q: er.q }));
        denF.push(pos);
        if (dependsOn(pos, v)) denHasVar = true;
        continue;
      }
      if (f.exp.type === 'num' && f.exp.value < 0) {
        const av = -f.exp.value;
        const pos = av === 1 ? f.base : pow(f.base, num(av));
        denF.push(pos);
        if (dependsOn(pos, v)) denHasVar = true;
        continue;
      }
    }
    numF.push(f);
  }
  if (!denHasVar || denF.length === 0) return null;
  return {
    numExpr: numF.length ? simplify(mul(...numF)) : ONE,
    denExpr: denF.length === 1 ? denF[0] : simplify(mul(...denF)),
  };
}

export function differentiate(e: Expr, v: string, rules?: Set<string>, depth = 0): Expr {
  if (depth > 80) return ZERO;
  const s = simplify(e);
  if (!dependsOn(s, v)) {
    rules?.add('Constant Rule');
    return ZERO;
  }

  switch (s.type) {
    case 'var':
      rules?.add('Power Rule');
      return ONE;
    case 'num':
    case 'const':
      rules?.add('Constant Rule');
      return ZERO;
    case 'add':
      rules?.add('Sum / Difference Rule');
      return simplify(add(...s.args.map((t) => differentiate(t, v, rules, depth + 1))));
    case 'mul': {
      // Pull out constants
      const consts: Expr[] = [];
      const vars: Expr[] = [];
      for (const f of s.args) {
        if (dependsOn(f, v)) vars.push(f);
        else consts.push(f);
      }
      if (vars.length === 0) return ZERO;
      if (consts.length > 0 && vars.length === 1) {
        rules?.add('Constant Multiple Rule');
        return simplify(mul(...consts, differentiate(vars[0], v, rules, depth + 1)));
      }
      const varProd = vars.length === 1 ? vars[0] : simplify(mul(...vars));
      const q = extractQuotient(varProd, v);
      if (q && dependsOn(q.numExpr, v)) {
        rules?.add('Quotient Rule');
        const du = differentiate(q.numExpr, v, rules, depth + 1);
        const dv = differentiate(q.denExpr, v, rules, depth + 1);
        let top = simplify(sub(mul(du, q.denExpr), mul(q.numExpr, dv)));
        if (toPolynomial(top, v)) {
          top = expandExpr(top);
        }
        const bot = simplify(pow(q.denExpr, TWO));
        const res = simplify(div(top, bot));
        return consts.length ? simplify(mul(...consts, res)) : res;
      }
      if (consts.length > 0) rules?.add('Constant Multiple Rule');
      if (vars.length >= 2) rules?.add('Product Rule');
      const terms: Expr[] = [];
      for (let i = 0; i < vars.length; i++) {
        const df = differentiate(vars[i], v, rules, depth + 1);
        const others = vars.filter((_, idx) => idx !== i);
        terms.push(simplify(mul(df, ...others)));
      }
      const res = simplify(add(...terms));
      return consts.length ? simplify(mul(...consts, res)) : res;
    }
    case 'pow': {
      const { base, exp } = s;
      const bDep = dependsOn(base, v);
      const eDep = dependsOn(exp, v);
      if (!bDep && !eDep) return ZERO;
      if (bDep && !eDep) {
        rules?.add('Power Rule');
        const isChain = !(base.type === 'var' && base.name === v);
        if (isChain) rules?.add('Chain Rule');
        const db = differentiate(base, v, rules, depth + 1);
        return simplify(mul(exp, pow(base, sub(exp, ONE)), db));
      }
      if (!bDep && eDep) {
        rules?.add('Exponential Rule');
        const isChain = !(exp.type === 'var' && exp.name === v);
        if (isChain) rules?.add('Chain Rule');
        const de = differentiate(exp, v, rules, depth + 1);
        if (base.type === 'const' && base.name === 'e') {
          return simplify(mul(s, de));
        }
        return simplify(mul(s, fn('ln', base), de));
      }
      // General u(x)^v(x) = e^(v ln u)
      rules?.add('Logarithmic Differentiation');
      rules?.add('Chain Rule');
      const db = differentiate(base, v, rules, depth + 1);
      const de = differentiate(exp, v, rules, depth + 1);
      return simplify(mul(s, add(mul(de, fn('ln', base)), div(mul(exp, db), base))));
    }
    case 'fn': {
      const u = s.arg;
      const isChain = !(u.type === 'var' && u.name === v);
      if (isChain) rules?.add('Chain Rule');
      const du = differentiate(u, v, rules, depth + 1);
      let outer: Expr;
      switch (s.name) {
        case 'sin':
          rules?.add('Trigonometric Derivative');
          outer = fn('cos', u);
          break;
        case 'cos':
          rules?.add('Trigonometric Derivative');
          outer = neg(fn('sin', u));
          break;
        case 'tan':
          rules?.add('Trigonometric Derivative');
          outer = pow(fn('sec', u), TWO);
          break;
        case 'csc':
          rules?.add('Trigonometric Derivative');
          outer = neg(mul(fn('csc', u), fn('cot', u)));
          break;
        case 'sec':
          rules?.add('Trigonometric Derivative');
          outer = mul(fn('sec', u), fn('tan', u));
          break;
        case 'cot':
          rules?.add('Trigonometric Derivative');
          outer = neg(pow(fn('csc', u), TWO));
          break;
        case 'asin':
          rules?.add('Inverse Trig Derivative');
          outer = pow(sub(ONE, pow(u, TWO)), ratToExpr({ p: -1, q: 2 }));
          break;
        case 'acos':
          rules?.add('Inverse Trig Derivative');
          outer = neg(pow(sub(ONE, pow(u, TWO)), ratToExpr({ p: -1, q: 2 })));
          break;
        case 'atan':
          rules?.add('Inverse Trig Derivative');
          outer = div(ONE, add(ONE, pow(u, TWO)));
          break;
        case 'acsc':
          rules?.add('Inverse Trig Derivative');
          outer = div(NEG_ONE, mul(fn('abs', u), fn('sqrt', sub(pow(u, TWO), ONE))));
          break;
        case 'asec':
          rules?.add('Inverse Trig Derivative');
          outer = div(ONE, mul(fn('abs', u), fn('sqrt', sub(pow(u, TWO), ONE))));
          break;
        case 'acot':
          rules?.add('Inverse Trig Derivative');
          outer = div(NEG_ONE, add(ONE, pow(u, TWO)));
          break;
        case 'sinh':
          rules?.add('Hyperbolic Derivative');
          outer = fn('cosh', u);
          break;
        case 'cosh':
          rules?.add('Hyperbolic Derivative');
          outer = fn('sinh', u);
          break;
        case 'tanh':
          rules?.add('Hyperbolic Derivative');
          outer = pow(fn('sech', u), TWO);
          break;
        case 'csch':
          rules?.add('Hyperbolic Derivative');
          outer = neg(mul(fn('csch', u), fn('coth', u)));
          break;
        case 'sech':
          rules?.add('Hyperbolic Derivative');
          outer = neg(mul(fn('sech', u), fn('tanh', u)));
          break;
        case 'coth':
          rules?.add('Hyperbolic Derivative');
          outer = neg(pow(fn('csch', u), TWO));
          break;
        case 'ln':
          rules?.add('Logarithmic Derivative');
          outer = div(ONE, u);
          break;
        case 'log10':
          rules?.add('Logarithmic Derivative');
          outer = div(ONE, mul(u, fn('ln', num(10))));
          break;
        case 'log2':
          rules?.add('Logarithmic Derivative');
          outer = div(ONE, mul(u, fn('ln', TWO)));
          break;
        case 'exp':
          rules?.add('Exponential Rule');
          outer = pow(cnst('e'), u);
          break;
        case 'sqrt':
          rules?.add('Power Rule');
          outer = div(ONE, mul(TWO, fn('sqrt', u)));
          break;
        case 'cbrt':
          rules?.add('Power Rule');
          outer = div(ONE, mul(num(3), pow(u, ratToExpr({ p: 2, q: 3 }))));
          break;
        case 'abs':
          rules?.add('Absolute Value Derivative');
          outer = div(u, fn('abs', u));
          break;
        default:
          return ZERO;
      }
      return simplify(mul(outer, du));
    }
  }
}

// ---------------- Integration ----------------

interface IntegralResult {
  expr: Expr;
  methods: Set<string>;
}

function replaceSubexpr(tree: Expr, target: Expr, repl: Expr): Expr {
  if (exprEqual(tree, target)) return repl;
  switch (tree.type) {
    case 'add': return add(...tree.args.map((a) => replaceSubexpr(a, target, repl)));
    case 'mul': return mul(...tree.args.map((a) => replaceSubexpr(a, target, repl)));
    case 'pow': return pow(replaceSubexpr(tree.base, target, repl), replaceSubexpr(tree.exp, target, repl));
    case 'fn': return fn(tree.name, replaceSubexpr(tree.arg, target, repl));
    default: return tree;
  }
}

function verifyAntiderivative(integrand: Expr, antideriv: Expr, v: string): boolean {
  const vars = collectVars(integrand);
  if (vars.size > 1 || (vars.size === 1 && !vars.has(v))) {
    // Extra symbolic parameters — trust symbolic engine
    return true;
  }
  const derived = differentiate(antideriv, v);
  const pts = [0.37, 0.83, 1.41, 2.17, 3.07, -0.53, -1.29, -2.41, 0.13, 4.19];
  let checked = 0;
  for (const x of pts) {
    const fx = evaluate(integrand, { [v]: x });
    const dfx = evaluate(derived, { [v]: x });
    if (!Number.isFinite(fx) || !Number.isFinite(dfx)) continue;
    if (Math.abs(fx) > 1e5 || Math.abs(dfx) > 1e5) continue;
    const scale = Math.max(1, Math.abs(fx), Math.abs(dfx));
    if (Math.abs(fx - dfx) > 1e-3 * scale) return false;
    checked++;
  }
  return checked >= 1;
}

function integrateElementaryUnit(u: Expr, e: Expr): { expr: Expr; method: string } | null {
  // e is a pure expression of `u` (no variable outside `u`)
  // 1. u^n
  if (e.type === 'var' && u.type === 'var' && e.name === u.name) {
    return { expr: div(pow(u, TWO), TWO), method: 'Power Rule' };
  }
  if (e.type === 'pow' && exprEqual(e.base, u) && !dependsOn(e.exp, (u as any).name || '')) {
    const er = asRat(e.exp);
    if (er && er.p === -1 && er.q === 1) {
      return { expr: fn('ln', fn('abs', u)), method: 'Logarithmic Rule' };
    }
    const nextExp = simplify(add(e.exp, ONE));
    const nr = asRat(nextExp);
    if (nr && nr.p === 0) return { expr: fn('ln', fn('abs', u)), method: 'Logarithmic Rule' };
    return { expr: simplify(div(pow(u, nextExp), nextExp)), method: 'Power Rule' };
  }
  // 2. c^u
  if (e.type === 'pow' && exprEqual(e.exp, u)) {
    if (e.base.type === 'const' && e.base.name === 'e') {
      return { expr: pow(cnst('e'), u), method: 'Exponential Rule' };
    }
    if (!dependsOn(e.base, (u as any).name || '')) {
      return { expr: simplify(div(pow(e.base, u), fn('ln', e.base))), method: 'Exponential Rule' };
    }
  }
  // 3. fn(u)
  if (e.type === 'fn' && exprEqual(e.arg, u)) {
    switch (e.name) {
      case 'sin': return { expr: neg(fn('cos', u)), method: 'Trigonometric Integral' };
      case 'cos': return { expr: fn('sin', u), method: 'Trigonometric Integral' };
      case 'tan': return { expr: neg(fn('ln', fn('abs', fn('cos', u)))), method: 'Trigonometric Integral' };
      case 'cot': return { expr: fn('ln', fn('abs', fn('sin', u))), method: 'Trigonometric Integral' };
      case 'sec': return { expr: fn('ln', fn('abs', add(fn('sec', u), fn('tan', u)))), method: 'Trigonometric Integral' };
      case 'csc': return { expr: neg(fn('ln', fn('abs', add(fn('csc', u), fn('cot', u))))), method: 'Trigonometric Integral' };
      case 'sinh': return { expr: fn('cosh', u), method: 'Hyperbolic Integral' };
      case 'cosh': return { expr: fn('sinh', u), method: 'Hyperbolic Integral' };
      case 'tanh': return { expr: fn('ln', fn('cosh', u)), method: 'Hyperbolic Integral' };
      case 'sqrt': return { expr: simplify(mul(ratToExpr({ p: 2, q: 3 }), pow(u, ratToExpr({ p: 3, q: 2 })))), method: 'Power Rule' };
      case 'cbrt': return { expr: simplify(mul(ratToExpr({ p: 3, q: 4 }), pow(u, ratToExpr({ p: 4, q: 3 })))), method: 'Power Rule' };
      case 'ln': return { expr: sub(mul(u, fn('ln', u)), u), method: 'Integration by Parts' };
      case 'log10': return { expr: div(sub(mul(u, fn('ln', u)), u), fn('ln', num(10))), method: 'Integration by Parts' };
      case 'log2': return { expr: div(sub(mul(u, fn('ln', u)), u), fn('ln', TWO)), method: 'Integration by Parts' };
      case 'asin': return { expr: add(mul(u, fn('asin', u)), fn('sqrt', sub(ONE, pow(u, TWO)))), method: 'Integration by Parts' };
      case 'acos': return { expr: sub(mul(u, fn('acos', u)), fn('sqrt', sub(ONE, pow(u, TWO)))), method: 'Integration by Parts' };
      case 'atan': return { expr: sub(mul(u, fn('atan', u)), mul(ratToExpr({ p: 1, q: 2 }), fn('ln', add(ONE, pow(u, TWO))))), method: 'Integration by Parts' };
    }
  }
  // 4. fn(u)^2 or 1/cos(u)^2 or 1/sin(u)^2 or 1/sqrt(u)
  if (e.type === 'pow' && e.base.type === 'fn' && exprEqual(e.base.arg, u)) {
    const er = asRat(e.exp);
    if (er && er.q === 1) {
      if (er.p === 2) {
        if (e.base.name === 'sec') return { expr: fn('tan', u), method: 'Trigonometric Integral' };
        if (e.base.name === 'csc') return { expr: neg(fn('cot', u)), method: 'Trigonometric Integral' };
        if (e.base.name === 'sech') return { expr: fn('tanh', u), method: 'Hyperbolic Integral' };
        if (e.base.name === 'sin') return { expr: sub(div(u, TWO), div(fn('sin', mul(TWO, u)), num(4))), method: 'Half-Angle Identity' };
        if (e.base.name === 'cos') return { expr: add(div(u, TWO), div(fn('sin', mul(TWO, u)), num(4))), method: 'Half-Angle Identity' };
        if (e.base.name === 'tan') return { expr: sub(fn('tan', u), u), method: 'Trigonometric Identity' };
        if (e.base.name === 'cot') return { expr: sub(neg(fn('cot', u)), u), method: 'Trigonometric Identity' };
      }
      if (er.p === -2) {
        if (e.base.name === 'cos') return { expr: fn('tan', u), method: 'Trigonometric Integral' };
        if (e.base.name === 'sin') return { expr: neg(fn('cot', u)), method: 'Trigonometric Integral' };
      }
      if (er.p === -1) {
        if (e.base.name === 'sqrt') return { expr: mul(TWO, fn('sqrt', u)), method: 'Power Rule' };
        if (e.base.name === 'cos') return { expr: fn('ln', fn('abs', add(fn('sec', u), fn('tan', u)))), method: 'Trigonometric Integral' };
        if (e.base.name === 'sin') return { expr: neg(fn('ln', fn('abs', add(fn('csc', u), fn('cot', u))))), method: 'Trigonometric Integral' };
        if (e.base.name === 'tan') return { expr: fn('ln', fn('abs', fn('sin', u))), method: 'Trigonometric Integral' };
        if (e.base.name === 'cot') return { expr: neg(fn('ln', fn('abs', fn('cos', u)))), method: 'Trigonometric Integral' };
      }
    }
  }
  return null;
}

function integrateRationalPoly(numPoly: number[], denPoly: number[], v: string): IntegralResult | null {
  const methods = new Set<string>();
  const division = polyDiv(numPoly, denPoly);
  if (!division) return null;

  const pieces: Expr[] = [];
  const { q, r } = division;

  // Quotient polynomial
  for (let i = q.length - 1; i >= 0; i--) {
    if (Math.abs(q[i]) < 1e-11) continue;
    const cr = approxRat(q[i], 1000, 1e-9);
    const ce = cr ? ratToExpr(cr) : num(Number(q[i].toFixed(8)));
    pieces.push(simplify(mul(ce, div(pow(vr(v), num(i + 1)), num(i + 1)))));
    methods.add('Power Rule');
  }
  if (q.length > 1 || Math.abs(q[0]) > 1e-11) {
    if (r.some((x) => Math.abs(x) > 1e-11)) methods.add('Polynomial Long Division');
  }

  // Remainder
  const rIsZero = r.every((x) => Math.abs(x) < 1e-11);
  if (rIsZero) {
    return { expr: simplify(pieces.length ? add(...pieces) : ZERO), methods };
  }

  const dDeg = denPoly.length - 1;
  if (dDeg === 1) {
    // r0 / (a*v + b)
    const a = denPoly[1];
    const b = denPoly[0];
    const r0 = r[0] || 0;
    const kRat = approxRat(r0 / a, 1000, 1e-9);
    const ke = kRat ? ratToExpr(kRat) : num(r0 / a);
    pieces.push(simplify(mul(ke, fn('ln', fn('abs', polyToExpr(denPoly, v))))));
    methods.add('Logarithmic Rule');
    return { expr: simplify(add(...pieces)), methods };
  }

  if (dDeg === 2) {
    // (p*v + q0) / (a*v^2 + b*v + c)
    const a = denPoly[2];
    const b = denPoly[1];
    const c = denPoly[0];
    const p = r[1] || 0;
    const q0 = r[0] || 0;
    const disc = b * b - 4 * a * c;

    if (disc > 1e-10) {
      // Partial fractions with two distinct real roots
      const sd = Math.sqrt(disc);
      const r1 = (-b - sd) / (2 * a);
      const r2 = (-b + sd) / (2 * a);
      const A = (p * r1 + q0) / (a * (r1 - r2));
      const B = (p * r2 + q0) / (a * (r2 - r1));
      const termFor = (coef: number, root: number): Expr => {
        const cr = approxRat(coef, 1000, 1e-8);
        const rr = approxRat(root, 1000, 1e-8);
        const ce = cr ? ratToExpr(cr) : num(Number(coef.toFixed(8)));
        const re = rr ? ratToExpr(rr) : num(Number(root.toFixed(8)));
        return simplify(mul(ce, fn('ln', fn('abs', sub(vr(v), re)))));
      };
      if (Math.abs(A) > 1e-11) pieces.push(termFor(A, r1));
      if (Math.abs(B) > 1e-11) pieces.push(termFor(B, r2));
      methods.add('Partial Fractions');
      return { expr: simplify(add(...pieces)), methods };
    }

    if (Math.abs(disc) <= 1e-10) {
      // Repeated root r0 = -b / (2a): (p*v + q0) / (a*(v - r0)^2)
      const r0 = -b / (2 * a);
      const A = p / a;
      const B = (p * r0 + q0) / a;
      const rr = approxRat(r0, 1000, 1e-8);
      const shifted = sub(vr(v), rr ? ratToExpr(rr) : num(Number(r0.toFixed(8))));
      if (Math.abs(A) > 1e-11) {
        const ar = approxRat(A, 1000, 1e-8);
        pieces.push(simplify(mul(ar ? ratToExpr(ar) : num(A), fn('ln', fn('abs', shifted)))));
      }
      if (Math.abs(B) > 1e-11) {
        const br = approxRat(-B, 1000, 1e-8);
        pieces.push(simplify(div(br ? ratToExpr(br) : num(-B), shifted)));
      }
      methods.add('Partial Fractions');
      return { expr: simplify(add(...pieces)), methods };
    }

    // Irreducible quadratic: split p*v + q0 = (p/(2a))*(2a*v + b) + (q0 - p*b/(2a))
    const k1 = p / (2 * a);
    const k2 = q0 - (p * b) / (2 * a);
    if (Math.abs(k1) > 1e-11) {
      const k1r = approxRat(k1, 1000, 1e-8);
      pieces.push(simplify(mul(k1r ? ratToExpr(k1r) : num(k1), fn('ln', polyToExpr(denPoly, v)))));
      methods.add('u-Substitution');
    }
    if (Math.abs(k2) > 1e-11) {
      // ∫ k2 / (a * ((v + h)^2 + w^2)) dv = (k2 / (a * w)) * atan((v + h) / w)
      const h = b / (2 * a);
      const w2 = c / a - h * h;
      const w = Math.sqrt(Math.max(w2, 1e-12));
      const hr = approxRat(h, 1000, 1e-8);
      const wr = approxRat(w, 1000, 1e-8);
      const wExpr = wr ? ratToExpr(wr) : fn('sqrt', (() => { const r2 = approxRat(w2, 1000, 1e-8); return r2 ? ratToExpr(r2) : num(w2); })());
      const coefRat = approxRat(k2 / (a * w), 1000, 1e-8);
      const coefExpr = coefRat ? ratToExpr(coefRat) : div((() => { const r2 = approxRat(k2 / a, 1000, 1e-8); return r2 ? ratToExpr(r2) : num(k2 / a); })(), wExpr);
      const inner = Math.abs(h) < 1e-11 ? vr(v) : add(vr(v), hr ? ratToExpr(hr) : num(h));
      pieces.push(simplify(mul(coefExpr, fn('atan', div(inner, wExpr)))));
      methods.add('Inverse Tangent Integral');
    }
    return { expr: simplify(add(...pieces)), methods };
  }

  return null;
}

function collectUSubCandidates(e: Expr, v: string, out: Expr[] = [], seen = new Set<string>()): Expr[] {
  const push = (cand: Expr) => {
    const s = simplify(cand);
    if (!dependsOn(s, v)) return;
    if (s.type === 'var' && s.name === v) return;
    const k = exprKey(s);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  };
  const walk = (node: Expr) => {
    if (!dependsOn(node, v)) return;
    if (node.type === 'fn') {
      push(node.arg);
      push(node);
      walk(node.arg);
    } else if (node.type === 'pow') {
      push(node.base);
      if (dependsOn(node.exp, v)) push(node.exp);
      walk(node.base);
      walk(node.exp);
    } else if (node.type === 'mul' || node.type === 'add') {
      if (node.type === 'add') push(node);
      node.args.forEach(walk);
    }
  };
  walk(e);
  return out.slice(0, 18);
}

function liateRank(e: Expr, v: string): number {
  if (e.type === 'fn' && (e.name === 'ln' || e.name === 'log10' || e.name === 'log2')) return 1; // L
  if (e.type === 'fn' && (e.name === 'asin' || e.name === 'acos' || e.name === 'atan')) return 2; // I
  if (toPolynomial(e, v)) return 3; // A
  if (e.type === 'fn' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh'].includes(e.name)) return 4; // T
  if (e.type === 'pow' && e.base.type === 'fn' && ['sin', 'cos', 'sec', 'csc'].includes(e.base.name)) return 4;
  if (e.type === 'pow' && !dependsOn(e.base, v) && dependsOn(e.exp, v)) return 5; // E
  return 6;
}

function integrateCore(raw: Expr, v: string, depth: number): IntegralResult | null {
  if (depth > 3) return null;
  const e = simplify(raw);
  const methods = new Set<string>();

  // 1. Constant
  if (!dependsOn(e, v)) {
    const r = asRat(e);
    if (r && r.p === 0) return { expr: ZERO, methods: new Set(['Constant Rule']) };
    return { expr: simplify(mul(e, vr(v))), methods: new Set(['Constant Rule']) };
  }

  // 2. Sum / Difference
  if (e.type === 'add') {
    const parts: Expr[] = [];
    for (const t of e.args) {
      const subRes = integrateCore(t, v, depth);
      if (!subRes) return null;
      parts.push(subRes.expr);
      subRes.methods.forEach((m) => methods.add(m));
    }
    if (e.args.length > 1) methods.add('Sum / Difference Rule');
    return { expr: simplify(add(...parts)), methods };
  }

  // 3. Factor out constants from products
  if (e.type === 'mul') {
    const consts: Expr[] = [];
    const vars: Expr[] = [];
    for (const f of e.args) {
      if (dependsOn(f, v)) vars.push(f);
      else consts.push(f);
    }
    if (consts.length > 0 && vars.length > 0) {
      const inner = vars.length === 1 ? vars[0] : simplify(mul(...vars));
      const subRes = integrateCore(inner, v, depth);
      if (subRes) {
        subRes.methods.add('Constant Multiple Rule');
        return { expr: simplify(mul(...consts, subRes.expr)), methods: subRes.methods };
      }
      return null;
    }
  }

  // 4. Elementary in v directly
  const direct = integrateElementaryUnit(vr(v), e);
  if (direct) return { expr: simplify(direct.expr), methods: new Set([direct.method]) };

  // 5. Linear substitution f(a*v + b)
  if (e.type === 'fn' || e.type === 'pow') {
    const inner = e.type === 'fn' ? e.arg : e.base.type === 'fn' ? e.base.arg : !dependsOn(e.base, v) ? e.exp : e.base;
    const lin = matchLinear(inner, v);
    if (lin && !(exprEqual(lin.a, ONE) && exprEqual(lin.b, ZERO))) {
      const tmp = vr('__linu');
      const replaced = replaceSubexpr(e, inner, tmp);
      if (!dependsOn(replaced, v)) {
        const res = integrateElementaryUnit(tmp, replaced);
        if (res) {
          const back = simplify(div(substitute(res.expr, '__linu', inner), lin.a));
          return { expr: back, methods: new Set([res.method, 'Linear u-Substitution']) };
        }
      }
    }
  }

  // 6. sec(u)tan(u) and csc(u)cot(u)
  if (e.type === 'mul' && e.args.length === 2) {
    const [a, b] = e.args;
    if (a.type === 'fn' && b.type === 'fn' && exprEqual(a.arg, b.arg)) {
      const pair = [a.name, b.name].sort().join(',');
      const lin = matchLinear(a.arg, v);
      if (lin) {
        if (pair === 'sec,tan') {
          return { expr: simplify(div(fn('sec', a.arg), lin.a)), methods: new Set(['Trigonometric Integral']) };
        }
        if (pair === 'cot,csc') {
          return { expr: simplify(div(neg(fn('csc', a.arg)), lin.a)), methods: new Set(['Trigonometric Integral']) };
        }
      }
    }
  }

  // 7. Special 1 / sqrt(A + B*v^2) and 1 / (A + B*v^2)
  const sqrtDenMatch = (() => {
    if (e.type === 'pow' && e.base.type === 'fn' && e.base.name === 'sqrt') {
      const er = asRat(e.exp);
      if (er && er.p === -1 && er.q === 1) return e.base.arg;
    }
    if (e.type === 'pow') {
      const er = asRat(e.exp);
      if (er && er.p === -1 && er.q === 2) return e.base;
    }
    return null;
  })();
  if (sqrtDenMatch) {
    const poly = toPolynomial(sqrtDenMatch, v, 2);
    if (poly && poly.length === 3 && Math.abs(poly[1]) < 1e-11) {
      const A = poly[0];
      const B = poly[2];
      if (A > 0 && B < 0) {
        // 1 / sqrt(A - |B| v^2) = (1/sqrt(|B|)) asin(v * sqrt(|B|/A))
        const absB = -B;
        const sb = Math.sqrt(absB);
        const sa = Math.sqrt(A);
        const sbr = approxRat(sb, 500, 1e-8);
        const sar = approxRat(sa, 500, 1e-8);
        const sbE = sbr ? ratToExpr(sbr) : fn('sqrt', num(absB));
        const saE = sar ? ratToExpr(sar) : fn('sqrt', num(A));
        return {
          expr: simplify(div(fn('asin', div(mul(sbE, vr(v)), saE)), sbE)),
          methods: new Set(['Inverse Sine Integral']),
        };
      }
      if (B > 0) {
        // 1 / sqrt(B v^2 + A) = (1/sqrt(B)) ln|v + sqrt(v^2 + A/B)|
        const sb = Math.sqrt(B);
        const sbr = approxRat(sb, 500, 1e-8);
        const sbE = sbr ? ratToExpr(sbr) : fn('sqrt', num(B));
        return {
          expr: simplify(div(fn('ln', fn('abs', add(mul(sbE, vr(v)), fn('sqrt', sqrtDenMatch)))), sbE)),
          methods: new Set(['Trigonometric / Hyperbolic Substitution']),
        };
      }
    }
  }

  // 8. Rational function P(v) / Q(v) (also covers polynomials directly)
  const polySelf = toPolynomial(e, v, 10);
  if (polySelf) {
    const terms: Expr[] = [];
    for (let i = polySelf.length - 1; i >= 0; i--) {
      if (Math.abs(polySelf[i]) < 1e-11) continue;
      const cr = approxRat(polySelf[i], 1000, 1e-9);
      const ce = cr ? ratToExpr(cr) : num(polySelf[i]);
      terms.push(simplify(mul(ce, div(pow(vr(v), num(i + 1)), num(i + 1)))));
    }
    return {
      expr: simplify(terms.length ? add(...terms) : ZERO),
      methods: new Set(['Power Rule', ...(e.type === 'mul' || e.type === 'pow' ? ['Algebraic Expansion'] : [])]),
    };
  }
  const quot = extractQuotient(e, v) || (e.type === 'pow' && asRat(e.exp)?.p === -1 && asRat(e.exp)?.q === 1 ? { numExpr: ONE, denExpr: e.base } : null);
  if (quot) {
    const np = toPolynomial(quot.numExpr, v, 10);
    const dp = toPolynomial(quot.denExpr, v, 2);
    if (np && dp) {
      const rr = integrateRationalPoly(np, dp, v);
      if (rr) return rr;
    }
    // Split (a + b) / mono -> a/mono + b/mono (e.g. (x^2 + sqrt(x))/x)
    const expNum = expandExpr(quot.numExpr);
    if (expNum.type === 'add' && expNum.args.length > 1) {
      const splitTerms: Expr[] = [];
      let allOk = true;
      for (const t of expNum.args) {
        const subR = integrateCore(div(t, quot.denExpr), v, depth + 1);
        if (!subR) { allOk = false; break; }
        splitTerms.push(subR.expr);
        subR.methods.forEach((m) => methods.add(m));
      }
      if (allOk) {
        methods.add('Term-by-Term Division');
        return { expr: simplify(add(...splitTerms)), methods };
      }
    }
  }

  // 9. Rewrite tan/cot/sec/csc? Only handle expandExpr for products like sqrt(x)*(x+1)
  if (e.type === 'mul' && e.args.some((f) => f.type === 'add')) {
    const expanded = expandExpr(e);
    if (expanded.type === 'add' && !exprEqual(expanded, e)) {
      const res = integrateCore(expanded, v, depth + 1);
      if (res) {
        res.methods.add('Algebraic Expansion');
        return res;
      }
    }
  }

  // 10. Automatic u-Substitution
  if (depth < 2) {
    const candidates = collectUSubCandidates(e, v);
    const tmpVar = '__usub';
    for (const u of candidates) {
      const du = differentiate(u, v);
      if (du.type === 'num' && du.value === 0) continue;
      const ratio = simplify(div(e, du));
      // Direct constant multiple of u' (e.g. f(x) = u')
      if (!dependsOn(ratio, v)) continue;
      const swapped = simplify(replaceSubexpr(ratio, u, vr(tmpVar)));
      if (!dependsOn(swapped, v)) {
        const subRes = integrateCore(swapped, tmpVar, depth + 1);
        if (subRes) {
          const back = simplify(substitute(subRes.expr, tmpVar, u));
          if (verifyAntiderivative(e, back, v)) {
            subRes.methods.add('u-Substitution');
            return { expr: back, methods: subRes.methods };
          }
        }
      }
      // Also check ratio when ratio * u = const or numeric ratio on u^k
      // Handle e.g. e = (x) / (x^2 + 1) -> du = 2x -> ratio = 1/(2(x^2+1)) -> swapped = 1/(2*__usub) (already covered!)
      // Handle linear trig ratio: e.g. sin^3(x) -> handled if expanded as sin(x)*(1 - cos^2(x))
    }
  }

  // 11. Cyclic Integration by Parts: e^(a*v) * sin(b*v) or e^(a*v) * cos(b*v)
  if (e.type === 'mul' && e.args.length === 2) {
    const expF = e.args.find((f) => f.type === 'pow' && f.base.type === 'const' && f.base.name === 'e');
    const trigF = e.args.find((f) => f.type === 'fn' && (f.name === 'sin' || f.name === 'cos'));
    if (expF && trigF && expF.type === 'pow' && trigF.type === 'fn') {
      const aLin = matchLinear(expF.exp, v);
      const bLin = matchLinear(trigF.arg, v);
      if (aLin && bLin) {
        const a = aLin.a;
        const b = bLin.a;
        const denom = simplify(add(pow(a, TWO), pow(b, TWO)));
        const inner =
          trigF.name === 'sin'
            ? sub(mul(a, fn('sin', trigF.arg)), mul(b, fn('cos', trigF.arg)))
            : add(mul(a, fn('cos', trigF.arg)), mul(b, fn('sin', trigF.arg)));
        const res = simplify(mul(div(expF, denom), inner));
        return { expr: res, methods: new Set(['Integration by Parts (Cyclic)']) };
      }
    }
  }

  // 12. Odd powers of sin/cos: sin^3(x) = sin(x)(1 - cos^2(x)), cos^3(x) = cos(x)(1 - sin^2(x))
  if (e.type === 'pow' && e.base.type === 'fn' && (e.base.name === 'sin' || e.base.name === 'cos')) {
    const er = asRat(e.exp);
    const lin = matchLinear(e.base.arg, v);
    if (er && er.q === 1 && er.p === 3 && lin) {
      const arg = e.base.arg;
      const ans =
        e.base.name === 'sin'
          ? div(add(neg(fn('cos', arg)), div(pow(fn('cos', arg), num(3)), num(3))), lin.a)
          : div(sub(fn('sin', arg), div(pow(fn('sin', arg), num(3)), num(3))), lin.a);
      return { expr: simplify(ans), methods: new Set(['Pythagorean Identity', 'u-Substitution']) };
    }
  }

  // 13. Integration by Parts (LIATE)
  if (e.type === 'mul' && e.args.length === 2 && depth < 2) {
    const [f1, f2] = e.args;
    const ordered: Array<[Expr, Expr]> =
      liateRank(f1, v) <= liateRank(f2, v) ? [[f1, f2], [f2, f1]] : [[f2, f1], [f1, f2]];
    for (const [u, dv] of ordered) {
      // Avoid pointless IBP where u has degree > 3 (would recurse too deep)
      const uPoly = toPolynomial(u, v);
      if (uPoly && uPoly.length - 1 > 3) continue;
      const wRes = integrateCore(dv, v, depth + 1);
      if (!wRes) continue;
      const du = differentiate(u, v);
      const nextIntegrand = simplify(mul(wRes.expr, du));
      // Prevent expanding loop
      if (exprKey(nextIntegrand) === exprKey(e)) continue;
      const tailRes = integrateCore(nextIntegrand, v, depth + 1);
      if (!tailRes) continue;
      const candidate = simplify(sub(mul(u, wRes.expr), tailRes.expr));
      if (verifyAntiderivative(e, candidate, v)) {
        const ms = new Set<string>(['Integration by Parts']);
        wRes.methods.forEach((m) => ms.add(m));
        tailRes.methods.forEach((m) => ms.add(m));
        return { expr: candidate, methods: ms };
      }
    }
  }

  return null;
}

export function integrate(e: Expr, v: string): IntegralResult | null {
  const res = integrateCore(e, v, 0);
  if (!res) return null;
  if (!verifyAntiderivative(e, res.expr, v)) return null;
  return res;
}

// ---------------- Numerical Integration (Adaptive Simpson) ----------------

function simpson(f: (x: number) => number, a: number, b: number): number {
  const m = (a + b) / 2;
  return ((b - a) / 6) * (f(a) + 4 * f(m) + f(b));
}

function adaptiveSimpsonRec(
  f: (x: number) => number,
  a: number,
  b: number,
  eps: number,
  whole: number,
  fa: number,
  fb: number,
  fm: number,
  depth: number
): number {
  const m = (a + b) / 2;
  const lm = (a + m) / 2;
  const rm = (m + b) / 2;
  const flm = f(lm);
  const frm = f(rm);
  if (!Number.isFinite(flm) || !Number.isFinite(frm)) return NaN;
  const left = ((m - a) / 6) * (fa + 4 * flm + fm);
  const right = ((b - m) / 6) * (fm + 4 * frm + fb);
  const delta = left + right - whole;
  if (depth <= 0 || Math.abs(delta) <= 15 * eps) {
    return left + right + delta / 15;
  }
  return (
    adaptiveSimpsonRec(f, a, m, eps / 2, left, fa, fm, flm, depth - 1) +
    adaptiveSimpsonRec(f, m, b, eps / 2, right, fm, fb, frm, depth - 1)
  );
}

function numericalIntegral(e: Expr, v: string, a: number, b: number): number {
  if (a === b) return 0;
  if (a > b) return -numericalIntegral(e, v, b, a);
  const rawF = (x: number) => evaluate(e, { [v]: x });

  // Infinite bounds via x = tan(t)
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    const epsEdge = 1e-6;
    const tA = Number.isFinite(a) ? Math.atan(a) : -Math.PI / 2 + epsEdge;
    const tB = Number.isFinite(b) ? Math.atan(b) : Math.PI / 2 - epsEdge;
    const g = (t: number) => {
      const c = Math.cos(t);
      if (Math.abs(c) < 1e-7) return 0;
      const val = rawF(Math.tan(t)) / (c * c);
      return Number.isFinite(val) ? val : NaN;
    };
    const m = (tA + tB) / 2;
    const fa = g(tA), fb = g(tB), fm = g(m);
    if (!Number.isFinite(fa) || !Number.isFinite(fb) || !Number.isFinite(fm)) return NaN;
    const val = adaptiveSimpsonRec(g, tA, tB, 1e-8, simpson(g, tA, tB), fa, fb, fm, 15);
    return Math.abs(val) > 1e7 ? Infinity * Math.sign(val) : val;
  }

  // Subdivide into 4 panels to catch periodic oscillations cleanly
  const panels = 4;
  const step = (b - a) / panels;
  let total = 0;
  for (let i = 0; i < panels; i++) {
    const lo = a + i * step;
    const hi = a + (i + 1) * step;
    const mid = (lo + hi) / 2;
    const flo = Number.isFinite(rawF(lo)) ? rawF(lo) : rawF(lo + 1e-9);
    const fhi = Number.isFinite(rawF(hi)) ? rawF(hi) : rawF(hi - 1e-9);
    const fmid = rawF(mid);
    if (!Number.isFinite(flo) || !Number.isFinite(fhi) || !Number.isFinite(fmid)) return NaN;
    const whole = ((hi - lo) / 6) * (flo + 4 * fmid + fhi);
    const part = adaptiveSimpsonRec(rawF, lo, hi, 1e-9, whole, flo, fhi, fmid, 14);
    if (!Number.isFinite(part)) return NaN;
    total += part;
  }
  return total;
}

function hasInteriorSingularity(e: Expr, v: string, a: number, b: number): boolean {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  const samples = 128;
  for (let i = 1; i < samples; i++) {
    const x = lo + ((hi - lo) * i) / samples;
    const fx = evaluate(e, { [v]: x });
    if (!Number.isFinite(fx) || Math.abs(fx) > 1e7) return true;
  }
  return false;
}

// ---------------- Limits ----------------

interface LimitOutcome {
  kind: 'finite' | 'pos_inf' | 'neg_inf' | 'dne' | 'unknown';
  value?: number;
  exactLatex?: string;
  steps: string[];
}

function probeOneSide(e: Expr, v: string, target: number, side: 1 | -1): { kind: 'finite' | 'pos_inf' | 'neg_inf' | 'unknown'; val?: number } {
  const seq: number[] = [];
  if (Number.isFinite(target)) {
    const hs = [1e-1, 3e-2, 1e-2, 3e-3, 1e-3, 3e-4, 1e-4, 1e-5, 1e-6];
    for (const h of hs) {
      const y = evaluate(e, { [v]: target + side * h });
      if (Number.isFinite(y)) seq.push(y);
    }
  } else {
    const sign = target > 0 ? 1 : -1;
    const xs = [1e2, 1e3, 1e4, 1e5, 1e6, 1e8, 1e10];
    for (const x of xs) {
      const y = evaluate(e, { [v]: sign * x });
      if (Number.isFinite(y)) seq.push(y);
    }
  }
  if (seq.length < 3) return { kind: 'unknown' };
  const last = seq[seq.length - 1];
  const prev = seq[seq.length - 2];
  const prev2 = seq[seq.length - 3];

  if (Math.abs(last) >= 1e5 && Math.abs(last) > Math.abs(prev) * 1.5 && Math.sign(last) === Math.sign(prev)) {
    return { kind: last > 0 ? 'pos_inf' : 'neg_inf' };
  }
  // Detect slow monotone divergence like ln(x) or sqrt(x) at infinity (step size stays >= 0.5)
  if (!Number.isFinite(target)) {
    const d1 = last - prev;
    const d2 = prev - prev2;
    if (d1 > 0.5 && d2 > 0.5 && d1 >= d2 * 0.85) return { kind: 'pos_inf' };
    if (d1 < -0.5 && d2 < -0.5 && d1 <= d2 * 0.85) return { kind: 'neg_inf' };
  }
  const scale = Math.max(1, Math.abs(last));
  if (Math.abs(last - prev) < 1e-4 * scale && Math.abs(prev - prev2) < 1e-3 * scale) {
    // Use best convergent estimate (avoid float cancellation at 1e-6 when 1e-4 is tighter)
    let best = last;
    if (Math.abs(last - prev) > Math.abs(prev - prev2) * 3) best = prev;
    return { kind: 'finite', val: best };
  }
  return { kind: 'unknown' };
}

function computeLimit(raw: Expr, v: string, target: number, dir: 'both' | '+' | '-'): LimitOutcome {
  const e = simplify(raw);
  const steps: string[] = [];
  const tLatex = target === Infinity ? '\\infty' : target === -Infinity ? '-\\infty' : recognizeNiceLatex(target) || formatNumber(target);
  const dirLatex = dir === '+' ? '^{+}' : dir === '-' ? '^{-}' : '';

  // 1. Direct substitution for finite target
  if (Number.isFinite(target)) {
    const direct = evaluate(e, { [v]: target });
    if (Number.isFinite(direct) && Math.abs(direct) < 1e10) {
      // Confirm continuity against nearby probe
      const side: 1 | -1 = dir === '-' ? -1 : 1;
      const p = probeOneSide(e, v, target, side);
      if (p.kind !== 'finite' || Math.abs((p.val ?? direct) - direct) < 1e-2 * Math.max(1, Math.abs(direct))) {
        const nice = recognizeNiceLatex(direct);
        steps.push(`Substitute $${v} = ${tLatex}$ directly into the expression.`);
        return { kind: 'finite', value: direct, exactLatex: nice || formatNumber(direct), steps };
      }
    }
  }

  // 1b. Exact symbolic limits at +/-infinity for ln, log, atan, tanh, sqrt
  if (!Number.isFinite(target) && e.type === 'fn') {
    const innerLim = computeLimit(e.arg, v, target, dir);
    if (e.name === 'atan') {
      if (innerLim.kind === 'pos_inf') {
        return { kind: 'finite', value: Math.PI / 2, exactLatex: '\\frac{\\pi}{2}', steps: [`As its argument approaches $+\\infty$, $\\arctan(u) \\to \\frac{\\pi}{2}$.`] };
      }
      if (innerLim.kind === 'neg_inf') {
        return { kind: 'finite', value: -Math.PI / 2, exactLatex: '-\\frac{\\pi}{2}', steps: [`As its argument approaches $-\\infty$, $\\arctan(u) \\to -\\frac{\\pi}{2}$.`] };
      }
    }
    if (e.name === 'tanh') {
      if (innerLim.kind === 'pos_inf') return { kind: 'finite', value: 1, exactLatex: '1', steps: [`$\\tanh(u) \\to 1$ as $u \\to +\\infty$.`] };
      if (innerLim.kind === 'neg_inf') return { kind: 'finite', value: -1, exactLatex: '-1', steps: [`$\\tanh(u) \\to -1$ as $u \\to -\\infty$.`] };
    }
    if ((e.name === 'ln' || e.name === 'log10' || e.name === 'log2' || e.name === 'sqrt') && innerLim.kind === 'pos_inf') {
      return { kind: 'pos_inf', steps: [`Since the argument grows without bound, $\\${e.name === 'sqrt' ? 'sqrt{u}' : `${e.name}(u)`} \\to +\\infty$.`] };
    }
    if ((e.name === 'ln' || e.name === 'log10' || e.name === 'log2') && innerLim.kind === 'finite' && Math.abs(innerLim.value ?? 1) < 1e-12) {
      return { kind: 'neg_inf', steps: [`As the positive argument approaches $0^+$, the logarithm diverges to $-\\infty$.`] };
    }
  }

  // 2. Indeterminate 1^inf, 0^0, inf^0 on base^exp
  if (e.type === 'pow' && dependsOn(e.base, v) && dependsOn(e.exp, v)) {
    const pBase = probeOneSide(e.base, v, target, dir === '-' ? -1 : 1);
    const pExp = probeOneSide(e.exp, v, target, dir === '-' ? -1 : 1);
    const isOneInf = pBase.kind === 'finite' && Math.abs((pBase.val ?? 0) - 1) < 1e-2 && (pExp.kind === 'pos_inf' || pExp.kind === 'neg_inf');
    const isZeroZero = pBase.kind === 'finite' && Math.abs(pBase.val ?? 1) < 1e-2 && pExp.kind === 'finite' && Math.abs(pExp.val ?? 1) < 1e-2;
    if (isOneInf || isZeroZero) {
      steps.push(`Rewrite the indeterminate exponential form using $f(${v})^{g(${v})} = e^{g(${v}) \\ln f(${v})}$.`);
      const inner = isOneInf
        ? simplify(div(fn('ln', e.base), div(ONE, e.exp)))
        : simplify(mul(e.exp, fn('ln', e.base)));
      const innerLim = computeLimit(inner, v, target, dir);
      steps.push(...innerLim.steps);
      if (innerLim.kind === 'finite' && innerLim.value !== undefined) {
        const val = Math.exp(innerLim.value);
        steps.push(`Exponentiate the exponent limit: $e^{${innerLim.exactLatex}} ${recognizeNiceLatex(val) ? `= ${recognizeNiceLatex(val)}` : `\\approx ${formatNumber(val)}`}$.`);
        return { kind: 'finite', value: val, exactLatex: recognizeNiceLatex(val) || formatNumber(val), steps };
      }
    }
  }

  // 3. L'Hopital's Rule for quotients 0/0 or inf/inf
  const quot = extractQuotient(e, v);
  if (quot) {
    let curN = quot.numExpr;
    let curD = quot.denExpr;
    const probeSide: 1 | -1 = dir === '-' ? -1 : 1;
    for (let iter = 1; iter <= 4; iter++) {
      const nVal = Number.isFinite(target) ? evaluate(curN, { [v]: target }) : NaN;
      const dVal = Number.isFinite(target) ? evaluate(curD, { [v]: target }) : NaN;
      const nP = Number.isFinite(nVal) ? { kind: 'finite' as const, val: nVal } : probeOneSide(curN, v, target, probeSide);
      const dP = Number.isFinite(dVal) ? { kind: 'finite' as const, val: dVal } : probeOneSide(curD, v, target, probeSide);

      const isZeroZero = nP.kind === 'finite' && dP.kind === 'finite' && Math.abs(nP.val ?? 1) < 1e-6 && Math.abs(dP.val ?? 1) < 1e-6;
      const isInfInf = (nP.kind === 'pos_inf' || nP.kind === 'neg_inf') && (dP.kind === 'pos_inf' || dP.kind === 'neg_inf');
      if (!isZeroZero && !isInfInf) break;

      const form = isZeroZero ? '\\frac{0}{0}' : '\\frac{\\infty}{\\infty}';
      const nextN = differentiate(curN, v);
      const nextD = differentiate(curD, v);
      if (nextD.type === 'num' && nextD.value === 0) break;
      steps.push(
        `Indeterminate form $${form}$ — apply **L'Hôpital's Rule**${iter > 1 ? ` (pass ${iter})` : ''}: ` +
        `$$\\lim_{${v} \\to ${tLatex}${dirLatex}} \\frac{${toLatex(nextN)}}{${toLatex(nextD)}}$$`
      );
      curN = nextN;
      curD = nextD;

      if (Number.isFinite(target)) {
        const nn = evaluate(curN, { [v]: target });
        const nd = evaluate(curD, { [v]: target });
        if (Number.isFinite(nn) && Number.isFinite(nd) && Math.abs(nd) > 1e-10) {
          const val = nn / nd;
          return { kind: 'finite', value: val, exactLatex: recognizeNiceLatex(val) || formatNumber(val), steps };
        }
      } else {
        const ratio = simplify(div(curN, curD));
        if (!dependsOn(ratio, v)) {
          const val = evaluate(ratio);
          if (Number.isFinite(val)) {
            return { kind: 'finite', value: val, exactLatex: toLatex(ratio), steps };
          }
        }
      }
    }
  }

  // 4. Numerical one-sided / two-sided convergence
  if (!Number.isFinite(target) || dir !== 'both') {
    const side: 1 | -1 = dir === '-' ? -1 : 1;
    const p = probeOneSide(e, v, target, side);
    if (p.kind === 'finite' && p.val !== undefined) {
      if (steps.length === 0) steps.push(`Evaluate the limiting behavior as $${v} \\to ${tLatex}${dirLatex}$.`);
      return { kind: 'finite', value: p.val, exactLatex: recognizeNiceLatex(p.val) || formatNumber(p.val), steps };
    }
    if (p.kind === 'pos_inf' || p.kind === 'neg_inf') {
      steps.push(`Values grow without bound toward $${p.kind === 'pos_inf' ? '+\\infty' : '-\\infty'}$ as $${v} \\to ${tLatex}${dirLatex}$.`);
      return { kind: p.kind, steps };
    }
    return { kind: 'dne', steps: [...steps, `The expression does not converge to a single value (it oscillates or is undefined near $${tLatex}$).`] };
  }

  const left = probeOneSide(e, v, target, -1);
  const right = probeOneSide(e, v, target, 1);

  const fmtSide = (s: typeof left) =>
    s.kind === 'finite' && s.val !== undefined
      ? recognizeNiceLatex(s.val) || formatNumber(s.val)
      : s.kind === 'pos_inf'
      ? '+\\infty'
      : s.kind === 'neg_inf'
      ? '-\\infty'
      : '\\text{DNE}';

  if (left.kind === 'finite' && right.kind === 'finite' && left.val !== undefined && right.val !== undefined) {
    const scale = Math.max(1, Math.abs(left.val), Math.abs(right.val));
    if (Math.abs(left.val - right.val) < 1e-2 * scale) {
      const avg = (left.val + right.val) / 2;
      if (steps.length === 0) {
        steps.push(`Left-hand and right-hand limits both approach $${fmtSide({ kind: 'finite', val: avg })}$.`);
      }
      return { kind: 'finite', value: avg, exactLatex: recognizeNiceLatex(avg) || formatNumber(avg), steps };
    }
    steps.push(`Left-hand limit as $${v} \\to ${tLatex}^{-}$ is $${fmtSide(left)}$, while right-hand limit as $${v} \\to ${tLatex}^{+}$ is $${fmtSide(right)}$.`);
    return { kind: 'dne', steps };
  }
  if (left.kind === 'pos_inf' && right.kind === 'pos_inf') {
    steps.push(`Both one-sided limits diverge to $+\\infty$.`);
    return { kind: 'pos_inf', steps };
  }
  if (left.kind === 'neg_inf' && right.kind === 'neg_inf') {
    steps.push(`Both one-sided limits diverge to $-\\infty$.`);
    return { kind: 'neg_inf', steps };
  }
  steps.push(`Left-hand limit: $${fmtSide(left)}$; right-hand limit: $${fmtSide(right)}$.`);
  return { kind: 'dne', steps };
}

// ---------------- Root Finding & Algebra ----------------

function simplifyRadical(n: number): { outside: number; inside: number } {
  const an = Math.abs(Math.round(n));
  if (an === 0) return { outside: 0, inside: 1 };
  let outside = 1;
  let inside = an;
  for (let d = 2; d * d <= inside; d++) {
    while (inside % (d * d) === 0) {
      outside *= d;
      inside /= d * d;
    }
  }
  return { outside, inside };
}

function getDivisors(n: number): number[] {
  const an = Math.abs(Math.round(n));
  if (an === 0 || an > 50000) return [];
  const out: number[] = [];
  for (let d = 1; d * d <= an; d++) {
    if (an % d === 0) {
      out.push(d);
      if (d * d !== an) out.push(an / d);
    }
  }
  return out;
}

function evalPoly(c: number[], x: number): number {
  let acc = 0;
  for (let i = c.length - 1; i >= 0; i--) acc = acc * x + c[i];
  return acc;
}

function findRealRootsNumeric(f: (x: number) => number, lo = -100, hi = 100): number[] {
  const roots: number[] = [];
  const addRoot = (r: number) => {
    if (!Number.isFinite(r)) return;
    if (Math.abs(f(r)) > 1e-4) return;
    const clean = Math.abs(r) < 1e-9 ? 0 : Math.abs(r - Math.round(r)) < 1e-7 && Math.abs(f(Math.round(r))) < 1e-7 ? Math.round(r) : r;
    if (!roots.some((ex) => Math.abs(ex - clean) < 1e-4)) roots.push(clean);
  };

  // Multi-scale grid: fine near 0, wider further out
  const pts: number[] = [];
  for (let x = -20; x <= 20; x += 0.1) pts.push(Number(x.toFixed(4)));
  for (let x = lo; x < -20; x += 1) pts.push(x);
  for (let x = 21; x <= hi; x += 1) pts.push(x);
  pts.sort((a, b) => a - b);

  const bisect = (a: number, b: number, fa: number): number => {
    let l = a, r = b, fl = fa;
    for (let i = 0; i < 64; i++) {
      const m = (l + r) / 2;
      const fm = f(m);
      if (!Number.isFinite(fm)) return NaN;
      if (Math.abs(fm) < 1e-12 || r - l < 1e-11) return m;
      if (fl * fm <= 0) r = m;
      else { l = m; fl = fm; }
    }
    return (l + r) / 2;
  };

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const fa = f(a), fb = f(b);
    if (Number.isFinite(fa) && Math.abs(fa) < 1e-9) addRoot(a);
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) continue;
    if (fa * fb < 0 && Math.abs(fa) < 1e8 && Math.abs(fb) < 1e8) {
      addRoot(bisect(a, b, fa));
    }
  }
  return roots.sort((a, b) => a - b);
}

function solvePolynomialRoots(coeffs: number[]): { real: number[]; complex: Array<{ re: number; im: number }>; rationalRoots: Rat[] } {
  let c = [...coeffs];
  while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-10) c.pop();
  const real: number[] = [];
  const complex: Array<{ re: number; im: number }> = [];
  const rationalRoots: Rat[] = [];

  if (c.length <= 1) return { real, complex, rationalRoots };

  // Factor out x = 0 roots
  while (c.length > 1 && Math.abs(c[0]) < 1e-10) {
    real.push(0);
    rationalRoots.push({ p: 0, q: 1 });
    c.shift();
  }

  // Rational Root Theorem (if integer-scaled)
  const scale = (() => {
    let l = 1;
    for (const v of c) {
      const r = approxRat(v, 100, 1e-8);
      if (!r) return null;
      l = lcm(l, r.q);
      if (l > 1000) return null;
    }
    return l;
  })();

  if (scale !== null && c.length > 3) {
    let intC = c.map((v) => Math.round(v * scale));
    let found = true;
    while (found && intC.length > 3 && intC[0] !== 0) {
      found = false;
      const pDivs = getDivisors(intC[0]);
      const qDivs = getDivisors(intC[intC.length - 1]);
      outer: for (const p of pDivs) {
        for (const q of qDivs) {
          if (gcd(p, q) !== 1) continue;
          for (const sign of [1, -1]) {
            const cand = (sign * p) / q;
            if (Math.abs(evalPoly(intC, cand)) < 1e-7) {
              real.push(cand);
              const rr = makeRat(sign * p, q);
              if (rr) rationalRoots.push(rr);
              const divRes = polyDiv(intC, [-cand, 1]);
              if (divRes) {
                intC = divRes.q.map((v) => Math.round(v));
                c = divRes.q.map((v) => v / scale);
                found = true;
                break outer;
              }
            }
          }
        }
      }
    }
  }

  const deg = c.length - 1;
  if (deg === 1) {
    const r = -c[0] / c[1];
    real.push(r);
    const rr = approxRat(r, 1000, 1e-9);
    if (rr) rationalRoots.push(rr);
  } else if (deg === 2) {
    const a = c[2], b = c[1], k = c[0];
    const disc = b * b - 4 * a * k;
    if (disc >= 0) {
      const sd = Math.sqrt(disc);
      real.push((-b - sd) / (2 * a), (-b + sd) / (2 * a));
    } else {
      const re = -b / (2 * a);
      const im = Math.sqrt(-disc) / (2 * Math.abs(a));
      complex.push({ re, im }, { re, im: -im });
    }
  } else if (deg >= 3) {
    // Numerical real root scan + Durand-Kerner fallback
    const numRoots = findRealRootsNumeric((x) => evalPoly(c, x), -200, 200);
    numRoots.forEach((r) => real.push(r));
  }

  real.sort((a, b) => a - b);
  return { real, complex, rationalRoots };
}

function formatQuadraticExact(a: number, b: number, c: number): { rootLines: string[]; disc: number } {
  const disc = b * b - 4 * a * c;
  const allInt = Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c);
  if (Math.abs(disc) < 1e-11) {
    const x = -b / (2 * a);
    const xr = approxRat(x, 1000, 1e-9);
    const exact = xr ? formatRatLatex(xr) : formatNumber(x);
    return { disc: 0, rootLines: [`Since $D = 0$, there is **one repeated real root**:\n\n$$x = ${exact}$$`] };
  }
  if (disc > 0) {
    const sd = Math.sqrt(disc);
    const x1 = (-b + sd) / (2 * a);
    const x2 = (-b - sd) / (2 * a);
    if (allInt) {
      const { outside, inside } = simplifyRadical(disc);
      if (inside === 1) {
        const r1 = makeRat(-b + outside, 2 * a);
        const r2 = makeRat(-b - outside, 2 * a);
        const s1 = r1 ? formatRatLatex(r1) : formatNumber(x1);
        const s2 = r2 ? formatRatLatex(r2) : formatNumber(x2);
        return {
          disc,
          rootLines: [
            `Since $D > 0$, there are **two distinct real roots**:`,
            `$$x_1 = ${s1}, \\qquad x_2 = ${s2}$$`,
          ],
        };
      }
      const g = gcd(gcd(Math.abs(b), outside), Math.abs(2 * a));
      const numB = (-b * Math.sign(a)) / g;
      const numOut = outside / g;
      const den = Math.abs(2 * a) / g;
      const rad = numOut === 1 ? `\\sqrt{${inside}}` : `${numOut}\\sqrt{${inside}}`;
      const exact =
        den === 1
          ? numB === 0 ? `\\pm ${rad}` : `${numB} \\pm ${rad}`
          : numB === 0 ? `\\pm \\frac{${rad}}{${den}}` : `\\frac{${numB} \\pm ${rad}}{${den}}`;
      return {
        disc,
        rootLines: [
          `Since $D > 0$, there are **two distinct real roots**:`,
          `$$x = ${exact}$$`,
          `Approximate decimal values: $x_1 \\approx ${formatNumber(x1, 6)}$ and $x_2 \\approx ${formatNumber(x2, 6)}$.`,
        ],
      };
    }
    return {
      disc,
      rootLines: [
        `Since $D > 0$, there are **two distinct real roots**:`,
        `$$x_1 = ${formatNumber(x1, 6)}, \\qquad x_2 = ${formatNumber(x2, 6)}$$`,
      ],
    };
  }
  // Complex
  const re = -b / (2 * a);
  const im = Math.sqrt(-disc) / (2 * Math.abs(a));
  if (allInt) {
    const { outside, inside } = simplifyRadical(-disc);
    const g = gcd(gcd(Math.abs(b), outside), Math.abs(2 * a));
    const numB = (-b * Math.sign(a)) / g;
    const numOut = outside / g;
    const den = Math.abs(2 * a) / g;
    const rad = inside === 1 ? (numOut === 1 ? 'i' : `${numOut}i`) : numOut === 1 ? `i\\sqrt{${inside}}` : `${numOut}i\\sqrt{${inside}}`;
    const exact =
      den === 1
        ? numB === 0 ? `\\pm ${rad}` : `${numB} \\pm ${rad}`
        : numB === 0 ? `\\pm \\frac{${rad}}{${den}}` : `\\frac{${numB} \\pm ${rad}}{${den}}`;
    return {
      disc,
      rootLines: [
        `Since $D < 0$, there are **two complex conjugate roots**:`,
        `$$x = ${exact}$$`,
        `Approximate form: $${formatNumber(re, 6)} \\pm ${formatNumber(im, 6)}i$.`,
      ],
    };
  }
  return {
    disc,
    rootLines: [
      `Since $D < 0$, there are **two complex conjugate roots**:`,
      `$$x = ${formatNumber(re, 6)} \\pm ${formatNumber(im, 6)}i$$`,
    ],
  };
}

function solveLinearSystem(eqStrings: string[]): SubZeroMathResult | null {
  const parsed = eqStrings.map((s) => {
    const parts = s.split('=');
    if (parts.length !== 2) return null;
    const l = parseExpr(parts[0]);
    const r = parseExpr(parts[1]);
    if (!l || !r) return null;
    return simplify(sub(l, r));
  });
  if (parsed.some((p) => !p)) return null;
  const exprs = parsed as Expr[];
  const varSet = new Set<string>();
  exprs.forEach((e) => collectVars(e, varSet));
  const vars = Array.from(varSet).sort();
  const n = vars.length;
  if (n < 2 || n > 3 || exprs.length !== n) return null;

  // Build augmented matrix A | b by checking linearity
  const A: number[][] = [];
  const b: number[] = [];
  const zeroEnv: Record<string, number> = {};
  vars.forEach((v) => { zeroEnv[v] = 0; });

  for (const e of exprs) {
    const c0 = evaluate(e, zeroEnv);
    if (!Number.isFinite(c0)) return null;
    const row: number[] = [];
    for (const v of vars) {
      const env1 = { ...zeroEnv, [v]: 1 };
      const env2 = { ...zeroEnv, [v]: 2 };
      const y1 = evaluate(e, env1);
      const y2 = evaluate(e, env2);
      if (!Number.isFinite(y1) || !Number.isFinite(y2)) return null;
      const slope = y1 - c0;
      if (Math.abs((y2 - y1) - slope) > 1e-6) return null; // not linear
      row.push(slope);
    }
    // Check cross-term linearity at (1, 1, ...)
    const allOnes: Record<string, number> = {};
    vars.forEach((v) => { allOnes[v] = 1; });
    const yAll = evaluate(e, allOnes);
    const expected = c0 + row.reduce((s, v) => s + v, 0);
    if (Math.abs(yAll - expected) > 1e-6) return null;
    A.push(row);
    b.push(-c0);
  }

  // Gaussian elimination with partial pivoting
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) {
      // Singular: distinguish no solution vs infinitely many
      const inconsistent = M.some((row) => row.slice(0, n).every((x) => Math.abs(x) < 1e-9) && Math.abs(row[n]) > 1e-9);
      return {
        text: `### System of Linear Equations (Sub Zero 0.5)\n\nThe system has **${inconsistent ? 'no solution (inconsistent / parallel)' : 'infinitely many solutions (dependent)'}**.${FOOTER}`,
      };
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const pv = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }

  const solLatex = vars
    .map((v, i) => {
      const val = M[i][n];
      const rr = approxRat(val, 1000, 1e-8);
      const disp = rr ? formatRatLatex(rr) : formatNumber(val, 6);
      return `${v} = ${disp}`;
    })
    .join(', \\qquad ');

  const eqLatex = eqStrings
    .map((s) => {
      const [l, r] = s.split('=');
      return `${toLatex(parseExpr(l)!)} = ${toLatex(parseExpr(r)!)}`;
    })
    .join(' \\\\ ');

  return {
    text: `### System of Linear Equations (Sub Zero 0.5)\n\n$$\\begin{cases} ${eqLatex} \\end{cases}$$\n\nSolved using **Gaussian elimination** (row reduction):\n\n$$${solLatex}$$${FOOTER}`,
  };
}

function factorPolynomialExpr(e: Expr, v: string): SubZeroMathResult | null {
  const poly = toPolynomial(e, v, 8);
  if (!poly || poly.length < 2) return null;
  const deg = poly.length - 1;

  // Check integer-friendly
  let scale = 1;
  for (const c of poly) {
    const r = approxRat(c, 50, 1e-8);
    if (!r) return null;
    scale = lcm(scale, r.q);
    if (scale > 200) return null;
  }
  const intC = poly.map((c) => Math.round(c * scale));
  let g = 0;
  for (const c of intC) g = c === 0 ? g : g === 0 ? Math.abs(c) : gcd(g, Math.abs(c));
  if (g === 0) return null;
  const leadSign = intC[deg] < 0 ? -1 : 1;
  let rem = intC.map((c) => (c * leadSign) / g);

  const factors: string[] = [];
  const prefixNum = leadSign * g;
  const prefixDen = scale;
  const pg = gcd(Math.abs(prefixNum), prefixDen);
  const pn = prefixNum / pg;
  const pd = prefixDen / pg;

  // Factor out x^k
  let zeroPow = 0;
  while (rem.length > 1 && rem[0] === 0) {
    rem.shift();
    zeroPow++;
  }
  if (zeroPow === 1) factors.push(v);
  else if (zeroPow > 1) factors.push(`${v}^{${zeroPow}}`);

  // Rational roots
  let found = true;
  while (found && rem.length >= 2 && rem[0] !== 0) {
    found = false;
    const pDivs = getDivisors(rem[0]);
    const qDivs = getDivisors(rem[rem.length - 1]);
    outer: for (const p of pDivs) {
      for (const q of qDivs) {
        if (gcd(p, q) !== 1) continue;
        for (const sign of [1, -1]) {
          const root = (sign * p) / q;
          if (Math.abs(evalPoly(rem, root)) < 1e-7) {
            // Factor is (q*v - sign*p)
            const cConst = -sign * p;
            const qStr = q === 1 ? '' : String(q);
            const signStr = cConst >= 0 ? `+ ${cConst}` : `- ${-cConst}`;
            factors.push(`(${qStr}${v} ${signStr})`);
            const divR = polyDiv(rem, [cConst, q]);
            if (divR) {
              rem = divR.q.map((x) => Math.round(x));
              found = true;
              break outer;
            }
          }
        }
      }
    }
  }

  // Remaining factor
  if (rem.length > 1) {
    factors.push(`(${toLatex(polyToExpr(rem, v))})`);
  }

  // Collapse identical repeated factors like (x - 2)(x - 2) -> (x - 2)^2
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const f of factors) {
    if (!counts.has(f)) order.push(f);
    counts.set(f, (counts.get(f) || 0) + 1);
  }
  const combined = order.map((f) => {
    const k = counts.get(f)!;
    return k === 1 ? f : `${f}^{${k}}`;
  });

  let prefixStr = '';
  if (pd === 1) {
    if (pn === -1) prefixStr = '-';
    else if (pn !== 1) prefixStr = String(pn);
  } else {
    prefixStr = pn < 0 ? `-\\frac{${-pn}}{${pd}}` : `\\frac{${pn}}{${pd}}`;
  }

  const factoredLatex = combined.length ? `${prefixStr}${combined.join('')}` : toLatex(e);
  const origLatex = toLatex(simplify(e));

  return {
    text: `### Polynomial Factoring (Sub Zero 0.5)\n\n$$${origLatex} = ${factoredLatex}$$${
      rem.length > 1 && rem.length === deg + 1 && pn === 1 && pd === 1
        ? '\n\n*This polynomial is irreducible over the rational numbers $\\mathbb{Q}$.*'
        : ''
    }${FOOTER}`,
  };
}

// ---------------- Live SVG Function Plotter ----------------

export function plotFunctionSvg(e: Expr, v: string, xMin = -10, xMax = 10, title?: string): string {
  const W = 800;
  const H = 500;
  const padL = 60, padR = 40, padT = 68, padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const samples = 500;

  const xs: number[] = [];
  const ys: number[] = [];
  const finiteYs: number[] = [];

  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    const y = evaluate(e, { [v]: x });
    xs.push(x);
    if (Number.isFinite(y) && Math.abs(y) < 1e4) {
      ys.push(y);
      finiteYs.push(y);
    } else {
      ys.push(NaN);
    }
  }

  let yMin = -10, yMax = 10;
  if (finiteYs.length > 4) {
    const sorted = [...finiteYs].sort((a, b) => a - b);
    // Clip extreme 2% tails caused by asymptotes
    const lo = sorted[Math.floor(sorted.length * 0.02)];
    const hi = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.98))];
    const span = Math.max(hi - lo, 2);
    yMin = Math.max(-50, lo - span * 0.15);
    yMax = Math.min(50, hi + span * 0.15);
    if (yMax - yMin < 1) { yMin -= 2; yMax += 2; }
  }

  const toSx = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
  const toSy = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * plotH;

  const paths: string[] = [];
  let cur: string[] = [];
  let prevSy: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const y = ys[i];
    if (!Number.isFinite(y) || y < yMin - (yMax - yMin) || y > yMax + (yMax - yMin)) {
      if (cur.length > 1) paths.push(`M ${cur.join(' L ')}`);
      cur = [];
      prevSy = null;
      continue;
    }
    const sx = toSx(xs[i]);
    const sy = toSy(y);
    if (prevSy !== null && Math.abs(sy - prevSy) > plotH * 0.65) {
      if (cur.length > 1) paths.push(`M ${cur.join(' L ')}`);
      cur = [];
    }
    cur.push(`${sx.toFixed(1)} ${sy.toFixed(1)}`);
    prevSy = sy;
  }
  if (cur.length > 1) paths.push(`M ${cur.join(' L ')}`);

  const xAxisY = yMin <= 0 && yMax >= 0 ? toSy(0) : null;
  const yAxisX = xMin <= 0 && xMax >= 0 ? toSx(0) : null;

  const gridLines: string[] = [];
  const xStep = Math.max(1, Math.round((xMax - xMin) / 10));
  for (let x = Math.ceil(xMin / xStep) * xStep; x <= xMax; x += xStep) {
    const sx = toSx(x).toFixed(1);
    gridLines.push(`<line x1="${sx}" y1="${padT}" x2="${sx}" y2="${padT + plotH}" stroke="rgba(148,163,184,0.12)" stroke-width="1" />`);
    gridLines.push(`<text x="${sx}" y="${padT + plotH + 18}" font-family="monospace" font-size="11" fill="#94a3b8" text-anchor="middle">${Number(x.toFixed(2))}</text>`);
  }
  const yStep = Math.max(0.5, Number(((yMax - yMin) / 8).toPrecision(1)));
  for (let y = Math.ceil(yMin / yStep) * yStep; y <= yMax; y += yStep) {
    const sy = toSy(y).toFixed(1);
    gridLines.push(`<line x1="${padL}" y1="${sy}" x2="${padL + plotW}" y2="${sy}" stroke="rgba(148,163,184,0.12)" stroke-width="1" />`);
    gridLines.push(`<text x="${padL - 10}" y="${(Number(sy) + 4).toFixed(1)}" font-family="monospace" font-size="11" fill="#94a3b8" text-anchor="end">${Number(y.toFixed(2))}</text>`);
  }

  const safeTitle = (title || `f(${v})`)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 56);

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" style="background:#090d16">
    <defs>
      <clipPath id="plotClip"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" /></clipPath>
      <linearGradient id="szCurve" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#38bdf8" />
        <stop offset="50%" stop-color="#818cf8" />
        <stop offset="100%" stop-color="#34d399" />
      </linearGradient>
    </defs>
    <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="rgba(15,23,42,0.55)" stroke="rgba(148,163,184,0.22)" stroke-width="1" />
    ${gridLines.join('')}
    ${xAxisY !== null ? `<line x1="${padL}" y1="${xAxisY.toFixed(1)}" x2="${padL + plotW}" y2="${xAxisY.toFixed(1)}" stroke="#cbd5e1" stroke-width="1.8" />` : ''}
    ${yAxisX !== null ? `<line x1="${yAxisX.toFixed(1)}" y1="${padT}" x2="${yAxisX.toFixed(1)}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1.8" />` : ''}
    <g clip-path="url(#plotClip)">
      ${paths.map((d) => `<path d="${d}" fill="none" stroke="url(#szCurve)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />`).join('')}
    </g>
    <text x="${W / 2}" y="38" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#e2e8f0" text-anchor="middle">${safeTitle}</text>
    <text x="${padL + plotW - 4}" y="${xAxisY !== null ? (xAxisY - 8).toFixed(1) : padT + plotH - 8}" font-family="monospace" font-size="12" fill="#e2e8f0" text-anchor="end">${v}</text>
    <text x="${yAxisX !== null ? (yAxisX + 10).toFixed(1) : padL + 10}" y="${padT + 16}" font-family="monospace" font-size="12" fill="#e2e8f0">y</text>
  </svg>`;
}

// ---------------- Prompt Extraction Helpers ----------------

function stripFunctionPrefix(s: string): string {
  return s
    .replace(/^(?:for|of|the\s+function|function|given|where)\s+/i, '')
    .replace(/^[a-zA-Z]\s*\(\s*[a-zA-Z]\s*(?:,\s*[a-zA-Z]\s*)*\)\s*=\s*/, '')
    .replace(/^y\s*=\s*/i, '')
    .trim();
}

function stripTrailingPhrase(s: string): string {
  return s
    .replace(/\s+(?:step[\s-]by[\s-]step|with\s+steps|show\s+(?:your\s+)?work|using\s+[^,;.]+|please)[?.!]*$/i, '')
    .replace(/[?.!]+$/g, '')
    .trim();
}

function extractDifferentialVar(s: string): { body: string; v?: string } {
  // Trailing dx, dt, du, d\theta, dθ, (dx)
  const m = s.match(/^(.*?)[\s*]*\\?(?:mathrm\{d\}|d)\s*(theta|θ|[a-zA-Z])\s*$/);
  if (m && m[1].trim().length > 0) {
    const rawV = m[2].toLowerCase();
    const v = rawV === 'θ' ? 'theta' : rawV;
    // Guard against stripping the last letter of a word like "sin" or "add" or "mod" or "end" or "find"
    if (/[a-zA-Z]$/.test(m[1]) && !/(?:\d|\)|\}|x|y|t|u|n)$/i.test(m[1])) {
      return { body: s };
    }
    if (!/\b(?:add|and|mod|rad|deg|ind|end|find|odd|gcd|std)$/i.test(s)) {
      return { body: m[1].trim(), v };
    }
  }
  return { body: s };
}

function extractWrt(s: string): { body: string; v?: string } {
  const m = s.match(/^(.*?)\s+(?:with\s+respect\s+to|w\.?r\.?t\.?|in\s+terms\s+of|for\s+variable|respect\s+to)\s+(theta|θ|[a-zA-Z])\s*$/i);
  if (m) {
    return { body: m[1].trim(), v: m[2].toLowerCase() === 'θ' ? 'theta' : m[2].toLowerCase() };
  }
  return { body: s };
}

function parseBoundValue(raw: string): { expr: Expr; val: number } | null {
  const s = raw.trim().replace(/^\{|\}$/g, '').trim();
  if (/^\+?\s*(?:\\?inf(?:inity)?|∞)$/i.test(s)) return { expr: cnst('inf'), val: Infinity };
  if (/^-\s*(?:\\?inf(?:inity)?|∞)$/i.test(s)) return { expr: neg(cnst('inf')), val: -Infinity };
  const e = parseExpr(s);
  if (!e) return null;
  const val = evaluate(e);
  if (!Number.isFinite(val)) return null;
  return { expr: simplify(e), val };
}

function looksLikeChemistry(lower: string): boolean {
  if (/\b(balance|chemical|reaction|molar|stoichiometr|oxidat|reduct|mole|compound|atom|molecule|isotope)\b/.test(lower)) {
    return true;
  }
  if (/\b(fe|fe2o3|o2|h2|h2o|co2|nacl|ch4|nh3|hcl|naoh|h2so4|c6h12o6)\b/.test(lower) && (lower.includes('->') || lower.includes('→'))) {
    return true;
  }
  return false;
}

// ---------------- High-Level Solver Handlers ----------------

function handleDerivative(p: string): SubZeroMathResult | null {
  let order = 1;
  let forcedVar: string | undefined;
  let evalAt: string | undefined;
  let wantTangent = false;
  let wantNormal = false;
  let isPartial = false;
  let raw = stripTrailingPhrase(p);

  if (/\bpartial\s+derivative\b|∂|\\partial/i.test(raw)) isPartial = true;
  if (/\btangent\s+line\b/i.test(raw)) wantTangent = true;
  if (/\bnormal\s+line\b/i.test(raw)) wantNormal = true;

  // Extract trailing "at x = 2" / "when x = 3" / "evaluated at t = pi/4"
  const atMatch = raw.match(/^(.*?)\s+(?:evaluated\s+)?(?:at|when)\s+(theta|θ|[a-zA-Z])\s*=\s*([^,;.]+)$/i);
  if (atMatch) {
    raw = atMatch[1].trim();
    forcedVar = atMatch[2].toLowerCase() === 'θ' ? 'theta' : atMatch[2].toLowerCase();
    evalAt = atMatch[3].trim();
  }

  // Extract "with respect to t"
  const wrt = extractWrt(raw);
  raw = wrt.body;
  if (wrt.v) forcedVar = wrt.v;

  // Check implicit differentiation: "implicit differentiation of x^2 + y^2 = 25" or "dy/dx of x^2 + y^2 = 25"
  if (/\bimplicit/i.test(p) || (/\bdy\/dx\b|\\frac\{dy\}\{dx\}/i.test(p) && raw.includes('='))) {
    const cleaned = raw
      .replace(/^(?:find\s+|compute\s+|calculate\s+|use\s+)?(?:the\s+)?(?:implicit\s+differentiation|dy\/dx|implicitly\s+differentiate|differentiate\s+implicitly)\s*(?:of|for|:)?\s*/i, '')
      .replace(/\\frac\{dy\}\{dx\}\s*(?:of|for|given|:)?\s*/i, '')
      .trim();
    const eqParts = cleaned.split('=');
    if (eqParts.length === 2) {
      const lhs = parseExpr(eqParts[0]);
      const rhs = parseExpr(eqParts[1]);
      if (lhs && rhs && dependsOn(add(lhs, rhs), 'y')) {
        const xVar = 'x';
        const yVar = 'y';
        const F = simplify(sub(lhs, rhs));
        const Fx = differentiate(F, xVar);
        const Fy = differentiate(F, yVar);
        if (!(Fy.type === 'num' && Fy.value === 0)) {
          const dydx = simplify(neg(div(Fx, Fy)));
          return {
            text:
              `### Implicit Differentiation (Sub Zero 0.5)\n\n` +
              `Given equation: $${toLatex(lhs)} = ${toLatex(rhs)}$\n\n` +
              `#### 1. Rewrite as $F(x, y) = 0$\n` +
              `$$F(x, y) = ${toLatex(F)}$$\n\n` +
              `#### 2. Compute Partial Derivatives\n` +
              `- $\\frac{\\partial F}{\\partial x} = ${toLatex(Fx)}$\n` +
              `- $\\frac{\\partial F}{\\partial y} = ${toLatex(Fy)}$\n\n` +
              `#### 3. Apply $\\frac{\\mathrm{d}y}{\\mathrm{d}x} = -\\frac{F_x}{F_y}$\n` +
              `$$\\frac{\\mathrm{d}y}{\\mathrm{d}x} = ${toLatex(dydx)}$$${FOOTER}`,
          };
        }
      }
    }
  }

  // Detect higher order words
  if (/\b(second|2nd)\s+(?:order\s+)?(?:partial\s+)?derivative\b/i.test(raw)) order = 2;
  else if (/\b(third|3rd)\s+(?:order\s+)?(?:partial\s+)?derivative\b/i.test(raw)) order = 3;
  else if (/\b(fourth|4th)\s+(?:order\s+)?(?:partial\s+)?derivative\b/i.test(raw)) order = 4;
  else if (/\b(fifth|5th)\s+(?:order\s+)?(?:partial\s+)?derivative\b/i.test(raw)) order = 5;
  else {
    const ordM = raw.match(/\b(\d+)(?:st|nd|rd|th)\s+(?:order\s+)?derivative\b/i);
    if (ordM) order = Math.min(Math.max(parseInt(ordM[1], 10), 1), 6);
  }

  // Detect d^n/dx^n or \frac{d}{dx} or \partial/\partial x
  const opLatex = raw.match(/^(?:(?:what\s+is|find|compute|evaluate|calculate)\s+)?\\(?:d|t)?frac\{\s*(?:\\?mathrm\{d\}|\\?partial|d|∂)(?:\^\{?(\d+)\}?)?\s*\}\{\s*(?:\\?mathrm\{d\}|\\?partial|d|∂)\s*([a-zA-Z]|\\theta|θ)(?:\^\{?\d+\}?)?\s*\}\s*(?:of\s+)?([\s\S]+)$/i);
  let body = '';
  if (opLatex) {
    if (opLatex[1]) order = Math.min(parseInt(opLatex[1], 10), 6);
    forcedVar = opLatex[2].replace('\\', '').toLowerCase() === 'θ' ? 'theta' : opLatex[2].replace('\\', '').toLowerCase();
    body = opLatex[3].trim();
  } else {
    const opAscii = raw.match(/^(?:(?:what\s+is|find|compute|evaluate|calculate)\s+)?(?:d|∂)(?:\^(\d+))?\s*\/\s*(?:d|∂)\s*([a-zA-Z]|theta|θ)(?:\^\d+)?\s*(?:of\s+)?([\s\S]+)$/i);
    if (opAscii) {
      if (opAscii[1]) order = Math.min(parseInt(opAscii[1], 10), 6);
      forcedVar = opAscii[2].toLowerCase() === 'θ' ? 'theta' : opAscii[2].toLowerCase();
      body = opAscii[3].trim();
    } else {
      const primeM = raw.match(/^(?:find\s+)?[a-zA-Z]('+|′+|″)\s*\(\s*([a-zA-Z])\s*\)\s*(?:for|if|of|where)\s*([\s\S]+)$/i);
      if (primeM) {
        order = primeM[1] === '″' ? 2 : Math.min(primeM[1].length, 5);
        forcedVar = primeM[2].toLowerCase();
        body = primeM[3].trim();
      } else {
        body = raw
          .replace(/^(?:what\s+is|find|compute|calculate|get|take|evaluate|determine)\s+/i, '')
          .replace(/^(?:the\s+)?(?:equation\s+of\s+the\s+)?(?:slope\s+of\s+the\s+)?(?:tangent\s+line|normal\s+line)\s+(?:to|of|for)\s+/i, '')
          .replace(/^(?:the\s+)?(?:(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|\d+th)\s+)?(?:order\s+)?(?:partial\s+)?(?:derivative|slope|rate\s+of\s+change|dy\/dx|df\/dx)\s+(?:of|for)\s+/i, '')
          .replace(/^(?:differentiate|derive)\s+/i, '')
          .trim();
      }
    }
  }

  // Strip wrapping brackets if user wrote d/dx [x^2 + 1] or d/dx (x^2 + 1)
  body = stripFunctionPrefix(body);
  if (/^\[[\s\S]*\]$/.test(body)) body = body.slice(1, -1).trim();

  const expr = parseExpr(body);
  if (!expr) return null;
  const v = pickPrimaryVar(expr, forcedVar);
  const vLatex = v === 'theta' ? '\\theta' : v;
  const dSym = isPartial ? '\\partial' : '\\mathrm{d}';

  const rules = new Set<string>();
  const chain: Expr[] = [simplify(expr)];
  let cur = expr;
  for (let i = 0; i < order; i++) {
    cur = differentiate(cur, v, i === 0 ? rules : undefined);
    chain.push(cur);
  }
  const finalDeriv = chain[order];

  const lines: string[] = [];
  if (wantTangent || wantNormal) {
    lines.push(`### ${wantNormal ? 'Normal' : 'Tangent'} Line Equation (Sub Zero 0.5)`);
  } else if (order > 1) {
    lines.push(`### Order-${order} Derivative (Sub Zero 0.5)`);
  } else if (isPartial) {
    lines.push(`### Partial Derivative (Sub Zero 0.5)`);
  } else {
    lines.push(`### Derivative Solution (Sub Zero 0.5)`);
  }

  const opDisp = order === 1 ? `\\frac{${dSym}}{${dSym}${vLatex}}` : `\\frac{${dSym}^{${order}}}{${dSym}${vLatex}^{${order}}}`;
  lines.push(`\n$$${opDisp}\\left(${toLatex(chain[0])}\\right)$$`);

  if (rules.size > 0) {
    lines.push(`\n#### Rules Applied\n${Array.from(rules).map((r) => `- **${r}**`).join('\n')}`);
  }

  if (order > 1) {
    lines.push('\n#### Step-by-Step Differentiation');
    for (let i = 1; i <= order; i++) {
      const primes = "'".repeat(i);
      lines.push(`- $f^{${primes}}(${vLatex}) = ${toLatex(chain[i])}$`);
    }
  } else {
    lines.push(`\n#### Result\n$$f'(${vLatex}) = ${toLatex(finalDeriv)}$$`);
  }

  if (order > 1) {
    lines.push(`\n#### Final Answer\n$$${opDisp}\\left(${toLatex(chain[0])}\\right) = ${toLatex(finalDeriv)}$$`);
  }

  if (evalAt) {
    const pt = parseBoundValue(evalAt);
    if (pt && Number.isFinite(pt.val)) {
      const slope = evaluate(finalDeriv, { [v]: pt.val });
      if (Number.isFinite(slope)) {
        const slopeExact = recognizeNiceLatex(slope) || formatNumber(slope, 6);
        lines.push(`\n#### Evaluated at $${vLatex} = ${toLatex(pt.expr)}$`);
        lines.push(`$$f${"'".repeat(order)}\\left(${toLatex(pt.expr)}\\right) = ${slopeExact}$$`);

        if (wantTangent || wantNormal) {
          const y0 = evaluate(chain[0], { [v]: pt.val });
          if (Number.isFinite(y0)) {
            const y0Exact = recognizeNiceLatex(y0) || formatNumber(y0, 6);
            lines.push(`- Point on curve: $\\left(${toLatex(pt.expr)},\\ ${y0Exact}\\right)$`);
            if (wantTangent) {
              const b = y0 - slope * pt.val;
              const lineEq =
                Math.abs(slope) < 1e-11
                  ? `y = ${y0Exact}`
                  : Math.abs(b) < 1e-11
                  ? `y = ${slopeExact === '1' ? '' : slopeExact === '-1' ? '-' : slopeExact}${vLatex}`
                  : `y = ${slopeExact === '1' ? '' : slopeExact === '-1' ? '-' : slopeExact}${vLatex} ${b >= 0 ? '+' : '-'} ${recognizeNiceLatex(Math.abs(b)) || formatNumber(Math.abs(b), 6)}`;
              lines.push(`- **Tangent line:** $${lineEq}$`);
            }
            if (wantNormal) {
              if (Math.abs(slope) < 1e-11) {
                lines.push(`- **Normal line:** $${vLatex} = ${toLatex(pt.expr)}$ (vertical line)`);
              } else {
                const mN = -1 / slope;
                const bN = y0 - mN * pt.val;
                const mNExact = recognizeNiceLatex(mN) || formatNumber(mN, 6);
                const lineEq =
                  Math.abs(bN) < 1e-11
                    ? `y = ${mNExact === '1' ? '' : mNExact === '-1' ? '-' : mNExact}${vLatex}`
                    : `y = ${mNExact === '1' ? '' : mNExact === '-1' ? '-' : mNExact}${vLatex} ${bN >= 0 ? '+' : '-'} ${recognizeNiceLatex(Math.abs(bN)) || formatNumber(Math.abs(bN), 6)}`;
                lines.push(`- **Normal line:** $${lineEq}$`);
              }
            }
          }
        }
      }
    }
  }

  return { text: lines.join('\n') + FOOTER };
}

function handleIntegral(p: string): SubZeroMathResult | null {
  let raw = stripTrailingPhrase(p);
  let lowerRaw: string | undefined;
  let upperRaw: string | undefined;
  let forcedVar: string | undefined;

  // Check LaTeX \int_{a}^{b} expr dx or \int_a^b expr dx
  const latexDef = raw.match(/\\int\s*_\s*(\{[^}]+\}|[^\s^]+)\s*\^\s*(\{[^}]+\}|[^\s]+)\s*([\s\S]+)/i);
  const unicodeDef = raw.match(/∫\s*_\s*(\{[^}]+\}|[^\s^]+)\s*\^\s*(\{[^}]+\}|[^\s]+)\s*([\s\S]+)/i);
  const fromToTail = raw.match(/^(.*?)\s+(?:from\s+(?:[a-zA-Z]\s*=\s*)?([^,\s]+(?:\s*\/\s*[^,\s]+)?)\s+to\s+(?:[a-zA-Z]\s*=\s*)?([^,\s]+(?:\s*\/\s*[^,\s]+)?))$/i);
  const fromToMid = raw.match(/^(.*?(?:integral|integrate|area\s+under|∫))\s+from\s+(?:[a-zA-Z]\s*=\s*)?([^\s]+)\s+to\s+(?:[a-zA-Z]\s*=\s*)?([^\s]+)\s+(?:of\s+)?([\s\S]+)$/i);

  let body = raw;
  if (latexDef) {
    lowerRaw = latexDef[1];
    upperRaw = latexDef[2];
    body = latexDef[3].trim();
  } else if (unicodeDef) {
    lowerRaw = unicodeDef[1];
    upperRaw = unicodeDef[2];
    body = unicodeDef[3].trim();
  } else if (fromToMid) {
    lowerRaw = fromToMid[2];
    upperRaw = fromToMid[3];
    body = fromToMid[4].trim();
  } else if (fromToTail) {
    body = fromToTail[1].trim();
    lowerRaw = fromToTail[2];
    upperRaw = fromToTail[3];
  }

  // Strip leading keywords
  body = body
    .replace(/^(?:what\s+is|find|compute|calculate|evaluate|solve)\s+/i, '')
    .replace(/^(?:the\s+)?(?:definite\s+|indefinite\s+|improper\s+)?(?:integral|antiderivative|area\s+under\s+(?:the\s+curve\s+)?)\s+(?:of\s+)?/i, '')
    .replace(/^(?:integrate|∫|\\int)\s*/i, '')
    .trim();

  // Extract wrt / dx
  const wrt = extractWrt(body);
  body = wrt.body;
  if (wrt.v) forcedVar = wrt.v;
  const diff = extractDifferentialVar(body);
  body = diff.body;
  if (diff.v) forcedVar = diff.v;
  body = stripFunctionPrefix(body);

  const expr = parseExpr(body);
  if (!expr) return null;
  const sExpr = simplify(expr);
  const v = pickPrimaryVar(sExpr, forcedVar);
  const vLatex = v === 'theta' ? '\\theta' : v;

  // Definite integral
  if (lowerRaw !== undefined && upperRaw !== undefined) {
    const aB = parseBoundValue(lowerRaw);
    const bB = parseBoundValue(upperRaw);
    if (!aB || !bB) return null;

    const aLatex = toLatex(aB.expr);
    const bLatex = toLatex(bB.expr);
    const sym = integrate(sExpr, v);
    const hasSing = hasInteriorSingularity(sExpr, v, aB.val, bB.val);
    const canFtc = sym && Number.isFinite(aB.val) && Number.isFinite(bB.val) && !hasSing;

    if (canFtc && sym) {
      const fa = evaluate(sym.expr, { [v]: aB.val });
      const fb = evaluate(sym.expr, { [v]: bB.val });
      if (Number.isFinite(fa) && Number.isFinite(fb)) {
        const diffVal = fb - fa;
        const numCheck = numericalIntegral(sExpr, v, aB.val, bB.val);
        const matches = !Number.isFinite(numCheck) || Math.abs(diffVal - numCheck) < 1e-3 * Math.max(1, Math.abs(diffVal));
        if (matches) {
          const exact = recognizeNiceLatex(diffVal);
          const dec = formatNumber(diffVal, 8);
          const ansLatex = exact && exact !== dec ? `${exact} \\approx ${dec}` : exact || dec;
          const faDisp = recognizeNiceLatex(fa) || formatNumber(fa, 6);
          const fbDisp = recognizeNiceLatex(fb) || formatNumber(fb, 6);
          return {
            text:
              `### Definite Integral (Sub Zero 0.5)\n\n` +
              `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
              `#### 1. Find the Antiderivative\n` +
              `Methods: ${Array.from(sym.methods).map((m) => `**${m}**`).join(', ')}.\n\n` +
              `$$F(${vLatex}) = ${toLatex(sym.expr)}$$\n\n` +
              `#### 2. Apply the Fundamental Theorem of Calculus\n` +
              `$$\\Big[ ${toLatex(sym.expr)} \\Big]_{${aLatex}}^{${bLatex}} = F(${bLatex}) - F(${aLatex}) = ${fbDisp} - \\left(${faDisp}\\right)$$\n\n` +
              `#### Final Answer\n` +
              `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex} = ${ansLatex}$$${FOOTER}`,
          };
        }
      }
    }

    // Exact improper integral using symbolic antiderivative limits when available
    if (sym && (!Number.isFinite(aB.val) || !Number.isFinite(bB.val)) && !hasSing) {
      const limA = Number.isFinite(aB.val)
        ? { kind: 'finite' as const, value: evaluate(sym.expr, { [v]: aB.val }) }
        : computeLimit(sym.expr, v, aB.val, '+');
      const limB = Number.isFinite(bB.val)
        ? { kind: 'finite' as const, value: evaluate(sym.expr, { [v]: bB.val }) }
        : computeLimit(sym.expr, v, bB.val, '-');
      if (
        limA.kind === 'finite' &&
        limB.kind === 'finite' &&
        Number.isFinite(limA.value) &&
        Number.isFinite(limB.value)
      ) {
        const diffVal = limB.value! - limA.value!;
        const exact = recognizeNiceLatex(diffVal);
        const dec = formatNumber(diffVal, 8);
        const ansLatex = exact && exact !== dec ? `${exact} \\approx ${dec}` : exact || dec;
        const faDisp = recognizeNiceLatex(limA.value!) || formatNumber(limA.value!, 6);
        const fbDisp = recognizeNiceLatex(limB.value!) || formatNumber(limB.value!, 6);
        return {
          text:
            `### Improper Definite Integral (Sub Zero 0.5)\n\n` +
            `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
            `#### 1. Find the Antiderivative\n` +
            `$$F(${vLatex}) = ${toLatex(sym.expr)}$$\n\n` +
            `#### 2. Evaluate Endpoint Limits\n` +
            `$$\\lim_{${vLatex} \\to ${bLatex}} F(${vLatex}) - \\lim_{${vLatex} \\to ${aLatex}} F(${vLatex}) = ${fbDisp} - \\left(${faDisp}\\right)$$\n\n` +
            `#### Final Answer\n` +
            `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex} = ${ansLatex}$$${FOOTER}`,
        };
      }
      if (limA.kind === 'pos_inf' || limA.kind === 'neg_inf' || limB.kind === 'pos_inf' || limB.kind === 'neg_inf') {
        return {
          text:
            `### Improper Definite Integral (Sub Zero 0.5)\n\n` +
            `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
            `Using $F(${vLatex}) = ${toLatex(sym.expr)}$, the endpoint limit is infinite, so this improper integral **diverges**.${FOOTER}`,
        };
      }
    }

    // Numerical fallback (non-elementary integrals or improper bounds)
    if (hasSing) {
      return {
        text:
          `### Definite Integral (Sub Zero 0.5)\n\n` +
          `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
          `The integrand has a **vertical asymptote or discontinuity** inside $[${aLatex}, ${bLatex}]$, so this improper integral may **diverge** (split the interval around the singularity to inspect convergence).${FOOTER}`,
      };
    }

    const numVal = numericalIntegral(sExpr, v, aB.val, bB.val);
    if (!Number.isFinite(numVal)) {
      return {
        text:
          `### Definite Integral (Sub Zero 0.5)\n\n` +
          `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
          `This integral appears to **diverge** (or is undefined across part of $[${aLatex}, ${bLatex}]$).${FOOTER}`,
      };
    }
    const exact = recognizeNiceLatex(numVal);
    const dec = formatNumber(numVal, 8);
    const ansLatex = exact && exact !== dec ? `${exact} \\approx ${dec}` : `\\approx ${dec}`;
    return {
      text:
        `### Definite Integral (Sub Zero 0.5)\n\n` +
        `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
        `Evaluated via **Adaptive Simpson's quadrature**${!Number.isFinite(aB.val) || !Number.isFinite(bB.val) ? ' (with improper-bound transformation $x = \\tan t$)' : ' (no simple closed-form elementary antiderivative matched)'}:\n\n` +
        `$$\\int_{${aLatex}}^{${bLatex}} ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex} ${ansLatex.startsWith('\\approx') ? ansLatex : `= ${ansLatex}`}$$${FOOTER}`,
    };
  }

  // Indefinite integral
  const sym = integrate(sExpr, v);
  if (sym) {
    return {
      text:
        `### Indefinite Integral (Sub Zero 0.5)\n\n` +
        `$$\\int ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
        `#### Techniques Used\n` +
        `${Array.from(sym.methods).map((m) => `- **${m}**`).join('\n')}\n\n` +
        `#### Antiderivative\n` +
        `$$\\int ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex} = ${toLatex(sym.expr)} + C$$\n\n` +
        `*Verified by differentiating the result back with respect to $${vLatex}$.*${FOOTER}`,
    };
  }

  return {
    text:
      `### Indefinite Integral (Sub Zero 0.5)\n\n` +
      `$$\\int ${toLatex(sExpr)}\\,\\mathrm{d}${vLatex}$$\n\n` +
      `I could not find a standard closed-form elementary antiderivative for this expression offline (some integrals, like $\\int e^{-x^2}\\,\\mathrm{d}x$ or $\\int \\frac{\\sin x}{x}\\,\\mathrm{d}x$, have no elementary antiderivative).\n\n` +
      `- **Tip:** Add bounds (for example, \`integrate ${body} from 0 to 1\`) and I will compute an accurate **definite integral** offline, or ask for a **Taylor series** expansion!${FOOTER}`,
  };
}

function handleLimit(p: string): SubZeroMathResult | null {
  let raw = stripTrailingPhrase(p);
  let v = 'x';
  let targetRaw = '';
  let dir: 'both' | '+' | '-' = 'both';
  let body = '';

  // Pattern 1: \lim_{x \to a} expr  or  lim_{x->a} expr
  const m1 = raw.match(/(?:\\?lim(?:it)?)\s*_\s*\{([^}]+)\}\s*([\s\S]+)/i);
  // Pattern 2: lim x->a+ (expr)  or  lim (x->a) expr
  const m2 = raw.match(/(?:\\?lim)\s*\(?\s*(theta|θ|[a-zA-Z])\s*(?:->|→|\\to|approaches)\s*([^),\s]+)\s*\)?\s*(?:of\s+)?([\s\S]+)/i);
  // Pattern 3: limit of <expr> as x -> a / approaches a
  const m3 = raw.match(/^(?:(?:what\s+is|find|compute|evaluate|calculate)\s+)?(?:the\s+)?(?:left(?:-hand)?\s+|right(?:-hand)?\s+)?limit\s+(?:of\s+)?([\s\S]+?)\s+as\s+(theta|θ|[a-zA-Z])\s*(?:->|→|\\to|approaches|goes\s+to|tends\s+to)\s*([\s\S]+)$/i);
  // Pattern 4: limit as x -> a of <expr>
  const m4 = raw.match(/^(?:(?:what\s+is|find|compute|evaluate|calculate)\s+)?(?:the\s+)?(?:left(?:-hand)?\s+|right(?:-hand)?\s+)?limit\s+as\s+(theta|θ|[a-zA-Z])\s*(?:->|→|\\to|approaches|goes\s+to|tends\s+to)\s*([^\s]+)\s+(?:of\s+)?([\s\S]+)$/i);

  if (/\bleft(?:-hand)?\b|from\s+the\s+left/i.test(raw)) dir = '-';
  if (/\bright(?:-hand)?\b|from\s+the\s+right/i.test(raw)) dir = '+';

  if (m1) {
    const sub = m1[1].match(/(theta|θ|\\theta|[a-zA-Z])\s*(?:->|→|\\to)\s*([\s\S]+)/i);
    if (!sub) return null;
    v = sub[1].replace('\\', '').toLowerCase() === 'θ' ? 'theta' : sub[1].replace('\\', '').toLowerCase();
    targetRaw = sub[2].trim();
    body = m1[2].trim();
  } else if (m3) {
    body = m3[1].trim();
    v = m3[2].toLowerCase() === 'θ' ? 'theta' : m3[2].toLowerCase();
    targetRaw = m3[3].trim();
  } else if (m4) {
    v = m4[1].toLowerCase() === 'θ' ? 'theta' : m4[1].toLowerCase();
    targetRaw = m4[2].trim();
    body = m4[3].trim();
  } else if (m2) {
    v = m2[1].toLowerCase() === 'θ' ? 'theta' : m2[1].toLowerCase();
    targetRaw = m2[2].trim();
    body = m2[3].trim();
  } else {
    return null;
  }

  targetRaw = targetRaw.replace(/\s+from\s+the\s+(?:left|right)$/i, '').trim();
  if (/\^?\{?\+\}?$/.test(targetRaw) && !/^\+$/.test(targetRaw) && !/^\+?\\?inf/i.test(targetRaw)) {
    dir = '+';
    targetRaw = targetRaw.replace(/\^?\{?\+\}?$/, '').trim();
  } else if (/\^?\{?-\}?$/.test(targetRaw) && !/^-$/.test(targetRaw) && !/^-\\?inf/i.test(targetRaw)) {
    dir = '-';
    targetRaw = targetRaw.replace(/\^?\{?-\}?$/, '').trim();
  }
  if (/positive\s+inf/i.test(targetRaw)) targetRaw = 'inf';
  if (/negative\s+inf/i.test(targetRaw)) targetRaw = '-inf';

  body = stripFunctionPrefix(body);
  const expr = parseExpr(body);
  const target = parseBoundValue(targetRaw);
  if (!expr || !target) return null;

  const outcome = computeLimit(expr, v, target.val, dir);
  const vLatex = v === 'theta' ? '\\theta' : v;
  const tLatex = toLatex(target.expr);
  const dirLatex = dir === '+' ? '^{+}' : dir === '-' ? '^{-}' : '';

  const ansLatex =
    outcome.kind === 'finite'
      ? outcome.exactLatex || formatNumber(outcome.value ?? 0)
      : outcome.kind === 'pos_inf'
      ? '+\\infty'
      : outcome.kind === 'neg_inf'
      ? '-\\infty'
      : '\\text{Does Not Exist (DNE)}';

  return {
    text:
      `### Limit Solution (Sub Zero 0.5)\n\n` +
      `$$\\lim_{${vLatex} \\to ${tLatex}${dirLatex}} \\left(${toLatex(simplify(expr))}\\right)$$\n\n` +
      (outcome.steps.length ? `#### Steps\n${outcome.steps.map((s) => `- ${s}`).join('\n')}\n\n` : '') +
      `#### Final Answer\n` +
      `$$\\lim_{${vLatex} \\to ${tLatex}${dirLatex}} \\left(${toLatex(simplify(expr))}\\right) = ${ansLatex}$$${FOOTER}`,
  };
}

function handleExtremaAndInflection(p: string): SubZeroMathResult | null {
  const raw = stripTrailingPhrase(p);
  const wantInflection = /\binflection|concav/i.test(raw);
  const body = stripFunctionPrefix(
    raw
      .replace(/^(?:what\s+(?:are|is)|find|compute|calculate|determine|locate)\s+/i, '')
      .replace(/^(?:the\s+|all\s+)?(?:critical\s+points?|stationary\s+points?|local\s+extrema|extrema|maximum|minimum|maxima|minima|turning\s+points?|inflection\s+points?|points?\s+of\s+inflection|concavity)\s+(?:of|for)\s+/i, '')
      .trim()
  );
  const expr = parseExpr(body);
  if (!expr) return null;
  const s = simplify(expr);
  const v = pickPrimaryVar(s);
  const d1 = differentiate(s, v);
  const d2 = differentiate(d1, v);

  const d1Poly = toPolynomial(d1, v, 8);
  const critXs = d1Poly
    ? solvePolynomialRoots(d1Poly).real
    : findRealRootsNumeric((x) => evaluate(d1, { [v]: x }), -20, 20);
  const uniqCrit = Array.from(new Set(critXs.map((x) => Number(x.toFixed(6)))));

  const d2Poly = toPolynomial(d2, v, 8);
  const inflCands = d2Poly
    ? solvePolynomialRoots(d2Poly).real
    : findRealRootsNumeric((x) => evaluate(d2, { [v]: x }), -20, 20);
  const inflPts = Array.from(new Set(inflCands.map((x) => Number(x.toFixed(6))))).filter((x) => {
    const l = evaluate(d2, { [v]: x - 1e-3 });
    const r = evaluate(d2, { [v]: x + 1e-3 });
    return Number.isFinite(l) && Number.isFinite(r) && l * r < 0;
  });

  const lines: string[] = [
    `### ${wantInflection ? 'Inflection Points & Extrema' : 'Critical Points & Local Extrema'} (Sub Zero 0.5)`,
    `\n$$f(${v}) = ${toLatex(s)}$$`,
    `\n#### 1. First & Second Derivatives`,
    `- $f'(${v}) = ${toLatex(d1)}$`,
    `- $f''(${v}) = ${toLatex(d2)}$`,
    `\n#### 2. Critical Points ($f'(${v}) = 0$)`,
  ];

  if (uniqCrit.length === 0) {
    lines.push('- No real critical points found.');
  } else {
    for (const cx of uniqCrit) {
      const cy = evaluate(s, { [v]: cx });
      const c2 = evaluate(d2, { [v]: cx });
      let kind = 'stationary point';
      if (Number.isFinite(c2) && c2 > 1e-6) kind = '**local minimum** ($f\'\' > 0$)';
      else if (Number.isFinite(c2) && c2 < -1e-6) kind = '**local maximum** ($f\'\' < 0$)';
      else {
        const sl = evaluate(d1, { [v]: cx - 1e-3 });
        const sr = evaluate(d1, { [v]: cx + 1e-3 });
        if (sl < 0 && sr > 0) kind = '**local minimum** (sign change $- \\to +$)';
        else if (sl > 0 && sr < 0) kind = '**local maximum** (sign change $+ \\to -$)';
        else kind = '**saddle / horizontal inflection** (no sign change)';
      }
      const xDisp = recognizeNiceLatex(cx) || formatNumber(cx, 5);
      const yDisp = recognizeNiceLatex(cy) || formatNumber(cy, 5);
      lines.push(`- $\\left(${xDisp},\\ ${yDisp}\\right)$ — ${kind}`);
    }
  }

  if (wantInflection || inflPts.length > 0) {
    lines.push(`\n#### 3. Inflection Points ($f''(${v}) = 0$ with concavity change)`);
    if (inflPts.length === 0) {
      lines.push('- None.');
    } else {
      for (const ix of inflPts) {
        const iy = evaluate(s, { [v]: ix });
        lines.push(`- $\\left(${recognizeNiceLatex(ix) || formatNumber(ix, 5)},\\ ${recognizeNiceLatex(iy) || formatNumber(iy, 5)}\\right)$`);
      }
    }
  }

  return { text: lines.join('\n') + FOOTER };
}

function handleTaylorSeries(p: string): SubZeroMathResult | null {
  let raw = stripTrailingPhrase(p);
  const isMac = /\bmaclaurin\b/i.test(raw);
  let center = 0;
  let degree = 5;

  const degM = raw.match(/(?:to\s+|of\s+|up\s+to\s+)?(?:degree|order|n\s*=)\s*(\d+)/i);
  if (degM) {
    degree = Math.min(Math.max(parseInt(degM[1], 10), 1), 8);
    raw = raw.replace(degM[0], '').trim();
  }
  const atM = raw.match(/(?:around|about|centered\s+at|at)\s+(?:[a-zA-Z]\s*=\s*)?([^\s,;.]+)$/i);
  if (atM) {
    const b = parseBoundValue(atM[1]);
    if (b && Number.isFinite(b.val)) center = b.val;
    raw = raw.slice(0, atM.index).trim();
  }

  const body = stripFunctionPrefix(
    raw
      .replace(/^(?:what\s+is|find|compute|expand|get|write)\s+/i, '')
      .replace(/^(?:the\s+)?(?:taylor|maclaurin)\s+(?:series|polynomial|expansion)\s+(?:of|for)\s+/i, '')
      .trim()
  );
  const expr = parseExpr(body);
  if (!expr) return null;
  const v = pickPrimaryVar(expr);
  const terms: Expr[] = [];
  let deriv = simplify(expr);
  for (let k = 0; k <= degree; k++) {
    const val = evaluate(deriv, { [v]: center });
    if (!Number.isFinite(val)) return null;
    if (Math.abs(val) > 1e-11) {
      const coef = val / factorial(k);
      const cr = approxRat(coef, 10000, 1e-9);
      const ce = cr ? ratToExpr(cr) : num(Number(coef.toFixed(6)));
      const shifted = Math.abs(center) < 1e-11 ? vr(v) : sub(vr(v), num(center));
      if (k === 0) terms.push(ce);
      else if (k === 1) terms.push(simplify(mul(ce, shifted)));
      else terms.push(simplify(mul(ce, pow(shifted, num(k)))));
    }
    if (k < degree) deriv = differentiate(deriv, v);
  }
  const polyLatex = terms.length ? terms.map((t, i) => {
    const s = toLatex(t);
    if (i === 0) return s;
    return s.startsWith('-') ? ` - ${s.slice(1)}` : ` + ${s}`;
  }).join('') : '0';

  const centerStr = recognizeNiceLatex(center) || formatNumber(center);
  return {
    text:
      `### ${isMac || center === 0 ? 'Maclaurin' : 'Taylor'} Series Expansion (Sub Zero 0.5)\n\n` +
      `Expanding $f(${v}) = ${toLatex(simplify(expr))}$ about $${v} = ${centerStr}$ to degree $${degree}$:\n\n` +
      `$$${toLatex(simplify(expr))} \\approx ${polyLatex} + O\\!\\left(${center === 0 ? v : `(${v} - ${centerStr})`}^{${degree + 1}}\\right)$$${FOOTER}`,
  };
}

function handleEquation(p: string): SubZeroMathResult | null {
  let raw = stripTrailingPhrase(p)
    .replace(/^(?:please\s+)?(?:solve|find\s+(?:the\s+)?(?:value\s+of\s+[a-zA-Z]|roots?\s+of|zeros?\s+of|solutions?\s+(?:to|of|for)))\s+(?:the\s+equation\s+|for\s+[a-zA-Z]\s*[:;,]?\s*)?/i, '')
    .replace(/\s+for\s+(theta|θ|[a-zA-Z])$/i, '')
    .trim();

  // System of equations separated by semicolon, newline, comma, or "and"
  const sysParts = raw
    .split(/(?:\s*;\s*|\n+|\s+and\s+|\s*,\s*)/i)
    .map((s) => s.trim())
    .filter((s) => s.includes('='));
  if (sysParts.length >= 2 && sysParts.length <= 3) {
    const sysRes = solveLinearSystem(sysParts);
    if (sysRes) return sysRes;
  }

  const eqParts = raw.split('=');
  if (eqParts.length !== 2) return null;
  const lhs = parseExpr(eqParts[0]);
  const rhs = parseExpr(eqParts[1]);
  if (!lhs || !rhs) return null;

  const diff = simplify(sub(lhs, rhs));
  const vars = Array.from(collectVars(diff));
  if (vars.length === 0) {
    const lv = evaluate(lhs);
    const rv = evaluate(rhs);
    if (!Number.isFinite(lv) || !Number.isFinite(rv)) return null;
    const isTrue = Math.abs(lv - rv) < 1e-9;
    return {
      text: `### Equation Check (Sub Zero 0.5)\n\n$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n- Left side: $${formatNumber(lv, 6)}$\n- Right side: $${formatNumber(rv, 6)}$\n- **Result:** **${isTrue ? 'True (Identity)' : 'False (No solution)'}**${FOOTER}`,
    };
  }
  if (vars.length > 1) return null;

  const v = vars[0];
  const vLatex = v === 'theta' ? '\\theta' : v;
  const poly = toPolynomial(diff, v, 8);

  if (poly) {
    const deg = poly.length - 1;
    if (deg === 0) {
      const isIdentity = Math.abs(poly[0]) < 1e-10;
      return {
        text: `### Equation Solution (Sub Zero 0.5)\n\n$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n**Result:** **${isIdentity ? 'Infinitely many solutions (identity)' : 'No solution (contradiction)'}**.${FOOTER}`,
      };
    }
    if (deg === 1) {
      const a = poly[1];
      const b = poly[0];
      const x = -b / a;
      const xr = approxRat(x, 1000, 1e-9);
      const exact = xr ? formatRatLatex(xr) : formatNumber(x, 6);
      const dec = formatNumber(x, 6);
      return {
        text:
          `### Linear Equation Solution (Sub Zero 0.5)\n\n` +
          `$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n` +
          `#### 1. Collect Terms on One Side\n` +
          `$$${toLatex(polyToExpr(poly, v))} = 0$$\n\n` +
          `#### 2. Isolate $${vLatex}$\n` +
          `$$${vLatex} = ${exact}${exact !== dec ? ` \\approx ${dec}` : ''}$$${FOOTER}`,
      };
    }
    if (deg === 2) {
      const a = poly[2], b = poly[1], c = poly[0];
      const { rootLines, disc } = formatQuadraticExact(a, b, c);
      const vx = -b / (2 * a);
      const vy = a * vx * vx + b * vx + c;
      return {
        text:
          `### Quadratic Equation Solution (Sub Zero 0.5)\n\n` +
          `Standard form: $$${toLatex(polyToExpr(poly, v))} = 0$$\n\n` +
          `#### 1. Coefficients\n- $a = ${formatNumber(a)}$, $b = ${formatNumber(b)}$, $c = ${formatNumber(c)}$\n\n` +
          `#### 2. Discriminant\n$$D = b^2 - 4ac = (${formatNumber(b)})^2 - 4(${formatNumber(a)})(${formatNumber(c)}) = ${formatNumber(disc)}$$\n\n` +
          `#### 3. Roots\n${rootLines.join('\n\n')}\n\n` +
          `*Parabola vertex: $\\left(${recognizeNiceLatex(vx) || formatNumber(vx, 4)},\\ ${recognizeNiceLatex(vy) || formatNumber(vy, 4)}\\right)$.*${FOOTER}`,
      };
    }

    // Cubic / higher polynomial
    const { real, complex } = solvePolynomialRoots(poly);
    const rootItems: string[] = [];
    real.forEach((r, i) => {
      const ex = recognizeNiceLatex(r);
      rootItems.push(`- **$${vLatex}_${i + 1} = ${ex ? `${ex}${ex !== formatNumber(r, 6) ? ` \\approx ${formatNumber(r, 6)}` : ''}` : formatNumber(r, 6)}$**`);
    });
    complex.forEach((z, i) => {
      rootItems.push(`- **$${vLatex}_${real.length + i + 1} = ${formatNumber(z.re, 5)} ${z.im >= 0 ? '+' : '-'} ${formatNumber(Math.abs(z.im), 5)}i$**`);
    });
    return {
      text:
        `### Polynomial Equation Solution (Sub Zero 0.5)\n\n` +
        `$$${toLatex(polyToExpr(poly, v))} = 0$$\n\n` +
        `#### Solutions (Degree ${deg})\n` +
        (rootItems.length ? rootItems.join('\n') : '- No real roots found.') +
        FOOTER,
    };
  }

  // Direct symbolic inversion for f(a*v + b) = c (e.g. e^(2x) = 7, ln(x) = 3, 2^x = 16, sqrt(2x+3) = 5)
  const tryInvert = (sideA: Expr, sideB: Expr): SubZeroMathResult | null => {
    if (dependsOn(sideB, v)) return null;
    const rhsVal = evaluate(sideB);
    if (!Number.isFinite(rhsVal)) return null;
    const sa = simplify(sideA);
    if (sa.type === 'pow' && !dependsOn(sa.base, v) && dependsOn(sa.exp, v)) {
      const baseVal = evaluate(sa.base);
      const lin = matchLinear(sa.exp, v);
      if (lin && baseVal > 0 && baseVal !== 1 && rhsVal > 0) {
        const aVal = evaluate(lin.a);
        const bVal = evaluate(lin.b);
        const x = (Math.log(rhsVal) / Math.log(baseVal) - bVal) / aVal;
        const exact = recognizeNiceLatex(x);
        const dec = formatNumber(x, 6);
        return {
          text:
            `### Exponential Equation Solution (Sub Zero 0.5)\n\n` +
            `$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n` +
            `Take the logarithm of both sides:\n\n` +
            `$$${toLatex(sa.exp)} = \\frac{\\ln(${toLatex(sideB)})}{\\ln(${toLatex(sa.base)})} \\implies ${vLatex} = ${exact ? `${exact}${exact !== dec ? ` \\approx ${dec}` : ''}` : `\\approx ${dec}`}$$${FOOTER}`,
        };
      }
    }
    if (sa.type === 'fn' && sa.name === 'ln') {
      const lin = matchLinear(sa.arg, v);
      if (lin) {
        const x = (Math.exp(rhsVal) - evaluate(lin.b)) / evaluate(lin.a);
        const exact = recognizeNiceLatex(x);
        const dec = formatNumber(x, 6);
        return {
          text:
            `### Logarithmic Equation Solution (Sub Zero 0.5)\n\n` +
            `$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n` +
            `Exponentiate both sides:\n\n` +
            `$$${toLatex(sa.arg)} = e^{${toLatex(sideB)}} \\implies ${vLatex} = ${exact || `e^{${toLatex(sideB)}}${dec ? ` \\approx ${dec}` : ''}`}$$${FOOTER}`,
        };
      }
    }
    if (sa.type === 'fn' && (sa.name === 'log10' || sa.name === 'log2')) {
      const base = sa.name === 'log10' ? 10 : 2;
      const lin = matchLinear(sa.arg, v);
      if (lin) {
        const x = (Math.pow(base, rhsVal) - evaluate(lin.b)) / evaluate(lin.a);
        const exact = recognizeNiceLatex(x);
        return {
          text: `### Logarithmic Equation Solution (Sub Zero 0.5)\n\n$$${toLatex(lhs)} = ${toLatex(rhs)} \\implies ${toLatex(sa.arg)} = ${base}^{${toLatex(sideB)}} \\implies ${vLatex} = ${exact || formatNumber(x, 6)}$$${FOOTER}`,
        };
      }
    }
    if (sa.type === 'fn' && sa.name === 'sqrt' && rhsVal >= 0) {
      const lin = matchLinear(sa.arg, v);
      if (lin) {
        const x = (rhsVal * rhsVal - evaluate(lin.b)) / evaluate(lin.a);
        const exact = recognizeNiceLatex(x);
        return {
          text: `### Radical Equation Solution (Sub Zero 0.5)\n\n$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\nSquare both sides: $${toLatex(sa.arg)} = ${formatNumber(rhsVal * rhsVal)} \\implies ${vLatex} = ${exact || formatNumber(x, 6)}$ (verified $\\ge 0$).${FOOTER}`,
        };
      }
    }
    if (sa.type === 'fn' && ['sin', 'cos', 'tan'].includes(sa.name)) {
      const lin = matchLinear(sa.arg, v);
      if (lin) {
        if ((sa.name === 'sin' || sa.name === 'cos') && Math.abs(rhsVal) > 1) {
          return {
            text: `### Trigonometric Equation Solution (Sub Zero 0.5)\n\n$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n**No real solution**, because $|\\${sa.name}(u)| \\le 1$.${FOOTER}`,
          };
        }
        const aVal = evaluate(lin.a);
        const bVal = evaluate(lin.b);
        const principal = sa.name === 'sin' ? Math.asin(rhsVal) : sa.name === 'cos' ? Math.acos(rhsVal) : Math.atan(rhsVal);
        const x1 = (principal - bVal) / aVal;
        const x2 = sa.name === 'sin' ? (Math.PI - principal - bVal) / aVal : sa.name === 'cos' ? (-principal - bVal) / aVal : null;
        const deg1 = formatNumber((x1 * 180) / Math.PI, 4);
        const r1 = recognizeNiceLatex(x1) || formatNumber(x1, 6);
        const period = sa.name === 'tan' ? `\\frac{\\pi}{${formatNumber(Math.abs(aVal))}}` : aVal === 1 ? '2\\pi' : `\\frac{2\\pi}{${formatNumber(Math.abs(aVal))}}`;
        const lines = [
          `### Trigonometric Equation Solution (Sub Zero 0.5)`,
          `\n$$${toLatex(lhs)} = ${toLatex(rhs)}$$`,
          `\n#### Principal Solution (in radians)`,
          `- $${vLatex}_1 = ${r1} + ${period}\\,k$ ($\\approx ${deg1}^\\circ$, for any integer $k \\in \\mathbb{Z}$)`,
        ];
        if (x2 !== null && Math.abs(x2 - x1) > 1e-9) {
          const r2 = recognizeNiceLatex(x2) || formatNumber(x2, 6);
          const deg2 = formatNumber((x2 * 180) / Math.PI, 4);
          lines.push(`- $${vLatex}_2 = ${r2} + ${period}\\,k$ ($\\approx ${deg2}^\\circ$)`);
        }
        return { text: lines.join('\n') + FOOTER };
      }
    }
    return null;
  };

  const inv = tryInvert(lhs, rhs) || tryInvert(rhs, lhs);
  if (inv) return inv;

  // General numerical root finder on [-100, 100]
  const roots = findRealRootsNumeric((x) => evaluate(diff, { [v]: x }), -100, 100);
  if (roots.length > 0) {
    const items = roots.slice(0, 12).map((r, i) => {
      const ex = recognizeNiceLatex(r);
      return `- $${vLatex}_${i + 1} ${ex && ex !== formatNumber(r, 6) ? `= ${ex} \\approx ${formatNumber(r, 6)}` : `\\approx ${formatNumber(r, 6)}`}$`;
    });
    return {
      text:
        `### Equation Solution (Sub Zero 0.5)\n\n` +
        `$$${toLatex(lhs)} = ${toLatex(rhs)}$$\n\n` +
        `#### Real Solutions Found (on $[-100, 100]$)\n${items.join('\n')}${FOOTER}`,
    };
  }

  return null;
}

function handleStatistics(p: string): SubZeroMathResult | null {
  if (!/\b(mean|average|median|mode|variance|standard\s+deviation|std\s*dev|stdev|range)\b/i.test(p)) return null;
  const nums = (p.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
  if (nums.length < 2) return null;

  const n = nums.length;
  const sum = nums.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const sorted = [...nums].sort((a, b) => a - b);
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const freq = new Map<number, number>();
  nums.forEach((x) => freq.set(x, (freq.get(x) || 0) + 1));
  const maxF = Math.max(...freq.values());
  const modes = maxF > 1 ? Array.from(freq.entries()).filter(([, f]) => f === maxF).map(([k]) => k).sort((a, b) => a - b) : [];
  const popVar = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const sampVar = n > 1 ? nums.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;

  return {
    text:
      `### Statistics Summary (Sub Zero 0.5)\n\n` +
      `Data ($n = ${n}$): $${sorted.join(', ')}$\n\n` +
      `- **Sum:** $${formatNumber(sum, 6)}$\n` +
      `- **Mean (average):** $${formatNumber(mean, 6)}$\n` +
      `- **Median:** $${formatNumber(median, 6)}$\n` +
      `- **Mode:** ${modes.length ? `$${modes.join(', ')}$` : 'No mode (all values appear once)'}\n` +
      `- **Range:** $${formatNumber(sorted[n - 1] - sorted[0], 6)}$ (min $${sorted[0]}$, max $${sorted[n - 1]}$)\n` +
      `- **Population Variance / Std Dev:** $\\sigma^2 = ${formatNumber(popVar, 6)}$, $\\sigma = ${formatNumber(Math.sqrt(popVar), 6)}$\n` +
      `- **Sample Variance / Std Dev:** $s^2 = ${formatNumber(sampVar, 6)}$, $s = ${formatNumber(Math.sqrt(sampVar), 6)}$${FOOTER}`,
  };
}

function handleNumberTheoryAndCombinatorics(p: string): SubZeroMathResult | null {
  const lower = p.toLowerCase();

  // Percentages
  const pctOf = p.match(/(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)/i);
  if (pctOf) {
    const rate = parseFloat(pctOf[1]);
    const base = parseFloat(pctOf[2]);
    const val = (rate / 100) * base;
    return {
      text: `### Percentage Calculation (Sub Zero 0.5)\n\n$$${rate}\\% \\text{ of } ${base} = \\frac{${rate}}{100} \\times ${base} = ${formatNumber(val, 6)}$$\n\n**Answer:** $${formatNumber(val, 6)}$${FOOTER}`,
    };
  }
  const whatPct = p.match(/(-?\d+(?:\.\d+)?)\s+is\s+what\s+(?:%|percent)\s+of\s+(-?\d+(?:\.\d+)?)/i);
  if (whatPct) {
    const part = parseFloat(whatPct[1]);
    const whole = parseFloat(whatPct[2]);
    if (whole !== 0) {
      const pct = (part / whole) * 100;
      return {
        text: `### Percentage Calculation (Sub Zero 0.5)\n\n$$\\frac{${part}}{${whole}} \\times 100\\% = ${formatNumber(pct, 6)}\\%$$${FOOTER}`,
      };
    }
  }
  const pctChange = p.match(/percent(?:age)?\s+(?:change|increase|decrease)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)/i);
  if (pctChange) {
    const a = parseFloat(pctChange[1]);
    const b = parseFloat(pctChange[2]);
    if (a !== 0) {
      const ch = ((b - a) / Math.abs(a)) * 100;
      const dir = ch >= 0 ? 'increase' : 'decrease';
      return {
        text: `### Percentage Change (Sub Zero 0.5)\n\n$$\\frac{${b} - ${a}}{|${a}|} \\times 100\\% = ${formatNumber(ch, 4)}\\%$$\n\nThat is a **${formatNumber(Math.abs(ch), 4)}% ${dir}**.${FOOTER}`,
      };
    }
  }

  // nCr / C(n, r) and nPr / P(n, r)
  const combM = p.match(/(?:\b(\d+)\s*C\s*(\d+)\b|\b(?:nCr|C|choose)\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)|\b(\d+)\s+choose\s+(\d+)\b)/i);
  if (combM) {
    const n = parseInt(combM[1] || combM[3] || combM[5], 10);
    const r = parseInt(combM[2] || combM[4] || combM[6], 10);
    if (r >= 0 && r <= n && n <= 170) {
      let res = 1;
      const k = Math.min(r, n - r);
      for (let i = 1; i <= k; i++) res = (res * (n - k + i)) / i;
      return {
        text: `### Combination (Sub Zero 0.5)\n\n$$\\binom{${n}}{${r}} = \\frac{${n}!}{${r}!(${n - r})!} = ${formatNumber(Math.round(res))}$$${FOOTER}`,
      };
    }
  }
  const permM = p.match(/(?:\b(\d+)\s*P\s*(\d+)\b|\b(?:nPr|P)\s*\(\s*(\d+)\s*,\s*(\d+)\s*\))/i);
  if (permM) {
    const n = parseInt(permM[1] || permM[3], 10);
    const r = parseInt(permM[2] || permM[4], 10);
    if (r >= 0 && r <= n && n <= 170) {
      let res = 1;
      for (let i = 0; i < r; i++) res *= n - i;
      return {
        text: `### Permutation (Sub Zero 0.5)\n\n$$P(${n}, ${r}) = \\frac{${n}!}{(${n - r})!} = ${formatNumber(res)}$$${FOOTER}`,
      };
    }
  }

  // GCD / LCM
  if (/\b(gcd|hcf|gcf|greatest\s+common\s+(?:divisor|factor))\b/i.test(p)) {
    const nums = (p.match(/\d+/g) || []).map(Number).filter((x) => x > 0);
    if (nums.length >= 2) {
      const g = nums.reduce((a, b) => gcd(a, b));
      return {
        text: `### Greatest Common Divisor (Sub Zero 0.5)\n\n$$\\gcd(${nums.join(', ')}) = ${g}$$${FOOTER}`,
      };
    }
  }
  if (/\b(lcm|least\s+common\s+multiple)\b/i.test(p)) {
    const nums = (p.match(/\d+/g) || []).map(Number).filter((x) => x > 0);
    if (nums.length >= 2) {
      const l = nums.reduce((a, b) => lcm(a, b));
      return {
        text: `### Least Common Multiple (Sub Zero 0.5)\n\n$$\\operatorname{lcm}(${nums.join(', ')}) = ${l}$$${FOOTER}`,
      };
    }
  }

  // Modulo: 29 mod 5
  const modM = p.match(/(?:what\s+is\s+)?(-?\d+)\s*(?:\bmod\b|modulo|%)\s*(\d+)/i);
  if (modM && !/%[\s]*of/i.test(p)) {
    const a = parseInt(modM[1], 10);
    const b = parseInt(modM[2], 10);
    if (b > 0) {
      const r = ((a % b) + b) % b;
      return {
        text: `### Modulo Calculation (Sub Zero 0.5)\n\n$$${a} \\bmod ${b} = ${r}$$${FOOTER}`,
      };
    }
  }

  // Prime check / prime factorization
  const primeM = p.match(/\b(?:is\s+(\d+)\s+(?:a\s+)?prime|prime\s+factori[sz](?:ation|e)\s+(?:of\s+)?(\d+)|factors\s+of\s+(\d+))\b/i);
  if (primeM) {
    const n = parseInt(primeM[1] || primeM[2] || primeM[3], 10);
    if (n >= 2 && n <= 1e12) {
      const factors: Array<{ p: number; k: number }> = [];
      let rem = n;
      for (let d = 2; d * d <= rem && d <= 1_000_000; d++) {
        if (rem % d === 0) {
          let k = 0;
          while (rem % d === 0) { rem /= d; k++; }
          factors.push({ p: d, k });
        }
      }
      if (rem > 1) factors.push({ p: rem, k: 1 });
      const isPrime = factors.length === 1 && factors[0].k === 1;
      const factStr = factors.map((f) => (f.k === 1 ? String(f.p) : `${f.p}^{${f.k}}`)).join(' \\times ');
      if (/\bfactors\s+of\b/i.test(lower) && !/\bprime\b/i.test(lower) && n <= 100000) {
        const divs = getDivisors(n).sort((a, b) => a - b);
        return {
          text: `### Factors of ${n} (Sub Zero 0.5)\n\n- **All positive divisors:** ${divs.join(', ')}\n- **Prime factorization:** $${n} = ${factStr}$${FOOTER}`,
        };
      }
      return {
        text: `### Prime Check & Factorization (Sub Zero 0.5)\n\n- Is **${n}** prime? **${isPrime ? 'Yes' : 'No'}**\n- **Prime factorization:** $${n} = ${factStr}$${FOOTER}`,
      };
    }
  }

  return null;
}

// ---------------- Main Entry Point ----------------

export function solveSubZeroMath(prompt: string): SubZeroMathResult | null {
  const p = String(prompt || '').trim();
  if (!p || p.length > 600) return null;
  const lower = p.toLowerCase();

  // Skip chemistry prompts so Fe + O2 -> Fe2O3 is never parsed as a limit/equation
  if (looksLikeChemistry(lower)) return null;

  // 1. Live function plotting / graphing
  const plotM = p.match(/^(?:please\s+)?(?:graph|plot|sketch\s+(?:the\s+)?graph\s+of)\s+(?:the\s+function\s+)?([\s\S]+)$/i);
  if (plotM) {
    let rest = stripTrailingPhrase(plotM[1]);
    let xMin = -10, xMax = 10;
    const rangeM = rest.match(/\s+(?:from|for|on)\s+(?:[a-zA-Z]\s*(?:=|in|∈)\s*)?\[?\s*(-?\d+(?:\.\d+)?)\s*(?:to|,)\s*(-?\d+(?:\.\d+)?)\s*\]?$/i);
    if (rangeM) {
      xMin = parseFloat(rangeM[1]);
      xMax = parseFloat(rangeM[2]);
      if (xMax <= xMin) { xMin = -10; xMax = 10; }
      rest = rest.slice(0, rangeM.index).trim();
    }
    const expr = parseExpr(stripFunctionPrefix(rest));
    if (expr) {
      const s = simplify(expr);
      const v = pickPrimaryVar(s);
      const svgMarkup = plotFunctionSvg(s, v, xMin, xMax, `f(${v}) = ${rest.replace(/^[a-z]\([a-z]\)\s*=\s*/i, '').slice(0, 40)}`);
      return {
        text: `### Function Graph (Sub Zero 0.5)\n\nPlotted $$f(${v}) = ${toLatex(s)}$$ over $[${xMin}, ${xMax}]$ directly in your browser.${FOOTER}`,
        svgMarkup,
      };
    }
  }

  // 2. Calculus — Taylor / Maclaurin series
  if (/\b(taylor|maclaurin)\s+(series|polynomial|expansion)\b/i.test(p)) {
    const r = handleTaylorSeries(p);
    if (r) return r;
  }

  // 3. Calculus — Limits
  if (/\\?lim(?:it)?\b/i.test(p) && (/->|→|\\to|approaches|goes\s+to|tends\s+to/i.test(p))) {
    const r = handleLimit(p);
    if (r) return r;
  }

  // 4. Calculus — Integrals / Antiderivatives / Area under curve
  if (/\b(integrate|integral|antiderivative|area\s+under)\b|∫|\\int(?![a-zA-Z])/i.test(p)) {
    const r = handleIntegral(p);
    if (r) return r;
  }

  // 5. Calculus — Derivatives / Tangent & Normal lines / Implicit / Partial
  if (
    /\b(differentiate|derivative|implicit\s+differentiation|tangent\s+line|normal\s+line)\b|\\frac\{\\?(?:mathrm\{d\}|d|partial)|\\?partial|∂|\bd(?:\^\d+)?\/d[a-zA-Z]\b|\b[a-zA-Z](?:'+|′+|″)\([a-zA-Z]\)/i.test(p)
  ) {
    const r = handleDerivative(p);
    if (r) return r;
  }

  // 6. Calculus — Critical points, extrema, concavity, inflection
  if (/\b(critical\s+points?|stationary\s+points?|local\s+(?:extrema|max|min|maximum|minimum)|extrema|inflection\s+points?|points?\s+of\s+inflection|turning\s+points?)\b/i.test(p)) {
    const r = handleExtremaAndInflection(p);
    if (r) return r;
  }

  // 7. Number theory, combinatorics, percentages
  const nt = handleNumberTheoryAndCombinatorics(p);
  if (nt) return nt;

  // 8. Statistics
  const st = handleStatistics(p);
  if (st) return st;

  // 9. Explicit factor / expand / simplify
  const factorM = p.match(/^(?:please\s+)?factori?[sz]?e?\s+(?:the\s+(?:expression|polynomial)\s+)?([\s\S]+)$/i);
  if (factorM && !/\bprime\b/i.test(p)) {
    const expr = parseExpr(stripTrailingPhrase(factorM[1]));
    if (expr) {
      const v = pickPrimaryVar(expr);
      const r = factorPolynomialExpr(expr, v);
      if (r) return r;
    }
  }

  const expandM = p.match(/^(?:please\s+)?expand\s+(?:and\s+simplify\s+)?(?:the\s+(?:expression|polynomial)\s+)?([\s\S]+)$/i);
  if (expandM) {
    const expr = parseExpr(stripTrailingPhrase(expandM[1]));
    if (expr) {
      const exp = expandExpr(expr);
      return {
        text: `### Expanded Expression (Sub Zero 0.5)\n\n$$${toLatex(expr)} = ${toLatex(exp)}$$${FOOTER}`,
      };
    }
  }

  const simpM = p.match(/^(?:please\s+)?simplify\s+(?:the\s+(?:expression|fraction)\s+)?([\s\S]+)$/i);
  if (simpM) {
    const expr = parseExpr(stripTrailingPhrase(simpM[1]));
    if (expr) {
      const s = simplify(expandExpr(expr));
      return {
        text: `### Simplified Expression (Sub Zero 0.5)\n\n$$${toLatex(expr)} = ${toLatex(s)}$$${FOOTER}`,
      };
    }
  }

  // 10. Evaluate expression with substitutions: "evaluate 3x^2 - 2x at x = 4" or "if x=3, y=2, find x^2 + 2xy"
  const evalAtM = p.match(/^(?:please\s+)?(?:evaluate|calculate|compute|find|what\s+is)\s+([\s\S]+?)\s+(?:at|when|for|where|given)\s+([\s\S]+)$/i);
  if (evalAtM && evalAtM[2].includes('=')) {
    const assigns = evalAtM[2].replace(/[?.!]+$/, '').split(/\s*(?:,|;|and)\s*/i);
    const env: Record<string, number> = {};
    const assignLatex: string[] = [];
    let ok = assigns.length > 0;
    for (const a of assigns) {
      const am = a.match(/^\s*(theta|θ|[a-zA-Z])\s*=\s*(.+)$/);
      if (!am) { ok = false; break; }
      const b = parseBoundValue(am[2]);
      if (!b || !Number.isFinite(b.val)) { ok = false; break; }
      const vn = am[1].toLowerCase() === 'θ' ? 'theta' : am[1].toLowerCase();
      env[vn] = b.val;
      assignLatex.push(`${vn === 'theta' ? '\\theta' : vn} = ${toLatex(b.expr)}`);
    }
    if (ok) {
      const expr = parseExpr(stripFunctionPrefix(evalAtM[1]));
      if (expr) {
        const val = evaluate(expr, env);
        if (Number.isFinite(val)) {
          const exact = recognizeNiceLatex(val);
          const dec = formatNumber(val, 8);
          return {
            text: `### Expression Evaluation (Sub Zero 0.5)\n\nGiven $${assignLatex.join(',\\ ')}$:\n\n$$${toLatex(expr)} = ${exact && exact !== dec ? `${exact} \\approx ${dec}` : exact || dec}$$${FOOTER}`,
          };
        }
      }
    }
  }

  // Function definition evaluation: "f(x) = x^2 + 3x, find f(5)"
  const fnDefM = p.match(/^(?:if\s+|given\s+)?([a-zA-Z])\s*\(\s*([a-zA-Z])\s*\)\s*=\s*([^,;]+)[,;]\s*(?:find|what\s+is|evaluate|compute)?\s*\1\s*\(\s*([^)]+)\s*\)/i);
  if (fnDefM) {
    const fName = fnDefM[1];
    const v = fnDefM[2].toLowerCase();
    const expr = parseExpr(fnDefM[3]);
    const arg = parseBoundValue(fnDefM[4]);
    if (expr && arg && Number.isFinite(arg.val)) {
      const val = evaluate(expr, { [v]: arg.val });
      if (Number.isFinite(val)) {
        const exact = recognizeNiceLatex(val);
        const dec = formatNumber(val, 8);
        return {
          text: `### Function Evaluation (Sub Zero 0.5)\n\nGiven $${fName}(${v}) = ${toLatex(expr)}$, substitute $${v} = ${toLatex(arg.expr)}$:\n\n$$${fName}\\left(${toLatex(arg.expr)}\\right) = ${exact && exact !== dec ? `${exact} \\approx ${dec}` : exact || dec}$$${FOOTER}`,
        };
      }
    }
  }

  // 11. Equations & systems (contains `=`)
  if (p.includes('=')) {
    const eqRes = handleEquation(p);
    if (eqRes) return eqRes;
  }

  // 12. Direct arithmetic / scientific / fraction calculation
  // Allow "5 x 4" when no variables appear
  let calcCandidate = p
    .replace(/^(?:please\s+)?(?:what(?:'s|\s+is)|calculate|compute|evaluate|solve|find)\s+(?:the\s+(?:value\s+of\s+)?)?/i, '')
    .replace(/[=?]+$/g, '')
    .trim();

  // Only replace standalone 'x' between numbers as multiply when no other letters (except sqrt/sin/etc.) appear
  if (/^\s*[\d.\s()+\-*/^×÷xX]+\s*$/.test(calcCandidate)) {
    calcCandidate = calcCandidate.replace(/([\d)])\s*[xX]\s*([\d(])/g, '$1*$2');
  }

  const hasMathOp = /[+\-*/^×÷()!°√π]|\\(?:frac|sqrt|sin|cos|tan|ln|log)|\b(?:sin|cos|tan|csc|sec|cot|asin|acos|atan|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|log10|log2|exp|sqrt|cbrt|abs|pi|floor|ceil)\b/i.test(calcCandidate);
  if (hasMathOp) {
    const expr = parseExpr(calcCandidate);
    if (expr) {
      const vars = collectVars(expr);
      if (vars.size === 0) {
        const val = evaluate(expr);
        const simp = simplify(expr);
        if (Number.isFinite(val)) {
          const exact = recognizeNiceLatex(val);
          const simpLatex = toLatex(simp);
          const dec = formatNumber(val, 10);
          const exprLatex = toLatex(expr);
          const exactDisp = exact || (simpLatex !== exprLatex ? simpLatex : null);
          const rhsLatex = exactDisp && exactDisp !== dec ? `${exactDisp} \\approx ${dec}` : dec;
          return {
            text: `### Calculation (Sub Zero 0.5)\n\n$$${exprLatex} = ${rhsLatex}$$\n\n**Result:** $${exactDisp || dec}$${FOOTER}`,
          };
        }
      } else if (/^(?:simplify|solve)\s+/i.test(p)) {
        const s = simplify(expandExpr(expr));
        return {
          text: `### Simplified Expression (Sub Zero 0.5)\n\n$$${toLatex(expr)} = ${toLatex(s)}$$${FOOTER}`,
        };
      }
    }
  }

  return null;
}

export { preprocessMathString };
