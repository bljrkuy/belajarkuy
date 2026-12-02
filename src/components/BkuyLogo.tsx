import React from 'react';
import { useAuth } from '../contexts/AuthContext';

export interface BkuyLetterSpec {
  char: string;
  darkGradient: string;
  lightGradient: string;
}

export const BKUY_LETTERS: BkuyLetterSpec[] = [
  { char: 'B', darkGradient: 'from-blue-400 to-cyan-300', lightGradient: 'from-blue-700 to-cyan-600' },
  { char: 'K', darkGradient: 'from-cyan-300 to-teal-300', lightGradient: 'from-cyan-700 to-teal-600' },
  { char: 'U', darkGradient: 'from-sky-400 to-indigo-300', lightGradient: 'from-sky-700 to-indigo-600' },
  { char: 'Y', darkGradient: 'from-cyan-400 to-blue-300', lightGradient: 'from-cyan-700 to-blue-700' },
  { char: '!', darkGradient: 'from-amber-300 to-orange-400', lightGradient: 'from-amber-500 to-orange-600' },
];

export type BkuyLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface BkuyLogoProps {
  size?: BkuyLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<BkuyLogoSize, string> = {
  xs: 'text-sm gap-[1px]',
  sm: 'text-lg sm:text-xl gap-0.5',
  md: 'text-xl sm:text-2xl gap-0.5',
  lg: 'text-2xl sm:text-3xl gap-1',
  xl: 'text-3xl sm:text-4xl gap-1.5',
};

export function BkuyLogo({ size = 'md', className = '' }: BkuyLogoProps) {
  const { theme } = useAuth();
  const isLight = theme === 'light';

  return (
    <span
      className={`inline-flex items-center leading-none select-none shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      aria-label="BKUY!"
    >
      {BKUY_LETTERS.map((item, idx) => (
        <span
          key={`${item.char}-${idx}`}
          className={`inline-flex items-center justify-center font-display font-extrabold tracking-tight bg-gradient-to-br ${
            isLight ? item.lightGradient : item.darkGradient
          } bg-clip-text text-transparent`}
        >
          {item.char}
        </span>
      ))}
    </span>
  );
}
