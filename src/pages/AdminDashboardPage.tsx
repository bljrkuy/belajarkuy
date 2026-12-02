import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart2,
  Bell,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Gift,
  Inbox,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  Send,
  Shield,
  Sliders,
  Trash2,
  Users,
  X,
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
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { CertificateCanvasCard } from '../components/CertificateCanvasCard';
import { ThemeCanvasArtwork } from '../components/ThemeCanvasArtwork';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { BADGE_CATALOG } from '../lib/levels';
import { PROFILE_THEMES } from '../lib/profileThemes';
import {
  adminAdjustUserStats,
  adminCreateCommunityRoom,
  adminDeleteCommunityRoom,
  adminIssueCertificate,
  adminSendDirectNotification,
  adminSendGiftToUser,
  adminUpdateCommunityRoom,
  deleteAdminLetter,
  deleteCertificateAdmin,
  fetchAdminLetters,
  fetchAllCertificatesAdmin,
  fetchAllCommunityRoomsAdmin,
  formatFirestoreTime,
  removeAdminLeaderboardEntryIfExists,
  removePublicLeaderboardEntryIfExists,
  subscribeAnnouncementPollVotes,
  syncAdminLeaderboardEntry,
  updateAdminLetterStatus,
} from '../lib/firestoreHelpers';
import type {
  AdminLetter,
  AnnouncementItem,
  CertificateRecord,
  CommunityRoom,
  PollVote,
  ReviewItem,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types/belajarkuy';

async function compressRoomIconFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format gambar tidak didukung.'));
    image.src = dataUrl;
  });

  const size = 240;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  const compressed = canvas.toDataURL('image/jpeg', 0.78);
  return compressed.length > 145000 ? canvas.toDataURL('image/jpeg', 0.58) : compressed;
}

function AdminAnnouncementPollStats({ ann }: { ann: AnnouncementItem }) {
  const [votes, setVotes] = useState<PollVote[]>([]);
  const hasPoll = ann.kind === 'update_poll' && Array.isArray(ann.pollOptions) && ann.pollOptions.length >= 2;

  useEffect(() => {
    if (!hasPoll) return;
    const unsub = subscribeAnnouncementPollVotes(ann.id, setVotes);
    return () => unsub();
  }, [ann.id, hasPoll]);

  if (!hasPoll || !ann.pollOptions) return null;
  const total = votes.length;

  return (
    <div className="mt-2 pt-2 border-t bk-border space-y-1">
      <div className="text-[11px] font-semibold text-cyan-300">
        {ann.pollQuestion || 'Voting Update:'} ({total} suara)
      </div>
      {ann.pollOptions.map((opt, idx) => {
        const count = votes.filter((v) => v.optionIndex === idx).length;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={idx} className="flex items-center justify-between text-[11px] bk-text-muted">
            <span className="truncate">{opt}</span>
            <span className="font-mono-tabular shrink-0">{pct}% ({count})</span>
          </div>
        );
      })}
    </div>
  );
}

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

type AdminTab =
  | 'overview'
  | 'users'
  | 'gifts'
  | 'certificates'
  | 'rooms'
  | 'content'
  | 'moderation'
  | 'letters'
  | 'mail';

