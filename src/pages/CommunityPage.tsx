import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  Flag,
  Heart,
  Loader2,
  Reply,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CleanChatText } from '../components/CleanChatText';
import { readApiJson } from '../lib/api';
import { auth } from '../lib/firebase';
import {
  ensureCommunityRoomsSeeded,
  likeCommunityMessage,
  postCommunityMessage,
  reportCommunityMessage,
  subscribeCommunityMessages,
  formatFirestoreTime,
} from '../lib/firestoreHelpers';
import type { CommunityMessage, CommunityRoom } from '../types/belajarkuy';

export function CommunityPage() {
  const { firebaseUser, profile, authorizedFetch, awardLearningActivity, pushToast } = useAuth();
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>('matematika');
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [groupFilter, setGroupFilter] = useState('');

  const [messages, setMessages] = useState<CommunityMessage[]>([]);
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
    const unsub = subscribeCommunityMessages(activeRoomId, setMessages);
    return () => unsub();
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

  return (
    <div className="space-y-4">
      {/* Full-Width Group Chat Container */}
      <section className="bk-surface rounded-3xl flex flex-col min-h-[640px] lg:h-[calc(100vh-10.5rem)] overflow-hidden">
        {/* Group Header with CTA to open Group List */}
        <div className="px-4 sm:px-6 py-3.5 border-b bk-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bk-accent-bg flex items-center justify-center font-display font-bold text-sm shrink-0">
              {(activeRoom?.name || 'BK').slice(0, 2).toUpperCase()}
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

          <div className="flex items-center gap-2">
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

              return (
                <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[88%] sm:max-w-[70%] rounded-2xl px-4 py-3 space-y-1.5 ${
                      m.isAiAssistant
                        ? 'bg-cyan-950/35 border border-cyan-500/30 rounded-tl-sm'
                        : isMine
                          ? 'bk-accent-bg rounded-tr-sm'
                          : 'bk-surface-elevated rounded-tl-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 text-[11px]">
                      <span className={`font-semibold ${isMine ? 'text-white/95' : m.isAiAssistant ? 'text-cyan-300' : 'text-cyan-400'}`}>
                        {m.authorName}
                        {!isMine && (
                          <span className="font-normal opacity-75"> · {m.authorLevel || 'Pelajar'}</span>
                        )}
                      </span>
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
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-xs shrink-0 ${
                        isActive ? 'bg-white/20 text-white' : 'bg-cyan-500/15 text-cyan-300'
                      }`}
                    >
                      {r.name.slice(0, 2).toUpperCase()}
                    </div>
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
    </div>
  );
}
