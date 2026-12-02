import React, { useEffect, useRef } from 'react';
import { renderThemeCanvas, type ThemeCanvasMode } from '../lib/themeCanvasRenderer';

interface ThemeCanvasArtworkProps {
  themeId?: string;
  mode?: ThemeCanvasMode;
  className?: string;
}

export function ThemeCanvasArtwork({
  themeId = 'default',
  mode = 'card',
  className = '',
}: ThemeCanvasArtworkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderThemeCanvas(canvas, themeId, mode);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (canvasRef.current) {
              renderThemeCanvas(canvasRef.current, themeId, mode);
            }
          })
        : null;

    observer?.observe(canvas);
    return () => observer?.disconnect();
  }, [themeId, mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
    />
  );
}
