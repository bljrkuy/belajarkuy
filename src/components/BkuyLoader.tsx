import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BKUY_LETTERS } from './BkuyLogo';

interface BkuyLoaderProps {
  steps?: string[];
  label?: string;
  subtitle?: string;
  variant?: 'fullscreen' | 'card' | 'compact';
  className?: string;
}

const DEFAULT_STEPS = [
  'Sedang menyiapkan materi terbaik untukmu...',
  'Merapikan soal agar pas dengan materinya...',
  'Hampir selesai, sebentar lagi siap!',
];

export function BkuyLoader({
  steps,
  label,
  subtitle,
  variant = 'card',
  className = '',
}: BkuyLoaderProps) {
  const shouldReduceMotion = useReducedMotion();
  const activeSteps = steps && steps.length > 0 ? steps : label ? [label] : DEFAULT_STEPS;
  const [stepIdx, setStepIdx] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setStepIdx(0);
  }, [activeSteps.length, label]);

  useEffect(() => {
    if (activeSteps.length <= 1) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % activeSteps.length);
    }, 1350);
    return () => clearInterval(timer);
  }, [activeSteps.length]);

  useEffect(() => {
    setElapsedSec(0);
    const secTimer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(secTimer);
  }, []);

  const currentMessage = activeSteps[stepIdx % activeSteps.length];

  const letterSizeClass =
    variant === 'compact'
      ? 'text-2xl sm:text-3xl'
      : variant === 'fullscreen'
        ? 'text-4xl sm:text-5xl'
        : 'text-3xl sm:text-4xl';

  const containerClass =
    variant === 'fullscreen'
      ? 'min-h-screen bk-canvas flex items-center justify-center p-6'
      : variant === 'compact'
        ? 'bk-surface-elevated rounded-2xl p-5 sm:p-6'
        : 'bk-surface rounded-3xl p-8 md:p-10';

  return (
    <div className={`${containerClass} ${className}`} role="status" aria-live="polite">
      <div className="max-w-md mx-auto flex flex-col items-center text-center gap-5">
        {/* Animated BKUY! Wordmark */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-2 select-none" aria-label="BKUY! sedang memuat">
          {BKUY_LETTERS.map((item, idx) => (
            <motion.span
              key={item.char + idx}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0.75, y: 0, scale: 1 }}
              animate={
                shouldReduceMotion
                  ? { opacity: 1 }
                  : {
                      y: [0, -10, 0],
                      scale: [1, 1.1, 1],
                      opacity: [0.75, 1, 0.75],
                    }
              }
              transition={
                shouldReduceMotion
                  ? undefined
                  : {
                      duration: 1.0,
                      repeat: Infinity,
                      ease: 'easeInOut',
                      delay: idx * 0.1,
                    }
              }
              className={`inline-flex items-center justify-center font-display font-extrabold tracking-tight bg-gradient-to-br ${item.darkGradient} bg-clip-text text-transparent ${letterSizeClass}`}
            >
              {item.char}
            </motion.span>
          ))}
        </div>

        {/* Compositor-Only Sliding Shimmer Bar */}
        <div className="w-full max-w-xs h-1.5 rounded-full bg-white/10 overflow-hidden relative">
          {shouldReduceMotion ? (
            <div className="w-2/3 h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full" />
          ) : (
            <motion.div
              className="w-1/2 h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-sky-300"
              initial={{ x: '-100%' }}
              animate={{ x: '220%' }}
              transition={{
                duration: 1.0,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          )}
        </div>

        {/* Rotating Friendly Progress Copy */}
        <div className="space-y-1.5 min-h-[44px] flex flex-col items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={currentMessage}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
              className="text-sm font-semibold bk-text-primary leading-snug"
            >
              {currentMessage}
            </motion.p>
          </AnimatePresence>

          <p className="text-xs bk-text-muted font-mono-tabular">
            {subtitle ? `${subtitle} · ` : ''}
            {elapsedSec > 0 ? `${elapsedSec} detik berjalan` : 'Memulai proses...'}
          </p>
        </div>
      </div>
    </div>
  );
}
