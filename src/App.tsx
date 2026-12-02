/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, X, XCircle } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BkuyLoader } from './components/BkuyLoader';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { DiagnosticOnboarding } from './components/DiagnosticOnboarding';
import { DashboardLayout } from './components/DashboardLayout';
import { InstagramFollowPrompt } from './components/InstagramFollowPrompt';
import {
  formatFirestoreTime,
  subscribeUserCollection,
  verifyCertificateById,
} from './lib/firestoreHelpers';
import { HomeDashboard } from './pages/HomeDashboard';
import { LearningCenter } from './pages/LearningCenter';
import { AiTutorPage } from './pages/AiTutorPage';
import { KnowledgeVaultPage } from './pages/KnowledgeVaultPage';
import { QuizEnginePage } from './pages/QuizEnginePage';
import { SchedulePage } from './pages/SchedulePage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CommunityPage } from './pages/CommunityPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { CertificatesPage } from './pages/CertificatesPage';
import { ReviewPage } from './pages/ReviewPage';
import { ProfileAndSettingsPage } from './pages/ProfileAndSettingsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import type {
  AiMemoryItem,
  AppRoute,
  CertificateRecord,
  KnowledgeDocument,
  QuizRecord,
  StudySchedule,
  TutorSession,
  UserNote,
  UserNotification,
} from './types/belajarkuy';

