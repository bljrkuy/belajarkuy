import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Flag,
  Lock,
  Mail,
  Megaphone,
  Send,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatFirestoreTime } from '../lib/firestoreHelpers';
import type {
  AnnouncementItem,
  ReviewItem,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types/belajarkuy';

interface ReportRecord {
  id: string;
  reporterUid: string;
  roomId: string;
  messageId: string;
  reason: string;
  status: 'pending' | 'reviewed' | 'resolved';
  createdAt?: unknown;
}

interface TelemetryPayload {
  totalRequests: number;
  totalTokens: number;
  avgLatencyMs: number;
  errorCount: number;
  recentLogs: Array<{
    endpoint: string;
    model: string;
    latencyMs: number;
    tokens: number;
    ok: boolean;
    timestamp: string;
  }>;
}

interface EmailLogItem {
  id: string;
  subject: string;
  segment: string;
  recipientCount: number;
  status: string;
  providerConfigured: boolean;
  sentAt: string;
}

type AdminTab = 'overview' | 'users' | 'content' | 'moderation' | 'mail';

export function AdminDashboardPage() {
  const { firebaseUser, isAdmin, authorizedFetch, pushToast } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryPayload | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailLogItem[]>([]);
  const [providerConfigured, setProviderConfigured] = useState(false);

  // Content composer
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState<'announcement' | 'faq'>('announcement');
  const [savingAnn, setSavingAnn] = useState(false);

  // Review reply drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Mail composer
  const [mailSegment, setMailSegment] = useState('Semua');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [sendingMail, setSendingMail] = useState(false);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const [usersSnap, repSnap, revSnap, annSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'messageReports'), limit(60))),
        getDocs(query(collection(db, 'reviews'), limit(60))),
        getDocs(query(collection(db, 'announcements'), limit(50))),
      ]);

      setUsersList(usersSnap.docs.map((d) => d.data() as UserProfile));
      setReports(repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportRecord, 'id'>) })));
      setReviews(revSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewItem, 'id'>) })));
      setAnnouncements(
        annSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'admin collections');
    }

    try {
      const [telResp, mailResp] = await Promise.all([
        authorizedFetch('/api/admin/ai-telemetry'),
        authorizedFetch('/api/admin/email-logs'),
      ]);
      if (telResp.ok) {
        setTelemetry((await telResp.json()) as TelemetryPayload);
      }
      if (mailResp.ok) {
        const data = (await mailResp.json()) as { providerConfigured: boolean; logs: EmailLogItem[] };
        setProviderConfigured(data.providerConfigured);
        setEmailLogs(data.logs);
      }
    } catch {
      // Ignore transient telemetry fetch failure
    }
  };

  useEffect(() => {
    void loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.studentId.toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  if (!isAdmin) {
    return (
      <div className="bk-surface rounded-3xl p-10 text-center space-y-3">
        <Lock className="w-8 h-8 text-rose-400 mx-auto" />
        <h1 className="text-xl font-display font-bold bk-text-primary">Akses Dibatasi</h1>
        <p className="text-sm bk-text-secondary">
          Halaman ini hanya dapat diakses oleh administrator resmi BelajarKuy.
        </p>
      </div>
    );
  }

  const writeAuditLog = async (action: string, targetType: string, targetId: string, summary: string) => {
    if (!firebaseUser) return;
    try {
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: firebaseUser.uid,
        action,
        targetType,
        targetId,
        summary: summary.slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'auditLogs');
    }
  };

  const handleRoleChange = async (targetUser: UserProfile, nextRole: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      setUsersList((prev) =>
        prev.map((u) => (u.uid === targetUser.uid ? { ...u, role: nextRole } : u))
      );
      await writeAuditLog('update_user_role', 'user', targetUser.uid, `Ubah role menjadi ${nextRole}`);
      pushToast('Peran Diperbarui', `${targetUser.displayName} sekarang ${nextRole}.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSavingAnn(true);
    try {
      const ref = await addDoc(collection(db, 'announcements'), {
        title: annTitle.trim().slice(0, 200),
        body: annBody.trim().slice(0, 4000),
        kind: annKind,
        isPublished: true,
        createdAt: serverTimestamp(),
      });
      await writeAuditLog('create_announcement', 'announcement', ref.id, annTitle.trim());
      setAnnTitle('');
      setAnnBody('');
      await loadAdminData();
      pushToast('Konten Diterbitkan', 'Pengumuman / FAQ berhasil disimpan.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'announcements');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    try {
      await deleteDoc(doc(db, 'announcements', annId));
      setAnnouncements((prev) => prev.filter((a) => a.id !== annId));
      await writeAuditLog('delete_announcement', 'announcement', annId, 'Hapus pengumuman/FAQ');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `announcements/${annId}`);
    }
  };

  const handleResolveReport = async (rep: ReportRecord, removeMessage: boolean) => {
    try {
      if (removeMessage) {
        await updateDoc(doc(db, 'communityRooms', rep.roomId, 'messages', rep.messageId), {
          isDeleted: true,
        });
      }
      await updateDoc(doc(db, 'messageReports', rep.id), {
        status: 'resolved',
      });
      setReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, status: 'resolved' } : r)));
      await writeAuditLog(
        'resolve_report',
        'messageReport',
        rep.id,
        removeMessage ? 'Selesaikan laporan & hapus pesan' : 'Tandai laporan selesai'
      );
      pushToast('Laporan Ditindaklanjuti', 'Status moderasi diperbarui.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `messageReports/${rep.id}`);
    }
  };

  const handleRespondReview = async (rev: ReviewItem) => {
    const responseText = (replyDrafts[rev.id] ?? rev.adminResponse ?? '').trim();
    if (!responseText) return;
    try {
      await updateDoc(doc(db, 'reviews', rev.id), {
        adminResponse: responseText.slice(0, 1000),
      });
      setReviews((prev) =>
        prev.map((r) => (r.id === rev.id ? { ...r, adminResponse: responseText } : r))
      );
      await writeAuditLog('respond_review', 'review', rev.id, 'Balas ulasan pengguna');
      pushToast('Balasan Tersimpan', 'Tanggapan resmi tim telah ditampilkan pada ulasan.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reviews/${rev.id}`);
    }
  };

  const handleSendMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailSubject.trim() || !mailBody.trim()) return;
    setSendingMail(true);
    try {
      const targetUsers =
        mailSegment === 'Semua'
          ? usersList
          : usersList.filter((u) => u.educationLevel === mailSegment);

      const recipientEmails: string[] = [];
      for (const u of targetUsers.slice(0, 50)) {
        const privSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'info'));
        if (privSnap.exists()) {
          const info = privSnap.data() as UserPrivateInfo;
          if (info.email && (info.emailNotifications !== false || info.marketingOptIn)) {
            recipientEmails.push(info.email);
          }
        }
      }

      const resp = await authorizedFetch('/api/admin/send-mail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: mailSubject.trim(),
          body: mailBody.trim(),
          segment: mailSegment,
          recipients: recipientEmails,
        }),
      });

      if (!resp.ok) {
        const err = (await resp.json()) as { error?: string };
        throw new Error(err.error || 'Gagal mengirim email admin.');
      }

      const logEntry = (await resp.json()) as EmailLogItem;
      setEmailLogs((prev) => [logEntry, ...prev]);
      await writeAuditLog('admin_send_mail', 'email', logEntry.id, `${mailSegment}: ${mailSubject.trim()}`);
      setMailSubject('');
      setMailBody('');
      pushToast('Pengiriman Diproses', logEntry.status, 'success');
    } catch (error) {
      pushToast('Gagal Mengirim Mail', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSendingMail(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bk-surface rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
            <Shield className="w-6 h-6 text-amber-400" />
            Admin Console BelajarKuy
          </h1>
          <p className="text-xs bk-text-secondary mt-1">
            Pemantauan ekosistem, moderasi komunitas, manajemen pengumuman, dan telemetri AI. Dokumen Knowledge Vault pribadi pengguna tetap terisolasi dan tidak dapat diakses admin.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'overview', label: 'Ringkasan', icon: Activity },
              { id: 'users', label: 'Pengguna', icon: Users },
              { id: 'content', label: 'Konten & FAQ', icon: Megaphone },
              { id: 'moderation', label: 'Moderasi', icon: Flag },
              { id: 'mail', label: 'Mail System', icon: Mail },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  tab === item.id ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {tab === 'overview' && (
        <div className="space-y-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Total Pengguna Terdaftar</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {usersList.length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Laporan Moderasi Pending</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {reports.filter((r) => r.status === 'pending').length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Total Request AI (Sesi Server)</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {telemetry?.totalRequests ?? 0}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Rata-rata Latensi AI</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {telemetry?.avgLatencyMs ?? 0} ms
              </div>
            </div>
          </section>

          <section className="bk-surface rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold bk-text-primary">Telemetri Layanan AI</h2>
              <span className="text-xs font-mono-tabular bk-text-muted">
                Token: {telemetry?.totalTokens ?? 0} · Error: {telemetry?.errorCount ?? 0}
              </span>
            </div>
            {!telemetry || telemetry.recentLogs.length === 0 ? (
              <p className="text-sm bk-text-muted">Belum ada log panggilan AI pada sesi server saat ini.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b bk-border bk-text-muted">
                      <th className="py-2 pr-4">Endpoint</th>
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Latensi</th>
                      <th className="py-2 pr-4">Token</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {telemetry.recentLogs.slice(0, 12).map((log, i) => (
                      <tr key={i} className="border-b bk-border/50">
                        <td className="py-2.5 pr-4 font-mono-tabular bk-text-primary">{log.endpoint}</td>
                        <td className="py-2.5 pr-4 bk-text-secondary">{log.model}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular bk-text-secondary">{log.latencyMs} ms</td>
                        <td className="py-2.5 pr-4 font-mono-tabular bk-text-secondary">{log.tokens}</td>
                        <td className="py-2.5">
                          <span className={log.ok ? 'text-emerald-400' : 'text-rose-400'}>
                            {log.ok ? 'OK' : 'Error'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'users' && (
        <section className="bk-surface rounded-3xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Manajemen Pengguna ({filteredUsers.length})
            </h2>
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Cari nama, username, atau Student ID..."
              className="px-3.5 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary w-full sm:w-72"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bk-border bk-text-muted">
                  <th className="py-2 pr-4">Pengguna</th>
                  <th className="py-2 pr-4">Student ID</th>
                  <th className="py-2 pr-4">Jenjang</th>
                  <th className="py-2 pr-4">XP & Level</th>
                  <th className="py-2">Peran</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="border-b bk-border/50">
                    <td className="py-3 pr-4">
                      <div className="font-semibold bk-text-primary">{u.displayName}</div>
                      <div className="bk-text-muted">@{u.username}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular bk-text-secondary">{u.studentId}</td>
                    <td className="py-3 pr-4 bk-text-secondary">{u.educationLevel || '—'}</td>
                    <td className="py-3 pr-4 font-mono-tabular bk-text-secondary">
                      {u.xp} XP · {u.level}
                    </td>
                    <td className="py-3">
                      <select
                        aria-label={`Ubah peran ${u.displayName}`}
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 rounded-lg bk-surface-elevated text-xs bk-text-primary"
                      >
                        <option value="user">user</option>
                        <option value="moderator">moderator</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleCreateAnnouncement(e)} className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 h-fit">
            <h2 className="text-lg font-display font-bold bk-text-primary">Buat Pengumuman / FAQ</h2>
            <select
              value={annKind}
              onChange={(e) => setAnnKind(e.target.value as 'announcement' | 'faq')}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              <option value="announcement">Pengumuman</option>
              <option value="faq">FAQ Bantuan</option>
            </select>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Judul pengumuman atau pertanyaan FAQ..."
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            />
            <textarea
              rows={4}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Isi penjelasan lengkap..."
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary resize-none"
            />
            <button
              type="submit"
              disabled={savingAnn}
              className="w-full py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
            >
              {savingAnn ? 'Menerbitkan...' : 'Terbitkan Konten'}
            </button>
          </form>

          <section className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Daftar Konten ({announcements.length})
            </h2>
            {announcements.length === 0 ? (
              <p className="text-sm bk-text-muted">Belum ada pengumuman atau FAQ diterbitkan.</p>
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => (
                  <div key={a.id} className="bk-surface-elevated rounded-2xl p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs text-cyan-400 font-semibold uppercase">{a.kind}</div>
                      <div className="text-sm font-semibold bk-text-primary">{a.title}</div>
                      <p className="text-xs bk-text-secondary leading-relaxed">{a.body}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Hapus konten"
                      onClick={() => void handleDeleteAnnouncement(a.id)}
                      className="p-2 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Laporan Pesan Komunitas ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <p className="text-sm bk-text-muted">Tidak ada laporan pesan komunitas saat ini.</p>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div key={rep.id} className="bk-surface-elevated rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-300">Room: {rep.roomId}</span>
                      <span className="bk-text-muted font-mono-tabular">
                        {rep.status} · {formatFirestoreTime(rep.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs bk-text-secondary">Alasan: {rep.reason}</p>
                    {rep.status !== 'resolved' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(rep, true)}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold cursor-pointer"
                        >
                          Hapus Pesan & Selesaikan
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(rep, false)}
                          className="px-3 py-1.5 rounded-lg bk-surface text-xs bk-text-primary cursor-pointer"
                        >
                          Tandai Selesai
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Tanggapi Review Pengguna ({reviews.length})
            </h2>
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {reviews.map((rev) => (
                <div key={rev.id} className="bk-surface-elevated rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold bk-text-primary">
                      {rev.authorName} · {rev.rating}/5 ★
                    </span>
                    <span className="bk-text-muted">{rev.category}</span>
                  </div>
                  <p className="text-xs bk-text-secondary">{rev.content}</p>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replyDrafts[rev.id] ?? rev.adminResponse ?? ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                      placeholder="Tulis tanggapan resmi..."
                      className="flex-1 px-3 py-1.5 rounded-lg bk-surface text-xs bk-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRespondReview(rev)}
                      className="px-3 py-1.5 rounded-lg bk-accent-bg text-xs font-semibold cursor-pointer"
                    >
                      Balas
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'mail' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleSendMail(e)} className="lg:col-span-6 bk-surface rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold bk-text-primary">Admin Mail Composer</h2>
              <span className="text-[11px] font-mono-tabular bk-text-muted">
                {providerConfigured ? 'Resend Terhubung' : 'Mode Antrean Internal'}
              </span>
            </div>
            <p className="text-xs bk-text-secondary">
              Pengiriman email hanya menjangkau pengguna yang mengaktifkan notifikasi atau buletin belajar.
            </p>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Segmen Penerima</label>
              <select
                value={mailSegment}
                onChange={(e) => setMailSegment(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
              >
                <option value="Semua">Semua Pengguna Aktif</option>
                <option value="SD">Jenjang SD</option>
                <option value="SMP">Jenjang SMP</option>
                <option value="SMA">Jenjang SMA</option>
                <option value="Perguruan Tinggi">Perguruan Tinggi</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Subjek Email</label>
              <input
                type="text"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                placeholder="Pembaruan BelajarKuy & Tips Mingguan"
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Isi Pesan</label>
              <textarea
                rows={5}
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder="Tulis pesan informasi pembelajaran..."
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={sendingMail}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingMail ? 'Memproses...' : 'Kirim Email Segmen'}
            </button>
          </form>

          <section className="lg:col-span-6 bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">Riwayat Pengiriman Mail</h2>
            {emailLogs.length === 0 ? (
              <p className="text-sm bk-text-muted">Belum ada riwayat pengiriman email pada sesi server ini.</p>
            ) : (
              <div className="space-y-3">
                {emailLogs.map((log) => (
                  <div key={log.id} className="bk-surface-elevated rounded-2xl p-4 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold bk-text-primary">{log.subject}</span>
                      <span className="font-mono-tabular text-cyan-400">{log.recipientCount} penerima</span>
                    </div>
                    <div className="text-[11px] bk-text-muted">
                      Segmen: {log.segment} · {log.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
