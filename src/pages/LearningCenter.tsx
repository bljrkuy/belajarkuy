import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  HelpCircle,
  Highlighter,
  Layers,
  LayoutGrid,
  Loader2,
  NotebookPen,
  Plus,
  Quote,
  Send,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLoader } from '../components/BkuyLoader';
import { CleanChatText } from '../components/CleanChatText';
import { SmartHighlightReader } from '../components/SmartHighlightReader';
import { VisualConceptCanvas } from '../components/VisualConceptCanvas';
import { cleanReadableText } from '../lib/formatChatText';
import { readApiJson } from '../lib/api';
import { inferVisualSceneFromTopic } from '../lib/visualCanvasRenderer';
import {
  deleteUserNote,
  deleteVaultDocument,
  formatFirestoreTime,
  parseSmartHighlightPoints,
  removeSmartHighlightPoint,
  saveDocumentVisualScenes,
  saveProcessedDocumentToVault,
  saveQuizDraft,
  saveUserNote,
  upsertSmartHighlightNote,
} from '../lib/firestoreHelpers';
import type {
  AppRoute,
  KnowledgeDocument,
  TutorPersonaId,
  UserNote,
  VisualSceneSpec,
} from '../types/belajarkuy';

interface LearningCenterProps {
  documents: KnowledgeDocument[];
  notes: UserNote[];
  selectedDocId: string | null;
  onSelectDocId: (id: string | null) => void;
  onSelectQuizId?: (id: string | null) => void;
  onNavigate: (route: AppRoute) => void;
}

type WorkspaceStage =
  | 'pembahasan'
  | 'pilihan'
  | 'ringkasan'
  | 'tanya-ai'
  | 'kuis'
  | 'flashcards'
  | 'mindmap'
  | 'catatan'
  | 'referensi';

const PIPELINE_STEPS = [
  'Membaca materi & mengekstrak informasi inti...',
  'Mengidentifikasi topik utama & jenjang belajar...',
  'Menyusun pembahasan bertahap yang mudah dipahami...',
  'Merangkum inti materi & analogi sederhana...',
  'Menyiapkan flashcards, kuis, dan mind map...',
  'Menyimpan pengetahuan ke Knowledge Vault...',
];

function buildQuickNoteSummary(rawContent: string): {
  points: string[];
  hasMore: boolean;
  readMinutes: number;
} {
  const cleaned = cleanReadableText(rawContent || '').trim();
  if (!cleaned) {
    return { points: ['Catatan ini belum memiliki isi ringkasan.'], hasMore: false, readMinutes: 1 };
  }

  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.ceil(wordCount / 160));

  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((l) => l.length > 0);

  const candidates =
    lines.length > 1
      ? lines
      : cleaned
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const selected: string[] = [];
  let charTotal = 0;
  for (const item of candidates) {
    if (selected.length >= 3 || (selected.length >= 1 && charTotal + item.length > 320)) {
      break;
    }
    const clipped = item.length > 220 ? `${item.slice(0, 217).trim()}...` : item;
    selected.push(clipped);
    charTotal += clipped.length;
  }

  const joinedSelectedLen = selected.join(' ').length;
  const hasMore = candidates.length > selected.length || cleaned.length > joinedSelectedLen + 40;

  return {
    points: selected.length > 0 ? selected : [cleaned.slice(0, 240)],
    hasMore,
    readMinutes,
  };
}

function parseStructuredSummary(rawSummary: string): {
  coreIdea: string;
  keyPoints: string[];
  analogy: string;
  fallbackBlocks: string;
} {
  const cleaned = cleanReadableText(rawSummary || '').trim();
  if (!cleaned) {
    return { coreIdea: '', keyPoints: [], analogy: '', fallbackBlocks: '' };
  }

  const coreMatch = cleaned.match(/Inti Materi\s*:?\s*([\s\S]*?)(?=\n\s*Poin Penting\s*:|\n\s*Gambaran Sederhana\s*:|$)/i);
  const pointsMatch = cleaned.match(/Poin Penting\s*:?\s*([\s\S]*?)(?=\n\s*Gambaran Sederhana\s*:|$)/i);
  const analogyMatch = cleaned.match(/Gambaran Sederhana\s*:?\s*([\s\S]*)$/i);

  const coreIdea = coreMatch ? coreMatch[1].trim() : '';
  const keyPoints = pointsMatch
    ? pointsMatch[1]
        .split('\n')
        .map((l) => l.replace(/^[\d.)•\-*\s]+/, '').trim())
        .filter((l) => l.length > 0)
    : [];
  const analogy = analogyMatch ? analogyMatch[1].trim() : '';

  return {
    coreIdea,
    keyPoints,
    analogy,
    fallbackBlocks: cleaned,
  };
}

