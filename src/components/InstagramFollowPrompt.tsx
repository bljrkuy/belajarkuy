import React, { useEffect, useState } from 'react';
import { ExternalLink, Instagram, X } from 'lucide-react';

const FIRST_SHOW_DELAY_MS = 15_000;
const REPEAT_INTERVAL_MS = 240_000; // Muncul berkala setiap 4 menit
const AUTO_HIDE_MS = 18_000;

export function InstagramFollowPrompt() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let autoHideTimer: number | null = null;

    const showReminder = () => {
      setVisible(true);
      if (autoHideTimer) window.clearTimeout(autoHideTimer);
      autoHideTimer = window.setTimeout(() => {
        setVisible(false);
      }, AUTO_HIDE_MS);
    };

    const initialTimer = window.setTimeout(showReminder, FIRST_SHOW_DELAY_MS);
    const intervalId = window.setInterval(showReminder, REPEAT_INTERVAL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      if (autoHideTimer) window.clearTimeout(autoHideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm z-50 bk-surface rounded-2xl p-4 shadow-2xl border border-cyan-500/30 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white flex items-center justify-center shrink-0">
            <Instagram className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-display font-bold bk-text-primary">
              Ikuti Instagram BelajarKuy
            </div>
            <div className="text-[11px] bk-text-muted truncate">
              Update fitur baru & tips belajar harian
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="Tutup pemberitahuan Instagram"
          onClick={() => setVisible(false)}
          className="p-1 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="text-xs bk-text-secondary leading-relaxed">
        Dukung ekosistem belajar gratis dengan mengikuti akun resmi BelajarKuy dan owner kami di Instagram:
      </p>

      <div className="grid grid-cols-2 gap-2">
        <a
          href="https://www.instagram.com/bukhrrhndi/"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setVisible(false)}
          className="px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary hover:opacity-90 inline-flex items-center justify-between gap-1.5"
        >
          <span className="truncate">@bukhrrhndi</span>
          <ExternalLink className="w-3 h-3 text-cyan-400 shrink-0" />
        </a>
        <a
          href="https://www.instagram.com/belajarkuy.id/"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setVisible(false)}
          className="px-3 py-2 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center justify-between gap-1.5"
        >
          <span className="truncate">@belajarkuy.id</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      </div>
    </div>
  );
}
