import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  NotebookPen,
  Quote,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CleanChatText } from '../components/CleanChatText';
import { readApiJson } from '../lib/api';
import {
  saveProcessedDocumentToVault,
  saveUserNote,
  saveQuizDraft,
  formatFirestoreTime,
} from '../lib/firestoreHelpers';
import type {
  AppRoute,
  KnowledgeDocument,
  TutorPersonaId,
  UserNote,
} from '../types/belajarkuy';

interface LearningCenterProps {
  documents: KnowledgeDocument[];
  notes: UserNote[];
  selectedDocId: string | null;
  onSelectDocId: (id: string | null) => void;
  onNavigate: (route: AppRoute) => void;
}

type WorkspaceTab =
  | 'ringkasan'
  | 'pembahasan'
  | 'tanya-ai'
  | 'kuis'
  | 'flashcards'
  | 'mindmap'
  | 'catatan'
  | 'referensi';

const PIPELINE_STEPS = [
  'Membaca dokumen & ekstraksi OCR...',
  'Mengidentifikasi topik utama & jenjang...',
  'Memahami struktur materi & konsep...',
  'Menyusun ringkasan & pembahasan mendalam...',
  'Menyiapkan flashcards & mind map...',
  'Menyimpan pengetahuan ke Knowledge Vault...',
];

