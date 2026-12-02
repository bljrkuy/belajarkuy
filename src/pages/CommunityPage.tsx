import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Bot,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Heart,
  Loader2,
  Lock,
  Plus,
  Reply,
  Search,
  Send,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CleanChatText } from '../components/CleanChatText';
import { ThemedAvatar } from '../components/ThemedAvatar';
import { ThemeCanvasArtwork } from '../components/ThemeCanvasArtwork';
import { CommunityCanvasModal } from '../components/CommunityCanvasModal';
import { getProfileTheme } from '../lib/profileThemes';
import { readApiJson } from '../lib/api';
import { auth } from '../lib/firebase';
import {
  castCommunityPollVote,
  createCommunityPoll,
  deleteCommunityPoll,
  ensureCommunityRoomsSeeded,
  likeCommunityMessage,
  postCommunityMessage,
  reportCommunityMessage,
  subscribeCommunityMessages,
  subscribeCommunityPolls,
  subscribeCommunityPollVotes,
  toggleCommunityPollOpen,
  updateCommunityRoomAvatar,
  formatFirestoreTime,
} from '../lib/firestoreHelpers';
import type { CommunityMessage, CommunityPoll, CommunityRoom, PollVote } from '../types/belajarkuy';

async function compressAvatarFile(file: File): Promise<string> {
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
  if (compressed.length > 145000) {
    return canvas.toDataURL('image/jpeg', 0.58);
  }
  return compressed;
}

