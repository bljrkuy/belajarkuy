import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Database,
  GitBranch,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { readApiJson } from '../lib/api';
import {
  deleteVaultDocument,
  fetchUserKnowledgeNodes,
  formatFirestoreTime,
} from '../lib/firestoreHelpers';
import type { AppRoute, KnowledgeDocument, KnowledgeNode } from '../types/belajarkuy';

interface KnowledgeVaultPageProps {
  documents: KnowledgeDocument[];
  onOpenDocument: (docId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

export function KnowledgeVaultPage({
  documents,
  onOpenDocument,
  onNavigate,
}: KnowledgeVaultPageProps) {
  const { firebaseUser, authorizedFetch, pushToast } = useAuth();
  const shouldReduceMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [semanticScores, setSemanticScores] = useState<Record<string, number>>({});
  const [searchingSemantic, setSearchingSemantic] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState('Semua');
  const [nodes, setNodes] = useState<KnowledgeNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<KnowledgeNode | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    void fetchUserKnowledgeNodes(firebaseUser.uid).then(setNodes);
  }, [firebaseUser, documents.length]);

  const subjects = useMemo(() => {
    const unique = Array.from(new Set(documents.map((d) => d.subject))).filter(Boolean);
    return ['Semua', ...unique];
  }, [documents]);

