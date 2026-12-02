import React, { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Edit3,
  History,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CleanChatText } from '../components/CleanChatText';
import { VisualConceptCanvas } from '../components/VisualConceptCanvas';
import { readApiJson } from '../lib/api';
import {
  appendTutorMessage,
  createTutorSession,
  decodeTutorMessageWithVisual,
  deleteAiMemory,
  encodeTutorMessageWithVisual,
  saveAiMemory,
  saveProcessedDocumentToVault,
  subscribeTutorMessages,
} from '../lib/firestoreHelpers';
import type {
  AiMemoryItem,
  ExplanationModeId,
  KnowledgeDocument,
  RoomFeatureId,
  TutorMessage,
  TutorPersonaId,
  TutorSession,
  VisualSceneSpec,
} from '../types/belajarkuy';

const BU_ELINA_IMG = '/src/assets/images/tutor_bu_elina_1796183028939.jpg';
const KAK_HANDI_IMG = '/src/assets/images/tutor_kak_handi_1796183029460.jpg';

interface AiTutorPageProps {
  documents: KnowledgeDocument[];
  memories: AiMemoryItem[];
  sessions: TutorSession[];
}

const MODES: Array<{ id: ExplanationModeId; label: string }> = [
  { id: 'super_simple', label: 'Super Simple' },
  { id: 'step_by_step', label: 'Langkah Bertahap' },
  { id: 'analogy', label: 'Analogi Sehari-hari' },
  { id: 'deep_learning', label: 'Mendalam' },
  { id: 'academic', label: 'Akademis' },
  { id: 'socratic', label: 'Tanya Balik (Socratic)' },
  { id: 'practical', label: 'Praktik Nyata' },
];

const ROOM_FEATURES: Array<{ id: RoomFeatureId; label: string }> = [
  { id: 'tutor', label: 'Belajar Pribadi' },
  { id: 'debate', label: 'Latih Argumen' },
  { id: 'research', label: 'Bantu Riset / Skripsi' },
  { id: 'real_life', label: 'Terapan Sehari-hari' },
];

