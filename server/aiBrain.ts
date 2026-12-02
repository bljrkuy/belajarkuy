import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';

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
      timeout: 45_000,
    },
  });
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FAST_MODEL = 'gemini-3.1-flash-lite';

async function generateWithResilience(
  params: Omit<GenerateContentParameters, 'model'>,
  options?: { preferFastModel?: boolean }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const ai = createAiClient();
  const modelsToTry = options?.preferFastModel
    ? [FAST_MODEL, PRIMARY_MODEL]
    : [PRIMARY_MODEL, FAST_MODEL];
  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const thinkingLevel = model === FAST_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    try {
      const response = await ai.models.generateContent({
        ...params,
        model,
        config: {
          ...params.config,
          thinkingConfig: { thinkingLevel },
        },
      });
      if (response.text && response.text.trim().length > 0) {
        return { response, modelUsed: model };
      }
      lastError = new Error(`Model ${model} mengembalikan respons kosong.`);
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isAuthFailure =
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API key not valid');

      if (isAuthFailure || i === modelsToTry.length - 1) {
        break;
      }
    }

    if (i < modelsToTry.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 180 * (i + 1)));
    }
  }

  const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('API key not valid')) {
    throw new Error('Kunci Gemini API pada Settings > Secrets belum valid atau tidak aktif.');
  }
  if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
    throw new Error('Kuota permintaan AI sedang padat sementara. Tunggu beberapa detik lalu coba lagi.');
  }
  throw new Error(`Layanan AI gagal memproses permintaan: ${errMsg.slice(0, 220)}`);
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
- Kurangi simbol markdown berlebihan (jangan pakai ###, ---, ***, >, atau backtick \`). Gunakan paragraf pendek atau poin bernomor rapi.
- Gunakan emoji seminimal mungkin (atau tidak sama sekali) agar penjelasan terasa profesional, bersih, dan akademis.`;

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

export type VisualSceneKind =
  | 'geometry_2d'
  | 'geometry_3d'
  | 'coordinate_graph'
  | 'physics_diagram'
  | 'science_cycle'
  | 'atom_molecule'
  | 'cell_biology'
  | 'solar_system'
  | 'flow_chart'
  | 'bar_chart'
  | 'character_scene'
  | 'custom_primitives';

export interface VisualPrimitive {
  shape: 'rect' | 'rounded_rect' | 'circle' | 'ellipse' | 'triangle' | 'line' | 'arrow' | 'arc' | 'text';
  x: number;
  y: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  radius?: number;
  fill?: string;
  stroke?: string;
  label?: string;
  sublabel?: string;
  motion?: 'none' | 'float' | 'pulse' | 'orbit';
}

export interface VisualCharacterSpec {
  name: string;
  role: 'student' | 'teacher' | 'mentor' | 'scientist' | 'historical' | 'farmer' | 'astronaut' | 'robot';
  pose: 'explaining' | 'thinking' | 'pointing' | 'happy' | 'walking';
  x: number;
  y: number;
  shirtColor?: string;
  speech?: string;
  prop?: 'book' | 'globe' | 'flask' | 'calculator' | 'apple' | 'scale' | 'scroll' | 'none';
}

export interface VisualSceneSpec {
  kind: VisualSceneKind;
  title: string;
  subtitle?: string;
  backdrop?: 'blueprint' | 'classroom' | 'lab' | 'nature' | 'space' | 'market' | 'history';
  shapeName?:
    | 'segitiga_siku'
    | 'segitiga'
    | 'persegi'
    | 'persegi_panjang'
    | 'lingkaran'
    | 'trapesium'
    | 'jajar_genjang'
    | 'belah_ketupat'
    | 'kubus'
    | 'balok'
    | 'tabung'
    | 'kerucut'
    | 'bola'
    | 'limas'
    | 'prisma';
  dimensions?: Array<{ symbol: string; label: string; value: string }>;
  graphType?: 'linear' | 'quadratic' | 'sine' | 'supply_demand' | 'growth';
  graphFormula?: string;
  chartBars?: Array<{ label: string; value: number; unit?: string; color?: string }>;
  cycleSteps?: Array<{ title: string; detail?: string }>;
  atomProtons?: number;
  atomElectrons?: number;
  physicsScenario?: 'newton_push' | 'inclined_plane' | 'gravity_fall' | 'circuit' | 'wave' | 'lever';
  characters?: VisualCharacterSpec[];
  primitives?: VisualPrimitive[];
  annotations?: Array<{ label: string; detail: string }>;
  interactiveHint?: string;
}

const VALID_SCENE_KINDS = new Set<VisualSceneKind>([
  'geometry_2d',
  'geometry_3d',
  'coordinate_graph',
  'physics_diagram',
  'science_cycle',
  'atom_molecule',
  'cell_biology',
  'solar_system',
  'flow_chart',
  'bar_chart',
  'character_scene',
  'custom_primitives',
]);

const VALID_BACKDROPS = new Set(['blueprint', 'classroom', 'lab', 'nature', 'space', 'market', 'history']);
const VALID_SHAPES = new Set([
  'segitiga_siku',
  'segitiga',
  'persegi',
  'persegi_panjang',
  'lingkaran',
  'trapesium',
  'jajar_genjang',
  'belah_ketupat',
  'kubus',
  'balok',
  'tabung',
  'kerucut',
  'bola',
  'limas',
  'prisma',
]);
const VALID_GRAPH_TYPES = new Set(['linear', 'quadratic', 'sine', 'supply_demand', 'growth']);
const VALID_PHYSICS_SCENARIOS = new Set(['newton_push', 'inclined_plane', 'gravity_fall', 'circuit', 'wave', 'lever']);
const VALID_CHAR_ROLES = new Set(['student', 'teacher', 'mentor', 'scientist', 'historical', 'farmer', 'astronaut', 'robot']);
const VALID_CHAR_POSES = new Set(['explaining', 'thinking', 'pointing', 'happy', 'walking']);
const VALID_CHAR_PROPS = new Set(['book', 'globe', 'flask', 'calculator', 'apple', 'scale', 'scroll', 'none']);
const VALID_PRIMITIVE_SHAPES = new Set(['rect', 'rounded_rect', 'circle', 'ellipse', 'triangle', 'line', 'arrow', 'arc', 'text']);
const VALID_PRIMITIVE_MOTIONS = new Set(['none', 'float', 'pulse', 'orbit']);

function clampPercent(val: unknown, fallback = 50): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(4, Math.min(96, Math.round(n * 10) / 10));
}

function sanitizeServerVisualScene(raw: unknown): VisualSceneSpec | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const rawKind = typeof r.kind === 'string' ? r.kind.trim() : '';
  const kind: VisualSceneKind = VALID_SCENE_KINDS.has(rawKind as VisualSceneKind)
    ? (rawKind as VisualSceneKind)
    : 'character_scene';
  const title = cleanReadableMathText(typeof r.title === 'string' ? r.title : '').slice(0, 110);
  if (!title) return undefined;

  const scene: VisualSceneSpec = {
    kind,
    title,
  };

  if (typeof r.subtitle === 'string' && r.subtitle.trim()) {
    scene.subtitle = cleanReadableMathText(r.subtitle).slice(0, 140);
  }
  if (typeof r.backdrop === 'string' && VALID_BACKDROPS.has(r.backdrop)) {
    scene.backdrop = r.backdrop as VisualSceneSpec['backdrop'];
  }
  if (typeof r.shapeName === 'string' && VALID_SHAPES.has(r.shapeName)) {
    scene.shapeName = r.shapeName as VisualSceneSpec['shapeName'];
  }
  if (typeof r.graphType === 'string' && VALID_GRAPH_TYPES.has(r.graphType)) {
    scene.graphType = r.graphType as VisualSceneSpec['graphType'];
  }
  if (typeof r.graphFormula === 'string' && r.graphFormula.trim()) {
    scene.graphFormula = cleanReadableMathText(r.graphFormula).slice(0, 80);
  }
  if (typeof r.physicsScenario === 'string' && VALID_PHYSICS_SCENARIOS.has(r.physicsScenario)) {
    scene.physicsScenario = r.physicsScenario as VisualSceneSpec['physicsScenario'];
  }
  if (Number.isFinite(Number(r.atomProtons)) && Number(r.atomProtons) > 0) {
    scene.atomProtons = Math.max(1, Math.min(20, Math.round(Number(r.atomProtons))));
  }
  if (Number.isFinite(Number(r.atomElectrons)) && Number(r.atomElectrons) > 0) {
    scene.atomElectrons = Math.max(1, Math.min(20, Math.round(Number(r.atomElectrons))));
  }
  if (typeof r.interactiveHint === 'string' && r.interactiveHint.trim()) {
    scene.interactiveHint = cleanReadableMathText(r.interactiveHint).slice(0, 160);
  }

  if (Array.isArray(r.dimensions)) {
    const dims = r.dimensions
      .filter((d) => d && typeof d === 'object')
      .map((d) => {
        const item = d as Record<string, unknown>;
        return {
          symbol: cleanReadableMathText(String(item.symbol || '')).slice(0, 20),
          label: cleanReadableMathText(String(item.label || '')).slice(0, 48),
          value: cleanReadableMathText(String(item.value || '')).slice(0, 48),
        };
      })
      .filter((d) => d.symbol && d.value)
      .slice(0, 6);
    if (dims.length > 0) scene.dimensions = dims;
  }

  if (Array.isArray(r.chartBars)) {
    const bars = r.chartBars
      .filter((b) => b && typeof b === 'object')
      .map((b) => {
        const item = b as Record<string, unknown>;
        const bar: { label: string; value: number; unit?: string; color?: string } = {
          label: cleanReadableMathText(String(item.label || '')).slice(0, 32),
          value: Number.isFinite(Number(item.value)) ? Number(item.value) : 0,
        };
        if (typeof item.unit === 'string' && item.unit.trim()) bar.unit = item.unit.trim().slice(0, 16);
        if (typeof item.color === 'string' && item.color.trim()) bar.color = item.color.trim().slice(0, 24);
        return bar;
      })
      .filter((b) => b.label)
      .slice(0, 7);
    if (bars.length > 0) scene.chartBars = bars;
  }

  if (Array.isArray(r.cycleSteps)) {
    const steps = r.cycleSteps
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const item = s as Record<string, unknown>;
        const step: { title: string; detail?: string } = {
          title: cleanReadableMathText(String(item.title || '')).slice(0, 48),
        };
        if (typeof item.detail === 'string' && item.detail.trim()) {
          step.detail = cleanReadableMathText(item.detail).slice(0, 80);
        }
        return step;
      })
      .filter((s) => s.title)
      .slice(0, 6);
    if (steps.length > 0) scene.cycleSteps = steps;
  }

  if (Array.isArray(r.characters)) {
    const chars = r.characters
      .filter((c) => c && typeof c === 'object')
      .map((c) => {
        const item = c as Record<string, unknown>;
        const charSpec: VisualCharacterSpec = {
          name: cleanReadableMathText(String(item.name || 'Pelajar')).slice(0, 36),
          role: VALID_CHAR_ROLES.has(String(item.role)) ? (String(item.role) as VisualCharacterSpec['role']) : 'student',
          pose: VALID_CHAR_POSES.has(String(item.pose)) ? (String(item.pose) as VisualCharacterSpec['pose']) : 'explaining',
          x: clampPercent(item.x, 30),
          y: clampPercent(item.y, 62),
        };
        if (typeof item.shirtColor === 'string' && item.shirtColor.trim()) {
          charSpec.shirtColor = item.shirtColor.trim().slice(0, 24);
        }
        if (typeof item.speech === 'string' && item.speech.trim()) {
          charSpec.speech = cleanReadableMathText(item.speech).slice(0, 64);
        }
        if (typeof item.prop === 'string' && VALID_CHAR_PROPS.has(item.prop)) {
          charSpec.prop = item.prop as VisualCharacterSpec['prop'];
        }
        return charSpec;
      })
      .slice(0, 4);
    if (chars.length > 0) scene.characters = chars;
  }

  if (Array.isArray(r.primitives)) {
    const prims = r.primitives
      .filter((p) => p && typeof p === 'object')
      .map((p) => {
        const item = p as Record<string, unknown>;
        const shape = VALID_PRIMITIVE_SHAPES.has(String(item.shape))
          ? (String(item.shape) as VisualPrimitive['shape'])
          : 'rounded_rect';
        const prim: VisualPrimitive = {
          shape,
          x: clampPercent(item.x, 50),
          y: clampPercent(item.y, 50),
        };
        if (Number.isFinite(Number(item.w))) prim.w = Math.max(2, Math.min(80, Number(item.w)));
        if (Number.isFinite(Number(item.h))) prim.h = Math.max(2, Math.min(80, Number(item.h)));
        if (Number.isFinite(Number(item.x2))) prim.x2 = clampPercent(item.x2, 70);
        if (Number.isFinite(Number(item.y2))) prim.y2 = clampPercent(item.y2, 50);
        if (Number.isFinite(Number(item.radius))) prim.radius = Math.max(2, Math.min(40, Number(item.radius)));
        if (typeof item.fill === 'string' && item.fill.trim()) prim.fill = item.fill.trim().slice(0, 36);
        if (typeof item.stroke === 'string' && item.stroke.trim()) prim.stroke = item.stroke.trim().slice(0, 36);
        if (typeof item.label === 'string' && item.label.trim()) prim.label = cleanReadableMathText(item.label).slice(0, 48);
        if (typeof item.sublabel === 'string' && item.sublabel.trim()) prim.sublabel = cleanReadableMathText(item.sublabel).slice(0, 48);
        if (typeof item.motion === 'string' && VALID_PRIMITIVE_MOTIONS.has(item.motion)) {
          prim.motion = item.motion as VisualPrimitive['motion'];
        }
        return prim;
      })
      .slice(0, 14);
    if (prims.length > 0) scene.primitives = prims;
  }

  if (Array.isArray(r.annotations)) {
    const anns = r.annotations
      .filter((a) => a && typeof a === 'object')
      .map((a) => {
        const item = a as Record<string, unknown>;
        return {
          label: cleanReadableMathText(String(item.label || '')).slice(0, 40),
          detail: cleanReadableMathText(String(item.detail || '')).slice(0, 140),
        };
      })
      .filter((a) => a.label && a.detail)
      .slice(0, 5);
    if (anns.length > 0) scene.annotations = anns;
  }

  return scene;
}

const VISUAL_SCENE_SCHEMA = {
  type: Type.OBJECT,
  required: ['kind', 'title'],
  properties: {
    kind: { type: Type.STRING },
    title: { type: Type.STRING },
    subtitle: { type: Type.STRING },
    backdrop: { type: Type.STRING },
    shapeName: { type: Type.STRING },
    dimensions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['symbol', 'label', 'value'],
        properties: {
          symbol: { type: Type.STRING },
          label: { type: Type.STRING },
          value: { type: Type.STRING },
        },
      },
    },
    graphType: { type: Type.STRING },
    graphFormula: { type: Type.STRING },
    chartBars: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['label', 'value'],
        properties: {
          label: { type: Type.STRING },
          value: { type: Type.NUMBER },
          unit: { type: Type.STRING },
        },
      },
    },
    cycleSteps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['title'],
        properties: {
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
      },
    },
    atomProtons: { type: Type.INTEGER },
    atomElectrons: { type: Type.INTEGER },
    physicsScenario: { type: Type.STRING },
    characters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['name', 'role', 'pose', 'x', 'y'],
        properties: {
          name: { type: Type.STRING },
          role: { type: Type.STRING },
          pose: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          speech: { type: Type.STRING },
          prop: { type: Type.STRING },
        },
      },
    },
    primitives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['shape', 'x', 'y'],
        properties: {
          shape: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          w: { type: Type.NUMBER },
          h: { type: Type.NUMBER },
          x2: { type: Type.NUMBER },
          y2: { type: Type.NUMBER },
          radius: { type: Type.NUMBER },
          fill: { type: Type.STRING },
          stroke: { type: Type.STRING },
          label: { type: Type.STRING },
          motion: { type: Type.STRING },
        },
      },
    },
    annotations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['label', 'detail'],
        properties: {
          label: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
      },
    },
    interactiveHint: { type: Type.STRING },
  },
};

const VISUAL_SCENE_GUIDE = `PANDUAN SPESIFIKASI VISUAL KANVAS (HTML5 <canvas> BelajarKuy):
Pilih "kind" yang paling membantu siswa MEMBAYANGKAN konsep secara visual:
- 'geometry_2d': Bangun datar. Isi shapeName: 'segitiga_siku' | 'segitiga' | 'persegi' | 'persegi_panjang' | 'lingkaran' | 'trapesium' | 'jajar_genjang' | 'belah_ketupat', plus dimensions & backdrop: 'blueprint'.
- 'geometry_3d': Bangun ruang 3D interaktif. Isi shapeName: 'kubus' | 'balok' | 'tabung' | 'kerucut' | 'bola' | 'limas' | 'prisma', plus dimensions & backdrop: 'blueprint'.
- 'coordinate_graph': Grafik fungsi / ekonomi. Isi graphType: 'linear' | 'quadratic' | 'sine' | 'supply_demand' | 'growth' dan graphFormula.
- 'physics_diagram': Simulasi fisika. Isi physicsScenario: 'newton_push' | 'inclined_plane' | 'gravity_fall' | 'circuit' | 'wave' | 'lever', backdrop: 'lab'.
- 'atom_molecule': Struktur atom/kimia (atomProtons, atomElectrons, backdrop: 'lab').
- 'cell_biology': Organel sel biologi (backdrop: 'lab').
- 'solar_system': Orbit tata surya/astronomi (backdrop: 'space').
- 'science_cycle' atau 'flow_chart': Siklus alam/proses kronologis 3–6 tahap di cycleSteps (mis. fotosintesis, daur air, metamorfosis, alur peristiwa).
- 'bar_chart': Perbandingan data/statistik nyata pada chartBars (label, value, unit).
- 'character_scene': Adegan karakter tokoh cerita, IPS, Sejarah, PPKn, Bahasa, atau analogi sehari-hari. Isi characters (x: 15..85, y: 55..75; role: 'student'|'teacher'|'mentor'|'scientist'|'historical'|'farmer'|'astronaut'|'robot'; pose: 'explaining'|'thinking'|'pointing'|'happy'|'walking'; prop: 'book'|'globe'|'flask'|'calculator'|'apple'|'scale'|'scroll'|'none'; speech singkat max 6 kata) dan boleh tambah primitives/annotations!
- 'custom_primitives': Diagram bebas memakai primitives (x,y dalam 10..90; shape: 'rect'|'rounded_rect'|'circle'|'ellipse'|'triangle'|'line'|'arrow'|'text'; label).`;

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
    visualScenes?: VisualSceneSpec[];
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
  const cleanInputText = (input.textContent || '').replace(/\0/g, '').trim();

  const systemInstruction = `Kamu adalah BELAJARKUY AI LEARNING BRAIN (BK-LB) untuk pelajar dan mahasiswa Indonesia (SD, SMP, SMA/SMK, Perguruan Tinggi).
Tugasmu membaca materi (teks, topik, atau dokumen/gambar OCR) lalu menjelaskannya dengan BAHASA INDONESIA YANG HANGAT, SEDERHANA, TERSTRUKTUR, DAN LANGSUNG BISA DIMENGERTI oleh siswa yang baru pertama kali belajar.

ATURAN KUALITAS PEMBAHASAN & RANGKUMAN:
1. Jangan gunakan kalimat kaku/berbelit-belit seperti buku teori berat. Jika ada istilah teknis atau kata asing, langsung beri arti sederhananya dalam tanda kurung.
2. Field "summary" (Hasil Rangkuman) WAJIB mengikuti 3 bagian jelas dengan baris kosong pemisah:
   Inti Materi: [1–2 kalimat sederhana yang langsung menjelaskan apa isi materi ini]

   Poin Penting:
   1. [Poin pertama singkat & jelas]
   2. [Poin kedua singkat & jelas]
   3. [Poin ketiga singkat & jelas]

   Gambaran Sederhana: [1 analogi atau contoh nyata sehari-hari di Indonesia agar langsung kebayang]
3. Field "deepExplanation" (Pembahasan Materi) WAJIB runtut, bertahap, dan enak dibaca:
   1. Gambaran Awal & Kenapa Ini Penting
   [Penjelasan pembuka ringan 2–3 kalimat]

   2. Penjelasan Langkah demi Langkah
   [Uraikan inti konsep pelan-pelan dalam paragraf pendek atau poin bernomor]

   3. Rumus / Aturan Kunci (Jika Ada)
   [Tuliskan aturan atau rumus beserta arti setiap bagiannya]

   4. Contoh Soal & Cara Mengerjakannya
   [1 contoh nyata lengkap dengan langkah penyelesaian yang mudah diikuti]

   5. Kesalahan yang Sering Terjadi
   [1–2 jebakan umum beserta cara menghindarinya]
4. Bedakan kutipan isi dokumen sumber (di sourceExcerpt & references) dengan penjelasan AI (di summary & deepExplanation). Jangan mengarang kutipan dokumen yang tidak ada.
5. Wajib isi SEMUA field JSON: 3–5 learningObjectives, 3–5 concepts, 5–7 flashcards tanya-jawab singkat, 3–4 cabang mindMap, 1–2 visualScenes di dalam mindMap.visualScenes agar materi terbayang secara visual, 2–3 references, dan 3–5 tags.
6. ${VISUAL_SCENE_GUIDE}
7. Sesuaikan bahasa dengan jenjang pendidikan: ${input.educationLevel || 'Umum'}.
${PLAIN_READABLE_STYLE}`;

  const hasBinaryAttachment = Boolean(input.fileBuffer && input.mimeType);
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (hasBinaryAttachment && input.fileBuffer && input.mimeType) {
    parts.push({
      inlineData: {
        mimeType: input.mimeType,
        data: input.fileBuffer.toString('base64'),
      },
    });
  }

  const promptText = cleanInputText
    ? `Pelajari dan olah materi berikut (Sumber: ${input.fileName || 'Input Teks'}):\n\n${cleanInputText.slice(0, 45000)}`
    : `Baca dan ekstrak seluruh teks, rumus, tabel, atau soal pada dokumen/gambar terlampir (Nama file: ${input.fileName || 'Dokumen'}) menggunakan OCR dan pemahaman visual, lalu susun paket belajar lengkap yang mudah dipahami.`;

  const contentsPayload = hasBinaryAttachment
    ? { parts: [...parts, { text: promptText }] }
    : promptText;

  const responseSchemaConfig = {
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
        required: ['center', 'branches', 'visualScenes'],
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
          visualScenes: {
            type: Type.ARRAY,
            items: VISUAL_SCENE_SCHEMA,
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
  };

  try {
    let rawText = '';
    let modelUsed = PRIMARY_MODEL;
    let rawParsed: Partial<ProcessedDocumentPayload> = {};

    try {
      const firstAttempt = await generateWithResilience({
        contents: contentsPayload,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: responseSchemaConfig,
        },
      });
      modelUsed = firstAttempt.modelUsed;
      rawText = (firstAttempt.response.text ?? '{}').trim();
      rawParsed = safeParseJson<Partial<ProcessedDocumentPayload>>(rawText, {});
    } catch (schemaAttemptError) {
      // Fallback without strict responseSchema (some payloads/models work more reliably with pure JSON mime type)
      const fallbackAttempt = await generateWithResilience({
        contents: hasBinaryAttachment
          ? {
              parts: [
                ...parts,
                {
                  text: `${promptText}\n\nKembalikan HANYA JSON valid dengan key: title, subject, educationLevel, language, summary, deepExplanation, sourceExcerpt, learningObjectives (string[]), concepts ([{label,definition,formula,relatedLabels}]), tags (string[]), flashcards ([{front,back}]), mindMap ({center,branches:[{title,children}],visualScenes:[{kind,title,subtitle,backdrop,shapeName,dimensions,graphType,graphFormula,physicsScenario,cycleSteps,chartBars,characters,primitives,annotations}]}), references ([{section,excerpt}]).`,
                },
              ],
            }
          : `${promptText}\n\nKembalikan HANYA JSON valid dengan key: title, subject, educationLevel, language, summary, deepExplanation, sourceExcerpt, learningObjectives (string[]), concepts ([{label,definition,formula,relatedLabels}]), tags (string[]), flashcards ([{front,back}]), mindMap ({center,branches:[{title,children}],visualScenes:[{kind,title,subtitle,backdrop,shapeName,dimensions,graphType,graphFormula,physicsScenario,cycleSteps,chartBars,characters,primitives,annotations}]}), references ([{section,excerpt}]).`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
      modelUsed = fallbackAttempt.modelUsed;
      rawText = (fallbackAttempt.response.text ?? '{}').trim();
      rawParsed = safeParseJson<Partial<ProcessedDocumentPayload>>(rawText, {});
      if (!rawParsed.summary && !rawParsed.deepExplanation && !rawParsed.title) {
        throw schemaAttemptError;
      }
    }

    // If strict JSON returned empty or invalid JSON object, retry once without responseSchema
    if (!rawParsed.summary && !rawParsed.deepExplanation) {
      const repairAttempt = await generateWithResilience({
        contents: `${promptText}\n\nSusun JSON valid berisi title, subject, summary, deepExplanation, learningObjectives, concepts, tags, flashcards, mindMap, references.`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
      modelUsed = repairAttempt.modelUsed;
      const repairedText = (repairAttempt.response.text ?? '{}').trim();
      const repairedParsed = safeParseJson<Partial<ProcessedDocumentPayload>>(repairedText, {});
      if (repairedParsed.summary || repairedParsed.deepExplanation) {
        rawText = repairedText;
        rawParsed = repairedParsed;
      }
    }

    const cleanTitle =
      cleanReadableMathText(rawParsed.title || input.fileName || 'Materi Belajar').slice(0, 200) ||
      'Materi Belajar';
    const cleanSubject = cleanReadableMathText(rawParsed.subject || 'Umum').slice(0, 80) || 'Umum';
    const cleanDeep = cleanReadableMathText(rawParsed.deepExplanation || '');
    const cleanSummary =
      cleanReadableMathText(rawParsed.summary || '') ||
      cleanDeep.slice(0, 1500) ||
      `Inti Materi:\nMateri ini membahas ${cleanTitle} pada bidang ${cleanSubject}.`;

    const normalizedConcepts = Array.isArray(rawParsed.concepts)
      ? rawParsed.concepts
          .filter((c) => c && typeof c.label === 'string' && c.label.trim().length > 0)
          .map((c) => ({
            label: cleanReadableMathText(c.label).slice(0, 120),
            definition: cleanReadableMathText(c.definition || '').slice(0, 1000),
            formula: cleanReadableMathText(c.formula || '').slice(0, 300),
            relatedLabels: Array.isArray(c.relatedLabels)
              ? c.relatedLabels.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 15)
              : [],
          }))
      : [];

    const normalized: ProcessedDocumentPayload = {
      title: cleanTitle,
      subject: cleanSubject,
      educationLevel: (rawParsed.educationLevel || input.educationLevel || 'Umum').trim().slice(0, 40) || 'Umum',
      language: (rawParsed.language || 'Indonesia').trim().slice(0, 40) || 'Indonesia',
      summary: cleanSummary.slice(0, 12000),
      deepExplanation: (cleanDeep || cleanSummary).slice(0, 25000),
      sourceExcerpt: (rawParsed.sourceExcerpt || cleanInputText.slice(0, 2000) || '').trim().slice(0, 15000),
      learningObjectives: Array.isArray(rawParsed.learningObjectives)
        ? rawParsed.learningObjectives
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => cleanReadableMathText(s).slice(0, 300))
            .slice(0, 20)
        : [`Memahami konsep utama ${cleanTitle}`],
      concepts: normalizedConcepts,
      tags: Array.isArray(rawParsed.tags)
        ? rawParsed.tags
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 50))
            .slice(0, 20)
        : [cleanSubject],
      flashcards: Array.isArray(rawParsed.flashcards)
        ? rawParsed.flashcards
            .filter((f) => f && f.front && f.back)
            .map((f) => ({
              front: cleanReadableMathText(String(f.front)).slice(0, 500),
              back: cleanReadableMathText(String(f.back)).slice(0, 1000),
            }))
            .filter((f) => f.front && f.back)
            .slice(0, 40)
        : [],
      mindMap:
        rawParsed.mindMap && typeof rawParsed.mindMap === 'object' && !Array.isArray(rawParsed.mindMap)
          ? {
              center: cleanReadableMathText(rawParsed.mindMap.center || cleanTitle).slice(0, 160) || cleanTitle,
              branches: Array.isArray(rawParsed.mindMap.branches)
                ? rawParsed.mindMap.branches
                    .map((b) => ({
                      title: cleanReadableMathText(String(b?.title || 'Cabang Konsep')).slice(0, 120),
                      children: Array.isArray(b?.children)
                        ? b.children.map((x) => cleanReadableMathText(String(x)).slice(0, 160)).filter(Boolean).slice(0, 15)
                        : [],
                    }))
                    .slice(0, 15)
                : [],
              ...(Array.isArray(rawParsed.mindMap.visualScenes)
                ? (() => {
                    const validScenes = rawParsed.mindMap.visualScenes
                      .map((vs) => sanitizeServerVisualScene(vs))
                      .filter((vs): vs is VisualSceneSpec => Boolean(vs))
                      .slice(0, 3);
                    return validScenes.length > 0 ? { visualScenes: validScenes } : {};
                  })()
                : {}),
            }
          : { center: cleanTitle, branches: [] },
      references: Array.isArray(rawParsed.references)
        ? rawParsed.references
            .filter((r) => r && r.section && r.excerpt)
            .map((r) => ({
              section: cleanReadableMathText(String(r.section)).slice(0, 200),
              excerpt: cleanReadableMathText(String(r.excerpt)).slice(0, 2000),
            }))
            .slice(0, 30)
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
  includeVisual?: boolean;
}): Promise<{ reply: string; visualScene?: VisualSceneSpec }> {
  const start = Date.now();
  const wantsVisual = params.includeVisual !== false;

  const baseSystem = `${PERSONA_PROMPTS[params.persona] || PERSONA_PROMPTS.bu_elina}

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

  const systemInstruction = wantsVisual
    ? `${baseSystem}

ATURAN VISUALISASI KANVAS DALAM PENJELASAN:
- Kembalikan JSON dengan field: "reply" (teks jawaban chatmu), "hasVisual" (boolean), dan "visualScene" (objek visual untuk HTML5 Canvas).
- Setel "hasVisual": true dan isi "visualScene" SETIAP KALI kamu menjelaskan materi, konsep, rumus, bangun datar/ruang, grafik, peristiwa sejarah/IPS, tokoh/karakter, atau contoh soal agar siswa bisa langsung membayangkan secara visual!
- Setel "hasVisual": false HANYA jika pesan siswa sekadar sapaan singkat ("halo", "terima kasih", "siap", "ok") yang tidak butuh ilustrasi.
${VISUAL_SCENE_GUIDE}`
    : baseSystem;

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
    if (!wantsVisual) {
      const { response, modelUsed } = await generateWithResilience({
        contents: conversationContents,
        config: { systemInstruction },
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
      return { reply: text };
    }

    let raw = '';
    let modelUsed = PRIMARY_MODEL;
    try {
      const attempt = await generateWithResilience({
        contents: conversationContents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            required: ['reply', 'hasVisual'],
            properties: {
              reply: { type: Type.STRING },
              hasVisual: { type: Type.BOOLEAN },
              visualScene: VISUAL_SCENE_SCHEMA,
            },
          },
        },
      });
      modelUsed = attempt.modelUsed;
      raw = (attempt.response.text ?? '').trim();
    } catch {
      const fallbackAttempt = await generateWithResilience({
        contents: conversationContents,
        config: {
          systemInstruction: `${systemInstruction}\nKembalikan JSON valid berisi { "reply": string, "hasVisual": boolean, "visualScene"?: object }.`,
          responseMimeType: 'application/json',
        },
      });
      modelUsed = fallbackAttempt.modelUsed;
      raw = (fallbackAttempt.response.text ?? '').trim();
    }

    const parsed = safeParseJson<{
      reply?: string;
      hasVisual?: boolean;
      visualScene?: unknown;
    }>(raw, {});

    const cleanReply =
      cleanReadableMathText(parsed.reply || (!raw.startsWith('{') ? raw : '')) ||
      'Maaf, coba ulangi pertanyaanmu ya agar aku bisa menjelaskan lebih baik.';
    const visualScene =
      parsed.hasVisual && parsed.visualScene ? sanitizeServerVisualScene(parsed.visualScene) : undefined;

    recordTelemetry({
      endpoint: '/api/ai/tutor-chat',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round((params.message.length + cleanReply.length) / 4),
      success: true,
    });
    return { reply: cleanReply, visualScene };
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

export async function generateVisualSceneForTopic(params: {
  title: string;
  subject?: string;
  context?: string;
  educationLevel?: string;
}): Promise<VisualSceneSpec> {
  const start = Date.now();
  const safeTitle = params.title.trim().slice(0, 200) || 'Materi Belajar';
  const safeSubject = (params.subject || 'Umum').trim().slice(0, 80);
  const safeContext = (params.context || '').trim().slice(0, 3500);

  const systemInstruction = `Kamu adalah Perancang Visual Edukatif BelajarKuy.
Tugasmu merancang SATU spesifikasi visual HTML5 <canvas> paling efektif untuk membantu siswa (${params.educationLevel || 'Pelajar Indonesia'}) MEMBAYANGKAN konsep secara konkret — bukan sekadar teks!
${VISUAL_SCENE_GUIDE}
${PLAIN_READABLE_STYLE}`;

  const prompt = `Topik/Judul: ${safeTitle}
Mata Pelajaran: ${safeSubject}
${safeContext ? `Ringkasan/Penjelasan Materi:\n${safeContext}` : ''}

Rancang 1 objek JSON VisualSceneSpec yang langsung memperjelas gambaran visual materi di atas (gunakan bangun datar/3D jika geometri, diagram gaya/listrik/gelombang jika fisika, atom/sel/tata surya/siklus jika IPA, grafik jika fungsi/ekonomi, atau karakter+adegan/diagram jika IPS, sejarah, bahasa, atau cerita).`;

  try {
    const { response, modelUsed } = await generateWithResilience(
      {
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: VISUAL_SCENE_SCHEMA,
        },
      },
      { preferFastModel: true }
    );

    const raw = (response.text ?? '{}').trim();
    const parsed = safeParseJson<unknown>(raw, {});
    const sanitized = sanitizeServerVisualScene(parsed);
    if (!sanitized) {
      throw new Error('Model tidak mengembalikan spesifikasi visual yang valid.');
    }

    recordTelemetry({
      endpoint: '/api/ai/visualize-topic',
      model: modelUsed,
      latencyMs: Date.now() - start,
      estimatedTokens: Math.round((prompt.length + raw.length) / 4),
      success: true,
    });
    return sanitized;
  } catch (error) {
    recordTelemetry({
      endpoint: '/api/ai/visualize-topic',
      model: FAST_MODEL,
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
  const rawSubject = (params.subject || '').trim();
  const isAutoSubject =
    !rawSubject ||
    ['umum', 'otomatis', 'sesuai topik', 'deteksi otomatis dari topik'].includes(rawSubject.toLowerCase());
  const cleanDocContext = (params.documentContext || '').trim().slice(0, 5000);
  const effectiveSubjectLabel = isAutoSubject ? 'Tentukan otomatis secara akurat dari Topik & Materi Sumber' : rawSubject;

  const systemInstruction = `Kamu adalah AI Question Generator BelajarKuy untuk pelajar dan mahasiswa Indonesia.
Buat tepat ${params.questionCount} soal berkualitas tinggi dalam Bahasa Indonesia yang terstruktur, singkat, jelas, dan 100% RELEVAN dengan materi siswa.

ATURAN MUTLAK KESESUAIAN MATERI (WAJIB DIPATUHI):
1. FOKUS PENUH PADA MATERI: Semua soal WAJIB menguji pengetahuan sesuai Mata Pelajaran, Topik (${params.topic}), dan Materi Sumber yang diberikan.
2. LARANGAN KERAS LINTAS MAPEL:
   - Jika topik atau materi sumber membahas IPS (Sejarah, Geografi, Ekonomi, Sosiologi, PPKn/Pendidikan Pancasila), Bahasa, IPA non-hitungan (Biologi), Seni, atau Agama, DILARANG KERAS menyelipkan soal hitungan matematika, aljabar, geometri, atau soal kuantitatif SNBT yang tidak berasal dari materi tersebut.
   - Hanya buat soal berhitung apabila mata pelajaran/materi sumber memang membahas rumus atau perhitungan tersebut secara nyata.
3. PRIORITAS SUMBER: Jika "Materi Sumber" tersedia, susun setiap soal langsung berdasarkan fakta, konsep, definisi, sebab-akibat, tokoh, atau peristiwa di dalam Materi Sumber tersebut.
4. DETEKSI MAPEL OTOMATIS: Jika Mata Pelajaran belum spesifik (${effectiveSubjectLabel}), kenali bidang ilmunya langsung dari Topik dan Materi Sumber (jangan pernah menebak "Matematika" bila topiknya bukan matematika).
5. VARIASI & RINGKAS:
   - Jika 'essay': gunakan 'short_answer' atau 'essay' (options: []).
   - Selain itu: dominan 'multiple_choice' (4 pilihan singkat di array options tanpa awalan huruf "A. ") dan boleh 1 soal 'true_false' (['Benar', 'Salah']).
   - Tulis "explanation" dan "commonMisconception" secara padat (maksimal 1–2 kalimat langsung ke inti agar cepat dibaca).

Setiap soal wajib memiliki semua properti:
- id: "q1", "q2", ...
- questionType: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay'
- difficulty: '${params.difficulty}'
- competency: nama mapel & kompetensi singkat (mis. "IPS - Interaksi Sosial")
- indicator: indikator singkat sesuai topik "${params.topic}"
- prompt: pertanyaan lengkap dan jelas
- options: 4 pilihan singkat untuk 'multiple_choice', ['Benar', 'Salah'] untuk 'true_false', atau [] untuk 'short_answer'/'essay'
- correctAnswer: kunci jawaban tepat (sama persis dengan salah satu teks di options)
- explanation: pembahasan inti 1–2 kalimat
- commonMisconception: jebakan umum 1 kalimat
- sourceReference: rujukan konsep dari materi
${PLAIN_READABLE_STYLE}`;

  const prompt = `Mata pelajaran: ${effectiveSubjectLabel}
Topik Utama: ${params.topic}
Jenis Kuis: ${params.quizType}
Tingkat Kesulitan: ${params.difficulty}
Jenjang: ${params.educationLevel || 'Umum'}
${params.memoryContext ? `Catatan materi yang masih perlu dilatih siswa (hanya jika masih satu topik):\n${params.memoryContext}\n` : ''}${
    cleanDocContext
      ? `\nMATERI SUMBER WAJIB (jadikan dasar utama pembuatan seluruh ${params.questionCount} soal):\n${cleanDocContext}`
      : `\nSusun ${params.questionCount} soal yang murni membahas topik "${params.topic}" (${effectiveSubjectLabel}).`
  }`;

  const quizSchema = {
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
  };

  try {
    let raw = '[]';
    let modelUsed = PRIMARY_MODEL;
    let rawList: Array<Partial<GeneratedQuestion>> = [];

    try {
      const firstAttempt = await generateWithResilience(
        {
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: quizSchema,
          },
        },
        { preferFastModel: true }
      );
      modelUsed = firstAttempt.modelUsed;
      raw = (firstAttempt.response.text ?? '[]').trim();
      rawList = safeParseJson<Array<Partial<GeneratedQuestion>>>(raw, []);
    } catch (schemaErr) {
      const fallbackAttempt = await generateWithResilience(
        {
          contents: `${prompt}\n\nKembalikan HANYA JSON Array berisi ${params.questionCount} objek soal dengan field: id, questionType, difficulty, competency, indicator, prompt, options, correctAnswer, explanation, commonMisconception, sourceReference.`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
          },
        },
        { preferFastModel: true }
      );
      modelUsed = fallbackAttempt.modelUsed;
      raw = (fallbackAttempt.response.text ?? '[]').trim();
      rawList = safeParseJson<Array<Partial<GeneratedQuestion>>>(raw, []);
      if (!Array.isArray(rawList) || rawList.length === 0) {
        throw schemaErr;
      }
    }

    if (!Array.isArray(rawList) || rawList.length === 0) {
      const retryAttempt = await generateWithResilience(
        {
          contents: `${prompt}\n\nKembalikan HANYA JSON Array valid berisi ${params.questionCount} soal yang sesuai topik "${params.topic}".`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
          },
        },
        { preferFastModel: true }
      );
      modelUsed = retryAttempt.modelUsed;
      raw = (retryAttempt.response.text ?? '[]').trim();
      rawList = safeParseJson<Array<Partial<GeneratedQuestion>>>(raw, []);
    }

    const validTypes = new Set(['multiple_choice', 'true_false', 'short_answer', 'essay']);
    const validDiffs = new Set(['Mudah', 'Sedang', 'Sulit', 'HOTS']);

    const questions: GeneratedQuestion[] = rawList
      .filter((q) => q && q.prompt)
      .map((q, idx) => {
        const cleanedOptions = Array.isArray(q.options)
          ? q.options.map((opt) => cleanReadableMathText(String(opt)).replace(/^[A-D][.)]\s+/i, '').trim()).filter(Boolean)
          : [];
        const cleanedCorrect = cleanReadableMathText(String(q.correctAnswer || '')).replace(/^[A-D][.)]\s+/i, '').trim();
        return {
          id: (q.id || `q_${idx + 1}`).trim(),
          questionType: (validTypes.has(q.questionType || '') ? q.questionType : 'multiple_choice') as GeneratedQuestion['questionType'],
          difficulty: (validDiffs.has(q.difficulty || '') ? q.difficulty : 'Sedang') as GeneratedQuestion['difficulty'],
          competency: cleanReadableMathText(String(q.competency || (isAutoSubject ? params.topic : rawSubject))),
          indicator: cleanReadableMathText(String(q.indicator || params.topic)),
          prompt: cleanReadableMathText(String(q.prompt)),
          options: cleanedOptions,
          correctAnswer: cleanedCorrect || cleanedOptions[0] || '',
          explanation: cleanReadableMathText(String(q.explanation || 'Pembahasan tersedia setelah evaluasi.')),
          commonMisconception: cleanReadableMathText(String(q.commonMisconception || 'Periksa kembali konsep inti materi ini.')),
          sourceReference: cleanReadableMathText(String(q.sourceReference || params.topic)),
        };
      });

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
    const { response, modelUsed } = await generateWithResilience(
      {
        contents: `Evaluasi hasil kuis "${params.title}" (${params.subject}):\n${JSON.stringify(summaryInput)}`,
        config: {
          systemInstruction: `Kamu adalah analis pembelajaran BelajarKuy untuk pelajar Indonesia.
Nilai setiap jawaban (termasuk jawaban isian singkat dan essay berdasarkan makna dan ketepatan konsep, bukan sekadar kecocokan huruf persis).
Analisis singkat (2–3 kalimat jelas) mengapa siswa keliru dan konsep apa yang sudah dikuasai vs perlu dilatih dalam Bahasa Indonesia.`,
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
      },
      { preferFastModel: true }
    );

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
    const { response, modelUsed } = await generateWithResilience(
      {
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
      },
      { preferFastModel: true }
    );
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
