import katex from 'katex';
import { sanitizeRichHtml } from './sanitize';

const MATH_ENV_REGEX =
  /(?<!\$\$[ \t]*\n?)\\begin\{(equation\*?|align\*?|aligned|gather\*?|gathered|matrix|pmatrix|bmatrix|vmatrix|cases|array)\}([\s\S]*?)\\end\{\1\}/g;

/**
 * Normalizes Gemini / Frost AI Markdown and LaTeX output so:
 * 1. \[...\] and \(...\) and bare \begin{...}...\end{...} render via KaTeX.
 * 2. Spaced inline math like `$ x^2 + 1 $` becomes `$x^2 + 1$` without breaking currency like `$5 and $10`.
 * 3. Malformed or stray prose asterisks (`**`, `*`) are fixed or stripped while keeping real multiplication inside math intact.
 */
export function normalizeAiMarkdown(raw: string): string {
  if (!raw) return '';
  let text = String(raw).replace(/\r\n/g, '\n');

  // 1. Protect fenced code blocks and inline code spans
  const codeTokens: string[] = [];
  text = text.replace(/```[\s\S]*?```/g, (match) => {
    const idx = codeTokens.length;
    codeTokens.push(match);
    return `@@CODE_${idx}@@`;
  });
  text = text.replace(/`[^`\n]+`/g, (match) => {
    const idx = codeTokens.length;
    codeTokens.push(match);
    return `@@CODE_${idx}@@`;
  });

  // 2. Convert standard LaTeX delimiters \[ ... \] and \( ... \) to $$ / $
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => {
    const trimmed = String(inner).trim();
    return trimmed ? `\n$$\n${trimmed}\n$$\n` : '';
  });

  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => {
    const trimmed = String(inner).trim();
    return trimmed ? `$${trimmed}$` : '';
  });

  // Wrap bare LaTeX math environments not already wrapped in $$...$$
  text = text.replace(MATH_ENV_REGEX, (match) => `\n$$\n${match.trim()}\n$$\n`);

  // Ensure multiline $$ ... $$ blocks sit cleanly on block boundaries
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner) => {
    const trimmed = String(inner).trim();
    if (!trimmed) return '';
    if (trimmed.includes('\n')) {
      return `\n$$\n${trimmed}\n$$\n`;
    }
    return `$$${trimmed}$$`;
  });

  // Fix spaced single-dollar inline math like `$ x^2 + 1 $` (avoid currency like "$5 and $10")
  text = text.replace(/(?<!\\)\$(?!\$)([ \t]+)([^$\n]+?)([ \t]+)(?<!\\)\$/g, (full, _s1, inner) => {
    const trimmed = String(inner).trim();
    const looksLikeMath =
      /[\\^_=<>/{}[\]]/.test(trimmed) ||
      /^[a-zA-Z]$/.test(trimmed) ||
      /[a-zA-Z0-9]\s*[+\-*/=]\s*[a-zA-Z0-9]/.test(trimmed);
    if (!looksLikeMath) return full;
    return `$${trimmed}$`;
  });

  // 3. Protect all math spans before cleaning prose asterisks
  const mathTokens: string[] = [];
  text = text.replace(/\$\$[\s\S]*?\$\$/g, (match) => {
    const idx = mathTokens.length;
    mathTokens.push(match);
    return `@@MATH_${idx}@@`;
  });
  text = text.replace(/(?<!\\)\$(?!\$)(?!\s*\d+(?:[.,]\d+)?(?:\s|$|[,.!?;:)]))(?:\\\$|[^$\n])+?(?<!\\)\$/g, (match) => {
    const idx = mathTokens.length;
    mathTokens.push(match);
    return `@@MATH_${idx}@@`;
  });

  // 4. Clean prose asterisks & CommonMark flanking edge cases
  // Convert horizontal rules like *** or * * * to ---
  text = text.replace(/^[ \t]*(?:\*[ \t]*){3,}$/gm, '---');

  // Convert line-leading bullet `* item` to `- item` so list markers never look like stray emphasis
  text = text.replace(/^([ \t]*)\*([ \t]+)(?!\*)/gm, '$1-$2');

  // Fix inner spacing inside ***...*** and **...** so CommonMark parses them reliably
  text = text.replace(/\*\*\*[ \t]+([^\n*]+?)[ \t]*\*\*\*/g, '***$1***');
  text = text.replace(/\*\*\*([^\s*\n][^\n]*?)[ \t]+\*\*\*/g, '***$1***');
  text = text.replace(/\*\*[ \t]+([^\n*]+?)[ \t]*\*\*/g, '**$1**');
  text = text.replace(/\*\*([^\s*\n][^\n]*?)[ \t]+\*\*/g, '**$1**');

  // Fix CommonMark right-flanking failures like `**Step 1:**Details` -> `**Step 1:** Details`
  text = text.replace(/(\*\*[^\n*]+?[:.,!?)\]"']\*\*)([A-Za-z0-9])/g, '$1 $2');
  text = text.replace(/([A-Za-z0-9])(\*\*[^\n*]+?\*\*)/g, '$1 $2');

  // Clean stray/unpaired asterisks per paragraph without harming valid pairs or math multiplication
  text = text
    .split(/\n{2,}/)
    .map((para) => {
      // Remove unpaired ** tokens inside a paragraph
      const boldTokens = para.match(/\*\*/g);
      let cleanedPara = para;
      if (boldTokens && boldTokens.length % 2 === 1) {
        const lastIdx = cleanedPara.lastIndexOf('**');
        if (lastIdx !== -1) {
          cleanedPara = cleanedPara.slice(0, lastIdx) + cleanedPara.slice(lastIdx + 2);
        }
      }

      // Check single * tokens (excluding ** pairs and spaced arithmetic like `3 * 4`)
      const singleStarIndices: number[] = [];
      for (let i = 0; i < cleanedPara.length; i++) {
        if (cleanedPara[i] !== '*') continue;
        if (cleanedPara[i - 1] === '*' || cleanedPara[i + 1] === '*' || cleanedPara[i - 1] === '\\') {
          continue;
        }
        const prev = cleanedPara[i - 1] || ' ';
        const next = cleanedPara[i + 1] || ' ';
        // Keep spaced arithmetic operator ` * ` (e.g. `3 * 4`)
        if (/\s/.test(prev) && /\s/.test(next)) continue;
        singleStarIndices.push(i);
      }

      if (singleStarIndices.length % 2 === 1) {
        const dropIdx = singleStarIndices[singleStarIndices.length - 1];
        cleanedPara = cleanedPara.slice(0, dropIdx) + cleanedPara.slice(dropIdx + 1);
      }

      return cleanedPara;
    })
    .join('\n\n');

  // 5. Restore math and code tokens
  text = text.replace(/@@MATH_(\d+)@@/g, (_m, idx) => mathTokens[Number(idx)] ?? '');
  text = text.replace(/@@CODE_(\d+)@@/g, (_m, idx) => codeTokens[Number(idx)] ?? '');

  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Converts Markdown asterisks (`***`, `**`, `*`) in AI-generated HTML strings (like quiz prompts/explanations)
 * into semantic <strong>/<em> tags while leaving HTML attributes and math equations intact.
 */
export function convertInlineMarkdownToHtml(input: string): string {
  if (!input) return '';
  let text = String(input);

  const protectedSpans: string[] = [];
  const stash = (m: string) => {
    const idx = protectedSpans.length;
    protectedSpans.push(m);
    return `@@PROT_${idx}@@`;
  };

  // Protect code blocks, math, and HTML tags
  text = text.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/gi, stash);
  text = text.replace(/\$\$[\s\S]*?\$\$/g, stash);
  text = text.replace(/\\\[[\s\S]*?\\\]/g, stash);
  text = text.replace(/\\\([\s\S]*?\\\)/g, stash);
  text = text.replace(/(?<!\\)\$(?!\$)(?!\s*\d+(?:[.,]\d+)?(?:\s|$|[,.!?;:)]))[^$\n]+?(?<!\\)\$/g, stash);
  text = text.replace(/<[^>]+>/g, stash);

  // Convert bold-italic, bold, italic
  text = text.replace(/\*\*\*([^\s*\n][^*]*?[^\s*]|\S)\*\*\*/g, '<strong><em>$1</em></strong>');
  text = text.replace(/\*\*([^\s*\n][^*]*?[^\s*]|\S)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(?<!\*)\*([^\s*\n][^*]*?[^\s*]|\S)\*(?!\*)/g, '<em>$1</em>');

  // Strip any leftover unmatched ** formatting markers
  text = text.replace(/\*\*/g, '');

  // Restore protected spans
  text = text.replace(/@@PROT_(\d+)@@/g, (_m, idx) => protectedSpans[Number(idx)] ?? '');
  return text;
}

function decodeBasicHtmlEntities(expr: string): string {
  return expr
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function renderKatexSafe(expr: string, displayMode: boolean): string {
  const cleaned = decodeBasicHtmlEntities(expr).trim();
  if (!cleaned) return '';
  try {
    return katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expr;
  }
}

/**
 * Sanitizes rich HTML (converting stray AI markdown asterisks to <strong>/<em> first)
 * and renders LaTeX equations ($...$, $$...$$, \(...\), \[...\]) using KaTeX.
 */
export function renderRichHtmlWithMath(html: string): string {
  if (!html) return '';
  const sanitized = sanitizeRichHtml(convertInlineMarkdownToHtml(html));

  // Split by HTML tags so we only replace math delimiters inside visible text segments
  const parts = sanitized.split(/(<[^>]+>)/g);
  let insideCodeDepth = 0;

  return parts
    .map((part) => {
      if (!part) return '';
      if (part.startsWith('<') && part.endsWith('>')) {
        if (/^<(code|pre)\b/i.test(part)) insideCodeDepth++;
        else if (/^<\/(code|pre)>/i.test(part)) insideCodeDepth = Math.max(0, insideCodeDepth - 1);
        return part;
      }
      if (insideCodeDepth > 0) return part;

      let out = part;
      // Display math: $$ ... $$ and \[ ... \]
      out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => renderKatexSafe(expr, true));
      out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => renderKatexSafe(expr, true));
      // Inline math: \( ... \) and $ ... $
      out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_m, expr) => renderKatexSafe(expr, false));
      out = out.replace(
        /(?<!\\)\$(?!\$)(?!\s*\d+(?:[.,]\d+)?(?:\s|$|[,.!?;:)]))((?:\\\$|[^$\n])+?)(?<!\\)\$/g,
        (_m, expr) => renderKatexSafe(expr, false)
      );
      return out;
    })
    .join('');
}
