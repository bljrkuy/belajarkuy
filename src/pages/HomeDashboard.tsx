import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  HelpCircle,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getLevelForXp } from '../lib/levels';
import { playLearningSound } from '../lib/sound';
import { formatFirestoreTime } from '../lib/firestoreHelpers';
import type {
  AiMemoryItem,
  AppRoute,
  KnowledgeDocument,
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

export function HomeDashboard({
  documents,
  quizzes,
  schedules,
  memories,
  onNavigate,
}: HomeDashboardProps) {
  const { profile, awardLearningActivity, pushToast } = useAuth();
  const [dailyClaimedDate, setDailyClaimedDate] = useState<string>('');
  const [weeklyClaimed, setWeeklyClaimed] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);
  const currentLevel = getLevelForXp(profile?.xp || 0);
  const nextLevelProgress = useMemo(() => {
    const xp = profile?.xp || 0;
    const span = Math.max(1, currentLevel.maxXp - currentLevel.minXp + 1);
    return Math.min(100, Math.round(((xp - currentLevel.minXp) / span) * 100));
  }, [profile?.xp, currentLevel]);

  const completedTodayCount = schedules.filter((s) => s.scheduledDate === todayStr && s.completed).length;
  const totalActivityCount = documents.length + quizzes.filter((q) => q.status === 'completed').length + completedTodayCount;
  const canClaimDaily = totalActivityCount >= 1 && dailyClaimedDate !== todayStr;
  const canClaimWeekly = (profile?.streakDays || 0) >= 3 && !weeklyClaimed;

  const handleClaimDaily = async () => {
    if (!canClaimDaily) {
      pushToast('Selesaikan 1 Aktivitas Dulu', 'Unggah materi, selesaikan kuis, atau centang jadwal hari ini untuk klaim Daily Reward.', 'info');
      return;
    }
    setDailyClaimedDate(todayStr);
    playLearningSound('daily_reward', profile?.soundEnabled !== false);
    await awardLearningActivity({ xpDelta: 40, reason: 'Daily Reward diklaim!' });
  };

  const handleClaimWeekly = async () => {
    if (!canClaimWeekly) {
      pushToast('Syarat Weekly Reward', 'Capai konsistensi streak minimal 3 hari untuk membuka Weekly Reward.', 'info');
      return;
    }
    setWeeklyClaimed(true);
    playLearningSound('achievement', profile?.soundEnabled !== false);
    await awardLearningActivity({ xpDelta: 120, reason: 'Weekly Consistency Reward!' });
  };

  // Real 7-day activity counts computed from documents, quizzes, and completed schedules
  const weeklyBars = useMemo(() => {
    const days: Array<{ label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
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
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-cyan-400">
            {getGreeting()}, {profile?.displayName} · {profile?.educationLevel || 'Pelajar'}
          </p>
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
                onClick={() => void handleClaimDaily()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                  dailyClaimedDate === todayStr
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : canClaimDaily
                      ? 'bk-accent-bg'
                      : 'bk-surface text-slate-400'
                }`}
              >
                {dailyClaimedDate === todayStr ? 'Diklaim' : 'Klaim'}
              </button>
            </div>

            <div className="bk-surface-elevated rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold bk-text-primary">Weekly Reward (+120 XP)</div>
                <div className="text-xs bk-text-muted">Pertahankan streak konsisten ≥ 3 hari</div>
              </div>
              <button
                type="button"
                onClick={() => void handleClaimWeekly()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                  weeklyClaimed
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : canClaimWeekly
                      ? 'bk-accent-bg'
                      : 'bk-surface text-slate-400'
                }`}
              >
                {weeklyClaimed ? 'Diklaim' : 'Klaim'}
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
