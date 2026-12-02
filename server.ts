import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import multer from 'multer';
import QRCode from 'qrcode';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  requireAuth,
  requireAdmin,
  verifyBearerToken,
  type AuthRequest,
} from './server/authMiddleware.ts';
import {
  checkRateLimit,
  moderateText,
  isAllowedExtension,
  MAX_FILE_SIZE_BYTES,
} from './server/safety.ts';
import {
  processLearningDocument,
  generateTutorReply,
  generateVisualSceneForTopic,
  generateAdaptiveQuiz,
  evaluateQuizWithDiagnosis,
  generateLearningReport,
  generateCommunityAssistantReply,
  semanticRankDocuments,
  getAiTelemetryStats,
  type TutorPersonaId,
  type ExplanationModeId,
  type RoomFeatureId,
} from './server/aiBrain.ts';
import { parseUploadedFile } from './server/documentParser.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.use(express.json({ limit: '6mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    fieldSize: 5 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedExtension(file.originalname)) {
      cb(new Error('Format file tidak didukung. Gunakan PDF, DOCX, PPTX, XLSX, TXT, CSV, MD, atau gambar (PNG/JPG/WEBP/HEIC).'));
      return;
    }
    cb(null, true);
  },
});

const maybeUploadSingle = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.is('multipart/form-data')) {
    upload.single('file')(req, res, next);
    return;
  }
  next();
};

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'BelajarKuy API',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

// Process Document / OCR / Text / Topic via AI Learning Brain
app.post('/api/ai/process-document', requireAuth, maybeUploadSingle, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    if (!checkRateLimit(`doc:${uid}`, 15, 60_000)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan pemrosesan dokumen. Coba lagi sebentar.' });
      return;
    }

    const educationLevel = typeof req.body?.educationLevel === 'string' ? req.body.educationLevel : 'Umum';
    const textInput = typeof req.body?.textContent === 'string' ? req.body.textContent.trim() : '';
    const topicInput = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';

    if (req.file) {
      const parsed = await parseUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      const aiResult = await processLearningDocument({
        textContent: parsed.textContent,
        fileBuffer: parsed.fileBuffer,
        mimeType: parsed.mimeType,
        fileName: req.file.originalname,
        educationLevel,
      });
      res.json({
        sourceType: parsed.sourceType,
        fileName: req.file.originalname,
        fileSize: req.file.size,
        ...aiResult,
      });
      return;
    }

    if (textInput || topicInput) {
      const combined =
        textInput.length > 0
          ? textInput
          : `Jelaskan secara menyeluruh, sederhana, dan terstruktur topik pembelajaran berikut: ${topicInput}`;
      if (combined.trim().length < 2) {
        res.status(400).json({ error: 'Teks atau topik terlalu singkat untuk diproses.' });
        return;
      }
      const aiResult = await processLearningDocument({
        textContent: combined,
        fileName: topicInput || 'Materi Teks',
        educationLevel,
      });
      res.json({
        sourceType: topicInput && !textInput ? 'topic' : 'text',
        fileName: topicInput || 'Catatan Teks',
        fileSize: Buffer.byteLength(combined, 'utf8'),
        ...aiResult,
      });
      return;
    }

    res.status(400).json({ error: 'Unggah file, tempel teks materi, atau masukkan topik terlebih dahulu.' });
  } catch (error) {
    console.error('Error processing document:', error);
    const message = error instanceof Error ? error.message : 'Gagal memproses materi belajar.';
    res.status(500).json({ error: message });
  }
});

