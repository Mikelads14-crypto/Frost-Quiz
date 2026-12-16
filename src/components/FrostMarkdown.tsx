import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Check, Copy } from 'lucide-react';
import { normalizeAiMarkdown } from '../utils/aiTextFormat';

interface FrostMarkdownProps {
  text: string;
  isUser?: boolean;
  className?: string;
}

const CodePreBlock: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const [copied, setCopied] = useState(false);

  const extractText = (node: React.ReactNode): string => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractText).join('');
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
      return extractText(node.props.children);
    }
    return '';
  };

  const handleCopy = () => {
    const codeText = extractText(children).replace(/\n$/, '');
    if (!codeText) return;
    navigator.clipboard?.writeText(codeText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  return (
    <div className="relative group my-2.5 rounded-xl overflow-hidden border border-slate-200/70 dark:border-slate-700/80 bg-slate-900 text-slate-100">
      <button
        type="button"
        onClick={handleCopy}
        title="Copy code"
        className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 opacity-85 group-hover:opacity-100 transition-opacity"
      >
        {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre className="overflow-x-auto p-3.5 pr-16 text-xs font-mono leading-relaxed m-0">
        {children}
      </pre>
    </div>
  );
};

export const FrostMarkdown: React.FC<FrostMarkdownProps> = ({
  text,
  isUser = false,
  className = '',
}) => {
  const normalized = useMemo(() => normalizeAiMarkdown(text), [text]);

  return (
    <div className={`fq-markdown text-sm leading-relaxed break-words ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-base font-bold mt-3 mb-1.5 first:mt-0">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-[15px] font-bold mt-3 mb-1.5 first:mt-0">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold mt-2.5 mb-1 first:mt-0">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-sm font-semibold mt-2 mb-1 first:mt-0">{children}</h4>
          ),
          p: ({ children }) => (
            <p className="my-1.5 first:mt-0 last:mb-0 leading-relaxed">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold">{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          hr: () => (
            <hr
              className={`my-3 border-t ${
                isUser ? 'border-white/25' : 'border-slate-200/80 dark:border-slate-700/70'
              }`}
            />
          ),
          blockquote: ({ children }) => (
            <blockquote
              className={`my-2 pl-3 border-l-2 italic ${
                isUser
                  ? 'border-white/60 text-white/90'
                  : 'border-sky-500 text-slate-600 dark:text-slate-300'
              }`}
            >
              {children}
            </blockquote>
          ),
          pre: ({ children }) => <CodePreBlock>{children}</CodePreBlock>,
          code: ({ className: codeClass, children }) => {
            const isBlock = Boolean(codeClass && /language-/.test(codeClass)) || String(children).includes('\n');
            if (isBlock) {
              return <code className={codeClass}>{children}</code>;
            }
            return (
              <code
                className={`px-1.5 py-0.5 rounded font-mono text-[0.85em] ${
                  isUser
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200/75 dark:bg-slate-800/90 text-slate-800 dark:text-sky-200'
                }`}
              >
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/70">
              <table className="w-full text-left border-collapse text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-100/80 dark:bg-slate-800/80 font-semibold">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-700/70">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 border-b border-slate-200/50 dark:border-slate-800/60">
              {children}
            </td>
          ),
          a: ({ href, children }) => {
            const safeHref =
              href && /^(https?:|mailto:)/i.test(href) ? href : undefined;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`underline underline-offset-2 ${
                  isUser
                    ? 'text-white hover:text-sky-100'
                    : 'text-sky-600 dark:text-sky-400 hover:text-sky-700'
                }`}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};