export function LearningCenter({
  documents,
  notes,
  selectedDocId,
  onSelectDocId,
  onNavigate,
}: LearningCenterProps) {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const [inputMode, setInputMode] = useState<'upload' | 'paste' | 'topic'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [topicInput, setTopicInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [pipelineIndex, setPipelineIndex] = useState(0);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('ringkasan');
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [flashcardFlipped, setFlashcardFlipped] = useState(false);

  // Tanya AI inside workspace
  const [docPersona, setDocPersona] = useState<TutorPersonaId>('bu_elina');
  const [docChatInput, setDocChatInput] = useState('');
  const [docChatHistory, setDocChatHistory] = useState<Array<{ sender: 'user' | 'ai'; content: string }>>([]);
  const [docChatLoading, setDocChatLoading] = useState(false);

  // Personal notes
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  const activeDoc = documents.find((d) => d.id === selectedDocId) || documents[0] || null;

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => {
      setPipelineIndex((idx) => (idx < PIPELINE_STEPS.length - 1 ? idx + 1 : idx));
    }, 1700);
    return () => clearInterval(timer);
  }, [processing]);

  useEffect(() => {
    setFlashcardIndex(0);
    setFlashcardFlipped(false);
    setDocChatHistory([]);
  }, [activeDoc?.id]);

  const handleProcessMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    if (inputMode === 'upload' && !file) {
      pushToast('Pilih File', 'Pilih dokumen atau gambar catatan terlebih dahulu.', 'error');
      return;
    }
    if (inputMode === 'paste' && !textContent.trim()) {
      pushToast('Teks Kosong', 'Tempelkan materi belajar atau pertanyaan terlebih dahulu.', 'error');
      return;
    }
    if (inputMode === 'topic' && !topicInput.trim()) {
      pushToast('Topik Kosong', 'Masukkan topik yang ingin kamu pelajari.', 'error');
      return;
    }

    setProcessing(true);
    setPipelineIndex(0);

    try {
      const formData = new FormData();
      formData.append('educationLevel', profile?.educationLevel || 'Umum');
      if (inputMode === 'upload' && file) {
        formData.append('file', file);
      } else if (inputMode === 'paste') {
        formData.append('textContent', textContent.trim());
      } else {
        formData.append('topic', topicInput.trim());
      }

      const resp = await authorizedFetch('/api/ai/process-document', {
        method: 'POST',
        body: formData,
      });

      const data = await readApiJson<{
        title?: string;
        subject?: string;
        educationLevel?: string;
        language?: string;
        sourceType?: KnowledgeDocument['sourceType'];
        fileName?: string;
        fileSize?: number;
        summary?: string;
        deepExplanation?: string;
        sourceExcerpt?: string;
        learningObjectives?: string[];
        concepts?: KnowledgeDocument['concepts'];
        tags?: string[];
        flashcards?: KnowledgeDocument['flashcards'];
        mindMap?: KnowledgeDocument['mindMap'];
        references?: KnowledgeDocument['references'];
      }>(resp);

      const newDocId = await saveProcessedDocumentToVault(firebaseUser.uid, {
        title: data.title || 'Materi Belajar Baru',
        subject: data.subject || 'Umum',
        educationLevel: data.educationLevel || profile?.educationLevel || 'Umum',
        language: data.language || 'Indonesia',
        sourceType: data.sourceType || 'text',
        fileName: data.fileName || 'Materi',
        fileSize: data.fileSize || 0,
        summary: data.summary || 'Ringkasan materi belajar telah diproses.',
        deepExplanation: data.deepExplanation || '',
        sourceExcerpt: data.sourceExcerpt || '',
        learningObjectives: data.learningObjectives || [],
        concepts: data.concepts || [],
        tags: data.tags || [],
        flashcards: data.flashcards || [],
        mindMap: data.mindMap || { center: data.title || 'Topik', branches: [] },
        references: data.references || [],
      });

      onSelectDocId(newDocId);
      setActiveTab('ringkasan');
      setFile(null);
      setTextContent('');
      setTopicInput('');

      await awardLearningActivity({
        xpDelta: 75,
        studyMinutesDelta: 15,
        documentsDelta: 1,
        badgeId: 'knowledge_seeker',
        reason: `Materi "${data.title}" tersimpan ke Knowledge Vault`,
      });
    } catch (error) {
      pushToast('Pemrosesan Gagal', error instanceof Error ? error.message : 'Gagal memproses materi.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleAskDocAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || !docChatInput.trim()) return;
    const question = docChatInput.trim();
    setDocChatInput('');
    const nextHist = [...docChatHistory, { sender: 'user' as const, content: question }];
    setDocChatHistory(nextHist);
    setDocChatLoading(true);

    try {
      const resp = await authorizedFetch('/api/ai/tutor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persona: docPersona,
          mode: 'step_by_step',
          roomFeature: 'tutor',
          message: question,
          history: docChatHistory,
          educationLevel: profile?.educationLevel,
          documentContext: `Judul: ${activeDoc.title}\nRingkasan: ${activeDoc.summary}\nSumber: ${activeDoc.sourceExcerpt || ''}\nPembahasan: ${activeDoc.deepExplanation || ''}`,
        }),
      });
      const data = await readApiJson<{ reply: string }>(resp);
      setDocChatHistory([...nextHist, { sender: 'ai', content: data.reply }]);
    } catch (error) {
      pushToast('Tutor AI Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setDocChatLoading(false);
    }
  };

  const handleCreateQuizFromDoc = async () => {
    if (!activeDoc || !firebaseUser) return;
    setGeneratingQuiz(true);
    try {
      const resp = await authorizedFetch('/api/ai/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeDoc.subject,
          topic: activeDoc.title,
          quizType: 'topic',
          difficulty: 'Sedang',
          questionCount: 5,
          educationLevel: profile?.educationLevel,
          documentContext: `${activeDoc.summary}\n\n${activeDoc.deepExplanation || ''}`,
        }),
      });
      const data = await readApiJson<{ questions: Parameters<typeof saveQuizDraft>[1]['questions'] }>(resp);

      await saveQuizDraft(firebaseUser.uid, {
        title: `Kuis: ${activeDoc.title}`,
        subject: activeDoc.subject,
        quizType: 'topic',
        difficulty: 'Sedang',
        documentId: activeDoc.id,
        questions: data.questions,
      });

      pushToast('Kuis Siap!', '5 soal adaptif telah dibuat dari materi ini.', 'success');
      onNavigate('kuis');
    } catch (error) {
      pushToast('Gagal Membuat Kuis', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !noteTitle.trim() || !noteBody.trim()) return;
    setSavingNote(true);
    try {
      await saveUserNote(firebaseUser.uid, {
        title: noteTitle.trim(),
        content: noteBody.trim(),
        documentId: activeDoc?.id,
      });
      setNoteTitle('');
      setNoteBody('');
      pushToast('Catatan Tersimpan', 'Catatan pribadimu berhasil disimpan.', 'success');
    } catch (error) {
      pushToast('Gagal Menyimpan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const docNotes = notes.filter((n) => !activeDoc || !n.documentId || n.documentId === activeDoc.id);
  const flashcards = activeDoc?.flashcards || [];

  return (
    <div className="space-y-8">
      {/* Upload & Processing Pipeline */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold bk-text-primary">Pusat Belajar & Pemrosesan Materi</h1>
            <p className="text-sm bk-text-secondary">
              Unggah PDF, DOCX, PPTX, XLSX, TXT/MD/CSV, foto catatan/soal (OCR), tempel teks, atau masukkan topik.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1 shrink-0">
            {[
              { id: 'upload', label: 'Unggah File' },
              { id: 'paste', label: 'Tempel Teks' },
              { id: 'topic', label: 'Topik Manual' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInputMode(tab.id as 'upload' | 'paste' | 'topic')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  inputMode === tab.id ? 'bk-accent-bg' : 'bk-text-secondary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleProcessMaterial} className="space-y-4">
          {inputMode === 'upload' && (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingOver(true);
              }}
              onDragLeave={() => setDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingOver(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) setFile(dropped);
              }}
              className={`block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
                draggingOver ? 'border-cyan-400 bg-cyan-500/10' : 'bk-border hover:bg-white/5'
              }`}
            >
              <input
                type="file"
                accept=".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.txt,.csv,.md,.jpg,.jpeg,.png,.webp,.heic,.heif"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <Upload className="w-8 h-8 text-cyan-400 mx-auto mb-3" />
              <div className="text-sm font-semibold bk-text-primary">
                {file
                  ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`
                  : 'Klik atau seret dokumen / foto catatan & soal ke sini'}
              </div>
              <div className="text-xs bk-text-muted mt-1">
                Maksimal 10 MB · Mendukung PDF, DOCX, PPTX, XLSX, TXT, CSV, MD, PNG, JPG, WEBP, HEIC
              </div>
            </label>
          )}

          {inputMode === 'paste' && (
            <textarea
              rows={6}
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder="Tempelkan ringkasan kuliah, bab buku, soal cerita, atau catatan belajarmu di sini..."
              className="w-full p-4 rounded-2xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          )}

          {inputMode === 'topic' && (
            <div className="space-y-3">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Contoh: Teorema Pythagoras untuk SMP, Hukum Newton, atau Metodologi Penelitian Kualitatif"
                className="w-full px-4 py-3.5 rounded-2xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="bk-text-muted">Topik Populer Anak Indonesia:</span>
                {[
                  'Pecahan & FPB KPK (SD)',
                  'Teorema Pythagoras (SMP)',
                  'Hukum Newton & Gerak (SMA)',
                  'Penalaran Umum & Literasi SNBT',
                  'Metodologi Penelitian & Skripsi',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTopicInput(preset)}
                    className="px-2.5 py-1 rounded-lg bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {processing ? (
            <div className="bk-surface-elevated rounded-2xl p-5 flex items-center gap-4">
              <Loader2 className="w-5 h-5 text-cyan-400 animate-spin shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="text-sm font-semibold bk-text-primary">{PIPELINE_STEPS[pipelineIndex]}</div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-500"
                    style={{ width: `${((pipelineIndex + 1) / PIPELINE_STEPS.length) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Proses dengan AI Learning Brain
            </button>
          )}
        </form>
      </section>

      {/* Workspace */}
      {activeDoc ? (
        <section className="space-y-5">
          {/* Active Document Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-cyan-400 font-medium">
                {activeDoc.subject} · {activeDoc.educationLevel || 'Umum'} · {formatFirestoreTime(activeDoc.createdAt)}
              </p>
              <h2 className="text-2xl font-display font-bold bk-text-primary">{activeDoc.title}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {documents.length > 1 && (
                <select
                  aria-label="Pilih dokumen aktif"
                  value={activeDoc.id}
                  onChange={(e) => onSelectDocId(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bk-surface text-xs font-medium bk-text-primary"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.subject})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => onNavigate('ai-tutor')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                Lanjut ke AI Tutor
              </button>
            </div>
          </div>

          {/* 8 Workspace Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'ringkasan', label: 'A. Ringkasan', icon: FileText },
              { id: 'pembahasan', label: 'B. Pembahasan', icon: BookOpen },
              { id: 'tanya-ai', label: 'C. Tanya AI', icon: Bot },
              { id: 'kuis', label: 'D. Kuis', icon: HelpCircle },
              { id: 'flashcards', label: 'E. Flashcards', icon: Layers },
              { id: 'mindmap', label: 'F. Mind Map', icon: Sparkles },
              { id: 'catatan', label: 'G. Catatan', icon: NotebookPen },
              { id: 'referensi', label: 'H. Referensi', icon: Quote },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as WorkspaceTab)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active ? 'bk-accent-bg' : 'bk-surface bk-text-secondary hover:bk-text-primary'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab Panels */}
          <div className="bk-surface rounded-3xl p-6 md:p-8">
            {activeTab === 'ringkasan' && (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h3 className="text-lg font-display font-bold bk-text-primary">Ringkasan Materi</h3>
                  <CleanChatText text={activeDoc.summary} className="text-sm bk-text-secondary" />
                </div>

                {activeDoc.learningObjectives && activeDoc.learningObjectives.length > 0 && (
                  <div className="bk-surface-elevated rounded-2xl p-5 space-y-2">
                    <h4 className="text-sm font-semibold bk-text-primary">Tujuan Pembelajaran</h4>
                    <ul className="list-disc pl-5 space-y-1.5 text-sm bk-text-secondary">
                      {activeDoc.learningObjectives.map((obj, idx) => (
                        <li key={idx}>{obj}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeDoc.tags && activeDoc.tags.length > 0 && (
                  <div className="text-xs bk-text-muted">
                    Topik terkait: {activeDoc.tags.join(' · ')}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'pembahasan' && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-display font-bold bk-text-primary mb-2">Pembahasan Mendalam</h3>
                  <p className="text-xs text-cyan-400 mb-4">
                    Penjelasan AI disusun bertahap berdasarkan materi sumber agar konsep mudah dipahami.
                  </p>
                  <CleanChatText
                    text={activeDoc.deepExplanation || activeDoc.summary}
                    className="text-sm bk-text-secondary"
                  />
                </div>

                {activeDoc.concepts && activeDoc.concepts.length > 0 && (
                  <div className="space-y-3 pt-4 border-t bk-border">
                    <h4 className="text-base font-display font-bold bk-text-primary">Konsep, Istilah & Rumus Kunci</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeDoc.concepts.map((c, idx) => (
                        <div key={idx} className="bk-surface-elevated rounded-2xl p-4 space-y-1.5">
                          <div className="font-semibold text-sm bk-text-primary">{c.label}</div>
                          <p className="text-xs bk-text-secondary leading-relaxed">{c.definition}</p>
                          {c.formula && (
                            <div className="font-mono-tabular text-xs text-cyan-300 bg-black/25 rounded-lg px-2.5 py-1.5 mt-1">
                              {c.formula}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'tanya-ai' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-display font-bold bk-text-primary">Tanya AI Tentang Materi Ini</h3>
                    <p className="text-xs bk-text-muted">Konteks dokumen aktif otomatis terbaca oleh tutor.</p>
                  </div>
                  <div className="inline-flex p-1 rounded-xl bk-surface-elevated gap-1">
                    <button
                      type="button"
                      onClick={() => setDocPersona('bu_elina')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        docPersona === 'bu_elina' ? 'bk-accent-bg' : 'bk-text-secondary'
                      }`}
                    >
                      Bu Elina
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocPersona('kak_handi')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        docPersona === 'kak_handi' ? 'bk-accent-bg' : 'bk-text-secondary'
                      }`}
                    >
                      Kak Handi
                    </button>
                  </div>
                </div>

                <div className="bk-surface-elevated rounded-2xl p-4 h-80 overflow-y-auto space-y-3">
                  {docChatHistory.length === 0 ? (
                    <p className="text-xs bk-text-muted text-center py-12">
                      Tanyakan bagian yang masih membingungkan dari "{activeDoc.title}" kepada {docPersona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi'}.
                    </p>
                  ) : (
                    docChatHistory.map((m, i) => (
                      <div key={i} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            m.sender === 'user' ? 'bk-accent-bg whitespace-pre-line' : 'bk-surface bk-text-primary'
                          }`}
                        >
                          {m.sender === 'user' ? m.content : <CleanChatText text={m.content} />}
                        </div>
                      </div>
                    ))
                  )}
                  {docChatLoading && (
                    <div className="text-xs bk-text-muted flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mengetik penjelasan...
                    </div>
                  )}
                </div>

                <form onSubmit={handleAskDocAi} className="flex gap-2">
                  <input
                    type="text"
                    value={docChatInput}
                    onChange={(e) => setDocChatInput(e.target.value)}
                    placeholder="Tulis pertanyaanmu tentang materi ini..."
                    className="flex-1 px-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={docChatLoading}
                    className="px-4 py-2.5 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    Kirim
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'kuis' && (
              <div className="py-8 text-center space-y-4 max-w-lg mx-auto">
                <HelpCircle className="w-10 h-10 text-cyan-400 mx-auto" />
                <h3 className="text-xl font-display font-bold bk-text-primary">Buat Kuis dari "{activeDoc.title}"</h3>
                <p className="text-sm bk-text-secondary">
                  AI Question Generator akan membuat 5 soal variatif lengkap dengan indikator kompetensi, kunci jawaban, pembahasan, dan analisis miskonsepsi.
                </p>
                <button
                  type="button"
                  disabled={generatingQuiz}
                  onClick={() => void handleCreateQuizFromDoc()}
                  className="px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {generatingQuiz ? 'Menyusun Soal Adaptif...' : 'Generate Kuis Sekarang'}
                </button>
              </div>
            )}

            {activeTab === 'flashcards' && (
              <div className="space-y-5 max-w-xl mx-auto text-center">
                {flashcards.length === 0 ? (
                  <p className="text-sm bk-text-muted py-8">Belum ada flashcards pada dokumen ini.</p>
                ) : (
                  <>
                    <div className="text-xs font-mono-tabular bk-text-muted">
                      Kartu {flashcardIndex + 1} dari {flashcards.length} · Klik kartu untuk membalik
                    </div>
                    <button
                      type="button"
                      onClick={() => setFlashcardFlipped((f) => !f)}
                      className="w-full min-h-[220px] bk-surface-elevated rounded-3xl p-8 flex flex-col items-center justify-center gap-3 cursor-pointer transition-transform hover:scale-[1.01]"
                    >
                      <span className="text-xs text-cyan-400 font-medium">
                        {flashcardFlipped ? 'Jawaban / Penjelasan' : 'Pertanyaan / Konsep'}
                      </span>
                      <p className="text-lg font-display font-semibold bk-text-primary leading-relaxed">
                        {flashcardFlipped
                          ? flashcards[flashcardIndex].back
                          : flashcards[flashcardIndex].front}
                      </p>
                    </button>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFlashcardIndex((i) => (i - 1 + flashcards.length) % flashcards.length);
                          setFlashcardFlipped(false);
                        }}
                        className="p-2.5 rounded-xl bk-surface-elevated cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFlashcardIndex((i) => (i + 1) % flashcards.length);
                          setFlashcardFlipped(false);
                        }}
                        className="p-2.5 rounded-xl bk-surface-elevated cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'mindmap' && (
              <div className="space-y-6">
                <div className="text-center">
                  <div className="inline-block px-6 py-3 rounded-2xl bk-accent-bg font-display font-bold text-base">
                    {activeDoc.mindMap?.center || activeDoc.title}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(activeDoc.mindMap?.branches || []).map((branch, idx) => (
                    <div key={idx} className="bk-surface-elevated rounded-2xl p-4 space-y-2.5">
                      <div className="text-sm font-semibold text-cyan-300">{branch.title}</div>
                      <ul className="space-y-1.5 text-xs bk-text-secondary list-disc pl-4">
                        {branch.children.map((ch, cIdx) => (
                          <li key={cIdx}>{ch}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'catatan' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form onSubmit={handleSaveNote} className="space-y-3">
                  <h3 className="text-base font-display font-bold bk-text-primary">Tambah Catatan Pribadi</h3>
                  <input
                    type="text"
                    required
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Judul catatan..."
                    className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                  />
                  <textarea
                    rows={5}
                    required
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Tulis poin penting dengan bahasamu sendiri..."
                    className="w-full p-3.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                  />
                  <button
                    type="submit"
                    disabled={savingNote}
                    className="px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingNote ? 'Menyimpan...' : 'Simpan Catatan'}
                  </button>
                </form>

                <div className="space-y-3">
                  <h3 className="text-base font-display font-bold bk-text-primary">Daftar Catatan</h3>
                  {docNotes.length === 0 ? (
                    <p className="text-xs bk-text-muted">Belum ada catatan pribadi.</p>
                  ) : (
                    docNotes.map((n) => (
                      <div key={n.id} className="bk-surface-elevated rounded-xl p-4 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold bk-text-primary">{n.title}</span>
                          <span className="text-[11px] bk-text-muted">{formatFirestoreTime(n.createdAt)}</span>
                        </div>
                        <p className="text-xs bk-text-secondary whitespace-pre-line">{n.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'referensi' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-display font-bold bk-text-primary">Referensi & Kutipan Sumber Asli</h3>
                  <p className="text-xs bk-text-muted">
                    Bagian di bawah ini diambil langsung dari materi sumber yang diunggah, terpisah dari elaborasi AI.
                  </p>
                </div>
                {activeDoc.references && activeDoc.references.length > 0 ? (
                  <div className="space-y-3">
                    {activeDoc.references.map((ref, idx) => (
                      <div key={idx} className="bk-surface-elevated rounded-xl p-4 space-y-1">
                        <div className="text-xs font-semibold text-cyan-400">{ref.section}</div>
                        <p className="text-sm bk-text-secondary leading-relaxed">{ref.excerpt}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm bk-text-secondary whitespace-pre-line">
                    {activeDoc.sourceExcerpt || 'Sumber berasal dari topik manual yang kamu masukkan.'}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="bk-surface rounded-3xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-cyan-400 mx-auto" />
          <h2 className="text-lg font-display font-bold bk-text-primary">Workspace Pembelajaran Siap</h2>
          <p className="text-sm bk-text-secondary max-w-md mx-auto">
            Unggah dokumen pertamamu atau masukkan topik di atas untuk membuka ringkasan, pembahasan mendalam, flashcards, dan mind map.
          </p>
        </section>
      )}
    </div>
  );
}
