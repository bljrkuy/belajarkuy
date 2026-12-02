import React from 'react';
import { cleanReadableText } from '../lib/formatChatText';

interface CleanChatTextProps {
  text: string;
  className?: string;
}

function renderInlineBold(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index).replace(/\*/g, ''));
    }
    parts.push(
      <strong key={`b_${key++}`} className="font-semibold text-inherit">
        {match[1].replace(/\*/g, '')}
      </strong>
    );
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx).replace(/\*/g, ''));
  }

  return parts.length > 0 ? parts : [line.replace(/\*/g, '')];
}

export function CleanChatText({ text, className = '' }: CleanChatTextProps) {
  const cleaned = cleanReadableText(text);
  const blocks = cleaned.split(/\n{2,}/).filter((b) => b.trim().length > 0);

  return (
    <div className={`space-y-2.5 leading-relaxed ${className}`}>
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').map((l) => l.trimEnd()).filter(Boolean);
        const allBullets = lines.length > 0 && lines.every((l) => /^•\s+/.test(l.trim()));
        const allNumbered = lines.length > 0 && lines.every((l) => /^\d+[.)]\s+/.test(l.trim()));

        if (allBullets) {
          return (
            <ul key={bIdx} className="space-y-1.5 pl-4 list-disc">
              {lines.map((line, lIdx) => (
                <li key={lIdx} className="pl-0.5">
                  {renderInlineBold(line.trim().replace(/^•\s+/, ''))}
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
                  {renderInlineBold(line.trim().replace(/^\d+[.)]\s+/, ''))}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <div key={bIdx} className="space-y-1">
            {lines.map((line, lIdx) => (
              <p key={lIdx}>{renderInlineBold(line)}</p>
            ))}
          </div>
        );
      })}
    </div>
  );
}