function PublicCertVerifyBanner({
  certId,
  onClose,
}: {
  certId: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [cert, setCert] = useState<CertificateRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    void verifyCertificateById(certId)
      .then(setCert)
      .finally(() => setLoading(false));
  }, [certId]);

  return (
    <div className="min-h-screen bk-canvas flex items-center justify-center p-6">
      <div className="max-w-lg w-full bk-surface rounded-3xl p-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-cyan-400">
            <ShieldCheck className="w-6 h-6" />
            <h1 className="text-lg font-display font-bold bk-text-primary">Verifikasi Sertifikat BelajarKuy</h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-cyan-400 hover:underline cursor-pointer"
          >
            Kembali ke Beranda
          </button>
        </div>

        <div className="text-xs font-mono-tabular bk-text-muted">ID: {certId}</div>

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm bk-text-secondary">
            <Loader2 className="w-4 h-4 animate-spin" />
            Memeriksa keaslian sertifikat...
          </div>
        ) : cert ? (
          <div className="bk-surface-elevated rounded-2xl p-5 space-y-2 border border-emerald-400/30">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              Sertifikat Asli & Terverifikasi
            </div>
            <div className="text-base font-display font-bold bk-text-primary">{cert.recipientName}</div>
            <div className="text-xs bk-text-secondary space-y-1">
              <div>Student ID: {cert.studentId}</div>
              <div>Pencapaian: {cert.achievementTitle}</div>
              <div>Periode: {cert.periodLabel} · {cert.totalActivities} aktivitas terverifikasi</div>
              <div>Diterbitkan: {formatFirestoreTime(cert.issuedAt)}</div>
            </div>
          </div>
        ) : (
          <div className="bk-surface-elevated rounded-2xl p-5 flex items-center gap-3 text-rose-300 text-sm">
            <XCircle className="w-5 h-5 shrink-0" />
            <span>Sertifikat dengan ID tersebut tidak ditemukan di basis data BelajarKuy.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ToastStack() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] space-y-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto bk-surface rounded-2xl p-4 shadow-2xl border flex items-start justify-between gap-3 ${
            t.tone === 'error'
              ? 'border-rose-500/40'
              : t.tone === 'success'
                ? 'border-emerald-500/40'
                : 'border-cyan-500/30'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-semibold bk-text-primary">{t.title}</div>
            {t.description && <p className="text-xs bk-text-secondary leading-relaxed">{t.description}</p>}
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => dismissToast(t.id)}
            className="p-1 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function BelajarKuyShell() {
  const { firebaseUser, profile, loading, needsEmailVerification } = useAuth();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('beranda');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);

  const [verifyCertParam, setVerifyCertParam] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verifyCert');
  });

  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [schedules, setSchedules] = useState<StudySchedule[]>([]);
  const [memories, setMemories] = useState<AiMemoryItem[]>([]);
  const [sessions, setSessions] = useState<TutorSession[]>([]);
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setDocuments([]);
      setQuizzes([]);
      setSchedules([]);
      setMemories([]);
      setSessions([]);
      setNotes([]);
      setNotifications([]);
      return;
    }

    const uid = firebaseUser.uid;
    const unsubs = [
      subscribeUserCollection<KnowledgeDocument>(uid, 'documents', setDocuments),
      subscribeUserCollection<QuizRecord>(uid, 'quizzes', setQuizzes),
      subscribeUserCollection<StudySchedule>(uid, 'schedules', setSchedules, 'scheduledDate', true),
      subscribeUserCollection<AiMemoryItem>(uid, 'aiMemory', setMemories, 'updatedAt'),
      subscribeUserCollection<TutorSession>(uid, 'tutorSessions', setSessions, 'updatedAt'),
      subscribeUserCollection<UserNote>(uid, 'notes', setNotes),
      subscribeUserCollection<UserNotification>(uid, 'notifications', setNotifications),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser]);

  if (verifyCertParam) {
    return (
      <PublicCertVerifyBanner
        certId={verifyCertParam}
        onClose={() => {
          setVerifyCertParam(null);
          window.history.replaceState({}, '', window.location.pathname);
        }}
      />
    );
  }

  if (loading) {
    return (
      <BkuyLoader
        variant="fullscreen"
        steps={[
          'Menyiapkan ruang belajar BelajarKuy...',
          'Menghubungkan catatan, materi & progresmu...',
        ]}
        subtitle="BelajarKuy"
      />
    );
  }

  if (!firebaseUser || needsEmailVerification || !profile) {
    return <LandingPage />;
  }

  if (!profile.onboardingCompleted) {
    return <DiagnosticOnboarding />;
  }

  const handleOpenDocument = (docId: string) => {
    setSelectedDocId(docId);
    setActiveRoute('belajar');
  };

  return (
    <DashboardLayout
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      notifications={notifications}
    >
      {activeRoute === 'beranda' && (
        <HomeDashboard
          documents={documents}
          quizzes={quizzes}
          schedules={schedules}
          memories={memories}
          onNavigate={setActiveRoute}
        />
      )}
      {activeRoute === 'belajar' && (
        <LearningCenter
          documents={documents}
          notes={notes}
          selectedDocId={selectedDocId}
          onSelectDocId={setSelectedDocId}
          onSelectQuizId={setSelectedQuizId}
          onNavigate={setActiveRoute}
        />
      )}
      {activeRoute === 'ai-tutor' && (
        <AiTutorPage documents={documents} memories={memories} sessions={sessions} />
      )}
      {activeRoute === 'knowledge-vault' && (
        <KnowledgeVaultPage
          documents={documents}
          onOpenDocument={handleOpenDocument}
          onNavigate={setActiveRoute}
        />
      )}
      {activeRoute === 'kuis' && (
        <QuizEnginePage
          documents={documents}
          quizzes={quizzes}
          memories={memories}
          selectedDocId={selectedDocId}
          selectedQuizId={selectedQuizId}
          onSelectQuizId={setSelectedQuizId}
        />
      )}
      {activeRoute === 'jadwal' && (
        <SchedulePage schedules={schedules} documents={documents} />
      )}
      {activeRoute === 'analisis' && (
        <AnalyticsPage
          documents={documents}
          quizzes={quizzes}
          schedules={schedules}
          memories={memories}
        />
      )}
      {activeRoute === 'komunitas' && <CommunityPage />}
      {activeRoute === 'leaderboard' && <LeaderboardPage />}
      {activeRoute === 'sertifikat' && (
        <CertificatesPage documents={documents} quizzes={quizzes} />
      )}
      {activeRoute === 'review' && <ReviewPage />}
      {(activeRoute === 'profil' || activeRoute === 'pengaturan') && (
        <ProfileAndSettingsPage
          initialTab={activeRoute}
          documents={documents}
          quizzes={quizzes}
          schedules={schedules}
          memories={memories}
          notes={notes}
        />
      )}
      {activeRoute === 'admin' && <AdminDashboardPage />}
      <InstagramFollowPrompt />
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BelajarKuyShell />
        <ToastStack />
      </AuthProvider>
    </ErrorBoundary>
  );
}
