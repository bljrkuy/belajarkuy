import React, { useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { cleanReadableText } from '../lib/formatChatText';
import { readApiJson } from '../lib/api';
import {
  completeQuizRecord,
  saveAiMemory,
  saveQuizDraft,
  formatFirestoreTime,
} from '../lib/firestoreHelpers';
import { playLearningSound } from '../lib/sound';
import type { AiMemoryItem, KnowledgeDocument, QuizRecord } from '../types/belajarkuy';

interface QuizEnginePageProps {
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
  memories: AiMemoryItem[];
}

const QUIZ_TYPES = [
  { id: 'daily', label: 'Daily Quiz' },
  { id: 'weekly', label: 'Weekly Quiz' },
  { id: 'topic', label: 'Topic Quiz' },
  { id: 'chapter', label: 'Chapter Test' },
  { id: 'random', label: 'Random Challenge' },
  { id: 'practice_exam', label: 'Practice Exam' },
  { id: 'hots', label: 'HOTS Challenge' },
  { id: 'essay', label: 'Essay Assessment' },
] as const;

export function QuizEnginePage({ documents, quizzes, memories }: QuizEnginePageProps) {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const [subject, setSubject] = useState('Matematika');
  const [topic, setTopic] = useState('');
  const [quizType, setQuizType] = useState<(typeof QUIZ_TYPES)[number]['id']>('topic');
  const [difficulty, setDifficulty] = useState<'Mudah' | 'Sedang' | 'Sulit' | 'HOTS'>('Sedang');
  const [questionCount, setQuestionCount] = useState(5);
  const [docId, setDocId] = useState('');
  const [generating, setGenerating] = useState(false);

  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [evaluating, setEvaluating] = useState(false);

  const activeQuiz = quizzes.find((q) => q.id === activeQuizId) || quizzes[0] || null;

  const handleGenerate = async (e?: React.FormEvent, overrideTopic?: string) => {
    if (e) e.preventDefault();
    if (!firebaseUser) return;
    const chosenDoc = documents.find((d) => d.id === docId);
    const effectiveTopic = overrideTopic || topic.trim() || chosenDoc?.title || `Latihan ${subject}`;
    const effectiveSubject = chosenDoc?.subject || subject;

    setGenerating(true);
    try {
      const memCtx = memories
        .filter((m) => m.subject.toLowerCase() === effectiveSubject.toLowerCase())
        .slice(0, 3)
        .map((m) => `${m.topic}: ${m.needsPractice}`)
        .join('\n');

      const resp = await authorizedFetch('/api/ai/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: effectiveSubject,
          topic: effectiveTopic,
          quizType,
          difficulty,
          questionCount,
          educationLevel: profile?.educationLevel,
          documentContext: chosenDoc ? `${chosenDoc.summary}\n${chosenDoc.deepExplanation || ''}` : undefined,
          memoryContext: memCtx || undefined,
        }),
      });
      const data = await readApiJson<{ questions: Parameters<typeof saveQuizDraft>[1]['questions'] }>(resp);

      const newId = await saveQuizDraft(firebaseUser.uid, {
        title: effectiveTopic,
        subject: effectiveSubject,
        quizType,
        difficulty,
        documentId: chosenDoc?.id,
        questions: data.questions,
      });

      setActiveQuizId(newId);
      setAnswers({});
      setTopic('');
      pushToast('Kuis Dibuat!', `${data.questions.length} soal variatif siap dikerjakan.`, 'success');
    } catch (error) {
      pushToast('Gagal Membuat Kuis', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!firebaseUser || !activeQuiz) return;
    setEvaluating(true);
    try {
      const resp = await authorizedFetch('/api/ai/evaluate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeQuiz.subject,
          title: activeQuiz.title,
          questions: activeQuiz.questions,
          answers,
        }),
      });
      const evalData = await readApiJson<{
        score?: number;
        correctCount?: number;
        diagnosticFeedback?: string;
        weakConcepts?: string[];
        memoryUpdate?: {
          topic?: string;
          understoodConcepts?: string;
          needsPractice?: string;
          recommendedAction?: string;
        };
      }>(resp);

      await completeQuizRecord(firebaseUser.uid, activeQuiz.id, {
        answers,
        score: evalData.score ?? 0,
        correctCount: evalData.correctCount ?? 0,
        totalQuestions: activeQuiz.questions.length,
        diagnosticFeedback: evalData.diagnosticFeedback || '',
        weakConcepts: evalData.weakConcepts || [],
      });

      if (evalData.memoryUpdate) {
        await saveAiMemory(firebaseUser.uid, {
          subject: activeQuiz.subject,
          topic: evalData.memoryUpdate.topic || activeQuiz.title,
          understoodConcepts: evalData.memoryUpdate.understoodConcepts || 'Konsep dasar',
          needsPractice: evalData.memoryUpdate.needsPractice || 'Latihan penerapan soal cerita',
          recommendedAction: evalData.memoryUpdate.recommendedAction || '',
        });
      }

      playLearningSound('quiz_complete', profile?.soundEnabled !== false);
      const earnedXp = Math.max(25, Math.round((evalData.score || 50) * 0.8));
      await awardLearningActivity({
        xpDelta: earnedXp,
        studyMinutesDelta: 15,
        quizzesDelta: 1,
        badgeId: (evalData.score || 0) >= 85 ? 'quiz_champion' : undefined,
        reason: `Menyelesaikan kuis "${activeQuiz.title}" dengan skor ${evalData.score ?? 0}%`,
      });
    } catch (error) {
      pushToast('Evaluasi Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Quiz Builder */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div>
          <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
            <HelpCircle className="w-6 h-6 text-cyan-400" />
            Mesin Evaluasi & Kuis Adaptif
          </h1>
          <p className="text-sm bk-text-secondary">
            Soal variatif bertingkat. Setelah dikerjakan, AI mendiagnosis letak kesalahan konsep—bukan sekadar memberi angka nilai.
          </p>
        </div>

        <form onSubmit={(e) => void handleGenerate(e)} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs bk-text-muted mb-1">Mata Pelajaran</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            />
          </div>

          <div>
            <label className="block text-xs bk-text-muted mb-1">Topik Spesifik</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Mis. Persamaan Kuadrat / Hukum Termodinamika"
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            />
          </div>

          <div>
            <label className="block text-xs bk-text-muted mb-1">Sumber Dokumen (Opsional)</label>
            <select
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              <option value="">Topik Umum / Tanpa Dokumen</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs bk-text-muted mb-1">Jenis Evaluasi</label>
            <select
              value={quizType}
              onChange={(e) => setQuizType(e.target.value as (typeof QUIZ_TYPES)[number]['id'])}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              {QUIZ_TYPES.map((qt) => (
                <option key={qt.id} value={qt.id}>
                  {qt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs bk-text-muted mb-1">Tingkat Kesulitan</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS')}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              <option value="Mudah">Mudah</option>
              <option value="Sedang">Sedang</option>
              <option value="Sulit">Sulit</option>
              <option value="HOTS">HOTS (Berpikir Tingkat Tinggi)</option>
            </select>
          </div>

          <div className="flex items-end gap-3">
            <div className="w-24">
              <label className="block text-xs bk-text-muted mb-1">Jumlah</label>
              <input
                type="number"
                min={3}
                max={15}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value) || 5)}
                className="w-full px-3 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={generating}
              className="flex-1 py-2.5 px-4 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? 'Membuat...' : 'Buat Kuis'}
            </button>
          </div>
        </form>
      </section>

      {/* Active Quiz Runner + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bk-surface rounded-2xl p-5 space-y-3 max-h-[600px] overflow-y-auto">
          <h2 className="text-sm font-display font-bold bk-text-primary">Riwayat Kuis ({quizzes.length})</h2>
          {quizzes.length === 0 ? (
            <p className="text-xs bk-text-muted">Belum ada kuis. Buat kuis pertamamu di atas.</p>
          ) : (
            quizzes.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  setActiveQuizId(q.id);
                  setAnswers(q.answers || {});
                }}
                className={`w-full text-left p-3.5 rounded-xl transition-colors cursor-pointer ${
                  activeQuiz?.id === q.id ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">{q.title}</span>
                  <span className="font-mono-tabular shrink-0">
                    {q.status === 'completed' ? `${q.score ?? 0}%` : 'Aktif'}
                  </span>
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  {q.subject} · {q.difficulty} · {formatFirestoreTime(q.createdAt)}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 bk-surface rounded-3xl p-6 md:p-8 space-y-6">
          {!activeQuiz ? (
            <div className="py-12 text-center text-sm bk-text-muted">
              Pilih atau buat kuis untuk mulai mengerjakan latihan.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b bk-border">
                <div>
                  <div className="text-xs text-cyan-400 font-medium">
                    {activeQuiz.subject} · {activeQuiz.difficulty} · {activeQuiz.questions.length} Soal
                  </div>
                  <h2 className="text-xl font-display font-bold bk-text-primary">{activeQuiz.title}</h2>
                </div>
                {activeQuiz.status === 'completed' && (
                  <div className="text-right">
                    <div className="text-2xl font-display font-bold font-mono-tabular text-cyan-400">
                      {activeQuiz.score ?? 0}%
                    </div>
                    <div className="text-xs bk-text-muted">
                      {activeQuiz.correctCount ?? 0} dari {activeQuiz.totalQuestions ?? activeQuiz.questions.length} tepat
                    </div>
                  </div>
                )}
              </div>

              {/* Diagnostic Result Banner */}
              {activeQuiz.status === 'completed' && activeQuiz.diagnosticFeedback && (
                <div className="bk-surface-elevated rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-display font-bold text-cyan-300">
                      Analisis Kesalahan & Pemahaman AI
                    </h3>
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => void handleGenerate(undefined, `${activeQuiz.title} (Variasi Baru)`)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bk-accent-bg text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Ulangi Variasi Baru
                    </button>
                  </div>
                  <p className="text-sm bk-text-secondary leading-relaxed whitespace-pre-line">
                    {cleanReadableText(activeQuiz.diagnosticFeedback)}
                  </p>
                  {activeQuiz.weakConcepts && activeQuiz.weakConcepts.length > 0 && (
                    <div className="text-xs text-amber-300">
                      Konsep perlu penguatan: {activeQuiz.weakConcepts.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {/* Questions */}
              <div className="space-y-6">
                {activeQuiz.questions.map((q, idx) => {
                  const chosen = (activeQuiz.status === 'completed' ? activeQuiz.answers?.[q.id] : answers[q.id]) || '';
                  const isCompleted = activeQuiz.status === 'completed';
                  const isCorrectExact = chosen.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();

                  return (
                    <div key={q.id} className="bk-surface-elevated rounded-2xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bk-text-muted">
                        <span>Soal {idx + 1} · {q.difficulty} · {q.competency}</span>
                        <span>{q.indicator}</span>
                      </div>
                      <p className="text-sm font-medium bk-text-primary leading-relaxed">
                        {cleanReadableText(q.prompt)}
                      </p>

                      {q.options && q.options.length > 0 ? (
                        <div className="space-y-2">
                          {q.options.map((opt) => {
                            const selected = chosen === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={isCompleted}
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                className={`w-full text-left px-4 py-2.5 rounded-xl text-sm transition-colors cursor-pointer ${
                                  selected ? 'bk-accent-bg' : 'bk-surface bk-text-secondary hover:bk-text-primary'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <textarea
                          rows={3}
                          disabled={isCompleted}
                          value={chosen}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                          placeholder="Tulis jawaban dan alasan berpikirmu di sini..."
                          className="w-full p-3 rounded-xl bk-surface text-sm bk-text-primary"
                        />
                      )}

                      {isCompleted && (
                        <div className="pt-3 border-t bk-border space-y-1.5 text-xs">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {isCorrectExact ? (
                              <span className="text-emerald-400 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Kunci: {q.correctAnswer}
                              </span>
                            ) : (
                              <span className="text-amber-300 inline-flex items-center gap-1">
                                <XCircle className="w-3.5 h-3.5" /> Kunci Referensi: {q.correctAnswer}
                              </span>
                            )}
                          </div>
                          <p className="bk-text-secondary leading-relaxed">
                            Pembahasan: {cleanReadableText(q.explanation)}
                          </p>
                          <p className="bk-text-muted">
                            Miskonsepsi umum: {cleanReadableText(q.commonMisconception)}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {activeQuiz.status === 'in_progress' && (
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() => void handleSubmitQuiz()}
                  className="w-full py-3 px-6 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {evaluating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {evaluating ? 'Menganalisis Pemahamanmu...' : 'Kumpulkan & Dapatkan Diagnosis AI'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
