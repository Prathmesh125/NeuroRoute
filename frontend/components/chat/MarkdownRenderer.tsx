"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import { Copy, Check, Terminal } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy code:", err);
    }
  };

  return (
    <div className="my-3 rounded-2xl border border-nr-border bg-nr-code overflow-hidden shadow-sm dark:shadow-xl">
      {/* Code Header Bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-nr-subtle border-b border-nr-border text-xs font-mono text-nr-muted">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[#ff7a00]" />
          <span className="uppercase tracking-wider font-bold text-nr-secondary">
            {language || "CODE"}
          </span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-nr-surface hover:bg-nr-elevated text-nr-secondary hover:text-nr-ink transition-all text-[11px] font-sans font-medium border border-nr-strongBorder"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-600 dark:text-emerald-400">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Code</span>
            </>
          )}
        </button>
      </div>

      {/* Code Body */}
      <div className="p-4 overflow-x-auto text-[13px] font-mono leading-relaxed text-nr-body">
        <pre className="!m-0 !p-0 !bg-transparent font-mono whitespace-pre">{code}</pre>
      </div>
    </div>
  );
}

export function MarkdownRenderer({ content, className = "" }: MarkdownRendererProps) {
  // Pre-process any messy table <br> tags or raw escape artifacts into clean breaks
  const processedContent = React.useMemo(() => {
    if (!content) return "";
    return content;
  }, [content]);

  return (
    <div className={`prose prose-neutral dark:prose-invert max-w-none text-[13.5px] leading-relaxed text-nr-body ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          // Code block / Inline code renderer
          code({ node, className: codeClassName, children, ...props }: any) {
            const match = /language-(\w+)/.exec(codeClassName || "");
            const isMultiline = String(children).includes("\n");

            if (!match && !isMultiline) {
              return (
                <code
                  className="px-1.5 py-0.5 rounded-md bg-nr-subtle text-nr-accent font-mono text-xs border border-nr-border font-medium"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            const codeStr = String(children).replace(/\n$/, "");
            return <CodeBlock language={match ? match[1] : ""} code={codeStr} />;
          },

          // Prevent double <pre> wrapping
          pre({ children }) {
            return <>{children}</>;
          },

          // Tables
          table({ children }) {
            return (
              <div className="my-3 overflow-x-auto rounded-2xl border border-nr-border bg-nr-surface shadow-sm dark:shadow-lg">
                <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
                  {children}
                </table>
              </div>
            );
          },
          thead({ children }) {
            return (
              <thead className="bg-nr-subtle text-nr-accent border-b border-nr-border">
                {children}
              </thead>
            );
          },
          th({ children }) {
            return (
              <th className="py-2.5 px-3.5 font-bold uppercase tracking-wider text-[11px] text-nr-accent border-r border-nr-border last:border-r-0">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="py-2.5 px-3.5 border-b border-nr-subtleBorder text-nr-body border-r border-nr-border last:border-r-0 leading-relaxed align-top">
                {children}
              </td>
            );
          },
          tr({ children }) {
            return (
              <tr className="hover:bg-nr-elevated/50 transition-colors even:bg-nr-subtle/50">
                {children}
              </tr>
            );
          },

          // Typography
          h1({ children }) {
            return (
              <h1 className="text-xl font-bold text-nr-ink mt-4 mb-2 pb-1 border-b border-nr-border">
                {children}
              </h1>
            );
          },
          h2({ children }) {
            return (
              <h2 className="text-lg font-bold text-nr-ink mt-3.5 mb-2">
                {children}
              </h2>
            );
          },
          h3({ children }) {
            return (
              <h3 className="text-base font-semibold text-nr-accent mt-3 mb-1.5">
                {children}
              </h3>
            );
          },
          h4({ children }) {
            return (
              <h4 className="text-sm font-semibold text-nr-ink mt-2 mb-1">
                {children}
              </h4>
            );
          },
          p({ children }) {
            return (
              <p className="text-[13.5px] leading-relaxed text-nr-body mb-2.5 last:mb-0">
                {children}
              </p>
            );
          },
          strong({ children }) {
            return <strong className="font-bold text-nr-ink tracking-wide">{children}</strong>;
          },
          em({ children }) {
            return <em className="italic text-nr-secondary">{children}</em>;
          },

          // Lists
          ul({ children }) {
            return (
              <ul className="list-disc pl-5 space-y-1 my-2 text-nr-body text-[13.5px] marker:text-[#ff7a00]">
                {children}
              </ul>
            );
          },
          ol({ children }) {
            return (
              <ol className="list-decimal pl-5 space-y-1 my-2 text-nr-body text-[13.5px] marker:text-[#ff7a00]">
                {children}
              </ol>
            );
          },
          li({ children }) {
            return <li className="leading-relaxed pl-0.5">{children}</li>;
          },

          // Quotes & Separators
          blockquote({ children }) {
            return (
              <blockquote className="border-l-2 border-[#ff7a00] bg-nr-subtle/80 pl-3 py-1.5 my-2.5 rounded-r-xl text-nr-secondary italic">
                {children}
              </blockquote>
            );
          },
          hr() {
            return <hr className="border-0 h-[1px] bg-nr-border my-4" />;
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-nr-accent hover:text-[#ff7a00] underline underline-offset-2 transition-colors"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {processedContent}
      </ReactMarkdown>
    </div>
  );
}