export function LearningCenter({
  documents,
  notes,
  selectedDocId,
  onSelectDocId,
  onSelectQuizId,
  onNavigate,
}: LearningCenterProps) {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const shouldReduceMotion = useReducedMotion();

  const [centerView, setCenterView] = useState<'workspace' | 'quick-study'>('workspace');
  const [inputMode, setInputMode] = useState<'upload' | 'paste' | 'topic'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);
  const [textContent, setTextContent] = useState('');
  const [topicInput, setTopicInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [pipelineIndex, setPipelineIndex] = useState(0);

  // Progressive flow: pembahasan -> CTA Next -> pilihan -> selected feature
  const [activeStage, setActiveStage] = useState<WorkspaceStage>('pembahasan');
  const [unlockedChoicesByDoc, setUnlockedChoicesByDoc] = useState<Record<string, boolean>>({});
  const [docListOpen, setDocListOpen] = useState(false);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [flashcardFlipped, setFlashcardFlipped] = useState(false);

  // Tanya AI inside workspace
  const [docPersona, setDocPersona] = useState<TutorPersonaId>('bu_elina');
  const [docChatInput, setDocChatInput] = useState('');
  const [docChatHistory, setDocChatHistory] = useState<
    Array<{ sender: 'user' | 'ai'; content: string; visualScene?: VisualSceneSpec }>
  >([]);
  const [docChatLoading, setDocChatLoading] = useState(false);
  const [regeneratingVisual, setRegeneratingVisual] = useState(false);

  // Personal notes
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  // Quick Study state
  const [quickNoteId, setQuickNoteId] = useState<string | null>(null);
  const [showFullQuickNote, setShowFullQuickNote] = useState(false);
  const [reviewedQuickNoteIds, setReviewedQuickNoteIds] = useState<string[]>([]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickListOpen, setQuickListOpen] = useState(true);

  // Smart Highlights state
  const [autoHighlightSave, setAutoHighlightSave] = useState(true);
  const [savingHighlight, setSavingHighlight] = useState(false);

  const activeDoc = documents.find((d) => d.id === selectedDocId) || documents[0] || null;
  const isChoicesUnlocked = activeDoc ? Boolean(unlockedChoicesByDoc[activeDoc.id]) : false;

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
    setConfirmDeleteDocId(null);
    if (activeDoc?.id && !unlockedChoicesByDoc[activeDoc.id]) {
      setActiveStage('pembahasan');
    }
  }, [activeDoc?.id, unlockedChoicesByDoc]);

  useEffect(() => {
    if (notes.length === 0) {
      setQuickNoteId(null);
      return;
    }
    if (!quickNoteId || !notes.some((n) => n.id === quickNoteId)) {
      const randomNote = notes[Math.floor(Math.random() * notes.length)];
      setQuickNoteId(randomNote.id);
      setShowFullQuickNote(false);
    }
  }, [notes, quickNoteId]);

  const handleProcessMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setProcessError(null);

    const trimmedText = textContent.trim();
    const trimmedTopic = topicInput.trim();

    if (inputMode === 'upload' && !file) {
      const msg = 'Pilih dokumen atau gambar catatan terlebih dahulu.';
      setProcessError(msg);
      pushToast('Pilih File', msg, 'error');
      return;
    }
    if (inputMode === 'paste' && trimmedText.length < 3) {
      const msg = 'Tempelkan minimal beberapa kata teks materi belajar terlebih dahulu.';
      setProcessError(msg);
      pushToast('Teks Terlalu Singkat', msg, 'error');
      return;
    }
    if (inputMode === 'topic' && trimmedTopic.length < 2) {
      const msg = 'Masukkan topik yang ingin kamu pelajari (minimal 2 huruf).';
      setProcessError(msg);
      pushToast('Topik Kosong', msg, 'error');
      return;
    }

    setProcessing(true);
    setPipelineIndex(0);

    try {
      let resp: Response;
      if (inputMode === 'upload' && file) {
        const formData = new FormData();
        formData.append('educationLevel', profile?.educationLevel || 'Umum');
        formData.append('file', file);
        resp = await authorizedFetch('/api/ai/process-document', {
          method: 'POST',
          body: formData,
        });
      } else {
        resp = await authorizedFetch('/api/ai/process-document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            educationLevel: profile?.educationLevel || 'Umum',
            ...(inputMode === 'paste' ? { textContent: trimmedText } : { topic: trimmedTopic }),
          }),
        });
      }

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
        sourceType: data.sourceType || (inputMode === 'topic' ? 'topic' : 'text'),
        fileName: data.fileName || (inputMode === 'topic' ? trimmedTopic : 'Catatan Teks'),
        fileSize: data.fileSize || 0,
        summary: data.summary || 'Ringkasan materi belajar telah diproses.',
        deepExplanation: data.deepExplanation || '',
        sourceExcerpt: data.sourceExcerpt || (inputMode === 'paste' ? trimmedText.slice(0, 2000) : ''),
        learningObjectives: data.learningObjectives || [],
        concepts: data.concepts || [],
        tags: data.tags || [],
        flashcards: data.flashcards || [],
        mindMap: data.mindMap || { center: data.title || 'Topik', branches: [] },
        references: data.references || [],
      });

      // Start fresh at Pembahasan so learner clicks Next to reveal Kuis, Ringkasan, etc.
      setUnlockedChoicesByDoc((prev) => {
        const copy = { ...prev };
        delete copy[newDocId];
        return copy;
      });
      onSelectDocId(newDocId);
      setActiveStage('pembahasan');
      setDocListOpen(false);
      setFile(null);
      setTextContent('');
      setTopicInput('');

      await awardLearningActivity({
        xpDelta: 75,
        studyMinutesDelta: 15,
        documentsDelta: 1,
        badgeId: 'knowledge_seeker',
        reason: `Materi "${data.title}" siap dipelajari`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memproses materi.';
      setProcessError(msg);
      pushToast('Pemrosesan Gagal', msg, 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleNextAfterPembahasan = () => {
    if (!activeDoc) return;
    setUnlockedChoicesByDoc((prev) => ({ ...prev, [activeDoc.id]: true }));
    setActiveStage('pilihan');
  };

  const handleSelectDocument = (docId: string) => {
    onSelectDocId(docId);
    setDocListOpen(false);
    setActiveStage(unlockedChoicesByDoc[docId] ? 'pilihan' : 'pembahasan');
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteVaultDocument(firebaseUser.uid, docId);
      setConfirmDeleteDocId(null);
      if (selectedDocId === docId) {
        const remaining = documents.filter((d) => d.id !== docId);
        onSelectDocId(remaining[0]?.id || null);
      }
      pushToast('Dokumen Dihapus', 'Materi berhasil dihapus dari daftar dokumen.', 'info');
    } catch (error) {
      pushToast('Gagal Menghapus', error instanceof Error ? error.message : 'Coba lagi.', 'error');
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
          history: docChatHistory.map((m) => ({ sender: m.sender, content: m.content })),
          includeVisual: true,
          educationLevel: profile?.educationLevel,
          documentContext: `Judul: ${activeDoc.title}\nRingkasan: ${activeDoc.summary}\nSumber: ${activeDoc.sourceExcerpt || ''}\nPembahasan: ${activeDoc.deepExplanation || ''}`,
        }),
      });
      const data = await readApiJson<{ reply: string; visualScene?: VisualSceneSpec }>(resp);
      setDocChatHistory([
        ...nextHist,
        { sender: 'ai', content: data.reply, visualScene: data.visualScene },
      ]);
    } catch (error) {
      pushToast('Tutor AI Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setDocChatLoading(false);
    }
  };

  const handleRegenerateDocVisual = async () => {
    if (!activeDoc || !firebaseUser || regeneratingVisual) return;
    setRegeneratingVisual(true);
    try {
      const resp = await authorizedFetch('/api/ai/visualize-topic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeDoc.title,
          subject: activeDoc.subject,
          context: activeDoc.deepExplanation || activeDoc.summary,
          educationLevel: activeDoc.educationLevel || profile?.educationLevel,
        }),
      });
      const data = await readApiJson<{ visualScene: VisualSceneSpec }>(resp);
      if (data.visualScene) {
        await saveDocumentVisualScenes(firebaseUser.uid, activeDoc.id, activeDoc.mindMap, [
          data.visualScene,
        ]);
        pushToast('Visual Kanvas Diperbarui', 'Gambaran visual baru telah disesuaikan dengan materi ini.', 'success');
      }
    } catch (error) {
      pushToast('Gagal Menyusun Visual', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setRegeneratingVisual(false);
    }
  };

  const handleCreateQuizFromDoc = async () => {
    if (!activeDoc || !firebaseUser) return;
    setGeneratingQuiz(true);
    try {
      const conceptLines = (activeDoc.concepts || [])
        .map((c) => `- ${c.label}: ${c.definition}${c.formula ? ` (${c.formula})` : ''}`)
        .join('\n');
      const fullDocContext = [
        `Judul Materi: ${activeDoc.title}`,
        `Mata Pelajaran: ${activeDoc.subject}`,
        `Ringkasan:\n${activeDoc.summary}`,
        conceptLines ? `Konsep Kunci:\n${conceptLines}` : '',
        activeDoc.sourceExcerpt ? `Kutipan Sumber Asli:\n${activeDoc.sourceExcerpt}` : '',
        activeDoc.deepExplanation ? `Pembahasan Materi:\n${activeDoc.deepExplanation}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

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
          documentContext: fullDocContext,
        }),
      });
      const data = await readApiJson<{ questions: Parameters<typeof saveQuizDraft>[1]['questions'] }>(resp);

      const newQuizId = await saveQuizDraft(firebaseUser.uid, {
        title: `Kuis: ${activeDoc.title}`,
        subject: activeDoc.subject,
        quizType: 'topic',
        difficulty: 'Sedang',
        documentId: activeDoc.id,
        questions: data.questions,
      });

      onSelectQuizId?.(newQuizId);
      pushToast('Kuis Siap!', '5 soal adaptif sesuai materi telah dibuat.', 'success');
      onNavigate('kuis');
    } catch (error) {
      pushToast('Gagal Membuat Kuis', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent, opts?: { linkDoc?: boolean; selectInQuickStudy?: boolean }) => {
    e.preventDefault();
    if (!firebaseUser || !noteTitle.trim() || !noteBody.trim()) return;
    setSavingNote(true);
    try {
      const createdId = await saveUserNote(firebaseUser.uid, {
        title: noteTitle.trim(),
        content: noteBody.trim(),
        documentId: opts?.linkDoc !== false ? activeDoc?.id : undefined,
      });
      setNoteTitle('');
      setNoteBody('');
      if (opts?.selectInQuickStudy) {
        setQuickNoteId(createdId);
        setShowFullQuickNote(false);
      }
      pushToast('Catatan Tersimpan', 'Catatan pribadimu berhasil ditambahkan.', 'success');
    } catch (error) {
      pushToast('Gagal Menyimpan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!firebaseUser) return;
    setDeletingNoteId(noteId);
    try {
      await deleteUserNote(firebaseUser.uid, noteId);
      setConfirmDeleteNoteId(null);
      setReviewedQuickNoteIds((prev) => prev.filter((id) => id !== noteId));
      if (quickNoteId === noteId) {
        const nextCandidate = notes.find((n) => n.id !== noteId);
        setQuickNoteId(nextCandidate?.id || null);
        setShowFullQuickNote(false);
      }
      pushToast('Catatan Dihapus', 'Catatan telah dihapus dari Quick Study.', 'info');
    } catch (error) {
      pushToast('Gagal Menghapus Catatan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setDeletingNoteId(null);
    }
  };

  const pickRandomQuickNote = () => {
    if (notes.length === 0) return;
    if (notes.length === 1) {
      setQuickNoteId(notes[0].id);
      setShowFullQuickNote(false);
      return;
    }
    const candidates = notes.filter((n) => n.id !== quickNoteId);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || notes[0];
    setQuickNoteId(chosen.id);
    setShowFullQuickNote(false);
    setConfirmDeleteNoteId(null);
  };

  const handleMarkQuickNoteReviewed = async (note: UserNote) => {
    if (reviewedQuickNoteIds.includes(note.id)) {
      pickRandomQuickNote();
      return;
    }
    setReviewedQuickNoteIds((prev) => [...prev, note.id]);
    await awardLearningActivity({
      xpDelta: 10,
      studyMinutesDelta: 2,
      reason: `Quick Study: "${note.title}"`,
    });
    if (notes.length > 1) {
      pickRandomQuickNote();
    }
  };

  const docNotes = notes.filter((n) => !activeDoc || !n.documentId || n.documentId === activeDoc.id);
  const activeHighlightNote = activeDoc
    ? notes.find((n) => n.documentId === activeDoc.id && n.title.startsWith('Smart Highlights:')) || null
    : null;
  const activeHighlightPoints = activeHighlightNote
    ? parseSmartHighlightPoints(activeHighlightNote.content)
    : [];

  const handleSaveSmartHighlight = async (selectedText: string) => {
    if (!firebaseUser || !activeDoc) return;
    setSavingHighlight(true);
    try {
      const res = await upsertSmartHighlightNote(firebaseUser.uid, {
        documentId: activeDoc.id,
        documentTitle: activeDoc.title,
        highlightText: selectedText,
        existingNotes: notes,
      });
      if (res.alreadySaved) {
        pushToast('Sudah Tersimpan', 'Bagian ini sudah ada di ringkasan Smart Highlights kamu.', 'info');
      } else {
        pushToast(
          'Smart Highlight Tersimpan',
          `Poin penting ke-${res.totalPoints} otomatis masuk ke Catatan & Quick Study.`,
          'success'
        );
      }
    } catch (error) {
      pushToast('Gagal Menyimpan Sorotan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingHighlight(false);
    }
  };

  const handleRemoveSmartHighlight = async (pointIdx: number) => {
    if (!firebaseUser || !activeHighlightNote) return;
    try {
      await removeSmartHighlightPoint(firebaseUser.uid, activeHighlightNote, pointIdx);
      pushToast('Sorotan Dihapus', 'Poin dihapus dari ringkasan Smart Highlights.', 'info');
    } catch (error) {
      pushToast('Gagal Menghapus', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    }
  };

  const flashcards = activeDoc?.flashcards || [];
  const activeQuickNote = notes.find((n) => n.id === quickNoteId) || notes[0] || null;
  const quickSummary = activeQuickNote ? buildQuickNoteSummary(activeQuickNote.content) : null;
  const quickLinkedDoc = activeQuickNote?.documentId
    ? documents.find((d) => d.id === activeQuickNote.documentId) || null
    : null;
  const structuredSummary = activeDoc ? parseStructuredSummary(activeDoc.summary) : null;
  const docVisualScenes: VisualSceneSpec[] = activeDoc
    ? activeDoc.mindMap?.visualScenes && activeDoc.mindMap.visualScenes.length > 0
      ? activeDoc.mindMap.visualScenes
      : [
          inferVisualSceneFromTopic(
            activeDoc.title,
            activeDoc.subject,
            activeDoc.summary,
            activeDoc.deepExplanation || ''
          ),
        ]
    : [];

  const animDuration = shouldReduceMotion ? 0 : 0.22;

  const learningChoices: Array<{
    id: WorkspaceStage;
    title: string;
    subtitle: string;
    detail: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'ringkasan',
      title: 'Ringkasan Materi',
      subtitle: 'Inti materi, poin penting & analogi sederhana',
      detail: `${activeDoc?.learningObjectives?.length || 0} tujuan belajar`,
      icon: FileText,
    },
    {
      id: 'kuis',
      title: 'Kuis Adaptif',
      subtitle: 'Uji pemahaman dengan 5 soal variatif & koreksi AI',
      detail: 'Siap dibuatkan soal',
      icon: HelpCircle,
    },
    {
      id: 'flashcards',
      title: 'Flashcards Kilat',
      subtitle: 'Kartu tanya-jawab bolak-balik untuk hafalan aktif',
      detail: `${flashcards.length} kartu`,
      icon: Layers,
    },
    {
      id: 'mindmap',
      title: 'Mind Map Konsep',
      subtitle: 'Peta cabang konsep agar alur materi terlihat utuh',
      detail: `${activeDoc?.mindMap?.branches?.length || 0} cabang`,
      icon: Sparkles,
    },
    {
      id: 'tanya-ai',
      title: 'Tanya AI Tutor',
      subtitle: 'Diskusikan bagian sulit dengan Bu Elina atau Kak Handi',
      detail: 'Tanya jawab langsung',
      icon: Bot,
    },
    {
      id: 'catatan',
      title: 'Catatan Pribadi',
      subtitle: 'Simpan poin pentingmu sendiri ke Quick Study',
      detail: `${docNotes.length} catatan`,
      icon: NotebookPen,
    },
    {
      id: 'referensi',
      title: 'Referensi Asli',
      subtitle: 'Lihat kutipan langsung dari sumber materi',
      detail: `${activeDoc?.references?.length || 0} kutipan`,
      icon: Quote,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Learning Center Top Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold bk-text-primary">Pusat Belajar BelajarKuy</h1>
          <p className="text-sm bk-text-secondary">
            {centerView === 'quick-study'
              ? 'Mode Quick Study: tambah, kelola, dan ulas cepat ringkasan catatanmu kapan saja.'
              : 'Unggah file, tempel teks, atau masukkan topik — pahami pembahasannya lalu lanjut ke kuis & ringkasan.'}
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bk-surface gap-1 self-start shrink-0">
          <button
            type="button"
            onClick={() => setCenterView('workspace')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              centerView === 'workspace' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Pusat Materi
          </button>
          <button
            type="button"
            onClick={() => {
              setCenterView('quick-study');
              if (!quickNoteId && notes.length > 0) {
                pickRandomQuickNote();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              centerView === 'quick-study' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Quick Study
            {notes.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono-tabular">
                {notes.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* QUICK STUDY VIEW */}
      {centerView === 'quick-study' && (
        <section className="space-y-6">
          <div className="bk-surface rounded-3xl p-6 md:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b bk-border pb-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-400">
                  <Zap className="w-4 h-4" />
                  QUICK STUDY — ULAS KILAT CATATAN
                </div>
                <h2 className="text-xl font-display font-bold bk-text-primary">
                  Ringkasan Acak dari Catatan Pribadimu
                </h2>
                <p className="text-xs bk-text-muted">
                  Tambah catatan baru atau hapus catatan lama kapan saja. Cocok untuk belajar kilat 1–3 menit.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickAddOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer hover:bg-white/10 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {quickAddOpen ? 'Tutup Form' : 'Tambah Catatan'}
                </button>
                {notes.length > 0 && (
                  <button
                    type="button"
                    onClick={pickRandomQuickNote}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    Acak Catatan Lain
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {quickAddOpen && (
                <motion.form
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: animDuration }}
                  onSubmit={async (e) => {
                    await handleSaveNote(e, { linkDoc: false, selectInQuickStudy: true });
                    setQuickAddOpen(false);
                  }}
                  className="bk-surface-elevated rounded-2xl p-5 space-y-3"
                >
                  <div className="text-sm font-semibold bk-text-primary">Buat Catatan Quick Study Baru</div>
                  <input
                    type="text"
                    required
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Judul catatan (misal: Rumus Cepat Pythagoras)..."
                    className="w-full px-3.5 py-2.5 rounded-xl bk-surface text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <textarea
                    rows={4}
                    required
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Tulis 2–4 poin penting yang ingin sering kamu ingat..."
                    className="w-full p-3.5 rounded-xl bk-surface text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={savingNote}
                      className="px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {savingNote ? 'Menyimpan...' : 'Simpan ke Quick Study'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAddOpen(false)}
                      className="px-3.5 py-2 rounded-xl bk-surface text-xs bk-text-secondary cursor-pointer whitespace-nowrap"
                    >
                      Batal
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {activeQuickNote && quickSummary ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeQuickNote.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: animDuration }}
                  className="bk-surface-elevated rounded-2xl p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-cyan-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          ~{quickSummary.readMinutes} menit baca
                        </span>
                        <span>·</span>
                        <span>{formatFirestoreTime(activeQuickNote.createdAt)}</span>
                        {quickLinkedDoc && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-[220px]">Materi: {quickLinkedDoc.title}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-xl font-display font-bold bk-text-primary">{activeQuickNote.title}</h3>
                    </div>

                    <div className="flex items-center gap-2">
                      {reviewedQuickNoteIds.includes(activeQuickNote.id) && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-medium whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sudah diulas
                        </span>
                      )}

                      {confirmDeleteNoteId === activeQuickNote.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingNoteId === activeQuickNote.id}
                            onClick={() => void handleDeleteNote(activeQuickNote.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                          >
                            {deletingNoteId === activeQuickNote.id ? 'Menghapus...' : 'Yakin Hapus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteNoteId(null)}
                            className="px-2.5 py-1.5 rounded-lg bk-surface text-xs bk-text-secondary cursor-pointer whitespace-nowrap"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteNoteId(activeQuickNote.id)}
                          aria-label="Hapus catatan ini"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wide bk-text-muted">
                      Inti Ringkasan Cepat
                    </div>
                    <ul className="space-y-2.5">
                      {quickSummary.points.map((point, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-sm bk-text-primary leading-relaxed bg-black/15 rounded-xl px-4 py-3"
                        >
                          <span className="text-cyan-400 font-mono-tabular font-bold shrink-0">
                            {idx + 1}.
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {quickSummary.hasMore && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowFullQuickNote((v) => !v)}
                        className="text-xs font-medium text-cyan-400 hover:underline cursor-pointer"
                      >
                        {showFullQuickNote ? 'Sembunyikan catatan lengkap' : 'Lihat isi catatan lengkap'}
                      </button>
                      {showFullQuickNote && (
                        <div className="mt-3 p-4 rounded-xl bk-surface text-sm bk-text-secondary">
                          <CleanChatText text={activeQuickNote.content} />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t bk-border">
                    <div className="text-xs bk-text-muted">
                      Total catatan tersimpan: {notes.length} · Diulas sesi ini: {reviewedQuickNoteIds.length}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {quickLinkedDoc && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectDocId(quickLinkedDoc.id);
                            setCenterView('workspace');
                            setActiveStage('pembahasan');
                          }}
                          className="px-3.5 py-2 rounded-xl bk-surface text-xs font-medium bk-text-primary cursor-pointer hover:bg-white/10 whitespace-nowrap"
                        >
                          Buka Materi Terkait
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleMarkQuickNoteReviewed(activeQuickNote)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {reviewedQuickNoteIds.includes(activeQuickNote.id)
                          ? 'Lanjut Catatan Berikutnya'
                          : 'Tandai Paham (+10 XP)'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div className="bk-surface-elevated rounded-2xl p-8 text-center space-y-4">
                <NotebookPen className="w-9 h-9 text-cyan-400 mx-auto" />
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="text-base font-display font-bold bk-text-primary">
                    Belum Ada Catatan Pribadi untuk Quick Study
                  </h3>
                  <p className="text-xs bk-text-secondary leading-relaxed">
                    Simpan poin penting dari materi yang kamu pelajari agar Quick Study bisa mengacak ringkasannya kapan saja kamu punya waktu luang sebentar.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickAddOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tulis Catatan Pertama
                  </button>
                  {activeDoc && (
                    <button
                      type="button"
                      onClick={() => {
                        setCenterView('workspace');
                        setUnlockedChoicesByDoc((prev) => ({ ...prev, [activeDoc.id]: true }));
                        setActiveStage('catatan');
                      }}
                      className="px-4 py-2.5 rounded-xl bk-surface text-xs font-medium bk-text-primary cursor-pointer"
                    >
                      Buka Tab Catatan Materi
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Quick Study Notes Manager List (Animated) */}
            {notes.length > 0 && (
              <div className="pt-2 border-t bk-border space-y-3">
                <button
                  type="button"
                  onClick={() => setQuickListOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-1"
                >
                  <div>
                    <h3 className="text-sm font-display font-bold bk-text-primary">
                      Semua Catatan Quick Study ({notes.length})
                    </h3>
                    <p className="text-xs bk-text-muted">
                      Klik catatan untuk langsung mengulasnya, atau hapus catatan yang sudah tidak diperlukan.
                    </p>
                  </div>
                  <motion.span
                    animate={{ rotate: quickListOpen ? 180 : 0 }}
                    transition={{ duration: animDuration }}
                    className="bk-text-muted shrink-0"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                  {quickListOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: animDuration }}
                      className="grid grid-cols-1 md:grid-cols-2 gap-3"
                    >
                      <AnimatePresence mode="popLayout">
                        {notes.map((n, idx) => {
                          const isCurrent = activeQuickNote?.id === n.id;
                          return (
                            <motion.div
                              key={n.id}
                              layout="position"
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.96 }}
                              transition={{ duration: animDuration, delay: shouldReduceMotion ? 0 : Math.min(idx * 0.03, 0.24) }}
                              className={`rounded-2xl p-4 flex items-start justify-between gap-3 transition-colors border ${
                                isCurrent
                                  ? 'bk-surface-elevated border-cyan-400/50'
                                  : 'bk-surface border-transparent hover:bg-white/5'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickNoteId(n.id);
                                  setShowFullQuickNote(false);
                                  setConfirmDeleteNoteId(null);
                                }}
                                className="flex-1 text-left min-w-0 cursor-pointer space-y-1"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-semibold bk-text-primary truncate">{n.title}</span>
                                  {isCurrent && (
                                    <span className="text-[11px] font-medium text-cyan-400 shrink-0">
                                      · Sedang Tampil
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs bk-text-secondary line-clamp-2 leading-relaxed">
                                  {cleanReadableText(n.content)}
                                </p>
                                <div className="text-[11px] bk-text-muted">{formatFirestoreTime(n.createdAt)}</div>
                              </button>

                              <div className="shrink-0">
                                {confirmDeleteNoteId === n.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={deletingNoteId === n.id}
                                      onClick={() => void handleDeleteNote(n.id)}
                                      className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                                    >
                                      {deletingNoteId === n.id ? '...' : 'Hapus'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteNoteId(null)}
                                      className="px-2 py-1 rounded-lg bk-surface text-[11px] bk-text-secondary cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    aria-label={`Hapus catatan ${n.title}`}
                                    onClick={() => setConfirmDeleteNoteId(n.id)}
                                    className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </section>
      )}

      {/* WORKSPACE VIEW */}
      {centerView === 'workspace' && (
        <>
          {/* Upload & Processing Pipeline */}
          <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-display font-bold bk-text-primary">Pemrosesan Materi & Dokumen</h2>
                <p className="text-xs bk-text-secondary">
                  Olah materi dari file, teks tempel, atau topik menjadi pembahasan bertahap sebelum lanjut ke kuis & ringkasan.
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
                    onClick={() => {
                      setInputMode(tab.id as 'upload' | 'paste' | 'topic');
                      setProcessError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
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
                    if (dropped) {
                      setFile(dropped);
                      setProcessError(null);
                    }
                  }}
                  className={`block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
                    draggingOver ? 'border-cyan-400 bg-cyan-500/10' : 'bk-border hover:bg-white/5'
                  }`}
                >
                  <input
                    type="file"
                    accept=".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.txt,.csv,.md,.jpg,.jpeg,.png,.webp,.heic,.heif"
                    className="hidden"
                    onChange={(e) => {
                      setFile(e.target.files?.[0] || null);
                      setProcessError(null);
                    }}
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
                <div className="space-y-1.5">
                  <textarea
                    rows={6}
                    value={textContent}
                    onChange={(e) => {
                      setTextContent(e.target.value);
                      if (processError) setProcessError(null);
                    }}
                    placeholder="Tempelkan ringkasan kuliah, bab buku, soal cerita, atau catatan belajarmu di sini..."
                    className="w-full p-4 rounded-2xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="text-[11px] bk-text-muted flex justify-between">
                    <span>Teks langsung diproses tanpa perlu unggah file.</span>
                    <span className="font-mono-tabular">{textContent.trim().length} karakter</span>
                  </div>
                </div>
              )}

              {inputMode === 'topic' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => {
                      setTopicInput(e.target.value);
                      if (processError) setProcessError(null);
                    }}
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
                        onClick={() => {
                          setTopicInput(preset);
                          setProcessError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer transition-colors"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {processError && (
                <div className="rounded-xl px-4 py-3 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {processError}
                </div>
              )}

              {processing ? (
                <BkuyLoader
                  variant="compact"
                  steps={PIPELINE_STEPS}
                  subtitle="Memproses Materi"
                />
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" />
                  Proses dengan AI Learning Brain
                </button>
              )}
            </form>
          </section>

          {/* Animated Saved Document List Drawer & Active Workspace */}
          {activeDoc ? (
            <section className="space-y-5">
              {/* Active Document Header & Animated Document List Trigger */}
              <div className="bk-surface rounded-3xl p-5 md:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-cyan-400 font-medium">
                      {activeDoc.subject} · {activeDoc.educationLevel || 'Umum'} · {formatFirestoreTime(activeDoc.createdAt)}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-display font-bold bk-text-primary truncate">
                      {activeDoc.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDocListOpen((v) => !v)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer hover:bg-white/10 whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Daftar Dokumen ({documents.length})</span>
                      <motion.span
                        animate={{ rotate: docListOpen ? 180 : 0 }}
                        transition={{ duration: animDuration }}
                      >
                        <ChevronDown className="w-3.5 h-3.5 bk-text-muted" />
                      </motion.span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('ai-tutor')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      AI Tutor
                    </button>
                  </div>
                </div>

                {/* Animated Interactive Document List */}
                <AnimatePresence initial={false}>
                  {docListOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: animDuration }}
                      className="pt-4 border-t bk-border space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold bk-text-muted">
                          Pilih materi yang ingin kamu pelajari:
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigate('knowledge-vault')}
                          className="text-xs text-cyan-400 hover:underline cursor-pointer"
                        >
                          Buka Knowledge Vault →
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[340px] overflow-y-auto pr-1">
                        <AnimatePresence mode="popLayout">
                          {documents.map((d, idx) => {
                            const isSelected = d.id === activeDoc.id;
                            return (
                              <motion.div
                                key={d.id}
                                layout="position"
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                transition={{
                                  duration: animDuration,
                                  delay: shouldReduceMotion ? 0 : Math.min(idx * 0.035, 0.25),
                                }}
                                whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                                className={`rounded-2xl p-3.5 border transition-colors flex flex-col justify-between gap-2.5 ${
                                  isSelected
                                    ? 'bk-surface-elevated border-cyan-400/50'
                                    : 'bk-surface border-transparent hover:border-white/15'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectDocument(d.id)}
                                  className="text-left space-y-1.5 cursor-pointer w-full"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] bk-text-muted">
                                    <span className="truncate">
                                      {d.subject} · {d.sourceType.toUpperCase()}
                                    </span>
                                    {isSelected && (
                                      <span className="inline-flex items-center gap-1 text-cyan-400 font-semibold shrink-0">
                                        <Check className="w-3 h-3" />
                                        Aktif
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-sm font-display font-bold bk-text-primary line-clamp-2 leading-snug">
                                    {d.title}
                                  </div>
                                </button>

                                <div className="flex items-center justify-between pt-2 border-t bk-border text-[11px] bk-text-muted">
                                  <span>
                                    {formatFirestoreTime(d.createdAt)} · {d.flashcards?.length || 0} kartu
                                  </span>
                                  {confirmDeleteDocId === d.id ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteDocument(d.id)}
                                        className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                                      >
                                        Hapus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteDocId(null)}
                                        className="px-2 py-0.5 rounded bk-surface bk-text-secondary cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Hapus materi ${d.title}`}
                                      onClick={() => setConfirmDeleteDocId(d.id)}
                                      className="p-1 rounded hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </motion.div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 2-Stage Guided Progress Bar */}
                <div className="pt-3 border-t bk-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveStage('pembahasan')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer whitespace-nowrap transition-colors ${
                        activeStage === 'pembahasan'
                          ? 'bk-accent-bg'
                          : 'bk-surface-elevated bk-text-secondary hover:bk-text-primary'
                      }`}
                    >
                      <span className="font-mono-tabular">1.</span>
                      Pembahasan Materi
                    </button>
                    <ChevronRight className="w-3.5 h-3.5 bk-text-muted" />
                    <button
                      type="button"
                      onClick={() => {
                        if (!isChoicesUnlocked) {
                          handleNextAfterPembahasan();
                        } else {
                          setActiveStage('pilihan');
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer whitespace-nowrap transition-colors ${
                        activeStage !== 'pembahasan'
                          ? 'bk-accent-bg'
                          : 'bk-surface-elevated bk-text-secondary hover:bk-text-primary'
                      }`}
                    >
                      <span className="font-mono-tabular">2.</span>
                      Pilihan Belajar (Kuis, Ringkasan & Lainnya)
                    </button>
                  </div>

                  {activeStage !== 'pembahasan' && activeStage !== 'pilihan' && (
                    <button
                      type="button"
                      onClick={() => setActiveStage('pilihan')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bk-surface-elevated text-xs font-medium text-cyan-400 cursor-pointer hover:bg-white/10 whitespace-nowrap"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Semua Pilihan Belajar
                    </button>
                  )}
                </div>
              </div>

              {/* Active Stage Content */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeDoc.id}-${activeStage}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: animDuration }}
                  className="bk-surface rounded-3xl p-6 md:p-8"
                >
                  {/* STAGE 1: PEMBAHASAN FIRST + CTA NEXT */}
                  {activeStage === 'pembahasan' && (
                    <div className="space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-cyan-400">
                            LANGKAH 1 · PAHAMI PEMBAHASAN MATERI
                          </div>
                          <h3 className="text-xl font-display font-bold bk-text-primary">
                            Pembahasan Langkah demi Langkah
                          </h3>
                          <p className="text-xs bk-text-secondary">
                            Sorot kalimat penting untuk disimpan otomatis ke Smart Highlights, lalu klik <strong className="bk-text-primary">Next</strong> untuk membuka Kuis &amp; Ringkasan.
                          </p>
                        </div>

                        <div className="inline-flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAutoHighlightSave((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border transition-colors whitespace-nowrap ${
                              autoHighlightSave
                                ? 'bg-amber-400/15 border-amber-300/45 text-amber-200'
                                : 'bk-surface-elevated border-transparent bk-text-secondary'
                            }`}
                          >
                            <Highlighter className="w-3.5 h-3.5 text-amber-300" />
                            <span>
                              Smart Highlights: {autoHighlightSave ? 'Simpan Otomatis' : 'Manual'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {docVisualScenes.length > 0 && (
                        <VisualConceptCanvas
                          scenes={docVisualScenes}
                          title="Visualisasi Materi (Kanvas Interaktif)"
                          onRegenerate={() => void handleRegenerateDocVisual()}
                          regenerating={regeneratingVisual}
                        />
                      )}

                      <div className="bk-surface-elevated rounded-2xl p-5 md:p-6">
                        <SmartHighlightReader
                          text={activeDoc.deepExplanation || activeDoc.summary}
                          highlights={activeHighlightPoints}
                          autoSave={autoHighlightSave}
                          onHighlightSave={handleSaveSmartHighlight}
                          className="text-sm bk-text-primary leading-relaxed"
                        />
                      </div>

                      {(activeHighlightPoints.length > 0 || savingHighlight) && (
                        <div className="bk-surface-elevated rounded-2xl p-4 md:p-5 space-y-3 border border-amber-300/25">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                              <Highlighter className="w-4 h-4 text-amber-300" />
                              <span>
                                Poin Penting Smart Highlights ({activeHighlightPoints.length})
                                {savingHighlight ? ' · Menyimpan...' : ' · Otomatis masuk Catatan & Quick Study'}
                              </span>
                            </div>
                            {activeHighlightNote && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickNoteId(activeHighlightNote.id);
                                  setShowFullQuickNote(false);
                                  setCenterView('quick-study');
                                }}
                                className="text-xs font-semibold text-cyan-400 hover:underline cursor-pointer whitespace-nowrap"
                              >
                                Ulas di Quick Study →
                              </button>
                            )}
                          </div>
                          <ul className="space-y-1.5">
                            {activeHighlightPoints.map((pt, idx) => (
                              <li
                                key={`${idx}-${pt.slice(0, 16)}`}
                                className="flex items-start justify-between gap-2 text-xs bk-text-secondary bg-black/15 rounded-xl px-3 py-2"
                              >
                                <span className="leading-relaxed">
                                  <strong className="text-amber-300 font-mono-tabular mr-1.5">{idx + 1}.</strong>
                                  {pt}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Hapus sorotan ${idx + 1}`}
                                  onClick={() => void handleRemoveSmartHighlight(idx)}
                                  className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeDoc.concepts && activeDoc.concepts.length > 0 && (
                        <div className="space-y-3 pt-4 border-t bk-border">
                          <h4 className="text-base font-display font-bold bk-text-primary">
                            Konsep, Istilah & Rumus Kunci
                          </h4>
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

                      {/* Prominent CTA Next after Pembahasan */}
                      <div className="pt-5 border-t bk-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <div className="text-sm font-display font-bold bk-text-primary">
                            Sudah selesai membaca pembahasan?
                          </div>
                          <p className="text-xs bk-text-muted">
                            Lanjutkan ke menu pilihan untuk mengakses Kuis, Ringkasan, Flashcards, Mind Map, dan Tanya AI.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleNextAfterPembahasan}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>Next · Pilih Kuis &amp; Ringkasan</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STAGE 2: CHOICES AFTER CLICKING NEXT */}
                  {activeStage === 'pilihan' && (
                    <div className="space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-cyan-400">
                            LANGKAH 2 · PILIH AKTIVITAS BELAJAR
                          </div>
                          <h3 className="text-xl font-display font-bold bk-text-primary">
                            Mau lanjut belajar pakai fitur apa?
                          </h3>
                          <p className="text-xs bk-text-secondary">
                            Pilih Kuis untuk menguji diri, Ringkasan untuk mengulas inti materi, atau aktivitas belajar lainnya.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveStage('pembahasan')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary cursor-pointer hover:bg-white/10 self-start whitespace-nowrap"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          Kembali ke Pembahasan
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {learningChoices.map((choice, idx) => {
                          const Icon = choice.icon;
                          return (
                            <motion.button
                              key={choice.id}
                              type="button"
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: animDuration,
                                delay: shouldReduceMotion ? 0 : idx * 0.04,
                              }}
                              whileHover={shouldReduceMotion ? undefined : { y: -3 }}
                              onClick={() => setActiveStage(choice.id)}
                              className="bk-surface-elevated rounded-2xl p-5 text-left space-y-3 cursor-pointer hover:border-cyan-400/50 border border-transparent transition-colors flex flex-col justify-between"
                            >
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="w-9 h-9 rounded-xl bk-accent-soft flex items-center justify-center">
                                    <Icon className="w-4 h-4 text-cyan-400" />
                                  </div>
                                  <span className="text-[11px] font-mono-tabular bk-text-muted">
                                    {choice.detail}
                                  </span>
                                </div>
                                <div className="space-y-1">
                                  <h4 className="text-base font-display font-bold bk-text-primary">
                                    {choice.title}
                                  </h4>
                                  <p className="text-xs bk-text-secondary leading-relaxed">
                                    {choice.subtitle}
                                  </p>
                                </div>
                              </div>
                              <div className="pt-2 flex items-center gap-1 text-xs font-semibold text-cyan-400">
                                <span>Buka</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* RINGKASAN (EASY TO UNDERSTAND) */}
                  {activeStage === 'ringkasan' && structuredSummary && (
                    <div className="space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <h3 className="text-lg font-display font-bold bk-text-primary">
                            Ringkasan Mudah Dipahami
                          </h3>
                          <p className="text-xs bk-text-muted">
                            Sorot kalimat mana saja di bawah ini untuk otomatis masuk ke catatan Smart Highlights.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAutoHighlightSave((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border whitespace-nowrap ${
                              autoHighlightSave
                                ? 'bg-amber-400/15 border-amber-300/45 text-amber-200'
                                : 'bk-surface-elevated border-transparent bk-text-secondary'
                            }`}
                          >
                            <Highlighter className="w-3.5 h-3.5 text-amber-300" />
                            Smart Highlights: {autoHighlightSave ? 'Otomatis' : 'Manual'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveStage('kuis')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            Lanjut Latihan Kuis →
                          </button>
                        </div>
                      </div>

                      {structuredSummary.coreIdea || structuredSummary.keyPoints.length > 0 ? (
                        <div className="space-y-5">
                          {structuredSummary.coreIdea && (
                            <div className="bk-surface-elevated rounded-2xl p-5 space-y-1.5">
                              <div className="text-xs font-semibold uppercase tracking-wide text-cyan-400">
                                Inti Materi Singkat
                              </div>
                              <SmartHighlightReader
                                text={structuredSummary.coreIdea}
                                highlights={activeHighlightPoints}
                                autoSave={autoHighlightSave}
                                onHighlightSave={handleSaveSmartHighlight}
                                className="text-sm sm:text-base bk-text-primary leading-relaxed font-medium"
                              />
                            </div>
                          )}

                          {structuredSummary.keyPoints.length > 0 && (
                            <div className="space-y-2.5">
                              <h4 className="text-sm font-semibold bk-text-primary">Poin Penting yang Wajib Diingat</h4>
                              <div className="bk-surface-elevated rounded-2xl p-4 sm:p-5">
                                <SmartHighlightReader
                                  text={structuredSummary.keyPoints.map((pt, i) => `${i + 1}. ${pt}`).join('\n')}
                                  highlights={activeHighlightPoints}
                                  autoSave={autoHighlightSave}
                                  onHighlightSave={handleSaveSmartHighlight}
                                  className="text-sm bk-text-secondary leading-relaxed"
                                />
                              </div>
                            </div>
                          )}

                          {structuredSummary.analogy && (
                            <div className="bk-surface-elevated rounded-2xl p-5 space-y-1.5">
                              <div className="text-xs font-semibold uppercase tracking-wide text-cyan-400">
                                Gambaran &amp; Analogi Sehari-hari
                              </div>
                              <SmartHighlightReader
                                text={structuredSummary.analogy}
                                highlights={activeHighlightPoints}
                                autoSave={autoHighlightSave}
                                onHighlightSave={handleSaveSmartHighlight}
                                className="text-sm bk-text-secondary leading-relaxed"
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="bk-surface-elevated rounded-2xl p-5">
                          <SmartHighlightReader
                            text={activeDoc.summary}
                            highlights={activeHighlightPoints}
                            autoSave={autoHighlightSave}
                            onHighlightSave={handleSaveSmartHighlight}
                            className="text-sm bk-text-secondary leading-relaxed"
                          />
                        </div>
                      )}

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

                  {/* TANYA AI */}
                  {activeStage === 'tanya-ai' && (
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
                            Tanyakan bagian yang masih membingungkan dari "{activeDoc.title}" kepada{' '}
                            {docPersona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi'}.
                          </p>
                        ) : (
                          docChatHistory.map((m, i) => (
                            <div key={i} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                              <div
                                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2.5 ${
                                  m.sender === 'user' ? 'bk-accent-bg whitespace-pre-line' : 'bk-surface bk-text-primary'
                                }`}
                              >
                                {m.sender === 'user' ? m.content : <CleanChatText text={m.content} />}
                                {m.sender === 'ai' && m.visualScene && (
                                  <VisualConceptCanvas compact scenes={[m.visualScene]} />
                                )}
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

                  {/* KUIS */}
                  {activeStage === 'kuis' && (
                    <div className="py-8 text-center space-y-4 max-w-lg mx-auto">
                      {generatingQuiz ? (
                        <BkuyLoader
                          variant="compact"
                          steps={[
                            `Membaca isi materi "${activeDoc.title}"...`,
                            `Menyusun 5 soal ${activeDoc.subject} yang pas dengan materinya...`,
                            'Menyiapkan kunci jawaban & pembahasan lengkap...',
                          ]}
                          subtitle={activeDoc.subject}
                        />
                      ) : (
                        <>
                          <HelpCircle className="w-10 h-10 text-cyan-400 mx-auto" />
                          <h3 className="text-xl font-display font-bold bk-text-primary">Buat Kuis dari "{activeDoc.title}"</h3>
                          <p className="text-sm bk-text-secondary">
                            AI Question Generator akan membuat 5 soal {activeDoc.subject} yang sesuai isi materi ini lengkap dengan pembahasan dan analisis kesalahan.
                          </p>
                          <button
                            type="button"
                            disabled={generatingQuiz}
                            onClick={() => void handleCreateQuizFromDoc()}
                            className="px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
                          >
                            Generate Kuis Sekarang
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* FLASHCARDS */}
                  {activeStage === 'flashcards' && (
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

                  {/* MIND MAP */}
                  {activeStage === 'mindmap' && (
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

                  {/* CATATAN PRIBADI */}
                  {activeStage === 'catatan' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <form onSubmit={(e) => void handleSaveNote(e, { linkDoc: true })} className="space-y-3">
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
                        <h3 className="text-base font-display font-bold bk-text-primary">
                          Daftar Catatan ({docNotes.length})
                        </h3>
                        {docNotes.length === 0 ? (
                          <p className="text-xs bk-text-muted">Belum ada catatan pribadi.</p>
                        ) : (
                          <AnimatePresence mode="popLayout">
                            {docNotes.map((n) => (
                              <motion.div
                                key={n.id}
                                layout="position"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.96 }}
                                transition={{ duration: animDuration }}
                                className="bk-surface-elevated rounded-xl p-4 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <span className="text-sm font-semibold bk-text-primary block">{n.title}</span>
                                    <span className="text-[11px] bk-text-muted">{formatFirestoreTime(n.createdAt)}</span>
                                  </div>
                                  {confirmDeleteNoteId === n.id ? (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={deletingNoteId === n.id}
                                        onClick={() => void handleDeleteNote(n.id)}
                                        className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        Hapus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteNoteId(null)}
                                        className="px-2 py-1 rounded bk-surface text-[11px] bk-text-secondary cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Hapus catatan ${n.title}`}
                                      onClick={() => setConfirmDeleteNoteId(n.id)}
                                      className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <p className="text-xs bk-text-secondary whitespace-pre-line">{n.content}</p>
                              </motion.div>
                            ))}
                          </AnimatePresence>
                        )}
                      </div>
                    </div>
                  )}

                  {/* REFERENSI */}
                  {activeStage === 'referensi' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-1">
                          <h3 className="text-lg font-display font-bold bk-text-primary">Referensi &amp; Kutipan Sumber Asli</h3>
                          <p className="text-xs bk-text-muted">
                            Sorot kalimat penting pada referensi di bawah ini untuk otomatis tersimpan ke Smart Highlights.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAutoHighlightSave((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border whitespace-nowrap ${
                            autoHighlightSave
                              ? 'bg-amber-400/15 border-amber-300/45 text-amber-200'
                              : 'bk-surface-elevated border-transparent bk-text-secondary'
                          }`}
                        >
                          <Highlighter className="w-3.5 h-3.5 text-amber-300" />
                          Smart Highlights: {autoHighlightSave ? 'Otomatis' : 'Manual'}
                        </button>
                      </div>
                      {activeDoc.references && activeDoc.references.length > 0 ? (
                        <div className="space-y-3">
                          {activeDoc.references.map((ref, idx) => (
                            <div key={idx} className="bk-surface-elevated rounded-xl p-4 space-y-1.5">
                              <div className="text-xs font-semibold text-cyan-400">{ref.section}</div>
                              <SmartHighlightReader
                                text={ref.excerpt}
                                highlights={activeHighlightPoints}
                                autoSave={autoHighlightSave}
                                onHighlightSave={handleSaveSmartHighlight}
                                className="text-sm bk-text-secondary leading-relaxed"
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="bk-surface-elevated rounded-xl p-4">
                          <SmartHighlightReader
                            text={activeDoc.sourceExcerpt || 'Sumber berasal dari topik manual yang kamu masukkan.'}
                            highlights={activeHighlightPoints}
                            autoSave={autoHighlightSave}
                            onHighlightSave={handleSaveSmartHighlight}
                            className="text-sm bk-text-secondary leading-relaxed"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </section>
          ) : (
            <section className="bk-surface rounded-3xl p-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-cyan-400 mx-auto" />
              <h2 className="text-lg font-display font-bold bk-text-primary">Workspace Pembelajaran Siap</h2>
              <p className="text-sm bk-text-secondary max-w-md mx-auto">
                Unggah dokumen, tempel teks, atau masukkan topik di atas untuk melihat pembahasan bertahap lalu membuka kuis dan ringkasan.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
