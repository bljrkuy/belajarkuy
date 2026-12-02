import React from 'react';
import { getProfileTheme } from '../lib/profileThemes';
import { ThemeCanvasArtwork } from './ThemeCanvasArtwork';

interface ThemedAvatarProps {
  name: string;
  avatarUrl?: string;
  themeId?: string;
  size?: 'sm' | 'md' | 'lg';
  showBadge?: boolean;
  onClick?: () => void;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { outer: string; text: string; emblem: string }> = {
  sm: { outer: 'w-9 h-9 p-[2.5px]', text: 'text-[11px]', emblem: 'w-4 h-4 -bottom-0.5 -right-0.5' },
  md: { outer: 'w-11 h-11 p-[3px]', text: 'text-xs', emblem: 'w-5 h-5 -bottom-1 -right-1' },
  lg: { outer: 'w-16 h-16 p-[3.5px]', text: 'text-lg', emblem: 'w-6 h-6 -bottom-1 -right-1' },
};

export function ThemedAvatar({
  name,
  avatarUrl,
  themeId,
  size = 'sm',
  showBadge = false,
  onClick,
}: ThemedAvatarProps) {
  const theme = getProfileTheme(themeId);
  const sz = SIZE_CLASSES[size];
  const isCustomTheme = theme.id !== 'default';
  const initials = (name || 'BK').slice(0, 2).toUpperCase();

  const innerContent = (
    <div className="relative inline-flex items-center gap-2">
      <div
        className={`relative rounded-2xl shrink-0 ${sz.outer}`}
        style={{
          background: theme.ringGradient,
          boxShadow: isCustomTheme ? `0 0 14px ${theme.glowColor}` : undefined,
        }}
      >
        <div className="w-full h-full rounded-[13px] overflow-hidden bg-slate-900 flex items-center justify-center">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <span className={`font-display font-bold text-white ${sz.text}`}>{initials}</span>
          )}
        </div>
        {isCustomTheme && (
          <div
            title={theme.name}
            className={`absolute rounded-full overflow-hidden border border-white/40 shadow bg-slate-950 ${sz.emblem}`}
          >
            <ThemeCanvasArtwork themeId={theme.id} mode="emblem" className="w-full h-full block" />
          </div>
        )}
      </div>

      {showBadge && isCustomTheme && (
        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold leading-tight ${theme.badgeBg}`}>
          {theme.badgeText}
        </span>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`${name} · Tema: ${theme.name}`}
        className="text-left cursor-pointer hover:opacity-90 transition-opacity shrink-0"
      >
        {innerContent}
      </button>
    );
  }

  return innerContent;
}
