import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { renderVisualSceneToCanvas } from '../lib/visualCanvasRenderer';
import type { VisualSceneSpec } from '../types/belajarkuy';

interface VisualConceptCanvasProps {
  scenes: VisualSceneSpec[];
  compact?: boolean;
  title?: string;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

const DEFAULT_ROT_X = 0.42;
const DEFAULT_ROT_Y = 0.62;

export function VisualConceptCanvas({
  scenes,
  compact = false,
  title,
  onRegenerate,
  regenerating = false,
}: VisualConceptCanvasProps) {
  const validScenes = useMemo(
    () => (Array.isArray(scenes) ? scenes.filter((s) => s && s.title && s.kind) : []),
    [scenes]
  );

  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const [showLabels, setShowLabels] = useState(true);
  const [rotX, setRotX] = useState(DEFAULT_ROT_X);
  const [rotY, setRotY] = useState(DEFAULT_ROT_Y);
  const [stepParam, setStepParam] = useState(55);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef(0);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    lastX: number;
    lastY: number;
  }>({ active: false, pointerId: null, lastX: 0, lastY: 0 });

  useEffect(() => {
    if (activeIdx >= validScenes.length) {
      setActiveIdx(0);
    }
  }, [activeIdx, validScenes.length]);

  const activeScene = validScenes[activeIdx] || validScenes[0];

  const is3D = activeScene?.kind === 'geometry_3d';
  const supportsSlider =
    activeScene?.kind === 'geometry_2d' ||
    activeScene?.kind === 'geometry_3d' ||
    activeScene?.kind === 'physics_diagram' ||
    activeScene?.kind === 'coordinate_graph';

  const sliderLabel = useMemo(() => {
    if (!activeScene) return 'Parameter';
    if (activeScene.kind === 'geometry_2d') return 'Skala & Ukuran Bangun';
    if (activeScene.kind === 'geometry_3d') return 'Ukuran Proyeksi 3D';
    if (activeScene.kind === 'physics_diagram') return 'Intensitas / Kecepatan';
    if (activeScene.kind === 'coordinate_graph') return 'Posisi Titik Uji';
    return 'Parameter Visual';
  }, [activeScene]);