  // Duplicate detection by normalized title
  const duplicateTitles = useMemo(() => {
    const counts = new Map<string, number>();
    documents.forEach((d) => {
      const key = d.title.trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return new Set(
      Array.from(counts.entries())
        .filter(([, count]) => count > 1)
        .map(([k]) => k)
    );
  }, [documents]);

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || documents.length === 0) {
      setSemanticScores({});
      return;
    }
    setSearchingSemantic(true);
    try {
      const resp = await authorizedFetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery.trim(),
          documents: documents.map((d) => ({
            id: d.id,
            title: d.title,
            subject: d.subject,
            summary: d.summary,
            tags: d.tags || [],
          })),
        }),
      });
      const data = await readApiJson<{ results?: Array<{ id: string; score: number }> }>(resp);
      const scoreMap: Record<string, number> = {};
      for (const r of data.results || []) {
        scoreMap[r.id] = r.score;
      }
      setSemanticScores(scoreMap);
    } catch (error) {
      pushToast('Pencarian Semantik Gagal', error instanceof Error ? error.message : 'Coba lagi.', 'error');
    } finally {
      setSearchingSemantic(false);
    }
  };

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = documents.filter((d) => {
      const matchesSubject = subjectFilter === 'Semua' || d.subject === subjectFilter;
      if (!matchesSubject) return false;
      if (!q) return true;
      if (semanticScores[d.id] !== undefined) return semanticScores[d.id] > 0.25;
      return (
        d.title.toLowerCase().includes(q) ||
        d.subject.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
    if (Object.keys(semanticScores).length > 0) {
      list.sort((a, b) => (semanticScores[b.id] || 0) - (semanticScores[a.id] || 0));
    }
    return list;
  }, [documents, subjectFilter, searchQuery, semanticScores]);

  // Knowledge Graph SVG layout
  const graphNodes = useMemo(() => {
    const slice = nodes.slice(0, 14);
    const cx = 340;
    const cy = 170;
    return slice.map((node, idx) => {
      const angle = (idx / Math.max(1, slice.length)) * Math.PI * 2;
      const radius = idx % 2 === 0 ? 125 : 85;
      return {
        node,
        x: Math.round(cx + Math.cos(angle) * radius),
        y: Math.round(cy + Math.sin(angle) * radius),
      };
    });
  }, [nodes]);

  const handleDelete = async (docId: string) => {
    if (!firebaseUser) return;
    await deleteVaultDocument(firebaseUser.uid, docId);
    setConfirmDeleteDocId(null);
    pushToast('Dokumen Dihapus', 'Dokumen telah dihapus dari Knowledge Vault.', 'info');
  };

  return (
    <div className="space-y-8">
      {/* Header & Semantic Search */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold bk-text-primary flex items-center gap-2">
              <Database className="w-6 h-6 text-cyan-400" />
              Personal Knowledge Vault
            </h1>
            <p className="text-sm bk-text-secondary">
              Otak pengetahuan terisolasi milikmu. Cari materi berdasarkan makna konsep dengan Gemini Embeddings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('belajar')}
            className="px-4 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            + Tambah Materi
          </button>
        </div>

        <form onSubmit={handleSemanticSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 bk-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) setSemanticScores({});
              }}
              placeholder="Cari konsep, rumus, atau makna materi (mis. 'hubungan sisi segitiga siku-siku')..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bk-surface-elevated text-sm bk-text-primary focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchingSemantic}
            className="px-5 py-2.5 rounded-xl bk-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {searchingSemantic ? 'Mencari...' : 'Semantic Search'}
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {subjects.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSubjectFilter(subj)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                subjectFilter === subj ? 'bk-accent-bg' : 'bk-surface-elevated bk-text-secondary'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>

        {duplicateTitles.size > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2.5 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Terdeteksi materi dengan judul serupa ({Array.from(duplicateTitles).join(', ')}). Kamu bisa meninjau atau merapikan duplikat di daftar di bawah.
            </span>
          </div>
        )}
      </section>

      {/* Interactive Knowledge Graph */}
      <section className="bk-surface rounded-3xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-display font-bold bk-text-primary flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-cyan-400" />
              Knowledge Graph Pribadi
            </h2>
            <p className="text-xs bk-text-muted">
              Klik simpul konsep untuk melihat definisi, rumus, dan keterkaitannya dengan materi lain.
            </p>
          </div>
          <span className="text-xs font-mono-tabular bk-text-muted">{nodes.length} Konsep Terpetakan</span>
        </div>

        {graphNodes.length === 0 ? (
          <div className="py-10 text-center text-sm bk-text-muted">
            Belum ada simpul konsep. Proses minimal 1 materi di Pusat Belajar untuk membangun Knowledge Graph.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 bk-surface-elevated rounded-2xl overflow-hidden">
              <svg viewBox="0 0 680 340" className="w-full h-72">
                {graphNodes.map((g, i) =>
                  graphNodes.slice(i + 1).map((g2, j) => {
                    const sameSubject = g.node.subject === g2.node.subject;
                    const linked =
                      (g.node.relatedLabels || []).includes(g2.node.label) ||
                      (g2.node.relatedLabels || []).includes(g.node.label);
                    if (!sameSubject && !linked) return null;
                    return (
                      <line
                        key={`${i}-${j}`}
                        x1={g.x}
                        y1={g.y}
                        x2={g2.x}
                        y2={g2.y}
                        stroke={linked ? 'rgba(6, 182, 212, 0.55)' : 'rgba(148, 163, 184, 0.2)'}
                        strokeWidth={linked ? 2 : 1}
                      />
                    );
                  })
                )}

                {graphNodes.map(({ node, x, y }) => {
                  const isSelected = selectedNode?.id === node.id;
                  return (
                    <g
                      key={node.id}
                      onClick={() => setSelectedNode(node)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected ? 14 : 10}
                        fill={isSelected ? '#06b6d4' : '#2563eb'}
                        stroke="#e2e8f0"
                        strokeWidth={isSelected ? 2.5 : 1}
                      />
                      <text
                        x={x}
                        y={y + 24}
                        textAnchor="middle"
                        fill="#e2e8f0"
                        fontSize="11"
                        fontFamily="Plus Jakarta Sans, sans-serif"
                      >
                        {node.label.slice(0, 18)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="lg:col-span-4 bk-surface-elevated rounded-2xl p-5 space-y-3 min-h-[200px]">
              {selectedNode ? (
                <>
                  <div className="text-xs text-cyan-400 font-medium">{selectedNode.subject}</div>
                  <h3 className="text-base font-display font-bold bk-text-primary">{selectedNode.label}</h3>
                  <p className="text-xs bk-text-secondary leading-relaxed">
                    {selectedNode.definition || 'Konsep tersimpan dari materi belajarmu.'}
                  </p>
                  {selectedNode.formula && (
                    <div className="font-mono-tabular text-xs text-cyan-300 bg-black/30 rounded-lg p-2.5">
                      {selectedNode.formula}
                    </div>
                  )}
                  {selectedNode.relatedLabels && selectedNode.relatedLabels.length > 0 && (
                    <div className="text-[11px] bk-text-muted pt-1">
                      Terkait: {selectedNode.relatedLabels.join(' · ')}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs bk-text-muted py-10 text-center">
                  Pilih salah satu titik di graf untuk melihat detail konsep dan hubungannya.
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Vault Document Grid (Animated) */}
      <section className="space-y-4">
        <h2 className="text-lg font-display font-bold bk-text-primary">
          Arsip Dokumen Pengetahuan ({filteredDocs.length})
        </h2>

        {filteredDocs.length === 0 ? (
          <div className="bk-surface rounded-2xl p-10 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-cyan-400 mx-auto" />
            <p className="text-sm bk-text-secondary">Tidak ada dokumen yang cocok.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <AnimatePresence mode="popLayout">
              {filteredDocs.map((d, idx) => {
                const semScore = semanticScores[d.id];
                const animDur = shouldReduceMotion ? 0 : 0.22;
                return (
                  <motion.div
                    key={d.id}
                    layout="position"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{
                      duration: animDur,
                      delay: shouldReduceMotion ? 0 : Math.min(idx * 0.035, 0.28),
                    }}
                    whileHover={shouldReduceMotion ? undefined : { y: -3 }}
                    className="bk-surface rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-cyan-400/40 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs bk-text-muted">
                        <span>{d.subject} · {d.sourceType.toUpperCase()}</span>
                        <span>{formatFirestoreTime(d.createdAt)}</span>
                      </div>
                      <h3 className="text-base font-display font-bold bk-text-primary line-clamp-2">{d.title}</h3>
                      <p className="text-xs bk-text-secondary line-clamp-3 leading-relaxed">{d.summary}</p>
                      {semScore !== undefined && (
                        <div className="text-[11px] font-mono-tabular text-cyan-400">
                          Relevansi Semantik: {Math.round(semScore * 100)}%
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t bk-border flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenDocument(d.id);
                          onNavigate('belajar');
                        }}
                        className="px-3.5 py-1.5 rounded-lg bk-accent-bg text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Buka Workspace
                      </button>
                      {confirmDeleteDocId === d.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(d.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDocId(null)}
                            className="px-2 py-1 rounded-lg bk-surface-elevated text-xs bk-text-secondary cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label="Hapus dokumen"
                          onClick={() => setConfirmDeleteDocId(d.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
}
