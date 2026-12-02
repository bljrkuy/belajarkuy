import React, { useState } from 'react';
import { Download, RefreshCw, Share2, Edit3 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatFirestoreTime } from '../lib/firestoreHelpers';

interface StudentCardProps {
  onEditProfile?: () => void;
}

export function StudentCard({ onEditProfile }: StudentCardProps) {
  const { profile, privateInfo, pushToast } = useAuth();
  const [photoTone, setPhotoTone] = useState<'red' | 'blue'>('red');

  if (!profile) return null;

  const joinDate = formatFirestoreTime(profile.createdAt);
  const cityText = profile.city || profile.regency || 'Jakarta';
  const provinceText = profile.province || 'Indonesia';
  const locationText = `${cityText}, ${provinceText}`;
  const birthDayMonth = privateInfo?.birthDayMonth?.trim() || '-';
  const jenjangText = [profile.educationLevel || 'Pelajar', profile.gradeOrSemester].filter(Boolean).join(' · ');

  const handleDownloadCard = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1040;
    canvas.height = 650;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background gradasi biru khas e-KTP Indonesia
    const grad = ctx.createLinearGradient(0, 0, 1040, 650);
    grad.addColorStop(0, '#c8eafb');
    grad.addColorStop(0.5, '#9ed7f6');
    grad.addColorStop(1, '#79c3ec');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1040, 650);

    // Pola gelombang pengaman halus khas KTP
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    for (let i = -100; i < 750; i += 24) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.bezierCurveTo(340, i + 45, 680, i - 45, 1040, i + 10);
      ctx.stroke();
    }

    // Garis bingkai tipis
    ctx.strokeStyle = 'rgba(12, 42, 77, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 1004, 614);

    // Header resmi tengah khas KTP
    ctx.fillStyle = '#0a2239';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`PROVINSI ${provinceText.toUpperCase()}`, 520, 66);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`KARTU PELAJAR BELAJARKUY · ${cityText.toUpperCase()}`, 520, 96);

    ctx.strokeStyle = 'rgba(10, 34, 57, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(46, 118);
    ctx.lineTo(994, 118);
    ctx.stroke();

    // NIK / ID Pelajar
    ctx.textAlign = 'left';
    ctx.fillStyle = '#071b30';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`ID  :  ${profile.studentId}`, 52, 162);

    // Biodata sejajar dengan titik dua (:) khas KTP
    const rows: Array<[string, string]> = [
      ['Nama', profile.displayName.toUpperCase()],
      ['Username', `@${profile.username}`],
      ['Tgl Lahir', birthDayMonth],
      ['Jenjang', jenjangText.toUpperCase()],
      ['Wilayah', locationText.toUpperCase()],
      ['Level', `${profile.level.toUpperCase()} (${profile.xp} XP)`],
      ['Status', 'PELAJAR AKTIF BELAJARKUY'],
      ['Berlaku', 'SEUMUR HIDUP BELAJAR'],
    ];

    let y = 216;
    for (const [label, val] of rows) {
      ctx.fillStyle = '#0f2d4a';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(label, 52, y);
      ctx.fillText(':', 210, y);
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(val.slice(0, 36), 232, y);
      y += 42;
    }

    // Kotak Pas Foto 3x4 sisi kanan khas KTP
    const px = 748;
    const py = 152;
    const pw = 228;
    const ph = 294;
    ctx.fillStyle = photoTone === 'red' ? '#b91c1c' : '#1d4ed8';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(px, py, pw, ph);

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
        ctx.drawImage(img, px + 4, py + 4, pw - 8, ph - 8);
        drewAvatar = true;
      } catch {
        drewAvatar = false;
      }
    }

    if (!drewAvatar) {
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 74px sans-serif';
      ctx.fillText(profile.displayName.slice(0, 2).toUpperCase(), px + pw / 2, py + ph / 2 + 24);
    }

    // Kota, tanggal & tanda tangan di bawah foto (khas KTP)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0a2239';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(cityText.toUpperCase(), px + pw / 2, 480);
    ctx.font = '15px sans-serif';
    ctx.fillText(joinDate, px + pw / 2, 504);

    ctx.fillStyle = '#0f2d4a';
    ctx.font = 'italic 30px Georgia, serif';
    ctx.fillText(profile.displayName.split(' ')[0] || profile.displayName, px + pw / 2, 558);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1e3a5f';
    ctx.font = '14px sans-serif';
    ctx.fillText('belajarkuy.id · BelajarKuy — No One Is Left Behind', 52, 602);

    const link = document.createElement('a');
    link.download = `${profile.studentId}-KTP-BelajarKuy.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    pushToast('Kartu Diunduh', 'Kartu Pelajar BKUY! gaya KTP berhasil diunduh.', 'success');
  };

  const handleShareCard = async () => {
    const shareText = `Kartu Pelajar BelajarKuy (BKUY!)\nID: ${profile.studentId}\nNama: ${profile.displayName}\nJenjang: ${jenjangText}\nWilayah: ${locationText}\nBelajarKuy — No One Is Left Behind.`;
    try {
      await navigator.clipboard.writeText(shareText);
      pushToast('Identitas Disalin', 'Data publik kartu pelajar berhasil disalin.', 'success');
    } catch {
      pushToast('Salin Gagal', 'Silakan salin Student ID Anda secara manual.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Authentic Indonesian KTP-Style Card */}
      <div
        className="relative overflow-hidden rounded-2xl border border-sky-900/25 shadow-lg text-[#0a2239] select-none"
        style={{
          background: 'linear-gradient(135deg, #d0eefc 0%, #9bd6f5 48%, #73c0ea 100%)',
        }}
      >
        {/* Subtle Guilloche Security Lines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 460"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
        >
          {Array.from({ length: 16 }).map((_, idx) => {
            const y = idx * 32 - 20;
            return (
              <path
                key={idx}
                d={`M 0 ${y} C 240 ${y + 36}, 540 ${y - 36}, 800 ${y + 8}`}
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.2"
              />
            );
          })}
        </svg>

        <div className="relative z-10 p-5 sm:p-6 md:p-7 space-y-4">
          {/* Top Centered Official Header */}
          <div className="text-center border-b border-sky-950/20 pb-2.5">
            <div className="text-xs sm:text-sm font-display font-bold tracking-wider uppercase text-[#071b30]">
              PROVINSI {provinceText}
            </div>
            <div className="text-[11px] sm:text-xs font-display font-bold tracking-wide uppercase text-[#0f2d4a]">
              KARTU PELAJAR BELAJARKUY · {cityText}
            </div>
          </div>

          {/* NIK / ID Pelajar */}
          <div className="flex flex-wrap items-baseline gap-2 text-sm sm:text-base font-mono-tabular font-bold tracking-wider text-[#071b30]">
            <span>ID</span>
            <span>:</span>
            <span>{profile.studentId}</span>
          </div>

          {/* Main 2-Column KTP Body */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            {/* Left Biodata Table */}
            <div className="sm:col-span-8 space-y-1.5 text-xs sm:text-[13px] font-semibold text-[#0a2239]">
              {[
                { label: 'Nama', value: profile.displayName.toUpperCase() },
                { label: 'Username', value: `@${profile.username}` },
                { label: 'Tgl Lahir', value: birthDayMonth },
                { label: 'Jenjang', value: jenjangText.toUpperCase() },
                { label: 'Domisili', value: locationText.toUpperCase() },
                { label: 'Level', value: `${profile.level.toUpperCase()} (${profile.xp} XP)` },
                { label: 'Status', value: 'PELAJAR AKTIF BELAJARKUY' },
                { label: 'Berlaku', value: 'SEUMUR HIDUP BELAJAR' },
              ].map((row) => (
                <div key={row.label} className="grid grid-cols-[88px_10px_1fr] items-baseline gap-1">
                  <span className="text-[#163a5c] font-bold">{row.label}</span>
                  <span>:</span>
                  <span className="truncate font-bold">{row.value}</span>
                </div>
              ))}
            </div>

            {/* Right 3x4 Pas Foto & Signature */}
            <div className="sm:col-span-4 flex flex-col items-center text-center space-y-2">
              <div
                className={`w-28 h-36 rounded-lg overflow-hidden border-2 border-white shadow-sm flex items-center justify-center ${
                  photoTone === 'red' ? 'bg-[#b91c1c]' : 'bg-[#1d4ed8]'
                }`}
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-3xl font-display font-bold text-white">
                    {profile.displayName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-bold uppercase text-[#071b30]">{cityText}</div>
                <div className="text-[10px] font-medium text-[#163a5c]">{joinDate}</div>
              </div>
              <div className="font-serif italic text-lg text-[#071b30] leading-none pt-0.5">
                {profile.displayName.split(' ')[0] || profile.displayName}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-sky-950/15 flex items-center justify-between text-[10px] font-medium text-[#163a5c]">
            <span>BKUY! Card Student · belajarkuy.id</span>
            <span>No One Is Left Behind</span>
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
          onClick={() => setPhotoTone((t) => (t === 'red' ? 'blue' : 'red'))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-secondary cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Latar Foto: {photoTone === 'red' ? 'Merah' : 'Biru'}
        </button>
      </div>
    </div>
  );
}