// AI Tutor Chat (Bu Elina & Kak Handi)
app.post('/api/ai/tutor-chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    if (!checkRateLimit(`tutor:${uid}`, 30, 60_000)) {
      res.status(429).json({ error: 'Terlalu banyak pesan dalam 1 menit. Beri jeda sejenak ya.' });
      return;
    }

    const persona: TutorPersonaId = req.body?.persona === 'kak_handi' ? 'kak_handi' : 'bu_elina';
    const allowedModes: ExplanationModeId[] = [
      'super_simple',
      'step_by_step',
      'deep_learning',
      'analogy',
      'academic',
      'socratic',
      'practical',
    ];
    const mode: ExplanationModeId = allowedModes.includes(req.body?.mode) ? req.body.mode : 'step_by_step';
    const allowedRooms: RoomFeatureId[] = ['tutor', 'debate', 'research', 'real_life'];
    const roomFeature: RoomFeatureId = allowedRooms.includes(req.body?.roomFeature) ? req.body.roomFeature : 'tutor';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!message) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const includeVisual = req.body?.includeVisual !== false;
    const result = await generateTutorReply({
      persona,
      mode,
      roomFeature,
      message,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      documentContext: typeof req.body?.documentContext === 'string' ? req.body.documentContext : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
      educationLevel: typeof req.body?.educationLevel === 'string' ? req.body.educationLevel : undefined,
      includeVisual,
    });

    res.json({
      reply: result.reply,
      ...(result.visualScene ? { visualScene: result.visualScene } : {}),
      persona,
      mode,
    });
  } catch (error) {
    console.error('Tutor chat error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal menghubungi AI Tutor.' });
  }
});

// Fast On-Demand Canvas Visual Scene Generator
app.post('/api/ai/visualize-topic', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    if (!checkRateLimit(`vis:${uid}`, 25, 60_000)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan visual. Tunggu sebentar ya.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const context = typeof req.body?.context === 'string' ? req.body.context.trim() : '';
    if (!title && !context) {
      res.status(400).json({ error: 'Judul atau konteks materi wajib diisi.' });
      return;
    }

    const visualScene = await generateVisualSceneForTopic({
      title: title || context.slice(0, 80),
      subject: typeof req.body?.subject === 'string' ? req.body.subject : undefined,
      context: context || undefined,
      educationLevel: typeof req.body?.educationLevel === 'string' ? req.body.educationLevel : undefined,
    });

    res.json({ visualScene });
  } catch (error) {
    console.error('Visualize topic error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuat visualisasi materi.' });
  }
});

// AI Question Generator
app.post('/api/ai/generate-quiz', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    if (!checkRateLimit(`quiz:${uid}`, 12, 60_000)) {
      res.status(429).json({ error: 'Batas pembuatan kuis tercapai. Coba lagi sebentar.' });
      return;
    }

    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Umum';
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : 'Materi Pembelajaran';
    const quizType = typeof req.body?.quizType === 'string' ? req.body.quizType : 'topic';
    const difficulty = typeof req.body?.difficulty === 'string' ? req.body.difficulty : 'Sedang';
    const rawCount = Number(req.body?.questionCount || 5);
    const questionCount = Math.min(Math.max(rawCount, 3), 15);

    const questions = await generateAdaptiveQuiz({
      subject,
      topic,
      quizType,
      difficulty,
      questionCount,
      educationLevel: typeof req.body?.educationLevel === 'string' ? req.body.educationLevel : undefined,
      documentContext: typeof req.body?.documentContext === 'string' ? req.body.documentContext : undefined,
      memoryContext: typeof req.body?.memoryContext === 'string' ? req.body.memoryContext : undefined,
    });

    res.json({ questions });
  } catch (error) {
    console.error('Quiz generation error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuat kuis.' });
  }
});

// Quiz Evaluation & AI Diagnosis
app.post('/api/ai/evaluate-quiz', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { subject, title, questions, answers } = req.body ?? {};
    if (!Array.isArray(questions) || !questions.length) {
      res.status(400).json({ error: 'Daftar soal tidak valid.' });
      return;
    }

    const evaluation = await evaluateQuizWithDiagnosis({
      subject: typeof subject === 'string' ? subject : 'Umum',
      title: typeof title === 'string' ? title : 'Evaluasi Belajar',
      questions,
      answers: typeof answers === 'object' && answers ? answers : {},
    });

    res.json(evaluation);
  } catch (error) {
    console.error('Quiz evaluation error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mengevaluasi jawaban kuis.' });
  }
});

