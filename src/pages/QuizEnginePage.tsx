import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLoader } from '../components/BkuyLoader';
import { CleanChatText } from '../components/CleanChatText';
import { VisualConceptCanvas } from '../components/VisualConceptCanvas';
import { cleanReadableText } from '../lib/formatChatText';
import { inferVisualSceneFromTopic } from '../lib/visualCanvasRenderer';
import { readApiJson } from '../lib/api';
import {
  completeQuizRecord,
  deleteQuizRecord,
  formatFirestoreTime,
  saveAiMemory,
  saveQuizDraft,
} from '../lib/firestoreHelpers';
import { playLearningSound } from '../lib/sound';
import type { AiMemoryItem, KnowledgeDocument, QuizRecord } from '../types/belajarkuy';

interface QuizEnginePageProps {
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
  memories: AiMemoryItem[];
  selectedDocId?: string | null;
  selectedQuizId?: string | null;
  onSelectQuizId?: (id: string | null) => void;
}

type QuizViewMode = 'play' | 'create' | 'history';

const QUIZ_TYPES = [
  { id: 'topic', label: 'Latihan Topik', hint: 'Fokus menguasai satu materi' },
  { id: 'daily', label: 'Latihan Harian', hint: 'Cepat untuk pemanasan harian' },
  { id: 'practice_exam', label: 'Simulasi Ujian', hint: 'Campuran soal ala ulangan / SNBT' },
  { id: 'hots', label: 'Penalaran HOTS', hint: 'Melatih analisis & logika mendalam' },
  { id: 'essay', label: 'Isian & Uraian', hint: 'Menulis penjelasan dengan bahasamu sendiri' },
] as const;

const DIFFICULTIES: Array<{ id: 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS'; label: string }> = [
  { id: 'Mudah', label: 'Mudah' },
  { id: 'Sedang', label: 'Sedang' },
  { id: 'Sulit', label: 'Sulit' },
  { id: 'HOTS', label: 'HOTS' },
];

const QUESTION_COUNTS = [3, 5, 8, 10] as const;

const SUBJECT_OPTIONS = [
  'Otomatis (Sesuai Topik)',
  'IPS',
  'Sejarah',
  'Geografi',
  'Ekonomi',
  'Sosiologi',
  'PPKn',
  'IPA',
  'Biologi',
  'Fisika',
  'Kimia',
  'Matematika',
  'Bahasa Indonesia',
  'Bahasa Inggris',
] as const;

const QUICK_TOPICS = [
  { subject: 'IPS', topic: 'Interaksi Sosial & Lembaga Sosial' },
  { subject: 'Sejarah', topic: 'Proklamasi Kemerdekaan Indonesia' },
  { subject: 'Ekonomi', topic: 'Permintaan, Penawaran & Pasar' },
  { subject: 'Biologi', topic: 'Fotosintesis & Ekosistem' },
  { subject: 'Matematika', topic: 'Teorema Pythagoras' },
  { subject: 'Bahasa Indonesia', topic: 'Ide Pokok & Kalimat Efektif' },
];

