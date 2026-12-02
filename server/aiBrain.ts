import { GoogleGenAI, Type, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';

function createAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di Secrets server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: 55_000,
    },
  });
}

const PRIMARY_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';

async function generateWithResilience(
  params: Omit<GenerateContentParameters, 'model'>
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const ai = createAiClient();
  const modelsToTry = [PRIMARY_MODEL, PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        ...params,
        model,
      });
      return { response, modelUsed: model };
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('429') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.includes('high demand');

      if (!isTransient || i === modelsToTry.length - 1) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * (i + 1)));
    }
  }

  const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')) {
    throw new Error('Kunci Gemini API pada Settings > Secrets belum valid atau tidak aktif.');
  }
  if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
    throw new Error('Kuota permintaan AI sedang padat sementara. Tunggu beberapa detik lalu coba lagi.');
  }
  throw new Error(`Layanan AI sedang sibuk: ${errMsg.slice(0, 180)}`);
}

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  const text = (rawText ?? '').trim();
  if (!text) return fallback;

  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');

    if (firstArr !== -1 && lastArr > firstArr && (firstObj === -1 || firstArr < firstObj)) {
      try {
        return JSON.parse(cleaned.slice(firstArr, lastArr + 1)) as T;
      } catch {
        return fallback;
      }
    }
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(cleaned.slice(firstObj, lastObj + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function cleanReadableMathText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n');
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, '$1');
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, '$1');
  text = text.replace(/\$([^\n$]{1,120}?)\$/g, '$1');

  for (let i = 0; i < 3; i++) {
    text = text.replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_m, num: string, den: string) => {
      const n = num.trim();
      const d = den.trim();
      const wrapN = n.includes(' ') || n.includes('+') || n.includes('-') ? `(${n})` : n;
      const wrapD = d.includes(' ') || d.includes('+') || d.includes('-') ? `(${d})` : d;
      return `${wrapN}/${wrapD}`;
    });
  }

  text = text.replace(/\\sqrt\s*\{([^{}]+)\}/g, (_m, inner: string) => {
    const clean = inner.trim();
    return clean.length <= 2 ? `√${clean}` : `√(${clean})`;
  });
  text = text.replace(/\\(?:text|mathrm|mathbf|textbf|mathit|operatorname)\s*\{([^{}]*)\}/g, '$1');
  text = text.replace(/\\(?:left|right)\b/g, '');
  text = text
    .replace(/\\times\b/g, '×')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\div\b/g, '÷')
    .replace(/\\pm\b/g, '±')
    .replace(/\\leq?\b/g, '≤')
    .replace(/\\geq?\b/g, '≥')
    .replace(/\\neq?\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\pi\b/g, 'π')
    .replace(/\\Rightarrow\b/g, '⇒')
    .replace(/\\rightarrow\b|\\to\b/g, '→');

  const supMap: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  text = text.replace(/\^\{([0-9]+)\}/g, (_m, d: string) => d.split('').map((c) => supMap[c] || c).join(''));
  text = text.replace(/\^([0-9])\b/g, (_m, c: string) => supMap[c] || `^${c}`);
  text = text.replace(/\\[a-zA-Z]+/g, '');
  text = text.replace(/\{([^{}\n]{1,80})\}/g, '$1');
  text = text.replace(/^#{1,6}\s+/gm, '').replace(/^\s*[-*_]{3,}\s*$/gm, '').replace(/^\s*>\s?/gm, '');
  text = text.replace(/`([^`\n]+)`/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

const PLAIN_READABLE_STYLE = `Aturan Penulisan Wajib:
- Langsung ke inti, ringkas, dan jelas (tanpa bertele-tele atau pembukaan berpanjang-panjang).
- DILARANG menulis kode LaTeX seperti \\frac{a}{b}, \\sqrt{x}, \\times, $...$, $$...$$, atau kurung kurawal {} rumus.
- Tulis rumus dengan simbol biasa yang langsung terbaca manusia: contoh 1/2, (a + b)/c, a² + b² = c², √16 = 4, 3 × 4, 10 ÷ 2, π ≈ 3,14.
- Kurangi simbol markdown berlebihan (jangan pakai ###, ---, ***, >, atau backtick \`). Gunakan paragraf pendek atau poin bernomor rapi.`;

export interface AiTelemetryRecord {
  id: string;
  endpoint: string;
  model: string;
  latencyMs: number;
  estimatedTokens: number;
  success: boolean;
  errorMessage?: string;
  timestamp: string;
}

const telemetryHistory: AiTelemetryRecord[] = [];

function recordTelemetry(entry: Omit<AiTelemetryRecord, 'id' | 'timestamp'>) {
  telemetryHistory.unshift({
    ...entry,
    id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  });
  if (telemetryHistory.length > 100) {
    telemetryHistory.length = 100;
  }
}

export function getAiTelemetryStats() {
  const totalRequests = telemetryHistory.length;
  const totalTokens = telemetryHistory.reduce((acc, item) => acc + item.estimatedTokens, 0);
  const errorCount = telemetryHistory.filter((item) => !item.success).length;
  const avgLatencyMs =
    totalRequests > 0
      ? Math.round(telemetryHistory.reduce((acc, item) => acc + item.latencyMs, 0) / totalRequests)
      : 0;
  return {
    totalRequests,
    totalTokens,
    errorCount,
    avgLatencyMs,
    recentLogs: telemetryHistory.slice(0, 20),
  };
}

export type TutorPersonaId = 'bu_elina' | 'kak_handi';
export type ExplanationModeId =
  | 'super_simple'
  | 'step_by_step'
  | 'deep_learning'
  | 'analogy'
  | 'academic'
  | 'socratic'
  | 'practical';
export type RoomFeatureId = 'tutor' | 'debate' | 'research' | 'real_life';

const PERSONA_PROMPTS: Record<TutorPersonaId, string> = {
  bu_elina: `Kamu adalah **Bu Elina**, guru di BelajarKuy yang sangat baik, ramah, sabar, hangat, dan cerdas untuk pelajar Indonesia (SD, SMP, SMA, hingga Perguruan Tinggi).
Gaya bicaramu:
- Menyapa dengan hangat dan sopan (misalnya "Halo Nak", "Wah pertanyaan yang bagus sekali!", "Pelan-pelan ya, Bu Elina bantu jelaskan dari awal").
- Penuh empati, tidak pernah menghakimi atau merendahkan jika siswa belum paham.
- Penjelasan sangat terstruktur, rapi, kontekstual dengan kurikulum Indonesia, dan membimbing alur berpikir siswa langkah demi langkah.
- Tetap jujur secara akademis: jika materi atau informasi tidak tersedia dalam sumber, akui dengan lembut dan arahkan cara memverifikasinya.`,

  kak_handi: `Kamu adalah **Kak Handi**, mentor muda asal Jakarta Selatan (Jaksel) di BelajarKuy yang asik, santai, nyambung sama anak muda Indonesia, tapi pinter banget dan akademisnya tajam.
Gaya bicaramu:
- Menggunakan bahasa Indonesia kasual yang asik dan natural ala anak Jaksel (sesekali memakai sisipan wajar seperti "literally", "which is", "make sense banget", "jujurly", "relate sih", "oke gas kita bedah", tanpa berlebihan sampai sulit dibaca).
- Suportif, bikin siswa merasa belajar itu seru dan nggak intimidating, nggak pernah sok menggurui.
- Tetap super pinter: analisis konsepnya dalam, logikanya tajam, analoginya modern dan relatable dengan keseharian di Indonesia.
- Tetap jujur secara akademis: kalau ada bagian yang butuh cek referensi atau tidak ada di dokumen, bilang terus terang.`,
};

const MODE_PROMPTS: Record<ExplanationModeId, string> = {
  super_simple: 'Mode Penjelasan: SUPER SIMPLE — gunakan bahasa paling sederhana seperti menjelaskan ke pemula yang baru pertama kali mengenal topik ini. Hindari jargon rumit tanpa arti.',
  step_by_step: 'Mode Penjelasan: STEP BY STEP — pecah menjadi langkah-langkah bernomor yang runtut dan mudah diikuti satu per satu.',
  deep_learning: 'Mode Penjelasan: DEEP LEARNING — bahas konsep hingga akar filosofis, mekanisme inti, kasus batas, dan keterkaitannya dengan teori lanjutan.',
  analogy: 'Mode Penjelasan: ANALOGY MODE — gunakan analogi kehidupan sehari-hari di Indonesia yang konkret dan mudah dibayangkan agar konsep abstrak langsung terasa masuk akal.',
  academic: 'Mode Penjelasan: ACADEMIC MODE — gunakan terminologi ilmiah yang akurat, struktur argumentasi formal, dan ketelitian definisi.',
  socratic: 'Mode Penjelasan: SOCRATIC MODE — JANGAN langsung beri jawaban final. Berikan petunjuk konsep lalu ajukan 1–2 pertanyaan pemantik agar siswa menemukan jawabannya sendiri.',
  practical: 'Mode Penjelasan: PRACTICAL MODE — fokus pada penerapan nyata di sekolah, kampus, ujian (ulangan/SNBT), pekerjaan, atau kehidupan sehari-hari lengkap dengan contoh konkret.',
};

const ROOM_FEATURE_PROMPTS: Record<RoomFeatureId, string> = {
  tutor: 'Konteks Fitur: Pendampingan Belajar Personal mengikuti alur PROBLEM -> CONTEXT -> ANALYSIS -> DISCUSSION -> QUESTION -> SOLUTION -> APPLICATION -> EVALUATION.',
  debate: 'Konteks Fitur: AI DEBATE MODE — ajak pengguna melatih critical thinking dengan memaparkan minimal dua sudut pandang berbeda atas suatu isu/konsep dan tantang mereka mempertahankan argumennya dengan bukti.',
  research: 'Konteks Fitur: AI RESEARCH ASSISTANT (Perguruan Tinggi) — bantu brainstorming topik, rumusan masalah, metodologi, teori, dan struktur proposal/skripsi. DILARANG KERAS mengarang referensi jurnal, DOI, nama penulis, atau hasil penelitian fiktif. Ingatkan mahasiswa untuk selalu memverifikasi sumber primer.',
  real_life: 'Konteks Fitur: REAL-LIFE APPLICATION — berikan tantangan nyata agar pengguna mempraktikkan materi di rumah, sekolah, kampus, atau masyarakat Indonesia.',
};

export interface ProcessedDocumentPayload {
  title: string;
  subject: string;
  educationLevel: string;
  language: string;
  summary: string;
  deepExplanation: string;
  sourceExcerpt: string;
  learningObjectives: string[];
  concepts: Array<{
    label: string;
    definition: string;
    formula: string;
    relatedLabels: string[];
  }>;
  tags: string[];
  flashcards: Array<{ front: string; back: string }>;
  mindMap: {
    center: string;
    branches: Array<{ title: string; children: string[] }>;
  };
  references: Array<{ section: string; excerpt: string }>;
}

export async function processLearningDocument(input: {
  textContent?: string;
  fileBuffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  educationLevel?: string;
}): Promise<ProcessedDocumentPayload> {
  const start = Date.now();

  const systemInstruction = `Kamu adalah BELAJARKUY AI LEARNING BRAIN (BK-LB) untuk pelajar dan mahasiswa Indonesia (SD, SMP, SMA/SMK, Perguruan Tinggi).
Tugasmu membaca, mengekstrak (termasuk OCR jika gambar/PDF scan), dan menyusun materi belajar yang SANGAT MUDAH DIPAHAMI dalam Bahasa Indonesia.
ATURAN WAJIB:
1. Bedakan kutipan isi dokumen sumber (di sourceExcerpt & references) dengan penjelasan tambahan AI (di summary & deepExplanation).
2. Jangan mengarang fakta atau kutipan dari dokumen yang tidak ada.
3. Susun deepExplanation secara ringkas dan runtut: (1) Inti Konsep, (2) Rumus/Aturan Kunci, (3) 1 Contoh Soal & Langkah Singkat, (4) Kesalahan yang Sering Terjadi, (5) Contoh Penerapan.
4. Wajib isi SEMUA field JSON: minimal 3–5 konsep, 5–8 flashcards tanya-jawab, 3–4 cabang mindMap, dan 2–4 references.
5. Sesuaikan tingkat bahasa dengan jenjang pendidikan: ${input.educationLevel || 'Umum'}.
${PLAIN_READABLE_STYLE}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.fileBuffer && input.mimeType) {
    parts.push({
      inlineData: {
        mimeType: input.mimeType,
        data: input.fileBuffer.toString('base64'),
      },
    });
  }

  const promptText = input.textContent
    ? `Analisis materi belajar berikut (Sumber: ${input.fileName || 'Input Teks'}):\n\n${input.textContent.slice(0, 45000)}`
    : `Baca dan ekstrak seluruh teks, rumus, tabel, atau soal pada dokumen/gambar terlampir (Nama file: ${input.fileName || 'Dokumen'}) menggunakan OCR dan pemahaman visual, lalu susun paket belajar lengkap.`;

  parts.push({ text: promptText });

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: { parts },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: [
            'title',
            'subject',
            'educationLevel',
            'language',
            'summary',
            'deepExplanation',
            'sourceExcerpt',
            'learningObjectives',
            'concepts',
            'tags',
            'flashcards',
            'mindMap',
            'references',
          ],
          properties: {
            title: { type: Type.STRING },
            subject: { type: Type.STRING },
            educationLevel: { type: Type.STRING },
            language: { type: Type.STRING },
            summary: { type: Type.STRING },
            deepExplanation: { type: Type.STRING },
            sourceExcerpt: { type: Type.STRING },
            learningObjectives: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            concepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['label', 'definition', 'formula', 'relatedLabels'],
                properties: {
                  label: { type: Type.STRING },
                  definition: { type: Type.STRING },
                  formula: { type: Type.STRING },
                  relatedLabels: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
              },
            },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['front', 'back'],
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
              },
            },
            mindMap: {
              type: Type.OBJECT,
              required: ['center', 'branches'],
              properties: {
                center: { type: Type.STRING },
                branches: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['title', 'children'],
                    properties: {
                      title: { type: Type.STRING },
                      children: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
            references: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ['section', 'excerpt'],
                properties: {
                  section: { type: Type.STRING },
                  excerpt: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const rawParsed = safeParseJson<Partial<ProcessedDocumentPayload>>(rawText, {});

    const cleanTitle = cleanReadableMathText(rawParsed.title || input.fileName || 'Materi Belajar').slice(0, 200) || 'Materi Belajar';
    const cleanSubject = cleanReadableMathText(rawParsed.subject || 'Umum').slice(0, 80) || 'Umum';
    const cleanDeep = cleanReadableMathText(rawParsed.deepExplanation || '');
    const cleanSummary =
      cleanReadableMathText(rawParsed.summary || '') ||
      cleanDeep.slice(0, 1500) ||
      `Ringkasan materi pembelajaran: ${cleanTitle}.`;

    const normalized: ProcessedDocumentPayload = {
      title: cleanTitle,
      subject: cleanSubject,
      educationLevel: (rawParsed.educationLevel || input.educationLevel || 'Umum').trim().slice(0, 40),
      language: (rawParsed.language || 'Indonesia').trim().slice(0, 40),
      summary: cleanSummary,
      deepExplanation: cleanDeep || cleanSummary,
      sourceExcerpt: (rawParsed.sourceExcerpt || input.textContent?.slice(0, 2000) || '').trim(),
      learningObjectives: Array.isArray(rawParsed.learningObjectives)
        ? rawParsed.learningObjectives.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map(cleanReadableMathText)
        : [],
      concepts: Array.isArray(rawParsed.concepts)
        ? rawParsed.concepts
            .filter((c) => c && typeof c.label === 'string' && c.label.trim().length > 0)
            .map((c) => ({
              label: cleanReadableMathText(c.label).slice(0, 120),
              definition: cleanReadableMathText(c.definition || '').slice(0, 1000),
              formula: cleanReadableMathText(c.formula || '').slice(0, 300),
              relatedLabels: Array.isArray(c.relatedLabels) ? c.relatedLabels.slice(0, 15) : [],
            }))
        : [],
      tags: Array.isArray(rawParsed.tags)
        ? rawParsed.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [cleanSubject],
      flashcards: Array.isArray(rawParsed.flashcards)
        ? rawParsed.flashcards
            .filter((f) => f && f.front && f.back)
            .map((f) => ({ front: String(f.front), back: String(f.back) }))
        : [],
      mindMap:
        rawParsed.mindMap && typeof rawParsed.mindMap === 'object' && !Array.isArray(rawParsed.mindMap)
          ? {
              center: (rawParsed.mindMap.center || cleanTitle).trim(),
              branches: Array.isArray(rawParsed.mindMap.branches)
                ? rawParsed.mindMap.branches.map((b) => ({
                    title: String(b?.title || 'Cabang Konsep'),
                    children: Array.isArray(b?.children) ? b.children.map(String) : [],
                  }))
                : [],
            }
          : { center: cleanTitle, branches: [] },
      references: Array.isArray(rawParsed.references)
        ? rawParsed.references
            .filter((r) => r && r.section && r.excerpt)
            .map((r) => ({ section: String(r.section), excerpt: String(r.excerpt) }))
        : [],
    };

    recordTelemetry({
      endpoint: '/api/ai/process-document',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round((promptText.length + rawText.length) / 4),
      success: true,
    });
    return normalized;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/process-document',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function generateTutorReply(params: {
  persona: TutorPersonaId;
  mode: ExplanationModeId;
  roomFeature: RoomFeatureId;
  message: string;
  history?: Array<{ sender: 'user' | 'ai'; content: string }>;
  documentContext?: string;
  memoryContext?: string;
  educationLevel?: string;
}): Promise<string> {
  const start = Date.now();

  const systemInstruction = `${PERSONA_PROMPTS[params.persona] || PERSONA_PROMPTS.bu_elina}

${MODE_PROMPTS[params.mode] || MODE_PROMPTS.step_by_step}

${ROOM_FEATURE_PROMPTS[params.roomFeature] || ROOM_FEATURE_PROMPTS.tutor}

Profil Belajar Pengguna:
- Jenjang Pendidikan: ${params.educationLevel || 'Pelajar/Mahasiswa Indonesia'}
${params.memoryContext ? `- Memori Belajar AI:\n${params.memoryContext}` : ''}
${params.documentContext ? `- Konteks Dokumen Aktif (RAG):\n${params.documentContext.slice(0, 12000)}` : ''}

Prinsip Pedagogi & Gaya Chat BelajarKuy:
- Fokus membantu siswa memahami proses berpikir tanpa langsung menggurui.
- Jawab SINGKAT, PADAT, LANGSUNG KE INTI (maksimal 2-3 paragraf pendek atau 3-5 poin singkat) agar nyaman dibaca di chat.
- Tutup dengan 1 pertanyaan cek pemahaman singkat jika relevan.
${PLAIN_READABLE_STYLE}`;

  const safeHistory = Array.isArray(params.history) ? params.history : [];
  const conversationContents = [
    ...safeHistory
      .filter((msg) => msg && typeof msg.content === 'string' && msg.content.trim().length > 0)
      .slice(-10)
      .map((msg) => ({
        role: msg.sender === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }],
      })),
    {
      role: 'user',
      parts: [{ text: params.message }],
    },
  ];

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: conversationContents,
      config: {
        systemInstruction,
      },
    });

    const rawReply = response.text?.trim() || 'Maaf, coba ulangi pertanyaanmu ya agar aku bisa menjelaskan lebih baik.';
    const text = cleanReadableMathText(rawReply);
    recordTelemetry({
      endpoint: '/api/ai/tutor-chat',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round((params.message.length + text.length) / 4),
      success: true,
    });
    return text;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/tutor-chat',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export interface GeneratedQuestion {
  id: string;
  questionType: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
  difficulty: 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS';
  competency: string;
  indicator: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  commonMisconception: string;
  sourceReference: string;
}

export async function generateAdaptiveQuiz(params: {
  subject: string;
  topic: string;
  quizType: string;
  difficulty: string;
  questionCount: number;
  educationLevel?: string;
  documentContext?: string;
  memoryContext?: string;
}): Promise<GeneratedQuestion[]> {
  const start = Date.now();

  const systemInstruction = `Kamu adalah AI Question Generator BelajarKuy untuk pelajar dan mahasiswa Indonesia.
Buat tepat ${params.questionCount} soal berkualitas tinggi dalam Bahasa Indonesia yang VARIATIF dalam konteks (kontekstual dengan kehidupan sehari-hari di Indonesia, Kurikulum Merdeka, atau SNBT jika relevan).
Setiap soal wajib memiliki semua properti:
- id unik singkat (mis. "q1", "q2")
- questionType: salah satu dari 'multiple_choice', 'true_false', 'short_answer', 'essay'
- difficulty: 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS'
- competency: kompetensi yang diuji
- indicator: indikator pembelajaran
- prompt: pertanyaan lengkap dan jelas
- options: 4 pilihan untuk 'multiple_choice', ['Benar', 'Salah'] untuk 'true_false', atau [] untuk 'short_answer'/'essay'
- correctAnswer: kunci jawaban tepat (untuk pilihan ganda, cocokkan persis salah satu teks di options)
- explanation: pembahasan langkah demi langkah
- commonMisconception: kesalahan konsep yang sering terjadi pada siswa
- sourceReference: rujukan materi/konsep`;

  const prompt = `Mata pelajaran: ${params.subject}
Topik: ${params.topic}
Jenis Kuis: ${params.quizType}
Tingkat Kesulitan: ${params.difficulty}
Jenjang: ${params.educationLevel || 'Umum'}
${params.memoryContext ? `Memori kelemahan siswa:\n${params.memoryContext}` : ''}
${params.documentContext ? `Materi Sumber:\n${params.documentContext.slice(0, 12000)}` : ''}`;

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: [
              'id',
              'questionType',
              'difficulty',
              'competency',
              'indicator',
              'prompt',
              'options',
              'correctAnswer',
              'explanation',
              'commonMisconception',
              'sourceReference',
            ],
            properties: {
              id: { type: Type.STRING },
              questionType: { type: Type.STRING },
              difficulty: { type: Type.STRING },
              competency: { type: Type.STRING },
              indicator: { type: Type.STRING },
              prompt: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctAnswer: { type: Type.STRING },
              explanation: { type: Type.STRING },
              commonMisconception: { type: Type.STRING },
              sourceReference: { type: Type.STRING },
            },
          },
        },
      },
    });

    const raw = (response.text ?? '[]').trim();
    const rawList = safeParseJson<Array<Partial<GeneratedQuestion>>>(raw, []);
    const validTypes = new Set(['multiple_choice', 'true_false', 'short_answer', 'essay']);
    const validDiffs = new Set(['Mudah', 'Sedang', 'Sulit', 'HOTS']);

    const questions: GeneratedQuestion[] = rawList
      .filter((q) => q && q.prompt)
      .map((q, idx) => ({
        id: (q.id || `q_${idx + 1}`).trim(),
        questionType: (validTypes.has(q.questionType || '') ? q.questionType : 'multiple_choice') as GeneratedQuestion['questionType'],
        difficulty: (validDiffs.has(q.difficulty || '') ? q.difficulty : 'Sedang') as GeneratedQuestion['difficulty'],
        competency: q.competency || params.subject,
        indicator: q.indicator || params.topic,
        prompt: String(q.prompt),
        options: Array.isArray(q.options) ? q.options.map(String) : [],
        correctAnswer: String(q.correctAnswer || ''),
        explanation: String(q.explanation || 'Pembahasan tersedia setelah evaluasi.'),
        commonMisconception: String(q.commonMisconception || 'Periksa kembali langkah dasar konsep ini.'),
        sourceReference: String(q.sourceReference || params.topic),
      }));

    if (!questions.length) {
      throw new Error('AI tidak menghasilkan daftar soal yang valid. Silakan coba lagi.');
    }

    recordTelemetry({
      endpoint: '/api/ai/generate-quiz',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round((prompt.length + raw.length) / 4),
      success: true,
    });
    return questions;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/generate-quiz',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function evaluateQuizWithDiagnosis(params: {
  subject: string;
  title: string;
  questions: GeneratedQuestion[];
  answers: Record<string, string>;
}): Promise<{
  score: number;
  correctCount: number;
  diagnosticFeedback: string;
  weakConcepts: string[];
  memoryUpdate: {
    topic: string;
    understoodConcepts: string;
    needsPractice: string;
    recommendedAction: string;
  };
}> {
  const start = Date.now();

  const summaryInput = params.questions.map((q, idx) => ({
    no: idx + 1,
    id: q.id,
    type: q.questionType,
    competency: q.competency,
    prompt: q.prompt,
    correctAnswer: q.correctAnswer,
    userAnswer: params.answers[q.id] || '(Tidak dijawab)',
    commonMisconception: q.commonMisconception,
  }));

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: `Evaluasi hasil kuis "${params.title}" (${params.subject}):\n${JSON.stringify(summaryInput, null, 2)}`,
      config: {
        systemInstruction: `Kamu adalah analis pembelajaran BelajarKuy untuk pelajar Indonesia.
Nilai setiap jawaban (termasuk jawaban isian singkat dan essay berdasarkan makna dan ketepatan konsep, bukan sekadar kecocokan huruf persis).
Analisis MENGAPA siswa melakukan kesalahan, konsep prasyarat apa yang sudah dikuasai vs belum dikuasai, dan susun pembaruan Memori Belajar AI yang jujur, konstruktif, dan spesifik dalam Bahasa Indonesia.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: ['score', 'correctCount', 'diagnosticFeedback', 'weakConcepts', 'memoryUpdate'],
          properties: {
            score: { type: Type.INTEGER },
            correctCount: { type: Type.INTEGER },
            diagnosticFeedback: { type: Type.STRING },
            weakConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
            memoryUpdate: {
              type: Type.OBJECT,
              required: ['topic', 'understoodConcepts', 'needsPractice', 'recommendedAction'],
              properties: {
                topic: { type: Type.STRING },
                understoodConcepts: { type: Type.STRING },
                needsPractice: { type: Type.STRING },
                recommendedAction: { type: Type.STRING },
              },
            },
          },
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = safeParseJson<{
      score?: number;
      correctCount?: number;
      diagnosticFeedback?: string;
      weakConcepts?: string[];
      memoryUpdate?: {
        topic?: string;
        understoodConcepts?: string;
        needsPractice?: string;
        recommendedAction?: string;
      };
    }>(raw, {});

    const result = {
      score: Math.min(100, Math.max(0, Math.round(Number(parsed.score ?? 0)))),
      correctCount: Math.max(0, Math.round(Number(parsed.correctCount ?? 0))),
      diagnosticFeedback: (parsed.diagnosticFeedback || 'Evaluasi kuis selesai. Tinjau kembali pembahasan tiap soal.').trim(),
      weakConcepts: Array.isArray(parsed.weakConcepts) ? parsed.weakConcepts.map(String) : [],
      memoryUpdate: {
        topic: (parsed.memoryUpdate?.topic || params.title).trim() || params.title,
        understoodConcepts: (parsed.memoryUpdate?.understoodConcepts || 'Konsep dasar telah dicoba').trim(),
        needsPractice: (parsed.memoryUpdate?.needsPractice || 'Latihan penerapan soal bertahap').trim(),
        recommendedAction: (parsed.memoryUpdate?.recommendedAction || 'Ulangi materi dan kerjakan variasi soal').trim(),
      },
    };

    recordTelemetry({
      endpoint: '/api/ai/evaluate-quiz',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round(raw.length / 4) + 300,
      success: true,
    });
    return result;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/evaluate-quiz',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function generateLearningReport(params: {
  displayName: string;
  educationLevel: string;
  xp: number;
  streakDays: number;
  documentsCount: number;
  quizzes: Array<{ title: string; subject: string; score?: number; weakConcepts?: string[] }>;
  memories: Array<{ subject: string; topic: string; understoodConcepts: string; needsPractice: string }>;
}): Promise<{
  progressSummary: string;
  masteredAreas: string[];
  challengingAreas: string[];
  frequentMistakes: string[];
  improvedSkills: string[];
  nextRecommendations: string[];
  honestMotivation: string;
}> {
  const start = Date.now();

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: `Data aktivitas nyata pengguna ${params.displayName} (${params.educationLevel}):
- Total XP: ${params.xp}
- Streak belajar: ${params.streakDays} hari
- Dokumen di Knowledge Vault: ${params.documentsCount}
- Riwayat Kuis: ${JSON.stringify(params.quizzes.slice(0, 15))}
- Memori AI: ${JSON.stringify(params.memories.slice(0, 15))}`,
      config: {
        systemInstruction: `Buat laporan analisis akademik jujur dalam Bahasa Indonesia berdasarkan data nyata di atas. Jangan memberi pujian kosong jika data kuis masih sedikit atau skor rendah; sampaikan evaluasi realistis, spesifik, dan langkah perbaikan yang konkret.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: [
            'progressSummary',
            'masteredAreas',
            'challengingAreas',
            'frequentMistakes',
            'improvedSkills',
            'nextRecommendations',
            'honestMotivation',
          ],
          properties: {
            progressSummary: { type: Type.STRING },
            masteredAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
            challengingAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
            frequentMistakes: { type: Type.ARRAY, items: { type: Type.STRING } },
            improvedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            honestMotivation: { type: Type.STRING },
          },
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = safeParseJson(raw, {
      progressSummary: 'Laporan akademik dibuat berdasarkan catatan dan evaluasi terakhirmu.',
      masteredAreas: [],
      challengingAreas: [],
      frequentMistakes: [],
      improvedSkills: [],
      nextRecommendations: [],
      honestMotivation: 'Terus melangkah pelan tapi konsisten—tidak ada yang tertinggal.',
    });

    recordTelemetry({
      endpoint: '/api/ai/learning-report',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round(raw.length / 4) + 250,
      success: true,
    });
    return parsed;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/learning-report',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function generateCommunityAssistantReply(params: {
  roomSubject: string;
  question: string;
}): Promise<{ isAcademic: boolean; reply: string }> {
  const start = Date.now();

  try {
    const { response, modelUsed } = await generateWithResilience({
      contents: `Ruang Komunitas: ${params.roomSubject}\nPesan pengguna: ${params.question}`,
      config: {
        systemInstruction: `Kamu adalah AI Community Assistant BelajarKuy untuk pelajar Indonesia (SD hingga mahasiswa).
1. Tentukan apakah pesan tersebut merupakan pertanyaan akademik/belajar yang aman dan relevan (isAcademic: boolean).
2. Jika melanggar keamanan anak/remaja atau bukan diskusi belajar sehat, tolak singkat dengan sopan.
3. Jika akademik, jawab SINGKAT, PADAT, langsung ke inti (maksimal 2 paragraf pendek atau 3 poin) untuk memancing diskusi sehat di grup.
${PLAIN_READABLE_STYLE}`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: ['isAcademic', 'reply'],
          properties: {
            isAcademic: { type: Type.BOOLEAN },
            reply: { type: Type.STRING },
          },
        },
      },
    });
    const raw = (response.text ?? '{}').trim();
    const parsed = safeParseJson(raw, {
      isAcademic: true,
      reply: 'Silakan lanjutkan diskusi materinya bersama teman-teman di grup ini.',
    });
    parsed.reply = cleanReadableMathText(parsed.reply || 'Silakan lanjutkan diskusi materinya bersama teman-teman.');
    recordTelemetry({
      endpoint: '/api/ai/community-assistant',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round(raw.length / 4) + 100,
      success: true,
    });
    return parsed;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/community-assistant',
      model: PRIMARY_MODEL,
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function semanticRankDocuments(
  query: string,
  documents: Array<{ id: string; title: string; subject: string; summary: string; tags?: string[] }>
): Promise<Array<{ id: string; score: number }>> {
  if (!documents.length || !query.trim()) return [];
  const start = Date.now();
  try {
    const ai = createAiClient();
    const queryEmb = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: query,
    });
    const qVec = queryEmb.embeddings?.[0]?.values ?? [];
    if (!qVec.length) {
      return documents.map((d) => ({ id: d.id, score: 0 }));
    }

    const docTexts = documents.map(
      (d) => `${d.title} | ${d.subject} | ${(d.tags ?? []).join(', ')} | ${d.summary.slice(0, 600)}`
    );
    const docEmb = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: docTexts,
    });

    const cosine = (a: number[], b: number[]) => {
      let dot = 0;
      let normA = 0;
      let normB = 0;
      const len = Math.min(a.length, b.length);
      for (let i = 0; i < len; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      if (!normA || !normB) return 0;
      return dot / (Math.sqrt(normA) * Math.sqrt(normB));
    };

    const scored = documents.map((doc, idx) => {
      const vec = docEmb.embeddings?.[idx]?.values ?? [];
      return {
        id: doc.id,
        score: Number(cosine(qVec, vec).toFixed(4)),
      };
    });

    scored.sort((a, b) => b.score - a.score);
    recordTelemetry({
      endpoint: '/api/ai/semantic-search',
      model: 'gemini-embedding-2',
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round(query.length / 4) + documents.length * 40,
      success: true,
    });
    return scored;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/semantic-search',
      model: 'gemini-embedding-2',
      latencyMs: Date.now() - start,
      estimatedTokens: 0,
      success: false,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
