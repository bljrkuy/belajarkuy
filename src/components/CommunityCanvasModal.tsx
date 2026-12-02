import React, { useRef, useState, useEffect } from 'react';
import {
  Pencil,
  Eraser,
  Square,
  Circle,
  RotateCcw,
  Trash2,
  Download,
  Send,
  X,
  CheckCircle2,
  Palette,
  Minus,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { postCommunityMessage } from '../lib/firestoreHelpers';

interface CommunityCanvasModalProps {
  roomId: string;
  roomName: string;
  isOpen: boolean;
  onClose: () => void;
}

type ToolType = 'pen' | 'eraser' | 'rect' | 'circle' | 'line';

interface Point {
  x: number;
  y: number;
}

interface DrawAction {
  type: ToolType;
  color: string;
  lineWidth: number;
  points: Point[];
}

export function CommunityCanvasModal({ roomId, roomName, isOpen, onClose }: CommunityCanvasModalProps) {
  const { firebaseUser, profile, pushToast, awardLearningActivity } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<ToolType>('pen');
  const [color, setColor] = useState('#38bdf8');
  const [lineWidth, setLineWidth] = useState(4);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState<Point>({ x: 0, y: 0 });
  const [actions, setActions] = useState<DrawAction[]>([]);
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  const [sendingSnapshot, setSendingSnapshot] = useState(false);

  const colors = ['#38bdf8', '#facc15', '#f87171', '#34d399', '#c084fc', '#ffffff', '#0f172a'];

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set logical size
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 800;
    canvas.height = rect.height || 500;

    redrawCanvas();
  }, [isOpen, actions]);

  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0f172a'; // Dark canvas background
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid pattern for study notes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    const gridSize = 32;
    for (let x = 0; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Redraw all actions
    actions.forEach((act) => {
      ctx.strokeStyle = act.color;
      ctx.fillStyle = act.color;
      ctx.lineWidth = act.lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (act.type === 'pen' || act.type === 'eraser') {
        if (act.type === 'eraser') {
          ctx.strokeStyle = '#0f172a';
        }
        if (act.points.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(act.points[0].x, act.points[0].y);
        for (let i = 1; i < act.points.length; i++) {
          ctx.lineTo(act.points[i].x, act.points[i].y);
        }
        ctx.stroke();
      } else if (act.type === 'rect' && act.points.length >= 2) {
        const p1 = act.points[0];
        const p2 = act.points[act.points.length - 1];
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      } else if (act.type === 'circle' && act.points.length >= 2) {
        const p1 = act.points[0];
        const p2 = act.points[act.points.length - 1];
        const rx = Math.abs(p2.x - p1.x) / 2;
        const ry = Math.abs(p2.y - p1.y) / 2;
        const cx = p1.x + (p2.x - p1.x) / 2;
        const cy = p1.y + (p2.y - p1.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (act.type === 'line' && act.points.length >= 2) {
        const p1 = act.points[0];
        const p2 = act.points[act.points.length - 1];
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    });
  };

  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const handleStart = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pt = getCanvasCoords(e);
    setIsDrawing(true);
    setStartPos(pt);
    setCurrentPath([pt]);
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isDrawing) return;
    const pt = getCanvasCoords(e);
    const updated = [...currentPath, pt];
    setCurrentPath(updated);

    if (tool === 'pen' || tool === 'eraser') {
      setActions((prev) => [
        ...prev,
        {
          type: tool,
          color: tool === 'eraser' ? '#0f172a' : color,
          lineWidth: tool === 'eraser' ? lineWidth * 3 : lineWidth,
          points: updated,
        },
      ]);
      setCurrentPath([pt]);
    } else {
      // Preview shape by temporary redraw
      redrawCanvas();
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && canvas) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.setLineDash([4, 4]);
        if (tool === 'rect') {
          ctx.strokeRect(startPos.x, startPos.y, pt.x - startPos.x, pt.y - startPos.y);
        } else if (tool === 'circle') {
          const rx = Math.abs(pt.x - startPos.x) / 2;
          const ry = Math.abs(pt.y - startPos.y) / 2;
          const cx = startPos.x + (pt.x - startPos.x) / 2;
          const cy = startPos.y + (pt.y - startPos.y) / 2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (tool === 'line') {
          ctx.beginPath();
          ctx.moveTo(startPos.x, startPos.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    }
  };

  const handleEnd = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isDrawing) return;
    setIsDrawing(false);
    const pt = getCanvasCoords(e);

    if (tool !== 'pen' && tool !== 'eraser') {
      setActions((prev) => [
        ...prev,
        {
          type: tool,
          color,
          lineWidth,
          points: [startPos, pt],
        },
      ]);
    }
    setCurrentPath([]);
  };

  const handleUndo = () => {
    setActions((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setActions([]);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `papan-tulis-${roomName.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
    pushToast('Berhasil Diunduh', 'Snapshot papan tulis disimpan ke perangkat.', 'success');
  };

  const handleSendToChat = async () => {
    if (!firebaseUser || !profile || sendingSnapshot) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSendingSnapshot(true);
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      await postCommunityMessage(roomId, {
        uid: firebaseUser.uid,
        authorName: profile.hidePublicIdentity ? `Pelajar-${profile.studentId.slice(-4)}` : profile.displayName,
        authorLevel: profile.level,
        authorAvatarUrl: profile.hidePublicIdentity ? '' : profile.avatarUrl || '',
        authorProfileTheme: profile.activeProfileTheme || 'default',
        content: `[Papan Tulis Kolaborasi] Cek coretan penyelesaian soal di atas! 📝\n![Snapshot Papan Tulis](${dataUrl})`,
        isAiAssistant: false,
      });

      await awardLearningActivity({
        xpDelta: 20,
        badgeId: 'canvas_collaborator',
        reason: `Membagikan coretan papan tulis di grup ${roomName}`,
      });

      pushToast('Snapshot Terkirim', 'Corestan papan tulis berhasil dibagikan ke diskusi grup!', 'success');
      onClose();
    } catch (error) {
      pushToast('Gagal Mengirim', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSendingSnapshot(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div
        className="max-w-4xl w-full bk-surface rounded-3xl p-4 sm:p-6 space-y-4 border border-cyan-500/30 shadow-2xl flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-display font-bold bk-text-primary">
                Papan Tulis Kolaborasi · {roomName}
              </h2>
              <p className="text-xs bk-text-muted">Coret, gambar rumus, dan pecahkan soal bersama teman sekelompok.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bk-surface-elevated border border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTool('pen')}
              className={`p-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tool === 'pen' ? 'bk-accent-bg text-white' : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <Pencil className="w-4 h-4" /> Pulpen
            </button>
            <button
              type="button"
              onClick={() => setTool('eraser')}
              className={`p-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tool === 'eraser' ? 'bk-accent-bg text-white' : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <Eraser className="w-4 h-4" /> Penghapus
            </button>
            <button
              type="button"
              onClick={() => setTool('rect')}
              className={`p-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tool === 'rect' ? 'bk-accent-bg text-white' : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <Square className="w-4 h-4" /> Kotak
            </button>
            <button
              type="button"
              onClick={() => setTool('circle')}
              className={`p-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tool === 'circle' ? 'bk-accent-bg text-white' : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <Circle className="w-4 h-4" /> Lingkaran
            </button>
            <button
              type="button"
              onClick={() => setTool('line')}
              className={`p-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                tool === 'line' ? 'bk-accent-bg text-white' : 'bk-surface bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <Minus className="w-4 h-4" /> Garis
            </button>
          </div>

          {/* Color & Size */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              {colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                    color === c ? 'scale-110 border-white' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
              <span className="text-[11px] bk-text-muted">Tebal:</span>
              <input
                type="range"
                min="2"
                max="16"
                value={lineWidth}
                onChange={(e) => setLineWidth(Number(e.target.value))}
                className="w-20 accent-cyan-400 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Canvas Area */}
        <div className="relative flex-1 min-h-[380px] rounded-2xl overflow-hidden border border-white/15 bg-slate-950 shadow-inner cursor-crosshair">
          <canvas
            ref={canvasRef}
            onMouseDown={handleStart}
            onMouseMove={handleMove}
            onMouseUp={handleEnd}
            onMouseLeave={handleEnd}
            onTouchStart={handleStart}
            onTouchMove={handleMove}
            onTouchEnd={handleEnd}
            className="w-full h-full block"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={actions.length === 0}
              className="px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-secondary hover:bk-text-primary cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={actions.length === 0}
              className="px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-rose-400 hover:bg-rose-500/15 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Bersihkan
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 hover:bg-cyan-500/15 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Unduh PNG
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bk-surface-elevated text-xs font-medium cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={sendingSnapshot}
              onClick={() => void handleSendToChat()}
              className="px-4 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sendingSnapshot ? 'Mengirim...' : 'Kirim ke Diskusi Grup'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
