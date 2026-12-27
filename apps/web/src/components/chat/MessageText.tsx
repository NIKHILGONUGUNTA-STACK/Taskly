import React from "react";
import { cn } from "@/lib/utils";

/**
 * Lightweight, XSS-safe markdown renderer (no dangerouslySetInnerHTML).
 * Supports fenced code blocks, inline code, **bold**, *italic*, and https/http links.
 */
function renderInline(text: string, isOwnBubble: boolean, keyPrefix: string): React.ReactNode[] {
  const tokenRe =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|https?:\/\/[^\s<>()]+)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const k = `${keyPrefix}-${idx++}`;
    if (raw.startsWith("`") && raw.endsWith("`")) {
      nodes.push(
        <code
          key={k}
          className={cn(
            "rounded-[5px] px-1 py-0.5 font-mono text-[11.5px]",
            isOwnBubble
              ? "bg-white/20 text-white"
              : "bg-black/[0.06] text-[#0f172a] dark:bg-white/10 dark:text-[#f4f4f5]"
          )}
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      nodes.push(
        <strong key={k} className="font-semibold">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      nodes.push(
        <em key={k} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (/^https?:\/\//i.test(raw)) {
      nodes.push(
        <a
          key={k}
          href={raw}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "underline underline-offset-2 break-all",
            isOwnBubble
              ? "text-white hover:text-white/85"
              : "text-[#0b6ef6] hover:text-[#095bd1] dark:text-[#60a5fa]"
          )}
        >
          {raw}
        </a>
      );
    } else {
      nodes.push(raw);
    }
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MessageText({
  body,
  isOwnBubble = false,
  className,
}: {
  body: string;
  isOwnBubble?: boolean;
  className?: string;
}) {
  const segments = body.split(/(```[\s\S]*?```)/g);
  return (
    <div className={cn("whitespace-pre-wrap break-words", className)}>
      {segments.map((seg, i) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3).replace(/^[a-z0-9_-]+\n/i, "");
          return (
            <pre
              key={`cb-${i}`}
              className={cn(
                "my-1.5 overflow-x-auto rounded-[8px] px-2.5 py-2 font-mono text-[11.5px] leading-[1.45]",
                isOwnBubble
                  ? "bg-black/20 text-white"
                  : "bg-[#e7e8ec]/80 text-[#0f172a] dark:bg-[#141418] dark:text-[#e4e4e7]"
              )}
            >
              <code>{inner}</code>
            </pre>
          );
        }
        return <React.Fragment key={`t-${i}`}>{renderInline(seg, isOwnBubble, `t${i}`)}</React.Fragment>;
      })}
    </div>
  );
}
