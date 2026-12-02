import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createStudySchedule,
  deleteStudySchedule,
  toggleScheduleCompletion,
} from '../lib/firestoreHelpers';
import type { KnowledgeDocument, StudySchedule } from '../types/belajarkuy';

interface SchedulePageProps {
  schedules: StudySchedule[];
  documents: KnowledgeDocument[];
}

export function SchedulePage({ schedules, documents }: SchedulePageProps) {
  const { firebaseUser, privateInfo, updateProfileData, awardLearningActivity, pushToast } = useAuth();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Matematika');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('19:00');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [kind, setKind] = useState<StudySchedule['kind']>('spaced_repetition');
  const [confidence, setConfidence] = useState(3);
  const [docId, setDocId] = useState('');
  const [saving, setSaving] = useState(false);

  const [reminderTime, setReminderTime] = useState(privateInfo?.studyReminderTime || '19:00');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim()) return;
    setSaving(true);
    try {
      const intervalDays = confidence <= 2 ? 1 : confidence === 3 ? 3 : 7;
      await createStudySchedule(firebaseUser.uid, {
        title: title.trim(),
        subject: subject.trim() || 'Umum',
        documentId: docId || undefined,
        scheduledDate,
        scheduledTime,
        durationMinutes,
        kind,
        repetitionIntervalDays: intervalDays,
        confidence,
        completed: false,
      });
      setTitle('');
      pushToast('Jadwal Ditambahkan', `Pengulangan dijadwalkan setiap ${intervalDays} hari.`, 'success');
    } catch (error) {
      pushToast('Gagal Menyimpan', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: StudySchedule) => {
    if (!firebaseUser) return;
    await toggleScheduleCompletion(firebaseUser.uid, item);
    if (!item.completed) {
      await awardLearningActivity({
        xpDelta: 30,
        studyMinutesDelta: item.durationMinutes,
        reason: `Menyelesaikan jadwal "${item.title}"`,
      });
    }
  };

  const handleSaveReminder = async () => {
    await updateProfileData({}, { studyReminderTime: reminderTime });
    pushToast('Pengingat Diperbarui', `Pengingat belajar harian diatur pukul ${reminderTime}.`, 'success');
  };

  // Current month calendar grid
  const calendarDays = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string; items: StudySchedule[] }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, iso: `empty-${i}`, items: [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        day: d,
        iso,
        items: schedules.filter((s) => s.scheduledDate === iso),
      });
    }
    return cells;
  }, [schedules]);

  const monthLabel = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-8">
      {/* Smart Planner & Spaced Repetition Creator */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
              <CalendarIcon className="w-6 h-6 text-cyan-400" />
              Jadwal Belajar & Spaced Repetition
            </h1>
            <p className="text-sm bk-text-secondary">
              Sistem pengulangan terjadwal menyesuaikan interval ulang berdasarkan tingkat keyakinanmu.
            </p>
          </div>

          <div className="flex items-center gap-2 bk-surface-elevated rounded-xl px-3 py-2">
            <Bell className="w-4 h-4 text-cyan-400" />
            <span className="text-xs bk-text-secondary">Pengingat Harian:</span>
            <input
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="bg-transparent text-xs font-mono-tabular bk-text-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveReminder()}
              className="px-2.5 py-1 rounded-lg bk-accent-bg text-xs font-semibold cursor-pointer"
            >
              Simpan
            </button>
          </div>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Target belajar (mis. Review Teorema Pythagoras)"
            className="px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Mata Pelajaran"
            className="px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
          />
          <select
            value={docId}
            onChange={(e) => setDocId(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
          >
            <option value="">Tautkan dokumen Vault (Opsional)</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="flex-1 px-3 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
            />
            <input
              type="time"
              value={scheduledTime}
              onChange={(e) => setScheduledTime(e.target.value)}
              className="w-28 px-3 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as StudySchedule['kind'])}
              className="flex-1 px-3 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              <option value="spaced_repetition">Spaced Repetition</option>
              <option value="daily_target">Target Harian</option>
              <option value="weekly_eval">Evaluasi Mingguan</option>
              <option value="custom">Kustom</option>
            </select>
            <input
              type="number"
              min={5}
              max={240}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
              className="w-24 px-3 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
              title="Durasi menit"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1">
              <label className="block text-[11px] bk-text-muted mb-1">Keyakinan (1–5): {confidence}</label>
              <input
                type="range"
                min={1}
                max={5}
                value={confidence}
                onChange={(e) => setConfidence(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah
            </button>
          </div>
        </form>
      </section>

      {/* Calendar + Task List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-display font-bold bk-text-primary capitalize">{monthLabel}</h2>
          <div className="grid grid-cols-7 gap-2 text-center text-xs bk-text-muted pb-1">
            {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((cell) => (
              <div
                key={cell.iso}
                className={`min-h-[68px] rounded-xl p-1.5 text-xs ${
                  cell.day ? 'bk-surface-elevated' : 'opacity-0 pointer-events-none'
                }`}
              >
                {cell.day && (
                  <>
                    <div className="font-mono-tabular text-[11px] bk-text-secondary">{cell.day}</div>
                    {cell.items.slice(0, 2).map((it) => (
                      <div
                        key={it.id}
                        className={`mt-1 px-1 py-0.5 rounded text-[10px] truncate ${
                          it.completed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'
                        }`}
                      >
                        {it.title}
                      </div>
                    ))}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 max-h-[540px] overflow-y-auto">
          <h2 className="text-lg font-display font-bold bk-text-primary">Antrean Belajar & Pengulangan</h2>
          {schedules.length === 0 ? (
            <p className="text-sm bk-text-muted py-8 text-center">Belum ada jadwal tersimpan.</p>
          ) : (
            <div className="space-y-3">
              {schedules.map((s) => (
                <div key={s.id} className="bk-surface-elevated rounded-2xl p-4 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void handleToggle(s)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <CheckCircle2
                      className={`w-5 h-5 mt-0.5 shrink-0 ${s.completed ? 'text-emerald-400' : 'bk-text-muted'}`}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className={`text-sm font-semibold truncate ${s.completed ? 'line-through opacity-60' : 'bk-text-primary'}`}>
                        {s.title}
                      </div>
                      <div className="text-xs bk-text-muted flex flex-wrap items-center gap-2">
                        <span>{s.subject}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {s.scheduledDate} {s.scheduledTime || ''} ({s.durationMinutes}m)
                        </span>
                        {s.repetitionIntervalDays ? (
                          <span className="inline-flex items-center gap-1 text-cyan-400">
                            <Repeat className="w-3 h-3" /> Interval {s.repetitionIntervalDays}h
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus jadwal"
                    onClick={() => firebaseUser && void deleteStudySchedule(firebaseUser.uid, s.id)}
                    className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
