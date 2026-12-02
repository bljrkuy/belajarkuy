import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  FileText,
  GraduationCap,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLogo } from './BkuyLogo';
import { subscribePublicReviews } from '../lib/firestoreHelpers';
import type { ReviewItem } from '../types/belajarkuy';

const HERO_IMAGE = '/src/assets/images/hero_learning_brain_1796183029054.jpg';
const BU_ELINA_IMAGE = '/src/assets/images/tutor_bu_elina_1796183028939.jpg';
const KAK_HANDI_IMAGE = '/src/assets/images/tutor_kak_handi_1796183029460.jpg';
const VAULT_IMAGE = '/src/assets/images/feature_knowledge_vault_1796183030140.jpg';

const FAQS = [
  {
    q: 'Apakah BelajarKuy gratis untuk pelajar dan mahasiswa?',
    a: 'Ya. Seluruh fitur pembelajaran inti di BelajarKuy dapat diakses tanpa biaya langganan, tanpa paywall, dan tanpa iklan.',
  },
  {
    q: 'Apa bedanya Bu Elina dan Kak Handi?',
    a: 'Bu Elina adalah guru yang sabar, hangat, ramah, dan terstruktur dalam membimbing konsep dari dasar. Kak Handi adalah mentor bergaya kasual Jakarta Selatan yang asik, nyambung, tapi tetap tajam secara akademis.',
  },
  {
    q: 'Dokumen apa saja yang bisa diunggah ke Knowledge Vault?',
    a: 'Kamu bisa mengunggah PDF, DOCX, PPTX, XLSX, TXT, CSV, Markdown, maupun foto catatan atau soal (PNG, JPG, WEBP) untuk diproses dengan OCR dan AI.',
  },
  {
    q: 'Apakah dokumen pribadiku aman dan tidak terlihat pengguna lain?',
    a: 'Ya. Setiap dokumen di Knowledge Vault terisolasi per akun pengguna dengan aturan keamanan ketat. Pengguna lain maupun admin tidak memiliki akses otomatis ke isi dokumen pribadimu.',
  },
];

