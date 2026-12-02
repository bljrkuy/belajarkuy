import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  serverTimestamp,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getLevelForXp, SUBJECT_CHANNELS } from './levels';
import type {
  AdminLetter,
  AiMemoryItem,
  AnnouncementItem,
  CertificateRecord,
  CommunityMessage,
  CommunityPoll,
  CommunityRoom,
  KnowledgeDocument,
  KnowledgeNode,
  LeaderboardEntry,
  AdminLeaderboardEntry,
  PollVote,
  QuizRecord,
  ReviewItem,
  StudySchedule,
  TutorMessage,
  TutorSession,
  UserNote,
  UserNotification,
  UserProfile,
  VisualSceneSpec,
} from '../types/belajarkuy';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') return Date.parse(ts) || 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

export function formatFirestoreTime(ts: unknown): string {
  const ms = toMillis(ts);
  if (!ms) return 'Baru saja';
  return new Date(ms).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function subscribeUserCollection<T extends object>(
  uid: string,
  subcollection: string,
  onData: (items: T[]) => void,
  orderField = 'createdAt',
  ascending = false
): Unsubscribe {
  const path = `users/${uid}/${subcollection}`;
  const q = query(
    collection(db, 'users', uid, subcollection),
    where('uid', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const sortMs =
          d.metadata?.hasPendingWrites && !raw[orderField]
            ? Date.now() + 86_400_000
            : toMillis(raw[orderField]);
        return { id: d.id, ...raw, __sortMs: sortMs } as unknown as T & { __sortMs: number };
      });
      items.sort((a, b) => {
        const diff = a.__sortMs - b.__sortMs;
        return ascending ? diff : -diff;
      });
      onData(items.map(({ __sortMs: _omit, ...rest }) => rest as unknown as T));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

const ALLOWED_SOURCE_TYPES = new Set(['pdf', 'docx', 'pptx', 'xlsx', 'image', 'text', 'topic']);
const ALLOWED_QUIZ_TYPES = new Set(['daily', 'weekly', 'topic', 'chapter', 'random', 'practice_exam', 'hots', 'essay']);
const ALLOWED_DIFFICULTIES = new Set(['Mudah', 'Sedang', 'Sulit', 'HOTS']);

function nonEmptyString(val: unknown, fallback: string, maxLen: number): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return (s || fallback).slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function sanitizeVisualScenes(scenes?: VisualSceneSpec[]): VisualSceneSpec[] {
  if (!Array.isArray(scenes)) return [];
  return scenes
    .filter((sc) => sc && typeof sc === 'object' && typeof sc.kind === 'string' && typeof sc.title === 'string' && sc.title.trim().length > 0)
    .slice(0, 3)
    .map((sc) => stripUndefinedDeep(sc));
}

const TUTOR_VISUAL_START = '[BKUY_VISUAL]';
const TUTOR_VISUAL_END = '[/BKUY_VISUAL]';

export function encodeTutorMessageWithVisual(text: string, visualScene?: VisualSceneSpec): string {
  const cleanText = (text || '').trim();
  if (!visualScene) return cleanText.slice(0, 20000);
  const sanitized = sanitizeVisualScenes([visualScene])[0];
  if (!sanitized) return cleanText.slice(0, 20000);
  const block = `\n\n${TUTOR_VISUAL_START}${JSON.stringify(sanitized)}${TUTOR_VISUAL_END}`;
  if (cleanText.length + block.length <= 19800) {
    return `${cleanText}${block}`;
  }
  const availableTextLen = Math.max(200, 19800 - block.length);
  if (block.length > 18500) {
    return cleanText.slice(0, 20000);
  }
  return `${cleanText.slice(0, availableTextLen).trim()}${block}`;
}

export function decodeTutorMessageWithVisual(rawContent: string): {
  text: string;
  visualScene?: VisualSceneSpec;
} {
  const raw = rawContent || '';
  const startIdx = raw.indexOf(TUTOR_VISUAL_START);
  const endIdx = raw.indexOf(TUTOR_VISUAL_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { text: raw };
  }
  const jsonSlice = raw.slice(startIdx + TUTOR_VISUAL_START.length, endIdx).trim();
  const cleanText = `${raw.slice(0, startIdx)}${raw.slice(endIdx + TUTOR_VISUAL_END.length)}`.trim();
  try {
    const parsed = JSON.parse(jsonSlice) as VisualSceneSpec;
    const valid = sanitizeVisualScenes([parsed])[0];
    return { text: cleanText, visualScene: valid };
  } catch {
    return { text: cleanText || raw };
  }
}

export async function saveProcessedDocumentToVault(
  uid: string,
  payload: Omit<KnowledgeDocument, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = `users/${uid}/documents`;
  const safeTitle = nonEmptyString(payload.title, 'Materi Belajar Baru', 200);
  const safeSubject = nonEmptyString(payload.subject, 'Umum', 80);
  const safeSummary = nonEmptyString(payload.summary, 'Ringkasan materi belajar telah diproses oleh AI Learning Brain.', 12000);
  const safeSourceType = ALLOWED_SOURCE_TYPES.has(payload.sourceType) ? payload.sourceType : 'text';

  const safeConcepts = Array.isArray(payload.concepts)
    ? payload.concepts
        .filter((c) => c && typeof c === 'object')
        .map((c) => ({
          label: nonEmptyString(c.label, 'Konsep Kunci', 120),
          definition: typeof c.definition === 'string' ? c.definition.trim().slice(0, 1000) : '',
          formula: typeof c.formula === 'string' ? c.formula.trim().slice(0, 300) : '',
          relatedLabels: Array.isArray(c.relatedLabels)
            ? c.relatedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
            : [],
        }))
        .slice(0, 40)
    : [];

  const safeFlashcards = Array.isArray(payload.flashcards)
    ? payload.flashcards
        .filter((f) => f && typeof f.front === 'string' && typeof f.back === 'string' && f.front.trim() && f.back.trim())
        .map((f) => ({ front: f.front.trim().slice(0, 500), back: f.back.trim().slice(0, 1000) }))
        .slice(0, 40)
    : [];

  const safeBranches = Array.isArray(payload.mindMap?.branches)
    ? payload.mindMap.branches
        .filter((b) => b && typeof b.title === 'string' && b.title.trim())
        .map((b) => ({
          title: b.title.trim().slice(0, 120),
          children: Array.isArray(b.children)
            ? b.children.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 160)).slice(0, 15)
            : [],
        }))
        .slice(0, 15)
    : [];

  const safeVisualScenes = sanitizeVisualScenes(payload.mindMap?.visualScenes);
  const safeMindMap: {
    center: string;
    branches: Array<{ title: string; children: string[] }>;
    visualScenes?: VisualSceneSpec[];
  } = {
    center: nonEmptyString(payload.mindMap?.center, safeTitle, 160),
    branches: safeBranches,
  };
  if (safeVisualScenes.length > 0) {
    safeMindMap.visualScenes = safeVisualScenes;
  }

  const safeReferences = Array.isArray(payload.references)
    ? payload.references
        .filter((r) => r && typeof r.section === 'string' && typeof r.excerpt === 'string' && r.section.trim() && r.excerpt.trim())
        .map((r) => ({
          section: r.section.trim().slice(0, 200),
          excerpt: r.excerpt.trim().slice(0, 2000),
        }))
        .slice(0, 30)
    : [];

  const safeLearningObjectives = Array.isArray(payload.learningObjectives)
    ? payload.learningObjectives
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 400))
        .slice(0, 20)
    : [];

  const safeTags = Array.isArray(payload.tags)
    ? payload.tags
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 60))
        .slice(0, 20)
    : [];

  try {
    const docRef = await addDoc(collection(db, 'users', uid, 'documents'), {
      uid,
      title: safeTitle,
      subject: safeSubject,
      educationLevel: nonEmptyString(payload.educationLevel, 'Umum', 40),
      language: nonEmptyString(payload.language, 'Indonesia', 40),
      sourceType: safeSourceType,
      fileName: nonEmptyString(payload.fileName, 'Materi', 200),
      fileSize: Math.max(0, Math.round(Number(payload.fileSize) || 0)),
      summary: safeSummary,
      deepExplanation: (typeof payload.deepExplanation === 'string' ? payload.deepExplanation.trim() : '').slice(0, 25000),
      sourceExcerpt: (typeof payload.sourceExcerpt === 'string' ? payload.sourceExcerpt.trim() : '').slice(0, 15000),
      learningObjectives: safeLearningObjectives,
      concepts: safeConcepts,
      tags: safeTags,
      flashcards: safeFlashcards,
      mindMap: safeMindMap,
      references: safeReferences,
      masteryScore: 35,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const c of safeConcepts.slice(0, 10)) {
      if (!c.label.trim()) continue;
      try {
        await addDoc(collection(db, 'users', uid, 'knowledgeNodes'), {
          uid,
          label: c.label.slice(0, 120),
          subject: safeSubject,
          definition: (c.definition || '').slice(0, 1000),
          formula: (c.formula || '').slice(0, 300),
          documentId: docRef.id,
          relatedLabels: (c.relatedLabels || []).map((x) => x.slice(0, 120)).slice(0, 20),
          mastery: 35,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Ignore non-fatal individual concept node sync errors
      }
    }

    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveDocumentVisualScenes(
  uid: string,
  docId: string,
  currentMindMap: KnowledgeDocument['mindMap'] | undefined,
  visualScenes: VisualSceneSpec[]
) {
  const path = `users/${uid}/documents/${docId}`;
  const cleanScenes = sanitizeVisualScenes(visualScenes);
  const nextMindMap = {
    center: nonEmptyString(currentMindMap?.center, 'Peta Konsep Belajar', 160),
    branches: Array.isArray(currentMindMap?.branches) ? currentMindMap.branches : [],
    ...(cleanScenes.length > 0 ? { visualScenes: cleanScenes } : {}),
  };
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', docId), {
      mindMap: nextMindMap,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVaultDocument(uid: string, docId: string) {
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/documents/${docId}`);
  }
}

export async function createTutorSession(
  uid: string,
  data: Pick<TutorSession, 'persona' | 'mode' | 'title' | 'documentId' | 'roomFeature'>
): Promise<string> {
  const path = `users/${uid}/tutorSessions`;
  try {
    const docData: Record<string, unknown> = {
      uid,
      persona: data.persona === 'kak_handi' ? 'kak_handi' : 'bu_elina',
      mode: data.mode,
      title: nonEmptyString(data.title, 'Sesi Belajar AI Tutor', 160),
      roomFeature: data.roomFeature || 'tutor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (data.documentId) docData.documentId = data.documentId;
    const ref = await addDoc(collection(db, 'users', uid, 'tutorSessions'), docData);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function appendTutorMessage(
  uid: string,
  sessionId: string,
  msg: { sender: 'user' | 'ai'; persona?: 'bu_elina' | 'kak_handi'; content: string }
) {
  const path = `users/${uid}/tutorSessions/${sessionId}/messages`;
  try {
    const payload: Record<string, unknown> = {
      uid,
      sender: msg.sender,
      content: nonEmptyString(msg.content, 'Pesan', 20000),
      createdAt: serverTimestamp(),
    };
    if (msg.persona) payload.persona = msg.persona;
    await addDoc(collection(db, 'users', uid, 'tutorSessions', sessionId, 'messages'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeTutorMessages(
  uid: string,
  sessionId: string,
  onData: (msgs: TutorMessage[]) => void
): Unsubscribe {
  const path = `users/${uid}/tutorSessions/${sessionId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'tutorSessions', sessionId, 'messages'),
    where('uid', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as TutorMessage);
      msgs.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onData(msgs);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveQuizDraft(
  uid: string,
  quiz: Omit<QuizRecord, 'id' | 'uid' | 'status' | 'createdAt'>
): Promise<string> {
  const path = `users/${uid}/quizzes`;
  try {
    const safeQuestions = Array.isArray(quiz.questions) ? quiz.questions.slice(0, 30) : [];
    if (safeQuestions.length === 0) {
      throw new Error('Daftar soal kuis kosong. Silakan coba buat ulang.');
    }
    const data: Record<string, unknown> = {
      uid,
      title: nonEmptyString(quiz.title, 'Latihan Soal BelajarKuy', 200),
      subject: nonEmptyString(quiz.subject, 'Umum', 80),
      quizType: ALLOWED_QUIZ_TYPES.has(quiz.quizType) ? quiz.quizType : 'topic',
      difficulty: ALLOWED_DIFFICULTIES.has(quiz.difficulty) ? quiz.difficulty : 'Sedang',
      questions: safeQuestions,
      totalQuestions: safeQuestions.length,
      status: 'in_progress',
      createdAt: serverTimestamp(),
    };
    if (quiz.documentId) data.documentId = quiz.documentId;
    const ref = await addDoc(collection(db, 'users', uid, 'quizzes'), data);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function completeQuizRecord(
  uid: string,
  quizId: string,
  result: {
    answers: Record<string, string>;
    score: number;
    correctCount: number;
    totalQuestions: number;
    diagnosticFeedback: string;
    weakConcepts: string[];
  }
) {
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'quizzes', quizId), {
      answers: result.answers || {},
      score: Math.min(100, Math.max(0, Math.round(Number(result.score) || 0))),
      correctCount: Math.max(0, Math.round(Number(result.correctCount) || 0)),
      totalQuestions: Math.max(1, Math.round(Number(result.totalQuestions) || 1)),
      diagnosticFeedback: nonEmptyString(result.diagnosticFeedback, 'Evaluasi selesai.', 5000),
      weakConcepts: Array.isArray(result.weakConcepts)
        ? result.weakConcepts.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
        : [],
      status: 'completed',
      completedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuizRecord(uid: string, quizId: string) {
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'quizzes', quizId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAiMemory(
  uid: string,
  memory: Omit<AiMemoryItem, 'id' | 'uid' | 'updatedAt'>,
  existingId?: string
) {
  const path = `users/${uid}/aiMemory`;
  const safeTopic = nonEmptyString(memory.topic, 'Topik Belajar', 160);
  const safeUnderstood = nonEmptyString(memory.understoodConcepts, 'Konsep dasar materi', 2000);
  const safeNeeds = nonEmptyString(memory.needsPractice, 'Latihan soal penerapan bertahap', 2000);
  const safeRecommended = (typeof memory.recommendedAction === 'string' ? memory.recommendedAction : '').slice(0, 1000);

  try {
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'aiMemory', existingId), {
        topic: safeTopic,
        understoodConcepts: safeUnderstood,
        needsPractice: safeNeeds,
        recommendedAction: safeRecommended,
        updatedAt: serverTimestamp(),
      });
    } else {
      await addDoc(collection(db, 'users', uid, 'aiMemory'), {
        uid,
        subject: nonEmptyString(memory.subject, 'Umum', 80),
        topic: safeTopic,
        understoodConcepts: safeUnderstood,
        needsPractice: safeNeeds,
        recommendedAction: safeRecommended,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAiMemory(uid: string, memoryId: string) {
  try {
    await deleteDoc(doc(db, 'users', uid, 'aiMemory', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/aiMemory/${memoryId}`);
  }
}

export async function createStudySchedule(
  uid: string,
  item: Omit<StudySchedule, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
) {
  const path = `users/${uid}/schedules`;
  try {
    const data: Record<string, unknown> = {
      uid,
      title: item.title.slice(0, 180),
      subject: item.subject.slice(0, 80),
      scheduledDate: item.scheduledDate,
      scheduledTime: item.scheduledTime || '19:00',
      durationMinutes: Math.min(480, Math.max(5, Math.round(item.durationMinutes))),
      kind: item.kind,
      repetitionIntervalDays: Math.max(0, Math.round(item.repetitionIntervalDays ?? 1)),
      confidence: Math.min(5, Math.max(1, Math.round(item.confidence ?? 3))),
      completed: item.completed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (item.documentId) data.documentId = item.documentId;
    await addDoc(collection(db, 'users', uid, 'schedules'), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleScheduleCompletion(uid: string, item: StudySchedule) {
  const path = `users/${uid}/schedules/${item.id}`;
  try {
    const nextCompleted = !item.completed;
    const nextInterval = nextCompleted
      ? Math.max(1, (item.repetitionIntervalDays || 1) * 2)
      : item.repetitionIntervalDays || 1;
    await updateDoc(doc(db, 'users', uid, 'schedules', item.id), {
      completed: nextCompleted,
      repetitionIntervalDays: nextInterval,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudySchedule(uid: string, scheduleId: string) {
  try {
    await deleteDoc(doc(db, 'users', uid, 'schedules', scheduleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}/schedules/${scheduleId}`);
  }
}

export async function saveUserNote(uid: string, note: { title: string; content: string; documentId?: string }): Promise<string> {
  const path = `users/${uid}/notes`;
  const cleanTitle = nonEmptyString(note.title, 'Catatan Belajar', 180);
  const cleanContent = nonEmptyString(note.content, 'Ringkasan catatan pribadi.', 15000);
  try {
    const data: Record<string, unknown> = {
      uid,
      title: cleanTitle,
      content: cleanContent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (note.documentId) data.documentId = note.documentId.slice(0, 128);
    const ref = await addDoc(collection(db, 'users', uid, 'notes'), data);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserNote(uid: string, noteId: string) {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function parseSmartHighlightPoints(content: string): string[] {
  return (content || '')
    .split(/\n+/)
    .map((line) => line.replace(/^\d+[.)]\s*/, '').replace(/^[-*•]\s*/, '').trim())
    .filter((line) => line.length > 0);
}

export async function upsertSmartHighlightNote(
  uid: string,
  params: {
    documentId: string;
    documentTitle: string;
    highlightText: string;
    existingNotes: UserNote[];
  }
): Promise<{ noteId: string; totalPoints: number; alreadySaved: boolean }> {
  const cleanSnippet = params.highlightText.replace(/\s+/g, ' ').trim().slice(0, 600);
  if (cleanSnippet.length < 4) {
    throw new Error('Sorot kalimat minimal beberapa kata untuk disimpan.');
  }

  const existingHighlightNote = params.existingNotes.find(
    (n) => n.documentId === params.documentId && n.title.startsWith('Smart Highlights:')
  );

  if (existingHighlightNote) {
    const existingPoints = parseSmartHighlightPoints(existingHighlightNote.content);
    const duplicate = existingPoints.some(
      (pt) => pt.toLowerCase() === cleanSnippet.toLowerCase()
    );
    if (duplicate) {
      return {
        noteId: existingHighlightNote.id,
        totalPoints: existingPoints.length,
        alreadySaved: true,
      };
    }

    const nextPoints = [...existingPoints, cleanSnippet];
    let formatted = nextPoints.map((pt, i) => `${i + 1}. ${pt}`).join('\n');
    while (formatted.length > 14800 && nextPoints.length > 1) {
      nextPoints.shift();
      formatted = nextPoints.map((pt, i) => `${i + 1}. ${pt}`).join('\n');
    }

    const notePath = `users/${uid}/notes/${existingHighlightNote.id}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'notes', existingHighlightNote.id), {
        title: existingHighlightNote.title.slice(0, 180),
        content: formatted.slice(0, 15000),
        updatedAt: serverTimestamp(),
      });
      return {
        noteId: existingHighlightNote.id,
        totalPoints: nextPoints.length,
        alreadySaved: false,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, notePath);
    }
  }

  const noteTitle = `Smart Highlights: ${params.documentTitle}`.slice(0, 180);
  const newId = await saveUserNote(uid, {
    title: noteTitle,
    content: `1. ${cleanSnippet}`.slice(0, 15000),
    documentId: params.documentId,
  });

  return {
    noteId: newId,
    totalPoints: 1,
    alreadySaved: false,
  };
}

export async function removeSmartHighlightPoint(
  uid: string,
  note: UserNote,
  pointIndex: number
) {
  const points = parseSmartHighlightPoints(note.content);
  const remaining = points.filter((_, idx) => idx !== pointIndex);
  if (remaining.length === 0) {
    await deleteUserNote(uid, note.id);
    return;
  }
  const formatted = remaining.map((pt, idx) => `${idx + 1}. ${pt}`).join('\n').slice(0, 15000);
  const path = `users/${uid}/notes/${note.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', note.id), {
      title: note.title.slice(0, 180),
      content: formatted,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markNotificationRead(uid: string, notifId: string) {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications/${notifId}`);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboardEntries';
  try {
    const q = query(
      collection(db, 'leaderboardEntries'),
      where('isPublic', '==', true),
      limit(150)
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as LeaderboardEntry);
    list.sort((a, b) => b.xp - a.xp);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminLeaderboard(): Promise<AdminLeaderboardEntry[]> {
  const path = 'adminLeaderboardEntries';
  try {
    const q = query(collection(db, 'adminLeaderboardEntries'), limit(150));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as AdminLeaderboardEntry);
    list.sort((a, b) => b.xp - a.xp);
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncAdminLeaderboardEntry(
  uid: string,
  entry: Omit<AdminLeaderboardEntry, 'uid' | 'updatedAt'>
) {
  const path = `adminLeaderboardEntries/${uid}`;
  try {
    await setDoc(doc(db, 'adminLeaderboardEntries', uid), {
      uid,
      username: (entry.username || 'admin').slice(0, 40),
      displayName: (entry.displayName || entry.username || 'Admin BelajarKuy').slice(0, 100),
      avatarUrl: (entry.avatarUrl || '').slice(0, 500),
      city: (entry.city || 'Jakarta Selatan').slice(0, 80),
      regency: (entry.regency || entry.city || 'Jakarta Selatan').slice(0, 80),
      province: (entry.province || 'DKI Jakarta').slice(0, 80),
      role: entry.role === 'super_admin' ? 'super_admin' : 'admin',
      xp: Math.max(0, Math.round(entry.xp || 0)),
      weeklyXp: Math.max(0, Math.round(entry.weeklyXp ?? entry.xp ?? 0)),
      monthlyXp: Math.max(0, Math.round(entry.monthlyXp ?? entry.xp ?? 0)),
      level: (entry.level || 'Beginner').slice(0, 40),
      badgesCount: Math.max(0, Math.round(entry.badgesCount ?? 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removePublicLeaderboardEntryIfExists(uid: string) {
  try {
    await deleteDoc(doc(db, 'leaderboardEntries', uid));
  } catch {
    // Ignore if entry does not exist
  }
}

export async function removeAdminLeaderboardEntryIfExists(uid: string) {
  try {
    await deleteDoc(doc(db, 'adminLeaderboardEntries', uid));
  } catch {
    // Ignore if entry does not exist
  }
}

export async function issueCertificate(
  uid: string,
  profile: UserProfile,
  totalActivities: number
): Promise<CertificateRecord> {
  const certId = `BKUY-CERT-${Date.now().toString(36).toUpperCase()}`;
  const path = `certificates/${certId}`;
  const now = new Date();
  const periodLabel = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  const record: Record<string, unknown> = {
    certId,
    uid,
    recipientName: profile.displayName.slice(0, 100),
    studentId: profile.studentId,
    periodLabel,
    achievementTitle: 'Sertifikat Konsistensi & Penguasaan Belajar BelajarKuy',
    totalActivities: Math.max(1, Math.round(totalActivities)),
    issuedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'certificates', certId), record);
    return {
      certId,
      uid,
      recipientName: profile.displayName,
      studentId: profile.studentId,
      periodLabel,
      achievementTitle: 'Sertifikat Konsistensi & Penguasaan Belajar BelajarKuy',
      totalActivities,
      issuedAt: now.toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function verifyCertificateById(certId: string): Promise<CertificateRecord | null> {
  const cleanId = certId.trim();
  if (!cleanId) return null;
  const path = `certificates/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'certificates', cleanId));
    return snap.exists() ? (snap.data() as CertificateRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureCommunityRoomsSeeded(): Promise<CommunityRoom[]> {
  const path = 'communityRooms';
  try {
    const q = query(collection(db, 'communityRooms'), where('isPublic', '==', true));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as CommunityRoom);
    }

    const created: CommunityRoom[] = [];
    for (const ch of SUBJECT_CHANNELS) {
      await setDoc(doc(db, 'communityRooms', ch.slug), {
        slug: ch.slug,
        name: ch.name,
        subject: ch.subject,
        description: ch.description,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      created.push({ id: ch.slug, ...ch, isPublic: true });
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeCommunityMessages(
  roomId: string,
  onData: (msgs: CommunityMessage[]) => void
): Unsubscribe {
  const path = `communityRooms/${roomId}/messages`;
  const q = query(
    collection(db, 'communityRooms', roomId, 'messages'),
    where('isDeleted', '==', false),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as CommunityMessage);
      msgs.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onData(msgs);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function postCommunityMessage(
  roomId: string,
  msg: {
    uid: string;
    authorName: string;
    authorLevel?: string;
    authorAvatarUrl?: string;
    authorProfileTheme?: string;
    content: string;
    replyToId?: string;
    isAiAssistant: boolean;
  }
): Promise<string> {
  const path = `communityRooms/${roomId}/messages`;
  try {
    const payload: Record<string, unknown> = {
      uid: msg.uid,
      roomId,
      authorName: msg.authorName.slice(0, 80),
      authorLevel: (msg.authorLevel || 'Learner').slice(0, 40),
      content: msg.content.slice(0, 3000),
      isAiAssistant: msg.isAiAssistant,
      isDeleted: false,
      likesCount: 0,
      createdAt: serverTimestamp(),
    };
    if (msg.authorAvatarUrl && msg.authorAvatarUrl.length <= 500) {
      payload.authorAvatarUrl = msg.authorAvatarUrl;
    }
    if (msg.authorProfileTheme) {
      payload.authorProfileTheme = msg.authorProfileTheme.slice(0, 64);
    }
    if (msg.replyToId) payload.replyToId = msg.replyToId;
    const ref = await addDoc(collection(db, 'communityRooms', roomId, 'messages'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCommunityRoomAvatar(roomId: string, avatarUrl: string) {
  const path = `communityRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'communityRooms', roomId), {
      avatarUrl: avatarUrl.slice(0, 150000),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCommunityPoll(
  roomId: string,
  payload: {
    createdByUid: string;
    question: string;
    description?: string;
    options: string[];
  }
): Promise<string> {
  const path = `communityRooms/${roomId}/polls`;
  const cleanOptions = payload.options
    .map((o) => o.trim().slice(0, 120))
    .filter((o) => o.length > 0)
    .slice(0, 6);
  if (cleanOptions.length < 2) {
    throw new Error('Polling membutuhkan minimal 2 pilihan jawaban.');
  }
  try {
    const data: Record<string, unknown> = {
      roomId,
      createdByUid: payload.createdByUid,
      question: nonEmptyString(payload.question, 'Pertanyaan Polling', 300),
      options: cleanOptions,
      isOpen: true,
      createdAt: serverTimestamp(),
    };
    if (payload.description && payload.description.trim()) {
      data.description = payload.description.trim().slice(0, 500);
    }
    const ref = await addDoc(collection(db, 'communityRooms', roomId, 'polls'), data);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommunityPollOpen(roomId: string, pollId: string, isOpen: boolean) {
  const path = `communityRooms/${roomId}/polls/${pollId}`;
  try {
    await updateDoc(doc(db, 'communityRooms', roomId, 'polls', pollId), { isOpen });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPoll(roomId: string, pollId: string) {
  const path = `communityRooms/${roomId}/polls/${pollId}`;
  try {
    await deleteDoc(doc(db, 'communityRooms', roomId, 'polls', pollId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCommunityPolls(
  roomId: string,
  onData: (polls: CommunityPoll[]) => void
): Unsubscribe {
  const path = `communityRooms/${roomId}/polls`;
  const q = query(
    collection(db, 'communityRooms', roomId, 'polls'),
    where('roomId', '==', roomId),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as CommunityPoll);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeCommunityPollVotes(
  roomId: string,
  pollId: string,
  onData: (votes: PollVote[]) => void
): Unsubscribe {
  const path = `communityRooms/${roomId}/polls/${pollId}/votes`;
  const q = query(
    collection(db, 'communityRooms', roomId, 'polls', pollId, 'votes'),
    where('optionIndex', '>=', 0),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as PollVote));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function castCommunityPollVote(
  roomId: string,
  pollId: string,
  uid: string,
  optionIndex: number
) {
  const path = `communityRooms/${roomId}/polls/${pollId}/votes/${uid}`;
  try {
    await setDoc(doc(db, 'communityRooms', roomId, 'polls', pollId, 'votes', uid), {
      uid,
      optionIndex: Math.max(0, Math.min(7, Math.round(optionIndex))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function likeCommunityMessage(roomId: string, messageId: string, currentLikes: number) {
  const path = `communityRooms/${roomId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'communityRooms', roomId, 'messages', messageId), {
      likesCount: currentLikes + 1,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reportCommunityMessage(
  reporterUid: string,
  roomId: string,
  messageId: string,
  reason: string
) {
  const path = 'messageReports';
  try {
    await addDoc(collection(db, 'messageReports'), {
      reporterUid,
      roomId,
      messageId,
      reason: reason.slice(0, 500),
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitAppReview(review: {
  uid: string;
  authorName: string;
  authorLevel?: string;
  rating: number;
  category: 'pengalaman' | 'saran' | 'kritik' | 'bug';
  content: string;
}) {
  const path = 'reviews';
  try {
    await addDoc(collection(db, 'reviews'), {
      uid: review.uid,
      authorName: review.authorName.slice(0, 80),
      authorLevel: (review.authorLevel || 'Learner').slice(0, 40),
      rating: Math.min(5, Math.max(1, Math.round(review.rating))),
      category: review.category,
      content: review.content.slice(0, 2000),
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribePublicReviews(onData: (items: ReviewItem[]) => void): Unsubscribe {
  const path = 'reviews';
  const q = query(
    collection(db, 'reviews'),
    where('isPublic', '==', true),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as ReviewItem);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribePublishedAnnouncements(onData: (items: AnnouncementItem[]) => void): Unsubscribe {
  const path = 'announcements';
  const q = query(
    collection(db, 'announcements'),
    where('isPublished', '==', true),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as AnnouncementItem);
      items.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeAnnouncementPollVotes(
  annId: string,
  onData: (votes: PollVote[]) => void
): Unsubscribe {
  const path = `announcements/${annId}/votes`;
  const q = query(
    collection(db, 'announcements', annId, 'votes'),
    where('optionIndex', '>=', 0),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as PollVote));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function castAnnouncementPollVote(annId: string, uid: string, optionIndex: number) {
  const path = `announcements/${annId}/votes/${uid}`;
  try {
    await setDoc(doc(db, 'announcements', annId, 'votes', uid), {
      uid,
      optionIndex: Math.max(0, Math.min(7, Math.round(optionIndex))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitAdminLetter(payload: {
  uid: string;
  senderName: string;
  senderUsername?: string;
  subject: string;
  message: string;
}) {
  const path = 'adminLetters';
  const cleanSubject = payload.subject.trim().slice(0, 160);
  const cleanMessage = payload.message.trim().slice(0, 3000);
  if (cleanSubject.length < 2 || cleanMessage.length < 5) {
    throw new Error('Subjek minimal 2 karakter dan isi surat minimal 5 karakter.');
  }
  try {
    const data: Record<string, unknown> = {
      uid: payload.uid,
      senderName: nonEmptyString(payload.senderName, 'Pelajar BelajarKuy', 100),
      subject: cleanSubject,
      message: cleanMessage,
      status: 'unread',
      createdAt: serverTimestamp(),
    };
    if (payload.senderUsername && payload.senderUsername.trim()) {
      data.senderUsername = payload.senderUsername.trim().slice(0, 40);
    }
    await addDoc(collection(db, 'adminLetters'), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAdminLetters(): Promise<AdminLetter[]> {
  const path = 'adminLetters';
  try {
    const q = query(collection(db, 'adminLetters'), limit(100));
    const snap = await getDocs(q);
    const letters = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as AdminLetter);
    letters.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    return letters;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateAdminLetterStatus(letterId: string, status: 'unread' | 'read') {
  const path = `adminLetters/${letterId}`;
  try {
    await updateDoc(doc(db, 'adminLetters', letterId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAdminLetter(letterId: string) {
  const path = `adminLetters/${letterId}`;
  try {
    await deleteDoc(doc(db, 'adminLetters', letterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserKnowledgeNodes(uid: string): Promise<KnowledgeNode[]> {
  const path = `users/${uid}/knowledgeNodes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'knowledgeNodes'),
      where('uid', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const nodes = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as KnowledgeNode);
    nodes.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    return nodes;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserCertificates(uid: string): Promise<CertificateRecord[]> {
  const path = 'certificates';
  try {
    const q = query(
      collection(db, 'certificates'),
      where('uid', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const certs = snap.docs.map((d) => d.data() as CertificateRecord);
    certs.sort((a, b) => toMillis(b.issuedAt) - toMillis(a.issuedAt));
    return certs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function syncTargetUserLeaderboard(
  targetUser: UserProfile,
  nextXp: number,
  nextLevel: string,
  badgesCount: number
) {
  const isTargetAdmin = targetUser.role === 'admin' || targetUser.role === 'super_admin';
  if (isTargetAdmin) {
    await removePublicLeaderboardEntryIfExists(targetUser.uid);
    await syncAdminLeaderboardEntry(targetUser.uid, {
      username: targetUser.username,
      displayName: targetUser.displayName,
      avatarUrl: targetUser.avatarUrl || '',
      city: targetUser.city || 'Jakarta Selatan',
      regency: targetUser.regency || targetUser.city || 'Jakarta Selatan',
      province: targetUser.province || 'DKI Jakarta',
      role: targetUser.role === 'super_admin' ? 'super_admin' : 'admin',
      xp: nextXp,
      weeklyXp: nextXp,
      monthlyXp: nextXp,
      level: nextLevel,
      badgesCount,
    });
    return;
  }

  try {
    const adminRegistrySnap = await getDoc(doc(db, 'admins', targetUser.uid));
    if (adminRegistrySnap.exists()) {
      await removePublicLeaderboardEntryIfExists(targetUser.uid);
      return;
    }
    const hideIdentity = Boolean(targetUser.hidePublicIdentity);
    await setDoc(doc(db, 'leaderboardEntries', targetUser.uid), {
      uid: targetUser.uid,
      username: hideIdentity ? `Pelajar-${targetUser.studentId.slice(-4)}` : targetUser.username,
      avatarUrl: (targetUser.avatarUrl || '').slice(0, 500),
      city: (targetUser.city || 'Jakarta Selatan').slice(0, 80),
      regency: (targetUser.regency || targetUser.city || 'Jakarta Selatan').slice(0, 80),
      province: (targetUser.province || 'DKI Jakarta').slice(0, 80),
      xp: Math.max(0, Math.round(nextXp)),
      weeklyXp: Math.max(0, Math.round(nextXp)),
      monthlyXp: Math.max(0, Math.round(nextXp)),
      level: nextLevel.slice(0, 40),
      badgesCount: Math.max(0, Math.round(badgesCount)),
      isPublic: !hideIdentity,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaderboardEntries/${targetUser.uid}`);
  }
}

export async function adminSendDirectNotification(
  uid: string,
  payload: {
    title: string;
    body: string;
    category?: UserNotification['category'];
  }
) {
  const path = `users/${uid}/notifications`;
  try {
    await addDoc(collection(db, 'users', uid, 'notifications'), {
      uid,
      title: nonEmptyString(payload.title, 'Pemberitahuan Admin BelajarKuy', 160),
      body: nonEmptyString(payload.body, 'Ada pembaruan penting dari tim admin.', 1000),
      category: payload.category || 'system',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminSendGiftToUser(
  targetUser: UserProfile,
  opts: {
    xpDelta?: number;
    giftThemeId?: string;
    giftBadgeId?: string;
    giftTitle?: string;
    giftMessage?: string;
  }
): Promise<{
  xp: number;
  level: string;
  ownedProfileThemes: string[];
  badges: string[];
}> {
  const path = `users/${targetUser.uid}`;
  const safeXpDelta = Math.max(0, Math.round(Number(opts.xpDelta) || 0));
  const nextXp = Math.min(10000000, (targetUser.xp || 0) + safeXpDelta);
  const nextLevel = getLevelForXp(nextXp).name;

  const existingOwned = Array.isArray(targetUser.ownedProfileThemes)
    ? targetUser.ownedProfileThemes
    : ['default'];
  const nextOwnedThemes =
    opts.giftThemeId && opts.giftThemeId.trim()
      ? Array.from(new Set([...existingOwned, opts.giftThemeId.trim()])).slice(0, 40)
      : existingOwned.slice(0, 40);

  const existingBadges = Array.isArray(targetUser.badges) ? targetUser.badges : [];
  const nextBadges =
    opts.giftBadgeId && opts.giftBadgeId.trim()
      ? Array.from(new Set([...existingBadges, opts.giftBadgeId.trim()])).slice(0, 50)
      : existingBadges.slice(0, 50);

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      xp: nextXp,
      level: nextLevel,
      ownedProfileThemes: nextOwnedThemes,
      badges: nextBadges,
      updatedAt: serverTimestamp(),
    });

    await syncTargetUserLeaderboard(targetUser, nextXp, nextLevel, nextBadges.length);

    const summaryParts: string[] = [];
    if (safeXpDelta > 0) summaryParts.push(`+${safeXpDelta.toLocaleString('id-ID')} XP`);
    if (opts.giftThemeId) summaryParts.push(`Tema Profil (${opts.giftThemeId})`);
    if (opts.giftBadgeId) summaryParts.push(`Badge (${opts.giftBadgeId})`);

    const notifTitle = nonEmptyString(
      opts.giftTitle,
      'Hadiah Spesial dari Admin BelajarKuy!',
      160
    );
    const notifBody = nonEmptyString(
      opts.giftMessage
        ? `${opts.giftMessage}${summaryParts.length ? ` · Hadiah: ${summaryParts.join(', ')}` : ''}`
        : summaryParts.length
          ? `Selamat! Kamu menerima hadiah dari admin: ${summaryParts.join(', ')}.`
          : 'Selamat! Kamu menerima apresiasi dari admin BelajarKuy.',
      'Hadiah spesial dari Admin BelajarKuy.',
      1000
    );

    await adminSendDirectNotification(targetUser.uid, {
      title: notifTitle,
      body: notifBody,
      category: 'reward',
    });

    return {
      xp: nextXp,
      level: nextLevel,
      ownedProfileThemes: nextOwnedThemes,
      badges: nextBadges,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminAdjustUserStats(
  targetUser: UserProfile,
  patch: { xp: number; streakDays: number }
): Promise<{ xp: number; level: string; streakDays: number }> {
  const path = `users/${targetUser.uid}`;
  const nextXp = Math.min(10000000, Math.max(0, Math.round(Number(patch.xp) || 0)));
  const nextStreak = Math.min(10000, Math.max(0, Math.round(Number(patch.streakDays) || 0)));
  const nextLevel = getLevelForXp(nextXp).name;
  const nextLongest = Math.max(targetUser.longestStreak || 0, nextStreak);
  const badgesCount = Array.isArray(targetUser.badges) ? targetUser.badges.length : 0;

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      xp: nextXp,
      level: nextLevel,
      streakDays: nextStreak,
      longestStreak: nextLongest,
      updatedAt: serverTimestamp(),
    });
    await syncTargetUserLeaderboard(targetUser, nextXp, nextLevel, badgesCount);
    return { xp: nextXp, level: nextLevel, streakDays: nextStreak };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminIssueCertificate(payload: {
  uid: string;
  recipientName: string;
  studentId: string;
  periodLabel: string;
  achievementTitle: string;
  totalActivities: number;
  sendNotification?: boolean;
}): Promise<CertificateRecord> {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const certId = `BKUY-CERT-${Date.now().toString(36).toUpperCase()}-${suffix}`;
  const path = `certificates/${certId}`;
  const now = new Date();

  const rawStudentId = payload.studentId.trim().slice(0, 32);
  const safeStudentId = rawStudentId.length >= 4 ? rawStudentId : 'BKUY-OFFICIAL';
  const safeRecipientName = nonEmptyString(payload.recipientName, 'Penerima Sertifikat BelajarKuy', 100);
  const safePeriod = nonEmptyString(
    payload.periodLabel,
    now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
    80
  );
  const safeTitle = nonEmptyString(
    payload.achievementTitle,
    'Sertifikat Penghargaan & Pencapaian Belajar BelajarKuy',
    160
  );
  const safeActivities = Math.max(1, Math.round(Number(payload.totalActivities) || 1));

  const record: Record<string, unknown> = {
    certId,
    uid: payload.uid.slice(0, 128),
    recipientName: safeRecipientName,
    studentId: safeStudentId,
    periodLabel: safePeriod,
    achievementTitle: safeTitle,
    totalActivities: safeActivities,
    issuedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'certificates', certId), record);

    if (payload.sendNotification !== false && payload.uid) {
      await adminSendDirectNotification(payload.uid, {
        title: 'Sertifikat Resmi Baru Diterbitkan!',
        body: `Admin menerbitkan sertifikat "${safeTitle}" atas nama ${safeRecipientName} (ID: ${certId}). Cek di menu Sertifikat.`,
        category: 'certificate',
      });
    }

    return {
      certId,
      uid: payload.uid,
      recipientName: safeRecipientName,
      studentId: safeStudentId,
      periodLabel: safePeriod,
      achievementTitle: safeTitle,
      totalActivities: safeActivities,
      issuedAt: now.toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllCertificatesAdmin(): Promise<CertificateRecord[]> {
  const path = 'certificates';
  try {
    const q = query(collection(db, 'certificates'), limit(100));
    const snap = await getDocs(q);
    const certs = snap.docs.map((d) => d.data() as CertificateRecord);
    certs.sort((a, b) => toMillis(b.issuedAt) - toMillis(a.issuedAt));
    return certs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCertificateAdmin(certId: string) {
  const path = `certificates/${certId}`;
  try {
    await deleteDoc(doc(db, 'certificates', certId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAllCommunityRoomsAdmin(): Promise<CommunityRoom[]> {
  const path = 'communityRooms';
  try {
    const q = query(collection(db, 'communityRooms'), limit(60));
    const snap = await getDocs(q);
    const rooms = snap.docs.map(
      (d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as CommunityRoom
    );
    rooms.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
    return rooms;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminCreateCommunityRoom(payload: {
  slug: string;
  name: string;
  subject: string;
  description?: string;
  avatarUrl?: string;
  isPublic?: boolean;
}): Promise<CommunityRoom> {
  const cleanSlug = payload.slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!cleanSlug || !/^[a-zA-Z0-9_-]+$/.test(cleanSlug)) {
    throw new Error('Slug grup tidak valid (gunakan huruf, angka, tanda hubung).');
  }

  const path = `communityRooms/${cleanSlug}`;
  const cleanName = nonEmptyString(payload.name, 'Grup Belajar Baru', 100);
  const cleanSubject = nonEmptyString(payload.subject, cleanName, 80);
  const cleanDesc = (payload.description || '').trim().slice(0, 300);
  const cleanAvatar = (payload.avatarUrl || '').trim().slice(0, 150000);
  const isPublic = payload.isPublic !== false;

  const docData: Record<string, unknown> = {
    slug: cleanSlug,
    name: cleanName,
    subject: cleanSubject,
    isPublic,
    createdAt: serverTimestamp(),
  };
  if (cleanDesc) docData.description = cleanDesc;
  if (cleanAvatar) docData.avatarUrl = cleanAvatar;

  try {
    await setDoc(doc(db, 'communityRooms', cleanSlug), docData);
    return {
      id: cleanSlug,
      slug: cleanSlug,
      name: cleanName,
      subject: cleanSubject,
      description: cleanDesc || undefined,
      avatarUrl: cleanAvatar || undefined,
      isPublic,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminUpdateCommunityRoom(
  roomId: string,
  patch: {
    name: string;
    description?: string;
    avatarUrl?: string;
    isPublic: boolean;
  }
) {
  const path = `communityRooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'communityRooms', roomId), {
      name: nonEmptyString(patch.name, 'Grup Belajar', 100),
      description: (patch.description || '').trim().slice(0, 300),
      avatarUrl: (patch.avatarUrl || '').trim().slice(0, 150000),
      isPublic: Boolean(patch.isPublic),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteCommunityRoom(roomId: string) {
  const path = `communityRooms/${roomId}`;
  try {
    await deleteDoc(doc(db, 'communityRooms', roomId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export type { UserNotification, UserNote, AiMemoryItem };