export function AdminDashboardPage() {
  const { firebaseUser, isAdmin, authorizedFetch, pushToast } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [adminLetters, setAdminLetters] = useState<AdminLetter[]>([]);
  const [allCerts, setAllCerts] = useState<CertificateRecord[]>([]);
  const [communityRooms, setCommunityRooms] = useState<CommunityRoom[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryPayload | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailLogItem[]>([]);
  const [providerConfigured, setProviderConfigured] = useState(false);

  // Content composer
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState<'announcement' | 'faq' | 'update_poll'>('announcement');
  const [annPollQuestion, setAnnPollQuestion] = useState('');
  const [annPollOptions, setAnnPollOptions] = useState<string[]>(['', '']);
  const [savingAnn, setSavingAnn] = useState(false);

  // Gift / XP states
  const [giftTargetMode, setGiftTargetMode] = useState<'single' | 'all'>('single');
  const [giftTargetUid, setGiftTargetUid] = useState('');
  const [giftXp, setGiftXp] = useState<number>(500);
  const [giftThemeId, setGiftThemeId] = useState<string>('');
  const [giftBadgeId, setGiftBadgeId] = useState<string>('');
  const [giftTitle, setGiftTitle] = useState('Apresiasi & Hadiah dari Admin BelajarKuy');
  const [giftMessage, setGiftMessage] = useState('Terima kasih sudah aktif belajar dan bertumbuh di BelajarKuy!');
  const [sendingGift, setSendingGift] = useState(false);

  // Certificate creator states
  const [certTargetMode, setCertTargetMode] = useState<'user' | 'custom'>('user');
  const [certTargetUid, setCertTargetUid] = useState('');
  const [certRecipientName, setCertRecipientName] = useState('');
  const [certStudentId, setCertStudentId] = useState('');
  const [certPeriodLabel, setCertPeriodLabel] = useState(() =>
    new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
  );
  const [certTitle, setCertTitle] = useState('Sertifikat Penghargaan & Pencapaian Belajar BelajarKuy');
  const [certActivities, setCertActivities] = useState<number>(10);
  const [certSendNotif, setCertSendNotif] = useState(true);
  const [issuingCert, setIssuingCert] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);

  // Community room CRUD states
  const [newRoomSlug, setNewRoomSlug] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomSubject, setNewRoomSubject] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [newRoomAvatar, setNewRoomAvatar] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [editingRoom, setEditingRoom] = useState<CommunityRoom | null>(null);
  const [editRoomName, setEditRoomName] = useState('');
  const [editRoomDesc, setEditRoomDesc] = useState('');
  const [editRoomAvatar, setEditRoomAvatar] = useState('');
  const [editRoomPublic, setEditRoomPublic] = useState(true);
  const [savingRoomEdit, setSavingRoomEdit] = useState(false);

  // Manage single user stats & direct notification modal
  const [manageUser, setManageUser] = useState<UserProfile | null>(null);
  const [manageXp, setManageXp] = useState<number>(0);
  const [manageStreak, setManageStreak] = useState<number>(1);
  const [directNotifTitle, setDirectNotifTitle] = useState('');
  const [directNotifBody, setDirectNotifBody] = useState('');
  const [savingManageUser, setSavingManageUser] = useState(false);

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
      const [usersSnap, repSnap, revSnap, annSnap, loadedLetters, loadedCerts, loadedRooms] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'messageReports'), limit(60))),
        getDocs(query(collection(db, 'reviews'), limit(60))),
        getDocs(query(collection(db, 'announcements'), limit(50))),
        fetchAdminLetters(),
        fetchAllCertificatesAdmin(),
        fetchAllCommunityRoomsAdmin(),
      ]);

      const loadedUsers = usersSnap.docs.map((d) => d.data() as UserProfile);
      setUsersList(loadedUsers);
      if (loadedUsers.length > 0) {
        setGiftTargetUid((prev) => prev || loadedUsers[0].uid);
        setCertTargetUid((prev) => prev || loadedUsers[0].uid);
      }
      setReports(repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportRecord, 'id'>) })));
      setReviews(revSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewItem, 'id'>) })));
      setAnnouncements(
        annSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementItem, 'id'>) }))
      );
      setAdminLetters(loadedLetters);
      setAllCerts(loadedCerts);
      setCommunityRooms(loadedRooms);

      // Ensure no admin remains in the public learner leaderboard
      for (const u of loadedUsers) {
        if (u.role === 'admin' || u.role === 'super_admin') {
          void removePublicLeaderboardEntryIfExists(u.uid);
          void syncAdminLeaderboardEntry(u.uid, {
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl || '',
            city: u.city || 'Jakarta Selatan',
            regency: u.regency || u.city || 'Jakarta Selatan',
            province: u.province || 'DKI Jakarta',
            role: u.role === 'super_admin' ? 'super_admin' : 'admin',
            xp: u.xp || 0,
            weeklyXp: u.xp || 0,
            monthlyXp: u.xp || 0,
            level: u.level || 'Beginner',
            badgesCount: Array.isArray(u.badges) ? u.badges.length : 0,
          });
        }
      }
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

  const ecosystemStats = useMemo(() => {
    const totalXp = usersList.reduce((acc, u) => acc + (u.xp || 0), 0);
    const levels: Record<string, number> = {
      SD: 0,
      SMP: 0,
      SMA: 0,
      'Perguruan Tinggi': 0,
    };
    usersList.forEach((u) => {
      if (u.educationLevel && u.educationLevel in levels) {
        levels[u.educationLevel] += 1;
      }
    });
    return { totalXp, levels };
  }, [usersList]);

  useEffect(() => {
    if (certTargetMode !== 'user' || !certTargetUid) return;
    const found = usersList.find((u) => u.uid === certTargetUid);
    if (found) {
      setCertRecipientName(found.displayName);
      setCertStudentId(found.studentId);
      setCertActivities(
        Math.max(1, (found.totalDocuments || 0) + (found.totalQuizzes || 0) || 10)
      );
    }
  }, [certTargetMode, certTargetUid, usersList]);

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

      if (nextRole === 'admin' || nextRole === 'super_admin') {
        await setDoc(doc(db, 'admins', targetUser.uid), {
          uid: targetUser.uid,
          role: nextRole,
          updatedAt: serverTimestamp(),
        });
        await removePublicLeaderboardEntryIfExists(targetUser.uid);
        await syncAdminLeaderboardEntry(targetUser.uid, {
          username: targetUser.username,
          displayName: targetUser.displayName,
          avatarUrl: targetUser.avatarUrl || '',
          city: targetUser.city || 'Jakarta Selatan',
          regency: targetUser.regency || targetUser.city || 'Jakarta Selatan',
          province: targetUser.province || 'DKI Jakarta',
          role: nextRole,
          xp: targetUser.xp || 0,
          weeklyXp: targetUser.xp || 0,
          monthlyXp: targetUser.xp || 0,
          level: targetUser.level || 'Beginner',
          badgesCount: Array.isArray(targetUser.badges) ? targetUser.badges.length : 0,
        });
      } else {
        await deleteDoc(doc(db, 'admins', targetUser.uid)).catch(() => undefined);
        await removeAdminLeaderboardEntryIfExists(targetUser.uid);
      }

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
    const cleanPollOpts = annPollOptions.map((o) => o.trim().slice(0, 120)).filter(Boolean).slice(0, 6);
    if (annKind === 'update_poll' && cleanPollOpts.length < 2) {
      pushToast('Lengkapi Opsi Vote', 'Voting update membutuhkan minimal 2 pilihan jawaban.', 'error');
      return;
    }
    setSavingAnn(true);
    try {
      const docPayload: Record<string, unknown> = {
        title: annTitle.trim().slice(0, 200),
        body: annBody.trim().slice(0, 4000),
        kind: annKind,
        isPublished: true,
        createdAt: serverTimestamp(),
      };
      if (annKind === 'update_poll') {
        docPayload.pollQuestion = (annPollQuestion.trim() || annTitle.trim()).slice(0, 300);
        docPayload.pollOptions = cleanPollOpts;
      }

      const ref = await addDoc(collection(db, 'announcements'), docPayload);
      await writeAuditLog('create_announcement', 'announcement', ref.id, annTitle.trim());
      setAnnTitle('');
      setAnnBody('');
      setAnnPollQuestion('');
      setAnnPollOptions(['', '']);
      await loadAdminData();
      pushToast('Konten Diterbitkan', 'Pengumuman / Info Vote berhasil disimpan.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'announcements');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleToggleLetterStatus = async (letter: AdminLetter) => {
    const nextStatus = letter.status === 'unread' ? 'read' : 'unread';
    await updateAdminLetterStatus(letter.id, nextStatus);
    setAdminLetters((prev) => prev.map((l) => (l.id === letter.id ? { ...l, status: nextStatus } : l)));
  };

  const handleDeleteLetter = async (letterId: string) => {
    await deleteAdminLetter(letterId);
    setAdminLetters((prev) => prev.filter((l) => l.id !== letterId));
    pushToast('Surat Dihapus', 'Surat telah dihapus dari kotak masuk admin.', 'info');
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

  const handleSendGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingGift) return;
    const safeXp = Math.max(0, Math.round(Number(giftXp) || 0));
    if (safeXp === 0 && !giftThemeId && !giftBadgeId && !giftMessage.trim()) {
      pushToast('Lengkapi Hadiah', 'Isi minimal jumlah XP, tema, badge, atau pesan hadiah.', 'error');
      return;
    }

    const targets =
      giftTargetMode === 'all'
        ? usersList
        : usersList.filter((u) => u.uid === giftTargetUid);

    if (targets.length === 0) {
      pushToast('Penerima Belum Dipilih', 'Pilih pengguna tujuan terlebih dahulu.', 'error');
      return;
    }

    setSendingGift(true);
    try {
      const updatedMap = new Map<
        string,
        { xp: number; level: string; ownedProfileThemes: string[]; badges: string[] }
      >();
      for (const target of targets) {
        const res = await adminSendGiftToUser(target, {
          xpDelta: safeXp,
          giftThemeId: giftThemeId || undefined,
          giftBadgeId: giftBadgeId || undefined,
          giftTitle: giftTitle.trim() || undefined,
          giftMessage: giftMessage.trim() || undefined,
        });
        updatedMap.set(target.uid, res);
      }

      setUsersList((prev) =>
        prev.map((u) => {
          const next = updatedMap.get(u.uid);
          return next ? { ...u, ...next } : u;
        })
      );

      await writeAuditLog(
        'send_admin_gift',
        'gift',
        giftTargetMode === 'all' ? 'ALL_USERS' : targets[0].uid,
        `Gift (${safeXp} XP${giftThemeId ? `, tema:${giftThemeId}` : ''}${giftBadgeId ? `, badge:${giftBadgeId}` : ''}) ke ${targets.length} pengguna`
      );
      pushToast(
        'Gift Berhasil Dikirim!',
        `Hadiah terkirim ke ${targets.length} pengguna lengkap dengan notifikasi.`,
        'success'
      );
    } catch (error) {
      pushToast('Gagal Mengirim Gift', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSendingGift(false);
    }
  };

  const handleAdminIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || issuingCert) return;
    if (!certRecipientName.trim() || !certTitle.trim()) {
      pushToast('Lengkapi Sertifikat', 'Nama penerima dan judul sertifikat wajib diisi.', 'error');
      return;
    }
    const targetUid = certTargetMode === 'user' && certTargetUid ? certTargetUid : firebaseUser.uid;
    const targetStudentId =
      certStudentId.trim().length >= 4 ? certStudentId.trim() : `BKUY-ADM-${Date.now().toString(36).slice(-4).toUpperCase()}`;

    setIssuingCert(true);
    try {
      const created = await adminIssueCertificate({
        uid: targetUid,
        recipientName: certRecipientName.trim(),
        studentId: targetStudentId,
        periodLabel: certPeriodLabel.trim(),
        achievementTitle: certTitle.trim(),
        totalActivities: Math.max(1, Math.round(Number(certActivities) || 1)),
        sendNotification: certTargetMode === 'user' ? certSendNotif : false,
      });
      setAllCerts((prev) => [created, ...prev]);
      await writeAuditLog(
        'admin_issue_certificate',
        'certificate',
        created.certId,
        `Terbitkan sertifikat untuk ${created.recipientName}`
      );
      pushToast('Sertifikat Diterbitkan!', `ID: ${created.certId}`, 'success');
    } catch (error) {
      pushToast('Gagal Menerbitkan Sertifikat', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setIssuingCert(false);
    }
  };

  const handleDeleteCertificate = async (certId: string) => {
    try {
      await deleteCertificateAdmin(certId);
      setAllCerts((prev) => prev.filter((c) => c.certId !== certId));
      await writeAuditLog('delete_certificate', 'certificate', certId, `Hapus sertifikat ${certId}`);
      pushToast('Sertifikat Dihapus', `Sertifikat ${certId} telah dicabut.`, 'info');
    } catch (error) {
      pushToast('Gagal Menghapus', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRoom || !newRoomName.trim()) return;
    const derivedSlug = (newRoomSlug.trim() || newRoomName.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    setCreatingRoom(true);
    try {
      const created = await adminCreateCommunityRoom({
        slug: derivedSlug,
        name: newRoomName.trim(),
        subject: newRoomSubject.trim() || newRoomName.trim(),
        description: newRoomDesc.trim() || undefined,
        avatarUrl: newRoomAvatar.trim() || undefined,
        isPublic: true,
      });
      setCommunityRooms((prev) => {
        const next = [...prev.filter((r) => r.id !== created.id), created];
        next.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
        return next;
      });
      setNewRoomSlug('');
      setNewRoomName('');
      setNewRoomSubject('');
      setNewRoomDesc('');
      setNewRoomAvatar('');
      await writeAuditLog('create_community_room', 'communityRoom', created.id, `Buat grup ${created.name}`);
      pushToast('Grup Belajar Dibuat!', `Grup "${created.name}" siap digunakan di Komunitas.`, 'success');
    } catch (error) {
      pushToast('Gagal Membuat Grup', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleSaveRoomEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom || savingRoomEdit) return;
    setSavingRoomEdit(true);
    try {
      await adminUpdateCommunityRoom(editingRoom.id, {
        name: editRoomName.trim() || editingRoom.name,
        description: editRoomDesc.trim(),
        avatarUrl: editRoomAvatar.trim(),
        isPublic: editRoomPublic,
      });
      setCommunityRooms((prev) =>
        prev.map((r) =>
          r.id === editingRoom.id
            ? {
                ...r,
                name: editRoomName.trim() || editingRoom.name,
                description: editRoomDesc.trim(),
                avatarUrl: editRoomAvatar.trim(),
                isPublic: editRoomPublic,
              }
            : r
        )
      );
      await writeAuditLog('update_community_room', 'communityRoom', editingRoom.id, `Perbarui grup ${editRoomName.trim()}`);
      setEditingRoom(null);
      pushToast('Grup Diperbarui', 'Detail dan visibilitas grup berhasil disimpan.', 'success');
    } catch (error) {
      pushToast('Gagal Memperbarui Grup', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingRoomEdit(false);
    }
  };

  const handleDeleteRoom = async (room: CommunityRoom) => {
    try {
      await adminDeleteCommunityRoom(room.id);
      setCommunityRooms((prev) => prev.filter((r) => r.id !== room.id));
      await writeAuditLog('delete_community_room', 'communityRoom', room.id, `Hapus grup ${room.name}`);
      pushToast('Grup Dihapus', `Grup "${room.name}" dihapus dari daftar komunitas.`, 'info');
    } catch (error) {
      pushToast('Gagal Menghapus Grup', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    }
  };

  const handleSaveManageUserStats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageUser || savingManageUser) return;
    setSavingManageUser(true);
    try {
      const updated = await adminAdjustUserStats(manageUser, {
        xp: manageXp,
        streakDays: manageStreak,
      });
      setUsersList((prev) =>
        prev.map((u) => (u.uid === manageUser.uid ? { ...u, ...updated } : u))
      );
      setManageUser((prev) => (prev ? { ...prev, ...updated } : null));
      await writeAuditLog('adjust_user_stats', 'user', manageUser.uid, `Set XP=${updated.xp}, Streak=${updated.streakDays}`);
      pushToast('Statistik Diperbarui', `XP & Streak ${manageUser.displayName} disimpan.`, 'success');
    } catch (error) {
      pushToast('Gagal Memperbarui', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingManageUser(false);
    }
  };

  const handleSendDirectUserNotif = async () => {
    if (!manageUser || !directNotifTitle.trim() || !directNotifBody.trim()) {
      pushToast('Lengkapi Pesan', 'Isi judul dan isi notifikasi personal.', 'error');
      return;
    }
    setSavingManageUser(true);
    try {
      await adminSendDirectNotification(manageUser.uid, {
        title: directNotifTitle.trim(),
        body: directNotifBody.trim(),
        category: 'system',
      });
      setDirectNotifTitle('');
      setDirectNotifBody('');
      await writeAuditLog('send_direct_notif', 'user', manageUser.uid, `Kirim notifikasi ke ${manageUser.displayName}`);
      pushToast('Notifikasi Terkirim', `Pesan terkirim ke lonceng notifikasi ${manageUser.displayName}.`, 'success');
    } catch (error) {
      pushToast('Gagal Mengirim Notifikasi', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingManageUser(false);
    }
  };

  const handleExportUsersReport = (format: 'json' | 'csv') => {
    const safeRows = usersList.map((u) => ({
      uid: u.uid,
      studentId: u.studentId,
      displayName: u.displayName,
      username: u.username,
      educationLevel: u.educationLevel || '',
      city: u.city || '',
      province: u.province || '',
      role: u.role,
      xp: u.xp || 0,
      level: u.level || 'Beginner',
      streakDays: u.streakDays || 0,
    }));

    let content = '';
    let mime = 'application/json';
    if (format === 'json') {
      content = JSON.stringify({ exportedAt: new Date().toISOString(), count: safeRows.length, users: safeRows }, null, 2);
    } else {
      mime = 'text/csv;charset=utf-8;';
      const headers = Object.keys(safeRows[0] || { uid: '', studentId: '', displayName: '' });
      const lines = [
        headers.join(','),
        ...safeRows.map((row) =>
          headers
            .map((h) => `"${String((row as Record<string, unknown>)[h] ?? '').replace(/"/g, '""')}"`)
            .join(',')
        ),
      ];
      content = lines.join('\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BelajarKuy-Users-Report.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Laporan Diekspor', `Data ${safeRows.length} pengguna berhasil diunduh (${format.toUpperCase()}).`, 'success');
  };

  return (
    <div className="space-y-6">
      <section className="bk-surface rounded-3xl p-6 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
              <Shield className="w-6 h-6 text-amber-400" />
              Admin Console BelajarKuy
            </h1>
            <p className="text-xs bk-text-secondary mt-1">
              Kontrol penuh ekosistem: Gift XP/Tema, penerbitan sertifikat khusus, kelola grup belajar, moderasi, dan pengumuman. Dokumen Knowledge Vault pribadi pengguna tetap terisolasi.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold w-fit shrink-0">
            <CheckCircle2 className="w-4 h-4" />
            Akses Gratis Penuh Admin Aktif
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'overview', label: 'Ringkasan', icon: Activity },
              { id: 'users', label: `Pengguna (${usersList.length})`, icon: Users },
              { id: 'gifts', label: 'Gift & XP', icon: Gift },
              { id: 'certificates', label: `Sertifikat (${allCerts.length})`, icon: Award },
              { id: 'rooms', label: `Grup Belajar (${communityRooms.length})`, icon: MessageSquare },
              { id: 'content', label: 'Konten & Vote', icon: Megaphone },
              { id: 'moderation', label: 'Moderasi', icon: Flag },
              {
                id: 'letters',
                label: `Surat Masuk (${adminLetters.filter((l) => l.status === 'unread').length})`,
                icon: Inbox,
              },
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
          <section className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Pengguna Terdaftar</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {usersList.length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Total XP Ekosistem</div>
              <div className="text-2xl font-display font-bold text-cyan-300 font-mono-tabular">
                {ecosystemStats.totalXp.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Sertifikat Terbit</div>
              <div className="text-2xl font-display font-bold text-amber-300 font-mono-tabular">
                {allCerts.length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Grup Belajar</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {communityRooms.length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Laporan Pending</div>
              <div className="text-2xl font-display font-bold bk-text-primary font-mono-tabular">
                {reports.filter((r) => r.status === 'pending').length}
              </div>
            </div>
            <div className="bk-surface rounded-2xl p-5 space-y-1">
              <div className="text-xs bk-text-muted">Request AI / Latensi</div>
              <div className="text-xl font-display font-bold bk-text-primary font-mono-tabular">
                {telemetry?.totalRequests ?? 0} · {telemetry?.avgLatencyMs ?? 0}ms
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-display font-bold bk-text-primary">Distribusi Jenjang Pendidikan</h2>
                <span className="text-xs font-mono-tabular bk-text-muted">{usersList.length} total</span>
              </div>
              <div className="space-y-3">
                {Object.entries(ecosystemStats.levels).map(([lvl, count]) => {
                  const pct = usersList.length > 0 ? Math.round((count / usersList.length) * 100) : 0;
                  return (
                    <div key={lvl} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium bk-text-primary">{lvl}</span>
                        <span className="font-mono-tabular bk-text-muted">{count} ({pct}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t bk-border space-y-2">
                <div className="text-xs font-semibold bk-text-secondary">Ekspor Laporan Pengguna</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportUsersReport('csv')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-emerald-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportUsersReport('json')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh JSON
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-display font-bold bk-text-primary">Telemetri Layanan AI</h2>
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
            </div>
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
                  <th className="py-2 pr-4">XP & Streak</th>
                  <th className="py-2 pr-4">Peran</th>
                  <th className="py-2">Aksi Cepat</th>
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
                      {(u.xp || 0).toLocaleString('id-ID')} XP · {u.level} · {u.streakDays || 0}h
                    </td>
                    <td className="py-3 pr-4">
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
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setGiftTargetMode('single');
                            setGiftTargetUid(u.uid);
                            setTab('gifts');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bk-surface-elevated text-amber-300 hover:opacity-90 cursor-pointer"
                        >
                          <Gift className="w-3 h-3" />
                          Gift
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCertTargetMode('user');
                            setCertTargetUid(u.uid);
                            setTab('certificates');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bk-surface-elevated text-cyan-300 hover:opacity-90 cursor-pointer"
                        >
                          <Award className="w-3 h-3" />
                          Sertifikat
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setManageUser(u);
                            setManageXp(u.xp || 0);
                            setManageStreak(u.streakDays || 1);
                            setDirectNotifTitle('');
                            setDirectNotifBody('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bk-surface-elevated bk-text-primary hover:opacity-90 cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          Kelola
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'gifts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleSendGift(e)} className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-5">
            <div>
              <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <Gift className="w-5 h-5 text-amber-400" />
                Kirim Gift XP, Tema PFP & Badge ke Pengguna
              </h2>
              <p className="text-xs bk-text-secondary mt-1">
                Berikan bonus XP, buka tema profil band/event gratis untuk pengguna, atau kirim badge apresiasi lengkap dengan notifikasi otomatis.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGiftTargetMode('single')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  giftTargetMode === 'single' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                Pilih Satu Pengguna
              </button>
              <button
                type="button"
                onClick={() => setGiftTargetMode('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  giftTargetMode === 'all' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                Semua Pengguna Aktif ({usersList.length})
              </button>
            </div>

            {giftTargetMode === 'single' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Pengguna Penerima</label>
                <select
                  value={giftTargetUid}
                  onChange={(e) => setGiftTargetUid(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
                >
                  {usersList.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} (@{u.username}) · {u.xp} XP · {u.studentId}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-semibold bk-text-secondary">Bonus XP</label>
              <div className="flex flex-wrap gap-2">
                {[0, 100, 500, 1000, 2500, 5000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setGiftXp(amt)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer ${
                      giftXp === amt ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                    }`}
                  >
                    {amt === 0 ? 'Tanpa XP' : `+${amt.toLocaleString('id-ID')} XP`}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0}
                max={1000000}
                value={giftXp}
                onChange={(e) => setGiftXp(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Bonus Tema PFP Gratis (Opsional)</label>
                <select
                  value={giftThemeId}
                  onChange={(e) => setGiftThemeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                >
                  <option value="">— Tidak menyertakan tema —</option>
                  {PROFILE_THEMES.filter((t) => t.id !== 'default').map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.priceXp.toLocaleString('id-ID')} XP)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Bonus Badge Pencapaian (Opsional)</label>
                <select
                  value={giftBadgeId}
                  onChange={(e) => setGiftBadgeId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                >
                  <option value="">— Tidak menyertakan badge —</option>
                  {BADGE_CATALOG.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Judul Notifikasi Gift</label>
              <input
                type="text"
                maxLength={160}
                value={giftTitle}
                onChange={(e) => setGiftTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Pesan Hadiah untuk Pengguna</label>
              <textarea
                rows={3}
                maxLength={800}
                value={giftMessage}
                onChange={(e) => setGiftMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendingGift}
              className="w-full py-3 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Gift className="w-4 h-4" />
              {sendingGift
                ? 'Mengirim Gift...'
                : giftTargetMode === 'all'
                  ? `Kirim Gift ke Semua (${usersList.length}) Pengguna`
                  : 'Kirim Gift Sekarang'}
            </button>
          </form>

          <aside className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 h-fit">
            <h3 className="text-base font-display font-bold bk-text-primary">Pratinjau Paket Gift</h3>
            <div className="bk-surface-elevated rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold text-amber-300">{giftTitle || 'Hadiah Admin'}</div>
              <p className="text-xs bk-text-secondary leading-relaxed">{giftMessage || 'Tidak ada pesan tambahan.'}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {giftXp > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-xs font-mono-tabular font-semibold">
                    +{giftXp.toLocaleString('id-ID')} XP
                  </span>
                )}
                {giftBadgeId && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-semibold">
                    Badge: {BADGE_CATALOG.find((b) => b.id === giftBadgeId)?.title || giftBadgeId}
                  </span>
                )}
              </div>
              {giftThemeId && (
                <div className="relative overflow-hidden rounded-xl p-3 border border-white/15 flex items-center gap-3 text-white">
                  <ThemeCanvasArtwork
                    themeId={giftThemeId}
                    mode="card"
                    className="absolute inset-0 w-full h-full pointer-events-none opacity-85"
                  />
                  <div className="absolute inset-0 bg-black/45 pointer-events-none" />
                  <ThemeCanvasArtwork
                    themeId={giftThemeId}
                    mode="emblem"
                    className="relative z-10 w-8 h-8 rounded-full border border-white/30 shrink-0"
                  />
                  <div className="relative z-10 min-w-0">
                    <div className="text-xs font-bold truncate">
                      {PROFILE_THEMES.find((t) => t.id === giftThemeId)?.name}
                    </div>
                    <div className="text-[11px] text-slate-200 truncate">Dibuka gratis untuk penerima gift</div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {tab === 'certificates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleAdminIssueCert(e)} className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 h-fit">
            <div>
              <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-400" />
                Buat & Berikan Sertifikat
              </h2>
              <p className="text-xs bk-text-secondary mt-1">
                Admin dapat menerbitkan sertifikat resmi untuk pengguna tertentu ataupun membuat sertifikat kustom (event, juara kompetisi, mentor).
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCertTargetMode('user')}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  certTargetMode === 'user' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                Berikan ke Pengguna
              </button>
              <button
                type="button"
                onClick={() => {
                  setCertTargetMode('custom');
                  setCertRecipientName('');
                  setCertStudentId('BKUY-EVENT-2026');
                  setCertActivities(12);
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  certTargetMode === 'custom' ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
                }`}
              >
                Sertifikat Kustom
              </button>
            </div>

            {certTargetMode === 'user' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Pilih Pengguna Terdaftar</label>
                <select
                  value={certTargetUid}
                  onChange={(e) => setCertTargetUid(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                >
                  {usersList.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} (@{u.username}) · {u.studentId}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Nama Penerima di Sertifikat</label>
              <input
                type="text"
                required
                maxLength={100}
                value={certRecipientName}
                onChange={(e) => setCertRecipientName(e.target.value)}
                placeholder="Nama lengkap penerima..."
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Student / Event ID</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={32}
                  value={certStudentId}
                  onChange={(e) => setCertStudentId(e.target.value)}
                  placeholder="BKUY-..."
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary font-mono-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Periode</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={certPeriodLabel}
                  onChange={(e) => setCertPeriodLabel(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Judul Pencapaian / Sertifikat</label>
              <input
                type="text"
                required
                maxLength={160}
                value={certTitle}
                onChange={(e) => setCertTitle(e.target.value)}
                placeholder="Mis. Juara 1 Tantangan BelajarKuy / Mentor Komunitas"
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Jumlah Aktivitas Terverifikasi (Min. 1)</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={certActivities}
                onChange={(e) => setCertActivities(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary font-mono-tabular"
              />
            </div>

            {certTargetMode === 'user' && (
              <label className="flex items-center gap-2 text-xs bk-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={certSendNotif}
                  onChange={(e) => setCertSendNotif(e.target.checked)}
                  className="w-4 h-4 accent-cyan-400"
                />
                Kirim notifikasi otomatis ke pengguna penerima
              </label>
            )}

            <button
              type="submit"
              disabled={issuingCert}
              className="w-full py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Award className="w-4 h-4" />
              {issuingCert ? 'Menerbitkan...' : 'Terbitkan Sertifikat Terverifikasi'}
            </button>
          </form>

          <section className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Daftar Sertifikat Terbit ({allCerts.length})
            </h2>
            {allCerts.length === 0 ? (
              <p className="text-sm bk-text-muted">Belum ada sertifikat yang diterbitkan.</p>
            ) : (
              <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
                {allCerts.map((c) => (
                  <div key={c.certId} className="bk-surface-elevated rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold bk-text-primary">{c.recipientName}</span>
                        <span className="text-[11px] font-mono-tabular text-amber-300">{c.certId}</span>
                      </div>
                      <div className="text-xs bk-text-secondary truncate">{c.achievementTitle}</div>
                      <div className="text-[11px] bk-text-muted font-mono-tabular">
                        {c.studentId} · {c.periodLabel} · {c.totalActivities} aktivitas · {formatFirestoreTime(c.issuedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewCert(c)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bk-accent-bg text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat / Cetak
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const link = `${window.location.origin}/?verifyCert=${encodeURIComponent(c.certId)}`;
                          void navigator.clipboard.writeText(link);
                          pushToast('Tautan Disalin', 'Link verifikasi sertifikat disalin ke clipboard.', 'success');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bk-surface text-xs text-cyan-300 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Salin Link
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus sertifikat"
                        onClick={() => void handleDeleteCertificate(c.certId)}
                        className="p-1.5 rounded-lg bk-surface text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'rooms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleCreateRoom(e)} className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 h-fit">
            <div>
              <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-cyan-400" />
                Buat Grup Belajar Komunitas
              </h2>
              <p className="text-xs bk-text-secondary mt-1">
                Tambahkan ruang diskusi baru untuk mata pelajaran, persiapan ujian, atau komunitas belajar khusus.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Nama Grup</label>
              <input
                type="text"
                required
                maxLength={100}
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Mis. Persiapan UTBK SNBT 2026"
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Mata Pelajaran / Topik</label>
                <input
                  type="text"
                  maxLength={80}
                  value={newRoomSubject}
                  onChange={(e) => setNewRoomSubject(e.target.value)}
                  placeholder="Mis. SNBT"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold bk-text-secondary">Slug ID (Opsional)</label>
                <input
                  type="text"
                  maxLength={64}
                  value={newRoomSlug}
                  onChange={(e) => setNewRoomSlug(e.target.value)}
                  placeholder="otomatis-dari-nama"
                  className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Deskripsi Grup</label>
              <textarea
                rows={3}
                maxLength={300}
                value={newRoomDesc}
                onChange={(e) => setNewRoomDesc(e.target.value)}
                placeholder="Jelaskan fokus diskusi di grup ini..."
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold bk-text-secondary">PP Grup (Opsional)</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 cursor-pointer shrink-0">
                  <Camera className="w-3.5 h-3.5" />
                  Upload Gambar
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        setNewRoomAvatar(await compressRoomIconFile(f));
                      } catch (err) {
                        pushToast('Gagal Muat Gambar', err instanceof Error ? err.message : 'Coba file lain.', 'error');
                      }
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={newRoomAvatar}
                  onChange={(e) => setNewRoomAvatar(e.target.value)}
                  placeholder="Atau tempel URL gambar..."
                  className="flex-1 px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingRoom}
              className="w-full py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {creatingRoom ? 'Membuat Grup...' : 'Buat Grup Belajar'}
            </button>
          </form>

          <section className="lg:col-span-7 bk-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-display font-bold bk-text-primary">
              Daftar Grup Komunitas ({communityRooms.length})
            </h2>
            <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
              {communityRooms.map((r) => (
                <div key={r.id} className="bk-surface-elevated rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {r.avatarUrl ? (
                      <img src={r.avatarUrl} alt={r.name} className="w-11 h-11 rounded-xl object-cover border border-white/15 shrink-0" />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bk-accent-bg flex items-center justify-center font-display font-bold text-xs shrink-0">
                        {r.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold bk-text-primary truncate">{r.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            r.isPublic ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {r.isPublic ? 'Publik' : 'Tersembunyi'}
                        </span>
                      </div>
                      <div className="text-xs bk-text-muted truncate">
                        {r.subject} · slug: {r.slug}
                      </div>
                      {r.description && <p className="text-xs bk-text-secondary truncate mt-0.5">{r.description}</p>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      title={r.isPublic ? 'Sembunyikan grup' : 'Tampilkan ke publik'}
                      onClick={async () => {
                        await adminUpdateCommunityRoom(r.id, {
                          name: r.name,
                          description: r.description || '',
                          avatarUrl: r.avatarUrl || '',
                          isPublic: !r.isPublic,
                        });
                        setCommunityRooms((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, isPublic: !r.isPublic } : x))
                        );
                      }}
                      className="p-2 rounded-lg bk-surface bk-text-secondary hover:bk-text-primary cursor-pointer"
                    >
                      {r.isPublic ? <Eye className="w-4 h-4 text-emerald-400" /> : <EyeOff className="w-4 h-4 text-amber-300" />}
                    </button>
                    <button
                      type="button"
                      title="Edit grup"
                      onClick={() => {
                        setEditingRoom(r);
                        setEditRoomName(r.name);
                        setEditRoomDesc(r.description || '');
                        setEditRoomAvatar(r.avatarUrl || '');
                        setEditRoomPublic(r.isPublic);
                      }}
                      className="p-2 rounded-lg bk-surface text-cyan-300 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="Hapus grup"
                      onClick={() => void handleDeleteRoom(r)}
                      className="p-2 rounded-lg bk-surface text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={(e) => void handleCreateAnnouncement(e)} className="lg:col-span-5 bk-surface rounded-3xl p-6 space-y-4 h-fit">
            <h2 className="text-lg font-display font-bold bk-text-primary">Buat Info, FAQ & Vote Update</h2>
            <select
              value={annKind}
              onChange={(e) => setAnnKind(e.target.value as 'announcement' | 'faq' | 'update_poll')}
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            >
              <option value="announcement">Pengumuman Resmi</option>
              <option value="update_poll">Voting Update Terbaru</option>
              <option value="faq">FAQ Bantuan</option>
            </select>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Judul info, update, atau pertanyaan FAQ..."
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            />
            <textarea
              rows={4}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Isi penjelasan lengkap..."
              className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary resize-none"
            />

            {annKind === 'update_poll' && (
              <div className="p-3.5 rounded-2xl bk-surface-elevated space-y-3 border border-cyan-400/25">
                <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5" />
                  Lampiran Pertanyaan Vote Update
                </div>
                <input
                  type="text"
                  maxLength={300}
                  value={annPollQuestion}
                  onChange={(e) => setAnnPollQuestion(e.target.value)}
                  placeholder="Pertanyaan vote (mis. Fitur apa yang paling kamu tunggu?)"
                  className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
                />
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] bk-text-muted">
                    <span>Opsi Pilihan (2–6)</span>
                    {annPollOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setAnnPollOptions((prev) => [...prev, ''])}
                        className="text-cyan-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Tambah Opsi
                      </button>
                    )}
                  </div>
                  {annPollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={120}
                        value={opt}
                        onChange={(e) =>
                          setAnnPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder={`Opsi ${idx + 1}`}
                        className="flex-1 px-3 py-1.5 rounded-lg bk-surface text-xs bk-text-primary"
                      />
                      {annPollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setAnnPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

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
              <p className="text-sm bk-text-muted">Belum ada pengumuman, voting update, atau FAQ diterbitkan.</p>
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => (
                  <div key={a.id} className="bk-surface-elevated rounded-2xl p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="text-xs text-cyan-400 font-semibold uppercase">
                        {a.kind === 'update_poll' ? 'Voting Update Terbaru' : a.kind}
                      </div>
                      <div className="text-sm font-semibold bk-text-primary">{a.title}</div>
                      <p className="text-xs bk-text-secondary leading-relaxed">{a.body}</p>
                      <AdminAnnouncementPollStats ann={a} />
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

      {tab === 'letters' && (
        <section className="bk-surface rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <Inbox className="w-5 h-5 text-amber-400" />
                Kotak Surat Rahasia Pengguna ({adminLetters.length})
              </h2>
              <p className="text-xs bk-text-muted">
                Hanya Administrator BelajarKuy yang dapat membaca isi surat pribadi ini.
              </p>
            </div>
          </div>

          {adminLetters.length === 0 ? (
            <p className="text-sm bk-text-muted py-6 text-center">Belum ada surat masuk untuk admin.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {adminLetters.map((letter) => (
                <article
                  key={letter.id}
                  className={`bk-surface-elevated rounded-2xl p-4 space-y-2.5 border ${
                    letter.status === 'unread' ? 'border-amber-400/45' : 'border-transparent opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold bk-text-primary">{letter.subject}</span>
                        {letter.status === 'unread' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                            Baru
                          </span>
                        )}
                      </div>
                      <div className="text-xs bk-text-muted">
                        Dari: {letter.senderName}
                        {letter.senderUsername ? ` (@${letter.senderUsername})` : ''} · {formatFirestoreTime(letter.createdAt)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleLetterStatus(letter)}
                        title={letter.status === 'unread' ? 'Tandai sudah dibaca' : 'Tandai belum dibaca'}
                        className="p-1.5 rounded-lg bk-surface text-emerald-400 hover:bg-emerald-500/15 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLetter(letter.id)}
                        title="Hapus surat"
                        className="p-1.5 rounded-lg bk-surface text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs bk-text-secondary leading-relaxed whitespace-pre-wrap">
                    {letter.message}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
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

      {/* Edit Community Room Modal */}
      {editingRoom && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setEditingRoom(null)}
        >
          <form
            onSubmit={(e) => void handleSaveRoomEdit(e)}
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bk-surface rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold bk-text-primary">Edit Grup: {editingRoom.name}</h3>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="p-1.5 rounded-lg bk-surface-elevated bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Nama Grup</label>
              <input
                type="text"
                required
                maxLength={100}
                value={editRoomName}
                onChange={(e) => setEditRoomName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Deskripsi</label>
              <textarea
                rows={3}
                maxLength={300}
                value={editRoomDesc}
                onChange={(e) => setEditRoomDesc(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary resize-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">PP Grup (Upload / URL)</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bk-surface-elevated text-xs text-cyan-300 cursor-pointer shrink-0">
                  <Camera className="w-3.5 h-3.5" />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        setEditRoomAvatar(await compressRoomIconFile(f));
                      } catch (err) {
                        pushToast('Gagal Muat Gambar', err instanceof Error ? err.message : 'Coba file lain.', 'error');
                      }
                    }}
                  />
                </label>
                <input
                  type="text"
                  value={editRoomAvatar}
                  onChange={(e) => setEditRoomAvatar(e.target.value)}
                  placeholder="https://... atau kosongkan"
                  className="flex-1 px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs bk-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={editRoomPublic}
                onChange={(e) => setEditRoomPublic(e.target.checked)}
                className="w-4 h-4 accent-cyan-400"
              />
              Tampilkan grup ke seluruh pelajar (Publik)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="px-4 py-2 rounded-xl bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingRoomEdit}
                className="px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingRoomEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage User Stats & Direct Notification Modal */}
      {manageUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setManageUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bk-surface rounded-3xl p-6 space-y-5 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-display font-bold bk-text-primary">{manageUser.displayName}</h3>
                <p className="text-xs bk-text-muted">@{manageUser.username} · {manageUser.studentId}</p>
              </div>
              <button
                type="button"
                onClick={() => setManageUser(null)}
                className="p-1.5 rounded-lg bk-surface-elevated bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveManageUserStats(e)} className="bk-surface-elevated rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                Atur XP & Streak Pengguna
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] bk-text-muted">Total XP</label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    value={manageXp}
                    onChange={(e) => setManageXp(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary font-mono-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] bk-text-muted">Streak (Hari)</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={manageStreak}
                    onChange={(e) => setManageStreak(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary font-mono-tabular"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingManageUser}
                className="w-full py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Simpan XP & Streak
              </button>
            </form>

            <div className="bk-surface-elevated rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" />
                Kirim Notifikasi Langsung
              </div>
              <input
                type="text"
                maxLength={160}
                value={directNotifTitle}
                onChange={(e) => setDirectNotifTitle(e.target.value)}
                placeholder="Judul pemberitahuan..."
                className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary"
              />
              <textarea
                rows={3}
                maxLength={1000}
                value={directNotifBody}
                onChange={(e) => setDirectNotifBody(e.target.value)}
                placeholder="Isi pesan pribadi ke lonceng notifikasi pengguna..."
                className="w-full px-3 py-2 rounded-xl bk-surface text-xs bk-text-primary resize-none"
              />
              <button
                type="button"
                disabled={savingManageUser}
                onClick={() => void handleSendDirectUserNotif()}
                className="w-full py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Kirim Notifikasi Personal
              </button>
            </div>
          </div>
        </div>
      )}

      {previewCert && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-4xl w-full bk-surface rounded-3xl p-5 sm:p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-bold bk-text-primary">
                  Pratinjau & Cetak Sertifikat
                </h3>
                <p className="text-xs bk-text-muted">
                  {previewCert.recipientName} · {previewCert.certId}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pratinjau sertifikat"
                onClick={() => setPreviewCert(null)}
                className="p-2 rounded-xl bk-surface-elevated bk-text-muted hover:bk-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <CertificateCanvasCard cert={previewCert} onNotify={pushToast} />
          </div>
        </div>
      )}
    </div>
  );
}