// AI Learning Report
app.post('/api/ai/learning-report', requireAuth, async (req: AuthRequest, res) => {
  try {
    const report = await generateLearningReport({
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : 'Pelajar',
      educationLevel: typeof req.body?.educationLevel === 'string' ? req.body.educationLevel : 'Umum',
      xp: Number(req.body?.xp || 0),
      streakDays: Number(req.body?.streakDays || 0),
      documentsCount: Number(req.body?.documentsCount || 0),
      quizzes: Array.isArray(req.body?.quizzes) ? req.body.quizzes : [],
      memories: Array.isArray(req.body?.memories) ? req.body.memories : [],
    });
    res.json(report);
  } catch (error) {
    console.error('Learning report error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuat laporan belajar.' });
  }
});

// Semantic Search in Personal Knowledge Vault
app.post('/api/ai/semantic-search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const documents = Array.isArray(req.body?.documents) ? req.body.documents : [];
    const results = await semanticRankDocuments(query, documents);
    res.json({ results });
  } catch (error) {
    console.error('Semantic search error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mencari di Knowledge Vault.' });
  }
});

// Community Content Moderation & AI Assistant
app.post('/api/community/moderate', requireAuth, (req: AuthRequest, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const result = moderateText(text);
  if (!result.allowed) {
    res.status(400).json({ allowed: false, reason: result.reason });
    return;
  }
  res.json({ allowed: true, sanitizedText: result.sanitizedText });
});

app.post('/api/ai/community-assistant', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    if (!checkRateLimit(`comm_ai:${uid}`, 10, 60_000)) {
      res.status(429).json({ error: 'Batas penggunaan AI Komunitas tercapai.' });
      return;
    }
    const question = typeof req.body?.question === 'string' ? req.body.question : '';
    const mod = moderateText(question);
    if (!mod.allowed) {
      res.status(400).json({ error: mod.reason });
      return;
    }
    const result = await generateCommunityAssistantReply({
      roomSubject: typeof req.body?.roomSubject === 'string' ? req.body.roomSubject : 'Umum',
      question: mod.sanitizedText,
    });
    res.json(result);
  } catch (error) {
    console.error('Community AI error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memanggil AI Komunitas.' });
  }
});

// QR Code generator for Certificates
app.post('/api/certificates/qr', async (req, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    if (!url || !/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'URL verifikasi tidak valid.' });
      return;
    }
    const dataUrl = await QRCode.toDataURL(url, {
      width: 240,
      margin: 1,
      color: { dark: '#0B1936', light: '#FFFFFF' },
    });
    res.json({ dataUrl });
  } catch (error) {
    console.error('QR generation error:', error);
    res.status(500).json({ error: 'Gagal membuat QR verifikasi.' });
  }
});

// Admin AI Telemetry & Mail Dispatch
app.get('/api/admin/ai-telemetry', requireAdmin, (_req, res) => {
  res.json(getAiTelemetryStats());
});

const emailLogs: Array<{
  id: string;
  subject: string;
  segment: string;
  recipientCount: number;
  status: string;
  providerConfigured: boolean;
  sentAt: string;
}> = [];

app.get('/api/admin/email-logs', requireAdmin, (_req, res) => {
  res.json({
    providerConfigured: Boolean(process.env.RESEND_API_KEY),
    logs: emailLogs,
  });
});

app.post('/api/admin/send-mail', requireAdmin, async (req: AuthRequest, res) => {
  const uid = req.user!.uid;
  if (!checkRateLimit(`admin_mail:${uid}`, 10, 60_000)) {
    res.status(429).json({ error: 'Batas pengiriman email admin tercapai.' });
    return;
  }

  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  const segment = typeof req.body?.segment === 'string' ? req.body.segment : 'Semua Pengguna';
  const recipients: string[] = Array.isArray(req.body?.recipients) ? req.body.recipients : [];

  if (!subject || !body) {
    res.status(400).json({ error: 'Subjek dan isi email wajib diisi.' });
    return;
  }

  const resendKey = process.env.RESEND_API_KEY;
  let status = 'Antrean internal tercatat (tambahkan RESEND_API_KEY di Secrets untuk pengiriman email keluar langsung)';

  if (resendKey && recipients.length > 0) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'BelajarKuy <onboarding@resend.dev>',
          to: recipients.slice(0, 50),
          subject,
          html: `<div style="font-family:sans-serif;line-height:1.6;">${body.replace(/\n/g, '<br/>')}<hr/><p style="font-size:12px;color:#64748b;">BelajarKuy — No One Is Left Behind. Kelola preferensi notifikasi di Pengaturan Akun.</p></div>`,
        }),
      });
      status = resp.ok ? 'Terkirim via Resend' : `Gagal via Resend (${resp.status})`;
    } catch (err) {
      status = `Error pengiriman: ${err instanceof Error ? err.message : 'Unknown'}`;
    }
  }

  const entry = {
    id: `mail_${Date.now()}`,
    subject,
    segment,
    recipientCount: recipients.length,
    status,
    providerConfigured: Boolean(resendKey),
    sentAt: new Date().toISOString(),
  };
  emailLogs.unshift(entry);
  res.json(entry);
});

