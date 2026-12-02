import React, { useRef, useState } from 'react';
import { Highlighter, Check } from 'lucide-react';
import { cleanReadableText } from '../lib/formatChatText';

interface SmartHighlightReaderProps {
  text: string;
  highlights: string[];
  autoSave: boolean;
  onHighlightSave: (selectedText: string) => void | Promise<void>;
  className?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderSegmentWithMarks(segment: string, highlights: string[]): React.ReactNode {
  const cleanHighlights = highlights
    .map((h) => h.trim())
    .filter((h) => h.length >= 6)
    .sort((a, b) => b.length - a.length)
    .slice(0, 30);

  if (cleanHighlights.length === 0) {
    return segment;
  }

  const pattern = cleanHighlights.map(escapeRegExp).join('|');
  if (!pattern) return segment;

  let regex: RegExp;
  try {
    regex = new RegExp(`(${pattern})`, 'gi');
  } catch {
    return segment;
  }

  const parts = segment.split(regex);
  if (parts.length <= 1) return segment;

  const lowerSet = new Set(cleanHighlights.map((h) => h.toLowerCase()));
  return parts.map((part, idx) => {
    if (lowerSet.has(part.toLowerCase())) {
      return (
        <mark
          key={`hl_${idx}`}
          className="bg-amber-400/25 text-inherit rounded px-0.5 border-b border-amber-300/70"
        >
          {part}
        </mark>
      );
    }
    return <React.Fragment key={`tx_${idx}`}>{part}</React.Fragment>;
  });
}

function renderInlineBoldAndMarks(line: string, highlights: string[]): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      const plain = line.slice(lastIdx, match.index).replace(/\*/g, '');
      parts.push(
        <React.Fragment key={`p_${key++}`}>
          {renderSegmentWithMarks(plain, highlights)}
        </React.Fragment>
      );
    }
    const boldInner = match[1].replace(/\*/g, '');
    parts.push(
      <strong key={`b_${key++}`} className="font-semibold text-inherit">
        {renderSegmentWithMarks(boldInner, highlights)}
      </strong>
    );
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    const tail = line.slice(lastIdx).replace(/\*/g, '');
    parts.push(
      <React.Fragment key={`p_${key++}`}>
        {renderSegmentWithMarks(tail, highlights)}
      </React.Fragment>
    );
  }

  return parts.length > 0
    ? parts
    : [<React.Fragment key="full">{renderSegmentWithMarks(line.replace(/\*/g, ''), highlights)}</React.Fragment>];
}

export function SmartHighlightReader({
  text,
  highlights,
  autoSave,
  onHighlightSave,
  className = '',
}: SmartHighlightReaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastSavedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const [pendingSelection, setPendingSelection] = useState<string | null>(null);

  const captureSelection = () => {
    const sel = window.getSelection();
    const container = containerRef.current;
    if (!sel || !container || sel.isCollapsed) {
      if (!autoSave) setPendingSelection(null);
      return;
    }

    const anchorNode = sel.anchorNode;
    const focusNode = sel.focusNode;
    if (
      !anchorNode ||
      !focusNode ||
      !container.contains(anchorNode) ||
      !container.contains(focusNode)
    ) {
      return;
    }

    const picked = sel.toString().replace(/\s+/g, ' ').trim();
    if (picked.length < 8) {
      if (!autoSave) setPendingSelection(null);
      return;
    }

    const clipped = picked.slice(0, 600);
    if (!autoSave) {
      setPendingSelection(clipped);
      return;
    }

    const now = Date.now();
    if (
      lastSavedRef.current.text.toLowerCase() === clipped.toLowerCase() &&
      now - lastSavedRef.current.at < 1200
    ) {
      return;
    }
    lastSavedRef.current = { text: clipped, at: now };
    sel.removeAllRanges();
    void onHighlightSave(clipped);
  };

  const handleMouseUp = () => {
    captureSelection();
  };

  const handleTouchEnd = () => {
    setTimeout(() => {
      captureSelection();
    }, 180);
  };

  const cleaned = cleanReadableText(text);
  const blocks = cleaned.split(/\n{2,}/).filter((b) => b.trim().length > 0);

  return (
    <div className="space-y-3">
      {!autoSave && pendingSelection && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 bg-amber-500/15 border border-amber-400/35 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Highlighter className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate bk-text-primary">
              “{pendingSelection}”
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const chosen = pendingSelection;
                setPendingSelection(null);
                window.getSelection()?.removeAllRanges();
                void onHighlightSave(chosen);
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-semibold cursor-pointer"
            >
              <Check className="w-3 h-3" />
              Simpan Sorotan
            </button>
            <button
              type="button"
              onClick={() => setPendingSelection(null)}
              className="px-2 py-1 rounded-lg bk-surface text-xs bk-text-secondary cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        onMouseUp={handleMouseUp}
        onTouchEnd={handleTouchEnd}
        className={`space-y-2.5 leading-relaxed select-text cursor-text ${className}`}
      >
        {blocks.map((block, bIdx) => {
          const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
          const allBullets = lines.length > 0 && lines.every((l) => /^•\s+/.test(l.trim()));
          const allNumbered = lines.length > 0 && lines.every((l) => /^\d+[.)]\s+/.test(l.trim()));

          if (allBullets) {
            return (
              <ul key={bIdx} className="space-y-1.5 pl-4 list-disc">
                {lines.map((line, lIdx) => (
                  <li key={lIdx} className="pl-0.5">
                    {renderInlineBoldAndMarks(line.trim().replace(/^•\s+/, ''), highlights)}
                  </li>
                ))}
              </ul>
            );
          }

          if (allNumbered) {
            return (
              <ol key={bIdx} className="space-y-1.5 pl-5 list-decimal">
                {lines.map((line, lIdx) => (
                  <li key={lIdx} className="pl-0.5">
                    {renderInlineBoldAndMarks(line.trim().replace(/^\d+[.)]\s+/, ''), highlights)}
                  </li>
                ))}
              </ol>
            );
          }

          return (
            <div key={bIdx} className="space-y-1">
              {lines.map((line, lIdx) => (
                <p key={lIdx}>{renderInlineBoldAndMarks(line, highlights)}</p>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