function buildDocumentQuizContext(doc: KnowledgeDocument): string {
  const conceptLines = (doc.concepts || [])
    .map((c) => `- ${c.label}: ${c.definition}${c.formula ? ` (${c.formula})` : ''}`)
    .join('\n');
  return [
    `Judul Materi: ${doc.title}`,
    `Mata Pelajaran: ${doc.subject}`,
    `Ringkasan:\n${doc.summary}`,
    conceptLines ? `Konsep Kunci:\n${conceptLines}` : '',
    doc.sourceExcerpt ? `Kutipan Sumber Asli:\n${doc.sourceExcerpt}` : '',
    doc.deepExplanation ? `Pembahasan Materi:\n${doc.deepExplanation}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function QuizEnginePage({
  documents,
  quizzes,
  memories,
  selectedDocId,
  selectedQuizId,
  onSelectQuizId,
}: QuizEnginePageProps) {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const shouldReduceMotion = useReducedMotion();
  const animDuration = shouldReduceMotion ? 0 : 0.2;

  // Determine natural initial mode: if there's an active quiz, jump straight into taking/reviewing it
  const [viewMode, setViewMode] = useState<QuizViewMode>(() =>
    quizzes.length > 0 ? 'play' : 'create'
  );

  // Builder state — never default subject to Matematika so IPS/other topics are never misrouted
  const [sourceMode, setSourceMode] = useState<'topic' | 'document'>(() =>
    selectedDocId && documents.some((d) => d.id === selectedDocId) ? 'document' : 'topic'
  );
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [quizType, setQuizType] = useState<(typeof QUIZ_TYPES)[number]['id']>('topic');
  const [difficulty, setDifficulty] = useState<'Mudah' | 'Sedang' | 'Sulit' | 'HOTS'>('Sedang');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [docId, setDocId] = useState(() => selectedDocId || documents[0]?.id || '');
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Runner state (step-by-step focus)
  const [activeQuizId, setActiveQuizId] = useState<string | null>(() => selectedQuizId || null);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [evaluating, setEvaluating] = useState(false);
  const [confirmEarlySubmit, setConfirmEarlySubmit] = useState(false);
  const [confirmDeleteQuizId, setConfirmDeleteQuizId] = useState<string | null>(null);

  // Sync externally selected quiz (e.g., created directly from LearningCenter)
  useEffect(() => {
    if (selectedQuizId) {
      setActiveQuizId(selectedQuizId);
      setViewMode('play');
      setCurrentQuestionIdx(0);
      setAnswers({});
      setConfirmEarlySubmit(false);
    }
  }, [selectedQuizId]);

  // Keep docId valid & follow selectedDocId when documents change
  useEffect(() => {
    if (selectedDocId && documents.some((d) => d.id === selectedDocId)) {
      setDocId(selectedDocId);
    } else if (!docId && documents[0]) {
      setDocId(documents[0].id);
    }
  }, [selectedDocId, documents, docId]);

  const activeQuiz = quizzes.find((q) => q.id === activeQuizId) || quizzes[0] || null;

  // Keep question index within bounds when switching quizzes
  useEffect(() => {
    setCurrentQuestionIdx(0);
    setConfirmEarlySubmit(false);
    if (activeQuiz && activeQuiz.status === 'in_progress') {
      setAnswers((prev) => (Object.keys(prev).length > 0 ? prev : activeQuiz.answers || {}));
    }
  }, [activeQuiz?.id]);

  // If all quizzes get deleted, move cleanly to create view
  useEffect(() => {
    if (quizzes.length === 0 && viewMode === 'play') {
      setViewMode('create');
    }
  }, [quizzes.length, viewMode]);

  const handleGenerate = async (
    e?: React.FormEvent,
    override?: { topic: string; subject: string; documentId?: string }
  ) => {
    if (e) e.preventDefault();
    if (!firebaseUser) return;

    const chosenDoc = override
      ? override.documentId
        ? documents.find((d) => d.id === override.documentId)
        : undefined
      : sourceMode === 'document'
        ? documents.find((d) => d.id === docId)
        : undefined;

    if (!override && sourceMode === 'document' && !chosenDoc) {
      pushToast('Pilih Materi', 'Pilih salah satu dokumen materi terlebih dahulu.', 'error');
      return;
    }

    if (!override && sourceMode === 'topic' && !topic.trim() && !subject.trim()) {
      pushToast('Isi Topik Dulu', 'Ketik topik atau mata pelajaran yang ingin dibuatkan kuis.', 'error');
      return;
    }

    const effectiveTopic = override
      ? override.topic
      : chosenDoc
        ? chosenDoc.title
        : topic.trim() || `Latihan ${subject.trim()}`;

    const rawManualSubject = subject.trim();
    const isAutoManualSubject =
      !rawManualSubject || rawManualSubject.toLowerCase().startsWith('otomatis');

    const effectiveSubject = override
      ? override.subject
      : chosenDoc
        ? chosenDoc.subject
        : isAutoManualSubject
          ? 'Otomatis (Sesuai Topik)'
          : rawManualSubject;

    const storedSubject =
      effectiveSubject === 'Otomatis (Sesuai Topik)'
        ? effectiveTopic.split(/\s+/).slice(0, 3).join(' ')
        : effectiveSubject;

    setGenerating(true);
    try {
      const memCtx = memories
        .filter(
          (m) =>
            m.subject.toLowerCase() === storedSubject.toLowerCase() &&
            m.topic.toLowerCase().includes(effectiveTopic.toLowerCase().slice(0, 10))
        )
        .slice(0, 2)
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
          documentContext: chosenDoc ? buildDocumentQuizContext(chosenDoc) : undefined,
          memoryContext: memCtx || undefined,
        }),
      });
      const data = await readApiJson<{ questions: Parameters<typeof saveQuizDraft>[1]['questions'] }>(resp);

      const newId = await saveQuizDraft(firebaseUser.uid, {
        title: effectiveTopic,
        subject: storedSubject,
        quizType,
        difficulty,
        documentId: chosenDoc?.id,
        questions: data.questions,
      });

      setActiveQuizId(newId);
      onSelectQuizId?.(newId);
      setAnswers({});
      setCurrentQuestionIdx(0);
      setConfirmEarlySubmit(false);
      setTopic('');
      setViewMode('play');
      pushToast('Kuis Siap!', `${data.questions.length} soal sesuai materi siap dikerjakan.`, 'success');
    } catch (error) {
      pushToast('Gagal Membuat Kuis', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!firebaseUser || !activeQuiz) return;
    setEvaluating(true);
    setConfirmEarlySubmit(false);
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

  const handleDeleteQuiz = async (quizId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteQuizRecord(firebaseUser.uid, quizId);
      setConfirmDeleteQuizId(null);
      if (activeQuizId === quizId) {
        const nextQuiz = quizzes.find((q) => q.id !== quizId);
        setActiveQuizId(nextQuiz?.id || null);
      }
      pushToast('Kuis Dihapus', 'Riwayat kuis telah dihapus.', 'info');
    } catch (error) {
      pushToast('Gagal Menghapus', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    }
  };

  const selectedDoc = documents.find((d) => d.id === docId) || null;
  const totalQuestions = activeQuiz?.questions.length || 0;
  const answeredCount = activeQuiz
    ? activeQuiz.questions.filter((q) => (answers[q.id] || '').trim().length > 0).length
    : 0;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const currentQuestion =
    activeQuiz && activeQuiz.questions[currentQuestionIdx]
      ? activeQuiz.questions[currentQuestionIdx]
      : null;

  return (
    <div className="space-y-6">
      {/* Clean Top Bar with 3 Clear Modes */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
            <HelpCircle className="w-6 h-6 text-cyan-400" />
            Kuis &amp; Latihan Soal
          </h1>
          <p className="text-sm bk-text-secondary">
            {viewMode === 'play' && activeQuiz?.status === 'in_progress'
              ? 'Kerjakan soal satu per satu dengan tenang, lalu kumpulkan untuk melihat pembahasan.'
              : viewMode === 'play' && activeQuiz?.status === 'completed'
                ? 'Hasil evaluasi beserta pembahasan lengkap tiap soal.'
                : viewMode === 'history'
                  ? 'Pilih kuis yang belum selesai atau tinjau kembali hasil kuis sebelumnya.'
                  : 'Atur topik, tingkat kesulitan, dan jumlah soal sesuai kebutuhan belajarmu.'}
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bk-surface gap-1 self-start shrink-0">
          {activeQuiz && (
            <button
              type="button"
              onClick={() => setViewMode('play')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                viewMode === 'play' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              {activeQuiz.status === 'in_progress' ? 'Kerjakan Kuis' : 'Hasil Kuis'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode('create')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'create' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Kuis Baru
          </button>
          <button
            type="button"
            onClick={() => setViewMode('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'history' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat
            {quizzes.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono-tabular">
                {quizzes.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* MODE 1: CREATE NEW QUIZ (GUIDED & JARGON-FREE) */}
      <AnimatePresence mode="wait">
        {viewMode === 'create' && (
          <motion.section
            key="quiz-create"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: animDuration }}
            className="bk-surface rounded-3xl p-6 md:p-8 space-y-6"
          >
            {generating ? (
              <BkuyLoader
                variant="compact"
                steps={[
                  'Membaca topik & materi yang kamu pilih...',
                  `Menyusun ${questionCount} soal agar 100% sesuai materinya...`,
                  'Menyiapkan kunci jawaban & pembahasan langkah demi langkah...',
                  'Hampir selesai! Sebentar lagi kuis siap dikerjakan...',
                ]}
                subtitle={
                  sourceMode === 'document' && selectedDoc
                    ? `${selectedDoc.subject} · ${selectedDoc.title}`
                    : topic.trim() || subject.trim() || 'Menyiapkan Kuis'
                }
              />
            ) : (
            <form onSubmit={(e) => void handleGenerate(e)} className="space-y-6">
              {/* Step 1: Topic or Document */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-cyan-400">LANGKAH 1 · PILIH MATERI KUIS</div>
                    <h2 className="text-lg font-display font-bold bk-text-primary">
                      Mau latihan tentang topik apa?
                    </h2>
                  </div>

                  {documents.length > 0 && (
                    <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1">
                      <button
                        type="button"
                        onClick={() => setSourceMode('topic')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                          sourceMode === 'topic' ? 'bk-accent-bg' : 'bk-text-secondary'
                        }`}
                      >
                        Ketik Topik Sendiri
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceMode('document');
                          if (!docId && documents[0]) setDocId(documents[0].id);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                          sourceMode === 'document' ? 'bk-accent-bg' : 'bk-text-secondary'
                        }`}
                      >
                        Dari Dokumen Saya ({documents.length})
                      </button>
                    </div>
                  )}
                </div>

                {sourceMode === 'topic' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium bk-text-secondary mb-1.5">
                          Topik atau Bab yang Dipelajari
                        </label>
                        <input
                          type="text"
                          value={topic}
                          onChange={(e) => setTopic(e.target.value)}
                          placeholder="Misal: Interaksi Sosial, Kerajaan Majapahit, atau Pecahan"
                          className="w-full px-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium bk-text-secondary mb-1.5">
                          Mata Pelajaran (Opsional — otomatis deteksi dari topik)
                        </label>
                        <input
                          type="text"
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          placeholder="Kosongkan agar otomatis, atau tulis IPS / Sejarah / IPA / MTK"
                          className="w-full px-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="bk-text-muted mr-1">Pilih cepat mapel:</span>
                      {SUBJECT_OPTIONS.map((subj) => {
                        const isAuto = subj.startsWith('Otomatis');
                        const active = isAuto
                          ? !subject.trim() || subject.toLowerCase().startsWith('otomatis')
                          : subject.trim().toLowerCase() === subj.toLowerCase();
                        return (
                          <button
                            key={subj}
                            type="button"
                            onClick={() => setSubject(isAuto ? '' : subj)}
                            className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                              active
                                ? 'bk-accent-bg font-semibold'
                                : 'bk-surface-elevated bk-text-secondary hover:bk-text-primary'
                            }`}
                          >
                            {subj}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="bk-text-muted">Atau klik topik populer:</span>
                      {QUICK_TOPICS.map((preset) => (
                        <button
                          key={preset.topic}
                          type="button"
                          onClick={() => {
                            setSubject(preset.subject);
                            setTopic(preset.topic);
                          }}
                          className="px-3 py-1.5 rounded-lg bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {preset.subject}: {preset.topic}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setDocPickerOpen((v) => !v)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bk-surface-elevated text-left cursor-pointer hover:bg-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] text-cyan-400 font-medium">
                          {selectedDoc ? `${selectedDoc.subject} · Materi Terpilih` : 'Pilih Materi dari Vault'}
                        </div>
                        <div className="text-sm font-semibold bk-text-primary truncate">
                          {selectedDoc ? selectedDoc.title : 'Klik untuk memilih dokumen'}
                        </div>
                      </div>
                      <motion.span
                        animate={{ rotate: docPickerOpen ? 180 : 0 }}
                        transition={{ duration: animDuration }}
                      >
                        <ChevronDown className="w-4 h-4 bk-text-muted" />
                      </motion.span>
                    </button>

                    <AnimatePresence initial={false}>
                      {docPickerOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: animDuration }}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto p-1"
                        >
                          {documents.map((d) => {
                            const active = d.id === docId;
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => {
                                  setDocId(d.id);
                                  setDocPickerOpen(false);
                                }}
                                className={`p-3.5 rounded-xl text-left cursor-pointer border transition-colors ${
                                  active
                                    ? 'bk-surface-elevated border-cyan-400/60'
                                    : 'bk-surface-elevated border-transparent hover:border-white/15'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] bk-text-muted">
                                  <span>{d.subject}</span>
                                  {active && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                                </div>
                                <div className="text-xs font-semibold bk-text-primary line-clamp-1 mt-0.5">
                                  {d.title}
                                </div>
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>

              {/* Step 2: Difficulty, Format & Count */}
              <div className="pt-5 border-t bk-border space-y-5">
                <div>
                  <div className="text-xs font-semibold text-cyan-400">LANGKAH 2 · ATUR SOAL</div>
                  <h2 className="text-lg font-display font-bold bk-text-primary">
                    Sesuaikan tingkat kesulitan &amp; jumlah soal
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="text-xs font-medium bk-text-secondary">Tingkat Kesulitan</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {DIFFICULTIES.map((diff) => (
                        <button
                          key={diff.id}
                          type="button"
                          onClick={() => setDifficulty(diff.id)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                            difficulty === diff.id
                              ? 'bk-accent-bg'
                              : 'bk-surface-elevated bk-text-secondary hover:bk-text-primary'
                          }`}
                        >
                          {diff.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium bk-text-secondary">Jumlah Soal</div>
                    <div className="grid grid-cols-4 gap-2">
                      {QUESTION_COUNTS.map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setQuestionCount(cnt)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-semibold font-mono-tabular cursor-pointer whitespace-nowrap transition-colors ${
                            questionCount === cnt
                              ? 'bk-accent-bg'
                              : 'bk-surface-elevated bk-text-secondary hover:bk-text-primary'
                          }`}
                        >
                          {cnt} Soal
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium bk-text-secondary">Gaya Latihan</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {QUIZ_TYPES.map((qt) => {
                      const active = quizType === qt.id;
                      return (
                        <button
                          key={qt.id}
                          type="button"
                          onClick={() => setQuizType(qt.id)}
                          className={`p-3 rounded-xl text-left cursor-pointer border transition-colors ${
                            active
                              ? 'bk-accent-bg border-transparent'
                              : 'bk-surface-elevated bk-text-secondary border-transparent hover:border-white/15'
                          }`}
                        >
                          <div className="text-xs font-semibold">{qt.label}</div>
                          <div className={`text-[11px] mt-0.5 leading-snug ${active ? 'opacity-90' : 'bk-text-muted'}`}>
                            {qt.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t bk-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs bk-text-muted">
                  Setelah selesai mengerjakan, kamu langsung mendapat nilai, analisis letak keliru, dan pembahasan tiap soal.
                </p>
                <button
                  type="submit"
                  disabled={generating}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyiapkan Soal...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Mulai Buat Kuis →
                    </>
                  )}
                </button>
              </div>
            </form>
            )}
          </motion.section>
        )}

        {/* MODE 2: FOCUSED STEP-BY-STEP QUIZ RUNNER / RESULT */}
        {viewMode === 'play' && activeQuiz && (
          <motion.section
            key={`quiz-play-${activeQuiz.id}-${activeQuiz.status}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: animDuration }}
            className="space-y-6"
          >
            {generating ? (
              <BkuyLoader
                variant="card"
                steps={[
                  `Membaca ulang materi "${activeQuiz.title}"...`,
                  `Menyusun soal ${activeQuiz.subject} versi baru yang tetap sesuai materi...`,
                  'Menyiapkan kunci jawaban & pembahasan lengkap...',
                ]}
                subtitle={activeQuiz.subject}
              />
            ) : evaluating ? (
              <BkuyLoader
                variant="card"
                steps={[
                  'Memeriksa semua jawaban kamu satu per satu...',
                  'Menganalisis pemahaman konsep & bagian yang perlu diperkuat...',
                  'Menyiapkan skor, pembahasan lengkap & bonus XP...',
                ]}
                subtitle={activeQuiz.title}
              />
            ) : (
            <>
            {/* Active In-Progress Quiz: Guided 1-Question-at-a-Time UI */}
            {activeQuiz.status === 'in_progress' && currentQuestion && (
              <div className="bk-surface rounded-3xl p-6 md:p-8 space-y-6">
                {/* Quiz Header & Progress */}
                <div className="space-y-4 pb-5 border-b bk-border">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-cyan-400 font-medium">
                        {activeQuiz.subject} · Tingkat {activeQuiz.difficulty}
                      </div>
                      <h2 className="text-xl font-display font-bold bk-text-primary">{activeQuiz.title}</h2>
                    </div>

                    <div className="text-right">
                      <div className="text-sm font-display font-bold font-mono-tabular bk-text-primary">
                        Soal {currentQuestionIdx + 1} dari {totalQuestions}
                      </div>
                      <div className="text-xs bk-text-muted font-mono-tabular">
                        {answeredCount} dari {totalQuestions} dijawab
                      </div>
                    </div>
                  </div>

                  {/* Clean Progress Bar */}
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-300"
                      style={{ width: `${Math.round(((currentQuestionIdx + 1) / Math.max(1, totalQuestions)) * 100)}%` }}
                    />
                  </div>

                  {/* Numbered Question Navigator */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs bk-text-muted mr-1">Loncat ke soal:</span>
                    {activeQuiz.questions.map((q, idx) => {
                      const isCurrent = idx === currentQuestionIdx;
                      const isAnswered = (answers[q.id] || '').trim().length > 0;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            setCurrentQuestionIdx(idx);
                            setConfirmEarlySubmit(false);
                          }}
                          className={`w-9 h-9 rounded-xl text-xs font-mono-tabular font-semibold cursor-pointer transition-colors border ${
                            isCurrent
                              ? 'bk-accent-bg border-cyan-300'
                              : isAnswered
                                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                                : 'bk-surface-elevated bk-text-secondary border-transparent hover:border-white/20'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Focused Active Question Card */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentQuestion.id}
                    initial={{ opacity: 0, x: shouldReduceMotion ? 0 : 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: shouldReduceMotion ? 0 : -12 }}
                    transition={{ duration: animDuration }}
                    className="space-y-5"
                  >
                    <div className="space-y-3">
                      <div className="text-xs bk-text-muted">
                        Pertanyaan Nomor {currentQuestionIdx + 1} · {currentQuestion.competency}
                      </div>
                      <VisualConceptCanvas
                        compact
                        scenes={[inferVisualSceneFromTopic(currentQuestion.prompt, activeQuiz.subject)]}
                        title="Visualisasi Soal Kuis"
                      />
                      <p className="text-base sm:text-lg font-medium bk-text-primary leading-relaxed">
                        {cleanReadableText(currentQuestion.prompt)}
                      </p>
                    </div>

                    {currentQuestion.options && currentQuestion.options.length > 0 ? (
                      <div className="space-y-2.5">
                        {currentQuestion.options.map((opt, oIdx) => {
                          const selected = answers[currentQuestion.id] === opt;
                          const letter = String.fromCharCode(65 + oIdx);
                          return (
                            <button
                              key={`${currentQuestion.id}-${oIdx}`}
                              type="button"
                              onClick={() => {
                                setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opt }));
                                setConfirmEarlySubmit(false);
                              }}
                              className={`w-full text-left px-4 py-3.5 rounded-2xl text-sm transition-colors cursor-pointer flex items-center gap-3.5 border min-h-[52px] ${
                                selected
                                  ? 'bk-accent-bg border-cyan-300/60'
                                  : 'bk-surface-elevated bk-text-primary border-transparent hover:border-white/20'
                              }`}
                            >
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono-tabular font-bold shrink-0 ${
                                  selected ? 'bg-white/20 text-white' : 'bk-surface text-cyan-400'
                                }`}
                              >
                                {letter}
                              </span>
                              <span className="flex-1 leading-relaxed">{cleanReadableText(opt)}</span>
                              {selected && <Check className="w-4 h-4 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <textarea
                          rows={4}
                          value={answers[currentQuestion.id] || ''}
                          onChange={(e) => {
                            setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }));
                            setConfirmEarlySubmit(false);
                          }}
                          placeholder="Tulis jawaban dan alasan berpikirmu dengan bahasamu sendiri..."
                          className="w-full p-4 rounded-2xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="text-[11px] bk-text-muted">
                          AI akan menilai pemahaman makna jawabanmu, tidak harus persis kata per kata.
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Early submit confirmation if unanswered questions remain */}
                {confirmEarlySubmit && unansweredCount > 0 && (
                  <div className="rounded-2xl p-4 bg-amber-500/10 border border-amber-400/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-200">
                      Masih ada <strong>{unansweredCount} soal</strong> yang belum dijawab. Yakin mau langsung kumpulkan?
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const firstMissing = activeQuiz.questions.findIndex(
                            (q) => !(answers[q.id] || '').trim()
                          );
                          if (firstMissing !== -1) setCurrentQuestionIdx(firstMissing);
                          setConfirmEarlySubmit(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bk-surface text-xs font-medium bk-text-primary cursor-pointer"
                      >
                        Lengkapi Soal Kosong
                      </button>
                      <button
                        type="button"
                        disabled={evaluating}
                        onClick={() => void handleSubmitQuiz()}
                        className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Tetap Kumpulkan
                      </button>
                    </div>
                  </div>
                )}

                {/* Step Navigation Footer */}
                <div className="pt-5 border-t bk-border flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={currentQuestionIdx === 0}
                    onClick={() => setCurrentQuestionIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Sebelumnya
                  </button>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {currentQuestionIdx < totalQuestions - 1 && (
                      <button
                        type="button"
                        onClick={() => setCurrentQuestionIdx((i) => Math.min(totalQuestions - 1, i + 1))}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Soal Berikutnya
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}

                    {(currentQuestionIdx === totalQuestions - 1 || answeredCount === totalQuestions) && (
                      <button
                        type="button"
                        disabled={evaluating}
                        onClick={() => {
                          if (unansweredCount > 0) {
                            setConfirmEarlySubmit(true);
                          } else {
                            void handleSubmitQuiz();
                          }
                        }}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {evaluating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                        {evaluating ? 'Mengevaluasi Jawaban...' : 'Kumpulkan & Lihat Hasil'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Completed Quiz Results & Clear Breakdown */}
            {activeQuiz.status === 'completed' && (
              <div className="space-y-6">
                {/* Result Summary Card */}
                <div className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b bk-border">
                    <div className="space-y-1">
                      <div className="text-xs text-cyan-400 font-medium">
                        {activeQuiz.subject} · {activeQuiz.difficulty} · Selesai {formatFirestoreTime(activeQuiz.completedAt || activeQuiz.createdAt)}
                      </div>
                      <h2 className="text-2xl font-display font-bold bk-text-primary">{activeQuiz.title}</h2>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="bk-surface-elevated rounded-2xl px-5 py-3 flex items-center gap-3">
                        <Award className="w-7 h-7 text-cyan-400 shrink-0" />
                        <div>
                          <div className="text-2xl font-display font-bold font-mono-tabular text-cyan-400">
                            {activeQuiz.score ?? 0}%
                          </div>
                          <div className="text-xs bk-text-muted">
                            {activeQuiz.correctCount ?? 0} dari {activeQuiz.totalQuestions ?? totalQuestions} benar
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {activeQuiz.diagnosticFeedback && (
                    <div className="bk-surface-elevated rounded-2xl p-5 space-y-2.5">
                      <div className="text-sm font-display font-bold text-cyan-300">
                        Evaluasi &amp; Saran Belajar AI
                      </div>
                      <CleanChatText text={activeQuiz.diagnosticFeedback} className="text-sm bk-text-secondary" />
                      {activeQuiz.weakConcepts && activeQuiz.weakConcepts.length > 0 && (
                        <div className="pt-2 border-t bk-border text-xs text-amber-300">
                          Topik yang masih perlu dilatih: {activeQuiz.weakConcepts.join(' · ')}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() =>
                        void handleGenerate(undefined, {
                          topic: activeQuiz.title.replace(/^Kuis:\s*/i, ''),
                          subject: activeQuiz.subject,
                          documentId: activeQuiz.documentId,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                      {generating ? 'Membuat Variasi Baru...' : 'Latihan Ulang (Soal Baru)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('create')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer hover:bg-white/10 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Buat Kuis Topik Lain
                    </button>
                  </div>
                </div>

                {/* Per-Question Breakdown */}
                <div className="space-y-4">
                  <h3 className="text-base font-display font-bold bk-text-primary">
                    Pembahasan Tiap Soal ({totalQuestions})
                  </h3>

                  {activeQuiz.questions.map((q, idx) => {
                    const userAns = (activeQuiz.answers?.[q.id] || '').trim();
                    const isCorrect =
                      userAns.length > 0 &&
                      userAns.toLowerCase() === q.correctAnswer.trim().toLowerCase();

                    return (
                      <div key={q.id} className="bk-surface rounded-2xl p-5 md:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium bk-text-muted">
                            Soal {idx + 1} · {q.competency}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                              isCorrect ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {isCorrect ? (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                Jawaban Tepat
                              </>
                            ) : (
                              <>
                                <XCircle className="w-4 h-4" />
                                {userAns ? 'Perlu Diperbaiki' : 'Tidak Dijawab'}
                              </>
                            )}
                          </span>
                        </div>

                        <p className="text-sm sm:text-base font-medium bk-text-primary leading-relaxed">
                          {cleanReadableText(q.prompt)}
                        </p>

                        {q.options && q.options.length > 0 ? (
                          <div className="space-y-2">
                            {q.options.map((opt, oIdx) => {
                              const isKey = opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                              const isPicked = opt.trim().toLowerCase() === userAns.toLowerCase();
                              const letter = String.fromCharCode(65 + oIdx);
                              return (
                                <div
                                  key={oIdx}
                                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-3 border ${
                                    isKey
                                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                                      : isPicked
                                        ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                                        : 'bk-surface-elevated border-transparent bk-text-secondary'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className="font-mono-tabular font-bold">{letter}.</span>
                                    <span>{cleanReadableText(opt)}</span>
                                  </div>
                                  <span className="text-[11px] font-semibold shrink-0">
                                    {isKey ? 'Kunci Benar' : isPicked ? 'Pilihanmu' : ''}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="space-y-2 text-xs">
                            <div className="bk-surface-elevated rounded-xl p-3">
                              <span className="bk-text-muted">Jawabanmu: </span>
                              <span className="bk-text-primary">{userAns || '(Kosong)'}</span>
                            </div>
                            <div className="bg-emerald-500/10 border border-emerald-400/30 rounded-xl p-3 text-emerald-200">
                              <span className="font-semibold">Kunci Referensi: </span>
                              {cleanReadableText(q.correctAnswer)}
                            </div>
                          </div>
                        )}

                        <div className="pt-3 border-t bk-border space-y-1.5 text-xs">
                          <div className="bk-text-primary leading-relaxed">
                            <span className="font-semibold text-cyan-400">Pembahasan: </span>
                            {cleanReadableText(q.explanation)}
                          </div>
                          {q.commonMisconception && (
                            <div className="bk-text-muted">
                              <span className="font-semibold">Catatan agar tidak keliru: </span>
                              {cleanReadableText(q.commonMisconception)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            </>
            )}
          </motion.section>
        )}

        {/* MODE 3: QUIZ HISTORY LIST (ANIMATED) */}
        {viewMode === 'history' && (
          <motion.section
            key="quiz-history"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: animDuration }}
            className="space-y-4"
          >
            {quizzes.length === 0 ? (
              <div className="bk-surface rounded-3xl p-10 text-center space-y-3">
                <HelpCircle className="w-9 h-9 text-cyan-400 mx-auto" />
                <h2 className="text-lg font-display font-bold bk-text-primary">Belum Ada Riwayat Kuis</h2>
                <p className="text-xs bk-text-secondary max-w-md mx-auto">
                  Buat kuis pertamamu untuk menguji pemahaman dan melatih soal secara bertahap.
                </p>
                <button
                  type="button"
                  onClick={() => setViewMode('create')}
                  className="px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
                >
                  + Buat Kuis Pertama
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout">
                  {quizzes.map((q, idx) => {
                    const isActive = activeQuiz?.id === q.id;
                    const isDone = q.status === 'completed';
                    return (
                      <motion.div
                        key={q.id}
                        layout="position"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{
                          duration: animDuration,
                          delay: shouldReduceMotion ? 0 : Math.min(idx * 0.03, 0.24),
                        }}
                        whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                        className={`bk-surface rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
                          isActive ? 'border-cyan-400/50' : 'border-transparent'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="bk-text-muted truncate">
                              {q.subject} · {q.difficulty}
                            </span>
                            <span
                              className={`font-mono-tabular font-semibold shrink-0 ${
                                isDone ? 'text-cyan-400' : 'text-amber-300'
                              }`}
                            >
                              {isDone ? `${q.score ?? 0}%` : 'Belum Selesai'}
                            </span>
                          </div>
                          <h3 className="text-base font-display font-bold bk-text-primary line-clamp-2">
                            {q.title}
                          </h3>
                          <div className="text-[11px] bk-text-muted">
                            {q.questions.length} soal · {formatFirestoreTime(q.createdAt)}
                          </div>
                        </div>

                        <div className="pt-3 border-t bk-border flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveQuizId(q.id);
                              setAnswers(q.answers || {});
                              setCurrentQuestionIdx(0);
                              setViewMode('play');
                            }}
                            className="px-3.5 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {isDone ? 'Lihat Pembahasan' : 'Lanjutkan Kuis'}
                          </button>

                          {confirmDeleteQuizId === q.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteQuiz(q.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQuizId(null)}
                                className="px-2 py-1 rounded-lg bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Hapus kuis ${q.title}`}
                              onClick={() => setConfirmDeleteQuizId(q.id)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