// Error handler for Multer / JSON
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: 'Ukuran file melebihi batas 10 MB. Kompres atau pilih file yang lebih kecil.',
      });
      return;
    }
    res.status(400).json({ error: `Kesalahan unggah file: ${err.message}` });
    return;
  }
  if (err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Terjadi kesalahan server.' });
});

async function startServer() {
  const server = http.createServer(app);

  // Real-time WebSocket server for Community Rooms
  const wss = new WebSocketServer({ server, path: '/ws/community' });
  interface WsClient {
    ws: WebSocket;
    uid: string;
    name: string;
    roomId: string;
  }
  const clients = new Set<WsClient>();

  const broadcastRoom = (roomId: string, payload: unknown) => {
    const data = JSON.stringify(payload);
    for (const client of clients) {
      if (client.roomId === roomId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(data);
      }
    }
  };

  const broadcastPresence = (roomId: string) => {
    const membersMap = new Map<string, string>();
    for (const c of clients) {
      if (c.roomId === roomId) {
        membersMap.set(c.uid, c.name);
      }
    }
    broadcastRoom(roomId, {
      type: 'presence:update',
      roomId,
      onlineUsers: Array.from(membersMap.entries()).map(([uid, name]) => ({ uid, name })),
    });
  };

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const token = url.searchParams.get('token') || '';
    const roomId = url.searchParams.get('roomId') || 'matematika';

    if (!token) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    let clientRecord: WsClient | null = null;
    try {
      const decoded = await verifyBearerToken(token);
      clientRecord = {
        ws,
        uid: decoded.uid,
        name: decoded.name || decoded.email?.split('@')[0] || 'Pelajar',
        roomId,
      };
      clients.add(clientRecord);
      broadcastPresence(roomId);
    } catch {
      ws.close(4001, 'Invalid token');
      return;
    }

    ws.on('message', (raw) => {
      if (!clientRecord) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          roomId?: string;
          message?: unknown;
          messageId?: string;
          likesCount?: number;
        };

        if (msg.type === 'room:join' && typeof msg.roomId === 'string') {
          const prevRoom = clientRecord.roomId;
          clientRecord.roomId = msg.roomId;
          broadcastPresence(prevRoom);
          broadcastPresence(clientRecord.roomId);
          return;
        }

        if (msg.type === 'typing:start' || msg.type === 'typing:stop') {
          broadcastRoom(clientRecord.roomId, {
            type: msg.type,
            uid: clientRecord.uid,
            name: clientRecord.name,
            roomId: clientRecord.roomId,
          });
          return;
        }

        if (msg.type === 'message:created' && msg.message) {
          broadcastRoom(clientRecord.roomId, {
            type: 'message:created',
            roomId: clientRecord.roomId,
            message: msg.message,
          });
          return;
        }

        if (msg.type === 'message:reaction' && msg.messageId) {
          broadcastRoom(clientRecord.roomId, {
            type: 'message:reaction',
            roomId: clientRecord.roomId,
            messageId: msg.messageId,
            likesCount: msg.likesCount,
          });
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (clientRecord) {
        const leftRoom = clientRecord.roomId;
        clients.delete(clientRecord);
        broadcastPresence(leftRoom);
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BelajarKuy server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BelajarKuy server:', err);
  process.exit(1);
});
