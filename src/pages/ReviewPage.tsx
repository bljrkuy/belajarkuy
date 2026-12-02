import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Mail, MessageSquareQuote, Send, Star, Trash2 } from 'lucide-react';
import { deleteDoc, doc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatFirestoreTime,
  submitAdminLetter,
  submitAppReview,
  subscribePublicReviews,
} from '../lib/firestoreHelpers';
import type { ReviewItem } from '../types/belajarkuy';

const CATEGORIES: Array<{ id: ReviewItem['category']; label: string }> = [
  { id: 'pengalaman', label: 'Pengalaman Belajar' },
  { id: 'saran', label: 'Saran Fitur' },
  { id: 'kritik', label: 'Kritik Konstruktif' },
  { id: 'bug', label: 'Laporan Bug' },
];

export function ReviewPage() {
  const { firebaseUser, profile, authorizedFetch, pushToast } = useAuth();
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [category, setCategory] = useState<ReviewItem['category']>('pengalaman');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [filterCategory, setFilterCategory] = useState<'all' | ReviewItem['category']>('all');
  const [letterSubject, setLetterSubject] = useState('');
  const [letterMessage, setLetterMessage] = useState('');
  const [sendingLetter, setSendingLetter] = useState(false);

  useEffect(() => {
    const unsub = subscribePublicReviews((items) => {
      setReviews(items);
    });
    return () => unsub();
  }, []);

  const filteredReviews = useMemo(() => {
    if (filterCategory === 'all') return reviews;
    return reviews.filter((r) => r.category === filterCategory);
  }, [reviews, filterCategory]);

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return null;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / reviews.length).toFixed(1);
  }, [reviews]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    const trimmed = content.trim();
    if (trimmed.length < 5) {
      pushToast('Ulasan Terlalu Singkat', 'Tuliskan minimal 5 karakter untuk mengirim review.', 'error');
      return;
    }

    const isDuplicate = reviews.some(
      (r) => r.uid === firebaseUser.uid && r.content.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (isDuplicate) {
      pushToast('Duplikasi Terdeteksi', 'Kamu sudah pernah mengirimkan ulasan yang sama.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const modResp = await authorizedFetch('/api/community/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed }),
      });

      if (!modResp.ok) {
        const err = (await modResp.json()) as { reason?: string };
        throw new Error(err.reason || 'Konten review tidak memenuhi pedoman komunitas.');
      }

      const modData = (await modResp.json()) as { sanitizedText: string };
      await submitAppReview({
        uid: firebaseUser.uid,
        authorName: profile.hidePublicIdentity ? `Pelajar-${profile.studentId.slice(-4)}` : profile.displayName,
        authorLevel: profile.level,
        rating,
        category,
        content: modData.sanitizedText,
      });

      setContent('');
      setRating(5);
      pushToast('Terima Kasih!', 'Ulasanmu telah diterbitkan untuk membantu pengembangan BelajarKuy.', 'success');
    } catch (error) {
      pushToast(
        'Gagal Mengirim Review',
        error instanceof Error ? error.message : 'Terjadi kesalahan saat menyimpan ulasan.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOwnReview = async (reviewId: string) => {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      pushToast('Ulasan Dihapus', 'Ulasanmu telah dihapus.', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const handleSendAdminLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || sendingLetter) return;
    if (letterSubject.trim().length < 2 || letterMessage.trim().length < 5) {
      pushToast('Lengkapi Surat', 'Isi subjek (min. 2 karakter) dan pesan (min. 5 karakter).', 'error');
      return;
    }
    setSendingLetter(true);
    try {
      await submitAdminLetter({
        uid: firebaseUser.uid,
        senderName: profile.displayName,
        senderUsername: profile.username,
        subject: letterSubject,
        message: letterMessage,
      });
      setLetterSubject('');
      setLetterMessage('');
      pushToast('Surat Rahasia Terkirim', 'Hanya Admin BelajarKuy yang dapat membaca isi suratmu.', 'success');
    } catch (error) {
      pushToast('Gagal Mengirim Surat', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSendingLetter(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
            <MessageSquareQuote className="w-6 h-6 text-cyan-400" />
            Review & Masukan Pengguna
          </h1>
          <p className="text-sm bk-text-secondary leading-relaxed">
            Bagikan pengalaman belajarmu, saran fitur baru, kritik konstruktif, maupun laporan bug. Seluruh masukan asli tampil secara transparan — termasuk kritik dan saran perbaikan.
          </p>
        </div>

        <div className="bk-surface-elevated rounded-2xl px-6 py-4 text-center shrink-0">
          <div className="text-xs bk-text-muted">Rata-rata Penilaian</div>
          <div className="text-3xl font-display font-bold bk-text-primary font-mono-tabular mt-1">
            {averageRating ?? '—'}
          </div>
          <div className="text-xs bk-text-muted mt-0.5 font-mono-tabular">
            {reviews.length} ulasan masuk
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Submit Review + Private Admin Letter Box */}
        <div className="lg:col-span-5 space-y-6 h-fit">
          <section className="bk-surface rounded-3xl p-6 space-y-5">
            <h2 className="text-lg font-display font-bold bk-text-primary">Tulis Review</h2>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold bk-text-secondary">Penilaian Bintang</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = (hoverRating || rating) >= star;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Beri ${star} bintang`}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(star)}
                        className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <Star
                          className={`w-6 h-6 ${active ? 'text-amber-400 fill-amber-400' : 'bk-text-muted'}`}
                        />
                      </button>
                    );
                  })}
                  <span className="text-xs font-mono-tabular bk-text-muted ml-2">{rating}/5</span>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="review-category" className="block text-xs font-semibold bk-text-secondary">
                  Kategori
                </label>
                <select
                  id="review-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ReviewItem['category'])}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="review-content" className="block text-xs font-semibold bk-text-secondary">
                  Pesan atau Masukan
                </label>
                <textarea
                  id="review-content"
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  maxLength={2000}
                  placeholder="Ceritakan apa yang paling membantu atau apa yang perlu kami perbaiki..."
                  className="w-full px-3.5 py-3 rounded-xl bk-surface-elevated text-sm bk-text-primary resize-none"
                />
                <div className="text-[11px] bk-text-muted text-right font-mono-tabular">
                  {content.length}/2000
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Mengirim...' : 'Kirim Review'}
              </button>
            </form>
          </section>

          {/* Compact Private Admin Letter Box */}
          <section className="bk-surface rounded-3xl p-5 space-y-3 border border-amber-400/20">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold bk-text-primary flex items-center gap-2">
                <Mail className="w-4 h-4 text-cyan-400" />
                Surat untuk Admin
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                <Lock className="w-3 h-3" /> Privat Admin
              </span>
            </div>
            <p className="text-xs bk-text-muted leading-relaxed">
              Kirim masukan sensitif, laporan pribadi, atau pesan khusus. Isi surat tidak tampil di publik dan hanya dapat dibaca oleh Admin.
            </p>
            <form onSubmit={(e) => void handleSendAdminLetter(e)} className="space-y-2.5">
              <input
                type="text"
                value={letterSubject}
                onChange={(e) => setLetterSubject(e.target.value)}
                maxLength={160}
                placeholder="Subjek surat (mis. Laporan akun / Ide khusus)..."
                className="w-full px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary focus:outline-none"
              />
              <textarea
                rows={3}
                value={letterMessage}
                onChange={(e) => setLetterMessage(e.target.value)}
                maxLength={3000}
                placeholder="Tulis isi suratmu langsung untuk Admin BelajarKuy..."
                className="w-full px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary resize-none focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono-tabular bk-text-muted">
                  {letterMessage.length}/3000
                </span>
                <button
                  type="submit"
                  disabled={sendingLetter}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingLetter ? 'Mengirim...' : 'Kirim ke Admin'}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Public Review List */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Daftar Review Publik ({filteredReviews.length})
            </h2>
            <select
              aria-label="Filter kategori review"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as 'all' | ReviewItem['category'])}
              className="px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
            >
              <option value="all">Semua Kategori</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filteredReviews.length === 0 ? (
            <div className="bk-surface rounded-3xl p-8 text-center text-sm bk-text-muted">
              Belum ada ulasan pada kategori ini. Jadilah yang pertama berbagi pengalaman belajarmu.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredReviews.map((rev) => {
                const catLabel = CATEGORIES.find((c) => c.id === rev.category)?.label || rev.category;
                const isMine = firebaseUser?.uid === rev.uid;
                return (
                  <article key={rev.id} className="bk-surface rounded-2xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold bk-text-primary">{rev.authorName}</div>
                        <div className="text-xs bk-text-muted">
                          {rev.authorLevel || 'Pelajar'} · {catLabel} · {formatFirestoreTime(rev.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-0.5 text-amber-400">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${i < rev.rating ? 'fill-amber-400' : 'opacity-25'}`}
                            />
                          ))}
                        </div>
                        {isMine && (
                          <button
                            type="button"
                            aria-label="Hapus review saya"
                            onClick={() => void handleDeleteOwnReview(rev.id)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm bk-text-secondary leading-relaxed whitespace-pre-wrap">
                      {rev.content}
                    </p>

                    {rev.adminResponse && (
                      <div className="bk-surface-elevated rounded-xl p-3.5 space-y-1">
                        <div className="text-xs font-semibold text-cyan-400">Tanggapan Tim BelajarKuy</div>
                        <p className="text-xs bk-text-secondary leading-relaxed">{rev.adminResponse}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
