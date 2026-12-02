import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Lock, Shield, Trophy } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { fetchAdminLeaderboard, fetchLeaderboard } from '../lib/firestoreHelpers';
import type { AdminLeaderboardEntry, LeaderboardEntry } from '../types/belajarkuy';

export function LeaderboardPage() {
  const { profile, isAdmin, isStaffOrModerator, updateProfileData, pushToast } = useAuth();
  const [boardView, setBoardView] = useState<'public' | 'admin'>('public');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [adminEntries, setAdminEntries] = useState<AdminLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [regionType, setRegionType] = useState<'regency' | 'city' | 'province'>('city');
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'all_time'>('weekly');
  const [selectedRegion, setSelectedRegion] = useState<string>('Semua');

  useEffect(() => {
    if (!isStaffOrModerator && boardView === 'admin') {
      setBoardView('public');
    }
  }, [isStaffOrModerator, boardView]);

  useEffect(() => {
    setLoading(true);
    if (boardView === 'admin' && isStaffOrModerator) {
      void fetchAdminLeaderboard()
        .then(setAdminEntries)
        .finally(() => setLoading(false));
    } else {
      void fetchLeaderboard()
        .then(setEntries)
        .finally(() => setLoading(false));
    }
  }, [boardView, isStaffOrModerator, profile?.xp, profile?.hidePublicIdentity]);

  const activeList: Array<LeaderboardEntry | AdminLeaderboardEntry> =
    boardView === 'admin' && isStaffOrModerator ? adminEntries : entries;

  const regionOptions = useMemo(() => {
    const vals = activeList
      .map((e) => (regionType === 'regency' ? e.regency : regionType === 'city' ? e.city : e.province) || '')
      .filter(Boolean);
    return ['Semua', ...Array.from(new Set(vals))];
  }, [activeList, regionType]);

  const top10 = useMemo(() => {
    const filtered = activeList.filter((e) => {
      if (selectedRegion === 'Semua') return true;
      const val = regionType === 'regency' ? e.regency : regionType === 'city' ? e.city : e.province;
      return val === selectedRegion;
    });

    const getScore = (e: LeaderboardEntry | AdminLeaderboardEntry) =>
      period === 'weekly' ? e.weeklyXp ?? e.xp : period === 'monthly' ? e.monthlyXp ?? e.xp : e.xp;

    return [...filtered].sort((a, b) => getScore(b) - getScore(a)).slice(0, 10);
  }, [activeList, selectedRegion, regionType, period]);

  const togglePrivacy = async () => {
    if (!profile || isAdmin) return;
    const nextHide = !profile.hidePublicIdentity;
    await updateProfileData({ hidePublicIdentity: nextHide });
    pushToast(
      nextHide ? 'Identitas Disembunyikan' : 'Profil Ditampilkan',
      nextHide
        ? 'Namamu tidak muncul secara publik di leaderboard.'
        : 'Username belajarmu tampil di BKUY TOP 10.',
      'info'
    );
  };

  const isViewingAdminBoard = boardView === 'admin' && isStaffOrModerator;

  return (
    <div className="space-y-6">
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
              {isViewingAdminBoard ? (
                <Shield className="w-6 h-6 text-amber-400" />
              ) : (
                <Trophy className="w-6 h-6 text-amber-400" />
              )}
              {isViewingAdminBoard
                ? 'Leaderboard Admin & Tim Internal'
                : 'BKUY TOP 10 — Leaderboard Daerah'}
            </h1>
            <p className="text-sm bk-text-secondary">
              {isViewingAdminBoard
                ? 'Peringkat internal khusus untuk Admin dan Moderator. Akun admin tidak tampil di leaderboard publik pelajar.'
                : 'Peringkat dihitung dari aktivitas belajar bermakna, tanpa menampilkan data pribadi sensitif maupun akun admin.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStaffOrModerator && (
              <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setBoardView('public');
                    setSelectedRegion('Semua');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    boardView === 'public' ? 'bk-accent-bg' : 'bk-text-secondary'
                  }`}
                >
                  Leaderboard Pelajar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBoardView('admin');
                    setSelectedRegion('Semua');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    boardView === 'admin' ? 'bk-accent-bg' : 'text-amber-300'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Leaderboard Admin
                </button>
              </div>
            )}

            {isAdmin ? (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium text-amber-300">
                <Lock className="w-3.5 h-3.5" />
                Admin terpisah dari peringkat publik
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void togglePrivacy()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary cursor-pointer whitespace-nowrap"
              >
                {profile?.hidePublicIdentity ? (
                  <EyeOff className="w-4 h-4 text-amber-400" />
                ) : (
                  <Eye className="w-4 h-4 text-cyan-400" />
                )}
                {profile?.hidePublicIdentity ? 'Identitas Tersembunyi' : 'Tampil dengan Username'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1">
            {[
              { id: 'regency', label: 'Kabupaten' },
              { id: 'city', label: 'Kota' },
              { id: 'province', label: 'Provinsi' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setRegionType(tab.id as 'regency' | 'city' | 'province');
                  setSelectedRegion('Semua');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  regionType === tab.id ? 'bk-accent-bg' : 'bk-text-secondary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1">
            {[
              { id: 'weekly', label: 'Mingguan' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'all_time', label: 'Sepanjang Waktu' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id as 'weekly' | 'monthly' | 'all_time')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  period === p.id ? 'bk-accent-bg' : 'bk-text-secondary'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            className="px-3 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary"
          >
            {regionOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="bk-surface rounded-3xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm bk-text-muted">
            {isViewingAdminBoard ? 'Memuat leaderboard internal admin...' : 'Memuat peringkat daerah...'}
          </div>
        ) : top10.length === 0 ? (
          <div className="p-10 text-center text-sm bk-text-muted">
            {isViewingAdminBoard
              ? 'Belum ada data admin pada filter wilayah ini.'
              : 'Belum ada peserta publik di wilayah ini.'}
          </div>
        ) : (
          <div className="divide-y bk-border">
            {top10.map((entry, idx) => {
              const score =
                period === 'weekly'
                  ? entry.weeklyXp ?? entry.xp
                  : period === 'monthly'
                    ? entry.monthlyXp ?? entry.xp
                    : entry.xp;
              const regionLabel =
                regionType === 'regency' ? entry.regency : regionType === 'city' ? entry.city : entry.province;
              const adminEntry = 'role' in entry ? entry : null;

              return (
                <div key={entry.uid} className="px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="w-7 text-center font-mono-tabular text-sm font-bold text-cyan-400">
                      #{idx + 1}
                    </span>
                    <div className="w-10 h-10 rounded-xl bk-surface-elevated overflow-hidden flex items-center justify-center shrink-0">
                      {entry.avatarUrl ? (
                        <img
                          src={entry.avatarUrl}
                          alt={entry.username}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-bold bk-text-primary">
                          {entry.username.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold bk-text-primary truncate">
                          {adminEntry?.displayName ? `${adminEntry.displayName} (@${entry.username})` : `@${entry.username}`}
                        </span>
                        {adminEntry && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-semibold uppercase tracking-wide shrink-0">
                            {adminEntry.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs bk-text-muted">
                        {entry.level} · {regionLabel || 'Indonesia'} · {entry.badgesCount ?? 0} Lencana
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono-tabular font-bold text-cyan-400">{score} XP</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