function GroupPollCard({
  poll,
  roomId,
  uid,
  isAdmin,
  onVoted,
}: {
  poll: CommunityPoll;
  roomId: string;
  uid?: string;
  isAdmin: boolean;
  onVoted: () => void;
}) {
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [votingIdx, setVotingIdx] = useState<number | null>(null);

  useEffect(() => {
    const unsub = subscribeCommunityPollVotes(roomId, poll.id, setVotes);
    return () => unsub();
  }, [roomId, poll.id]);

  const myVote = uid ? votes.find((v) => v.uid === uid)?.optionIndex : undefined;
  const totalVotes = votes.length;

  const handleVote = async (idx: number) => {
    if (!uid || !poll.isOpen || votingIdx !== null) return;
    setVotingIdx(idx);
    try {
      await castCommunityPollVote(roomId, poll.id, uid, idx);
      onVoted();
    } finally {
      setVotingIdx(null);
    }
  };

  return (
    <div className="bk-surface-elevated rounded-2xl p-3.5 space-y-2.5 border border-cyan-500/20">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider">
            <span className="text-cyan-400 inline-flex items-center gap-1">
              <BarChart2 className="w-3 h-3" /> Polling Grup
            </span>
            <span className={poll.isOpen ? 'text-emerald-400' : 'text-amber-300'}>
              {poll.isOpen ? '· Terbuka' : '· Ditutup'}
            </span>
          </div>
          <div className="text-sm font-semibold bk-text-primary">{poll.question}</div>
          {poll.description && <p className="text-xs bk-text-muted">{poll.description}</p>}
        </div>

        {isAdmin && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              title={poll.isOpen ? 'Tutup voting' : 'Buka voting'}
              onClick={() => void toggleCommunityPollOpen(roomId, poll.id, !poll.isOpen)}
              className="p-1.5 rounded-lg bk-surface bk-text-secondary hover:bk-text-primary cursor-pointer"
            >
              {poll.isOpen ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              title="Hapus polling"
              onClick={() => void deleteCommunityPoll(roomId, poll.id)}
              className="p-1.5 rounded-lg bk-surface text-rose-400 hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {poll.options.map((opt, idx) => {
          const count = votes.filter((v) => v.optionIndex === idx).length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myVote === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={!poll.isOpen || !uid || votingIdx !== null}
              onClick={() => void handleVote(idx)}
              className={`relative overflow-hidden text-left rounded-xl border px-3 py-2 text-xs transition-colors ${
                poll.isOpen ? 'cursor-pointer' : 'cursor-default opacity-85'
              } ${selected ? 'border-cyan-400/75 bg-cyan-500/15' : 'border-white/10 bk-surface hover:border-white/25'}`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-cyan-500/15 transition-all duration-300 pointer-events-none"
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="font-medium bk-text-primary flex items-center gap-1.5 truncate">
                  {selected && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                  <span className="truncate">{opt}</span>
                </span>
                <span className="font-mono-tabular text-[11px] bk-text-muted shrink-0">
                  {pct}% ({count})
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="text-[11px] bk-text-muted font-mono-tabular">
        Total {totalVotes} suara · {poll.isOpen ? 'Klik opsi untuk memilih atau mengubah suara' : 'Voting telah ditutup admin'}
      </div>
    </div>
  );
}

export function CommunityPage() {
  const { firebaseUser, profile, isAdmin, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>('matematika');
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [groupFilter, setGroupFilter] = useState('');

  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [showPolls, setShowPolls] = useState(true);

  const [showSearch, setShowSearch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [askingAi, setAskingAi] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Array<{ uid: string; name: string }>>([]);
  const [typingUser, setTypingUser] = useState<string>('');
  const [reportTarget, setReportTarget] = useState<CommunityMessage | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Admin: Edit Room Avatar modal
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [roomAvatarInput, setRoomAvatarInput] = useState('');
  const [savingAvatar, setSavingAvatar] = useState(false);

  // Admin: Create Poll modal
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollDesc, setPollDesc] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);

  // Member Profile Preview modal
  const [inspectMember, setInspectMember] = useState<{
    name: string;
    level?: string;
    avatarUrl?: string;
    themeId?: string;
  } | null>(null);

  const [showCanvasModal, setShowCanvasModal] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void ensureCommunityRoomsSeeded().then((list) => {
      setRooms(list);
      if (list.length > 0 && !list.some((r) => r.id === activeRoomId)) {
        setActiveRoomId(list[0].id);
      }
    });
  }, [activeRoomId]);

  useEffect(() => {
    if (!activeRoomId) return;
    const unsubMsgs = subscribeCommunityMessages(activeRoomId, setMessages);
    const unsubPolls = subscribeCommunityPolls(activeRoomId, setPolls);
    return () => {
      unsubMsgs();
      unsubPolls();
    };
  }, [activeRoomId]);

  useEffect(() => {
    let closed = false;
    async function connectWs() {
      const current = auth.currentUser;
      if (!current) return;
      const token = await current.getIdToken();
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/community?token=${encodeURIComponent(token)}&roomId=${encodeURIComponent(activeRoomId)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as {
            type: string;
            uid?: string;
            name?: string;
            onlineUsers?: Array<{ uid: string; name: string }>;
          };
          if (payload.type === 'presence:update' && Array.isArray(payload.onlineUsers)) {
            setOnlineUsers(payload.onlineUsers);
          } else if (payload.type === 'typing:start' && payload.uid !== current.uid) {
            setTypingUser(payload.name || 'Seseorang');
            if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = window.setTimeout(() => setTypingUser(''), 2500);
          }
        } catch {
          // Ignore malformed frame
        }
      };
    }
    void connectWs();

    return () => {
      closed = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeRoomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId);

  const filteredRooms = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    );
  }, [rooms, groupFilter]);

  const filteredMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q)
    );
  }, [messages, searchTerm]);

  const handleTyping = (val: string) => {
    setInput(val);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'typing:start', roomId: activeRoomId }));
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !input.trim() || sending) return;
    const rawText = input.trim();
    setSending(true);

    try {
      const modResp = await authorizedFetch('/api/community/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawText }),
      });
      const modData = await readApiJson<{ allowed?: boolean; reason?: string; sanitizedText?: string }>(modResp);
      if (!modData.allowed) {
        throw new Error(modData.reason || 'Pesan ditolak oleh filter keamanan komunitas.');
      }

      await postCommunityMessage(activeRoomId, {
        uid: firebaseUser.uid,
        authorName: profile.hidePublicIdentity ? `Pelajar-${profile.studentId.slice(-4)}` : profile.displayName,
        authorLevel: profile.level,
        authorAvatarUrl: profile.hidePublicIdentity ? '' : profile.avatarUrl || '',
        authorProfileTheme: profile.activeProfileTheme || 'default',
        content: modData.sanitizedText || rawText,
        replyToId: replyTo?.id,
        isAiAssistant: false,
      });

      setInput('');
      setReplyTo(null);
      await awardLearningActivity({
        xpDelta: 15,
        badgeId: 'community_helper',
        reason: `Berdiskusi di grup ${activeRoom?.name || activeRoomId}`,
      });
    } catch (error) {
      pushToast('Pesan Tidak Terkirim', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleAskCommunityAi = async () => {
    if (!firebaseUser || !input.trim() || askingAi) return;
    const qText = input.trim();
    setAskingAi(true);
    try {
      const resp = await authorizedFetch('/api/ai/community-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomSubject: activeRoom?.subject || activeRoomId,
          question: qText,
        }),
      });
      const data = await readApiJson<{ reply: string }>(resp);

      await postCommunityMessage(activeRoomId, {
        uid: firebaseUser.uid,
        authorName: 'Asisten BelajarKuy',
        authorLevel: 'AI',
        content: data.reply,
        isAiAssistant: true,
      });
      setInput('');
    } catch (error) {
      pushToast('AI Komunitas', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setAskingAi(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !reportTarget || !reportReason.trim()) return;
    await reportCommunityMessage(firebaseUser.uid, activeRoomId, reportTarget.id, reportReason.trim());
    setReportTarget(null);
    setReportReason('');
    pushToast('Laporan Dikirim', 'Tim moderator akan meninjau laporanmu demi keamanan komunitas.', 'success');
  };

  const handleSaveRoomAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !activeRoomId || savingAvatar) return;
    setSavingAvatar(true);
    try {
      const nextAvatar = roomAvatarInput.trim();
      await updateCommunityRoomAvatar(activeRoomId, nextAvatar);
      setRooms((prev) => prev.map((r) => (r.id === activeRoomId ? { ...r, avatarUrl: nextAvatar } : r)));
      setShowAvatarModal(false);
      pushToast('PP Grup Diperbarui', 'Foto profil grup belajar berhasil disimpan.', 'success');
    } catch (error) {
      pushToast('Gagal Mengubah PP Grup', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRoomAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAvatarFile(file);
      setRoomAvatarInput(compressed);
    } catch (error) {
      pushToast('Gagal Memuat Gambar', error instanceof Error ? error.message : 'Pilih file gambar lain.', 'error');
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !firebaseUser || !activeRoomId || creatingPoll) return;
    const validOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (pollQuestion.trim().length < 3 || validOptions.length < 2) {
      pushToast('Lengkapi Polling', 'Isi pertanyaan (min. 3 karakter) dan minimal 2 pilihan jawaban.', 'error');
      return;
    }
    setCreatingPoll(true);
    try {
      await createCommunityPoll(activeRoomId, {
        createdByUid: firebaseUser.uid,
        question: pollQuestion.trim(),
        description: pollDesc.trim() || undefined,
        options: validOptions,
      });
      setPollQuestion('');
      setPollDesc('');
      setPollOptions(['', '']);
      setShowPollModal(false);
      setShowPolls(true);
      pushToast('Polling Diterbitkan', 'Pertanyaan vote telah dilampirkan di grup.', 'success');
    } catch (error) {
      pushToast('Gagal Membuat Polling', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setCreatingPoll(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Full-Width Group Chat Container */}
      <section className="bk-surface rounded-3xl flex flex-col min-h-[640px] lg:h-[calc(100vh-10.5rem)] overflow-hidden">
        {/* Group Header with CTA to open Group List */}
        <div className="px-4 sm:px-6 py-3.5 border-b bk-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              {activeRoom?.avatarUrl ? (
                <img
                  src={activeRoom.avatarUrl}
                  alt={activeRoom.name}
                  className="w-11 h-11 rounded-2xl object-cover border border-white/15"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bk-accent-bg flex items-center justify-center font-display font-bold text-sm">
                  {(activeRoom?.name || 'BK').slice(0, 2).toUpperCase()}
                </div>
              )}
              {isAdmin && (
                <button
                  type="button"
                  title="Ubah PP Grup (Admin)"
                  onClick={() => {
                    setRoomAvatarInput(activeRoom?.avatarUrl || '');
                    setShowAvatarModal(true);
                  }}
                  className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-900 border border-cyan-400/60 text-cyan-300 flex items-center justify-center hover:bg-slate-800 cursor-pointer"
                >
                  <Camera className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-display font-bold bk-text-primary truncate">
                  {activeRoom?.name || activeRoomId}
                </h1>
                <span className="text-xs font-mono-tabular text-cyan-400 shrink-0">
                  · {onlineUsers.length} online
                </span>
              </div>
              <p className="text-xs bk-text-muted truncate">
                {activeRoom?.description || 'Grup belajar bersama pelajar Indonesia'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCanvasModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 hover:opacity-90 cursor-pointer shadow-sm border border-cyan-500/25"
              title="Buka Papan Tulis Kolaborasi"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Papan Tulis</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRoomAvatarInput(activeRoom?.avatarUrl || '');
                    setShowAvatarModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 hover:opacity-90 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PP Grup</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPollModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold text-amber-300 hover:opacity-90 cursor-pointer"
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Buat Vote</span>
                </button>
              </>
            )}

            {polls.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPolls((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bk-surface-elevated text-xs font-semibold bk-text-primary cursor-pointer"
              >
                <BarChart2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>Vote ({polls.length})</span>
                {showPolls ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}

            {showSearch ? (
              <div className="flex items-center gap-1.5 bk-surface-elevated rounded-xl px-3 py-1.5">
                <Search className="w-3.5 h-3.5 bk-text-muted" />
                <input
                  type="text"
                  autoFocus
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari pesan..."
                  className="bg-transparent text-xs bk-text-primary focus:outline-none w-32 sm:w-44"
                />
                <button
                  type="button"
                  aria-label="Tutup pencarian"
                  onClick={() => {
                    setShowSearch(false);
                    setSearchTerm('');
                  }}
                  className="bk-text-muted hover:bk-text-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Cari pesan grup"
                onClick={() => setShowSearch(true)}
                className="p-2 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowGroupPicker(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              Daftar Grup ({rooms.length})
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Attached Group Polls (Collapsible Banner) */}
        {polls.length > 0 && showPolls && (
          <div className="px-4 sm:px-6 py-3 border-b bk-border bg-black/15 max-h-60 overflow-y-auto space-y-2.5">
            {polls.slice(0, 3).map((poll) => (
              <GroupPollCard
                key={poll.id}
                poll={poll}
                roomId={activeRoomId}
                uid={firebaseUser?.uid}
                isAdmin={isAdmin}
                onVoted={() => pushToast('Suara Disimpan', 'Pilihanmu pada polling grup telah tercatat.', 'success')}
              />
            ))}
          </div>
        )}

        {/* Group Chat Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3.5">
          {filteredMessages.length === 0 ? (
            <div className="py-16 text-center text-sm bk-text-muted">
              Belum ada obrolan di grup ini. Mulai diskusi atau tanyakan soal ke teman dan AI!
            </div>
          ) : (
            filteredMessages.map((m) => {
              const isMine = m.uid === firebaseUser?.uid && !m.isAiAssistant;
              const replyParent = m.replyToId ? messages.find((x) => x.id === m.replyToId) : null;
              const effectiveThemeId = isMine
                ? profile?.activeProfileTheme || m.authorProfileTheme || 'default'
                : m.authorProfileTheme || 'default';
              const effectiveAvatarUrl = isMine ? profile?.avatarUrl || m.authorAvatarUrl : m.authorAvatarUrl;
              const msgTheme = getProfileTheme(effectiveThemeId);

              const avatarNode = m.isAiAssistant ? (
                <div className="w-9 h-9 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 text-cyan-300" />
                </div>
              ) : (
                <div className="shrink-0 mt-0.5">
                  <ThemedAvatar
                    name={m.authorName}
                    avatarUrl={effectiveAvatarUrl}
                    themeId={effectiveThemeId}
                    size="sm"
                    onClick={() =>
                      setInspectMember({
                        name: m.authorName,
                        level: m.authorLevel,
                        avatarUrl: effectiveAvatarUrl,
                        themeId: effectiveThemeId,
                      })
                    }
                  />
                </div>
              );

              return (
                <div
                  key={m.id}
                  className={`flex items-start gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMine && avatarNode}

                  <div
                    className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-4 py-3 space-y-1.5 ${
                      m.isAiAssistant
                        ? 'bg-cyan-950/35 border border-cyan-500/30 rounded-tl-sm'
                        : isMine
                          ? 'bk-accent-bg rounded-tr-sm'
                          : 'bk-surface-elevated rounded-tl-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px] flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`font-semibold ${isMine ? 'text-white/95' : m.isAiAssistant ? 'text-cyan-300' : 'text-cyan-400'}`}
                        >
                          {m.authorName}
                        </span>
                        {!isMine && (
                          <span className="font-normal opacity-75">· {m.authorLevel || 'Pelajar'}</span>
                        )}
                        {!m.isAiAssistant && msgTheme.id !== 'default' && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-semibold leading-none ${msgTheme.badgeBg}`}
                          >
                            <ThemeCanvasArtwork
                              themeId={effectiveThemeId}
                              mode="emblem"
                              className="w-3 h-3 rounded-full shrink-0"
                            />
                            <span>{msgTheme.badgeText}</span>
                          </span>
                        )}
                      </div>
                      <span className={isMine ? 'text-white/75' : 'bk-text-muted'}>
                        {formatFirestoreTime(m.createdAt)}
                      </span>
                    </div>

                    {replyParent && (
                      <div className={`text-[11px] rounded-lg px-2.5 py-1.5 truncate ${isMine ? 'bg-black/20 text-white/90' : 'bg-black/20 bk-text-muted'}`}>
                        Membalas {replyParent.authorName}: {replyParent.content}
                      </div>
                    )}

                    <div className={`text-sm ${isMine ? 'text-white' : 'bk-text-primary'}`}>
                      <CleanChatText text={m.content} />
                    </div>

                    <div className={`flex items-center gap-4 pt-1 text-[11px] ${isMine ? 'text-white/80' : 'bk-text-muted'}`}>
                      <button
                        type="button"
                        onClick={() => void likeCommunityMessage(activeRoomId, m.id, m.likesCount || 0)}
                        className="inline-flex items-center gap-1 hover:text-rose-300 cursor-pointer"
                      >
                        <Heart className="w-3 h-3" />
                        <span className="font-mono-tabular">{m.likesCount || 0}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyTo(m)}
                        className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
                      >
                        <Reply className="w-3 h-3" />
                        Balas
                      </button>
                      {!isMine && (
                        <button
                          type="button"
                          onClick={() => setReportTarget(m)}
                          className="inline-flex items-center gap-1 hover:text-amber-300 cursor-pointer"
                        >
                          <Flag className="w-3 h-3" />
                          Laporkan
                        </button>
                      )}
                    </div>
                  </div>

                  {isMine && avatarNode}
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Typing Indicator */}
        {typingUser && (
          <div className="px-6 py-1 text-[11px] text-cyan-400">
            {typingUser} sedang mengetik...
          </div>
        )}

        {/* Group Message Composer */}
        <form onSubmit={handleSendMessage} className="px-4 sm:px-6 py-3.5 border-t bk-border space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between text-xs bk-surface-elevated px-3 py-1.5 rounded-lg">
              <span className="truncate bk-text-secondary">
                Membalas {replyTo.authorName}: {replyTo.content}
              </span>
              <button type="button" onClick={() => setReplyTo(null)} className="text-rose-400 ml-2 cursor-pointer">
                Batal
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => handleTyping(e.target.value)}
              placeholder={`Kirim pesan ke ${activeRoom?.name || 'grup'}...`}
              className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none"
            />
            <button
              type="button"
              disabled={askingAi || !input.trim()}
              onClick={() => void handleAskCommunityAi()}
              className="px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {askingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
              Tanya AI
            </button>
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bk-accent-bg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Kirim
            </button>
          </div>
        </form>
      </section>

      {/* Group List Modal (Opens only when CTA is clicked) */}
      {showGroupPicker && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setShowGroupPicker(false)}
        >
          <div
            className="max-w-lg w-full bk-surface rounded-3xl p-5 sm:p-6 space-y-4 max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold bk-text-primary">Pilih Grup Belajar</h2>
                <p className="text-xs bk-text-muted">Gabung ke grup sesuai mata pelajaran atau jenjangmu.</p>
              </div>
              <button
                type="button"
                aria-label="Tutup daftar grup"
                onClick={() => setShowGroupPicker(false)}
                className="p-2 rounded-xl bk-surface-elevated bk-text-secondary hover:bk-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 bk-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                placeholder="Cari grup (mis. Matematika, SNBT, Skripsi)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none"
              />
            </div>

            <div className="overflow-y-auto space-y-2 pr-1">
              {filteredRooms.map((r) => {
                const isActive = r.id === activeRoomId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setActiveRoomId(r.id);
                      setShowGroupPicker(false);
                      setGroupFilter('');
                    }}
                    className={`w-full text-left p-3.5 rounded-2xl flex items-center gap-3 transition-colors cursor-pointer ${
                      isActive ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-primary hover:opacity-90'
                    }`}
                  >
                    {r.avatarUrl ? (
                      <img
                        src={r.avatarUrl}
                        alt={r.name}
                        className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-xs shrink-0 ${
                          isActive ? 'bg-white/20 text-white' : 'bg-cyan-500/15 text-cyan-300'
                        }`}
                      >
                        {r.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{r.name}</div>
                      <div className={`text-xs truncate ${isActive ? 'text-white/85' : 'bk-text-muted'}`}>
                        {r.description || r.subject}
                      </div>
                    </div>
                    {isActive && <span className="text-[11px] font-medium shrink-0">Aktif</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitReport} className="max-w-md w-full bk-surface rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-display font-bold bk-text-primary">Laporkan Pesan</h3>
            <p className="text-xs bk-text-secondary">
              Pesan dari <span className="font-semibold">{reportTarget.authorName}</span>: “{reportTarget.content.slice(0, 120)}”
            </p>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Jelaskan alasan pelaporan (mis. kata kasar, spam, perundungan)..."
              className="w-full p-3 rounded-xl bk-surface-elevated text-sm bk-text-primary"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl bk-surface-elevated text-xs font-medium cursor-pointer"
              >
                Batal
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                Kirim Laporan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin: Edit Room Avatar Modal */}
      {showAvatarModal && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowAvatarModal(false)}
        >
          <form
            onSubmit={(e) => void handleSaveRoomAvatar(e)}
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bk-surface rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold bk-text-primary">Ubah PP Grup: {activeRoom?.name}</h3>
              <button
                type="button"
                onClick={() => setShowAvatarModal(false)}
                className="p-1.5 rounded-lg bk-surface-elevated bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              {roomAvatarInput.trim() ? (
                <img
                  src={roomAvatarInput.trim()}
                  alt="Preview PP Grup"
                  className="w-16 h-16 rounded-2xl object-cover border border-white/20 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bk-accent-bg flex items-center justify-center font-display font-bold text-lg shrink-0">
                  {(activeRoom?.name || 'BK').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bk-surface-elevated text-xs font-semibold text-cyan-300 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  Pilih Gambar dari Perangkat
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleRoomAvatarUpload(e)}
                    className="hidden"
                  />
                </label>
                <p className="text-[11px] bk-text-muted">Otomatis dikompres ke ukuran optimal.</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Atau Tempel URL Gambar</label>
              <input
                type="text"
                value={roomAvatarInput}
                onChange={(e) => setRoomAvatarInput(e.target.value)}
                placeholder="https://... (kosongkan untuk reset ke inisial)"
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoomAvatarInput('')}
                className="px-3.5 py-2 rounded-xl bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
              >
                Reset Inisial
              </button>
              <button
                type="submit"
                disabled={savingAvatar}
                className="px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingAvatar ? 'Menyimpan...' : 'Simpan PP Grup'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin: Create Group Poll Modal */}
      {showPollModal && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowPollModal(false)}
        >
          <form
            onSubmit={(e) => void handleCreatePoll(e)}
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full bk-surface rounded-3xl p-6 space-y-4 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
                <BarChart2 className="w-5 h-5 text-cyan-400" />
                Buat Lampiran Vote Grup
              </h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="p-1.5 rounded-lg bk-surface-elevated bk-text-muted cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Pertanyaan Polling</label>
              <input
                type="text"
                required
                maxLength={300}
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Mis. Topik bahasan live minggu ini pilih yang mana?"
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold bk-text-secondary">Keterangan Singkat (Opsional)</label>
              <input
                type="text"
                maxLength={500}
                value={pollDesc}
                onChange={(e) => setPollDesc(e.target.value)}
                placeholder="Tambahan konteks untuk anggota grup..."
                className="w-full px-3.5 py-2.5 rounded-xl bk-surface-elevated text-xs bk-text-primary focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold bk-text-secondary">Pilihan Jawaban (2–6)</label>
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Tambah Opsi
                  </button>
                )}
              </div>
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Pilihan ${idx + 1}`}
                    className="flex-1 px-3 py-2 rounded-xl bk-surface-elevated text-xs bk-text-primary focus:outline-none"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="px-4 py-2 rounded-xl bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creatingPoll}
                className="px-4 py-2 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {creatingPoll ? 'Menerbitkan...' : 'Lampirkan Vote'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Member Theme Card Popover Modal */}
      {inspectMember && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setInspectMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative overflow-hidden max-w-sm w-full rounded-3xl p-6 space-y-4 border border-white/15 shadow-2xl text-white"
            style={{ background: getProfileTheme(inspectMember.themeId).cardBg }}
          >
            <ThemeCanvasArtwork
              themeId={inspectMember.themeId}
              mode="card"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-85"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/15 pointer-events-none"
            />

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <ThemedAvatar
                  name={inspectMember.name}
                  avatarUrl={inspectMember.avatarUrl}
                  themeId={inspectMember.themeId}
                  size="lg"
                />
                <div>
                  <h3 className="text-base font-display font-bold drop-shadow">{inspectMember.name}</h3>
                  <p className="text-xs text-slate-200">Level: {inspectMember.level || 'Pelajar'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectMember(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative z-10 rounded-2xl bg-black/45 backdrop-blur-sm border border-white/15 p-3.5 space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-300">Tema Profil Aktif</div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <ThemeCanvasArtwork
                  themeId={inspectMember.themeId}
                  mode="emblem"
                  className="w-4 h-4 rounded-full shrink-0 border border-white/25"
                />
                <span>{getProfileTheme(inspectMember.themeId).name}</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                {getProfileTheme(inspectMember.themeId).subtitle}
              </p>
            </div>
          </div>
        </div>
      )}

      <CommunityCanvasModal
        roomId={activeRoomId}
        roomName={activeRoom?.name || activeRoomId}
        isOpen={showCanvasModal}
        onClose={() => setShowCanvasModal(false)}
      />
    </div>
  );
}
