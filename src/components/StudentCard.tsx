import React, { useState } from 'react';
import { Download, Edit3, Palette, Share2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatFirestoreTime } from '../lib/firestoreHelpers';

interface StudentCardProps {
  onEditProfile?: () => void;
}

interface CardStylePreset {
  id: string;
  label: string;
  bgCss: string;
  c1: string;
  c2: string;
  c3: string;
  accentHex: string;
  borderClass: string;
}

const CARD_PRESETS: CardStylePreset[] = [
  {
    id: 'bk-navy',
    label: 'BelajarKuy Navy',
    bgCss: 'linear-gradient(135deg, #06132b 0%, #0d2b66 52%, #0a4b82 100%)',
    c1: '#06132b',
    c2: '#0d2b66',
    c3: '#0a4b82',
    accentHex: '#38bdf8',
    borderClass: 'border-cyan-400/35',
  },
  {
    id: 'bk-ocean',
    label: 'Ocean Cyan',
    bgCss: 'linear-gradient(135deg, #05182e 0%, #0b3c69 50%, #0284c7 100%)',
    c1: '#05182e',
    c2: '#0b3c69',
    c3: '#0284c7',
    accentHex: '#7dd3fc',
    borderClass: 'border-sky-300/40',
  },
  {
    id: 'bk-crimson',
    label: 'Crimson Scholar',
    bgCss: 'linear-gradient(135deg, #1d0811 0%, #4c1026 52%, #9f1239 100%)',
    c1: '#1d0811',
    c2: '#4c1026',
    c3: '#9f1239',
    accentHex: '#fda4af',
    borderClass: 'border-rose-400/35',
  },
];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function StudentCard({ onEditProfile }: StudentCardProps) {
  const { profile, privateInfo, pushToast } = useAuth();
  const [presetIndex, setPresetIndex] = useState(0);

  if (!profile) return null;

  const preset = CARD_PRESETS[presetIndex % CARD_PRESETS.length];
  const joinDate = formatFirestoreTime(profile.createdAt);
  const cityText = profile.city || profile.regency || 'Jakarta';
  const provinceText = profile.province || 'Indonesia';
  const locationText = `${cityText}, ${provinceText}`;
  const birthDayMonth = privateInfo?.birthDayMonth?.trim() || '-';
  const jenjangText = [profile.educationLevel || 'Pelajar', profile.gradeOrSemester].filter(Boolean).join(' · ');

  const handleDownloadCard = async () => {
    const canvas = document.createElement('canvas');
    const w = 1040;
    const h = 656; // Rasio kartu standar persegi panjang (1.586:1)
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    drawRoundedRectPath(ctx, 0, 0, w, h, 46);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, preset.c1);
    grad.addColorStop(0.52, preset.c2);
    grad.addColorStop(1, preset.c3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric wave lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.6;
    for (let i = -80; i < h + 80; i += 28) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.bezierCurveTo(320, i + 45, 720, i - 45, w, i + 12);
      ctx.stroke();
    }

    // Inner rounded hairline border
    drawRoundedRectPath(ctx, 18, 18, w - 36, h - 36, 32);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header
    ctx.textAlign = 'left';
    ctx.fillStyle = preset.accentHex;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('BKUY! CARD STUDENT', 56, 74);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('BelajarKuy Digital Identity', 56, 110);

    // Metallic chip emblem on top right
    drawRoundedRectPath(ctx, w - 134, 54, 76, 54, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(56, 134);
    ctx.lineTo(w - 56, 134);
    ctx.stroke();

    // Student ID
    ctx.fillStyle = preset.accentHex;
    ctx.font = 'bold 24px monospace';
    ctx.fillText(profile.studentId, 56, 180);

    // Biodata
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText(profile.displayName.slice(0, 26), 56, 232);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '20px sans-serif';
    ctx.fillText(`@${profile.username}  ·  ${jenjangText}`, 56, 268);

    const rows: Array<[string, string]> = [
      ['Domisili', locationText],
      ['Tgl Lahir', birthDayMonth],
      ['Level', `${profile.level} (${profile.xp} XP)`],
      ['Bergabung', joinDate],
    ];
    let y = 328;
    for (const [label, val] of rows) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px sans-serif';
      ctx.fillText(label, 56, y);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(val.slice(0, 34), 178, y);
      y += 40;
    }

    // Portrait frame on right
    const px = w - 270;
    const py = 176;
    const pw = 210;
    const ph = 252;
    drawRoundedRectPath(ctx, px, py, pw, ph, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    let drewAvatar = false;
    if (profile.avatarUrl) {
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject();
          img.src = profile.avatarUrl!;
        });
        ctx.save();
        drawRoundedRectPath(ctx, px + 3, py + 3, pw - 6, ph - 6, 21);
        ctx.clip();
        ctx.drawImage(img, px + 3, py + 3, pw - 6, ph - 6);
        ctx.restore();
        drewAvatar = true;
      } catch {
        drewAvatar = false;
      }
    }

    if (!drewAvatar) {
      ctx.fillStyle = preset.accentHex;
      ctx.textAlign = 'center';
      ctx.font = 'bold 68px sans-serif';
      ctx.fillText(profile.displayName.slice(0, 2).toUpperCase(), px + pw / 2, py + ph / 2 + 24);
    }

    // Signature under photo
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'italic 30px Georgia, serif';
    ctx.fillText(profile.displayName.split(' ')[0] || profile.displayName, px + pw / 2, 480);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('Tanda Tangan Digital', px + pw / 2, 504);

    // Bottom footer strip
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(56, 560);
    ctx.lineTo(w - 56, 560);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = preset.accentHex;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('belajarkuy.id', 56, 600);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '17px sans-serif';
    ctx.fillText('BelajarKuy — No One Is Left Behind', w - 56, 600);

    ctx.restore();

    const link = document.createElement('a');
    link.download = `${profile.studentId}-BKUY-Card.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    pushToast('Kartu Diunduh', 'BKUY! Card Student berhasil disimpan sebagai PNG.', 'success');
  };

  const handleShareCard = async () => {
    const shareText = `BKUY! Card Student\nID: ${profile.studentId}\nNama: ${profile.displayName}\nJenjang: ${jenjangText}\nWilayah: ${locationText}\nBelajarKuy — No One Is Left Behind.`;
    try {
      await navigator.clipboard.writeText(shareText);
      pushToast('Identitas Disalin', 'Data publik kartu pelajar berhasil disalin.', 'success');
    } catch {
      pushToast('Salin Gagal', 'Silakan salin Student ID Anda secara manual.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Rectangular Rounded-Corner Card in BelajarKuy Signature Style */}
      <div
        className={`relative w-full max-w-[560px] sm:aspect-[1.586/1] overflow-hidden rounded-[26px] border ${preset.borderClass} shadow-2xl text-white select-none`}
        style={{ background: preset.bgCss }}
      >
        {/* Subtle Signature BelajarKuy Wave Lines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 380"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        >
          {Array.from({ length: 12 }).map((_, idx) => {
            const y = idx * 34 - 20;
            return (
              <path
                key={idx}
                d={`M 0 ${y} C 180 ${y + 32}, 420 ${y - 32}, 600 ${y + 8}`}
                fill="none"
                stroke="#ffffff"
                strokeWidth="0.9"
              />
            );
          })}
        </svg>

        <div className="relative z-10 h-full p-5 sm:p-6 flex flex-col justify-between gap-4">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-3 border-b border-white/15 pb-3">
            <div className="min-w-0">
              <div className="text-[11px] font-mono-tabular tracking-widest uppercase text-cyan-300 font-semibold">
                BKUY! Card Student
              </div>
              <div className="text-sm sm:text-base font-display font-bold text-white truncate">
                BelajarKuy Digital Identity
              </div>
            </div>

            {/* Rounded Metallic Card Chip Emblem */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="text-right hidden xs:block">
                <div className="text-[10px] text-slate-300">ID Pelajar</div>
                <div className="text-xs font-mono-tabular font-bold text-cyan-200">{profile.studentId}</div>
              </div>
              <div className="w-10 h-7 rounded-lg bg-white/15 border border-white/30 flex items-center justify-center">
                <div className="w-6 h-4 rounded-sm border border-white/40 grid grid-cols-2 gap-0.5 p-0.5">
                  <span className="bg-white/25 rounded-[1px]" />
                  <span className="bg-white/25 rounded-[1px]" />
                </div>
              </div>
            </div>
          </div>

          {/* Card Body */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <div className="sm:hidden text-[11px] font-mono-tabular font-semibold text-cyan-300 mb-0.5">
                  {profile.studentId}
                </div>
                <h3 className="text-lg sm:text-xl font-display font-bold text-white truncate">
                  {profile.displayName}
                </h3>
                <div className="text-xs text-cyan-200 truncate">
                  @{profile.username} · {jenjangText}
                </div>
              </div>

              <div className="space-y-1 text-[11px] sm:text-xs">
                <div className="grid grid-cols-[68px_1fr] gap-2">
                  <span className="text-slate-300">Domisili</span>
                  <span className="font-medium text-white truncate">{locationText}</span>
                </div>
                <div className="grid grid-cols-[68px_1fr] gap-2">
                  <span className="text-slate-300">Tgl Lahir</span>
                  <span className="font-medium text-white">{birthDayMonth}</span>
                </div>
                <div className="grid grid-cols-[68px_1fr] gap-2">
                  <span className="text-slate-300">Level</span>
                  <span className="font-medium text-cyan-200 font-mono-tabular">
                    {profile.level} · {profile.xp} XP
                  </span>
                </div>
              </div>
            </div>

            {/* Rounded Portrait Photo & Digital Signature */}
            <div className="flex flex-col items-center text-center shrink-0 space-y-1.5">
              <div className="w-20 h-24 sm:w-24 sm:h-28 rounded-2xl bg-white/10 border border-white/25 overflow-hidden flex items-center justify-center shadow-inner">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xl sm:text-2xl font-display font-bold text-cyan-200">
                    {profile.displayName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="font-serif italic text-sm text-cyan-100 leading-none">
                {profile.displayName.split(' ')[0] || profile.displayName}
              </div>
            </div>
          </div>

          {/* Card Footer */}
          <div className="pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px] text-slate-300">
            <span>Bergabung {joinDate}</span>
            <span className="text-cyan-300 font-medium">No One Is Left Behind</span>
          </div>
        </div>
      </div>

      {/* Card Actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleDownloadCard()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Unduh Kartu PNG
        </button>
        <button
          type="button"
          onClick={() => void handleShareCard()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          Salin Identitas
        </button>
        {onEditProfile && (
          <button
            type="button"
            onClick={onEditProfile}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Profil
          </button>
        )}
        <button
          type="button"
          onClick={() => setPresetIndex((i) => i + 1)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-secondary cursor-pointer"
        >
          <Palette className="w-3.5 h-3.5" />
          Tema: {preset.label}
        </button>
      </div>
    </div>
  );
}
