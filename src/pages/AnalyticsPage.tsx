import React, { useMemo, useState } from 'react';
import { BarChart3, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLoader } from '../components/BkuyLoader';
import { readApiJson } from '../lib/api';
import type {
  AiMemoryItem,
  KnowledgeDocument,
  QuizRecord,
  StudySchedule,
} from '../types/belajarkuy';

interface AnalyticsPageProps {
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
  schedules: StudySchedule[];
  memories: AiMemoryItem[];
}

interface LearningReportData {
  progressSummary: string;
  masteredAreas: string[];
  challengingAreas: string[];
  frequentMistakes: string[];
  improvedSkills: string[];
  nextRecommendations: string[];
  honestMotivation: string;
}

export function AnalyticsPage({
  documents,
  quizzes,
  schedules,
  memories,
}: AnalyticsPageProps) {
  const { profile, authorizedFetch, pushToast } = useAuth();
  const [report, setReport] = useState<LearningReportData | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const completedQuizzes = useMemo(
    () => quizzes.filter((q) => q.status === 'completed'),
    [quizzes]
  );

  const avgScore = useMemo(() => {
    if (!completedQuizzes.length) return 0;
    const sum = completedQuizzes.reduce((acc, q) => acc + (q.score || 0), 0);
    return Math.round(sum / completedQuizzes.length);
  }, [completedQuizzes]);

  const subjectMastery = useMemo(() => {
    const map = new Map<string, { docs: number; scoreSum: number; quizCount: number }>();
    documents.forEach((d) => {
      const prev = map.get(d.subject) || { docs: 0, scoreSum: 0, quizCount: 0 };
      prev.docs += 1;
      map.set(d.subject, prev);
    });
    completedQuizzes.forEach((q) => {
      const prev = map.get(q.subject) || { docs: 0, scoreSum: 0, quizCount: 0 };
      prev.scoreSum += q.score || 0;
      prev.quizCount += 1;
      map.set(q.subject, prev);
    });
    return Array.from(map.entries()).map(([subject, stat]) => {
      const mastery =
        stat.quizCount > 0
          ? Math.round(stat.scoreSum / stat.quizCount)
          : Math.min(60, stat.docs * 25);
      return { subject, mastery, docs: stat.docs, quizCount: stat.quizCount };
    });
  }, [documents, completedQuizzes]);

  const scheduleCompletionRate = useMemo(() => {
    if (!schedules.length) return 0;
    const done = schedules.filter((s) => s.completed).length;
    return Math.round((done / schedules.length) * 100);
  }, [schedules]);

  const handleGenerateReport = async () => {
    if (!profile) return;
    setLoadingReport(true);
    try {
      const resp = await authorizedFetch('/api/ai/learning-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: profile.displayName,
          educationLevel: profile.educationLevel || 'Umum',
          xp: profile.xp,
          streakDays: profile.streakDays,
          documentsCount: documents.length,
          quizzes: completedQuizzes.map((q) => ({
            title: q.title,
            subject: q.subject,
            score: q.score,
            weakConcepts: q.weakConcepts || [],
          })),
          memories: memories.map((m) => ({
            subject: m.subject,
            topic: m.topic,
            understoodConcepts: m.understoodConcepts,
            needsPractice: m.needsPractice,
          })),
        }),
      });
      const data = await readApiJson<LearningReportData>(resp);
      setReport(data);
    } catch (error) {
      pushToast('Laporan Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setLoadingReport(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Rata-rata Skor Kuis', value: `${avgScore}%` },
          { label: 'Kuis Diselesaikan', value: `${completedQuizzes.length}` },
          { label: 'Konsistensi Jadwal', value: `${scheduleCompletionRate}%` },
          { label: 'Total Waktu Fokus', value: `${profile?.totalStudyMinutes ?? 0} mnt` },
        ].map((item) => (
          <div key={item.label} className="bk-surface rounded-2xl p-5 space-y-1.5">
            <div className="text-xs bk-text-muted">{item.label}</div>
            <div className="text-2xl font-display font-bold font-mono-tabular bk-text-primary">
              {item.value}
            </div>
          </div>
        ))}
      </section>

      {/* Subject Mastery & Quiz Trend */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bk-surface rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-cyan-400" />
              Penguasaan per Mata Pelajaran
            </h2>
            <span className="text-xs bk-text-muted">Data Nyata</span>
          </div>

          {subjectMastery.length === 0 ? (
            <p className="text-sm bk-text-muted py-8 text-center">
              Belum ada data mata pelajaran. Proses materi atau selesaikan kuis terlebih dahulu.
            </p>
          ) : (
            <div className="space-y-4">
              {subjectMastery.map((item) => (
                <div key={item.subject} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium bk-text-primary">
                      {item.subject} ({item.docs} materi · {item.quizCount} kuis)
                    </span>
                    <span className="font-mono-tabular text-cyan-400">{item.mastery}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full"
                      style={{ width: `${item.mastery}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bk-surface rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-cyan-400" />
            Tren Nilai Kuis Terakhir
          </h2>

          {completedQuizzes.length === 0 ? (
            <p className="text-sm bk-text-muted py-8 text-center">
              Selesaikan minimal 1 kuis untuk melihat grafik perkembangan nilai.
            </p>
          ) : (
            <div className="h-44 flex items-end gap-3 pt-4">
              {completedQuizzes
                .slice(0, 8)
                .reverse()
                .map((q) => {
                  const score = q.score ?? 0;
                  return (
                    <div key={q.id} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end min-w-0">
                      <span className="text-[11px] font-mono-tabular text-cyan-400">{score}%</span>
                      <div className="w-full max-w-[38px] h-28 bg-white/10 rounded-t-lg flex items-end overflow-hidden">
                        <div
                          className="w-full bg-cyan-400 rounded-t-lg"
                          style={{ height: `${Math.max(8, score)}%` }}
                        />
                      </div>
                      <span className="text-[10px] bk-text-muted truncate w-full text-center">
                        {q.subject}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </section>

      {/* AI Learning Report */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold bk-text-primary">AI Learning Report</h2>
            <p className="text-xs bk-text-secondary">
              Evaluasi jujur dan terukur berdasarkan riwayat kuis, dokumen, streak, dan memori belajarmu.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingReport}
            onClick={() => void handleGenerateReport()}
            className="px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {loadingReport ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loadingReport ? 'Menganalisis Progres...' : 'Buat Laporan Akademik AI'}
          </button>
        </div>

        {loadingReport ? (
          <BkuyLoader
            variant="compact"
            steps={[
              'Mengumpulkan riwayat kuis & materi belajarmu...',
              'Menganalisis bagian yang sudah dikuasai & yang perlu dilatih...',
              'Menyusun rekomendasi langkah belajar berikutnya...',
            ]}
            subtitle="AI Learning Report"
          />
        ) : report && (
          <div className="space-y-5 pt-2">
            <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-cyan-400">Ringkasan Perkembangan</h3>
              <p className="text-sm bk-text-secondary leading-relaxed">{report.progressSummary}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
                <h4 className="font-semibold text-emerald-400">Materi yang Sudah Dikuasai</h4>
                <ul className="list-disc pl-5 space-y-1 text-xs bk-text-secondary">
                  {report.masteredAreas.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
              <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
                <h4 className="font-semibold text-amber-300">Materi yang Masih Sulit</h4>
                <ul className="list-disc pl-5 space-y-1 text-xs bk-text-secondary">
                  {report.challengingAreas.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
              <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
                <h4 className="font-semibold text-rose-300">Pola Kesalahan yang Sering Terjadi</h4>
                <ul className="list-disc pl-5 space-y-1 text-xs bk-text-secondary">
                  {report.frequentMistakes.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
              <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
                <h4 className="font-semibold text-cyan-300">Rekomendasi Langkah Selanjutnya</h4>
                <ul className="list-disc pl-5 space-y-1 text-xs bk-text-secondary">
                  {report.nextRecommendations.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            </div>

            <div className="bk-surface-elevated rounded-2xl p-5 text-sm bk-text-primary">
              <span className="font-semibold text-cyan-400">Catatan Mentor: </span>
              {report.honestMotivation}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
