import React, { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  Palette,
  Save,
  ShieldAlert,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { StudentCard } from '../components/StudentCard';
import { useAuth } from '../contexts/AuthContext';
import { BADGE_CATALOG, getLevelForXp } from '../lib/levels';
import type {
  AiMemoryItem,
  EducationLevel,
  KnowledgeDocument,
  QuizRecord,
  StudySchedule,
  ThemeId,
  UserNote,
} from '../types/belajarkuy';

interface ProfileAndSettingsPageProps {
  initialTab: 'profil' | 'pengaturan';
  documents: KnowledgeDocument[];
  quizzes: QuizRecord[];
  schedules: StudySchedule[];
  memories: AiMemoryItem[];
  notes: UserNote[];
}

const EDUCATION_LEVELS: EducationLevel[] = ['SD', 'SMP', 'SMA', 'Perguruan Tinggi'];
const THEMES: Array<{ id: ThemeId; label: string; desc: string }> = [
  { id: 'dark-blue', label: 'Dark Blue (Default)', desc: 'Navy akademis kontras tinggi dengan aksen biru elektrik.' },
  { id: 'red', label: 'Crimson Red', desc: 'Nuansa hangat berenergi untuk sesi latihan intensif.' },
  { id: 'dark', label: 'Dark Charcoal', desc: 'Hitam netral minim silau untuk belajar malam hari.' },
  { id: 'light', label: 'Light Editorial', desc: 'Terang bersih seperti kertas catatan akademis.' },
];

export function ProfileAndSettingsPage({
  initialTab,
  documents,
  quizzes,
  schedules,
  memories,
  notes,
}: ProfileAndSettingsPageProps) {
  const {
    firebaseUser,
    profile,
    privateInfo,
    theme,
    setTheme,
    updateProfileData,
    requestPasswordReset,
    deleteAccount,
    pushToast,
  } = useAuth();

  const [tab, setTab] = useState<'profil' | 'pengaturan'>(initialTab);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Form states
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('SMA');
  const [gradeOrSemester, setGradeOrSemester] = useState('');
  const [city, setCity] = useState('');
  const [regency, setRegency] = useState('');
  const [province, setProvince] = useState('');
  const [bio, setBio] = useState('');
  const [institution, setInstitution] = useState('');
  const [birthDayMonth, setBirthDayMonth] = useState('');
  const [studyReminderTime, setStudyReminderTime] = useState('19:00');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [hidePublicIdentity, setHidePublicIdentity] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setUsername(profile.username || '');
    setEducationLevel(profile.educationLevel || 'SMA');
    setGradeOrSemester(profile.gradeOrSemester || '');
    setCity(profile.city || '');
    setRegency(profile.regency || '');
    setProvince(profile.province || '');
    setBio(profile.bio || '');
    setHidePublicIdentity(Boolean(profile.hidePublicIdentity));
    setSoundEnabled(profile.soundEnabled !== false);
  }, [profile]);

  useEffect(() => {
    if (!privateInfo) return;
    setInstitution(privateInfo.institution || '');
    setBirthDayMonth(privateInfo.birthDayMonth || '');
    setStudyReminderTime(privateInfo.studyReminderTime || '19:00');
    setEmailNotifications(privateInfo.emailNotifications !== false);
    setMarketingOptIn(Boolean(privateInfo.marketingOptIn));
  }, [privateInfo]);

  if (!profile) return null;

  const levelInfo = getLevelForXp(profile.xp || 0);
  const levelSpan = Math.max(1, levelInfo.maxXp - levelInfo.minXp + 1);
  const levelProgress = Math.min(100, Math.round((((profile.xp || 0) - levelInfo.minXp) / levelSpan) * 100));
  const earnedBadges = Array.isArray(profile.badges) ? profile.badges : [];
  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || username.trim().length < 2) {
      pushToast('Validasi Profil', 'Nama tampilan dan username minimal 2 karakter wajib diisi.', 'error');
      return;
    }

    const cleanBirth = birthDayMonth.trim();
    if (cleanBirth && !/^\d{2}\/\d{2}$/.test(cleanBirth)) {
      pushToast('Format Tanggal Lahir', 'Gunakan format DD/MM (contoh: 14/08) tanpa tahun demi privasi.', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateProfileData(
        {
          displayName: displayName.trim().slice(0, 100),
          username: username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40),
          educationLevel,
          gradeOrSemester: gradeOrSemester.trim().slice(0, 40),
          city: city.trim().slice(0, 80),
          regency: regency.trim().slice(0, 80),
          province: province.trim().slice(0, 80),
          bio: bio.trim().slice(0, 400),
          hidePublicIdentity,
          soundEnabled,
        },
        {
          institution: institution.trim().slice(0, 120),
          birthDayMonth: cleanBirth,
          studyReminderTime: studyReminderTime.trim().slice(0, 10),
          emailNotifications,
          marketingOptIn,
        }
      );
      pushToast('Pengaturan Disimpan', 'Profil dan preferensi akunmu telah diperbarui.', 'success');
    } catch (error) {
      pushToast('Gagal Menyimpan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      privateInfo,
      documents,
      quizzes,
      schedules,
      memories,
      notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BelajarKuy-Export-${profile.studentId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Data Diekspor', 'Seluruh data pembelajaranmu telah diunduh dalam format JSON.', 'success');
  };

  const handlePasswordReset = async () => {
    if (!firebaseUser?.email) return;
    try {
      await requestPasswordReset(firebaseUser.email);
    } catch (error) {
      pushToast('Gagal Mengirim Reset', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'HAPUS') {
      pushToast('Konfirmasi Diperlukan', 'Ketik kata HAPUS dengan huruf kapital untuk melanjutkan.', 'error');
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount();
    } catch {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Switcher */}
      <div className="flex items-center gap-2 bk-surface p-1.5 rounded-2xl w-fit">
        <button
          type="button"
          onClick={() => setTab('profil')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
            tab === 'profil' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
          }`}
        >
          Profil & BKUY! Card
        </button>
        <button
          type="button"
          onClick={() => setTab('pengaturan')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
            tab === 'pengaturan' ? 'bk-accent-bg' : 'bk-text-secondary hover:bk-text-primary'
          }`}
        >
          Pengaturan & Privasi
        </button>
      </div>

      {tab === 'profil' ? (
        <div className="space-y-8">
          {/* Profile Hero + XP Progress */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <StudentCard onEditProfile={() => setTab('pengaturan')} />
            </div>

            <div className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-5">
              <div className="flex items-center gap-3">
                <User className="w-5 h-5 text-cyan-400" />
                <div>
                  <h2 className="text-lg font-display font-bold bk-text-primary">Ringkasan Akademik</h2>
                  <p className="text-xs bk-text-muted">{profile.bio || 'Pelajar aktif BelajarKuy'}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-cyan-400">Level: {levelInfo.name}</span>
                  <span className="font-mono-tabular bk-text-muted">
                    {profile.xp} / {levelInfo.maxXp === 1000000 ? 'MAX' : levelInfo.maxXp + 1} XP
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${levelProgress}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="bk-surface-elevated rounded-2xl p-3.5">
                  <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
                    {documents.length}
                  </div>
                  <div className="text-[11px] bk-text-muted">Dokumen Vault</div>
                </div>
                <div className="bk-surface-elevated rounded-2xl p-3.5">
                  <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
                    {completedQuizzes.length}
                  </div>
                  <div className="text-[11px] bk-text-muted">Kuis Selesai</div>
                </div>
                <div className="bk-surface-elevated rounded-2xl p-3.5">
                  <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
                    {profile.streakDays || 1} Hari
                  </div>
                  <div className="text-[11px] bk-text-muted">Streak Aktif</div>
                </div>
                <div className="bk-surface-elevated rounded-2xl p-3.5">
                  <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
                    {earnedBadges.length}/{BADGE_CATALOG.length}
                  </div>
                  <div className="text-[11px] bk-text-muted">Badge Diraih</div>
                </div>
              </div>
            </div>
          </section>

          {/* Badge Collection */}
          <section className="bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-400" />
              Koleksi Badge Pencapaian
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {BADGE_CATALOG.map((badge) => {
                const unlocked = earnedBadges.includes(badge.id);
                return (
                  <div
                    key={badge.id}
                    className={`rounded-2xl p-4 space-y-2 ${
                      unlocked ? 'bk-surface-elevated border border-cyan-400/30' : 'bk-surface-elevated opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold bk-text-primary">{badge.title}</span>
                      {unlocked ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 bk-text-muted shrink-0" />
                      )}
                    </div>
                    <p className="text-xs bk-text-secondary leading-relaxed">{badge.description}</p>
                    <div className="text-[11px] text-cyan-400">Syarat: {badge.criteria}</div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Edit Profile & Preferences */}
          <form onSubmit={(e) => void handleSaveSettings(e)} className="lg:col-span-8 bk-surface rounded-3xl p-6 space-y-6">
            <h2 className="text-lg font-display font-bold bk-text-primary">Edit Profil & Akademik</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Nama Tampilan</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Jenjang Pendidikan</label>
                <select
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                >
                  {EDUCATION_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Kelas / Semester</label>
                <input
                  type="text"
                  value={gradeOrSemester}
                  onChange={(e) => setGradeOrSemester(e.target.value)}
                  placeholder="Contoh: Kelas 11 IPA / Semester 3"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Kota</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Kabupaten</label>
                <input
                  type="text"
                  value={regency}
                  onChange={(e) => setRegency(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Provinsi</label>
                <input
                  type="text"
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Institusi / Sekolah (Privat)</label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Opsional, hanya terlihat olehmu"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Tanggal Lahir DD/MM (Opsional)</label>
                <input
                  type="text"
                  value={birthDayMonth}
                  onChange={(e) => setBirthDayMonth(e.target.value)}
                  placeholder="DD/MM (contoh: 17/08)"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Jam Pengingat Belajar</label>
                <input
                  type="time"
                  value={studyReminderTime}
                  onChange={(e) => setStudyReminderTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Bio Singkat</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={400}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary resize-none"
              />
            </div>

            {/* Toggles */}
            <div className="space-y-3 pt-2 border-t bk-border">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium bk-text-primary flex items-center gap-2">
                    {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 bk-text-muted" />}
                    Efek Suara Pembelajaran
                  </div>
                  <div className="text-xs bk-text-muted">Mainkan nada halus saat memperoleh XP atau naik level.</div>
                </div>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSoundEnabled(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium bk-text-primary">Sembunyikan Identitas di Leaderboard Publik</div>
                  <div className="text-xs bk-text-muted">Namamu tidak ditampilkan di BKUY TOP 10 regional.</div>
                </div>
                <input
                  type="checkbox"
                  checked={hidePublicIdentity}
                  onChange={(e) => setHidePublicIdentity(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium bk-text-primary">Notifikasi Pengingat Jadwal</div>
                  <div className="text-xs bk-text-muted">Terima pembaruan pengingat belajar & pengumuman penting.</div>
                </div>
                <input
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium bk-text-primary">Buletin & Tips Belajar</div>
                  <div className="text-xs bk-text-muted">Opsional: terima ringkasan fitur dan tips belajar dari tim BelajarKuy.</div>
                </div>
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bk-accent-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </form>

          {/* Theme + Security + Data Export + Delete Account */}
          <div className="lg:col-span-4 space-y-6">
            <section className="bk-surface rounded-3xl p-6 space-y-4">
              <h3 className="text-base font-display font-bold bk-text-primary flex items-center gap-2">
                <Palette className="w-4 h-4 text-cyan-400" />
                Tema Tampilan
              </h3>
              <div className="space-y-2">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void setTheme(t.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      theme === t.id
                        ? 'bk-surface-elevated border-cyan-400/60'
                        : 'bk-surface-elevated border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="text-xs font-semibold bk-text-primary">{t.label}</div>
                    <div className="text-[11px] bk-text-muted mt-0.5">{t.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            <section className="bk-surface rounded-3xl p-6 space-y-3">
              <h3 className="text-base font-display font-bold bk-text-primary">Keamanan & Data Pribadi</h3>
              <div className="text-xs bk-text-muted">
                Email akun: <span className="bk-text-primary font-mono-tabular">{privateInfo?.email || firebaseUser?.email}</span>
              </div>

              <button
                type="button"
                onClick={() => void handlePasswordReset()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                Kirim Tautan Reset Kata Sandi
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Ekspor Seluruh Data Belajar (JSON)
              </button>

              <div className="pt-3 border-t bk-border space-y-2">
                {!deleteConfirmOpen ? (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Akun Permanen
                  </button>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-rose-200">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                      <span>Tindakan ini permanen. Ketik <strong>HAPUS</strong> untuk mengonfirmasi.</span>
                    </div>
                    <input
                      type="text"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="Ketik HAPUS"
                      className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary font-mono-tabular"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDeleteAccount()}
                        className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        {deleting ? 'Menghapus...' : 'Konfirmasi Hapus'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteConfirmOpen(false);
                          setDeleteConfirmText('');
                        }}
                        className="px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
