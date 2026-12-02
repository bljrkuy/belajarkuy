import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BkuyLogo } from './BkuyLogo';
import type { EducationLevel, LearningDiagnostic, LearningMethod } from '../types/belajarkuy';

const EDUCATION_LEVELS: EducationLevel[] = ['SD', 'SMP', 'SMA', 'Perguruan Tinggi'];
const METHODS: LearningMethod[] = [
  'Visual',
  'Membaca',
  'Mendengarkan',
  'Praktik Langsung',
  'Diskusi',
  'Kombinasi',
];

const SUBJECT_OPTIONS = [
  'Matematika', 'IPA', 'IPS', 'Bahasa Indonesia', 'Bahasa Inggris',
  'Fisika', 'Kimia', 'Biologi', 'Ekonomi', 'Informatika', 'Skripsi & Riset',
];

export function DiagnosticOnboarding() {
  const { profile, updateProfileData, awardLearningActivity, pushToast } = useAuth();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [completedScreen, setCompletedScreen] = useState(false);

  const [educationLevel, setEducationLevel] = useState<EducationLevel>(profile?.educationLevel || 'SMA');
  const [gradeOrSemester, setGradeOrSemester] = useState('Kelas 11');
  const [city, setCity] = useState(profile?.city || 'Jakarta Selatan');
  const [regency, setRegency] = useState(profile?.regency || 'Jakarta Selatan');
  const [province, setProvince] = useState(profile?.province || 'DKI Jakarta');

  const [favoriteSubjects, setFavoriteSubjects] = useState<string[]>(['Matematika']);
  const [difficultSubjects, setDifficultSubjects] = useState<string[]>(['Fisika']);

  const [availableTimePerDay, setAvailableTimePerDay] = useState('45–60 menit');
  const [favoriteStudyTime, setFavoriteStudyTime] = useState('Malam (19:00–21:00)');
  const [comfortableDurationMinutes, setComfortableDurationMinutes] = useState(30);
  const [preferredLocation, setPreferredLocation] = useState('Kamar belajar yang tenang');
  const [preferredMethod, setPreferredMethod] = useState<LearningMethod>('Kombinasi');

  const [studyHabits, setStudyHabits] = useState('Membaca ringkasan lalu mengerjakan soal bertahap');
  const [academicGoal, setAcademicGoal] = useState('Memahami konsep dasar dengan kuat tanpa menghafal buta');
  const [shortTermTarget, setShortTermTarget] = useState('Menguasai materi ujian tengah semester minggu ini');
  const [longTermTarget, setLongTermTarget] = useState('Konsisten belajar 30 hari dan naik jenjang akademik');
  const [techComfort, setTechComfort] = useState<'Pemula' | 'Menengah' | 'Mahir'>('Menengah');

  const toggleSubject = (list: string[], setList: (v: string[]) => void, subj: string) => {
    setList(list.includes(subj) ? list.filter((s) => s !== subj) : [...list, subj]);
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const diagnostic: LearningDiagnostic = {
        educationLevel,
        gradeOrSemester,
        favoriteSubjects: favoriteSubjects.length ? favoriteSubjects : ['Umum'],
        difficultSubjects: difficultSubjects.length ? difficultSubjects : ['Umum'],
        availableTimePerDay,
        favoriteStudyTime,
        comfortableDurationMinutes,
        preferredLocation,
        preferredMethod,
        studyHabits,
        academicGoal,
        shortTermTarget,
        longTermTarget,
        techComfort,
      };

      await updateProfileData({
        educationLevel,
        gradeOrSemester,
        city,
        regency,
        province,
        diagnostic,
      });

      await awardLearningActivity({
        xpDelta: 100,
        badgeId: 'first_step',
        reason: 'Diagnostik awal selesai',
      });

      setCompletedScreen(true);
    } catch (error) {
      pushToast('Gagal Menyimpan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const enterDashboard = async () => {
    await updateProfileData({ onboardingCompleted: true });
  };

  if (completedScreen) {
    return (
      <div className="min-h-screen bk-canvas flex items-center justify-center p-6">
        <div className="max-w-xl w-full bk-surface rounded-3xl p-8 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <BkuyLogo size="lg" />
            <div className="w-11 h-11 rounded-2xl bk-accent-soft flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-cyan-400">Diagnostik Adaptif Selesai</p>
            <h1 className="text-3xl font-display font-bold bk-text-primary">
              Your Learning Profile Is Ready!
            </h1>
            <p className="text-sm bk-text-secondary leading-relaxed">
              Profil ini bersifat dinamis dan akan terus menyesuaikan diri seiring perjalanan belajarmu. Kamu mendapatkan +100 XP dan lencana First Step.
            </p>
          </div>

          <div className="bk-surface-elevated rounded-2xl p-5 space-y-3 text-sm">
            <div className="font-semibold bk-text-primary">Rekomendasi Awal BelajarKuy AI:</div>
            <ul className="space-y-2 bk-text-secondary list-disc pl-5">
              <li>
                Mulai sesi <span className="font-medium bk-text-primary">{comfortableDurationMinutes} menit</span> pada {favoriteStudyTime} untuk mata pelajaran prioritas:{' '}
                <span className="font-medium bk-text-primary">{difficultSubjects.join(', ') || 'Umum'}</span>.
              </li>
              <li>
                Gunakan pendekatan <span className="font-medium bk-text-primary">{preferredMethod}</span> bersama Bu Elina (mode Step by Step) atau Kak Handi (mode Analogy).
              </li>
              <li>
                Unggah catatan atau PDF pertamamu ke <span className="font-medium bk-text-primary">Pusat Belajar</span> untuk membangun Knowledge Vault pribadi.
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => void enterDashboard()}
            className="w-full py-3 px-5 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            Masuk ke Dashboard BelajarKuy
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bk-canvas flex items-center justify-center p-6">
      <div className="max-w-2xl w-full bk-surface rounded-3xl p-6 md:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <BkuyLogo size="lg" />
            <p className="text-xs font-medium text-cyan-400">Diagnostik Awal BelajarKuy · Langkah {step} dari 4</p>
            <h1 className="text-2xl font-display font-bold bk-text-primary">
              Kenali Gaya Belajarmu
            </h1>
          </div>
          <span className="font-mono-tabular text-xs bk-text-muted">{Math.round((step / 4) * 100)}%</span>
        </div>

        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-blue-500 transition-all duration-300"
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>

        <p className="text-xs bk-text-secondary">
          Ini bukan ujian. Jawabanmu membantu Bu Elina & Kak Handi menyesuaikan tempo penjelasan, dan bisa diubah kapan saja.
        </p>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-2">Tingkat Pendidikan</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {EDUCATION_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEducationLevel(lvl)}
                    className={`py-2.5 px-3 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      educationLevel === lvl ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Kelas atau Semester</label>
                <input
                  type="text"
                  value={gradeOrSemester}
                  onChange={(e) => setGradeOrSemester(e.target.value)}
                  placeholder="Contoh: Kelas 8 / Semester 5"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Kota</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Kabupaten / Kota Administrasi</label>
                <input
                  type="text"
                  value={regency}
                  onChange={(e) => setRegency(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Provinsi</label>
                <input
                  type="text"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-2">Mata Pelajaran Favorit</label>
              <div className="flex flex-wrap gap-2">
                {SUBJECT_OPTIONS.map((subj) => {
                  const active = favoriteSubjects.includes(subj);
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => toggleSubject(favoriteSubjects, setFavoriteSubjects, subj)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-2">Mata Pelajaran yang Terasa Sulit</label>
              <div className="flex flex-wrap gap-2">
                {SUBJECT_OPTIONS.map((subj) => {
                  const active = difficultSubjects.includes(subj);
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => toggleSubject(difficultSubjects, setDifficultSubjects, subj)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active ? 'bg-amber-600 text-white' : 'bk-surface-elevated bk-text-secondary'
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-2">Metode Belajar yang Paling Disukai</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPreferredMethod(m)}
                    className={`py-2 px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      preferredMethod === m ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Waktu Belajar Tersedia per Hari</label>
                <input
                  type="text"
                  value={availableTimePerDay}
                  onChange={(e) => setAvailableTimePerDay(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Waktu Belajar Favorit</label>
                <input
                  type="text"
                  value={favoriteStudyTime}
                  onChange={(e) => setFavoriteStudyTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Durasi Fokus Nyaman (menit)</label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={comfortableDurationMinutes}
                  onChange={(e) => setComfortableDurationMinutes(Number(e.target.value) || 25)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Lokasi Belajar yang Disukai</label>
                <input
                  type="text"
                  value={preferredLocation}
                  onChange={(e) => setPreferredLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-1">Kebiasaan Belajar Saat Ini</label>
              <input
                type="text"
                value={studyHabits}
                onChange={(e) => setStudyHabits(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-1">Tujuan Akademik Utama</label>
              <input
                type="text"
                value={academicGoal}
                onChange={(e) => setAcademicGoal(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Target Jangka Pendek</label>
                <input
                  type="text"
                  value={shortTermTarget}
                  onChange={(e) => setShortTermTarget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-medium bk-text-secondary mb-1">Target Jangka Panjang</label>
                <input
                  type="text"
                  value={longTermTarget}
                  onChange={(e) => setLongTermTarget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium bk-text-secondary mb-2">Kenyamanan Menggunakan Teknologi</label>
              <div className="grid grid-cols-3 gap-2.5">
                {(['Pemula', 'Menengah', 'Mahir'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setTechComfort(lvl)}
                    className={`py-2 px-3 rounded-xl text-xs font-medium cursor-pointer ${
                      techComfort === lvl ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t bk-border">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bk-surface-elevated text-sm font-medium bk-text-secondary disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Sebelumnya
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer"
            >
              Lanjut
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Selesaikan Diagnostik'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
