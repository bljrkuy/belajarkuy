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
import { SUBJECT_CHANNELS } from './levels';
import type {
  AiMemoryItem,
  AnnouncementItem,
  CertificateRecord,
  CommunityMessage,
  CommunityRoom,
  KnowledgeDocument,
  KnowledgeNode,
  LeaderboardEntry,
  QuizRecord,
  ReviewItem,
  StudySchedule,
  TutorMessage,
  TutorSession,
  UserNote,
  UserNotification,
  UserProfile,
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
      const items = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as unknown as T
      );
      items.sort((a, b) => {
        const recA = a as Record<string, unknown>;
        const recB = b as Record<string, unknown>;
        const diff = toMillis(recA[orderField]) - toMillis(recB[orderField]);
        return ascending ? diff : -diff;
      });
      onData(items);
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
            ? b.children.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 15)
            : [],
        }))
        .slice(0, 15)
    : [];

  const safeMindMap = {
    center: nonEmptyString(payload.mindMap?.center, safeTitle, 160),
    branches: safeBranches,
  };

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
      deepExplanation: (typeof payload.deepExplanation === 'string' ? payload.deepExplanation : '').slice(0, 25000),
      sourceExcerpt: (typeof payload.sourceExcerpt === 'string' ? payload.sourceExcerpt : '').slice(0, 15000),
      learningObjectives: Array.isArray(payload.learningObjectives)
        ? payload.learningObjectives.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
        : [],
      concepts: safeConcepts,
      tags: Array.isArray(payload.tags)
        ? payload.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
        : [],
      flashcards: safeFlashcards,
      mindMap: safeMindMap,
      references: Array.isArray(payload.references)
        ? payload.references
            .filter((r) => r && typeof r.section === 'string' && typeof r.excerpt === 'string')
            .slice(0, 30)
        : [],
      masteryScore: 35,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const c of safeConcepts.slice(0, 10)) {
      if (!c.label.trim()) continue;
      await addDoc(collection(db, 'users', uid, 'knowledgeNodes'), {
        uid,
        label: c.label.slice(0, 120),
        subject: safeSubject,
        definition: (c.definition || '').slice(0, 1000),
        formula: (c.formula || '').slice(0, 300),
        documentId: docRef.id,
        relatedLabels: (c.relatedLabels || []).slice(0, 20),
        mastery: 35,
        createdAt: serverTimestamp(),
      });
    }

    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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

export async function saveUserNote(uid: string, note: { title: string; content: string; documentId?: string }) {
  const path = `users/${uid}/notes`;
  try {
    const data: Record<string, unknown> = {
      uid,
      title: note.title.slice(0, 180),
      content: note.content.slice(0, 15000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (note.documentId) data.documentId = note.documentId;
    await addDoc(collection(db, 'users', uid, 'notes'), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
    if (msg.replyToId) payload.replyToId = msg.replyToId;
    const ref = await addDoc(collection(db, 'communityRooms', roomId, 'messages'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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

export type { UserNotification, UserNote, AiMemoryItem };