export function LandingPage() {
  const {
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    requestPasswordReset,
    needsEmailVerification,
    resendVerification,
    refreshVerificationStatus,
    logout,
  } = useAuth();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [policyModal, setPolicyModal] = useState<'privacy' | 'terms' | null>(null);
  const [publicReviews, setPublicReviews] = useState<ReviewItem[]>([]);

  useEffect(() => {
    const unsub = subscribePublicReviews((items) => {
      setPublicReviews(items.filter((r) => r.rating >= 4).slice(0, 3));
    });
    return () => unsub();
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (authTab === 'login') {
        await loginWithEmail(email, password);
        setAuthModalOpen(false);
      } else if (authTab === 'register') {
        if (!name.trim()) throw new Error('Nama lengkap wajib diisi.');
        await registerWithEmail(name.trim(), email, password);
        setAuthModalOpen(false);
      } else {
        await requestPasswordReset(email);
        setAuthTab('login');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Terjadi kesalahan autentikasi.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogle = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await loginWithGoogle();
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
    } finally {
      setAuthLoading(false);
    }
  };

  if (needsEmailVerification) {
    return (
      <div className="min-h-screen bk-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full bk-surface rounded-2xl p-8 space-y-5 text-center">
          <div className="w-12 h-12 rounded-xl bk-accent-soft flex items-center justify-center mx-auto">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold bk-text-primary">Verifikasi Email Kamu</h1>
          <p className="text-sm bk-text-secondary leading-relaxed">
            Kami telah mengirimkan tautan verifikasi ke email kamu. Klik tautan tersebut untuk mengaktifkan akun BelajarKuy dan membuka diagnostik belajar.
          </p>
          <div className="flex flex-col gap-3 pt-2">
            <button
              type="button"
              onClick={() => void refreshVerificationStatus()}
              className="w-full py-2.5 px-4 rounded-xl bk-accent-bg text-sm font-semibold transition-colors cursor-pointer"
            >
              Saya Sudah Verifikasi
            </button>
            <button
              type="button"
              onClick={() => void resendVerification()}
              className="w-full py-2.5 px-4 rounded-xl bk-surface-elevated bk-text-primary text-sm font-medium transition-colors cursor-pointer"
            >
              Kirim Ulang Email Verifikasi
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs bk-text-muted hover:underline pt-1 cursor-pointer"
            >
              Keluar dan gunakan akun lain
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bk-canvas flex flex-col">
      {/* Top Bar Contract: [Brand] — [4 nav links] — [1 primary CTA] */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#061024]/85 border-b bk-border">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="inline-flex items-center gap-2.5 text-xl font-display font-bold tracking-tight bk-text-primary whitespace-nowrap shrink-0">
            <BkuyLogo size="md" />
            <span>BelajarKuy</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium bk-text-secondary">
            <a href="#masalah" className="hover:text-white transition-colors whitespace-nowrap shrink-0">Masalah</a>
            <a href="#cara-kerja" className="hover:text-white transition-colors whitespace-nowrap shrink-0">Cara Kerja</a>
            <a href="#ai-brain" className="hover:text-white transition-colors whitespace-nowrap shrink-0">AI Brain</a>
            <a href="#faq" className="hover:text-white transition-colors whitespace-nowrap shrink-0">FAQ</a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthModalOpen(true);
              }}
              className="px-4 py-2 rounded-lg bk-accent-bg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mulai Belajar
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-cyan-400">
              BelajarKuy · SD, SMP, SMA hingga Perguruan Tinggi
            </p>
            <h1
              className="font-display font-bold tracking-tight bk-text-primary leading-[1.12]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
            >
              Belajar Bukan Tentang Siapa yang Paling Cepat. Tapi Siapa yang Terus Berkembang.
            </h1>
            <p className="text-base md:text-lg bk-text-secondary leading-relaxed max-w-2xl">
              Upload materi, pahami konsep, diskusikan kesulitan, kerjakan latihan, dan kembangkan kemampuanmu bersama AI yang memahami perjalanan belajarmu.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bk-accent-bg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mulai Perjalanan Belajar
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#cara-kerja"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bk-surface bk-text-primary text-sm font-medium hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                Kenali BelajarKuy
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-full min-h-[280px] rounded-2xl overflow-hidden bk-surface relative flex items-center justify-center bg-[#08152f]">
              <img
                src={HERO_IMAGE}
                alt="Ilustrasi AI Learning Brain BelajarKuy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#061024]/75 via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-xs text-slate-200">
                <span>BK-LB · Knowledge Vault & Adaptive Mentor</span>
                <span>Gratis & Tanpa Iklan</span>
              </div>
            </div>
          </div>
        </section>

        {/* Problem & Solution */}
        <section id="masalah" className="max-w-7xl mx-auto px-6 py-16 border-t bk-border">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div className="bk-surface rounded-2xl p-8 space-y-4">
              <p className="text-xs font-medium text-cyan-400">01. Mengapa Belajar Terkadang Terasa Sulit</p>
              <h2 className="text-2xl font-display font-bold bk-text-primary">
                Setiap orang punya kecepatan dan gaya memahami yang berbeda.
              </h2>
              <p className="text-sm bk-text-secondary leading-relaxed">
                Banyak pelajar merasa tertinggal bukan karena tidak mampu, melainkan karena materi dijelaskan dengan satu cara yang sama untuk semua orang, prasyarat yang belum dikuasai terlewat, dan takut bertanya saat belum mengerti.
              </p>
            </div>

            <div className="bk-surface rounded-2xl p-8 space-y-4">
              <p className="text-xs font-medium text-cyan-400">02. Bagaimana BelajarKuy Membantu</p>
              <h2 className="text-2xl font-display font-bold bk-text-primary">
                Empat Fondasi: Understanding, Learning, Remembering, Applying.
              </h2>
              <p className="text-sm bk-text-secondary leading-relaxed">
                BelajarKuy tidak sekadar melempar jawaban akhir. AI Learning Brain memetakan pemahamanmu, menjelaskan ulang dari konsep prasyarat dengan gaya yang cocok untukmu, menjadwalkan pengulangan, dan melatih penerapan nyata.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="cara-kerja" className="max-w-7xl mx-auto px-6 py-16 border-t bk-border space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-cyan-400">03. Cara Kerja BelajarKuy</p>
            <h2 className="text-3xl font-display font-bold bk-text-primary">
              Alur belajar terstruktur dari masalah hingga evaluasi
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { step: '01', title: 'Unggah & Pahami', desc: 'Upload PDF, DOCX, PPTX, XLSX, foto catatan, atau ketik topik apa saja.' },
              { step: '02', title: 'Bedah Konsep', desc: 'Dapatkan ringkasan, pembahasan mendalam, flashcards, mind map, dan kutipan sumber.' },
              { step: '03', title: 'Diskusi dengan Tutor', desc: 'Pilih Bu Elina yang sabar atau Kak Handi yang santai dalam 7 mode penjelasan.' },
              { step: '04', title: 'Latihan & Evaluasi', desc: 'Kerjakan kuis adaptif, analisis kesalahan konsep, dan atur spaced repetition.' },
            ].map((item) => (
              <div key={item.step} className="bk-surface rounded-2xl p-6 space-y-3">
                <span className="font-mono-tabular text-xs font-semibold text-cyan-400">{item.step}</span>
                <h3 className="text-lg font-display font-semibold bk-text-primary">{item.title}</h3>
                <p className="text-sm bk-text-secondary leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* AI Learning Brain & Dual Tutors */}
        <section id="ai-brain" className="max-w-7xl mx-auto px-6 py-16 border-t bk-border space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-cyan-400">04. AI Learning Brain & Dual Tutor</p>
              <h2 className="text-3xl font-display font-bold bk-text-primary">
                Dua Mentor AI dengan Karakter Berbeda, Satu Tujuan: Kamu Paham.
              </h2>
              <p className="text-sm bk-text-secondary leading-relaxed">
                Pilih gaya pendampingan yang paling nyaman untukmu saat itu—mulai dari Super Simple, Step by Step, Analogy Mode, Socratic Mode, hingga Academic Mode untuk tugas kuliah dan skripsi.
              </p>
              <div className="pt-2 space-y-2 text-sm bk-text-secondary">
                <div className="flex items-center gap-2.5">
                  <Brain className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Memori Belajar AI yang bisa kamu periksa dan koreksi sendiri</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Knowledge Graph otomatis dari seluruh materi yang kamu unggah</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Transparan membedakan sumber dokumen dan penjelasan AI</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bk-surface rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-square bg-[#0a1833] overflow-hidden">
                  <img
                    src={BU_ELINA_IMAGE}
                    alt="Bu Elina — AI Tutor Ramah dan Cerdas"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <div className="text-xs text-cyan-400 font-medium">Guru Pembimbing · Hangat & Terstruktur</div>
                  <h3 className="text-xl font-display font-bold bk-text-primary">Bu Elina</h3>
                  <p className="text-sm bk-text-secondary leading-relaxed">
                    Ramah, sabar, dan cerdas. Cocok saat kamu ingin penjelasan pelan-pelan dari dasar tanpa merasa dihakimi.
                  </p>
                </div>
              </div>

              <div className="bk-surface rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-square bg-[#0a1833] overflow-hidden">
                  <img
                    src={KAK_HANDI_IMAGE}
                    alt="Kak Handi — AI Mentor Jaksel yang Asik dan Pintar"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <div className="text-xs text-cyan-400 font-medium">Mentor Jaksel · Asik & Tajam</div>
                  <h3 className="text-xl font-display font-bold bk-text-primary">Kak Handi</h3>
                  <p className="text-sm bk-text-secondary leading-relaxed">
                    Bahasa santai ala anak Jaksel yang nyambung, bikin konsep rumit jadi terasa masuk akal dan relevan.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Knowledge Vault + Features */}
        <section className="max-w-7xl mx-auto px-6 py-16 border-t bk-border grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 rounded-2xl overflow-hidden bk-surface aspect-[4/3]">
            <img
              src={VAULT_IMAGE}
              alt="Knowledge Vault dan Peta Pengetahuan BelajarKuy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-medium text-cyan-400">05. Ekosistem Pembelajaran Lengkap</p>
            <h2 className="text-3xl font-display font-bold bk-text-primary">
              Dari Knowledge Vault hingga BKUY! Card Student & Sertifikat
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              {[
                { icon: FileText, title: 'Knowledge Vault & RAG', desc: 'Simpan, cari secara semantik, dan lihat hubungan antar topik.' },
                { icon: GraduationCap, title: 'Quiz & Diagnosis', desc: 'Identifikasi alasan kesalahan konsep dan latihan bertahap.' },
                { icon: Users, title: 'Komunitas Terjaga', desc: '12 kanal mata pelajaran real-time dengan filter keamanan pelajar.' },
                { icon: Sparkles, title: 'Sertifikat & Top 10', desc: 'Sertifikat konsistensi ber-QR serta leaderboard daerah.' },
              ].map((feat) => (
                <div key={feat.title} className="bk-surface rounded-xl p-4 space-y-1.5">
                  <feat.icon className="w-4 h-4 text-cyan-400" />
                  <h3 className="font-semibold bk-text-primary">{feat.title}</h3>
                  <p className="text-xs bk-text-secondary leading-relaxed">{feat.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Real Community Reviews (only shown when real reviews exist) */}
        <section className="max-w-7xl mx-auto px-6 py-16 border-t bk-border space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-cyan-400">06. Suara Pengguna Nyata</p>
              <h2 className="text-2xl font-display font-bold bk-text-primary">Pengalaman Belajar di BelajarKuy</h2>
            </div>
            <span className="text-xs bk-text-muted">Diambil langsung dari ulasan pengguna terverifikasi</span>
          </div>

          {publicReviews.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {publicReviews.map((rev) => (
                <div key={rev.id} className="bk-surface rounded-2xl p-6 space-y-3">
                  <div className="flex items-center justify-between text-xs bk-text-muted">
                    <span>{rev.authorLevel || 'Pelajar'}</span>
                    <span className="font-mono-tabular text-amber-400">{rev.rating} / 5</span>
                  </div>
                  <p className="text-sm bk-text-secondary leading-relaxed">“{rev.content}”</p>
                  <div className="text-xs font-semibold bk-text-primary pt-1">{rev.authorName}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bk-surface rounded-2xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-semibold bk-text-primary">Belum ada testimoni yang dipublikasikan</h3>
                <p className="text-sm bk-text-secondary">
                  Kami hanya menampilkan ulasan asli dari pelajar dan mahasiswa yang telah menggunakan BelajarKuy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthModalOpen(true);
                }}
                className="px-4 py-2 rounded-lg bk-accent-bg text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Jadilah yang Pertama
              </button>
            </div>
          )}
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-16 border-t bk-border space-y-8">
          <div className="text-center space-y-2">
            <p className="text-xs font-medium text-cyan-400">07. Pertanyaan Umum</p>
            <h2 className="text-3xl font-display font-bold bk-text-primary">Hal yang Sering Ditanyakan</h2>
          </div>
          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="bk-surface rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left font-medium bk-text-primary cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm bk-text-secondary leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Final CTA */}
        <section className="max-w-7xl mx-auto px-6 py-16 border-t bk-border">
          <div className="bk-surface rounded-3xl p-8 md:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h2 className="text-2xl md:text-3xl font-display font-bold bk-text-primary">
                Siap membangun pemahaman yang benar-benar melekat?
              </h2>
              <p className="text-sm md:text-base bk-text-secondary">
                Mulai dari diagnostik belajar 2 menit, dapatkan BKUY! Student Card, dan pelajari materi pertamamu bersama Bu Elina atau Kak Handi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setAuthModalOpen(true);
              }}
              className="px-6 py-3.5 rounded-xl bk-accent-bg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mulai Belajar Sekarang
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t bk-border py-10 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs bk-text-muted">
          <div className="space-y-1">
            <div className="text-sm font-display font-semibold bk-text-primary">
              BelajarKuy — No One Is Left Behind.
            </div>
            <div>belajarkuy.id · Dikembangkan oleh bukhrrhndi · Brand Rep: ndii4me</div>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => setPolicyModal('privacy')} className="hover:underline cursor-pointer">
              Kebijakan Privasi
            </button>
            <button type="button" onClick={() => setPolicyModal('terms')} className="hover:underline cursor-pointer">
              Ketentuan Penggunaan
            </button>
            <span>Kontak: halo@belajarkuy.id</span>
            <span>© {new Date().getFullYear()} BelajarKuy</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bk-surface rounded-2xl p-6 space-y-5 relative">
            <button
              type="button"
              aria-label="Tutup modal"
              onClick={() => setAuthModalOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1">
              <h2 className="text-xl font-display font-bold bk-text-primary">
                {authTab === 'login' ? 'Masuk ke BelajarKuy' : authTab === 'register' ? 'Buat Akun BelajarKuy' : 'Reset Kata Sandi'}
              </h2>
              <p className="text-xs bk-text-secondary">
                No One Is Left Behind · Gratis untuk seluruh pelajar dan mahasiswa.
              </p>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogle()}
              className="w-full py-2.5 px-4 rounded-xl bg-white text-slate-900 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              Lanjutkan dengan Google (Instan)
            </button>

            <div className="flex items-center gap-3 text-xs bk-text-muted">
              <div className="flex-1 h-px bg-white/10" />
              <span>atau dengan email</span>
              <div className="flex-1 h-px bg-white/10" />
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 leading-relaxed">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authTab === 'register' && (
                <div>
                  <label className="block text-xs font-medium bk-text-secondary mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Raka Pratama"
                    className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {authTab !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium bk-text-secondary mb-1">Kata Sandi</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 px-4 rounded-xl bk-accent-bg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {authLoading
                  ? 'Memproses...'
                  : authTab === 'login'
                    ? 'Masuk dengan Email'
                    : authTab === 'register'
                      ? 'Daftar Sekarang'
                      : 'Kirim Tautan Reset'}
              </button>
            </form>

            <div className="flex items-center justify-between text-xs bk-text-muted pt-1">
              {authTab === 'login' ? (
                <>
                  <button type="button" onClick={() => setAuthTab('register')} className="hover:underline cursor-pointer">
                    Belum punya akun? Daftar
                  </button>
                  <button type="button" onClick={() => setAuthTab('reset')} className="hover:underline cursor-pointer">
                    Lupa kata sandi?
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setAuthTab('login')} className="hover:underline cursor-pointer">
                  Sudah punya akun? Masuk
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Privacy & Terms Modal */}
      {policyModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bk-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <Lock className="w-4 h-4 text-cyan-400" />
                {policyModal === 'privacy' ? 'Kebijakan Privasi BelajarKuy' : 'Ketentuan Penggunaan BelajarKuy'}
              </h3>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {policyModal === 'privacy' ? (
              <div className="text-sm bk-text-secondary space-y-2 leading-relaxed">
                <p>BelajarKuy meminimalkan pengumpulan data pribadi demi keamanan pelajar dari tingkat SD hingga Perguruan Tinggi.</p>
                <p>Dokumen yang diunggah ke Knowledge Vault hanya dapat diakses oleh pemilik akun. Data sensitif seperti email dipisahkan dari leaderboard publik.</p>
                <p>Anda dapat mengekspor data atau menghapus akun beserta seluruh data profil kapan saja di menu Pengaturan.</p>
              </div>
            ) : (
              <div className="text-sm bk-text-secondary space-y-2 leading-relaxed">
                <p>BelajarKuy menyediakan seluruh fitur inti pembelajaran tanpa iklan dan tanpa biaya langganan.</p>
                <p>Jawaban AI merupakan alat bantu memahami konsep; pengguna tetap bertanggung jawab memverifikasi sumber ilmiah pada karya akademik.</p>
                <p>Komunitas BelajarKuy mewajibkan etika komunikasi ramah pelajar dan bebas perundungan.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
