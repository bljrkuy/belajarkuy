import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CertificateCanvasCard } from '../components/CertificateCanvasCard';
import {
  fetchUserCertificates,
  issueCertificate,
  verifyCertificateById,
} from '../lib/firestoreHelpers';
import type { CertificateRecord, KnowledgeDocument, QuizRecord } from '../types/belajarkuy';

interface CertificatesPageProps {
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
}

export function CertificatesPage({ documents, quizzes }: CertificatesPageProps) {
  const { firebaseUser, profile, isAdmin, pushToast } = useAuth();
  const [certs, setCerts] = useState<CertificateRecord[]>([]);
  const [issuing, setIssuing] = useState(false);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<CertificateRecord | null | undefined>(undefined);

  useEffect(() => {
    if (!firebaseUser) return;
    void fetchUserCertificates(firebaseUser.uid).then(setCerts);
  }, [firebaseUser]);

  useEffect(() => {
    certs.forEach(async (cert) => {
      if (qrMap[cert.certId]) return;
      try {
        const resp = await fetch('/api/certificates/qr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: `${window.location.origin}/?verifyCert=${encodeURIComponent(cert.certId)}`,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { dataUrl: string };
          setQrMap((prev) => ({ ...prev, [cert.certId]: data.dataUrl }));
        }
      } catch {
        // Fallback QR handled inside CertificateCanvasCard
      }
    });
  }, [certs, qrMap]);

  const completedQuizzes = quizzes.filter((q) => q.status === 'completed').length;
  const totalMeaningfulActivities = documents.length + completedQuizzes;
  const streakDays = profile?.streakDays || 0;

  // Meaningful criteria: Admin always eligible, OR 30-day streak OR >= 1500 XP & >= 5 meaningful activities
  const eligible =
    isAdmin || streakDays >= 30 || ((profile?.xp || 0) >= 1500 && totalMeaningfulActivities >= 5);

  const handleIssue = async () => {
    if (!firebaseUser || !profile) return;
    if (!eligible) {
      pushToast(
        'Belum Memenuhi Kriteria',
        'Capai streak 30 hari atau kumpulkan ≥ 1500 XP dengan minimal 5 aktivitas belajar bermakna.',
        'info'
      );
      return;
    }
    setIssuing(true);
    try {
      const created = await issueCertificate(
        firebaseUser.uid,
        profile,
        Math.max(1, totalMeaningfulActivities)
      );
      setCerts((prev) => [created, ...prev]);
      pushToast('Sertifikat Diterbitkan!', `ID Sertifikat: ${created.certId}`, 'success');
    } catch (error) {
      pushToast('Gagal Menerbitkan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setIssuing(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    const found = await verifyCertificateById(verifyCode.trim());
    setVerifyResult(found);
  };

  return (
    <div className="space-y-8">
      {/* Eligibility & Claim */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
            <Award className="w-6 h-6 text-amber-400" />
            Sertifikat Konsistensi BelajarKuy
          </h1>
          <p className="text-sm bk-text-secondary leading-relaxed">
            Sertifikat diterbitkan berdasarkan pencapaian belajar nyata (Streak 30 hari atau ≥ 1.500 XP dengan minimal 5 materi/kuis selesai), dirender dengan kanvas resmi BelajarKuy dan dilengkapi QR verifikasi unik.
          </p>
          <div className="text-xs font-mono-tabular text-cyan-400 pt-1">
            {isAdmin
              ? 'Akses Admin: Terbitkan sertifikat kapan saja tanpa syarat XP/Streak · Pembuatan sertifikat khusus tersedia di Admin Console'
              : `Progresmu: Streak ${streakDays}/30 hari · ${profile?.xp ?? 0}/1500 XP · ${totalMeaningfulActivities}/5 aktivitas bermakna`}
          </div>
        </div>
        <button
          type="button"
          disabled={issuing}
          onClick={() => void handleIssue()}
          className={`px-5 py-3 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            eligible ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-muted'
          }`}
        >
          {issuing ? 'Menerbitkan...' : 'Terbitkan Sertifikat'}
        </button>
      </section>

      {/* Issued Certificates */}
      <section className="space-y-4">
        <h2 className="text-lg font-display font-bold bk-text-primary">Sertifikat Milikmu ({certs.length})</h2>
        {certs.length === 0 ? (
          <div className="bk-surface rounded-2xl p-8 text-center text-sm bk-text-muted">
            Belum ada sertifikat yang diterbitkan. Teruskan konsistensi belajarmu!
          </div>
        ) : (
          <div className="space-y-6">
            {certs.map((c) => (
              <CertificateCanvasCard
                key={c.certId}
                cert={c}
                qrDataUrl={qrMap[c.certId]}
                onNotify={pushToast}
              />
            ))}
          </div>
        )}
      </section>

      {/* Public Certificate Verification */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-4">
        <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-cyan-400" />
          Verifikasi Keaslian Sertifikat
        </h2>
        <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 bk-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Masukkan Certificate ID (contoh: BKUY-CERT-...)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
          >
            Verifikasi
          </button>
        </form>

        {verifyResult !== undefined && (
          <div className="bk-surface-elevated rounded-2xl p-4 text-sm">
            {verifyResult ? (
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-300">Sertifikat Terverifikasi Asli</div>
                  <div className="text-xs bk-text-secondary">
                    Penerima: {verifyResult.recipientName} ({verifyResult.studentId}) · Periode: {verifyResult.periodLabel} · {verifyResult.totalActivities} aktivitas
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-rose-300">
                Certificate ID tidak ditemukan dalam basis data BelajarKuy.
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