  // Animation loop + ResizeObserver for crisp HiDPI rendering
  useEffect(() => {
    if (!activeScene || !canvasRef.current) return;
    const canvas = canvasRef.current;

    let rafId = 0;
    let lastTimestamp = performance.now();

    const drawFrame = () => {
      const effectiveRotY =
        is3D && playing && !dragStateRef.current.active
          ? rotY + timeRef.current * 0.42
          : rotY;
      renderVisualSceneToCanvas(canvas, activeScene, {
        timeSec: timeRef.current,
        rotX,
        rotY: effectiveRotY,
        stepParam,
        showLabels,
      });
    };

    drawFrame();

    const observer =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
            drawFrame();
          })
        : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }

    if (playing) {
      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;
        timeRef.current += dt;
        drawFrame();
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
    };
  }, [activeScene, playing, rotX, rotY, stepParam, showLabels, is3D]);

  if (!activeScene) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!is3D) return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!is3D || !dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.lastX;
    const dy = e.clientY - dragStateRef.current.lastY;
    dragStateRef.current.lastX = e.clientX;
    dragStateRef.current.lastY = e.clientY;
    setRotY((prev) => prev + dx * 0.011);
    setRotX((prev) => Math.max(-1.25, Math.min(1.25, prev + dy * 0.011)));
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    try {
      if (dragStateRef.current.pointerId !== null) {
        e.currentTarget.releasePointerCapture(dragStateRef.current.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  const handleSavePng = () => {
    if (!canvasRef.current) return;
    const slug = (activeScene.title || 'visual-belajarkuy')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const link = document.createElement('a');
    link.download = `${slug || 'visual-belajarkuy'}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const dimensions = activeScene.dimensions || [];
  const annotations = activeScene.annotations || [];
  const hintText =
    activeScene.interactiveHint ||
    (is3D ? 'Seret gambar 3D di kanvas untuk memutar sudut pandang bangun ruang.' : '');

  return (
    <div
      className={`rounded-2xl border bk-border overflow-hidden ${
        compact ? 'bk-surface p-3 space-y-3' : 'bk-surface-elevated p-4 md:p-5 space-y-4'
      }`}
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bk-accent-soft flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
              {title || 'Visualisasi Kanvas Interaktif'}
            </div>
            <div className="text-xs sm:text-sm font-display font-bold bk-text-primary truncate">
              {activeScene.title}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bk-surface text-[11px] font-medium bk-text-primary hover:bg-white/10 cursor-pointer whitespace-nowrap"
          >
            {playing ? <Pause className="w-3 h-3 text-cyan-400" /> : <Play className="w-3 h-3 text-cyan-400" />}
            {playing ? 'Jeda' : 'Putar'}
          </button>

          {is3D && (
            <button
              type="button"
              onClick={() => {
                setRotX(DEFAULT_ROT_X);
                setRotY(DEFAULT_ROT_Y);
                timeRef.current = 0;
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bk-surface text-[11px] font-medium bk-text-secondary hover:bk-text-primary cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Sudut
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              showLabels ? 'bk-surface text-cyan-300' : 'bk-surface bk-text-muted'
            }`}
          >
            {showLabels ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            Label
          </button>

          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bk-surface text-[11px] font-medium text-cyan-300 hover:bg-white/10 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
              {regenerating ? 'Menyusun...' : 'Buat Ulang Visual'}
            </button>
          )}

          <button
            type="button"
            onClick={handleSavePng}
            aria-label="Simpan visual ke PNG"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bk-surface text-[11px] font-medium bk-text-secondary hover:bk-text-primary cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            PNG
          </button>
        </div>
      </div>

      {/* Multiple scene switcher */}
      {validScenes.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b bk-border pb-2.5">
          {validScenes.map((sc, idx) => (
            <button
              key={`${sc.kind}-${idx}`}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                idx === activeIdx
                  ? 'bk-accent-bg'
                  : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              {idx + 1}. {sc.title.slice(0, 32)}
            </button>
          ))}
        </div>
      )}

      {/* HTML5 Canvas Stage */}
      <div
        ref={containerRef}
        className={`relative w-full rounded-xl overflow-hidden border border-cyan-500/20 bg-[#050d1e] ${
          compact ? 'h-[260px] sm:h-[300px]' : 'h-[320px] sm:h-[400px]'
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className={`w-full h-full block touch-none ${
            is3D ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
          }`}
        />
      </div>

      {/* Interactive Slider Bar */}
      {(supportsSlider || hintText) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          {hintText && <p className="text-xs bk-text-muted leading-snug">{hintText}</p>}
          {supportsSlider && (
            <label className="flex items-center gap-2.5 text-xs bk-text-secondary shrink-0 sm:min-w-[240px]">
              <span className="whitespace-nowrap">{sliderLabel}:</span>
              <input
                type="range"
                min={15}
                max={100}
                value={stepParam}
                onChange={(e) => setStepParam(Number(e.target.value))}
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
              <span className="font-mono-tabular text-[11px] text-cyan-300 w-8 text-right">
                {stepParam}%
              </span>
            </label>
          )}
        </div>
      )}

      {/* Two-zone Parameter & Annotation Cards */}
      {(dimensions.length > 0 || annotations.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t bk-border">
          {dimensions.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide bk-text-muted">
                Besaran &amp; Rumus Kunci
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {dimensions.slice(0, 6).map((d, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-black/20 border border-white/5 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-cyan-300 mr-1.5">
                        {d.symbol}
                      </span>
                      <span className="text-xs bk-text-secondary truncate">{d.label}</span>
                    </div>
                    <span className="text-xs font-mono-tabular font-semibold bk-text-primary shrink-0">
                      {d.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {annotations.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide bk-text-muted">
                Poin Visual Penting
              </div>
              <div className="space-y-1.5">
                {annotations.slice(0, 4).map((ann, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-black/20 border border-white/5 px-3 py-2 text-xs leading-snug"
                  >
                    <strong className="text-amber-300 mr-1.5">{ann.label}:</strong>
                    <span className="bk-text-secondary">{ann.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