export function AiTutorPage({ documents, memories, sessions }: AiTutorPageProps) {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const [persona, setPersona] = useState<TutorPersonaId>('bu_elina');
  const [mode, setMode] = useState<ExplanationModeId>('step_by_step');
  const [roomFeature, setRoomFeature] = useState<RoomFeatureId>('tutor');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Voice & Visual Tutor state
  const [listening, setListening] = useState(false);
  const [voiceSpeakEnabled, setVoiceSpeakEnabled] = useState(false);
  const [includeVisual, setIncludeVisual] = useState(true);
  const [visualizingMsgId, setVisualizingMsgId] = useState<string | null>(null);
  const [manualVisualByMsgId, setManualVisualByMsgId] = useState<Record<string, VisualSceneSpec>>({});

  // Collapsible drawers (keep chat spacious)
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'sessions' | 'memory' | 'settings'>('none');
  const [editingMemory, setEditingMemory] = useState<AiMemoryItem | null>(null);
  const [memSubject, setMemSubject] = useState('');
  const [memTopic, setMemTopic] = useState('');
  const [memUnderstood, setMemUnderstood] = useState('');
  const [memNeeds, setMemNeeds] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
      setPersona(sessions[0].persona);
      setMode(sessions[0].mode);
      if (sessions[0].roomFeature) setRoomFeature(sessions[0].roomFeature);
    }
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (!firebaseUser || !activeSessionId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeTutorMessages(firebaseUser.uid, activeSessionId, setMessages);
    return () => unsub();
  }, [firebaseUser, activeSessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const speakReply = (text: string) => {
    if (!voiceSpeakEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[#*_`]/g, '').slice(0, 600);
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'id-ID';
    utter.rate = 1;
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast('Mikrofon Tidak Didukung', 'Browser Anda belum mendukung input suara. Gunakan ketik teks.', 'info');
      return;
    }
    if (listening) {
      setListening(false);
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = 'id-ID';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const handleNewSession = async () => {
    if (!firebaseUser) return;
    const title = `${persona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi'} · ${ROOM_FEATURES.find((r) => r.id === roomFeature)?.label}`;
    const id = await createTutorSession(firebaseUser.uid, {
      persona,
      mode,
      title,
      documentId: selectedDocId || undefined,
      roomFeature,
    });
    setActiveSessionId(id);
    setActiveDrawer('none');
  };

  const sendMessageText = async (rawText: string, overrideDocContext?: string, overrideDocId?: string) => {
    if (!firebaseUser || !rawText.trim() || sending) return;
    const userText = rawText.trim();
    setSending(true);

    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        sessionId = await createTutorSession(firebaseUser.uid, {
          persona,
          mode,
          title: userText.slice(0, 60),
          documentId: overrideDocId || selectedDocId || undefined,
          roomFeature,
        });
        setActiveSessionId(sessionId);
      }

      await appendTutorMessage(firebaseUser.uid, sessionId, {
        sender: 'user',
        content: userText,
      });

      const activeDoc = documents.find((d) => d.id === (overrideDocId || selectedDocId));
      const docContext =
        overrideDocContext ||
        (activeDoc
          ? `Judul: ${activeDoc.title}\nRingkasan: ${activeDoc.summary}\nSumber: ${activeDoc.sourceExcerpt || ''}`
          : undefined);
      const memorySummary = memories
        .slice(0, 5)
        .map((m) => `[${m.subject} - ${m.topic}] Paham: ${m.understoodConcepts} | Perlu latihan: ${m.needsPractice}`)
        .join('\n');

      const resp = await authorizedFetch('/api/ai/tutor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persona,
          mode,
          roomFeature,
          message: userText,
          history: messages.slice(-10).map((m) => ({
            sender: m.sender,
            content: decodeTutorMessageWithVisual(m.content).text,
          })),
          includeVisual,
          documentContext: docContext,
          memoryContext: memorySummary || undefined,
          educationLevel: profile?.educationLevel,
        }),
      });

      const data = await readApiJson<{ reply: string; visualScene?: VisualSceneSpec }>(resp);

      await appendTutorMessage(firebaseUser.uid, sessionId, {
        sender: 'ai',
        persona,
        content: encodeTutorMessageWithVisual(data.reply, data.visualScene),
      });

      speakReply(data.reply);

      if (messages.length === 0) {
        await awardLearningActivity({
          xpDelta: 25,
          studyMinutesDelta: 10,
          badgeId: 'critical_thinker',
          reason: `Diskusi dengan ${persona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi'}`,
        });
      }
    } catch (error) {
      pushToast('Gagal Mengirim', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    await sendMessageText(text);
  };

  const handleQuickUploadInTutor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser || uploadingFile || sending) return;

    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append('educationLevel', profile?.educationLevel || 'Umum');
      formData.append('file', file);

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
        title: data.title || file.name,
        subject: data.subject || 'Umum',
        educationLevel: data.educationLevel || profile?.educationLevel || 'Umum',
        language: data.language || 'Indonesia',
        sourceType: data.sourceType || 'text',
        fileName: data.fileName || file.name,
        fileSize: data.fileSize || file.size,
        summary: data.summary || 'Materi dokumen telah diproses.',
        deepExplanation: data.deepExplanation || '',
        sourceExcerpt: data.sourceExcerpt || '',
        learningObjectives: data.learningObjectives || [],
        concepts: data.concepts || [],
        tags: data.tags || [],
        flashcards: data.flashcards || [],
        mindMap: data.mindMap || { center: data.title || file.name, branches: [] },
        references: data.references || [],
      });

      setSelectedDocId(newDocId);
      await awardLearningActivity({
        xpDelta: 60,
        studyMinutesDelta: 10,
        documentsDelta: 1,
        badgeId: 'knowledge_seeker',
        reason: `Dokumen "${data.title || file.name}" diunggah di AI Tutor`,
      });

      const docCtx = `Judul: ${data.title || file.name}\nRingkasan: ${data.summary || ''}\nSumber: ${data.sourceExcerpt || ''}\nPembahasan: ${data.deepExplanation || ''}`;
      await sendMessageText(
        `Saya baru mengunggah "${file.name}". Tolong jelaskan intinya secara singkat dan jelas.`,
        docCtx,
        newDocId
      );
    } catch (error) {
      pushToast('Unggah Dokumen Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !memTopic.trim()) return;
    await saveAiMemory(
      firebaseUser.uid,
      {
        subject: memSubject.trim() || 'Umum',
        topic: memTopic.trim(),
        understoodConcepts: memUnderstood.trim() || 'Konsep dasar',
        needsPractice: memNeeds.trim() || 'Latihan soal cerita',
      },
      editingMemory?.id
    );
    setEditingMemory(null);
    setMemSubject('');
    setMemTopic('');
    setMemUnderstood('');
    setMemNeeds('');
    pushToast('Memori AI Diperbarui', 'BelajarKuy menyesuaikan sesi berikutnya berdasarkan koreksimu.', 'success');
  };

  const handleVisualizeExistingMessage = async (msgId: string, plainText: string) => {
    if (!plainText.trim() || visualizingMsgId) return;
    setVisualizingMsgId(msgId);
    try {
      const activeDoc = documents.find((d) => d.id === selectedDocId);
      const resp = await authorizedFetch('/api/ai/visualize-topic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeDoc?.title || plainText.slice(0, 70),
          subject: activeDoc?.subject || 'Umum',
          context: plainText.slice(0, 2500),
          educationLevel: profile?.educationLevel,
        }),
      });
      const data = await readApiJson<{ visualScene: VisualSceneSpec }>(resp);
      if (data.visualScene) {
        setManualVisualByMsgId((prev) => ({ ...prev, [msgId]: data.visualScene }));
      }
    } catch (error) {
      pushToast('Gagal Membuat Visual', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setVisualizingMsgId(null);
    }
  };

  const tutorName = persona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi';
  const tutorAvatar = persona === 'bu_elina' ? BU_ELINA_IMG : KAK_HANDI_IMG;
  const activeDocTitle = documents.find((d) => d.id === selectedDocId)?.title;

  return (
    <div className="space-y-4">
      <section className="bk-surface rounded-3xl flex flex-col min-h-[640px] lg:h-[calc(100vh-10.5rem)] overflow-hidden">
        {/* Clean Single-Row Chat Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b bk-border flex flex-wrap items-center justify-between gap-3">
          {/* Tutor Switcher */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="inline-flex p-1 rounded-2xl bk-surface-elevated gap-1">
              <button
                type="button"
                onClick={() => setPersona('bu_elina')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  persona === 'bu_elina' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
                }`}
              >
                <img
                  src={BU_ELINA_IMG}
                  alt="Bu Elina"
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
                Bu Elina
              </button>
              <button
                type="button"
                onClick={() => setPersona('kak_handi')}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  persona === 'kak_handi' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
                }`}
              >
                <img
                  src={KAK_HANDI_IMG}
                  alt="Kak Handi"
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
                Kak Handi
              </button>
            </div>
            <span className="hidden md:inline text-xs bk-text-muted truncate">
              {persona === 'bu_elina' ? 'Sabar & terstruktur' : 'Santai ala Jaksel & tajam'}
              {activeDocTitle ? ` · Materi: ${activeDocTitle}` : ''}
            </span>
          </div>

          {/* Utility Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleNewSession()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bk-surface-elevated text-xs font-medium bk-text-primary hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Sesi Baru
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap ${
                activeDrawer === 'settings' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Gaya & Materi
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === 'sessions' ? 'none' : 'sessions'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap ${
                activeDrawer === 'sessions' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Riwayat ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === 'memory' ? 'none' : 'memory'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap ${
                activeDrawer === 'memory' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              Memori
            </button>
            <button
              type="button"
              onClick={() => setIncludeVisual((v) => !v)}
              title="Sertakan visualisasi kanvas otomatis saat menjelaskan"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap ${
                includeVisual ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Visual Kanvas
            </button>
            <button
              type="button"
              aria-label={voiceSpeakEnabled ? 'Matikan suara tutor' : 'Aktifkan suara tutor'}
              onClick={() => {
                setVoiceSpeakEnabled((v) => !v);
                if (voiceSpeakEnabled && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              className={`p-2 rounded-xl cursor-pointer ${
                voiceSpeakEnabled ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              {voiceSpeakEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Collapsible Drawer (Settings / Sessions / Memory) */}
        {activeDrawer !== 'none' && (
          <div className="px-4 sm:px-6 py-4 border-b bk-border bk-surface-elevated space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold bk-text-primary">
                {activeDrawer === 'settings' && 'Pengaturan Gaya Belajar & Konteks Materi'}
                {activeDrawer === 'sessions' && 'Pilih Riwayat Sesi Belajar'}
                {activeDrawer === 'memory' && 'AI Learning Memory (Catatan Pemahamanmu)'}
              </span>
              <button
                type="button"
                aria-label="Tutup panel"
                onClick={() => setActiveDrawer('none')}
                className="p-1 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeDrawer === 'settings' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] bk-text-muted mb-1">Mode Penjelasan</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as ExplanationModeId)}
                    className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  >
                    {MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] bk-text-muted mb-1">Fokus Ruang</label>
                  <select
                    value={roomFeature}
                    onChange={(e) => setRoomFeature(e.target.value as RoomFeatureId)}
                    className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  >
                    {ROOM_FEATURES.map((rf) => (
                      <option key={rf.id} value={rf.id}>
                        {rf.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] bk-text-muted mb-1">Materi Knowledge Vault</label>
                  <select
                    value={selectedDocId}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  >
                    <option value="">Umum (tanpa dokumen khusus)</option>
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({d.subject})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {activeDrawer === 'sessions' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto">
                {sessions.length === 0 ? (
                  <p className="text-xs bk-text-muted">Belum ada sesi tersimpan.</p>
                ) : (
                  sessions.slice(0, 12).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setActiveSessionId(s.id);
                        setPersona(s.persona);
                        setMode(s.mode);
                        setActiveDrawer('none');
                      }}
                      className={`text-left px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                        activeSessionId === s.id ? 'bk-accent-bg' : 'bk-surface bk-text-secondary hover:bk-text-primary'
                      }`}
                    >
                      <div className="font-medium truncate">{s.title}</div>
                      <div className="text-[11px] opacity-80">
                        {s.persona === 'bu_elina' ? 'Bu Elina' : 'Kak Handi'}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {activeDrawer === 'memory' && (
              <div className="space-y-3">
                <form onSubmit={handleSaveMemory} className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    type="text"
                    required
                    value={memSubject}
                    onChange={(e) => setMemSubject(e.target.value)}
                    placeholder="Mata Pelajaran"
                    className="px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  />
                  <input
                    type="text"
                    required
                    value={memTopic}
                    onChange={(e) => setMemTopic(e.target.value)}
                    placeholder="Topik"
                    className="px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  />
                  <input
                    type="text"
                    value={memUnderstood}
                    onChange={(e) => setMemUnderstood(e.target.value)}
                    placeholder="Sudah dipahami"
                    className="px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={memNeeds}
                      onChange={(e) => setMemNeeds(e.target.value)}
                      placeholder="Perlu dilatih"
                      className="flex-1 px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                    />
                    <button type="submit" className="px-3 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer">
                      {editingMemory ? 'Ubah' : 'Simpan'}
                    </button>
                  </div>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                  {memories.map((mem) => (
                    <div key={mem.id} className="bk-surface rounded-xl px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-cyan-400 truncate">
                          {mem.subject} · {mem.topic}
                        </div>
                        <div className="bk-text-secondary truncate">Paham: {mem.understoodConcepts}</div>
                        <div className="text-amber-300 truncate">Latih: {mem.needsPractice}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemory(mem);
                            setMemSubject(mem.subject);
                            setMemTopic(mem.topic);
                            setMemUnderstood(mem.understoodConcepts);
                            setMemNeeds(mem.needsPractice);
                          }}
                          className="p-1 hover:bg-white/10 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => firebaseUser && void deleteAiMemory(firebaseUser.uid, mem.id)}
                          className="p-1 hover:bg-white/10 rounded text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Chat Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
          {messages.length === 0 && (
            <div className="py-10 text-center space-y-4 max-w-lg mx-auto">
              <img
                src={tutorAvatar}
                alt={tutorName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover mx-auto"
              />
              <p className="text-sm bk-text-secondary leading-relaxed">
                {persona === 'bu_elina'
                  ? 'Halo Nak! Bu Elina siap bantu menjelaskan materi dengan pelan, jelas, dan langsung ke intinya.'
                  : 'Yo! Kak Handi siap nemenin belajar. Mau bahas materi apa atau foto soal mana yang bikin bingung?'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {[
                  'Jelaskan materi ini singkat pakai contoh sehari-hari',
                  'Beri 1 latihan soal bertahap',
                  'Bantu pahami soal UTBK / SNBT',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="px-3 py-1.5 rounded-xl bk-surface-elevated text-xs bk-text-secondary hover:bk-text-primary cursor-pointer transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              {roomFeature === 'research' && (
                <p className="text-xs text-amber-300 bk-surface-elevated rounded-xl p-3">
                  Mode Riset: AI membantu struktur berpikir & metodologi tanpa mengarang sitasi jurnal.
                </p>
              )}
            </div>
          )}

          {messages.map((m) => {
            const isUser = m.sender === 'user';
            const msgAvatar = (m.persona || persona) === 'kak_handi' ? KAK_HANDI_IMG : BU_ELINA_IMG;
            const msgName = (m.persona || persona) === 'kak_handi' ? 'Kak Handi' : 'Bu Elina';

            if (isUser) {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[80%] sm:max-w-[70%] rounded-2xl rounded-tr-sm px-4 py-3 text-sm bk-accent-bg leading-relaxed whitespace-pre-line font-apple-emoji">
                    {m.content}
                  </div>
                </div>
              );
            }

            const decoded = decodeTutorMessageWithVisual(m.content);
            const msgVisual = decoded.visualScene || manualVisualByMsgId[m.id];

            return (
              <div key={m.id} className="flex items-start gap-3">
                <img
                  src={msgAvatar}
                  alt={msgName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
                />
                <div className="max-w-[90%] sm:max-w-[78ch] rounded-2xl rounded-tl-sm px-4 py-3 text-sm bk-surface-elevated bk-text-primary space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-cyan-400">{msgName}</span>
                    {!msgVisual && (
                      <button
                        type="button"
                        disabled={visualizingMsgId === m.id}
                        onClick={() => void handleVisualizeExistingMessage(m.id, decoded.text)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bk-surface text-[11px] font-medium text-cyan-300 hover:bg-white/10 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className={`w-3 h-3 ${visualizingMsgId === m.id ? 'animate-spin' : ''}`} />
                        {visualizingMsgId === m.id ? 'Menyusun Visual...' : 'Visualkan Penjelasan'}
                      </button>
                    )}
                  </div>
                  <CleanChatText text={decoded.text} />
                  {msgVisual && <VisualConceptCanvas compact scenes={[msgVisual]} />}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-center gap-2 text-xs bk-text-muted pl-11">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {tutorName} sedang mengetik...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Clean Composer */}
        <form onSubmit={handleSend} className="px-4 sm:px-6 py-3.5 border-t bk-border flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.txt,.csv,.md,.jpg,.jpeg,.png,.webp,.heic,.heif"
            className="hidden"
            onChange={(e) => void handleQuickUploadInTutor(e)}
          />
          <button
            type="button"
            title="Unggah foto soal atau dokumen"
            aria-label="Unggah foto soal atau dokumen"
            disabled={uploadingFile || sending}
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer disabled:opacity-50"
          >
            {uploadingFile ? <Loader2 className="w-4 h-4 animate-spin text-cyan-400" /> : <Paperclip className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Rekam suara pertanyaan"
            onClick={toggleMic}
            className={`p-2.5 rounded-xl cursor-pointer ${
              listening ? 'bg-rose-600 text-white' : 'bk-surface-elevated bk-text-secondary'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              uploadingFile
                ? 'Membaca file & mengekstrak materi...'
                : `Tanya ${tutorName} atau unggah foto soal...`
            }
            className="flex-1 px-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || uploadingFile || !input.trim()}
            className="px-4 py-2.5 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            Kirim
          </button>
        </form>
      </section>
    </div>
  );
}
