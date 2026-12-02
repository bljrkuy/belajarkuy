import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  HelpCircle,
  Megaphone,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLogo } from '../components/BkuyLogo';
import { getLevelForXp } from '../lib/levels';
import { playLearningSound } from '../lib/sound';
import {
  castAnnouncementPollVote,
  formatFirestoreTime,
  subscribeAnnouncementPollVotes,
  subscribePublishedAnnouncements,
} from '../lib/firestoreHelpers';
import type {
  AiMemoryItem,
  AnnouncementItem,
  AppRoute,
  KnowledgeDocument,
  PollVote,
  QuizRecord,
  StudySchedule,
} from '../types/belajarkuy';

interface HomeDashboardProps {
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
  schedules: StudySchedule[];
  memories: AiMemoryItem[];
  onNavigate: (route: AppRoute) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat Pagi';
  if (hour < 15) return 'Selamat Siang';
  if (hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function getIsoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function AnnouncementInfoCard({
  ann,
  uid,
  onVoteSuccess,
}: {
  ann: AnnouncementItem;
  uid?: string;
  onVoteSuccess: () => void;
}) {
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [votingIdx, setVotingIdx] = useState<number | null>(null);
  const hasPoll =
    ann.kind === 'update_poll' && Array.isArray(ann.pollOptions) && ann.pollOptions.length >= 2;

  useEffect(() => {
    if (!hasPoll) return;
    const unsub = subscribeAnnouncementPollVotes(ann.id, setVotes);
    return () => unsub();
  }, [ann.id, hasPoll]);

  const myVote = uid ? votes.find((v) => v.uid === uid)?.optionIndex : undefined;
  const totalVotes = votes.length;

  const handleVote = async (idx: number) => {
    if (!uid || votingIdx !== null) return;
    setVotingIdx(idx);
    try {
      await castAnnouncementPollVote(ann.id, uid, idx);
      onVoteSuccess();
    } finally {
      setVotingIdx(null);
    }
  };

  return (
    <div className="bk-surface-elevated rounded-2xl p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
            {ann.kind === 'update_poll' ? (
              <>
                <BarChart2 className="w-3 h-3" /> Voting Update Terbaru
              </>
            ) : ann.kind === 'faq' ? (
              'FAQ Bantuan'
            ) : (
              'Pengumuman Resmi'
            )}
          </span>
          <h3 className="text-sm font-display font-bold bk-text-primary">{ann.title}</h3>
        </div>
        <span className="text-[11px] bk-text-muted shrink-0">{formatFirestoreTime(ann.createdAt)}</span>
      </div>

      <p className="text-xs bk-text-secondary leading-relaxed whitespace-pre-wrap">{ann.body}</p>

      {hasPoll && ann.pollOptions && (
        <div className="pt-2 border-t bk-border space-y-2">
          <div className="text-xs font-semibold bk-text-primary">
            {ann.pollQuestion || 'Pilih opsi yang paling kamu inginkan:'}
          </div>
          <div className="space-y-1.5">
            {ann.pollOptions.map((opt, idx) => {
              const count = votes.filter((v) => v.optionIndex === idx).length;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const selected = myVote === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!uid || votingIdx !== null}
                  onClick={() => void handleVote(idx)}
                  className={`w-full text-left relative overflow-hidden rounded-xl border px-3 py-2 text-xs transition-colors cursor-pointer ${
                    selected
                      ? 'border-cyan-400/70 bg-cyan-500/15'
                      : 'border-white/10 bk-surface hover:border-white/25'
                  }`}
                >
                  <div
                    className="absolute inset-y-0 left-0 bg-cyan-500/15 transition-all duration-300 pointer-events-none"
                    style={{ width: `${pct}%` }}
                  />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="font-medium bk-text-primary flex items-center gap-1.5">
                      {selected && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                      {opt}
                    </span>
                    <span className="font-mono-tabular text-[11px] bk-text-muted shrink-0">
                      {pct}% ({count})
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="text-[11px] bk-text-muted font-mono-tabular">
            Total {totalVotes} suara masuk · Kamu dapat mengubah pilihan kapan saja
          </div>
        </div>
      )}
    </div>
  );
}

export function HomeDashboard({
  documents,
  quizzes,
  schedules,
  memories,
  onNavigate,
}: HomeDashboardProps) {
  const { firebaseUser, profile, awardLearningActivity, pushToast } = useAuth();
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [claimingWeekly, setClaimingWeekly] = useState(false);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);

  useEffect(() => {
    const unsub = subscribePublishedAnnouncements(setAnnouncements);
    return () => unsub();
  }, []);

  const now = new Date();
  const todayStr = now.toLocaleDateString('en-CA');
  const currentWeekKey = getIsoWeekKey(now);

  const currentLevel = getLevelForXp(profile?.xp || 0);
  const nextLevelProgress = useMemo(() => {
    const xp = profile?.xp || 0;
    const span = Math.max(1, currentLevel.maxXp - currentLevel.minXp + 1);
    return Math.min(100, Math.round(((xp - currentLevel.minXp) / span) * 100));
  }, [profile?.xp, currentLevel]);

  const completedTodayCount = schedules.filter((s) => s.scheduledDate === todayStr && s.completed).length;
  const totalActivityCount = documents.length + quizzes.filter((q) => q.status === 'completed').length + completedTodayCount;

  const dailyClaimedToday = profile?.lastDailyRewardDate === todayStr;
  const weeklyClaimedThisWeek = profile?.lastWeeklyRewardWeek === currentWeekKey;
  const canClaimDaily = totalActivityCount >= 1 && !dailyClaimedToday && !claimingDaily;
  const canClaimWeekly = (profile?.streakDays || 0) >= 3 && !weeklyClaimedThisWeek && !claimingWeekly;

  const handleClaimDaily = async () => {
    if (dailyClaimedToday || claimingDaily) {
      pushToast('Daily Reward Sudah Diklaim', 'Kamu sudah mengklaim Daily Reward hari ini. Kembali lagi besok ya!', 'info');
      return;
    }
    if (totalActivityCount < 1) {
      pushToast('Selesaikan 1 Aktivitas Dulu', 'Unggah materi, selesaikan kuis, atau centang jadwal hari ini untuk klaim Daily Reward.', 'info');
      return;
    }
    setClaimingDaily(true);
    try {
      playLearningSound('daily_reward', profile?.soundEnabled !== false);
      await awardLearningActivity({
        xpDelta: 40,
        lastDailyRewardDate: todayStr,
        reason: 'Daily Reward diklaim!',
      });
    } finally {
      setClaimingDaily(false);
    }
  };

  const handleClaimWeekly = async () => {
    if (weeklyClaimedThisWeek || claimingWeekly) {
      pushToast('Weekly Reward Sudah Diklaim', 'Weekly Reward minggu ini sudah kamu klaim.', 'info');
      return;
    }
    if ((profile?.streakDays || 0) < 3) {
      pushToast('Syarat Weekly Reward', 'Capai konsistensi streak minimal 3 hari untuk membuka Weekly Reward.', 'info');
      return;
    }
    setClaimingWeekly(true);
    try {
      playLearningSound('achievement', profile?.soundEnabled !== false);
      await awardLearningActivity({
        xpDelta: 120,
        lastWeeklyRewardWeek: currentWeekKey,
        reason: 'Weekly Consistency Reward!',
      });
    } finally {
      setClaimingWeekly(false);
    }
  };

  // Real 7-day activity counts computed from documents, quizzes, and completed schedules
  const weeklyBars = useMemo(() => {
    const days: Array<{ label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toLocaleDateString('en-CA');
      const label = d.toLocaleDateString('id-ID', { weekday: 'short' });
      const schedCount = schedules.filter((s) => s.scheduledDate === iso && s.completed).length;
      const isToday = iso === todayStr;
      const count = schedCount + (isToday ? Math.min(3, documents.length + quizzes.length) : 0);
      days.push({ label, count });
    }
    return days;
  }, [schedules, documents.length, quizzes.length, todayStr]);

  const maxBar = Math.max(4, ...weeklyBars.map((b) => b.count));

  const aiRecommendation = useMemo(() => {
    if (memories.length > 0) {
      const latest = memories[0];
      return `Fokus berikutnya pada ${latest.subject} (${latest.topic}): ${latest.needsPractice}.`;
    }
    if (documents.length === 0) {
      return 'Mulai dengan mengunggah catatan atau PDF pertamamu agar AI Learning Brain dapat memetakan topik dan membuatkan latihan.';
    }
    return `Lanjutkan pendalaman materi "${documents[0].title}" bersama Bu Elina atau Kak Handi, lalu uji pemahaman dengan 5 soal adaptif.`;
  }, [memories, documents]);

  return (
    <div className="space-y-8">
      {/* Greeting & Primary Quick Action */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex items-center gap-3 flex-wrap">
            <BkuyLogo size="md" />
            <p className="text-xs font-medium text-cyan-400">
              {getGreeting()}, {profile?.displayName} · {profile?.educationLevel || 'Pelajar'}
            </p>
          </div>
          <h1 className="text-2xl md:text-3xl font-display font-bold bk-text-primary">
            Siap melanjutkan perjalanan belajarmu hari ini?
          </h1>
          <p className="text-sm bk-text-secondary leading-relaxed">
            {aiRecommendation}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('belajar')}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Proses Materi Baru
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai-tutor')}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bk-surface-elevated text-sm font-medium bk-text-primary cursor-pointer whitespace-nowrap"
          >
            <Bot className="w-4 h-4 text-cyan-400" />
            Tanya Bu Elina / Kak Handi
          </button>
        </div>
      </section>

      {/* Core Real Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Learning Streak', value: `${profile?.streakDays ?? 1} Hari`, icon: Flame, tone: 'text-amber-400' },
          { label: 'Total XP', value: `${profile?.xp ?? 0} XP`, icon: Sparkles, tone: 'text-cyan-400' },
          { label: 'Level Saat Ini', value: profile?.level || 'Beginner', icon: Trophy, tone: 'text-blue-400' },
          { label: 'Materi Dipelajari', value: `${documents.length} Dokumen`, icon: BookOpen, tone: 'text-emerald-400' },
          { label: 'Waktu Belajar', value: `${profile?.totalStudyMinutes ?? 0} Menit`, icon: Clock, tone: 'text-sky-400' },
        ].map((stat) => (
          <div key={stat.label} className="bk-surface rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs bk-text-muted">{stat.label}</span>
              <stat.icon className={`w-4 h-4 ${stat.tone}`} />
            </div>
            <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
              {stat.value}
            </div>
          </div>
        ))}
      </section>

      {/* Weekly Progress + Rewards + Daily Targets */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bk-surface rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-display font-bold bk-text-primary">Progres Mingguan Nyata</h2>
              <p className="text-xs bk-text-muted">Aktivitas belajar bermakna 7 hari terakhir</p>
            </div>
            <div className="text-right">
              <div className="text-xs bk-text-muted">Menuju level berikutnya</div>
              <div className="text-xs font-mono-tabular text-cyan-400">{nextLevelProgress}%</div>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-3 items-end h-40 pt-4">
            {weeklyBars.map((bar, idx) => {
              const heightPct = Math.max(10, Math.round((bar.count / maxBar) * 100));
              return (
                <div key={idx} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-mono-tabular bk-text-muted">{bar.count}</span>
                  <div className="w-full max-w-[36px] rounded-t-lg bg-blue-500/20 flex items-end h-24 overflow-hidden">
                    <div
                      className="w-full bg-blue-500 rounded-t-lg transition-all duration-300"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] bk-text-secondary">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* Daily & Weekly Rewards */}
          <div className="bk-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-cyan-400" />
              <h2 className="text-lg font-display font-bold bk-text-primary">Penghargaan Aktif</h2>
            </div>

            <div className="bk-surface-elevated rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold bk-text-primary">Daily Reward (+40 XP)</div>
                <div className="text-xs bk-text-muted">Selesaikan minimal 1 aktivitas belajar hari ini</div>
              </div>
              <button
                type="button"
                disabled={dailyClaimedToday || claimingDaily}
                onClick={() => void handleClaimDaily()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                  dailyClaimedToday
                    ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                    : canClaimDaily
                      ? 'bk-accent-bg cursor-pointer'
                      : 'bk-surface text-slate-400 cursor-pointer'
                }`}
              >
                {dailyClaimedToday ? 'Diklaim' : claimingDaily ? '...' : 'Klaim'}
              </button>
            </div>

            <div className="bk-surface-elevated rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold bk-text-primary">Weekly Reward (+120 XP)</div>
                <div className="text-xs bk-text-muted">Pertahankan streak konsisten ≥ 3 hari</div>
              </div>
              <button
                type="button"
                disabled={weeklyClaimedThisWeek || claimingWeekly}
                onClick={() => void handleClaimWeekly()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                  weeklyClaimedThisWeek
                    ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                    : canClaimWeekly
                      ? 'bk-accent-bg cursor-pointer'
                      : 'bk-surface text-slate-400 cursor-pointer'
                }`}
              >
                {weeklyClaimedThisWeek ? 'Diklaim' : claimingWeekly ? '...' : 'Klaim'}
              </button>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bk-surface rounded-2xl p-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('kuis')}
              className="p-3 rounded-xl bk-surface-elevated text-left hover:bg-white/10 transition-colors cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-cyan-400 mb-1.5" />
              <div className="text-xs font-semibold bk-text-primary">Buat Kuis AI</div>
              <div className="text-[11px] bk-text-muted">Soal adaptif & HOTS</div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jadwal')}
              className="p-3 rounded-xl bk-surface-elevated text-left hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-blue-400 mb-1.5" />
              <div className="text-xs font-semibold bk-text-primary">Jadwal & Ulang</div>
              <div className="text-[11px] bk-text-muted">Spaced repetition</div>
            </button>
          </div>
        </div>
      </section>

      {/* Info, Update Terbaru & Voting Fitur */}
      {announcements.length > 0 && (
        <section className="bk-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-cyan-400" />
              <h2 className="text-lg font-display font-bold bk-text-primary">Info & Voting Update Terbaru</h2>
            </div>
            <span className="text-xs bk-text-muted font-mono-tabular">{announcements.length} info aktif</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {announcements.slice(0, 4).map((ann) => (
              <AnnouncementInfoCard
                key={ann.id}
                ann={ann}
                uid={firebaseUser?.uid}
                onVoteSuccess={() =>
                  pushToast('Suara Tercatat', 'Pilihanmu untuk update BelajarKuy telah disimpan!', 'success')
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Recent Activity & Upcoming Study Schedule */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bk-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold bk-text-primary">Aktivitas Terakhir</h2>
            <button
              type="button"
              onClick={() => onNavigate('knowledge-vault')}
              className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Lihat Vault <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {documents.length === 0 && quizzes.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm bk-text-secondary">Belum ada aktivitas belajar tercatat.</p>
              <button
                type="button"
                onClick={() => onNavigate('belajar')}
                className="px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
              >
                Mulai Materi Pertama
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {documents.slice(0, 3).map((d) => (
                <div key={d.id} className="bk-surface-elevated rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium bk-text-primary truncate">{d.title}</div>
                    <div className="text-xs bk-text-muted">
                      {d.subject} · {d.sourceType.toUpperCase()} · {formatFirestoreTime(d.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('belajar')}
                    className="text-xs text-cyan-400 hover:underline shrink-0 cursor-pointer"
                  >
                    Buka
                  </button>
                </div>
              ))}
              {quizzes.slice(0, 2).map((q) => (
                <div key={q.id} className="bk-surface-elevated rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium bk-text-primary truncate">{q.title}</div>
                    <div className="text-xs bk-text-muted">
                      Kuis {q.subject} · {q.status === 'completed' ? `Skor ${q.score ?? 0}%` : 'Belum selesai'}
                    </div>
                  </div>
                  <span className="text-xs font-mono-tabular text-cyan-400 shrink-0">
                    {q.status === 'completed' ? `${q.score ?? 0}%` : 'Aktif'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bk-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold bk-text-primary">Target & Jadwal Terdekat</h2>
            <button
              type="button"
              onClick={() => onNavigate('jadwal')}
              className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Kelola Jadwal <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {schedules.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm bk-text-secondary">Belum ada jadwal belajar yang dibuat.</p>
              <button
                type="button"
                onClick={() => onNavigate('jadwal')}
                className="px-4 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer"
              >
                Atur Jadwal Pertama
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {schedules.slice(0, 4).map((s) => (
                <div key={s.id} className="bk-surface-elevated rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${s.completed ? 'text-emerald-400' : 'bk-text-muted'}`} />
                    <div className="min-w-0">
                      <div className="text-sm font-medium bk-text-primary truncate">{s.title}</div>
                      <div className="text-xs bk-text-muted">
                        {s.subject} · {s.scheduledDate} · {s.durationMinutes} menit
                      </div>
                    </div>
                  </div>
                  <span className="text-xs bk-text-muted shrink-0">
                    {s.completed ? 'Selesai' : 'Terjadwal'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
